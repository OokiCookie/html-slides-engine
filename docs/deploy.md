# Запуск и выкладка

Первый раз и без опыта? Пошаговая инструкция с регистрацией аккаунта: [accounts-setup.md](accounts-setup.md).

## Где это живёт

> **Не проверено, проверяет пользователь при сборе.** Утверждения о бесплатном тарифе в этом файле и в README (что его хватает на мероприятие в несколько сотен человек, что Durable Objects на SQLite доступны на нём) не сверены с первоисточником. Перед выкладкой откройте официальные страницы Cloudflare и сверьте лимиты и условия: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/). Из сессии, где писалась эта пометка, эти страницы не открывались, адреса приведены по памяти. Если условия не подходят, замените утверждения в README и здесь на реальные.

Весь сайт - один **Cloudflare Worker**:

- **Статика** (`public/`: слайды, пульт, анкеты, шрифты) отдаётся через Workers Static Assets - привязка `ASSETS` в `wrangler.jsonc`.
- **Состояние** (ответы, отзывы, текущий слайд, правки заметок) - в одном **Durable Object** `Room` с хранилищем SQLite (привязка `ROOM`, миграция `new_sqlite_classes`).
- **Связь в реальном времени** - WebSocket на `/ws`, который Worker передаёт в Durable Object (Hibernation API: пока тихо, объект не тратит ресурсы).
- **Секреты** - `HOST_PIN` хранится в Cloudflare как секрет воркера, в коде их нет.
- **Адрес** - `https://<name>.<ваш-поддомен>.workers.dev` или свой домен, если он обслуживается Cloudflare (custom domain в `routes`).

Сервера, базы данных и сборки нет. Бесплатного тарифа Workers хватает на мероприятие в несколько сотен человек (не проверено, см. примечание ниже). Выкладка - одна команда `wrangler deploy`.

## Локально

```bash
npm install
cp .dev.vars.example .dev.vars     # HOST_PIN=1234
npm run dev                        # http://localhost:8788
```

Данные локального сервера лежат в `.wrangler/` (не попадают в git).

Проверка с телефона в той же сети: `npx wrangler dev --ip 0.0.0.0 --port 8788` и откройте `http://<IP ноутбука>:8788/` на телефоне. Блокировка сна экрана (Wake Lock) работает только по https или на localhost.

## Cloudflare

1. Аккаунт Cloudflare (бесплатного тарифа Workers хватает: Durable Objects на SQLite доступны на нём; не проверено, см. примечание ниже).
2. `npx wrangler login`
3. В [wrangler.jsonc](../wrangler.jsonc) поменяйте `name` - это будет адрес `https://<name>.<ваш-поддомен>.workers.dev`.
4. Секреты:
   ```bash
   npx wrangler secret put HOST_PIN
   ```
5. `npm run deploy`

### Свой домен

Если домен уже в Cloudflare, раскомментируйте в `wrangler.jsonc`:

```jsonc
"routes": [{ "pattern": "slides.example.com", "custom_domain": true }],
```

и выложите заново.

## После изменений

- Изменили `deck.html`, CSS, JS, `config.js` - `npm run deploy`.
- Перенесли правки заметок с пульта (`tools/apply-notes.mjs`) - тоже `npm run deploy`.
- Если браузер на экране показывает старую версию - перезагрузите без кэша (Ctrl+F5) или кнопкой «Перезагрузить презентацию» на пульте.

Перед мероприятием пройдите всю презентацию на том сайте, который будет на проекторе, и проверьте QR с телефона.

## В день мероприятия

1. Ноутбук с проектором: `https://ваш-сайт/` → шестерёнка → PIN → «Я экран». Полноэкранный режим - F11.
2. Телефон ведущего: `https://ваш-сайт/` → шестерёнка → PIN → «Я ведущий».
3. Зелёная точка «экран подключён» на пульте - можно начинать.
4. После мероприятия: на пульте «Отзывы» → «Отчёт в PDF» и CSV. Через 24 часа после последнего ответа данные сотрутся сами.
