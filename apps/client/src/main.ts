import './styles/main.css';
import './styles/game.css';
import { createGameFlow } from './app/gameFlow.ts';
import { createStudio, type Studio } from './studio/studio.ts';
import { parseEnv } from './config/env.ts';
import { createAuthService } from './auth/authService.ts';
import { cleanAuthParams, hasAuthCode, readOAuthError, UNFINISHED_LOGIN } from './auth/oauthRedirect.ts';
import { toUserMessage } from './database/errors.ts';
import { gameServerUrl } from './net/serverUrl.ts';
import { render, type View } from './ui/views.ts';
import { startLoadingShots } from './ui/loadingShots.ts';
import { startInstallPrompt } from './ui/installPrompt.ts';
import { startLandscapeMode } from './ui/landscape.ts';

startInstallPrompt();
startLandscapeMode();

const panel = document.querySelector<HTMLElement>('#panel')!;
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;

const gameRoot = document.querySelector<HTMLElement>('#game')!;
const shots = document.querySelector<HTMLElement>('#shots');
const shotsCaption = document.querySelector<HTMLElement>('#shots-caption');
if (shots && shotsCaption) startLoadingShots(shots, shotsCaption);

// Latar 3D dimuat terpisah; bila gagal (mis. tanpa WebGL), login tetap berfungsi.
let landing: { setActive(active: boolean): void } | null = null;
void import('./scene/landingScene.ts')
  .then((m) => { landing = m.startLandingScene(canvas); landing.setActive(!document.body.classList.contains('in-game')); })
  .catch((e) => console.warn('Latar 3D tidak tersedia:', e));

function setInGame(inGame: boolean) {
  document.body.classList.toggle('in-game', inGame);
  landing?.setActive(!inGame);
}

let studio: Studio | null | undefined;
function getStudio(): Studio | null {
  if (studio === undefined) {
    try { studio = createStudio(); } catch (error) { console.warn('Studio 3D gagal:', error); studio = null; }
  }
  return studio;
}

async function boot() {
  const env = parseEnv(import.meta.env);
  if (env.status === 'not_configured') {
    return render(panel, { name: 'setup', title: 'Supabase belum dikonfigurasi', lines: [...env.missing.map((k) => `Isi ${k}`), 'Letak file: apps/client/.env.local'] });
  }
  if (env.status === 'invalid') {
    return render(panel, { name: 'setup', title: 'Konfigurasi Supabase tidak valid', lines: env.errors });
  }

  render(panel, { name: 'loading', text: 'Memuat…' });
  const oauthError = readOAuthError(location.href);
  const returnedWithCode = hasAuthCode(location.href);

  const [{ createSupabase }, { createSupabaseAuthGateway }, { createPlayerService }] = await Promise.all([
    import('./database/supabaseClient.ts'),
    import('./auth/supabaseAuthGateway.ts'),
    import('./database/playerService.ts'),
  ]);
  const db = createSupabase(env.config);
  const auth = createAuthService(createSupabaseAuthGateway(db));
  const players = createPlayerService(db);
  const signOut = () => void auth.signOut();
  const multiplayer = {
    ...gameServerUrl(import.meta.env.VITE_GAME_SERVER_URL, location),
    // Diambil setiap kali dibutuhkan agar selalu token terbaru (SDK memperbaruinya otomatis).
    getToken: async () => (await db.auth.getSession()).data.session?.access_token ?? null,
  };
  const game = createGameFlow({ root: gameRoot, players, getStudio, signOut, multiplayer });
  const showAuth = (view: View) => { setInGame(false); render(panel, view); };

  auth.subscribe((state) => {
    game.stop(); // setiap perubahan sesi membuang layar dan data akun sebelumnya
    if (state.status === 'loading') showAuth({ name: 'loading', text: 'Memeriksa sesi…' });
    if (state.status === 'signed_out') {
      showAuth({ name: 'login', message: state.message, onLogin: () => void auth.signInWithGoogle(`${location.origin}/`) });
    }
    if (state.status === 'error') showError(state.error);
    if (state.status === 'signed_in') {
      showAuth({ name: 'loading', text: 'Memuat profil…' });
      void game.start(state.userId, () => setInGame(true), showError);
    }
  });

  function showError(error: unknown) {
    showAuth({ name: 'error', message: toUserMessage(error), onRetry: () => void auth.restore(), onSignOut: signOut });
  }

  // Tombol Back dari halaman Google memulihkan halaman dari cache dalam keadaan "Memuat…".
  window.addEventListener('pageshow', (event) => { if (event.persisted) void auth.restore(); });

  await auth.restore(oauthError);
  if (returnedWithCode && !oauthError && auth.getState().status === 'signed_out') await auth.restore(UNFINISHED_LOGIN);
  // Dibersihkan SETELAH SDK selesai menukar ?code= menjadi sesi.
  history.replaceState(null, '', cleanAuthParams(location.href));
}

boot().catch((error) => {
  render(panel, { name: 'error', message: toUserMessage(error), onRetry: () => location.reload(), onSignOut: () => { localStorage.clear(); location.reload(); } });
});