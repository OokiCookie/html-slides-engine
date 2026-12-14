# html-slides-engine

> © OokiCookie. Все права защищены. Использование без разрешения автора запрещено - см. [LICENSE](LICENSE).

Движок для живых HTML-презентаций: слайды в браузере, пульт ведущего на телефоне, анкета зала по QR, обратная связь и отчёт. Работает на Cloudflare Workers (бесплатного тарифа хватает: не проверено, см. [docs/deploy.md](docs/deploy.md)), без сборки и без фреймворков.

Репозиторий задуман так, чтобы его можно было **отдать ИИ-ассистенту** (Claude Code, Cursor, Codex и т. п.) и получить свою презентацию под своё мероприятие. Инструкции для ассистента - в [AGENTS.md](AGENTS.md).

## Что умеет

| Часть | Адрес | Что делает |
|---|---|---|
| Презентация | `/deck` | Слайды 1600×900, масштаб под любой экран, стрелки и клики. Интерактив внутри слайдов: вкладки, переключатели, карточки, пошаговое появление, автосмена. |
| Пульт ведущего | `/host` | На телефоне: копия текущего слайда (её можно нажимать), следующий слайд, заметки докладчика с правкой прямо на пульте, «вопрос залу», переход по блокам. |
| Анкета | `/` | Открывается по QR с первого слайда. Вопросы задаются в одном файле. Ответы сразу видны на слайде живыми графиками. |
| Обратная связь | `/feedback` | QR на последнем слайде. Оценка, «сбылись ли ожидания» (по ответам первой анкеты), свои вопросы. |
| Отчёт | поверх слайдов и `/report` | Сводка по залу; `/report` - для сохранения в PDF вместе с таблицами ответов. |

## Хостинг

Всё работает на одном Cloudflare Worker: статика из `public/` через Workers Static Assets, состояние в одном Durable Object (SQLite), связь пульта, экрана и анкет - WebSocket `/ws`. PIN ведущего хранится как секрет воркера. Адрес - `*.workers.dev` или свой домен в Cloudflare. Подробно: [docs/deploy.md](docs/deploy.md#где-это-живёт).

Данные анкет **стираются сами через 24 часа** после последнего ответа.

## Быстрый старт

Нужны [Node.js](https://nodejs.org) 22.19+ и аккаунт Cloudflare (для выкладки).

```bash
npm install
cp .dev.vars.example .dev.vars      # PIN ведущего для локального запуска
npm run dev                         # http://localhost:8788
```

- `http://localhost:8788/deck` - презентация. Нажмите на серую точку в правом нижнем углу и введите PIN, чтобы связать её с пультом.
- `http://localhost:8788/` - анкета; шестерёнка → PIN → «Я ведущий» открывает пульт.

Выкладка:

```bash
npx wrangler login
npx wrangler secret put HOST_PIN          # PIN ведущего на сайте
npm run deploy
```

Подробно - [docs/deploy.md](docs/deploy.md).

## Как сделать свою презентацию

1. **Вопросы анкеты, обратной связи и отчёта** - [src/config.js](src/config.js). Подробно: [docs/config.md](docs/config.md).
2. **Слайды** - [public/deck.html](public/deck.html). В шаблоне 9 слайдов-примеров со всеми видами интерактива. Справочник атрибутов: [docs/slides.md](docs/slides.md).
3. **Заметки докладчика** - атрибут `data-notes` у каждого слайда. Формат: [docs/speaker-notes.md](docs/speaker-notes.md).
4. **Цвета и шрифт** - [public/engine/deck.css](public/engine/deck.css), раздел `:root`. Подробно: [docs/design.md](docs/design.md).

Проще всего - открыть репозиторий в ИИ-ассистенте и сказать: «Сделай мне презентацию по AGENTS.md». Он задаст вопросы о мероприятии и соберёт всё сам.

## Документация

- [docs/architecture.md](docs/architecture.md) - как устроено: роли, сообщения, хранение
- [docs/slides.md](docs/slides.md) - как писать слайды: разметка, атрибуты, автосмена, расширения
- [docs/remote.md](docs/remote.md) - пульт: копия слайда, нажатия, кнопки, ограничения
- [docs/config.md](docs/config.md) - анкета, обратная связь, отчёт
- [docs/speaker-notes.md](docs/speaker-notes.md) - заметки докладчика и их правка с пульта
- [docs/design.md](docs/design.md) - дизайн-система слайдов
- [docs/deploy.md](docs/deploy.md) - запуск и выкладка
- [docs/accounts-setup.md](docs/accounts-setup.md) - аккаунт Cloudflare и выкладка по шагам
- [docs/hosting-modes.md](docs/hosting-modes.md) - режимы с хостингом и без, вопросы для выбора
- [docs/modes-b-c-plan.md](docs/modes-b-c-plan.md) - режимы B и C: решения, проверки, задачи
- [docs/findings.md](docs/findings.md) - журнал находок ревью: что проверено, что исправлено, что осталось
- [docs/privacy.md](docs/privacy.md) - какие данные собираются и где лежат

## Структура

```
src/
  index.js        воркер: /ws → комната, остальное - статика из public/
  room.js         Durable Object «комната»: анкета, отзывы, пульт, экран, отчёт
  config.js       ← ваши вопросы и тексты
public/
  deck.html       ← ваши слайды
  engine/         движок презентации (deck.css, deck.js); p2p.js: транспорт WebRTC для режима C, пока не подключён
  deck-client.js  связь презентации с сервером (экран и копия на пульте)
  host.html       пульт ведущего
  index.html      анкета
  feedback.html   обратная связь
  report.html     отчёт для PDF; report.js - общий код отчёта
  common.js       WebSocket-клиент и общие функции форм
  fonts/          Inter (OFL)
tools/
  apply-notes.mjs переносит правки заметок с пульта в deck.html
  p2p-test.cjs    проверка engine/p2p.js в браузере (нужен Playwright)
```

## Лицензия

© OokiCookie. **Все права защищены.** Репозиторий открыт только для просмотра: использовать, копировать, изменять и распространять код и документацию, в том числе с помощью ИИ-ассистентов, можно только с письменного разрешения автора. Запрос - через [GitHub](https://github.com/OokiCookie). Полный текст - [LICENSE](LICENSE).

Сторонние компоненты - на своих лицензиях: шрифт Inter - SIL OFL 1.1 ([public/fonts/LICENSE.txt](public/fonts/LICENSE.txt)), генератор QR - MIT (заголовок в [public/qrcode.js](public/qrcode.js)).

---

## English summary

**html-slides-engine** is a zero-build engine for live HTML presentations on Cloudflare Workers + Durable Objects: a 1600×900 slide deck, a phone remote with a tappable mirror of the current slide and speaker notes, an audience survey via QR with live charts on slides, an end-of-session feedback form, a report overlay / printable `/report`. Survey data auto-deletes 24 h after the last answer.

Customize three things: questions in `src/config.js`, slides in `public/deck.html`, theme in `public/engine/deck.css`. The repository is meant to be handed to an AI coding assistant - see [AGENTS.md](AGENTS.md) for the workflow it should follow. UI texts and docs are in Russian.

**License:** © OokiCookie, all rights reserved. Viewing only; any use, copying, modification or distribution requires the author's prior written permission - see [LICENSE](LICENSE).

```bash
npm install && cp .dev.vars.example .dev.vars && npm run dev
```
