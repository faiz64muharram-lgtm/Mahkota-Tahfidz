// Mode permainan: layar penuh + mendatar (landscape) di HP/tablet.
// Browser hanya mengizinkan fullscreen & kunci orientasi sesudah ada ketukan pemain, jadi:
//  - aplikasi terpasang (manifest orientation: landscape + display: fullscreen) sudah mendatar sejak dibuka;
//  - di browser, ketukan pertama saat di dalam game memasukkan layar penuh + landscape;
//  - bila HP masih tegak, muncul penutup "Putar HP" dengan tombol yang juga memicunya.
// iPhone Safari tidak mendukung keduanya di halaman web: pemain diminta memutar HP / memasang ke Layar Utama.
import { isFullscreen, isStandalone } from './fullscreen.ts';

type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type Lockable = ScreenOrientation & { lock?: (o: string) => Promise<void> };

export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/** Harus dipanggil dari dalam handler ketukan/klik. */
export async function enterImmersive(): Promise<void> {
  const el = document.documentElement as FsEl;
  try {
    if (!isFullscreen() && !isStandalone()) await (el.requestFullscreen?.({ navigationUI: 'hide' }) ?? el.webkitRequestFullscreen?.());
  } catch { /* ditolak browser */ }
  try { await (screen.orientation as Lockable | undefined)?.lock?.('landscape'); } catch { /* tidak didukung (mis. iPhone) */ }
}

export function startLandscapeMode(): void {
  if (!isTouchDevice()) return;

  const hint = document.createElement('div');
  hint.id = 'rotate-hint';
  hint.innerHTML = `<div class="rh-card"><div class="rh-phone" aria-hidden="true"></div><h2>Putar HP kamu</h2>
    <p>Mahkota Tahfidz dimainkan dalam mode mendatar (landscape) dan layar penuh.</p>
    <button type="button" class="ic-btn gold">Layar penuh &amp; landscape</button>
    <p class="rh-ios">Di iPhone: putar HP secara manual, lalu pasang lewat Bagikan → "Tambah ke Layar Utama" supaya tanpa bilah browser.</p></div>`;
  document.body.append(hint);
  hint.querySelector('button')!.addEventListener('click', () => void enterImmersive());

  // Ketukan pertama di dalam game → fullscreen + landscape (sekali per kali buka halaman, diulang bila keluar fullscreen).
  const onFirstTap = () => { if (document.body.classList.contains('in-game') && !isFullscreen()) void enterImmersive(); };
  document.addEventListener('pointerdown', onFirstTap, { capture: true });
  // Aplikasi terpasang: kunci orientasi tanpa menunggu ketukan bila diizinkan.
  if (isStandalone()) void (screen.orientation as Lockable | undefined)?.lock?.('landscape')?.catch(() => { /* manifest yang mengatur */ });
}