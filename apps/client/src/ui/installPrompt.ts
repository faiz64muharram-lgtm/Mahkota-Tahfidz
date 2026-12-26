// Pilihan saat pemain membuka game lewat browser: tetap main di browser, atau pasang sebagai aplikasi.
// Catatan jujur: browser TIDAK boleh memasang aplikasi diam-diam. Android selalu menampilkan konfirmasi sistem
// ("Pasang?") dan, untuk file APK, izin "pasang dari sumber ini". Sisanya (unduh + pasang) berjalan dari satu ketukan.
import { isStandalone } from './fullscreen.ts';
import { enterImmersive, isTouchDevice } from './landscape.ts';

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>; }

const KEY = 'mt-install-choice';
const SNOOZE_MS = 7 * 24 * 3600 * 1000;
let deferred: InstallEvent | null = null;
let installed = false;
const apkUrl = (import.meta.env.VITE_APK_URL as string | undefined)?.trim() || '';

const ua = navigator.userAgent;
const isAndroid = /Android/i.test(ua);
const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

function snoozed(): boolean {
  try { const t = Number(localStorage.getItem(KEY)); return Boolean(t) && Date.now() - t < SNOOZE_MS; } catch { return false; }
}
function snooze() { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* mode privat */ } }

/** Dipanggil sedini mungkin supaya event `beforeinstallprompt` tidak terlewat. */
export function startInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent; });
  window.addEventListener('appinstalled', () => { installed = true; deferred = null; document.getElementById('install-choice')?.remove(); });
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* tanpa SW tetap bisa main */ }); });
  }
  if (isStandalone() || snoozed()) return;
  // Beri waktu event install tiba sebelum memutuskan isi tombol.
  window.setTimeout(() => { if (!isStandalone() && !installed) openChoice(); }, 1400);
}

function iosSteps(): string { return 'Ketuk tombol Bagikan (kotak dengan panah) di Safari, pilih "Tambah ke Layar Utama", lalu ketuk Tambah.'; }
function genericSteps(): string { return 'Buka menu browser (⋮), lalu pilih "Instal aplikasi" atau "Tambahkan ke layar utama".'; }

function openChoice(): void {
  if (document.getElementById('install-choice')) return;
  const wrap = document.createElement('div');
  wrap.id = 'install-choice';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.innerHTML = `
    <div class="ic-card">
      <img class="ic-logo" src="/icon.png" alt="" width="64" height="64">
      <h2>Mau main gimana?</h2>
      <p>Main langsung di browser, atau pasang sebagai aplikasi di perangkatmu supaya lebih cepat dibuka dan layar penuh.</p>
      <button type="button" class="ic-btn gold" data-act="install">Install aplikasi</button>
      <button type="button" class="ic-btn" data-act="browser">Tetap main di browser</button>
      ${apkUrl && isAndroid ? '<button type="button" class="ic-link" data-act="apk">Atau unduh file APK (Android)</button>' : ''}
      <p class="ic-hint" role="status" aria-live="polite"></p>
    </div>`;
  document.body.append(wrap);
  const hint = wrap.querySelector<HTMLElement>('.ic-hint')!;
  const close = (remember: boolean) => { if (remember) snooze(); wrap.remove(); };

  const downloadApk = () => {
    const a = document.createElement('a'); a.href = apkUrl; a.download = 'mahkota-tahfidz.apk'; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
    hint.textContent = 'APK sedang diunduh. Buka file-nya, ketuk Pasang. Kalau diminta, izinkan "pasang dari sumber ini".';
  };

  wrap.addEventListener('click', async (ev) => {
    const act = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'browser') { close(true); if (isTouchDevice()) void enterImmersive(); return; }
    if (act === 'apk') return downloadApk();
    if (act === 'install') {
      if (deferred) {
        const e = deferred; deferred = null;
        try {
          await e.prompt();
          const { outcome } = await e.userChoice;
          if (outcome === 'accepted') { hint.textContent = 'Terpasang! Cari ikon Mahkota di layar utamamu.'; window.setTimeout(() => close(false), 2200); }
          else hint.textContent = 'Instalasi dibatalkan. Kamu tetap bisa main di browser.';
        } catch { hint.textContent = genericSteps(); }
      } else if (isAndroid && apkUrl) downloadApk();
      else hint.textContent = isIOS ? iosSteps() : genericSteps();
    }
  });
  wrap.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape') close(true); });
  wrap.querySelector<HTMLElement>('[data-act="install"]')?.focus();
}