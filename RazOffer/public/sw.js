// Нужен, чтобы браузер предлагал «Установить приложение». Кэш не используем — данные всегда свежие.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
