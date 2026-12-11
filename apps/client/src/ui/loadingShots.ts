// Galeri di kartu masuk: tampilan dalam game (render dari dunia game sendiri) yang bergantian.
// Daftar gambar dari /assets/loading/shots.json. Bila gagal dimuat, kotak galeri disembunyikan (tidak memakai gambar lain).
interface Shot { file: string; caption: string }
const BASE = '/assets/loading/';

export function startLoadingShots(root: HTMLElement, caption: HTMLElement, intervalMs = 4500): () => void {
  let timer: ReturnType<typeof setInterval> | undefined, stopped = false;
  fetch(`${BASE}shots.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('shots')))).then((list: Shot[]) => {
    if (stopped || !Array.isArray(list) || !list.length) return;
    const images = list.map((s, i) => {
      const img = new Image();
      img.alt = ''; img.decoding = 'async';
      if (i > 0) img.loading = 'lazy';
      img.src = BASE + encodeURIComponent(s.file);
      root.insertBefore(img, caption);
      return img;
    });
    let at = 0;
    const show = (i: number) => { images.forEach((m, k) => m.classList.toggle('on', k === i)); caption.textContent = list[i]!.caption; };
    show(0);
    if (list.length > 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      timer = setInterval(() => { at = (at + 1) % list.length; show(at); }, intervalMs);
    }
  }).catch(() => { root.hidden = true; });
  return () => { stopped = true; if (timer) clearInterval(timer); };
}
