// Akses Supabase dari server memakai PUBLISHABLE key + token milik pemain itu sendiri.
// Tidak ada secret key: Row Level Security tetap berlaku untuk setiap permintaan.
import { isPetId } from '../../client/src/character/petModels.ts';
import { normalizeCustomization } from '../../client/src/character/catalog.ts';
import type { ReportReason } from '../../client/src/net/protocol.ts';
import type { Account } from './world.ts';
import { isAdminRole } from '../../client/src/world/adminMode.ts';

export type JoinResult = { ok: true; account: Account } | { ok: false; reason: 'unauthorized' | 'banned' | 'noCharacter' };

export interface Backend {
  verify(token: string): Promise<string | null>;
  load(token: string): Promise<JoinResult>;
  setBlocked(token: string, me: string, other: string, blocked: boolean): Promise<void>;
  report(token: string, me: string, other: string, reason: ReportReason, details: string): Promise<void>;
  /** Catatan audit tindakan admin (fungsi database memeriksa role admin lagi). Kegagalan tidak membatalkan tindakan. */
  audit(token: string, action: string, detail: Record<string, unknown>): Promise<void>;
}

export function createSupabaseBackend(config: { url: string; key: string; fetch?: typeof fetch }): Backend {
  const request = config.fetch ?? fetch;
  async function call(path: string, token: string, init: { method?: string; body?: unknown; allow?: number[] } = {}) {
    const response = await request(config.url + path, {
      method: init.method ?? 'GET',
      headers: {
        apikey: config.key, authorization: `Bearer ${token}`,
        ...(init.body === undefined ? {} : { 'content-type': 'application/json', prefer: 'return=minimal' }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok && !init.allow?.includes(response.status)) {
      // Isi balasan tidak dicatat agar token atau data pemain tidak masuk log.
      throw Object.assign(new Error(`Supabase ${response.status} pada ${path.split('?')[0]}`), { status: response.status });
    }
    return response;
  }
  const rows = async (path: string, token: string) => (await (await call(path, token)).json()) as Record<string, unknown>[];

  async function verify(token: string): Promise<string | null> {
    const response = await call('/auth/v1/user', token, { allow: [401, 403] });
    if (!response.ok) return null;
    const user = (await response.json()) as { id?: unknown };
    return typeof user.id === 'string' && /^[0-9a-f-]{36}$/i.test(user.id) ? user.id : null;
  }

  return {
    verify,
    async load(token) {
      // ID akun SELALU dari server Auth, tidak pernah dari isi pesan client.
      const id = await verify(token);
      if (!id) return { ok: false, reason: 'unauthorized' };
      const [profile, character, custom, blocks, sanctions] = await Promise.all([
        rows(`/rest/v1/profiles?select=username&id=eq.${id}`, token),
        rows(`/rest/v1/characters?select=gender&user_id=eq.${id}`, token),
        rows(`/rest/v1/character_customizations?select=outfit,colors&user_id=eq.${id}`, token),
        rows(`/rest/v1/user_blocks?select=blocked_id&blocker_id=eq.${id}`, token),
        rows(`/rest/v1/sanctions?select=kind,expires_at&user_id=eq.${id}`, token),
      ]);
      // Kolom pet baru ada setelah migration 008; bila belum dijalankan, pemain tetap bisa masuk tanpa pet.
      const pet = await rows(`/rest/v1/characters?select=active_pet&user_id=eq.${id}`, token).then((r) => r[0]?.active_pet, () => null);
      // Role HANYA dari tabel user_roles di database (baris milik sendiri); tidak pernah dari nama atau pesan client.
      const roleRows = await rows(`/rest/v1/user_roles?select=role&user_id=eq.${id}`, token).catch(() => []);
      const role = isAdminRole(String(roleRows[0]?.role)) ? (roleRows[0]!.role as 'admin' | 'super_admin') : 'player';
      const secretRows = await rows(`/rest/v1/player_secret_items?select=item_id&user_id=eq.${id}`, token).catch(() => []);
      const active = sanctions.filter((s) => s.expires_at == null || Date.parse(String(s.expires_at)) > Date.now());
      if (active.some((s) => s.kind === 'ban')) return { ok: false, reason: 'banned' };
      const gender = character[0]?.gender;
      if ((gender !== 'ikhwan' && gender !== 'akhwat') || !custom[0]) return { ok: false, reason: 'noCharacter' };
      return {
        ok: true,
        account: {
          userId: id,
          username: typeof profile[0]?.username === 'string' ? profile[0].username : null,
          look: normalizeCustomization(gender, custom[0].outfit, custom[0].colors),
          blocked: blocks.map((b) => String(b.blocked_id)),
          muted: active.some((s) => s.kind === 'mute'),
          pet: isPetId(pet) ? pet : null,
          role,
          secretItems: secretRows.map((r) => String(r.item_id)),
        },
      };
    },
    async audit(token, action, detail) {
      await call('/rest/v1/rpc/admin_audit', token, { method: 'POST', body: { p_action: action, p_detail: detail }, allow: [400, 403, 404] }).catch(() => undefined);
    },
    async setBlocked(token, me, other, blocked) {
      if (blocked) await call('/rest/v1/user_blocks', token, { method: 'POST', body: { blocker_id: me, blocked_id: other }, allow: [409] });
      else await call(`/rest/v1/user_blocks?blocker_id=eq.${me}&blocked_id=eq.${other}`, token, { method: 'DELETE' });
    },
    async report(token, me, other, reason, details) {
      await call('/rest/v1/player_reports', token, { method: 'POST', body: { reporter_id: me, reported_id: other, reason, details: details || null } });
    },
  };
}
