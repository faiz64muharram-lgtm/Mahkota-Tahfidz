// Layar permainan Phase 2: pilih karakter, kustomisasi, dan lobi.
import { buildCharacter } from '../character/buildCharacter.ts';
import {
  BUNDLES, NONE_LABEL, SLOT_LABEL, SLOTS, SWATCHES, bundleItemIds, defaultCustomization, equip, findItem, isLocked, isRequired, itemsFor,
  sameCustomization, setColor, type Customization, type Slot,
} from '../character/catalog.ts';
import type { CharacterGender, LeaderboardRow, MatchHistoryRow, PetRow, PlayerBundle } from '../database/types.ts';
import type { Studio } from '../studio/studio.ts';
import { button, el } from './dom.ts';
import { USERNAME_PATTERN } from '../database/username.ts';

export interface Screen { destroy(): void; isDirty(): boolean; }
const staticScreen: Screen = { destroy() {}, isDirty: () => false };
const GENDER_LABEL: Record<CharacterGender, string> = { ikhwan: 'IKHWAN', akhwat: 'AKHWAT' };

function stage(studio: Studio | null, controls: boolean): HTMLElement {
  const box = el('div', { class: 'stage' });
  if (!studio) {
    box.append(el('p', { class: 'notice stage-fallback' },
      'Perangkat/browser ini tidak mendukung WebGL2, sehingga pratinjau 3D tidak tersedia.'));
    return box;
  }
  if (controls) box.classList.add('stage-controlled');
  box.append(studio.canvas);
  studio.setActive(true);
  if (controls) {
    const views: [string, number][] = [['Depan', 0], ['Kanan', Math.PI / 2], ['Belakang', Math.PI], ['Kiri', -Math.PI / 2]];
    let head = false;
    const zoom = button('Wajah', 'chip', () => {
      head = !head;
      studio.setFocus(head ? 'head' : 'full');
      zoom.textContent = head ? 'Badan' : 'Wajah';
    });
    box.append(el('p', { class: 'stage-hint' }, 'Geser untuk memutar 360°'),
      el('div', { class: 'stage-controls', role: 'group', 'aria-label': 'Sudut kamera' },
        ...views.map(([label, yaw]) => button(label, 'chip', () => studio.setView(yaw))), zoom));
  }
  return box;
}

function mount(root: HTMLElement, name: string, ...children: Node[]) {
  root.replaceChildren(el('div', { class: `screen screen-${name}` }, ...children));
}

export function showSelection(root: HTMLElement, studio: Studio | null, options: {
  current: Customization | null;
  onChoose(gender: CharacterGender): void;
  onCancel: (() => void) | null;
  onSignOut(): void;
}): Screen {
  const pick = (gender: CharacterGender, text: string) => {
    const card = el('button', { type: 'button', class: 'gender-card', 'data-gender': gender },
      el('b', {}, GENDER_LABEL[gender]), el('span', {}, text),
      ...(options.current?.gender === gender ? [el('em', {}, 'Karaktermu saat ini')] : []));
    card.addEventListener('click', () => options.onChoose(gender));
    return card;
  };
  const view = stage(studio, false);
  mount(root, 'select',
    el('header', { class: 'screen-head' },
      el('p', { class: 'eyebrow' }, 'MAHKOTA TAHFIDZ'), el('h2', {}, 'Pilih Karaktermu')),
    view,
    el('div', { class: 'gender-row' }, pick('ikhwan', 'Santri laki-laki'), pick('akhwat', 'Santri perempuan')),
    el('footer', { class: 'screen-foot' },
      options.onCancel ? button('Kembali ke lobi', 'btn btn-ghost', options.onCancel)
        : button('Logout', 'btn btn-ghost', options.onSignOut)));
  if (studio) {
    const show = (g: CharacterGender) => buildCharacter(options.current?.gender === g ? options.current : defaultCustomization(g));
    studio.setActors([{ parts: show('ikhwan'), x: -0.52 }, { parts: show('akhwat'), x: 0.52 }]);
    studio.setFocus('full');
    studio.setView(0);
  }
  return staticScreen;
}

export function showCustomizer(root: HTMLElement, studio: Studio | null, options: {
  gender: CharacterGender;
  saved: Customization | null;
  /** Item bundle yang sudah dibuka (dari database) dan total Hifzh Points saat ini. */
  owned: ReadonlySet<string>;
  points: number;
  /** false = migration 008 belum dijalankan, bundle tidak bisa dibuka. */
  bundlesReady: boolean;
  /** null = daftar pet tidak bisa dimuat. */
  pets: PetRow[] | null;
  onSelectPet(petId: string | null): Promise<string | null>;
  /** Mengembalikan pesan error, atau null bila sudah tersimpan dan terverifikasi. */
  onConfirm(c: Customization): Promise<string | null>;
  onBack(): void;
}): Screen {
  // Titik awal Reset: karakter tersimpan (bila gendernya sama), selain itu pakaian awal.
  const original = options.saved?.gender === options.gender ? options.saved : defaultCustomization(options.gender);
  let draft = original;
  let tab: Slot | 'bundle' | 'pet' = SLOTS[options.gender][0]!;
  let pets = options.pets;
  let saving = false;
  /** Pratinjau bundle/item terkunci: hanya tampilan, tidak pernah ikut tersimpan (yang disimpan selalu `draft`). */
  let trial: { id: string; look: Customization } | null = null;

  const tabs = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Kategori' });
  const items = el('div', { class: 'items' });
  const colors = el('div', { class: 'colors' });
  const status = el('p', { class: 'form-status', role: 'status' });

  const apply = (next: Customization) => {
    if (next === draft) return;
    draft = next;
    trial = null;
    status.textContent = '';
    preview();
    paint();
  };
  const preview = () => studio?.setActors([{ parts: buildCharacter(trial?.look ?? draft), x: 0 }]);

  /** Panel dibangun ulang tiap perubahan; fokus keyboard dikembalikan ke tombol yang sama. */
  function paint() {
    const active = document.activeElement as HTMLElement | null;
    const key = ['data-slot', 'data-item', 'data-color'].find((k) => active?.hasAttribute(k));
    const selector = key ? `[${key}="${active!.getAttribute(key)}"]` : null;
    build();
    if (selector) root.querySelector<HTMLElement>(`.wardrobe ${selector}`)?.focus({ preventScroll: true });
  }

  function build() {
    const tabList: [Slot | 'bundle' | 'pet', string][] = [...SLOTS[draft.gender].map((s): [Slot, string] => [s, SLOT_LABEL[s]]), ['bundle', 'Bundle'], ['pet', 'Pet']];
    tabs.replaceChildren(...tabList.map(([slot, label]) => button(label, 'tab',
      () => { if (trial) { trial = null; status.textContent = ''; preview(); } tab = slot; paint(); }, { role: 'tab', 'aria-selected': String(slot === tab), 'data-slot': slot })));
    if (tab === 'bundle') return buildBundles();
    if (tab === 'pet') return buildPets();
    const slotTab: Slot = tab;

    const worn = draft.outfit[slotTab];
    const option = (id: string | null, label: string, color: string | null) => {
      const found = id ? findItem(id) : undefined;
      const locked = !!found && isLocked(found, options.owned);
      const b = button('', locked ? 'item locked' : 'item', () => {
        if (locked) { status.textContent = `${found!.label} terkunci. Butuh ${found!.unlockPoints} Hifzh Points (poinmu: ${options.points}).`; return; }
        apply(equip(draft, slotTab, id));
      }, { 'aria-pressed': String((worn ?? null) === id), 'data-item': id ?? 'none', ...(locked ? { 'aria-disabled': 'true' } : {}) });
      const dot = el('i', { class: color ? 'dot' : 'dot dot-none' });
      if (color) dot.style.background = color;
      b.append(dot, el('span', {}, locked ? `🔒 ${label} (${found!.unlockPoints} poin)` : label));
      return b;
    };
    items.replaceChildren(
      ...(isRequired(draft.gender, slotTab) ? [] : [option(null, NONE_LABEL[slotTab] ?? 'Tanpa', null)]),
      ...itemsFor(draft.gender, slotTab).map((i) => option(i.id, i.label, worn === i.id ? draft.colors[slotTab]! : i.color)));

    if (!worn) {
      colors.replaceChildren(el('p', { class: 'muted small' }, 'Pakai sebuah item untuk mengganti warnanya.'));
      return;
    }
    const current = draft.colors[slotTab]!;
    const custom = el('input', { type: 'color', class: 'swatch-custom', 'aria-label': 'Warna bebas' });
    custom.value = current;
    // 'change' (bukan 'input') agar panel tidak dibangun ulang saat pemilih warna masih terbuka.
    custom.addEventListener('input', () => studio?.setActors([{ parts: buildCharacter(setColor(draft, slotTab, custom.value)), x: 0 }]));
    custom.addEventListener('change', () => apply(setColor(draft, slotTab, custom.value)));
    colors.replaceChildren(
      el('h4', {}, `Warna ${findItem(worn)!.label}`),
      el('div', { class: 'swatches' }, ...SWATCHES.map((hex) => {
        const b = button('', 'swatch', () => apply(setColor(draft, slotTab, hex)),
          { 'aria-label': `Warna ${hex}`, 'aria-pressed': String(current === hex), 'data-color': hex });
        b.style.background = hex;
        return b;
      }), custom));
  }

  function buildBundles() {
    colors.replaceChildren();
    const stop = () => { trial = null; status.textContent = ''; preview(); paint(); };
    items.replaceChildren(
      ...(options.bundlesReady ? [] : [el('p', { class: 'notice' }, 'Bundle belum aktif: jalankan migration 008 di Supabase (lihat docs/PHASE9.md).')]),
      el('p', { class: 'muted small' }, `Hifzh Points kamu: ${options.points}. Bundle terbuka otomatis saat poin cukup.`),
      ...BUNDLES.map((b) => {
        const ids = bundleItemIds(b, draft.gender);
        const open = ids.every((id) => options.owned.has(id));
        const worn = ids.every((id) => Object.values(draft.outfit).includes(id));
        const card = el('div', { class: open ? 'bundle open' : 'bundle', 'data-bundle': b.id },
          el('strong', {}, `${b.name} · ${b.points} poin`), el('small', {}, b.tagline),
          el('small', {}, ids.map((id) => findItem(id)!.label).join(', ')));
        const use = button(open ? (worn ? 'Sedang dipakai' : 'Pakai bundle') : `🔒 Butuh ${Math.max(0, b.points - options.points)} poin lagi`, 'btn btn-gold bundle-use', () => {
          let next = draft;
          for (const id of ids) { const item = findItem(id)!; next = equip(next, item.slot, id); }
          apply(next);
        }, open && !worn ? {} : { disabled: '' });
        card.append(use);
        if (!open) {
          // Coba dulu: lihat bundle di karakter tanpa membukanya. Tidak disimpan dan tidak mengubah poin.
          const trying = trial?.id === b.id;
          card.append(button(trying ? 'Berhenti mencoba' : '👁 Coba dulu', 'btn bundle-try', () => {
            if (trying) return stop();
            let look = draft;
            for (const id of ids) look = equip(look, findItem(id)!.slot, id);
            trial = { id: b.id, look };
            status.textContent = `Mencoba ${b.name}. Ini hanya pratinjau dan tidak tersimpan; butuh ${b.points} poin untuk membukanya.`;
            preview(); paint();
          }, { 'aria-pressed': String(trying), 'data-try': b.id }));
        }
        return card;
      }));
  }
  function buildPets() {
    colors.replaceChildren();
    if (!pets) { items.replaceChildren(el('p', { class: 'notice' }, 'Daftar pet belum bisa dimuat. Pastikan migration 008 sudah dijalankan.')); return; }
    const choose = async (id: string | null) => {
      status.textContent = 'Menyimpan pet…';
      const failure = await options.onSelectPet(id);
      if (failure === null) { pets = pets!.map((p) => ({ ...p, active: p.id === id })); status.textContent = ''; paint(); }
      else status.textContent = failure;
    };
    const none = button('Tanpa pet', 'item', () => void choose(null), { 'aria-pressed': String(!pets.some((p) => p.active)), 'data-item': 'pet-none' });
    items.replaceChildren(none, el('p', { class: 'muted small' }, 'Pet didapat dari menyelesaikan misi harian (tombol Quest di dunia). Pet pertama diberikan sekali.'),
      ...pets.map((p) => {
        const b = button('', p.owned ? 'item' : 'item locked', () => {
          if (p.owned) void choose(p.id); else status.textContent = `${p.name} didapat dari misi “${p.questTitle}”.`;
        }, { 'aria-pressed': String(p.active), 'data-item': `pet-${p.id}`, ...(p.owned ? {} : { 'aria-disabled': 'true' }) });
        b.append(el('span', {}, p.owned ? p.name : `🔒 ${p.name} — misi: ${p.questTitle}`));
        return b;
      }));
  }

  const dirty = () => !options.saved || !sameCustomization(draft, options.saved);
  const back = button('Kembali', 'btn btn-ghost', () => {
    if (!sameCustomization(draft, original) && !window.confirm('Buang perubahan yang belum disimpan?')) return;
    options.onBack();
  });
  const reset = button('Reset', 'btn btn-ghost', () => {
    apply(original);
    studio?.setFocus('full');
    studio?.setView(0);
  });
  const confirmButton = button('Confirm', 'btn btn-gold', async () => {
    if (saving) return;
    saving = true;
    const panelBody = [tabs, items, colors] as HTMLElement[];
    panelBody.forEach((n) => n.setAttribute('inert', ''));
    back.disabled = reset.disabled = confirmButton.disabled = true;
    status.textContent = 'Menyimpan ke database…';
    const failure = await options.onConfirm(draft);
    if (failure !== null) {
      saving = false;
      panelBody.forEach((n) => n.removeAttribute('inert'));
      back.disabled = reset.disabled = confirmButton.disabled = false;
      status.textContent = failure;
    }
  });

  const replacing = options.saved && options.saved.gender !== options.gender;
  mount(root, 'customize',
    stage(studio, true),
    el('aside', { class: 'wardrobe' },
      el('header', {}, el('p', { class: 'eyebrow' }, GENDER_LABEL[options.gender]), el('h2', {}, 'Lemari Santri')),
      ...(replacing ? [el('p', { class: 'notice' }, `Confirm akan mengganti karakter ${GENDER_LABEL[options.saved!.gender]} yang tersimpan.`)] : []),
      tabs, el('div', { class: 'wardrobe-scroll' }, items, colors),
      el('footer', {}, status, el('div', { class: 'actions' }, back, reset, confirmButton))));
  paint();
  preview();
  studio?.setFocus('full');
  studio?.setView(0);
  return { destroy() {}, isDirty: dirty };
}

export function showLobby(root: HTMLElement, studio: Studio | null, options: {
  player: PlayerBundle;
  justSaved: boolean;
  notice?: string;
  onReplayCinematic(): void;
  onEnterWorld(): void;
  onSolo(): void;
  onEdit(): void;
  onSignOut(): void;
  onSaveUsername(name: string): Promise<string | null>;
  loadRanking(): Promise<{ board: LeaderboardRow[]; history: MatchHistoryRow[] }>;
}): Screen {
  const { player } = options;
  const character = player.character!;
  const stat = (label: string, value: string) => el('div', { class: 'stat' }, el('b', {}, value), el('span', {}, label));
  const input = el('input', {
    id: 'username', name: 'username', minlength: '3', maxlength: '20', required: '',
    pattern: USERNAME_PATTERN, autocomplete: 'off', value: player.profile.username ?? '', placeholder: 'Nama bebas, mis. Ahmad Fauzi',
  });
  const status = el('p', { class: 'form-status', role: 'status' });
  const save = el('button', { type: 'submit', class: 'btn btn-primary' }, 'Simpan username');
  const form = el('form', {}, el('label', { for: 'username' }, 'Nama tampilan (bebas, 3–20 karakter)'), input, save, status);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    save.disabled = true;
    status.textContent = 'Menyimpan…';
    const failure = await options.onSaveUsername(input.value.trim());
    if (failure !== null) { status.textContent = failure; save.disabled = false; }
  });

  const ranking = el('div', { class: 'ranking' });
  ranking.hidden = true;
  const rankButton = button('Peringkat & riwayat', 'btn btn-ghost', async () => {
    if (!ranking.hidden) { ranking.hidden = true; return; }
    ranking.hidden = false;
    ranking.replaceChildren(el('p', { class: 'muted small' }, 'Memuat…'));
    try {
      const { board, history } = await options.loadRanking();
      const results: Record<string, string> = { win: 'Menang', loss: 'Kalah', draw: 'Seri', forfeit: 'Keluar' };
      ranking.replaceChildren(
        el('h3', {}, 'Peringkat Hifzh Points'),
        ...(board.length ? [el('ol', {}, ...board.map((r) => el('li', {}, `${r.rank}. ${r.username} — ${r.totalPoints} poin (${r.wins} menang)`)))] : [el('p', { class: 'muted small' }, 'Belum ada yang mendapat poin.')]),
        el('h3', {}, 'Riwayat pertandinganmu'),
        ...(history.length ? [el('ul', {}, ...history.map((h) => el('li', {},
          `Arena ${h.arena} vs ${h.opponent || 'santri'}: ${results[h.result] ?? h.result} ${h.myCorrect}–${h.opponentCorrect}${h.points ? ` (+${h.points})` : ''}`)))] : [el('p', { class: 'muted small' }, 'Belum ada pertandingan.')]));
    } catch {
      ranking.replaceChildren(el('p', { class: 'notice', role: 'alert' }, 'Peringkat belum bisa dimuat. Pastikan migration 005 sudah dijalankan di Supabase.'));
    }
  });

  const worn = SLOTS[character.gender].flatMap((s) => (character.outfit[s] ? [findItem(character.outfit[s]!)!.label] : []));
  mount(root, 'lobby',
    stage(studio, true),
    el('aside', { class: 'wardrobe' },
      el('header', {}, el('p', { class: 'eyebrow' }, GENDER_LABEL[character.gender]),
        el('h2', {}, player.profile.username ?? 'Pemain Baru')),
      el('div', { class: 'wardrobe-scroll' },
        ...(options.justSaved ? [el('p', { class: 'notice success', role: 'status' }, 'Karakter tersimpan di database.')] : []),
        ...(options.notice ? [el('p', { class: 'notice', role: 'alert' }, options.notice)] : []),
        el('p', { class: 'muted small' }, player.profile.email),
        el('div', { class: 'stats' }, stat('Level', String(player.level)), stat('XP', String(player.xp)), stat('Hifzh Points', String(player.hifzhPoints))),
        el('p', { class: 'outfit-list' }, worn.join(' · ')),
        form, rankButton, ranking,
        button('Putar ulang cinematic', 'btn btn-ghost', options.onReplayCinematic)),
      el('footer', {}, el('div', { class: 'lobby-actions' },
        button('Masuk pesantren', 'btn btn-gold lobby-enter', () => {
          if (!player.profile.username) { status.textContent = 'Isi dan simpan namamu dulu sebelum masuk.'; input.focus(); return; }
          options.onEnterWorld();
        }),
        button('Main sendiri', 'btn btn-ghost lobby-solo', options.onSolo),
        button('Logout', 'btn btn-ghost', options.onSignOut), button('Ubah karakter', 'btn btn-ghost', options.onEdit)))));
  studio?.setActors([{ parts: buildCharacter(character), x: 0 }]);
  studio?.setFocus('full');
  studio?.setView(0);
  return staticScreen;
}
