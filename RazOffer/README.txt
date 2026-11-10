RazOffer — поиск малого бизнеса без сайта, контакты, ИИ-сообщения, мини-CRM, демо-сайты

УСТАНОВКА / ОБНОВЛЕНИЕ НА СЕРВЕРЕ (Windows, PowerShell):
  1) scp $HOME\Downloads\RazOffer.zip root@217.60.34.244:/root/
  2) ssh root@217.60.34.244
  3) cd /root && rm -rf razoffer-src && unzip -o RazOffer.zip -d /root/razoffer-src && cd /root/razoffer-src/RazOffer
  4) bash install.sh
  В конце появятся адрес и КЛЮЧ АДМИНА. Сохрани ключ.

TELEGRAM: Настройки → Telegram. api_id и api_hash берутся на my.telegram.org → API development tools.
  Защита от бана: не больше 20 новых чатов в день и пауза 40 сек между ними.

ОБНОВЛЕНИЕ: те же шаги 1–4. Данные (лиды, ключи) лежат в /opt/razoffer/data и не стираются.
БЭКАП: scp -r root@217.60.34.244:/opt/razoffer/data $HOME\Downloads\razoffer-backup
ЛОГИ: journalctl -u razoffer -f

КАК ПРИЛОЖЕНИЕ НА ПК: открой адрес в Chrome или Яндекс Браузере → значок «Установить» справа в адресной строке.
  На Маке в Safari: «Файл» → «Добавить в Dock».

СТИЛИ: собраны заранее в public/app.css. Если меняешь классы Tailwind:
  npx @tailwindcss/cli -i tailwind.input.css -o public/app.css --minify
  (в tailwind.input.css поправь @source на "./public")

Fabula не затрагивается: RazOffer работает на порту 3100 и на своём адресе razoffer.217.60.34.244.sslip.io.
