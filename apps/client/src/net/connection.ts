// Koneksi ke server game dengan sambung ulang otomatis.
import { CLOSE, PROTOCOL, type ClientMessage, type ServerMessage } from './protocol.ts';

export type ConnectionStatus =
  | { state: 'connecting' | 'online' | 'reconnecting' }
  /** Berhenti total: tidak akan mencoba lagi. */
  | { state: 'stopped'; reason: string };

const FINAL: Record<number, string> = {
  [CLOSE.replaced]: 'Akunmu masuk dari tab atau perangkat lain.',
  [CLOSE.banned]: 'Akunmu sedang diblokir dari multiplayer.',
  [CLOSE.unauthorized]: 'Server menolak sesi login. Logout, lalu login lagi.',
  [CLOSE.noCharacter]: 'Karakter belum tersimpan.',
  [CLOSE.kicked]: 'Kamu dikeluarkan dari server oleh admin.',
  [CLOSE.outdated]: 'Versi game dan server berbeda. Muat ulang halaman dan jalankan server versi terbaru.',
};
const DELAYS = [1000, 2000, 4000, 8000, 15000];

export function createConnection(options: {
  url: string;
  getToken(): Promise<string | null>;
  onMessage(message: ServerMessage): void;
  onStatus(status: ConnectionStatus): void;
  createSocket?: (url: string) => WebSocket;
  delays?: number[];
}) {
  const delays = options.delays ?? DELAYS;
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0, closed = false, online = false;

  function retry() {
    online = false;
    if (closed) return;
    options.onStatus({ state: 'reconnecting' });
    timer = setTimeout(() => void open(), delays[Math.min(attempts++, delays.length - 1)]);
  }

  async function open() {
    let token: string | null;
    try { token = await options.getToken(); } catch { return retry(); }
    if (closed) return;
    if (!token) { closed = true; return options.onStatus({ state: 'stopped', reason: FINAL[CLOSE.unauthorized]! }); }
    let ws: WebSocket;
    try { ws = (options.createSocket ?? ((u) => new WebSocket(u)))(options.url); } catch { return retry(); }
    socket = ws;
    // Token dikirim sebagai pesan pertama, bukan di URL, agar tidak tercatat di log.
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL, token } satisfies ClientMessage));
    ws.onmessage = (event) => {
      if (closed || ws !== socket) return;
      let message: ServerMessage;
      try { message = JSON.parse(String(event.data)) as ServerMessage; } catch { return; }
      if (message.type === 'welcome') { online = true; attempts = 0; options.onStatus({ state: 'online' }); }
      options.onMessage(message);
    };
    ws.onclose = (event) => {
      if (closed || ws !== socket) return;
      const reason = FINAL[event.code];
      if (reason) { closed = true; online = false; return options.onStatus({ state: 'stopped', reason }); }
      retry();
    };
  }

  options.onStatus({ state: 'connecting' });
  void open();

  return {
    isOnline: () => online,
    send(message: ClientMessage): boolean {
      if (!online || socket?.readyState !== 1) return false;
      socket.send(JSON.stringify(message));
      return true;
    },
    close() {
      closed = true; online = false;
      clearTimeout(timer);
      socket?.close(1000);
    },
  };
}
export type Connection = ReturnType<typeof createConnection>;
