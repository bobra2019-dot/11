#!/usr/bin/env bash
# Установка RazOffer на VPS (Ubuntu). Fabula не трогаем: свой порт, свой адрес, свой сервис.
set -e
cd "$(dirname "$0")"
APP_DIR=/opt/razoffer
PORT=3100
IP=$(curl -4 -s https://ifconfig.me || hostname -I | awk '{print $1}')
DOMAIN=${DOMAIN:-razoffer.$IP.sslip.io}

echo "== 1/4 Проверка Node.js"
if ! command -v node >/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null && apt-get install -y -qq nodejs >/dev/null
fi
node -v

echo "== 2/4 Копирую файлы в $APP_DIR (данные сохраняются)"
mkdir -p $APP_DIR
cp -r server.js lib public package.json package-lock.json $APP_DIR/
mkdir -p $APP_DIR/data
echo "   ставлю библиотеку Telegram (1–2 минуты)…"
(cd $APP_DIR && npm ci --omit=dev --no-audit --no-fund --loglevel=error)

echo "== 3/4 Сервис systemd"
cat > /etc/systemd/system/razoffer.service <<UNIT
[Unit]
Description=RazOffer
After=network.target
[Service]
WorkingDirectory=$APP_DIR
Environment=PORT=$PORT
Environment=PUBLIC_URL=https://$DOMAIN
ExecStart=$(command -v node) server.js
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now razoffer >/dev/null 2>&1; systemctl restart razoffer

echo "== 4/4 Caddy (https). Блок Fabula остаётся как был"
if ! grep -q "$DOMAIN" /etc/caddy/Caddyfile 2>/dev/null; then
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-$(date +%s) 2>/dev/null || true
  printf "\n%s {\n  reverse_proxy localhost:%s\n}\n" "$DOMAIN" "$PORT" >> /etc/caddy/Caddyfile
fi
systemctl reload caddy || systemctl restart caddy

sleep 2
echo
echo "================ ГОТОВО ================"
echo " Адрес:       https://$DOMAIN"
echo " Ключ админа: $(cat $APP_DIR/data/admin-key.txt)"
echo " Логи:        journalctl -u razoffer -f"
echo " Перезапуск:  systemctl restart razoffer"
echo "========================================"
