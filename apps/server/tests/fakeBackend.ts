// Backend tiruan untuk tes. Token = nama akun.
import { defaultCustomization } from '../../client/src/character/catalog.ts';
import type { Backend, JoinResult } from '../src/supabase.ts';

export function createFakeBackend() {
  const log: unknown[] = [];
  const blocked = new Map<string, Set<string>>();
  const users: Record<string, { username: string | null; gender: 'ikhwan' | 'akhwat'; muted?: boolean; banned?: boolean; noCharacter?: boolean }> = {
    ali: { username: 'ali_01', gender: 'ikhwan' }, siti: { username: 'siti_02', gender: 'akhwat' }, umar: { username: null, gender: 'ikhwan' },
    bisu: { username: 'bisu', gender: 'ikhwan', muted: true }, ban: { username: 'ban', gender: 'ikhwan', banned: true },
    baru: { username: null, gender: 'ikhwan', noCharacter: true },
  };
  const id = (name: string) => `account-${name}`;
  const nameOf = (token: string) => token.replace(/#.*$/, ''); // "ali#2" = token baru milik ali
  const backend: Backend = {
    async verify(token) { return users[nameOf(token)] ? id(nameOf(token)) : null; },
    async load(token): Promise<JoinResult> {
      const name = nameOf(token), u = users[name];
      if (!u) return { ok: false, reason: 'unauthorized' };
      if (u.banned) return { ok: false, reason: 'banned' };
      if (u.noCharacter) return { ok: false, reason: 'noCharacter' };
      return { ok: true, account: { userId: id(name), username: u.username, look: defaultCustomization(u.gender), blocked: [...(blocked.get(id(name)) ?? [])], muted: !!u.muted } };
    },
    async setBlocked(token, me, other, value) {
      log.push(['block', token, me, other, value]);
      const set = blocked.get(me) ?? new Set<string>();
      if (value) set.add(other); else set.delete(other);
      blocked.set(me, set);
    },
    async report(token, me, other, reason, details) { log.push(['report', token, me, other, reason, details]); },
  };
  return { backend, log };
}
