import { button, el } from './dom.ts';

const GOOGLE_NOTE = 'Kami hanya memakai nama akun, email, dan ID Google untuk menyimpan progresmu.';

function googleButton(onClick?: () => void): HTMLButtonElement {
  const b = el('button', { type: 'button', class: 'btn btn-google' },
    el('span', { class: 'g-mark', 'aria-hidden': 'true' }, 'G'), 'Login with Google');
  if (onClick) b.addEventListener('click', onClick);
  else b.disabled = true;
  return b;
}

export type View =
  | { name: 'loading'; text: string }
  | { name: 'setup'; title: string; lines: string[] }
  | { name: 'login'; message?: string; onLogin: () => void }
  | { name: 'error'; message: string; onRetry: () => void; onSignOut: () => void };

export function render(root: HTMLElement, view: View): void {
  const body: Node[] = [];
  switch (view.name) {
    case 'loading':
      body.push(el('div', { class: 'spinner', 'aria-hidden': 'true' }), el('p', { class: 'muted' }, view.text));
      break;
    case 'setup':
      body.push(
        googleButton(),
        el('div', { class: 'notice', role: 'status' },
          el('strong', {}, view.title),
          el('ul', {}, ...view.lines.map((l) => el('li', {}, l))),
          el('p', {}, 'Ikuti docs/SETUP_SUPABASE.md, lalu jalankan ulang server dev.')),
      );
      break;
    case 'login':
      if (view.message) body.push(el('div', { class: 'notice', role: 'alert' }, view.message));
      body.push(googleButton(view.onLogin), el('p', { class: 'muted small' }, GOOGLE_NOTE));
      break;
    case 'error':
      body.push(el('div', { class: 'notice', role: 'alert' }, view.message),
        button('Coba lagi', 'btn btn-primary', view.onRetry),
        button('Hapus sesi di perangkat ini', 'btn btn-ghost', view.onSignOut));
      break;
  }
  root.replaceChildren(...body);
}
