// Layar dunia pesantren: loop permainan, HUD, kontrol, dan multiplayer.
// Tanpa server, dunia tetap bisa dijelajahi sendirian dan statusnya ditampilkan apa adanya.
import { canSlide } from '../world/pool.ts';
import { ARENA_HZ, ARENAS, arenaAt, arenaTitle } from '../arena/layout.ts';
import type { ArenaSummary } from '../arena/types.ts';
import type { Customization } from '../character/catalog.ts';
import type { LeaderboardRow, QuestRow } from '../database/types.ts';
import { createConnection, type Connection, type ConnectionStatus } from '../net/connection.ts';
import { EMOTES } from '../net/emotes.ts';
import type { ServerMessage } from '../net/protocol.ts';
import { createInterpolator, createPredictor } from '../net/sync.ts';
import { leaveArenaSeat, nearestSeat, SEATS, spawnSim, type ActionRequest } from '../world/actions.ts';
import { animationOf } from '../world/animation.ts';
import { cameraFor, defaultOrbit, rotateOrbit } from '../world/camera.ts';
import { createControls } from '../world/input.ts';
import { zoneAt } from '../world/map.ts';
import { boostFor, inSecretRoom, nearestRelic, SECRET_ITEMS } from '../world/secret.ts';
import { createQuality } from '../world/quality.ts';
import { createWorldStage, type ActorView } from '../world/stage.ts';
import { createArenaPanel } from './arenaPanel.ts';
import { button, el } from './dom.ts';
import { createMadingUi } from './madingBoard.ts';
import { MADING, MADING_URL, parseMading } from '../world/mading.ts';
import { createQuestPanel } from './questPanel.ts';
import { createMiniGames } from './miniGames.ts';
import { createParkourHud } from './parkourHud.ts';
import { advance, newRun, NPC, NPC_LOOK, type Run } from '../world/parkour.ts';
import { createBoardUi } from './leaderboardBoard.ts';
import { drawBoard, drawMading, loadMadingImages, type MadingTexState } from '../world/signTexture.ts';
import { createAudioPanel } from './audioPanel.ts';
import { createSfx } from '../audio/sfx.ts';
import { createMusic } from '../audio/music.ts';
import { loadSettings, saveSettings } from '../audio/settings.ts';
import { POOL } from '../world/map.ts';
import type { Screen } from './gameScreens.ts';
import { createAdminPanel } from './adminPanel.ts';
import { fullscreenSupported, isFullscreen, onFullscreenChange, toggleFullscreen } from './fullscreen.ts';
import { NO_ADMIN } from '../world/adminMode.ts';
import { createSocialHud } from './worldSocial.ts';

const SEND_EVERY_MS = 66;

export interface Multiplayer {
  /** null = multiplayer tidak tersedia; `problem` menjelaskan alasannya. */
  url: string | null;
  problem?: string;
  getToken(): Promise<string | null>;
}

export function showWorld(root: HTMLElement, options: {
  character: Customization;
  username: string | null;
  notice?: string;
  multiplayer: Multiplayer;
  /** 10 besar Hifzh Points dari database. Gagal = error, bukan daftar kosong. */
  loadBoard(): Promise<LeaderboardRow[]>;
  /** Quest harian dari database; gagal = pesan, bukan daftar kosong palsu. */
  loadQuests(): Promise<QuestRow[]>;
  /** Pet aktif pemain (id) atau null; gagal = tanpa pet. */
  loadPet(): Promise<string | null>;
  /** Dari role database (bukan username). Server tetap memvalidasi ulang tiap perintah. */
  isAdmin?: boolean;
  adminUnlockAll?(): Promise<string>;
  onLobby(): void | Promise<void>;
  onUnsupported(): void;
}): Screen {
  let stage: ReturnType<typeof createWorldStage> = null;
  try { stage = createWorldStage(options.character); } catch (error) { console.warn('Dunia gagal dimuat:', error); }
  let stopped = false;
  if (!stage) {
    queueMicrotask(() => { if (!stopped) options.onUnsupported(); });
    return { destroy() { stopped = true; }, isDirty: () => false };
  }
  const view = stage;
  // Layar sentuh mulai dari 85% resolusi; turun/naik otomatis mengikuti kelancaran.
  const quality = createQuality(matchMedia('(pointer: coarse)').matches ? 1 : 0);
  view.setRenderScale(quality.scale());
  const predictor = createPredictor(spawnSim());
  const remotes = createInterpolator();
  let orbit = defaultOrbit();
  let raf = 0, previous: number | null = null, time = 0;
  let seq = 0, lastSent = 0, myId = '', queued: ActionRequest | undefined;
  let connection: Connection | null = null;

  const request = (action: ActionRequest) => { queued = action; if (EMOTES.some((e) => e.id === action)) { sfx.unlock(); sfx.play('emote'); } };
  const withToken = async (send: (token: string) => void) => {
    const token = await options.multiplayer.getToken().catch(() => null);
    if (token && !stopped) send(token); else if (!stopped) hud.system('Sesi login tidak tersedia.');
  };
  const hud = createSocialHud({
    onAction: request,
    onChat: (text) => connection?.send({ type: 'chat', text }) ?? false,
    onBlock: (id, blocked) => void withToken((token) => connection?.send({ type: 'block', id, blocked, token })),
    onReport: (id, reason, details) => void withToken((token) => connection?.send({ type: 'report', id, reason, details, token })),
  });

  // ---- Suara: efek dibuat dengan Web Audio; musik hanya berbunyi setelah pemain memilih album.
  let audioSettings = loadSettings();
  const sfx = createSfx();
  sfx.configure({ enabled: audioSettings.sfxOn, volume: audioSettings.sfxVolume });
  const murottal = createMusic({ settings: audioSettings, onSettings: (p) => { audioSettings = { ...audioSettings, ...p }; saveSettings(audioSettings); } });
  void murottal.init();
  const audioPanel = createAudioPanel({
    murottal, settings: () => audioSettings,
    onSfx: (p) => { audioSettings = { ...audioSettings, ...p }; saveSettings(audioSettings); sfx.configure({ enabled: audioSettings.sfxOn, volume: audioSettings.sfxVolume }); },
    onClick: () => { sfx.unlock(); sfx.play('click'); },
  });
  const unlockAudio = () => sfx.unlock();
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });
  let stepClock = 0, birdClock = 4, wasGrounded = true;

  // ---- Parkour: tampilan memakai aturan yang sama dengan server; yang resmi tetap hasil server.
  let run: Run = newRun();
  let myPet: string | null = null;
  options.loadPet().then((id) => { if (!stopped) myPet = id; }, () => {});
  const parkour = createParkourHud({
    onCheckpoint: () => { sfx.unlock(); request('checkpoint'); },
    onSound: (name) => sfx.play(name),
  });
  const npcYaw = (x: number, z: number, near: boolean) => (near ? Math.atan2(x - NPC.x, z - NPC.z) : NPC.yaw);

  const quests = createQuestPanel({ load: options.loadQuests });
  const miniGames = createMiniGames();

  // ---- Mading dan Papan Juara: isinya digambar ke canvas lalu ditempel sebagai tekstur pada papan 3D di dunia.
  const signCanvas = (id: 'mading' | 'board') => { const c = document.createElement('canvas'); const z = view.signSize(id); c.width = z.width; c.height = z.height; return c; };
  const madingCanvas = signCanvas('mading'), boardCanvas = signCanvas('board');
  const madingImages = new Map<string, HTMLImageElement | 'missing'>();
  let madingTex: MadingTexState = { kind: 'loading' };
  const paintMading = () => { drawMading(madingCanvas, madingTex, madingImages); view.setSign('mading', madingCanvas); };
  const mading = createMadingUi();
  const setMading = (next: MadingTexState) => {
    madingTex = next; mading.set(next); paintMading();
    if (next.kind === 'ready') loadMadingImages(next.slots, madingImages, paintMading);
  };
  setMading(madingTex);
  fetch(MADING_URL, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('mading'); return r.json(); })
    .then((data) => { if (!stopped) setMading({ kind: 'ready', slots: parseMading(data) }); },
      () => { if (!stopped) setMading({ kind: 'error' }); });

  const board = createBoardUi((state) => { drawBoard(boardCanvas, state); view.setSign('board', boardCanvas); });
  board.set({ kind: 'loading' });
  let boardTimer: ReturnType<typeof setInterval> | undefined;
  const refreshBoard = () => {
    options.loadBoard().then((rows) => { if (!stopped) board.set({ kind: 'ready', rows }); },
      () => { if (!stopped && board.state().kind !== 'ready') board.set({ kind: 'error' }); });
  };
  refreshBoard();
  boardTimer = setInterval(refreshBoard, 60_000);

  // ---- arena tahfidz
  let arenas: { available: boolean; reason: string; list: ArenaSummary[] } = { available: false, reason: '', list: [] };
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const arenaPanel = createArenaPanel({
    touch,
    onAnswer: (matchId, round, choice) => connection?.send({ type: 'arenaAnswer', matchId, round, choice }) ?? false,
    onLeave: () => { connection?.send({ type: 'arenaLeave' }); },
  });
  const arenaHint = el('p', { class: 'arena-hint', role: 'status' });
  arenaHint.hidden = true;
  const arenaLabels = ARENAS.map(() => el('div', { class: 'arena-label' }, el('b', {})));
  const arenaLabelLayer = el('div', { class: 'world-labels', 'aria-hidden': 'true' }, ...arenaLabels);
  const labelText = (id: number) => {
    const s = arenas.list[id - 1];
    if (!arenas.available || !s) return arenaTitle(id);
    return `${arenaTitle(id)} · ${s.phase === 'empty' ? 'kosong' : s.phase === 'waiting' ? `${s.names[0] ?? 'santri'} menunggu` : 'sedang bertanding'}`;
  };

  const surface = el('div', { class: 'world-surface' }, view.canvas);
  const controls = createControls({
    surface,
    onLook: (dYaw, dPitch) => { orbit = rotateOrbit(orbit, dYaw, dPitch); },
    onZoom: (delta) => { orbit = rotateOrbit(orbit, 0, 0, delta); },
  });
  const zone = el('p', { class: 'world-zone', 'aria-live': 'polite' });
  const netStatus = el('p', { class: 'world-status', role: 'status' });
  const nameTag = el('p', { class: 'world-name' }, options.username ?? 'Santri');
  // Petunjuk tombol keyboard tidak ditampilkan di layar sentuh.
  const keyHint = window.matchMedia('(pointer: coarse)').matches ? '' : ' (E)';
  function useInteract() {
    const action = interact.dataset.action;
    if (!action) return;
    if (action === 'mading') mading.open();
    else if (action === 'npc') parkour.openDialog();
    else if (action.startsWith('relic:')) connection?.send({ type: 'claimSecret', item: action.slice(6) });
    else if (action.startsWith('arena:')) connection?.send({ type: 'arenaJoin', arena: Number(action.slice(6)) });
    else request(action as ActionRequest);
  }
  let followId: string | null = null;
  const admin = createAdminPanel({
    send: (action) => connection?.send({ type: 'admin', action }),
    players: () => hud.list(),
    follow: (id) => { followId = id; },
    unlockAll: () => options.adminUnlockAll?.() ?? Promise.reject(new Error('unavailable')),
    flyHold: (axis) => controls.setFlyHold(axis),
  });
  const interact = button('', 'interact', useInteract);
  interact.hidden = true;
  const help = el('p', { class: 'world-help' }, 'WASD: jalan · Shift: lari · Spasi: lompat · E: duduk/berdiri · Q: emote · Enter: chat · Mouse: kamera');
  // ---- menu HUD: di layar kecil semua tombol masuk satu laci agar tidak tabrakan; di layar lebar tampil sebagai baris.
  const toast = el('p', { class: 'world-toast', role: 'status' });
  toast.hidden = true;
  let toastTimer = 0;
  function showToast(text: string) {
    toast.textContent = text; toast.hidden = false;
    window.clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { toast.hidden = true; }, 5200);
  }
  const fsButton = button('', 'chip fs-toggle', () => {
    if (!fullscreenSupported()) { showToast('iPhone tidak mengizinkan layar penuh dari web. Ketuk Bagikan lalu "Tambah ke Layar Utama", buka dari ikonnya untuk tampilan penuh.'); return; }
    void toggleFullscreen().then((ok) => { if (!ok) showToast('Browser menolak layar penuh. Coba lagi.'); });
  });
  function syncFs() {
    const on = isFullscreen();
    fsButton.textContent = on ? '⤡' : '⛶';
    fsButton.setAttribute('aria-label', on ? 'Keluar layar penuh' : 'Layar penuh');
    fsButton.title = on ? 'Keluar layar penuh' : 'Layar penuh';
    fsButton.setAttribute('aria-pressed', String(on));
  }
  syncFs();
  const stopFsWatch = onFullscreenChange(syncFs);
  const menuButton = button('☰ Menu', 'chip menu-toggle', () => setMenu(!box.classList.contains('menu-open')), { 'aria-expanded': 'false', 'aria-controls': 'hud-menu' });
  function setMenu(open: boolean) { box.classList.toggle('menu-open', open); menuButton.setAttribute('aria-expanded', String(open)); }
  const socialBar = hud.elements.find((e) => e.classList.contains('social-bar'))!;
  const menu = el('div', { class: 'hud-menu', id: 'hud-menu' },
    socialBar, quests.toggleButton, miniGames.toggleButton, audioPanel.elements[0]!, admin.elements[0]!,
    button('Kembali ke awal', 'chip', () => { request('respawn'); orbit = defaultOrbit(); }),
    button('Lobi', 'chip', () => options.onLobby()));
  // Memilih satu menu menutup laci supaya panel yang terbuka tidak tertimpa.
  menu.addEventListener('click', (e) => { if (e.target instanceof HTMLButtonElement) setMenu(false); });
  const box = el('div', { class: 'screen screen-world' }, surface,
    el('div', { class: 'world-top' },
      el('div', { class: 'world-title' }, zone, nameTag, netStatus),
      el('div', { class: 'hud-right' }, fsButton, menuButton, menu)),
    ...(options.notice ? [el('p', { class: 'world-notice', role: 'alert' }, options.notice)] : []),
    toast, help, interact, arenaHint, admin.elements[1]!, controls.element, arenaLabelLayer, audioPanel.elements[1]!, quests.panel, miniGames.panel, ...parkour.elements, ...mading.elements, ...hud.elements.filter((e) => e !== socialBar), arenaPanel.element);
  // Ketuk area dunia menutup laci.
  surface.addEventListener('pointerdown', () => setMenu(false));
  // Setelah diklik, fokus dilepas agar Spasi berarti lompat, bukan menekan tombol itu lagi.
  box.addEventListener('click', (e) => { if (e.detail > 0 && e.target instanceof HTMLButtonElement) e.target.blur(); });
  root.replaceChildren(box);

  function onKey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); hud.openChat(); }
    else if (e.code === 'KeyQ') hud.toggleWheel();
    else if (e.code === 'Escape') { setMenu(false); hud.closePanels(); parkour.closeDialog(); quests.close(); miniGames.close(); }
    else if (e.code === 'KeyE') useInteract();
    else if (hud.wheelOpen() && /^Digit\d$/.test(e.code)) {
      const emote = EMOTES[(Number(e.code.slice(5)) + 9) % 10];
      if (emote) { request(emote.id); hud.closePanels(); }
    }
  }
  window.addEventListener('keydown', onKey);

  function setStatus(status: ConnectionStatus | { state: 'unavailable'; reason: string }) {
    box.dataset.net = status.state;
    const text = status.state === 'online' ? 'Multiplayer: tersambung'
      : status.state === 'connecting' ? 'Menyambung ke server…'
      : status.state === 'reconnecting' ? 'Server tidak terhubung. Kamu bermain sendiri; mencoba lagi…'
      : `Mode sendiri. ${'reason' in status ? status.reason : ''}`;
    netStatus.textContent = text;
    if (status.state !== 'online') {
      remotes.reset(); myId = '';
      hud.setOnline(false, 'Chat perlu server game');
      arenas = { available: false, reason: '', list: [] };
      arenaPanel.update(null);
      box.classList.remove('in-arena');
      // Tanpa server tidak ada pertandingan: lepaskan dari kursi.
      if (predictor.sim.activity?.kind === 'arena') predictor.reset(leaveArenaSeat(predictor.sim));
    }
  }

  let owned = new Set<string>();
  let wasInRoom = false;
  function onMessage(message: ServerMessage) {
    if (message.type === 'welcome') {
      myId = message.you;
      nameTag.textContent = message.name;
      predictor.reset(message.sim);
      predictor.setMode(NO_ADMIN); admin.setMode(NO_ADMIN); followId = null;
      owned = new Set(message.secret ?? []); predictor.setBoost(boostFor(owned.size));
      admin.setAdmin(message.admin === true);
      run = newRun();
      remotes.reset();
      hud.setOnline(true, '');
      hud.setPlayers(message.players);
      if (message.muted) hud.system('Chat kamu sedang dinonaktifkan oleh moderator.');
    } else if (message.type === 'secret') {
      owned = new Set(message.items); predictor.setBoost(message.boost); interact.dataset.action = '';
    } else if (message.type === 'adminMode') {
      predictor.setMode(message.mode); admin.setMode(message.mode);
    } else if (message.type === 'state') {
      predictor.reconcile(message.sim, message.ack);
      remotes.push(message.time, message.players, performance.now());
    } else if (message.type === 'run') {
      run = message.run;
      if (message.run.status === 'finished') setTimeout(quests.refresh, 1500);
      if (message.run.status === 'finished') parkour.setResult({ best: message.best, record: message.record, saved: message.saved });
    } else if (message.type === 'arenas') arenas = message;
    else if (message.type === 'match') {
      const seated = box.classList.contains('in-arena');
      arenaPanel.update(message.match);
      if (message.match?.outcome) { const k = message.match.outcome.kind; if (k !== 'cancelled') sfx.play(k === 'win' ? 'win' : k === 'loss' ? 'lose' : 'draw'); }
      if (message.match?.outcome?.saved) { setTimeout(refreshBoard, 1500); setTimeout(quests.refresh, 2500); }
      box.classList.toggle('in-arena', !!message.match);
      if (message.match && !seated) {
        hud.closePanels();
        // Kamera diarahkan menyerong agar kedua kursi terlihat.
        orbit = { yaw: message.match.you === 0 ? 0.55 : -0.55, pitch: 0.42, distance: 5.2 };
      }
    } else if (message.type === 'join') hud.join(message.player);
    else if (message.type === 'leave') hud.leave(message.id);
    else if (message.type === 'chat') hud.receiveChat(message.from, message.name, message.text, message.from === myId);
    else if (message.type === 'blocked') hud.setBlocked(message.id, message.blocked);
    else if (message.type === 'notice') hud.system(message.text);
  }

  const url = options.multiplayer.url;
  if (url) {
    connection = createConnection({ url, getToken: options.multiplayer.getToken, onMessage, onStatus: (s) => { if (!stopped) setStatus(s); } });
  } else setStatus({ state: 'unavailable', reason: options.multiplayer.problem ?? '' });

  function destroy() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
    stopFsWatch(); window.clearTimeout(toastTimer);
    arenaPanel.dispose();
    clearInterval(boardTimer);
    mading.dispose(); audioPanel.dispose(); murottal.dispose(); sfx.dispose();
    window.removeEventListener('pointerdown', unlockAudio); window.removeEventListener('keydown', unlockAudio);
    connection?.close();
    controls.dispose();
    view.dispose();
  }
  view.canvas.addEventListener('webglcontextlost', () => { if (!stopped) { destroy(); options.onUnsupported(); } });

  function others(now: number): ActorView[] {
    const out: ActorView[] = [];
    for (const [id, s] of remotes.sample(now)) {
      const player = hud.player(id);
      if (!player) continue;
      // Emote pemain yang diblokir tidak ditampilkan.
      const hidden = player.blocked && EMOTES.some((e) => e.id === s.anim);
      out.push({ ...s, look: player.look, anim: hidden ? 'idle' : s.anim, pet: player.blocked ? null : player.pet });
    }
    return out;
  }

  function frame(now: number) {
    const dt = Math.min(0.25, previous === null ? 0 : (now - previous) / 1000);
    previous = now;
    time += dt;
    const scaled = quality.sample(dt * 1000);
    if (scaled !== null) view.setRenderScale(scaled);
    const input = controls.read();
    const online = connection?.isOnline() ?? false;
    // Aksi ikut dalam aliran input supaya urutannya sama di client dan server.
    const command = { seq: ++seq, dt, ...input, yaw: orbit.yaw, ...(queued ? { action: queued } : {}), ...(queued === 'checkpoint' ? { cp: run.cp, course: run.course } : {}) };
    predictor.apply(command, online);
    run = advance(run, predictor.sim, dt, queued === 'respawn');
    predictor.setRunning(run.status === 'running');
    queued = undefined;
    if (online && now - lastSent >= SEND_EVERY_MS) {
      const commands = predictor.takeUnsent();
      if (commands.length) connection!.send({ type: 'input', commands });
      lastSent = now;
    }

    const sim = predictor.view(dt);
    // Efek suara dari keadaan simulasi (hanya terdengar setelah pemain berinteraksi).
    if (!sim.activity && sim.grounded && sim.speed > 0.5) { stepClock -= dt * (sim.speed > 5 ? 1.4 : 1); if (stepClock <= 0) { sfx.play('step'); stepClock = 0.42; } }
    if (wasGrounded && !sim.grounded) sfx.play('jump'); else if (!wasGrounded && sim.grounded) sfx.play('land');
    wasGrounded = sim.grounded;
    birdClock -= dt; if (birdClock <= 0) { sfx.play('bird'); birdClock = 5 + Math.random() * 9; }
    sfx.water(Math.max(0, 1 - Math.max(0, Math.hypot(sim.x - POOL.x, sim.z - POOL.z) - 8) / 20));
    const me: ActorView = {
      id: myId, look: options.character, x: sim.x, y: sim.y, z: sim.z, yaw: sim.yaw, distance: sim.distance,
      anim: animationOf(sim), pet: myPet, seatY: sim.activity?.kind === 'sit' || sim.activity?.kind === 'arena' ? sim.y : null,
    };
    const remote = others(performance.now());
    // NPC Faiz Muharram: karakter tanpa mata (dari pembangun karakter yang sama), menoleh ke pemain yang dekat.
    const toNpc = Math.hypot(NPC.x - sim.x, NPC.z - sim.z);
    const npcActor: ActorView = { id: 'npc-faiz', look: NPC_LOOK, x: NPC.x, y: NPC.y, z: NPC.z, yaw: npcYaw(sim.x, sim.z, toNpc < 12), distance: 0, anim: parkour.isDialogOpen() ? 'talk' : 'idle', seatY: null };
    const staged = toNpc < 60 ? [...remote, npcActor] : remote;
    // Spectator: kamera mengikuti pemain lain bila admin memilihnya (dan dia masih ada).
    const followed = followId ? remote.find((a) => a.id === followId) : undefined;
    if (followId && !followed && !hud.player(followId)) { followId = null; admin.stopFollowing(); }
    const camTarget = followed ?? me;
    const eyeHeight = camTarget.seatY !== null ? { ...camTarget, y: camTarget.y - 0.4 } : camTarget;
    view.render(me, staged, cameraFor(orbit, eyeHeight), time);
    hud.placeLabels(remote.map((a) => ({
      id: a.id, distance: Math.hypot(a.x - me.x, a.z - me.z),
      screen: view.project(a.x, a.seatY !== null ? a.seatY + 1.15 : a.y + 2.02, a.z),
    })));

    // Tombol interaksi: berdiri bila duduk, atau duduk bila dekat bangku kosong.
    const taken = new Set(remote.flatMap((a) => {
      if (a.seatY === null) return [];
      const i = SEATS.findIndex((s) => Math.hypot(s.x - a.x, s.z - a.z) < 0.2);
      return i < 0 ? [] : [i];
    }));
    // Tombol masuk arena hanya muncul bila permintaan itu memang bisa diterima server.
    const here = sim.activity ? null : arenaAt(sim.x, sim.z);
    const room = here === null ? undefined : arenas.list[here - 1];
    const canJoin = online && arenas.available && room && room.phase !== 'playing' && sim.grounded;
    const madingDistance = Math.hypot(MADING.x - sim.x, MADING.z - 2 - sim.z);
    const relic = !sim.activity && sim.grounded ? nearestRelic(sim) : null;
    const action = relic ? `relic:${relic.id}` : sim.activity?.kind === 'arena' || sim.activity?.kind === 'slide' ? '' : sim.activity?.kind === 'sit' ? 'stand'
      : sim.grounded && !sim.activity && canSlide(sim) ? 'slide'
      : canJoin ? `arena:${here}` : sim.grounded && toNpc < 4 && !sim.activity ? 'npc'
      : sim.grounded && madingDistance < 7 && !sim.activity ? 'mading'
      : sim.grounded && nearestSeat(sim, taken) !== null ? 'bench' : '';
    if (interact.dataset.action !== action) {
      interact.dataset.action = action;
      const label = action.startsWith('arena:') ? `Duduk di ${arenaTitle(Number(here))}` : action.startsWith('relic:') ? (owned.has(action.slice(6)) ? `${SECRET_ITEMS.find((i) => i.id === action.slice(6))?.name} (sudah diambil)` : `Ambil ${SECRET_ITEMS.find((i) => i.id === action.slice(6))?.name}`) : action === 'mading' ? 'Lihat Demo Mading' : action === 'npc' ? 'Bicara dengan Faiz' : action === 'stand' ? 'Berdiri' : action === 'slide' ? 'Meluncur di perosotan' : 'Duduk di bangku';
      interact.textContent = action ? `${label}${keyHint}` : '';
      interact.hidden = !action;
    }
    const hint = here === null || arenaPanel.isOpen() ? ''
      : !online ? 'Pertandingan arena perlu sambungan ke server game.'
      : !arenas.available ? arenas.reason
      : room?.phase === 'playing' ? 'Arena ini sedang dipakai. Cari arena lain.' : '';
    if (arenaHint.textContent !== hint) { arenaHint.textContent = hint; arenaHint.hidden = !hint; }
    arenaPanel.tick();
    parkour.update(run);
    if (parkour.isDialogOpen() && toNpc > 7) parkour.closeDialog();
    parkour.placeLabel(toNpc < 26 && !arenaPanel.isOpen() ? view.project(NPC.x, NPC.y + 2.15, NPC.z) : null, Math.min(1.2, Math.max(0.6, 14 / Math.max(toNpc, 1))));
    ARENAS.forEach((a, i) => {
      const distance = Math.hypot(a.x - me.x, a.z - me.z);
      const screen = distance < 30 && !arenaPanel.isOpen() ? view.project(a.x, 4.2, a.z - ARENA_HZ) : null;
      const tag = arenaLabels[i]!;
      tag.hidden = !screen;
      if (!screen) return;
      tag.style.transform = `translate(${Math.round(screen.x)}px, ${Math.round(screen.y)}px) translate(-50%, -100%)`;
      const text = labelText(a.id);
      if (tag.firstElementChild!.textContent !== text) tag.firstElementChild!.textContent = text;
    });

    const inRoom = inSecretRoom(sim);
    if (inRoom && !wasInRoom) hud.system('🤫 Kamu menemukan ruang rahasia di bawah kolam! Ambil relik untuk menambah kecepatan lari.');
    wasInRoom = inRoom;
    const name = inRoom ? 'Ruang Rahasia' : zoneAt(sim.x, sim.z);
    if (zone.textContent !== name) zone.textContent = name;
    // Dipakai tes otomatis.
    box.dataset.x = sim.x.toFixed(2); box.dataset.y = sim.y.toFixed(2); box.dataset.z = sim.z.toFixed(2);
    box.dataset.yaw = orbit.yaw.toFixed(3); box.dataset.anim = me.anim;
    box.dataset.remotes = JSON.stringify(remote.map((a) => ({ id: a.id, x: +a.x.toFixed(2), z: +a.z.toFixed(2), y: +a.y.toFixed(2), anim: a.anim })));
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return { destroy, isDirty: () => false };
}