// Service worker minimal: syarat agar browser menawarkan "Install aplikasi".
// Sengaja tanpa cache aset/permainan supaya versi baru game selalu langsung terpakai.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* biarkan browser menangani lewat jaringan */ });