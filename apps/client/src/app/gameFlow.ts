// Alur setelah login: memuat data pemain, lalu pilih karakter -> kustomisasi -> cinematic -> lobi <-> dunia.
import { showSolo } from '../ui/soloScreen.ts';
import type { Customization } from '../character/catalog.ts';
import { toUserMessage } from '../database/errors.ts';
import type { PlayerService } from '../database/playerService.ts';
import type { CharacterGender, PlayerBundle } from '../database/types.ts';
import type { Studio } from '../studio/studio.ts';
import { showCinematic } from '../ui/cinematicScreen.ts';
import { showCustomizer, showLobby, showSelection, type Screen } from '../ui/gameScreens.ts';
import { showWorld, type Multiplayer } from '../ui/worldScreen.ts';

import { isAdminRole } from '../world/adminMode.ts';
export function createGameFlow(deps: {
  root: HTMLElement;
  players: PlayerService;
  getStudio(): Studio | null;
  signOut(): void;
  multiplayer: Multiplayer;
}) {
  let session = 0; // naik setiap sesi dihentikan, untuk membuang hasil async yang usang
  let screen: Screen | null = null;

  window.addEventListener('beforeunload', (e) => {
    if (screen?.isDirty() && deps.root.querySelector('.screen-customize')) e.preventDefault();
  });

  async function start(userId: string, onShown: () => void, onError: (e: unknown) => void) {
    const mine = ++session;
    const alive = () => mine === session;
    let player: PlayerBundle;
    try {
      player = await deps.players.load();
      if (player.profile.id !== userId) throw new Error('account_changed');
    } catch (error) {
      if (alive()) onError(error);
      return;
    }
    if (!alive()) return;
    const studio = deps.getStudio();
    const root = deps.root;

    /** Layar lama selalu dibersihkan dulu (penting untuk menghentikan cinematic dan suaranya). */
    const open = (create: () => Screen) => { screen?.destroy(); screen = null; screen = create(); };
    const select = () => {
      open(() => showSelection(root, studio, {
        current: player.character,
        onChoose: customize,
        onCancel: player.character ? () => lobby() : null,
        onSignOut: deps.signOut,
      }));
    };
    const customize = async (gender: CharacterGender) => {
      // Bundle dibuka database sesuai Hifzh Points; gagal = bundle tetap terkunci dan pesannya jujur.
      // Akun admin (role dari database): semua outfit, bundle, dan pet dibuka dulu. Gagal = tetap pakai kondisi biasa.
      if (isAdminRole(player.role)) await deps.players.adminUnlockAll().catch(() => null);
      const [unlocked, pets, points] = await Promise.all([
        deps.players.unlocks().catch(() => ({ owned: [] as string[], ok: false })),
        deps.players.pets().catch(() => null),
        deps.players.points().catch(() => player.hifzhPoints),
      ]);
      if (!alive()) return;
      player = { ...player, hifzhPoints: points };
      open(() => showCustomizer(root, studio, {
        gender, saved: player.character, onBack: select,
        owned: new Set(unlocked.owned), points, bundlesReady: unlocked.ok, pets,
        async onSelectPet(petId) {
          try { await deps.players.setActivePet(petId); return null; } catch (error) { return toUserMessage(error); }
        },
        async onConfirm(draft: Customization) {
          try {
            // Nilai yang ditampilkan di lobi adalah hasil BACA ULANG dari database.
            const character = await deps.players.saveCharacter(player.profile.id, draft);
            if (alive()) {
              player = { ...player, character };
              if (player.cinematicSeen) lobby({ justSaved: true }); else cinematic(true);
            }
            return null;
          } catch (error) {
            return toUserMessage(error);
          }
        },
      }));
    };
    const cinematic = (justSaved: boolean) => {
      studio?.setActive(false);
      const first = !player.cinematicSeen;
      open(() => showCinematic(root, {
        character: player.character!,
        // Pertama kali, cinematic yang ditonton sampai akhir langsung masuk ke dunia.
        endLabel: first ? 'Masuk pesantren' : 'Lanjut ke lobi',
        async onDone(outcome) {
          if (!alive()) return;
          // Tidak bisa diputar di perangkat ini: jangan ditandai sudah ditonton.
          if (outcome === 'unsupported') return lobby({ justSaved, notice: 'Cinematic tidak bisa diputar di perangkat ini.' });
          if (player.cinematicSeen) return lobby({ justSaved }); // putar ulang
          try {
            await deps.players.markCinematicSeen(player.profile.id);
            if (!alive()) return;
            player = { ...player, cinematicSeen: true };
            if (outcome === 'finished') world(); else lobby({ justSaved });
          } catch (error) {
            if (alive()) lobby({ justSaved, notice: `Status cinematic belum tersimpan, jadi akan diputar lagi saat masuk berikutnya. ${toUserMessage(error)}` });
          }
        },
      }));
    };
    const world = (notice?: string) => {
      studio?.setActive(false);
      open(() => showWorld(root, {
        character: player.character!, username: player.profile.username, notice, multiplayer: deps.multiplayer,
        loadBoard: () => deps.players.leaderboard(10),
        loadQuests: () => deps.players.quests(),
        isAdmin: isAdminRole(player.role),
        adminUnlockAll: async () => { const r = await deps.players.adminUnlockAll(); return `Terbuka: ${r.items} item dan ${r.pets} pet.`; },
        loadPet: async () => (await deps.players.pets()).find((p) => p.active)?.id ?? null,
        // Poin bisa bertambah selama di dunia (arena): ambil angka terbaru dari database.
        onLobby: async () => {
          try { player = { ...player, hifzhPoints: await deps.players.points() }; } catch { /* angka lama tetap ditampilkan */ }
          if (alive()) lobby();
        },
        onUnsupported: () => lobby({ notice: 'Dunia 3D tidak bisa ditampilkan di perangkat ini.' }),
      }));
    };
    const lobby = (options: { justSaved?: boolean; notice?: string } = {}) => {
      open(() => showLobby(root, studio, {
        player, justSaved: options.justSaved ?? false, notice: options.notice, onEdit: select, onSignOut: deps.signOut,
        onReplayCinematic: () => cinematic(false),
        async loadRanking() {
          const [board, history] = await Promise.all([deps.players.leaderboard(), deps.players.history()]);
          return { board, history };
        },
        onEnterWorld: () => world(),
        onSolo: () => {
          const solo = showSolo(root, {
            start: (juz) => deps.players.soloStart(juz),
            answer: (session, n, choice) => deps.players.soloAnswer(session, n, choice),
            onClose: () => solo.destroy(),
          });
        },
        async onSaveUsername(name) {
          try {
            await deps.players.setUsername(player.profile.id, name);
          } catch (error) {
            return toUserMessage(error);
          }
          if (alive()) { player = { ...player, profile: { ...player.profile, username: name } }; lobby(); }
          return null;
        },
      }));
    };

    onShown();
    if (!player.character) select();
    else if (!player.cinematicSeen) cinematic(false);
    else lobby();
  }

  function stop() {
    session++;
    screen?.destroy();
    screen = null;
    deps.root.replaceChildren();
    deps.getStudio()?.setActive(false);
  }

  return { start, stop };
}
