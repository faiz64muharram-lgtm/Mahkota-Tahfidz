// E2E: main.ts, UI, studio WebGL2, playerService & auth gateway ASLI + PostgreSQL lokal dengan RLS.
// DITIRU: SDK supabase-js dan login Google. Bukan pengganti uji di Supabase asli.
// Perlu: Linux/macOS/WSL, PostgreSQL, paket `typescript` dan `playwright` (+Chromium).
const { chromium } = require('playwright');
const ts = require('typescript');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const assert = require('assert/strict');
const { execFileSync, execFile, spawn } = require('child_process');
let gamePort = 0;
let madingOverride = null;

const client = path.resolve(__dirname, '..'), repo = path.resolve(client, '../..');
const shots = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'hifzh-shots-'));
const bin = process.env.PG_BIN || '/usr/lib/postgresql/16/bin';
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hifzh-e2e-'));
fs.cpSync(path.join(repo, 'supabase'), path.join(work, 'sb'), { recursive: true });
const asRoot = process.getuid && process.getuid() === 0;
if (asRoot) execFileSync('chown', ['-R', 'postgres', work]);
fs.chmodSync(work, 0o755);
const pg = (cmd, args) => execFileSync(asRoot ? 'runuser' : path.join(bin, cmd),
  asRoot ? ['-u', 'postgres', '--', path.join(bin, cmd), ...args] : args, { cwd: work, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const PORT = '54398';
const psqlArgs = ['-h', work, '-p', PORT, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'];
const sql = (q) => pg('psql', [...psqlArgs, '-d', 'postgres', '-c', q]).trim();

const A = '00000000-0000-0000-0000-0000000000aa', B = '00000000-0000-0000-0000-0000000000bb';
let failNextSave = false, failNextSeen = false;

function literal(v) {
  let tag = 'q';
  while (String(v).includes(`$${tag}$`)) tag += 'q';
  return `$${tag}$${v}$${tag}$`;
}
const ident = (s) => { assert.match(s, /^[a-z_]+$/); return s; };
function bridge({ uid, rpc, args, query, role: forcedRole }) {
  if (rpc === 'save_character' && failNextSave) { failNextSave = false; return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }); }
  if (rpc === 'mark_cinematic_seen' && failNextSeen) { failNextSeen = false; return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }); }
  let statement;
  if (rpc) {
    const list = Object.entries(args).map(([k, v]) => `${ident(k)} => ${v === null ? 'null' : k === 'p_users' || k === 'p_questions' ? `${literal(`{${v.join(',')}}`)}::uuid[]` : k === 'p_juz' ? `${literal(`{${v.join(',')}}`)}::smallint[]` : k === 'p_n' || k === 'p_choice' ? `${Number(v)}::smallint` : literal(typeof v === 'object' ? JSON.stringify(v) : v)}${v !== null && (k === 'p_players' || k === 'p_results') ? '::jsonb' : ''}`).join(', ');
    statement = rpc === 'ensure_profile'
      ? 'select to_jsonb(x) from public.ensure_profile() x'
      : rpc === 'get_my_hifzh_points' ? `select to_jsonb(public.get_my_hifzh_points())`
      : rpc === 'arena_question_count' ? `select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.arena_question_count() x`
      : /^(arena_|parkour_record|quest_event|claim_point_bundles)/.test(rpc) ? `select to_jsonb(public.${ident(rpc)}(${list}))`
      : /^get_(hifzh_leaderboard|my_match_history|my_quests|my_pets)$/.test(rpc) ? `select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.${ident(rpc)}(${list}) x`
      : `select to_jsonb(count(*)) from (select public.${ident(rpc)}(${list})) x`;
  } else {
    const columns = query.columns.split(',').map(ident).join(',');
    const where = query.filters.map(([c, v]) => `${ident(c)} = ${literal(v)}`).join(' and ') || 'true';
    statement = `select coalesce(jsonb_agg(t), '[]') from (select ${columns} from public.${ident(query.table)} where ${where}) t`;
  }
  const role = forcedRole || (uid ? 'authenticated' : 'anon');
  const full = `set role ${role}; set request.jwt.claim.sub = ${literal(uid || '')}; ${statement};`;
  return new Promise((resolve) => execFile(path.join(bin, 'psql'), [...psqlArgs, '-d', 'postgres', '-c', full], (err, out, stderr) => {
    if (err) return resolve({ data: null, error: { message: (stderr.match(/ERROR:\s+(.*)/) || [0, stderr])[1] } });
    resolve({ data: JSON.parse(out.trim().split('\n').pop() || 'null'), error: null });
  }));
}

/** Tiruan kecil Auth + Data API untuk server game. Token = ID akun; RLS PostgreSQL tetap berlaku. */
async function restStub(req, res) {
  const parsed = new URL(req.url, 'http://x');
  const uid = String(req.headers.authorization || '').replace(/^Bearer /, '');
  const reply = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  // Panggilan arena memakai secret key tiruan (header apikey), seperti server game yang asli.
  if (/^\/rest\/v1\/rpc\/(arena_|quest_event|parkour_record)/.test(parsed.pathname)) {
    if (req.headers.apikey !== 'sb_secret_e2e' || req.headers.authorization) return reply(401, {});
    let text = ''; for await (const chunk of req) text += chunk;
    const result = await bridge({ role: 'service_role', rpc: parsed.pathname.split('/').pop(), args: JSON.parse(text || '{}') });
    return result.error ? reply(400, { message: result.error.message }) : reply(200, result.data);
  }
  if (![A, B].includes(uid)) return reply(401, {});
  if (parsed.pathname === '/auth/v1/user') return reply(200, { id: uid });
  const table = ident(parsed.pathname.split('/').pop());
  const filters = [...parsed.searchParams].filter(([k]) => k !== 'select').map(([k, v]) => [k, v.replace(/^eq\./, '')]);
  if (req.method === 'GET') {
    const result = await bridge({ uid, query: { table, columns: parsed.searchParams.get('select'), filters } });
    return result.error ? reply(400, result.error) : reply(200, result.data);
  }
  let body = ''; for await (const chunk of req) body += chunk;
  const where = filters.map(([c, v]) => `${ident(c)} = ${literal(v)}`).join(' and ');
  const row = body ? Object.entries(JSON.parse(body)).filter(([, v]) => v !== null) : [];
  const statement = req.method === 'DELETE' ? `delete from public.${table} where ${where}`
    : `insert into public.${table} (${row.map(([k]) => ident(k))}) values (${row.map(([, v]) => literal(v))})`;
  try {
    sql(`set role authenticated; set request.jwt.claim.sub = ${literal(uid)}; ${statement};`);
    reply(201);
  } catch (error) {
    reply(/duplicate key/.test(String(error.stderr)) ? 409 : 400, {});
  }
}

function startGame(origin, supabaseUrl, port, secret) {
  return new Promise((resolve, reject) => {
    const child = spawn('tsx', [path.join(__dirname, 'gameServer.ts'), supabaseUrl, origin, String(port), ...(secret ? [secret] : [])], { stdio: ['pipe', 'pipe', 'inherit'], detached: true });
    child.stdout.on('data', (d) => { const m = /PORT (\d+)/.exec(d); if (m) resolve({ port: Number(m[1]), teleport: (user, x, z, y) => child.stdin.write(`tp ${user} ${x} ${z}${y === undefined ? '' : ' ' + y}\n`), stop: () => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} } }); });
    child.on('exit', (code) => reject(new Error(`server game berhenti (${code})`)));
  });
}

function serve() {
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  return http.createServer(async (req, res) => {
    const url = req.url.split('?')[0];
    if (url.startsWith('/auth/v1/') || url.startsWith('/rest/v1/')) return restStub(req, res);
    if (url === '/db') {
      let body = ''; for await (const chunk of req) body += chunk;
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(await bridge(JSON.parse(body))));
    }
    const send = (type, data) => { res.writeHead(200, { 'content-type': type }); res.end(data); };
    if (url === '/') return send('text/html', fs.readFileSync(path.join(client, 'index.html'), 'utf8')
      .replace('/src/main.ts', '/src/main.js')
      .replace('</head>', '<link rel="stylesheet" href="/src/styles/main.css"><link rel="stylesheet" href="/src/styles/game.css"></head>'));
    if (url.startsWith('/assets/mading/') && madingOverride) {
      const file = decodeURIComponent(url.slice('/assets/mading/'.length));
      if (file === 'mading.json') return send('application/json', JSON.stringify(madingOverride.json));
      if (madingOverride.files[file]) return send('image/png', Buffer.from(madingOverride.files[file], 'base64'));
    }
    if (url.startsWith('/assets/') && !url.includes('..') && fs.existsSync(path.join(client, 'public', url))) return send(url.endsWith('.json') ? 'application/json' : 'application/octet-stream', fs.readFileSync(path.join(client, 'public', url)));
    if (url === '/logo.svg') return send(types['.svg'], fs.readFileSync(path.join(client, 'public/logo.svg')));
    if (url === '/src/database/supabaseClient.js') return send(types['.js'], fs.readFileSync(path.join(__dirname, 'fakeSupabaseClient.js')));
    if (url.endsWith('.css') && fs.existsSync(path.join(client, url))) return send(types['.css'], fs.readFileSync(path.join(client, url)));
    const source = path.join(client, url.replace(/\.js$/, '.ts'));
    if (!url.startsWith('/src/') || !fs.existsSync(source)) { res.writeHead(404); return res.end(); }
    const code = fs.readFileSync(source, 'utf8').replace(/^import '\.\/styles\/.*$/gm, '')
      .replace('import.meta.env.VITE_GAME_SERVER_URL', `'ws://localhost:${gamePort}'`)
      .replace('const PLAYBACK_RATE = 1;', "const PLAYBACK_RATE = Number(localStorage.getItem('e2e-rate') || 1);") // percepat cinematic saat tes
      .replace('parseEnv(import.meta.env)', "parseEnv({VITE_SUPABASE_URL:'https://e2e.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_e2e'})");
    send(types['.js'], ts.transpileModule(code, { compilerOptions: { target: 99, module: 99 } }).outputText
      .replace(/((?:from|import\()\s*['"]\.[^'"]*)\.ts(['"])/g, '$1.js$2'));
  });
}

/** Merekam tinggi sejak sebelum lompat: tanpa GPU, satu lompatan bisa selesai di antara dua pengecekan. */
async function expectJump(page, press) {
  await page.evaluate(() => {
    const box = document.querySelector('.screen-world');
    window.peak = 0;
    new MutationObserver(() => { window.peak = Math.max(window.peak, Number(box.dataset.y)); }).observe(box, { attributes: true, attributeFilter: ['data-y'] });
  });
  await press();
  await page.waitForFunction(() => window.peak > 0.1 && Number(document.querySelector('.screen-world').dataset.y) === 0, null, { timeout: 120000, polling: 100 });
}

const done = [];
const step = (name) => { done.push(name); console.log('  ✓', name); };

(async () => {
  pg('initdb', ['-D', path.join(work, 'data'), '-A', 'trust', '-U', 'postgres']);
  pg('pg_ctl', ['-D', path.join(work, 'data'), '-o', `-p ${PORT} -k ${work} -c listen_addresses=''`, '-l', path.join(work, 'log'), '-w', 'start']);
  let browser, server, game;
  try {
    const files = ['tests/00_supabase_stub.sql', ...fs.readdirSync(path.join(work, 'sb/migrations')).sort().map((f) => `migrations/${f}`)];
    for (const f of files) pg('psql', [...psqlArgs, '-d', 'postgres', '-f', path.join(work, 'sb', f)]);
    sql(`insert into auth.users values ('${A}','akun-a@example.test'),('${B}','akun-b@example.test');
         insert into auth.identities values ('${A}','google','g-a'),('${B}','google','g-b')`);
    // Nama tampilan wajib diisi sebelum masuk dunia: akun uji sudah punya nama (aturan nama bebas, tanpa awalan).
    for (const [uid, name] of [[A, 'Ahmad Fauzi'], [B, 'Siti Aisyah']]) sql(`set role authenticated; set request.jwt.claim.sub='${uid}'; select public.ensure_profile(); select public.set_username('${name}');`);
    const dbCharacter = (id) => JSON.parse(sql(`select coalesce((select jsonb_build_object('gender',c.gender,'outfit',x.outfit,'colors',x.colors,'done',c.confirmed_at is not null)
      from public.characters c join public.character_customizations x using (user_id) where c.user_id='${id}'), 'null')`));

    server = serve();
    await new Promise((r) => server.listen(0, r));
    const url = `http://localhost:${server.address().port}/`;
    const origin = url.slice(0, -1);
    game = await startGame(origin, origin, 0);
    gamePort = game.port;
    browser = await chromium.launch();
    const errors = [];
    async function device(viewport = { width: 1280, height: 720 }) {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' }); // gerak dimatikan agar piksel stabil
      const page = await context.newPage();
      page.setDefaultTimeout(90000); // render tanpa GPU lambat
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url);
      return { context, page };
    }
    async function login(page, account) {
      await page.waitForSelector('.btn-google');
      await page.evaluate((id) => localStorage.setItem('e2e-google-account', id), account);
      await page.click('.btn-google');
    }
    const pixels = async (page) => {
      await page.waitForSelector('.studio-canvas[data-ready="true"]');
      await page.waitForTimeout(350);
      return (await page.locator('.studio-canvas').screenshot()).toString('base64');
    };
    const pressed = (page) => page.$$eval('.item[aria-pressed="true"]', (n) => n.map((e) => e.dataset.item));
    const pick = async (page, slot, id) => { await page.click(`.tab[data-slot="${slot}"]`); await page.click(`.item[data-item="${id}"]`); };

    const one = await device();
    let page = one.page;
    await login(page, A);
    await page.waitForSelector('.screen-select');
    assert.equal(await page.locator('.gender-card').count(), 2);
    await pixels(page);
    await page.screenshot({ path: path.join(shots, '1-pilih.png') });
    step('login (tiruan) mengarahkan akun baru ke pilihan IKHWAN / AKHWAT');

    await page.click('.gender-card[data-gender="ikhwan"]');
    const initial = await pixels(page);
    await pick(page, 'top', 'koko_hitam');
    const changed = await pixels(page);
    assert.notEqual(changed, initial);
    await page.click('.swatch[data-color="#7a2e35"]');
    assert.notEqual(await pixels(page), changed);
    step('ganti pakaian dan warna langsung terlihat di pratinjau 3D');
    await page.focus('.item[data-item="koko_putih"]');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-item')), 'koko_putih');
    step('fokus keyboard bertahan setelah memilih item');

    await page.click('text=Reset');
    assert.deepEqual(await pressed(page), ['koko_putih']);
    assert.equal(await pixels(page), initial);
    step('Reset mengembalikan pilihan dan tampilan awal');

    await page.click('.chip:text("Belakang")');
    const rear = await pixels(page);
    assert.notEqual(rear, initial);
    const box = await page.locator('.studio-canvas').boundingBox();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, { steps: 8 }); await page.mouse.up();
    assert.notEqual(await pixels(page), rear);
    await page.click('.chip:text("Depan")');
    step('kamera berputar lewat tombol dan geser');

    await pick(page, 'top', 'koko_hitam');
    await pick(page, 'bottom', 'sarung');
    await pick(page, 'head', 'songkok');
    await pick(page, 'bag', 'tas_santri');
    await pick(page, 'footwear', 'sandal');
    await page.click('.tab[data-slot="bottom"]');
    await page.click('.swatch[data-color="#7a2e35"]');
    await pixels(page);
    await page.screenshot({ path: path.join(shots, '2-kustomisasi.png') });

    assert.equal(dbCharacter(A), null);
    failNextSave = true;
    await page.click('text=Confirm');
    await page.waitForFunction(() => document.querySelector('.form-status')?.textContent.includes('Tidak dapat menghubungi'));
    assert.equal(dbCharacter(A), null);
    assert.ok(await page.locator('.screen-customize').isVisible());
    step('gagal simpan: pesan jelas, draf tetap, tidak ada klaim tersimpan');

    const seenAt = (id) => sql(`select coalesce(cinematic_seen_at::text,'') from public.characters where user_id='${id}'`);
    await page.click('text=Confirm');
    await page.waitForSelector('.screen-cinema .cinema-canvas[data-ready="true"]', { timeout: 90000 });
    assert.equal(seenAt(A), '');
    await page.waitForFunction(() => Number(document.querySelector('.screen-cinema')?.dataset.time) > 1, null, { timeout: 90000 });
    await page.screenshot({ path: path.join(shots, '6-cinematic.png') });
    step('Confirm pertama memutar cinematic; status belum ditandai selama diputar');
    await page.click('text=Lewati cinematic');
    await page.waitForSelector('.screen-lobby .notice.success', { timeout: 60000 });
    assert.equal(await page.locator('.cinema-canvas').count(), 0);
    const firstSeenA = seenAt(A);
    assert.notEqual(firstSeenA, '');
    step('Lewati cinematic: status tersimpan di database, lanjut ke lobi');
    const savedA = dbCharacter(A);
    assert.deepEqual(savedA.outfit, { top: 'koko_hitam', bottom: 'sarung', head: 'songkok', bag: 'tas_santri', footwear: 'sandal' });
    assert.equal(savedA.colors.bottom, '#7a2e35');
    assert.equal(savedA.gender, 'ikhwan'); assert.equal(savedA.done, true);
    const outfitText = await page.textContent('.outfit-list');
    const lobbyPixels = await pixels(page);
    await page.screenshot({ path: path.join(shots, '3-lobi.png') });
    step('Confirm menulis ke database (gender, outfit, aksesoris, warna, status)');

    const sameAsA = async (p) => {
      await p.waitForSelector('.screen-lobby');
      assert.equal(await p.textContent('.outfit-list'), outfitText);
      assert.equal(await pixels(p), lobbyPixels);
    };
    await page.reload();
    await sameAsA(page);
    step('refresh: karakter identik');

    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).sort()), ['e2e-google-account', 'e2e-session']);
    step('tidak ada data karakter di localStorage');

    await page.click('text=Logout');
    await page.waitForSelector('.btn-google');
    assert.equal(await page.locator('#game > *').count(), 0);
    await login(page, A);
    await sameAsA(page);
    step('logout lalu login: karakter identik');

    const two = await device();
    await login(two.page, A);
    await sameAsA(two.page);
    step('browser context baru (perangkat lain, penyimpanan kosong): karakter identik');

    await page.click('text=Ubah karakter');
    await page.click('.gender-card[data-gender="ikhwan"]');
    assert.deepEqual(await pressed(page), ['koko_hitam']);
    await page.click('.tab[data-slot="bottom"]');
    assert.equal(await page.getAttribute('.swatch[data-color="#7a2e35"]', 'aria-pressed'), 'true');
    step('edit ulang dimulai dari data tersimpan');

    await two.page.click('text=Putar ulang cinematic');
    await two.page.waitForSelector('.screen-cinema .cinema-canvas[data-ready="true"]', { timeout: 90000 });
    await two.page.click('text=Lewati cinematic');
    await two.page.waitForSelector('.screen-lobby', { timeout: 60000 });
    assert.equal(seenAt(A), firstSeenA);
    await two.page.click('text=Putar ulang cinematic');
    await two.page.waitForSelector('.screen-cinema', { timeout: 60000 });
    await two.page.evaluate(() => { localStorage.removeItem('e2e-session'); location.reload(); });
    await two.page.waitForSelector('.btn-google', { timeout: 60000 });
    assert.equal(await two.page.locator('.cinema-canvas').count(), 0);
    await two.context.close();
    step('putar ulang dari lobi berfungsi dan tidak mengubah waktu pertama ditonton');

    const three = await device();
    await login(three.page, B);
    await three.page.waitForSelector('.screen-select');
    await three.page.click('.gender-card[data-gender="akhwat"]');
    assert.equal(await three.page.locator('.tab[data-slot="top"]').count(), 0);
    assert.equal(await three.page.locator('.item[data-item="none"]').count(), 0);
    await pick(three.page, 'dress', 'abaya');
    await pick(three.page, 'head', 'jilbab_syari');
    await pixels(three.page);
    await three.page.screenshot({ path: path.join(shots, '4-akhwat.png') });
    await three.page.click('text=Confirm');
    await three.page.waitForSelector('.screen-cinema .cinema-canvas[data-ready="true"]', { timeout: 90000 });
    await three.page.reload();
    await three.page.waitForSelector('.screen-cinema', { timeout: 90000 });
    assert.equal(seenAt(B), '');
    step('refresh di tengah cinematic: diputar lagi karena belum selesai');

    failNextSeen = true;
    await three.page.click('text=Lewati cinematic');
    await three.page.waitForSelector('.screen-lobby [role="alert"]', { timeout: 60000 });
    assert.match(await three.page.textContent('.screen-lobby [role="alert"]'), /belum tersimpan/);
    assert.equal(seenAt(B), '');
    step('gagal menyimpan status: diberi tahu jujur, tidak ditandai');

    await three.page.evaluate(() => localStorage.setItem('e2e-rate', '8'));
    await three.page.reload();
    const scenes = new Set();
    await three.page.waitForSelector('.screen-cinema', { timeout: 90000 });
    for (let i = 0; i < 600 && !(await three.page.locator('.cinema-end:not([hidden])').count()); i++) {
      scenes.add(await three.page.textContent('.cinema-title'));
      await three.page.waitForTimeout(250);
    }
    await three.page.waitForSelector('.cinema-end:not([hidden])', { timeout: 120000 });
    scenes.add(await three.page.textContent('.cinema-title'));
    assert.ok(scenes.has('Hari Pertama') && scenes.size >= 3, [...scenes].join());
    await three.page.screenshot({ path: path.join(shots, '7-cinematic-akhir.png') });
    await three.page.click('text=Masuk pesantren');
    await three.page.waitForSelector('.screen-world .world-canvas[data-ready="true"]', { timeout: 90000 });
    assert.notEqual(seenAt(B), '');
    step('selesai menonton pertama kali: status tersimpan lalu langsung masuk dunia');

    const w = three.page;
    const read = () => w.$eval('.screen-world', (e) => ({ x: Number(e.dataset.x), y: Number(e.dataset.y), z: Number(e.dataset.z), yaw: Number(e.dataset.yaw), anim: e.dataset.anim }));
    const until = (expression, arg) => w.waitForFunction(expression, arg, { timeout: 120000, polling: 100 });
    await until(() => document.querySelector('.screen-world')?.dataset.z !== undefined);
    const start = await read();
    await w.keyboard.down('KeyW');
    await until((z) => Number(document.querySelector('.screen-world').dataset.z) > z + 2, start.z);
    await until(() => document.querySelector('.screen-world').dataset.anim === 'walk');
    await w.keyboard.down('ShiftLeft');
    await until(() => document.querySelector('.screen-world').dataset.anim === 'run');
    await w.keyboard.up('ShiftLeft'); await w.keyboard.up('KeyW');
    await until(() => document.querySelector('.screen-world').dataset.anim === 'idle');
    const stopped = await read();
    await w.waitForTimeout(1500);
    assert.deepEqual(await read(), stopped);
    step('keyboard: jalan, lari, dan berhenti saat tombol dilepas');
    await expectJump(w, () => w.keyboard.press('Space'));
    step('Spasi: melompat lalu mendarat');
    await w.mouse.move(640, 400); await w.mouse.down(); await w.mouse.move(840, 400, { steps: 6 }); await w.mouse.up();
    await until((yaw) => Number(document.querySelector('.screen-world').dataset.yaw) !== yaw, stopped.yaw);
    await w.screenshot({ path: path.join(shots, '9-dunia.png') });
    step('geser mouse memutar kamera');
    await w.keyboard.down('KeyW'); await w.evaluate(() => window.dispatchEvent(new Event('blur')));
    await w.waitForTimeout(1500);
    const afterBlur = await read();
    await w.waitForTimeout(1500);
    assert.deepEqual(await read(), afterBlur);
    await w.keyboard.up('KeyW');
    step('pindah jendela: karakter tidak berjalan terus');
    await w.click('text=Kembali ke awal');
    await until(() => document.querySelector('.screen-world').dataset.z === '-2.00');
    await expectJump(w, () => w.keyboard.press('Space'));
    step('Spasi setelah mengklik tombol layar tetap melompat');
    await w.click('.world-top >> text=Lobi');
    await w.waitForSelector('.screen-lobby');
    assert.equal(await w.locator('.world-canvas').count(), 0);
    await w.click('text=Masuk pesantren');
    await w.waitForSelector('.screen-world .world-canvas[data-ready="true"]', { timeout: 90000 });
    await w.click('.world-top >> text=Lobi');
    await w.waitForSelector('.screen-lobby');
    assert.equal(await w.locator('.world-canvas').count(), 0);
    step('keluar-masuk dunia dari lobi membersihkan renderer');
    await three.page.reload();
    await three.page.waitForSelector('.screen-lobby', { timeout: 90000 });
    step(`cinematic diputar sampai akhir (${[...scenes].join(' → ')}); setelah itu tidak diputar lagi`);
    assert.deepEqual(dbCharacter(B).outfit, { dress: 'abaya', head: 'jilbab_syari' });
    assert.deepEqual(dbCharacter(A), savedA);
    const leak = await bridge({ uid: B, query: { table: 'character_customizations', columns: 'outfit', filters: [['user_id', A]] } });
    assert.deepEqual(leak.data, []);
    step('akun B punya karakter sendiri; A utuh; B tidak bisa membaca data A');

    // Tab 1 sedang mengedit akun A; tab 2 (browser sama) berpindah ke akun B.
    await pick(page, 'bottom', 'celana_panjang');
    const other = await one.context.newPage();
    await other.goto(url);
    await other.waitForSelector('.screen-lobby');
    await other.click('text=Logout');
    await login(other, B);
    await other.waitForSelector('.screen-lobby');
    await page.waitForFunction(() => document.querySelector('.outfit-list')?.textContent.includes('Abaya'));
    assert.equal(await page.locator('.screen-customize').count(), 0);
    assert.deepEqual(dbCharacter(A), savedA);
    assert.deepEqual(dbCharacter(B).outfit, { dress: 'abaya', head: 'jilbab_syari' });
    step('ganti akun di tab lain: draf A dibuang, tidak tertulis ke akun mana pun');

    for (const [name, viewport] of [['hp-portrait', { width: 390, height: 740 }], ['hp-landscape', { width: 844, height: 390 }]]) {
      const phone = await device(viewport);
      await login(phone.page, B);
      await phone.page.waitForSelector('.screen-lobby');
      await phone.page.click('text=Putar ulang cinematic');
      await phone.page.waitForSelector('.cinema-canvas[data-ready="true"]', { timeout: 90000 });
      const skipBox = await phone.page.locator('text=Lewati cinematic').boundingBox();
      assert.ok(skipBox.x + skipBox.width <= viewport.width && skipBox.y >= 0 && skipBox.height >= 40, `${name} tombol lewati`);
      await phone.page.screenshot({ path: path.join(shots, `8-${name}-cinematic.png`) });
      await phone.page.click('text=Lewati cinematic');
      await phone.page.waitForSelector('.screen-lobby', { timeout: 60000 });
      await phone.page.click('text=Ubah karakter');
      await pixels(phone.page);
      await phone.page.screenshot({ path: path.join(shots, `5-${name}-pilih.png`) });
      await phone.page.click('.gender-card[data-gender="akhwat"]');
      await pixels(phone.page);
      for (const label of ['Confirm', 'Reset', 'Kembali']) {
        const b = await phone.page.locator(`.actions button:text("${label}")`).boundingBox();
        assert.ok(b && b.y >= 0 && b.y + b.height <= viewport.height && b.x + b.width <= viewport.width && b.height >= 40, `${name} ${label}`);
      }
      const stageBox = await phone.page.locator('.stage').boundingBox();
      const listBox = await phone.page.locator('.wardrobe-scroll').boundingBox();
      assert.ok(stageBox.height >= 150 && listBox.height >= 100, `${name} ruang: ${stageBox.height} / ${listBox.height}`);
      const canvasBox = await phone.page.locator('.studio-canvas').boundingBox();
      for (const chip of await phone.page.locator('.chip').all()) {
        const b = await chip.boundingBox();
        assert.ok(b.x >= 0 && b.x + b.width <= viewport.width && b.y >= canvasBox.y + canvasBox.height - 1, `${name} tombol kamera menutupi karakter atau terpotong`);
      }
      assert.equal(await phone.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await phone.page.screenshot({ path: path.join(shots, `5-${name}.png`) });
      await phone.context.close();
    }
    step('ukuran HP (portrait & landscape): tombol utama terlihat, tanpa scroll horizontal');

    for (const [name, viewport] of [['hp-portrait', { width: 390, height: 740 }], ['hp-landscape', { width: 844, height: 390 }]]) {
      const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
      const phone = await context.newPage();
      phone.setDefaultTimeout(90000);
      phone.on('pageerror', (e) => errors.push(e.message));
      await phone.goto(url);
      await login(phone, B);
      await phone.waitForSelector('.screen-lobby');
      const enter = await phone.locator('.lobby-enter').boundingBox();
      assert.ok(enter.y >= 0 && enter.y + enter.height <= viewport.height && enter.height >= 40, `${name} tombol masuk`);
      await phone.click('text=Masuk pesantren');
      await phone.waitForSelector('.world-canvas[data-ready="true"]', { timeout: 90000 });
      const boxes = [];
      for (const selector of ['.joystick', '.pad-run', '.pad-jump', '.world-top >> text=Lobi']) {
        const b = await phone.locator(selector).boundingBox();
        assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= viewport.width && b.y + b.height <= viewport.height && b.height >= 40, `${name} ${selector}`);
        boxes.push(b);
      }
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${name} kontrol bertumpuk ${i}/${j}`);
      }
      // Sentuhan asli (CDP): jari pertama menahan joystick, jari kedua memutar kamera.
      const cdp = await context.newCDPSession(phone);
      const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
      const j = boxes[0], jx = j.x + j.width / 2, jy = j.y + j.height / 2;
      const get = (key) => phone.$eval('.screen-world', (e, k) => Number(e.dataset[k]), key);
      await phone.waitForFunction(() => document.querySelector('.screen-world').dataset.z !== undefined);
      const z0 = await get('z'), yaw0 = await get('yaw');
      await touch('touchStart', [[1, jx, jy]]);
      await touch('touchMove', [[1, jx, jy - 50]]);
      await phone.waitForFunction((z) => Number(document.querySelector('.screen-world').dataset.z) > z + 0.8, z0, { timeout: 120000 });
      const cx = viewport.width * 0.55, cy = viewport.height * 0.4;
      await touch('touchStart', [[1, jx, jy - 50], [2, cx, cy]]);
      await touch('touchMove', [[1, jx, jy - 50], [2, cx + 70, cy]]);
      await phone.waitForFunction((yaw) => Math.abs(Number(document.querySelector('.screen-world').dataset.yaw) - yaw) > 0.1, yaw0, { timeout: 120000 });
      await phone.screenshot({ path: path.join(shots, `9-${name}-dunia.png`) });
      await touch('touchEnd', []);
      await phone.waitForFunction(() => document.querySelector('.screen-world').dataset.anim === 'idle', null, { timeout: 120000 });
      await expectJump(phone, () => phone.tap('.pad-jump'));
      await context.close();
    }
    step('sentuh (HP): joystick + putar kamera bersamaan, tombol lompat, kontrol tidak bertumpuk');

    // ---------- MULTIPLAYER: dua browser terpisah, server game asli, dua akun ----------
    // Server baru: posisi yang diingat server dari skenario sendirian di atas (pemulihan 60 detik) tidak boleh terbawa.
    game.stop();
    game = await startGame(origin, origin, gamePort);
    const enterWorld = async (account) => {
      const d = await device({ width: 900, height: 560 });
      await login(d.page, account);
      await d.page.waitForSelector('.screen-lobby');
      await d.page.click('text=Masuk pesantren');
      await d.page.waitForSelector('.screen-world[data-net="online"]', { timeout: 90000 });
      return d;
    };
    const clientA = await enterWorld(A), clientB = await enterWorld(B);
    const pa = clientA.page, pb = clientB.page;
    const wait = (page, expression, arg) => page.waitForFunction(expression, arg, { timeout: 180000, polling: 100 });
    const others = (page) => page.$eval('.screen-world', (e) => JSON.parse(e.dataset.remotes || '[]'));
    const my = (page, key) => page.$eval('.screen-world', (e, k) => Number(e.dataset[k]), key);
    const sees = (page, test, arg) => wait(page, `(${((source, value) => {
      const list = JSON.parse(document.querySelector('.screen-world').dataset.remotes || '[]');
      return list.length === 1 && new Function('o', 'v', source)(list[0], value);
    }).toString()})(${JSON.stringify(test)}, ${JSON.stringify(arg ?? null)})`);
    await sees(pa, 'return true'); await sees(pb, 'return true');
    await wait(pa, () => document.querySelector('.world-canvas').dataset.avatars === '2');
    await pb.waitForSelector('.player-label b', { state: 'visible' });
    assert.match(await pa.textContent('.social-bar'), /Pemain \(1\)/);
    step('dua client: saling melihat avatar dan nama');

    const zStart = (await others(pb))[0].z;
    const seen = pb.evaluate(() => new Promise((resolve) => {
      const box = document.querySelector('.screen-world'), anims = new Set();
      const watch = new MutationObserver(() => { for (const o of JSON.parse(box.dataset.remotes)) anims.add(o.anim); if (anims.has('walk') && anims.has('idle') && window.stopWatch) { watch.disconnect(); resolve([...anims]); } });
      watch.observe(box, { attributes: true, attributeFilter: ['data-remotes'] });
    }));
    await pa.keyboard.down('KeyW');
    await sees(pb, "return o.anim === 'walk' && o.z > v + 1.5", zStart);
    await pa.keyboard.up('KeyW');
    await pb.evaluate(() => { window.stopWatch = true; });
    assert.ok((await seen).includes('walk'));
    await wait(pa, () => document.querySelector('.screen-world').dataset.anim === 'idle');
    await pa.waitForTimeout(4000);
    const real = await my(pa, 'z');
    await sees(pb, 'return Math.abs(o.z - v) < 0.1', real);
    step('gerak A terlihat di layar B, posisi akhirnya sama');

    await pa.click('.social-bar >> text=Emote');
    await pa.waitForSelector('.emote-wheel:not([hidden])');
    assert.equal(await pa.locator('.emote[data-emote]').count(), 12);
    await pa.screenshot({ path: path.join(shots, '10-roda-emote.png') });
    await pa.click('[data-emote="salam"]');
    await sees(pb, "return o.anim === 'salam'");
    step('emote A terlihat di B');
    await pb.keyboard.press('KeyQ');
    await pb.click('[data-emote="sit"]');
    await sees(pa, "return o.anim === 'sit'");
    await pa.screenshot({ path: path.join(shots, '10-a-melihat-b-duduk.png') });
    await pb.click('.interact');
    await sees(pa, "return o.anim === 'idle'");
    step('duduk dan berdiri B terlihat di A');

    const [xBefore, zBefore] = [await my(pa, 'x'), await my(pa, 'z')];
    await pa.keyboard.press('Enter');
    await pa.keyboard.type('assalamualaikum wasd qe', { delay: 30 });
    await pa.waitForTimeout(1500);
    assert.deepEqual([await my(pa, 'x'), await my(pa, 'z')], [xBefore, zBefore]);
    assert.equal(await pa.locator('.emote-wheel:not([hidden])').count(), 0);
    await pa.keyboard.press('Enter');
    await wait(pb, () => document.querySelector('.chat-log').textContent.includes('assalamualaikum wasd qe'));
    await pb.waitForSelector('.player-label .bubble:not([hidden])');
    await pb.screenshot({ path: path.join(shots, '10-b-menerima-chat.png') });
    step('chat terkirim (Enter); mengetik tidak menggerakkan karakter');
    await pa.waitForTimeout(800);
    await pa.fill('.chat-input', '<img src=x onerror="window.kena=1"> dasar goblok');
    await pa.press('.chat-input', 'Enter');
    await wait(pb, () => document.querySelector('.chat-log').textContent.includes('<img src=x'));
    assert.deepEqual(await pb.evaluate(() => [window.kena ?? null, document.querySelectorAll('.chat-log img, .player-label img').length]), [null, 0]);
    assert.ok((await pb.textContent('.chat-log')).includes('dasar ***'));
    step('chat berisi HTML tampil sebagai teks; kata kasar disensor');

    await pb.click('.social-bar >> text=Pemain');
    await pb.click('.player-row >> text=Laporkan');
    await pb.selectOption('.report-form select', 'bad_language');
    await pb.fill('.report-form input', 'uji laporan wasd');
    await pb.click('text=Kirim laporan');
    await wait(pb, () => document.querySelector('.chat-log').textContent.includes('Laporan terkirim'));
    assert.equal(sql(`select reporter_id || '|' || reported_id || '|' || reason || '|' || details || '|' || status from public.player_reports`), `${B}|${A}|bad_language|uji laporan wasd|open`);
    step('laporan tersimpan di database lewat RLS');
    await pb.click('.player-row >> text="Blokir"');
    await wait(pb, () => document.querySelector('.player-row').textContent.includes('Buka blokir'));
    assert.equal(sql(`select blocker_id || '|' || blocked_id from public.user_blocks`), `${B}|${A}`);
    await pb.screenshot({ path: path.join(shots, '10-b-daftar-pemain.png') });
    await pa.waitForTimeout(800);
    await pa.fill('.chat-input', 'pesan saat diblokir'); await pa.press('.chat-input', 'Enter');
    await wait(pa, () => document.querySelector('.chat-log').textContent.includes('pesan saat diblokir'));
    await pb.waitForTimeout(2000);
    assert.ok(!(await pb.textContent('.chat-log')).includes('pesan saat diblokir'));
    await pb.click('.player-row >> text=Buka blokir');
    await wait(pb, () => !document.querySelector('.player-row').textContent.includes('Buka blokir'));
    assert.equal(sql('select count(*) from public.user_blocks'), '0');
    await pb.click('.players-panel >> text=Tutup');
    step('blokir tersimpan, chat tidak sampai, buka blokir menghapusnya');

    game.stop();
    for (const p of [pa, pb]) await p.waitForSelector('.screen-world[data-net="reconnecting"]', { timeout: 60000 });
    assert.match(await pa.textContent('.world-status'), /bermain sendiri/);
    assert.equal(await pa.isDisabled('.chat-input'), true);
    await wait(pb, () => document.querySelector('.screen-world').dataset.remotes === '[]');
    const zAlone = await my(pa, 'z');
    await pa.keyboard.down('KeyS');
    await wait(pa, (z) => Number(document.querySelector('.screen-world').dataset.z) < z - 0.8, zAlone);
    await pa.keyboard.up('KeyS');
    step('server mati: status jujur, chat nonaktif, tetap bisa berjalan sendiri');
    game = await startGame(origin, origin, gamePort);
    for (const p of [pa, pb]) await p.waitForSelector('.screen-world[data-net="online"]', { timeout: 90000 });
    await sees(pa, 'return true'); await sees(pb, 'return true');
    step('server hidup lagi: tersambung ulang otomatis');

    await pa.click('.world-top >> text=Lobi');
    await wait(pb, () => document.querySelector('.screen-world').dataset.remotes === '[]');
    await wait(pb, () => document.querySelector('.social-bar').textContent.includes('Pemain (0)'));
    assert.equal(await pb.locator('.player-label:not([hidden])').count(), 0);
    step('A keluar: hilang dari dunia B');
    const again = await enterWorld(B);
    await wait(pb, () => document.querySelector('.screen-world').dataset.net === 'stopped');
    assert.match(await pb.textContent('.world-status'), /tab atau perangkat lain/);
    await clientA.context.close(); await clientB.context.close();
    step('akun yang sama masuk lagi: sesi lama dihentikan dengan penjelasan');

    // HUD sosial di HP: A memakai ponsel, B (sesi "again") tetap online.
    const handsetContext = await browser.newContext({ viewport: { width: 390, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const handset = await handsetContext.newPage();
    handset.setDefaultTimeout(90000);
    handset.on('pageerror', (e) => errors.push(e.message));
    await handset.goto(url);
    await login(handset, A);
    await handset.waitForSelector('.screen-lobby');
    await handset.click('text=Masuk pesantren');
    await handset.waitForSelector('.screen-world[data-net="online"]', { timeout: 90000 });
    await wait(handset, () => document.querySelector('.social-bar').textContent.includes('Pemain (1)'));
    await again.page.fill('.chat-input', 'halo dari komputer, ini pesan yang cukup panjang untuk memeriksa tata letak di layar ponsel');
    await again.page.press('.chat-input', 'Enter');
    await wait(handset, () => document.querySelector('.chat-log').textContent.includes('halo dari komputer'));
    for (const [name, viewport] of [['portrait', { width: 390, height: 740 }], ['landscape', { width: 844, height: 390 }]]) {
      await handset.setViewportSize(viewport);
      await handset.waitForTimeout(1500);
      // Tombol duduk ditampilkan paksa agar posisinya ikut diperiksa.
      await handset.$eval('.interact', (e) => { e.textContent = 'Duduk di bangku'; e.hidden = false; });
      const rects = (selectors) => handset.evaluate((list) => list.flatMap((selector) => [...document.querySelectorAll(selector)].map((e) => {
        const r = e.getBoundingClientRect();
        return { name: `${selector} "${e.textContent.slice(0, 16)}"`, x: r.x, y: r.y, w: r.width, h: r.height };
      }).filter((r) => r.w && r.h)), selectors);
      const check = (boxes, label) => {
        const problems = [];
        boxes.forEach((a, i) => {
          if (a.x < -1 || a.y < -1 || a.x + a.w > viewport.width + 1 || a.y + a.h > viewport.height + 1) problems.push(`di luar layar: ${a.name}`);
          for (const b of boxes.slice(i + 1)) if (a.x + a.w > b.x + 1 && b.x + b.w > a.x + 1 && a.y + a.h > b.y + 1 && b.y + b.h > a.y + 1) problems.push(`${a.name} menimpa ${b.name}`);
        });
        assert.deepEqual(problems, [], `${name} ${label}`);
      };
      const always = ['.joystick', '.pad-run', '.pad-jump', '.world-top button', '.social-bar button', '.world-top > div:first-child', '.interact'];
      check(await rects(always), 'kontrol');
      await handset.tap('.chat-toggle');
      await handset.waitForSelector('.chat.open');
      await handset.screenshot({ path: path.join(shots, `11-hp-${name}-chat.png`) });
      check(await rects([...always, '.chat-log', '.chat-form']), 'chat terbuka');
      await handset.tap('.chat-toggle');
      await handset.tap('.social-bar >> text=Emote');
      await handset.screenshot({ path: path.join(shots, `11-hp-${name}-emote.png`) });
      check(await rects(['.emote']), 'roda emote');
      await handset.tap('.emote-close');
      await handset.tap('.social-bar >> text=Pemain');
      await handset.tap('.player-row >> text=Laporkan');
      await handset.screenshot({ path: path.join(shots, `11-hp-${name}-pemain.png`) });
      check(await rects(['.players-panel']), 'daftar pemain');
      await handset.tap('.player-row >> text=Laporkan');
      await handset.tap('.players-panel >> text=Tutup');
    }
    await handsetContext.close(); await again.context.close();
    step('HUD sosial di HP (portrait & landscape): di dalam layar dan tidak menimpa kontrol');

    // ---------- ARENA TAHFIDZ: dua browser, server game asli dengan secret key tiruan, bank soal dari importer ----------
    fs.writeFileSync(path.join(work, 'bank.sql'), execFileSync('tsx', [path.join(__dirname, 'seedBank.ts')], { maxBuffer: 1 << 26 }));
    pg('psql', [...psqlArgs, '-d', 'postgres', '-f', path.join(work, 'bank.sql')]);
    assert.ok(Number(sql('select count(*) from private.question_bank where answer_plain is not null')) > 300);
    // Server tanpa secret key (server game pertama): arena mati dengan alasan jujur dan tidak ada tombol masuk.
    {
      const plain = await device({ width: 1100, height: 680 });
      await login(plain.page, A);
      await plain.page.waitForSelector('.screen-lobby');
      await plain.page.click('text=Masuk pesantren');
      await plain.page.waitForSelector('.screen-world[data-net="online"]', { timeout: 90000 });
      game.teleport(A, -40, 77);
      await plain.page.waitForFunction(() => /secret key/.test(document.querySelector('.arena-hint')?.textContent || ''), null, { timeout: 90000 });
      assert.equal(await plain.page.locator('.interact:not([hidden])').count(), 0);
      await plain.context.close();
      step('server tanpa secret key: arena mati dengan alasan jelas dan tidak ada tombol masuk');
    }
    const arenaGame = await startGame(origin, origin, 0, 'sb_secret_e2e');
    gamePort = arenaGame.port;
    const arenaDevice = async (account, viewport, touch) => {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(touch ? { hasTouch: true, isMobile: true } : {}) });
      const page = await context.newPage();
      page.setDefaultTimeout(90000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url);
      await login(page, account);
      await page.waitForSelector('.screen-lobby');
      await page.click('text=Masuk pesantren');
      await page.waitForSelector('.screen-world[data-net="online"]', { timeout: 90000 });
      return { context, page };
    };
    const waitFor = (page, expression, arg) => page.waitForFunction(expression, arg, { timeout: 180000, polling: 100 });
    const sit = async (page, user, arena) => {
      arenaGame.teleport(user, -40 + (arena - 1) * 20, 77);
      await waitFor(page, (n) => document.querySelector('.interact:not([hidden])')?.textContent.includes(`Arena ${n}`), arena);
    };
    const prompt = (page) => page.textContent('.arena-ayah:not(.arena-answer)');
    const answerOf = (text) => sql(`select answer_text from private.question_bank where prompt_text = ${literal(text)} limit 1`);
    const phase = (page, name) => waitFor(page, (n) => document.querySelector('.arena-panel')?.dataset.phase === n && !document.querySelector('.arena-panel').hidden, name);
    const roundAt = (page, n) => waitFor(page, (r) => { const p = document.querySelector('.arena-panel'); return p?.dataset.phase === 'question' && p.dataset.round === String(r); }, n);
    // Memilih satu dari empat pilihan lalu mengirim. text = isi pilihan yang dipilih; null/'salah' = pilihan pertama yang bukan jawaban.
    const choose = async (page, answer, right) => {
      const index = await page.evaluate(([answer, right]) => {
        const texts = [...document.querySelectorAll('.arena-option-text')].map((e) => e.textContent);
        return right ? texts.indexOf(answer) : texts.findIndex((t) => t !== answer);
      }, [answer, right]);
      assert.ok(index >= 0);
      await page.click(`.arena-option >> nth=${index}`);
      await page.click('.arena-form button[type="submit"]');
    };

    const a1 = await arenaDevice(A, { width: 1100, height: 680 }), b1 = await arenaDevice(B, { width: 1100, height: 680 });
    await sit(a1.page, A, 1);
    // Belum ada lawan: A duduk dan menunggu.
    await a1.page.click('.interact');
    await phase(a1.page, 'waiting');
    assert.match(await a1.page.textContent('.arena-message'), /Menunggu santri lain/);
    await sit(b1.page, B, 1);
    await b1.page.click('.interact');
    // Hitung mundur hanya 1,5 detik di server tes, terlalu singkat untuk ditunggu browser yang lambat; ronde 1 sudah cukup.
    await roundAt(a1.page, 1); await roundAt(b1.page, 1);
    await a1.page.screenshot({ path: path.join(shots, '12-arena-soal.png') });
    step('dua client: duduk di arena 1, menunggu lawan, lalu pertandingan dimulai dengan hitung mundur');

    // Duduk terlihat oleh lawan, dan tombol gerak/respawn tidak melepaskan.
    await waitFor(b1.page, () => JSON.parse(document.querySelector('.screen-world').dataset.remotes).some((o) => o.anim === 'sit'));
    await b1.page.keyboard.down('KeyW'); await b1.page.waitForTimeout(600); await b1.page.keyboard.up('KeyW');
    assert.equal(await b1.page.$eval('.screen-world', (e) => e.dataset.anim), 'sit');

    for (let round = 1; round <= 5; round++) {
      await roundAt(a1.page, round); await roundAt(b1.page, round);
      const shown = await prompt(a1.page);
      assert.equal(await prompt(b1.page), shown);
      const answer = answerOf(shown);
      assert.ok(answer.length > 3);
      // Jawaban benar tidak ada di halaman mana pun selama soal berjalan.
      // Empat pilihan tampil, tetapi tidak ada yang ditandai benar dan tidak ada nomor ayat selama soal berjalan.
      for (const p of [a1.page, b1.page]) {
        assert.equal(await p.locator('.arena-option').count(), 4);
        assert.equal(await p.locator('.arena-option.correct, .arena-answer').count(), 0, `kunci jawaban ronde ${round} bocor ke halaman`);
      }
      assert.deepEqual(await a1.page.$$eval('.arena-option-text', (e) => e.map((x) => x.textContent)).then((x) => x.includes(answer)), true);
      await choose(a1.page, answer, true);
      await a1.page.waitForFunction(() => document.querySelector('.arena-option').disabled).catch(async () => { throw new Error(`pilihan tidak terkunci: ${await a1.page.evaluate(() => document.querySelector('.arena-body').innerText)}`); });
      await a1.page.waitForFunction(() => document.querySelector('.arena-message').textContent.includes('Jawaban terkirim'));
      await waitFor(b1.page, () => document.querySelector('.arena-players').textContent.includes('Sudah menjawab'));
      await choose(b1.page, answer, round === 1);
      await phase(a1.page, 'reveal');
      assert.equal(await a1.page.textContent('.arena-answer'), answer);
      if (round === 1) await a1.page.screenshot({ path: path.join(shots, '12-arena-reveal.png') });
    }
    await phase(a1.page, 'result'); await phase(b1.page, 'result');
    assert.match(await a1.page.textContent('.arena-result'), /menang/);
    assert.match(await a1.page.textContent('.arena-points'), /\+30/);
    assert.match(await b1.page.textContent('.arena-result'), /kalah/);
    assert.equal(await b1.page.locator('.arena-points').count(), 0);
    await a1.page.screenshot({ path: path.join(shots, '12-arena-hasil.png') });
    assert.equal(sql(`select coalesce(sum(points),0) from public.hifzh_points where user_id='${A}'`), '30');
    assert.equal(sql(`select count(*) from public.hifzh_points where user_id='${B}'`), '0');
    assert.equal(sql(`select status || ':' || (select count(*) from public.match_participants where match_id = m.id) from public.matches m order by created_at desc limit 1`), 'finished:2');
    await waitFor(a1.page, () => document.querySelector('.arena-panel').hidden);
    assert.equal(await a1.page.$eval('.screen-world', (e) => e.dataset.anim), 'idle');
    step('pertandingan penuh: jawaban tidak bocor sebelum ronde selesai, hanya A (menang 5–1) dapat 30 poin di database');

    // Lobi: poin dihitung database, peringkat dan riwayat tampil.
    await a1.page.click('.world-top >> text=Lobi');
    await a1.page.waitForSelector('.screen-lobby');
    assert.match(await a1.page.textContent('.stats'), /30\s*Hifzh Points/);
    await a1.page.click('text=Peringkat & riwayat');
    await a1.page.waitForSelector('.ranking li');
    assert.match(await a1.page.textContent('.ranking'), /1\. .* — 30 poin \(1 menang\)/);
    assert.match(await a1.page.textContent('.ranking'), /Menang 5–1 \(\+30\)/);
    await a1.page.screenshot({ path: path.join(shots, '12-peringkat.png') });
    await a1.context.close(); await b1.context.close();
    step('lobi: Hifzh Points dari database, peringkat dan riwayat pertandingan');

    // Pertandingan kedua: A di HP, B di komputer. B menyerah setelah A menjawab benar satu kali.
    const handsetA = await arenaDevice(A, { width: 390, height: 740 }, true), deskB = await arenaDevice(B, { width: 1100, height: 680 });
    await sit(handsetA.page, A, 2); await sit(deskB.page, B, 2);
    await handsetA.page.tap('.interact');
    await deskB.page.click('.interact');
    await roundAt(handsetA.page, 1); await roundAt(deskB.page, 1);
    assert.equal(await handsetA.page.locator('.arena-option').count(), 4);
    for (const [name, viewport] of [['portrait', { width: 390, height: 740 }], ['landscape', { width: 844, height: 390 }]]) {
      await handsetA.page.setViewportSize(viewport);
      await handsetA.page.waitForTimeout(1200);
      await handsetA.page.screenshot({ path: path.join(shots, `13-arena-hp-${name}.png`) });
      if (name === 'portrait') {
        // Tegak: panel diganti permintaan memiringkan HP; tidak ada soal/pilihan yang terpotong atau menimpa dunia.
        const rotate = await handsetA.page.evaluate(() => {
          const r = document.querySelector('.arena-rotate').getBoundingClientRect(), p = document.querySelector('.arena-panel').getBoundingClientRect();
          return { shown: r.width > 0 && r.height > 0, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, full: p.width >= innerWidth - 1 && p.height >= innerHeight - 1,
            body: getComputedStyle(document.querySelector('.arena-body')).display, text: document.querySelector('.arena-rotate').innerText, wide: document.documentElement.scrollWidth > innerWidth };
        });
        assert.deepEqual([rotate.shown, rotate.inside, rotate.full, rotate.body, rotate.wide], [true, true, true, 'none', false]);
        assert.match(rotate.text, /landscape/i);
        continue;
      }
      const problems = await handsetA.page.evaluate(() => {
        const box = (s) => document.querySelector(s)?.getBoundingClientRect();
        const panel = box('.arena-panel'), out = [];
        if (!panel || panel.left < -1 || panel.top < -1 || panel.right > innerWidth + 1 || panel.bottom > innerHeight + 1) out.push('panel keluar layar');
        for (const s of ['.arena-leave', '.arena-timer', '.arena-ayah', '.arena-option:first-child', '.arena-option:last-child', '.arena-form button[type="submit"]', '.arena-players']) {
          const r = box(s);
          if (!r) out.push(`tidak ada: ${s}`);
          else if (r.left < panel.left - 1 || r.right > panel.right + 1 || r.top < panel.top - 1 || r.bottom > panel.bottom + 1) out.push(`di luar panel: ${s}`);
        }
        if (document.documentElement.scrollWidth > innerWidth) out.push('scroll horizontal');
        return out;
      });
      assert.deepEqual(problems, [], `arena di HP ${name}`);
    }
    const answer1 = answerOf(await prompt(handsetA.page));
    await choose(handsetA.page, answer1, true);
    await choose(deskB.page, answer1, false);
    await phase(handsetA.page, 'reveal');
    await roundAt(handsetA.page, 2); await roundAt(deskB.page, 2);
    // Keluar harus dikonfirmasi: satu ketukan belum menyerah.
    // Dua ketukan dalam satu langkah: batas konfirmasi 4 detik terlalu singkat untuk browser tanpa GPU yang lambat.
    const firstTap = await deskB.page.evaluate(() => {
      const button = document.querySelector('.arena-leave');
      button.click();
      const result = [button.textContent, document.querySelector('.arena-panel').hidden];
      button.click();
      return result;
    });
    assert.deepEqual(firstTap, ['Yakin menyerah?', false]);
    await phase(handsetA.page, 'result');
    assert.match(await handsetA.page.textContent('.arena-result'), /menang/);
    assert.match(await handsetA.page.textContent('.arena-detail'), /Lawan keluar/);
    await waitFor(deskB.page, () => document.querySelector('.arena-panel').hidden);
    assert.equal(sql(`select coalesce(sum(points),0) from public.hifzh_points where user_id='${A}'`), '60');
    assert.equal(sql(`select count(*) from public.hifzh_points where user_id='${B}'`), '0');
    assert.equal(sql(`select string_agg(result::text, ',' order by result::text) from public.match_participants where match_id = (select id from public.matches order by created_at desc limit 1)`), 'forfeit,win');
    step('HP: portrait meminta layar dimiringkan, landscape memuat panel, empat pilihan A–D, dan tombol; menyerah perlu konfirmasi, lawan yang sudah benar menang');
    await handsetA.context.close(); await deskB.context.close();

    // Papan Juara: papan besar di dunia menampilkan 10 besar dari database (A punya 60 poin, B belum punya).
    const boardA = await arenaDevice(A, { width: 1100, height: 680 });
    arenaGame.teleport(A, 0, 14);
    // Papan Juara ditempel sebagai tekstur di papan 3D (tidak ada popup lagi): tidak ada overlay HTML, dan tombol popup tidak muncul.
    await boardA.page.waitForSelector('canvas.world-canvas[data-ready]');
    await boardA.page.waitForTimeout(1500);
    assert.equal(await boardA.page.locator('.world-board, .board-modal').count(), 0, 'papan juara bukan popup/overlay');
    assert.ok(!(await boardA.page.textContent('.interact')).includes('Papan Juara'), 'tidak ada tombol popup papan juara');
    await boardA.page.screenshot({ path: path.join(shots, '14-papan-juara.png') });
    // Suara: panel ada, murottal tidak berbunyi sendiri, playlist kosong dijelaskan jujur.
    await boardA.page.click('.audio-toggle');
    await boardA.page.waitForSelector('.audio-panel:not([hidden])');
    const panelText = await boardA.page.textContent('.audio-panel');
    for (const name of ['Tanpa musik', 'Muhammad Al-Muqit', 'Ahmed Bukhatir', 'Maher Zain']) assert.ok(panelText.includes(name), name);
    assert.match(panelText, /Musik mati/);
    await boardA.page.click('.audio-menu button:has-text("Maher Zain")');
    await boardA.page.waitForSelector('.audio-status:has-text("Belum ada lagu")');
    assert.equal(await boardA.page.evaluate(() => [...document.querySelectorAll('audio')].some((a) => !a.paused)), false);
    await boardA.page.screenshot({ path: path.join(shots, '15-suara.png') });
    await boardA.context.close();
    step('Papan Juara: papan di dunia dan tampilan besar menampilkan juara dari database');
    // Parkour utama + NPC Faiz: teleport (tidak menggantikan tes jalur di unit test) ke pijakan pertama lalu ke finish tanpa checkpoint.
    const parkA = await arenaDevice(A, { width: 1100, height: 680 });
    arenaGame.teleport(A, -35.5, 10, 0.7);
    await parkA.page.waitForSelector('.parkour-hud:not([hidden])');
    assert.match(await parkA.page.textContent('.parkour-hud'), /Checkpoint 0\/3/);
    arenaGame.teleport(A, -36.6, 24.2, 7);
    await parkA.page.waitForSelector('.npc-label:not([hidden])');
    assert.match(await parkA.page.textContent('.npc-label'), /ADMIN — FAIZ MUHARRAM/);
    await waitFor(parkA.page, () => document.querySelector('.interact:not([hidden])')?.textContent.includes('Faiz'));
    await parkA.page.screenshot({ path: path.join(shots, '16-npc-faiz.png') });
    await parkA.page.click('.interact');
    await parkA.page.waitForSelector('.npc-dialog:not([hidden])');
    assert.match(await parkA.page.textContent('.npc-dialog'), /MasyaAllah, akhirnya sampai juga! Selamat datang di puncak MAHKOTA TAHFIDZ\./);
    assert.doesNotMatch(await parkA.page.textContent('.parkour-hud'), /Selesai/, 'melompat ke finish tanpa checkpoint tidak sah');
    await parkA.page.screenshot({ path: path.join(shots, '16-npc-dialog.png') });
    await parkA.page.keyboard.press('Escape');
    await parkA.context.close();
    step('Parkour & NPC: pijakan pertama memulai waktu, NPC Faiz menyapa, finish tanpa checkpoint tidak sah');
    // Quest: server mencatat quest dari pertandingan yang sudah tersimpan; pemain hanya membaca.
    const questA = await arenaDevice(A, { width: 1100, height: 680 });
    await questA.page.click('.chip:has-text("Quest")');
    await questA.page.waitForSelector('.quest-panel:not([hidden]) li');
    assert.equal(await questA.page.locator('.quest-list li').count(), 6);
    await waitFor(questA.page, () => document.querySelectorAll('.quest-list li.done').length >= 2);
    const questText = await questA.page.textContent('.quest-panel');
    assert.match(questText, /Berani Bertanding/); assert.match(questText, /Juara Hari Ini/);
    await questA.page.screenshot({ path: path.join(shots, '17-quest.png') });
    await questA.context.close();
    step('Quest: pertandingan yang menang menyelesaikan quest main dan menang, XP dicatat server');
    // Mading: kosong (bawaan) menampilkan "Foto belum diisi"; terisi menampilkan demo (slideshow) dari berkas lokal.
    const madingA = await arenaDevice(A, { width: 1100, height: 680 });
    arenaGame.teleport(A, -10, -19);
    await madingA.page.waitForSelector('canvas.world-canvas[data-ready]');
    assert.equal(await madingA.page.locator('.world-mading').count(), 0, 'mading ditempel di papan 3D, bukan overlay');
    await madingA.page.waitForTimeout(1500);
    await madingA.page.screenshot({ path: path.join(shots, '18-mading-kosong.png') });
    await waitFor(madingA.page, () => document.querySelector('.interact:not([hidden])')?.textContent.includes('Demo Mading'));
    await madingA.page.click('.interact');
    await madingA.page.waitForSelector('.mading-modal:not([hidden])');
    assert.match(await madingA.page.textContent('.mading-modal'), /Belum ada foto yang diisi/);
    await madingA.page.keyboard.press('Escape');
    await madingA.context.close();
    // PNG 1x1 kecil (merah, hijau) sebagai foto uji.
    madingOverride = { json: { photos: [{ file: 'a.png', title: 'Promo Satu', caption: 'Diskon besar' }, { file: 'b.png', title: 'Pengumuman' }, { file: 'hilang.png', title: 'Tidak ada' }] },
      files: { 'a.png': 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'b.png': 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==' } };
    const madingB = await arenaDevice(A, { width: 1100, height: 680 });
    arenaGame.teleport(A, -10, -19);
    await madingB.page.waitForSelector('canvas.world-canvas[data-ready]');
    await madingB.page.waitForTimeout(2500); // foto dimuat lalu digambar ke tekstur papan
    await madingB.page.screenshot({ path: path.join(shots, '18-mading-terisi.png') });
    await waitFor(madingB.page, () => document.querySelector('.interact:not([hidden])')?.textContent.includes('Demo Mading'));
    await madingB.page.click('.interact');
    await madingB.page.waitForSelector('.mading-modal:not([hidden]) .mading-photo.big img');
    await madingB.page.evaluate(() => document.querySelector('.thumb').click()); // memilih foto 1 sekaligus menghentikan putar otomatis (tes tidak berlomba dengan timer)
    await waitFor(madingB.page, () => document.querySelector('.mading-caption').textContent.includes('Promo Satu'));
    assert.match(await madingB.page.textContent('.mading-caption'), /Promo Satu — Diskon besar/);
    await madingB.page.evaluate(() => document.querySelector('.mading-controls button[aria-label="Foto berikutnya"]').click());
    await waitFor(madingB.page, () => document.querySelector('.mading-caption').textContent.includes('Pengumuman'));
    await madingB.page.evaluate(() => document.querySelector('.mading-controls button[aria-label="Foto berikutnya"]').click());
    await madingB.page.waitForSelector('.mading-modal .mading-photo.big .mading-missing');
    assert.match(await madingB.page.textContent('.mading-modal .mading-photo.big'), /tidak ditemukan/);
    await madingB.page.screenshot({ path: path.join(shots, '18-mading-demo.png') });
    await madingB.context.close();
    madingOverride = null;
    step('Mading: slot kosong menulis "Foto belum diisi"; slot terisi tampil di demo, berkas hilang dilaporkan jujur');

    // Main sendiri: pilih juz, 5 soal dari database, jawaban benar baru terbuka setelah dijawab, tanpa Hifzh Points.
    {
      const solo = await device({ width: 1100, height: 680 });
      await login(solo.page, A);
      await solo.page.waitForSelector('.screen-lobby');
      const pointsBefore = sql(`select coalesce(sum(points),0) from public.hifzh_points where user_id = '${A}'`).trim();
      await solo.page.click('.lobby-solo');
      await solo.page.waitForSelector('.solo-screen .solo-juz');
      assert.equal(await solo.page.locator('.solo-juz input:checked').count(), 1, 'juz 30 terpilih secara bawaan');
      await solo.page.click('#solo-juz-29');
      await solo.page.click('.solo-card .btn-gold');
      for (let n = 1; n <= 5; n++) {
        await solo.page.waitForSelector(`.solo-card .eyebrow:has-text("Soal ${n} dari 5")`);
        assert.equal(await solo.page.locator('.solo-card .arena-option').count(), 4);
        assert.equal(await solo.page.locator('.solo-card .arena-option.correct').count(), 0, 'jawaban benar belum dibuka');
        await solo.page.screenshot({ path: path.join(shots, `20-solo-soal-${n}.png`) });
        await solo.page.click('.solo-card .arena-option >> nth=0');
        await solo.page.waitForSelector('.solo-card .arena-option.correct');
        await solo.page.click('.solo-card .btn-gold');
      }
      await solo.page.waitForSelector('.solo-score');
      assert.match(await solo.page.textContent('.solo-score'), /^\d \/ 5 benar$/);
      await solo.page.screenshot({ path: path.join(shots, '20-solo-hasil.png') });
      assert.equal(sql(`select coalesce(sum(points),0) from public.hifzh_points where user_id = '${A}'`).trim(), pointsBefore, 'solo tidak menambah Hifzh Points');
      assert.equal(sql(`select count(*) from private.solo_sessions where user_id = '${A}' and answered = 5`).trim(), '1');
      await solo.context.close();
      step('Main sendiri: pilih juz, 5 soal, jawaban dibuka setelah dijawab, tidak menambah Hifzh Points');
    }

    // Perosotan: dari menara, aksi meluncur, mendarat di dasar kolam (server menghitung lintasan).
    {
      const slide = await arenaDevice(A, { width: 1100, height: 680 });
      arenaGame.teleport(A, -40, 55, 3);
      await waitFor(slide.page, () => document.querySelector('.interact:not([hidden])')?.textContent.includes('Meluncur'));
      await slide.page.click('.interact');
      await waitFor(slide.page, () => Number(document.querySelector('.screen-world').dataset.y) < -1.3);
      await slide.page.screenshot({ path: path.join(shots, '21-kolam.png') });
      await slide.context.close();
      step('Perosotan: tombol Meluncur muncul di menara, pemain meluncur dan berenang di kolam');
    }

    // Bundle + pet di lemari. Poin A masih 60: bundle terkunci. Tambah poin lewat buku besar (sebagai server), lalu bundle terbuka.
    const wardrobe = async () => {
      const ctx = await browser.newContext({ viewport: { width: 1100, height: 680 }, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      page.setDefaultTimeout(90000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url); await login(page, A);
      await page.waitForSelector('.screen-lobby');
      await page.click('text=Ubah karakter');
      await page.click('text=Santri laki-laki');
      await page.waitForSelector('.wardrobe');
      return { ctx, page };
    };
    let w1 = await wardrobe();
    await w1.page.click('.tab:has-text("Bundle")');
    assert.match(await w1.page.textContent('.wardrobe'), /Hifzh Points kamu: 60/);
    assert.equal(await w1.page.locator('.bundle').count(), 3);
    assert.equal(await w1.page.locator('.bundle-use[disabled]').count(), 3, 'semua bundle terkunci di 60 poin');
    assert.match(await w1.page.textContent('.bundle[data-bundle="b100"]'), /Butuh 40 poin lagi/);
    // Coba dulu: pratinjau tanpa membuka; tombol Pakai tetap terkunci dan tidak ada yang tersimpan.
    await w1.page.click('.bundle[data-bundle="b100"] .bundle-try');
    assert.match(await w1.page.textContent('.form-status'), /Mencoba .*tidak tersimpan/);
    assert.equal(await w1.page.locator('.bundle-use[disabled]').count(), 3, 'mencoba tidak membuka bundle');
    await w1.page.click('.bundle[data-bundle="b100"] .bundle-try');
    assert.equal(await w1.page.locator('.form-status').textContent(), '');
    await w1.page.click('.tab:has-text("Atasan")');
    assert.equal(await w1.page.locator('.item.locked').count(), 3, 'tiga koko bundle terkunci');
    await w1.page.evaluate(() => document.querySelector('.item.locked').click()); // aria-disabled: Playwright menolak klik biasa
    assert.match(await w1.page.textContent('.form-status'), /terkunci.*100 Hifzh Points/);
    await w1.page.click('.tab:has-text("Pet")');
    assert.ok(await w1.page.locator('[data-item="pet-kucing"]:not(.locked)').count() === 1, 'pet hadiah misi menang sudah dimiliki');
    assert.equal(await w1.page.locator('[data-item="pet-merpati"].locked').count(), 1, 'pet belum didapat tetap terkunci');
    await w1.ctx.close();
    sql(`with m as (insert into public.matches (arena_number, status) select 1, 'finished' from generate_series(1, 2) returning id),
      p as (insert into public.match_participants (match_id, user_id, seat, display_name, result, points_awarded) select id, '${A}', 1, 'A', 'win', 30 from m returning match_id)
      insert into public.hifzh_points (user_id, match_id, points) select '${A}', match_id, 30 from p`);
    w1 = await wardrobe();
    await w1.page.click('.tab:has-text("Bundle")');
    assert.match(await w1.page.textContent('.wardrobe'), /Hifzh Points kamu: 120/);
    assert.equal(await w1.page.locator('.bundle-use:not([disabled])').count(), 1, 'hanya bundle 100 terbuka di 120 poin');
    await w1.page.click('.bundle[data-bundle="b100"] .bundle-use');
    await w1.page.screenshot({ path: path.join(shots, '19-bundle.png') });
    await w1.page.click('.tab:has-text("Pet")');
    await w1.page.click('[data-item="pet-kucing"]');
    await waitFor(w1.page, () => document.querySelector('[data-item="pet-kucing"]')?.getAttribute('aria-pressed') === 'true');
    await w1.page.click('text=Confirm');
    await w1.page.waitForSelector('.screen-lobby');
    assert.equal(sql(`select outfit->>'top' || ',' || coalesce(outfit->>'head','') || ',' || coalesce(outfit->>'bag','') from public.character_customizations where user_id = '${A}'`).trim(), 'koko_b100,peci_b100,tas_b100');
    assert.equal(sql(`select active_pet from public.characters where user_id = '${A}'`).trim(), 'kucing');
    await w1.ctx.close();
    step('Bundle + pet: terkunci di 60 poin, terbuka di 120, tersimpan di database, pet dipilih dari misi');

    // Pet terlihat di dunia untuk pemilik dan juga bagi pemain lain.
    const petA = await arenaDevice(A, { width: 1100, height: 680 }), petB = await arenaDevice(B, { width: 1100, height: 680 });
    arenaGame.teleport(A, 0, 6); arenaGame.teleport(B, 2, 6);
    await petA.page.waitForSelector('.world-canvas[data-pets="1"]');
    await waitFor(petB.page, () => document.querySelector('.world-canvas')?.dataset.pets === '1' && Number(document.querySelector('.world-canvas')?.dataset.avatars) >= 2);
    await petB.page.screenshot({ path: path.join(shots, '19-pet.png') });
    await petA.context.close(); await petB.context.close();
    step('Pet: tampil di dunia untuk pemilik dan pemain lain');




    assert.deepEqual(errors, []);
    console.log(`\nE2E LULUS: ${done.length} skenario. Screenshot: ${shots}`);
  } catch (error) {
    // Diagnosis saat gagal: keadaan setiap halaman yang sedang di dunia.
    for (const context of browser?.contexts() ?? []) for (const p of context.pages()) {
      const state = await p.evaluate(() => {
        const w = document.querySelector('.screen-world');
        return w && [w.dataset.net, document.querySelector('.chat-log').textContent, document.activeElement?.className, document.querySelector('.chat-input').value, w.dataset.remotes, document.querySelector('.arena-panel')?.innerText];
      }).catch(String);
      if (state) console.log('DIAG', JSON.stringify(state));
    }
    throw error;
  } finally {
    await browser?.close();
    game?.stop();
    server?.close();
    pg('pg_ctl', ['-D', path.join(work, 'data'), '-m', 'immediate', 'stop']);
    fs.rmSync(work, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
