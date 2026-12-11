// Memeriksa pesan mentah dari client. Apa pun yang tidak persis sesuai bentuk dianggap null.
import { isSecretItem } from '../../client/src/world/secret.ts';
import { parseMode } from '../../client/src/world/adminMode.ts';
import { ARENA_COUNT } from '../../client/src/arena/layout.ts';
import { CHOICES, ROUNDS } from '../../client/src/arena/types.ts';
import { findEmote } from '../../client/src/net/emotes.ts';
import { MAX_COMMANDS, REPORT_REASONS, type ClientMessage, type ReportReason } from '../../client/src/net/protocol.ts';
import type { ActionRequest, Command } from '../../client/src/world/actions.ts';

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const integer = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const clamp = (v: number) => Math.max(-1, Math.min(1, v));
const ACTIONS = new Set(['sit', 'bench', 'stand', 'respawn', 'checkpoint', 'slide']);

function command(v: unknown): Command | null {
  if (!isObject(v)) return null;
  const { seq, dt, moveX, moveY, run, jump, yaw, action, cp, fly, course } = v;
  if (course !== undefined && (typeof course !== 'string' || course.length > 24)) return null;
  if (fly !== undefined && !integer(fly, -1, 1)) return null;
  if (cp !== undefined && !integer(cp, 0, 99)) return null;
  if (!finite(seq) || !Number.isSafeInteger(seq) || !finite(dt) || dt < 0 || !finite(moveX) || !finite(moveY) || !finite(yaw)) return null;
  if (typeof run !== 'boolean' || typeof jump !== 'boolean') return null;
  if (action !== undefined && !(typeof action === 'string' && (ACTIONS.has(action) || findEmote(action)))) return null;
  return {
    seq, dt, moveX: clamp(moveX), moveY: clamp(moveY), run, jump, yaw: yaw % (Math.PI * 2),
    ...(action === undefined ? {} : { action: action as ActionRequest }),
    ...(cp === undefined ? {} : { cp: cp as number }),
    ...(course === undefined ? {} : { course: course as string }),
    ...(fly === undefined || fly === 0 ? {} : { fly: fly as number }),
  };
}

export function parseMessage(raw: string): ClientMessage | null {
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!isObject(v)) return null;
  const token = () => text(v.token, 6000) && v.token.length > 0;
  switch (v.type) {
    case 'hello':
      return finite(v.protocol) && token() ? { type: 'hello', protocol: v.protocol, token: v.token as string } : null;
    case 'input': {
      if (!Array.isArray(v.commands) || v.commands.length === 0 || v.commands.length > MAX_COMMANDS) return null;
      const commands = v.commands.map(command);
      return commands.every((c) => c !== null) ? { type: 'input', commands: commands as Command[] } : null;
    }
    case 'chat':
      return text(v.text, 1000) ? { type: 'chat', text: v.text } : null;
    case 'block':
      return text(v.id, 64) && typeof v.blocked === 'boolean' && token()
        ? { type: 'block', id: v.id, blocked: v.blocked, token: v.token as string } : null;
    case 'report':
      return text(v.id, 64) && REPORT_REASONS.some(([r]) => r === v.reason) && text(v.details, 1000) && token()
        ? { type: 'report', id: v.id, reason: v.reason as ReportReason, details: v.details, token: v.token as string } : null;
    case 'claimSecret':
      return isSecretItem(v.item) ? { type: 'claimSecret', item: v.item as string } : null;
    case 'arenaJoin':
      return integer(v.arena, 1, ARENA_COUNT) ? { type: 'arenaJoin', arena: v.arena as number } : null;
    case 'arenaLeave':
      return { type: 'arenaLeave' };
    case 'admin': {
      const a = v.action;
      if (!isObject(a)) return null;
      switch (a.kind) {
        case 'mode': { const mode = parseMode(a.mode); return mode ? { type: 'admin', action: { kind: 'mode', mode } } : null; }
        case 'teleport':
          return finite(a.x) && finite(a.z) && finite(a.y) && Math.abs(a.x) < 1000 && Math.abs(a.z) < 1000 && a.y >= -2 && a.y <= 100
            ? { type: 'admin', action: { kind: 'teleport', x: a.x, z: a.z, y: a.y } } : null;
        case 'teleportTo': case 'kick':
          return text(a.id, 64) ? { type: 'admin', action: { kind: a.kind, id: a.id } } : null;
        case 'announce':
          return text(a.text, 300) && a.text.trim().length > 0 ? { type: 'admin', action: { kind: 'announce', text: a.text } } : null;
        default: return null;
      }
    }
    case 'arenaAnswer':
      return text(v.matchId, 64) && integer(v.round, 1, ROUNDS) && integer(v.choice, 0, CHOICES - 1)
        ? { type: 'arenaAnswer', matchId: v.matchId, round: v.round as number, choice: v.choice as number } : null;
    default:
      return null;
  }
}
