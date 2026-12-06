# Официальный сайт PlayEmulator 3

Публичная версия: <https://playemulator-3.playemulator-3.workers.dev/>

Сайт и API развёрнуты на Cloudflare Workers, аккаунты хранятся в Cloudflare D1.
Статика лежит в `public/`, Worker — в `../worker/`.

## Локальный запуск

```powershell
cd C:\Users\turbo\ps3-xmb-desktop
npm run site
```

Откройте `http://127.0.0.1:3100/`.

## Что внутри

- `public/index.html` — лендинг, скачивание Setup, регистрация и восстановление ключа.
- `public/styles.css` — современный PE/XMB-дизайн.
- `public/app.js` — работа форм с `/api/site-register`, `/api/site-recover`, `/api/update` и `/health`; пароль превращается в PBKDF2-доказательство в браузере.
- `public/assets/logo.png` — логотип сайта (используется в шапке, футере и как favicon).
- `public/downloads/update.json` — манифест обновлений; ссылается на файлы GitHub Releases.
- `downloads/` — локальные копии установщиков для проверки страницы скачивания (в git и Cloudflare не попадают).

## Обновить манифест

После `npm run dist` выполните:

```powershell
npm run site:sync
```

Скрипт скопирует `dist\PlayEmulator-3-Setup-<версия>.exe` и `dist\PlayEmulator-3-Portable-<версия>.exe` в `site/downloads/` и обновит `public/downloads/update.json` ссылками на GitHub Release.

## Публикация

```powershell
npm run site:deploy
```

Также доступны `npm run db:init` (применить схему D1) и `npx wrangler login` для входа в Cloudflare.
