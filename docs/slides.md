# Слайды: справочник

Все слайды — в одном файле [public/deck.html](../public/deck.html). Движок — [public/engine/deck.js](../public/engine/deck.js) и [public/engine/deck.css](../public/engine/deck.css).

## Каркас страницы

```html
<link rel="stylesheet" href="engine/deck.css">
<style> /* стили ваших слайдов: .f-<id> … */ </style>
<body>
<div class="stage" id="stage">
  <section class="frame s3 f-cover" data-id="cover" data-block="0" data-title="Обложка" data-notes="…">…</section>
  <section class="frame s2 f-intro" data-id="intro" data-block="1" data-title="Знакомство" data-notes="…">…</section>
  …
  <nav class="route" data-route="Знакомство|Основы|Практика|Итоги"></nav>
</div>
<script src="engine/deck.js"></script>
<script src="deck-client.js"></script>
</body>
```

- Сцена всегда **1600×900 px** и масштабируется под окно. Все размеры пишите в px под этот холст.
- Пути относительные: файл можно открыть и с диска (без пульта и анкеты), и с сервера.
- Порядок слайдов в файле = порядок показа.

## Атрибуты слайда (`section.frame`)

| Атрибут | Обязателен | Что значит |
|---|---|---|
| `data-id` | да | Уникальный id (латиница, цифры, `-`). На него ссылаются `data-jump`, правки заметок с пульта, `?slide=`. |
| `data-block` | да | Номер блока в строке навигации (с 1). `0` — слайд без строки (обложка, разделитель, финал). |
| `data-title` | да | Название на пульте. |
| `data-notes` | да | Заметки докладчика. Перенос строки — `&#10;`. См. [speaker-notes.md](speaker-notes.md). |
| `data-ask` | нет | «Вопрос залу»: на пульте выделяется отдельно, на следующем слайде пульт предупреждает о нём. |
| `data-auto` | нет | Автосмена, см. ниже. |
| `data-remote` | нет | `report` — на пульте кнопка «Отчёт» (отчёт поверх слайдов). |
| `data-overlay` | нет | Путь к странице сайта, например `/demo.html`: на пульте кнопка «Страница», страница открывается поверх слайдов во весь экран. |

Классы слайда: `frame` + стиль фона (`s2` или `s3`) + `f-<id>` для своих стилей.

## Строка навигации

`<nav class="route" data-route="Блок 1|Блок 2|Блок 3">` строится сама. Слайд с `data-block="2"` подсвечивает второй блок, предыдущие отмечаются пройденными. Клик по блоку — переход на первый слайд блока (с пульта тоже работает).

## Стили фона и компоненты (engine/deck.css)

| Класс | Что это |
|---|---|
| `.s2` | Заголовок `h2` слева сверху (top 140px) + подзаголовок `.sub`; под ними панели `.panel` с абсолютными координатами. |
| `.s3` | Крупный заголовок `h2` (можно `<span>` серым) + сетка плиток `.bento` (top 330px … bottom 80px). Колонки задавайте в `.f-<id> .bento { grid-template-columns: … }`. |
| `.glow`, `.glow.warm` | Мягкое цветное пятно на фоне; размеры и позицию задайте inline. |
| `.panel`, `.panel-head` | Белая карточка с тенью и шапкой. |
| `.tile`, `.tile.accent`, `.lbl`, `.txt` | Плитка бенто. `button.tile` — кликабельная. |
| `.num`, `.grad` | Крупное число; градиент текста. Градиент меняется переменной `style="--g: var(--g-warm)"` (`--g-indigo`, `--g-warm`, `--g-fresh`, `--g-violet`). |
| `.pill` (`.red`, `.green`, `.grey`) | Метка-плашка. |
| `.btn`, `.btn-main`, `.btn-ghost` | Кнопки. |
| `.palette` + `.search` + `.pbody` + `.mlist` / `.item` / `.ico` + `.mdetail` / `.pane` | «Палитра»: список слева, подробности справа. |
| `.layer` + `.sw` | Строка-переключатель (для `data-tog`). |
| `.flip` + `.face.front` / `.face.back` | Карточка-перевёртыш. |
| `.tick` + `.box` | Отметка в чек-листе. |
| `.rv` | Элемент, который появляется по шагам. |
| `.msg.user`, `.msg.ai` | Реплики чата. |
| `.dots` | Ряд точек-переключателей. |
| `.poll` + `.pb` (`.pl`, `.pt i`, `.pn`) | Живой график анкеты. |
| `.qr-card` + `[data-qr]` + `[data-qr-url]` | QR-код с адресом. |
| `.f-div` + `.dv-num`, `.dv-h`, `.dv-sub` | Разделитель блока: огромный номер, заголовок, подзаголовок, с анимацией входа. |

## Интерактив

Всё состояние хранится в **классах**. Это требование пульта — см. [remote.md](remote.md).

| Атрибут на элементе | Что происходит при нажатии |
|---|---|
| `data-jump="id"` | Переход на слайд с этим `data-id`. |
| `data-next` | Следующий слайд. |
| `data-pick="группа:ключ"` | Всем элементам этого слайда с `data-pick` или `data-show` той же группы — класс `on` только у совпавшего ключа. Слайд получает `manual` (останавливает автосмену). |
| `data-show="группа:ключ"` | Не кликается; показывается (класс `on`), когда выбран ключ. Обычно `.pane`. |
| `data-tog="класс"` | Переключает класс на самом слайде; кнопка получает `on`/`off`. CSS вида `.f-x.класс .что-то { … }` показывает результат. |
| `data-cycle="a,b,c"` | По кругу меняет классы слайда (пустой элемент списка — «без класса»). С `data-cycle-target="self"` — классы на самой кнопке. |
| `data-flip` | Переключает `open` на элементе. |
| `data-check` | Переключает `on` на элементе. Останавливает автосмену. |
| `data-step` | Показывает следующий `.rv` без `on` внутри элемента; `data-step="slide"` — внутри всего слайда. Останавливает автосмену. |

При каждом входе на слайд все классы его элементов возвращаются к исходным из HTML, поэтому слайд всегда начинается одинаково. Начальное состояние задавайте классами в разметке (например `class="pane on"`).

### Пример: вкладки

```html
<ul class="mlist">
  <li><button class="item on" type="button" data-pick="m:a">…</button></li>
  <li><button class="item" type="button" data-pick="m:b">…</button></li>
</ul>
<div class="mdetail">
  <div class="pane on" data-show="m:a">…</div>
  <div class="pane" data-show="m:b">…</div>
</div>
```

### Пример: слои

```html
<button class="layer off" type="button" data-tog="l-role"><span><b>Роль</b></span><span class="sw"></span></button>
<div class="result"><span class="role">Ты — менеджер. </span>…</div>
```
```css
.f-layers .result .role { display: none; }
.f-layers.l-role .result .role { display: inline; }
```

## Автосмена (`data-auto` на слайде)

Работает, только пока слайд на экране, и останавливается после первого нажатия на `data-pick`, `data-step` или `data-check` (класс `manual` на слайде). Несколько правил — через `;`.

| Правило | Что делает |
|---|---|
| `pick:группа:мс` | Перебирает ключи группы `data-pick` по кругу. |
| `cycle:a,b,c:мс` | Меняет классы слайда по кругу. |
| `reveal:CSS-селектор:мс` | Показывает элементы по одному (`on`), держит паузу в два шага и начинает заново. |

```html
<section class="frame s2 f-tools" data-id="tools" data-block="2" data-auto="pick:t:4000">
```

Анимации, которые не зависят от нажатий, делайте чистым CSS: неактивные слайды скрыты через `display: none`, поэтому CSS-анимации запускаются заново при каждом входе на слайд (`.f-x.is-active .y { animation: … }`).

## Живые графики анкеты

```html
<b data-poll-total>0</b>
<div class="poll" data-poll="goals">
  <div class="pb"><span class="pl">—</span><span class="pt"><i></i></span><span class="pn">0</span></div>
  … ровно столько .pb, сколько вариантов у вопроса goals в src/config.js
</div>
```

Подписи, числа и полоски заполняет `deck-client.js`. Для вопросов `multi` строки сортируются по убыванию.

## QR-коды

```html
<div class="qr-card"><div data-qr=""></div><span data-qr-url></span></div>          <!-- анкета: https://сайт/ -->
<div class="qr-card"><div data-qr="feedback"></div><span data-qr-url></span></div>  <!-- обратная связь -->
```

Адрес берётся из того сайта, где открыта презентация. Если презентация открыта с диска, а сервер в интернете, задайте до `deck-client.js`: `<script>window.SLIDES_HOST = 'slides.example.com'</script>` и подключите клиент по полному адресу.

## Расширения (`window.DECK_EXT`)

Если атрибутов не хватает, опишите поведение в `<script>` **до** `engine/deck.js`:

```html
<script>
window.DECK_EXT = {
  // своё нажатие; верните true, если обработали
  click(e, frame, api) {
    const t = e.target.closest('.my-opt'); if (!t) return false;
    frame.querySelectorAll('.my-opt').forEach((o) => o.classList.toggle('win', o === t));
    frame.classList.add('manual');
    return true;
  },
  // своя автосмена для слайда с data-id="predict"
  auto: { predict: { every: 3500, step(frame, api) { api.pick(frame, 'ex', '2'); } } },
  // вызывается при входе на любой слайд
  enter(frame, api) {},
};
</script>
```

`api`: `go(i)`, `next()`, `prev()`, `cur`, `frames`, `pick(frame, группа, ключ)`, `resetFrame(frame)`, `indexOfId(id)`. Тот же объект доступен как `window.__deck`.

Правило то же: меняйте только классы.

## Навигация

- Клавиши: → / PageDown / пробел — вперёд; ← / PageUp — назад; Home / End.
- Стрелки и счётчик в правом нижнем углу создаются сами (или поставьте свой `.nav` с кнопками `data-nav="prev"` / `data-nav="next"` и `.count`).
- `deck.html?slide=5` или `?slide=tools` — открыть сразу нужный слайд.

## Проверка вёрстки

Холст фиксированный, поэтому переполнение видно сразу. Перед сдачей пройдите все слайды в окне 16:9 и запустите проверку из [AGENTS.md](../AGENTS.md#5-проверь). Частые ошибки:

- заголовок `.s2 h2` не переносится (`white-space: nowrap`) — длинный заголовок уйдёт за край; сократите или разрешите перенос и сдвиньте `.sub`;
- в `.bento` больше контента, чем помещается в плитку — уменьшите шрифт в `.f-<id>`, а не глобально;
- в живом графике меньше строк `.pb`, чем вариантов — последние варианты не покажутся.
