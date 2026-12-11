import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLeakedSecrets, isSecretKey, parseEnv } from '../src/config/env.ts';
import { createAuthService, type AuthGateway } from '../src/auth/authService.ts';
import { cleanAuthParams, hasAuthCode, readOAuthError } from '../src/auth/oauthRedirect.ts';
import { toUserMessage } from '../src/database/errors.ts';

const URL_OK = 'https://abc.supabase.co';
const env = (url?: string, key?: string) => ({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key });
const jwt = (role: string) => `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`;

test('env kosong atau placeholder = belum dikonfigurasi', () => {
  assert.equal(parseEnv({}).status, 'not_configured');
  assert.equal(parseEnv(env('https://YOUR-PROJECT-REF.supabase.co', 'sb_publishable_YOUR_KEY')).status, 'not_configured');
});
test('env valid diterima', () => {
  const r = parseEnv(env(`${URL_OK}/`, ' sb_publishable_abc '));
  assert.deepEqual(r, { status: 'ok', config: { url: URL_OK, publishableKey: 'sb_publishable_abc' } });
});
test('secret key dan service_role ditolak', () => {
  for (const key of ['sb_secret_abc', jwt('service_role')]) {
    assert.ok(isSecretKey(key));
    assert.equal(parseEnv(env(URL_OK, key)).status, 'invalid');
    assert.deepEqual(findLeakedSecrets({ VITE_X: key, SERVER_ONLY: key }), ['VITE_X']);
  }
  assert.equal(isSecretKey(jwt('anon')), false);
});
test('anon key lama diterima, nama variabel lama juga; JWT lain ditolak', () => {
  assert.equal(parseEnv(env(URL_OK, jwt('anon'))).status, 'ok');
  assert.equal(parseEnv({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: jwt('anon') }).status, 'ok');
  assert.equal(parseEnv({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: jwt('service_role') }).status, 'invalid');
  for (const key of [jwt('authenticated'), 'asal-asalan']) assert.equal(parseEnv(env(URL_OK, key)).status, 'invalid', key);
});
test('kembali dari login terdeteksi lewat ?code=', () => {
  assert.equal(hasAuthCode('http://localhost:5173/?code=abc'), true);
  assert.equal(hasAuthCode('http://localhost:5173/'), false);
});
test('URL tidak aman atau berpath ditolak', () => {
  for (const url of ['bukan-url', 'http://abc.supabase.co', `${URL_OK}/rest/v1`]) {
    assert.equal(parseEnv(env(url, 'sb_publishable_abc')).status, 'invalid', url);
  }
});

function fake(over: Partial<AuthGateway> = {}) {
  let signedOut = () => {};
  let signedIn = (_userId: string) => {};
  const gateway: AuthGateway = {
    hasStoredSession: async () => ({ hasSession: true, error: null }),
    verifyUser: async () => ({ userId: 'u1', error: null }),
    signInWithGoogle: async () => ({ error: null }),
    signOut: async () => ({ error: null }),
    onSignedOut: (l) => { signedOut = l; return () => {}; },
    onSignedIn: (l) => { signedIn = l; return () => {}; },
    ...over,
  };
  return { service: createAuthService(gateway), emitSignedOut: () => signedOut(), emitSignedIn: (id: string) => signedIn(id) };
}

test('tanpa sesi = signed_out dan membawa pesan OAuth', async () => {
  const { service } = fake({ hasStoredSession: async () => ({ hasSession: false, error: null }) });
  await service.restore('Login dibatalkan');
  assert.deepEqual(service.getState(), { status: 'signed_out', message: 'Login dibatalkan' });
});
test('sesi terverifikasi server = signed_in', async () => {
  const { service } = fake();
  await service.restore();
  assert.deepEqual(service.getState(), { status: 'signed_in', userId: 'u1' });
});
test('sesi tersimpan yang gagal diverifikasi TIDAK dianggap login', async () => {
  for (const verifyUser of [
    async () => ({ userId: null, error: new Error('Failed to fetch') }),
    async () => ({ userId: null, error: null }),
    async () => { throw new Error('boom'); },
  ]) {
    const { service } = fake({ verifyUser });
    await service.restore();
    assert.equal(service.getState().status, 'error');
  }
});
test('memulai OAuth tidak pernah langsung signed_in', async () => {
  const { service } = fake();
  const seen: string[] = [];
  service.subscribe((s) => seen.push(s.status));
  await service.signInWithGoogle('http://localhost:5173/');
  assert.ok(!seen.includes('signed_in'));
});
test('error OAuth, logout, dan event signed out', async () => {
  const failing = fake({ signInWithGoogle: async () => ({ error: new Error('provider is not enabled') }) });
  await failing.service.signInWithGoogle('x');
  assert.equal(failing.service.getState().status, 'error');
  const ok = fake();
  await ok.service.restore();
  await ok.service.signOut();
  assert.equal(ok.service.getState().status, 'signed_out');
  await ok.service.restore();
  ok.emitSignedOut();
  assert.equal(ok.service.getState().status, 'signed_out');
});
test('akun diganti di tab lain diverifikasi ulang; akun sama diabaikan', async () => {
  let current = 'u1';
  const { service, emitSignedIn } = fake({ verifyUser: async () => ({ userId: current, error: null }) });
  await service.restore();
  const seen: string[] = [];
  service.subscribe((s) => seen.push(s.status === 'signed_in' ? s.userId : s.status));
  emitSignedIn('u1');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(seen, ['u1']);
  current = 'u2';
  emitSignedIn('u2');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(seen, ['u1', 'loading', 'u2']);
});
test('parameter OAuth dibaca dan dibersihkan', () => {
  assert.equal(readOAuthError('http://localhost:5173/?code=1'), null);
  assert.match(readOAuthError('http://localhost:5173/?error=access_denied')!, /dibatalkan/);
  assert.match(readOAuthError('http://localhost:5173/#error=server_error&error_description=Oops')!, /Oops/);
  assert.equal(cleanAuthParams('http://localhost:5173/?code=1&x=2'), '/?x=2');
  assert.equal(cleanAuthParams('http://localhost:5173/#error=a'), '/');
});
test('pesan error database', () => {
  assert.match(toUserMessage({ message: 'username_taken' }), /sudah dipakai/);
  assert.match(toUserMessage({ message: 'Could not find the function in the schema cache' }), /migration/);
});
