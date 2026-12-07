/* =====================================================================
   html-slides-engine · движок презентации
   Подключается в конце <body> после всех слайдов: <script src="engine/deck.js"></script>

   ГЛАВНОЕ ПРАВИЛО: всё состояние интерактива хранится в CSS-классах элементов слайда.
   Пульт на телефоне показывает копию слайда и синхронизирует её именно по классам
   (по порядковому номеру элемента внутри слайда). Поэтому:
     • меняйте классы, а не текст и не style (исключение — живые графики анкеты, их рисует deck-client.js);
     • не добавляйте и не удаляйте элементы внутри слайда во время показа;
     • при входе на слайд все классы возвращаются к исходным (как в HTML).

   Атрибуты (подробно — docs/slides.md):
     data-jump="id"            перейти на слайд с data-id="id"
     data-next                 следующий слайд
     data-pick="группа:ключ"   выбрать вариант: всем [data-pick|data-show] этой группы класс on только у ключа
     data-show="группа:ключ"   панель, которая видна (класс on), когда выбран ключ
     data-tog="класс"          переключить класс на слайде (и on/off на самой кнопке)
     data-cycle="a,b,"         по кругу менять классы слайда (пусто = без класса); data-cycle-target="self" — на самой кнопке
     data-flip                 карточка-перевёртыш: класс open
     data-check                отметка: класс on на самом элементе
     data-step                 показать следующий скрытый .rv внутри элемента (или внутри слайда, data-step="slide")
     data-auto="…"             на <section>: автосмена, пока слайд на экране (см. ниже)
   Автосмена (через «;» можно несколько):
     pick:группа:мс            по кругу перебирать варианты группы data-pick
     cycle:a,b,c:мс            по кругу менять классы слайда
     reveal:селектор:мс        показывать элементы по одному (класс on), постоять, начать заново
   Любое нажатие на data-pick, data-step, data-check останавливает автосмену на этом слайде (класс manual).

   Расширение: до подключения deck.js задайте window.DECK_EXT = {
     click(e, frame, api) { … return true, если нажатие обработано },
     auto: { 'id-слайда': { every: 3000, step(frame, api) { … } } },
     enter(frame, api) { … }  // вызывается при входе на каждый слайд
   }
   api = { go, next, prev, cur, frames, pick, resetFrame, indexOfId }
   ===================================================================== */
(function () {
  'use strict';
  var EXT = window.DECK_EXT || {};
  var MIRROR = /[?&]mirror=1/.test(location.search);
  var stage = document.getElementById('stage') || document.querySelector('.stage');
  var frames = Array.prototype.slice.call(stage.querySelectorAll('section.frame'));
  var cur = -1, autoT = 0;
  var $$ = function (root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); };

  /* ---------- строка блоков ---------- */
  // <nav class="route" data-route="Знакомство|Основы|Практика"></nav> строится сама.
  // Номер блока у слайда — data-block (1, 2, 3…). data-block="0" — слайд без строки (обложка, разделитель).
  var routeEl = stage.querySelector('.route');
  if (routeEl && !routeEl.querySelector('li') && routeEl.dataset.route) {
    var ol = document.createElement('ol');
    routeEl.dataset.route.split('|').forEach(function (name, k) {
      var li = document.createElement('li');
      li.dataset.st = String(k + 1);
      li.innerHTML = '<button class="route-btn" type="button"><span class="dot"></span></button>';
      li.firstChild.appendChild(document.createTextNode(name.trim()));
      ol.appendChild(li);
    });
    routeEl.appendChild(ol);
  }
  var routeItems = routeEl ? $$(routeEl, 'li') : [];

  /* ---------- стрелки и счётчик ---------- */
  var navEl = stage.querySelector('.nav');
  if (!navEl) {
    navEl = document.createElement('div');
    navEl.className = 'nav';
    navEl.innerHTML = '<button type="button" data-nav="prev" aria-label="Назад">‹</button><span class="count"></span><button type="button" data-nav="next" aria-label="Вперёд">›</button>';
    stage.appendChild(navEl);
  }
  var countEl = navEl.querySelector('.count');

  /* ---------- исходные классы: при входе на слайд интерактив в начальном состоянии ---------- */
  var initial = new Map();
  function els(f) { return [f].concat($$(f, '*')); }
  frames.forEach(function (f) { initial.set(f, els(f).map(function (e) { return typeof e.className === 'string' ? e.className : null; })); });
  function resetFrame(f) {
    var a = initial.get(f);
    els(f).forEach(function (e, k) { if (typeof a[k] === 'string' && typeof e.className === 'string' && e.className !== a[k]) e.className = a[k]; });
  }

  function go(i) {
    i = Math.max(0, Math.min(frames.length - 1, Math.round(+i) || 0));
    if (i === cur) return;
    resetFrame(frames[i]);
    autoT = 0; autoState = {};
    frames.forEach(function (f, k) { f.classList.toggle('is-active', k === i); });
    cur = i;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    var b = +frames[i].dataset.block || 0;
    if (routeEl) routeEl.classList.toggle('is-hidden', b === 0 || b > routeItems.length);
    routeItems.forEach(function (li) {
      var n = +li.dataset.st;
      li.classList.toggle('is-done', n < b);
      li.classList.toggle('is-active', n === b);
    });
    if (countEl) countEl.textContent = (i + 1) + ' / ' + frames.length;
    if (EXT.enter) EXT.enter(frames[i], api);
  }
  function indexOfId(id) { for (var k = 0; k < frames.length; k++) if (frames[k].dataset.id === id) return k; return cur; }
  function firstOfBlock(b) { for (var k = 0; k < frames.length; k++) if (frames[k].dataset.block === String(b)) return k; return cur; }

  /* ---------- действия ---------- */
  function pick(f, g, key) {
    $$(f, '[data-pick],[data-show]').forEach(function (el) {
      var v = (el.dataset.pick || el.dataset.show).split(':');
      if (v[0] === g) el.classList.toggle('on', v[1] === key);
    });
  }
  function rotate(f, g) {
    var keys = [];
    $$(f, '[data-pick^="' + g + ':"]').forEach(function (d) { var k = d.dataset.pick.split(':')[1]; if (keys.indexOf(k) < 0) keys.push(k); });
    if (!keys.length) return;
    var on = f.querySelector('[data-pick^="' + g + ':"].on'), k = on ? keys.indexOf(on.dataset.pick.split(':')[1]) : -1;
    pick(f, g, keys[(k + 1) % keys.length]);
  }
  function cycle(el, list) {
    var k = -1;
    list.forEach(function (c, j) { if (c && el.classList.contains(c)) k = j; });
    list.forEach(function (c) { if (c) el.classList.remove(c); });
    var n = list[(k + 1) % list.length];
    if (n) el.classList.add(n);
  }
  function step(root) {
    var h = root.querySelector('.rv:not(.on)');
    if (h) { h.classList.add('on'); return true; }
    return false;
  }

  /* ---------- автосмена ---------- */
  // Работает только на экране: копия на пульте повторяет классы экрана, свой таймер ей не нужен.
  var autoState = {};
  function parseAuto(f) {
    if (f._auto !== undefined) return f._auto;
    var list = [];
    (f.dataset.auto || '').split(';').forEach(function (s) {
      s = s.trim(); if (!s) return;
      var p = s.split(':'), kind = p[0], ms = +p[p.length - 1] || 3000, arg = p.slice(1, -1).join(':');
      if (kind === 'pick') list.push({ every: ms, step: function (fr) { rotate(fr, arg); } });
      else if (kind === 'cycle') list.push({ every: ms, step: function (fr) { cycle(fr, arg.split(',')); } });
      else if (kind === 'reveal') list.push({ every: ms, hold: 0, step: function (fr, a) {
        var items = $$(fr, arg), h = items.filter(function (x) { return !x.classList.contains('on'); })[0];
        if (h) { h.classList.add('on'); a.hold = 0; return; }
        if (a.hold < 2) { a.hold++; return; }
        a.hold = 0; items.forEach(function (x, j) { x.classList.toggle('on', j === 0); });
      } });
    });
    var x = EXT.auto && EXT.auto[f.dataset.id];
    if (x) list.push({ every: x.every || 3000, step: function (fr) { x.step(fr, api); } });
    f._auto = list;
    return list;
  }
  if (!MIRROR) setInterval(function () {
    var f = frames[cur]; if (!f) return;
    var list = parseAuto(f);
    if (!list.length || f.classList.contains('manual')) { autoT = 0; return; }
    autoT += 250;
    list.forEach(function (a, k) {
      var st = autoState[k] || (autoState[k] = { t: 0, hold: 0 });
      st.t += 250;
      if (st.t >= a.every) { st.t = 0; a.step(f, st); }
    });
  }, 250);

  /* ---------- нажатия ---------- */
  stage.addEventListener('click', function (e) {
    var f = frames[cur], t;
    if ((t = e.target.closest('[data-nav]'))) { go(cur + (t.dataset.nav === 'prev' ? -1 : 1)); return; }
    if ((t = e.target.closest('.route-btn'))) { go(firstOfBlock(t.parentNode.dataset.st)); return; }
    if (!f || !f.contains(e.target)) return;
    if (EXT.click && EXT.click(e, f, api)) return;
    if ((t = e.target.closest('[data-jump]'))) { go(indexOfId(t.dataset.jump)); return; }
    if (e.target.closest('[data-next]')) { go(cur + 1); return; }
    if ((t = e.target.closest('[data-pick]'))) { var p = t.dataset.pick.split(':'); pick(f, p[0], p[1]); f.classList.add('manual'); return; }
    if ((t = e.target.closest('[data-tog]'))) {
      var on = !f.classList.contains(t.dataset.tog);
      f.classList.toggle(t.dataset.tog, on);
      t.classList.toggle('on', on); t.classList.toggle('off', !on);
      return;
    }
    if ((t = e.target.closest('[data-cycle]'))) { cycle(t.dataset.cycleTarget === 'self' ? t : f, t.dataset.cycle.split(',')); return; }
    if ((t = e.target.closest('[data-step]'))) { f.classList.add('manual'); step(t.dataset.step === 'slide' ? f : t); return; }
    if ((t = e.target.closest('[data-flip]'))) { t.classList.toggle('open'); return; }
    if ((t = e.target.closest('[data-check]'))) { t.classList.toggle('on'); f.classList.add('manual'); return; }
  });

  /* ---------- клавиатура ---------- */
  document.addEventListener('keydown', function (e) {
    var tg = e.target;
    if (tg && (tg.isContentEditable || tg.tagName === 'TEXTAREA' || tg.tagName === 'INPUT')) return;
    if (['ArrowRight', 'PageDown', ' '].indexOf(e.key) > -1) { e.preventDefault(); go(cur + 1); }
    else if (['ArrowLeft', 'PageUp'].indexOf(e.key) > -1) { e.preventDefault(); go(cur - 1); }
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(frames.length - 1);
  });

  /* ---------- масштаб под окно ---------- */
  function fit() {
    var s = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
    stage.style.transform = 'translate(-50%, -50%) scale(' + s + ')';
  }
  window.addEventListener('resize', fit);
  // фокус на кнопке внутри overflow:clip может прокрутить слайд — возвращаем на место
  document.addEventListener('scroll', function (e) {
    var el = e.target === document ? document.scrollingElement : e.target;
    if (el && (el.scrollTop || el.scrollLeft)) { el.scrollTop = 0; el.scrollLeft = 0; }
  }, true);

  var api = {
    go: go, next: function () { go(cur + 1); }, prev: function () { go(cur - 1); },
    get cur() { return cur; }, frames: frames, pick: pick, resetFrame: resetFrame, indexOfId: indexOfId,
  };
  window.__deck = api;
  fit();
  var start = /[?&]slide=([^&]+)/.exec(location.search);
  go(start ? (isNaN(+start[1]) ? indexOfId(decodeURIComponent(start[1])) : +start[1] - 1) : 0);
})();
