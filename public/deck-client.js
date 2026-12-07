// Клиент презентации: связывает deck.html с сервером.
// Обычный режим: подключается как «экран», выполняет команды с пульта, рисует живые графики анкеты,
//   показывает поверх слайдов результаты, отчёт и страницы (data-overlay).
// Режим ?mirror=1 (внутри пульта на телефоне): копия слайда; нажатия уходят на настоящий экран.
// Презентация без сервера работает как обычно: стрелки, клики, всё локально.
//
// Сервер берётся так: window.SLIDES_HOST → тот же сайт (если открыто по http/https) → сайт, с которого загружен этот скрипт.
// Поэтому файл презентации можно открыть и с диска: <script src="https://ваш-сайт/deck-client.js"></script>
(function () {
  const Q = location.search;
  const MIRROR = /[?&]mirror=1/.test(Q), PREVIEW = /[?&]preview=1/.test(Q);
  const SELF = document.currentScript && document.currentScript.src;
  const HOST = window.SLIDES_HOST || (location.protocol.startsWith('http') ? location.host : SELF && /^https?:/.test(SELF) ? new URL(SELF).host : '');
  const ORIGIN = location.protocol.startsWith('http') ? '' : 'https://' + HOST;
  const slides = () => Array.from(document.querySelectorAll('section.frame'));
  const cur = () => Math.max(0, slides().findIndex((s) => s.classList.contains('is-active')));
  const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const activeEls = () => { const s = slides()[cur()]; return s ? [s, ...s.querySelectorAll('*')] : []; };

  function key(k) {
    for (const t of ['keydown', 'keyup'])
      document.dispatchEvent(new KeyboardEvent(t, { key: k, code: k, bubbles: true }));
  }
  function go(i) {
    if (window.__deck && window.__deck.go) return window.__deck.go(i);
    const d = i - cur();
    for (let n = 0; n < Math.abs(d); n++) key(d > 0 ? 'ArrowRight' : 'ArrowLeft');
  }

  const question = (s, id) => s.cfg && s.cfg.survey.questions.find((q) => q.id === id);

  // Живые графики на слайде: <div data-poll="id вопроса"> с готовыми строками .pb (.pl подпись, .pt i полоска, .pn число),
  // и [data-poll-total] — сколько ответили. Меняются только текст и ширина полосок: число элементов и классы не трогаем
  // (на них держится копия слайда на пульте). Вопросы multi сортируются по убыванию.
  function renderPoll(s) {
    const agg = s.agg || {};
    document.querySelectorAll('[data-poll-total]').forEach((el) => { el.textContent = agg.total || 0; });
    document.querySelectorAll('[data-poll]').forEach((box) => {
      const q = question(s, box.dataset.poll), arr = (agg.q || {})[box.dataset.poll];
      if (!q || !Array.isArray(arr)) return;
      let order = q.options.map((o, i) => i);
      if (q.type === 'multi') order = order.sort((a, b) => (arr[b] || 0) - (arr[a] || 0));
      const max = Math.max(1, ...arr);
      box.querySelectorAll('.pb').forEach((row, r) => {
        const i = order[r]; if (i == null) return;
        row.querySelector('.pl').textContent = q.options[i].label;
        row.querySelector('.pt i').style.width = ((arr[i] || 0) / max * 100) + '%';
        row.querySelector('.pn').textContent = arr[i] || 0;
      });
    });
  }

  /* ================= КОПИЯ СЛАЙДА (внутри пульта) ================= */
  if (MIRROR) {
    const st = document.createElement('style');
    st.textContent = 'html,body{cursor:default}' + (PREVIEW ? 'body{pointer-events:none}' : '');
    document.head.appendChild(st);
    window.addEventListener('message', (e) => {
      const m = e.data || {};
      if (m.type === 'goto' && Number.isInteger(m.i)) go(m.i);
      if (m.type === 'agg' && m.agg && m.cfg) renderPoll(m);
      if (m.type === 'snap' && !PREVIEW) {
        if (Number.isInteger(m.i) && m.i !== cur()) go(m.i);
        const els = activeEls();
        els.forEach((el, k) => { const c = m.cls[k]; if (c != null && el.className !== c && typeof el.className === 'string') el.className = c; });
      }
    });
    if (!PREVIEW) {
      document.addEventListener('click', (e) => {
        // строка блоков лежит вне слайда: переключаем блок на экране, а не только в копии
        const rb = e.target.closest && e.target.closest('[data-st] .route-btn');
        if (rb) {
          e.preventDefault(); e.stopPropagation();
          const b = rb.parentNode.dataset.st, i = slides().findIndex((f) => f.dataset.block === b);
          if (i >= 0) parent.postMessage({ type: 'goto', i }, '*');
          return;
        }
        // нажатие внутри слайда: путь до элемента по индексам детей, экран нажмёт тот же элемент
        const s = slides()[cur()]; if (!s || !s.contains(e.target)) return;
        e.preventDefault(); e.stopPropagation();
        const path = []; let n = e.target;
        while (n && n !== s) { path.unshift(Array.prototype.indexOf.call(n.parentNode.children, n)); n = n.parentNode; }
        parent.postMessage({ type: 'tap', path }, '*');
      }, true);
    }
    const ready = () => parent.postMessage({ type: 'ready' }, '*');
    if (document.readyState === 'complete') ready(); else window.addEventListener('load', ready);
    return;
  }

  /* ================= ЭКРАН ================= */
  // Точка связи в правом нижнем углу: серая — нет сервера, жёлтая — нет входа, зелёная — экран подключён. Клик — ввести PIN.
  const dot = document.createElement('div');
  dot.style.cssText = 'position:fixed;right:6px;bottom:6px;width:10px;height:10px;border-radius:50%;background:#555;z-index:99999;cursor:pointer;opacity:.6';
  dot.title = 'Связь с пультом';
  const layer = (z, bg) => {
    const d = document.createElement('div');
    d.style.cssText = `position:fixed;inset:0;background:${bg};z-index:${z};display:none;overflow:hidden`;
    const add = () => document.body.appendChild(d);
    if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
    return d;
  };
  if (document.body) document.body.appendChild(dot); else document.addEventListener('DOMContentLoaded', () => document.body.appendChild(dot));

  let ws, state = null, lastSnap = '';
  function sendDeck(force) {
    const i = cur(), cls = activeEls().map((e) => (typeof e.className === 'string' ? e.className : ''));
    const snapSig = i + '|' + cls.join('\u0001');
    if (!force && snapSig === lastSnap) return; lastSnap = snapSig;
    ws.send({ t: 'deck', i, url: location.pathname, snap: { i, cls } });
  }
  function reportSlides() {
    ws.send({
      t: 'deck', url: location.pathname,
      slides: slides().map((s) => ({
        title: s.dataset.title || clip(s.querySelector('h1,h2,h3') && s.querySelector('h1,h2,h3').textContent, 80) || 'Слайд',
        block: s.dataset.block, notes: s.dataset.notes || '', ask: s.dataset.ask || '', id: s.dataset.id || '',
        remote: s.dataset.remote || '', overlay: s.dataset.overlay || '',
      })),
    });
    sendDeck(true);
  }

  function exec(m) {
    if (m.cmd === 'next') key('ArrowRight');
    else if (m.cmd === 'prev') key('ArrowLeft');
    else if (m.cmd === 'goto' && Number.isInteger(m.i)) go(m.i);
    else if (m.cmd === 'reload') location.reload();
    else if (m.cmd === 'tap' && Array.isArray(m.path)) {
      let el = slides()[cur()];
      for (const k of m.path) { el = el && el.children[k]; }
      if (el && el.click) el.click();
    }
    setTimeout(() => sendDeck(true), 60);
  }


  // Результаты одного вопроса на весь экран (вкладка «Анкета» на пульте → «Показать на экране»).
  const ov = layer(99998, '#F5F5F7');
  function showResults(s) {
    const q = s.view && s.view.mode === 'results' && question(s, s.view.chart);
    if (!q) { ov.style.display = 'none'; return; }
    const arr = (s.agg.q || {})[q.id] || [], max = Math.max(1, ...arr);
    ov.innerHTML = `<div style="height:100%;display:flex;flex-direction:column;justify-content:center;padding:7vh 8vw;font-family:Inter,system-ui,sans-serif;color:#16171D">
      <div style="font-size:5vh;font-weight:800;letter-spacing:-.03em;margin-bottom:4vh">${esc(q.label)}</div>` +
      q.options.map((o, i) => `<div style="display:flex;align-items:center;gap:2vw;margin:1.3vh 0;font-size:3vh;font-weight:600">
        <div style="width:32vw">${esc(o.label)}</div>
        <div style="flex:1;background:#EDEDF3;border-radius:1vh;height:4vh;overflow:hidden"><div style="height:100%;width:${(arr[i] || 0) / max * 100}%;background:linear-gradient(90deg,#5B4DFF,#38BDF8);border-radius:1vh;transition:width .5s"></div></div>
        <div style="width:5vw;text-align:right;font-weight:800">${arr[i] || 0}</div></div>`).join('') +
      `<div style="margin-top:3vh;color:#6E717C;font-size:2.4vh">Ответили: ${s.agg.total}</div></div>`;
    ov.style.display = 'block';
  }

  // Любая страница сайта поверх слайдов: слайд с data-overlay="/demo.html" → кнопка «Страница» на пульте.
  const page = layer(99997, '#fff');
  function showPage(s) {
    const url = s.view && s.view.mode === 'page' ? s.view.url : null;
    if (url && page.dataset.url !== url) {
      page.dataset.url = url;
      page.innerHTML = '';
      const f = document.createElement('iframe');
      f.src = ORIGIN + url;
      f.style.cssText = 'width:100%;height:100%;border:0;display:block';
      f.onload = () => { try { f.contentWindow.focus(); } catch (e) {} };
      page.appendChild(f);
    }
    if (!url && page.firstChild) { page.innerHTML = ''; page.dataset.url = ''; }
    page.style.display = url ? 'block' : 'none';
  }

  // Отчёт поверх слайдов (кнопка «Отчёт» на пульте, слайды с data-remote="report").
  const rep = layer(99996, '#F5F5F7');
  let repLib = null, repSig = '';
  function fitRep() {
    const b = rep.querySelector('.trp'); if (!b) return;
    const k = Math.min(innerWidth / 1600, innerHeight / 900);
    b.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(' + k + ')';
  }
  addEventListener('resize', fitRep);
  function showReport(s) {
    const on = !!(s.view && s.view.mode === 'report');
    rep.style.display = on ? 'block' : 'none';
    if (!on) return;
    if (!window.slidesReport) {
      if (!repLib) {
        repLib = document.createElement('script');
        repLib.src = ORIGIN + '/report.js';
        repLib.onload = () => state && showReport(state);
        document.head.appendChild(repLib);
      }
      return;
    }
    const sig = JSON.stringify(s.agg); if (sig === repSig && rep.firstChild) return; repSig = sig;
    const R = window.slidesReport;
    rep.innerHTML = '<style>' + R.css + '</style>' + R.html(s.agg, s.cfg);
    fitRep();
  }

  // Экран и ноутбук не засыпают (Screen Wake Lock, нужен https или localhost)
  let wl = null;
  async function keepAwake() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || (wl && !wl.released)) return;
    try { wl = await navigator.wakeLock.request('screen'); } catch (e) {}
  }
  keepAwake();
  document.addEventListener('visibilitychange', keepAwake);
  ['click', 'keydown', 'touchstart'].forEach((t) => document.addEventListener(t, keepAwake, { passive: true }));
  setInterval(keepAwake, 30000);

  // QR: <div data-qr="feedback"></div> → QR на https://сайт/feedback; рядом [data-qr-url] получит адрес текстом.
  function qr() {
    const els = document.querySelectorAll('[data-qr]'); if (!els.length || !HOST) return;
    const base = location.protocol.startsWith('http') ? location.origin + '/' : 'https://' + HOST + '/';
    const draw = () => els.forEach((el) => {
      const url = base + (el.dataset.qr || '');
      const q = window.qrcode(0, 'M'); q.addData(url); q.make();
      el.innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
      const t = el.parentNode.querySelector('[data-qr-url]'); if (t) t.textContent = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    });
    if (window.qrcode) return draw();
    const sc = document.createElement('script'); sc.src = ORIGIN + '/qrcode.js';
    sc.onload = draw; document.head.appendChild(sc);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', qr); else qr();

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function start() {
    ws = connect({
      role: 'screen', tokenKey: 'hs_host', host: location.protocol.startsWith('http') ? undefined : HOST,
      onStatus(ok) { dot.style.background = ok ? '#f5a623' : '#555'; if (!ok) ws.sent = 0; },
      onState(s) {
        state = s;
        dot.style.background = s.role === 'screen' ? '#3ddc97' : '#f5a623';
        if (s.role === 'screen') { if (!ws.sent) { ws.sent = 1; reportSlides(); } showResults(s); renderPoll(s); showPage(s); showReport(s); }
      },
      onMsg(m) {
        if (m.t === 'cmd') exec(m);
        if (m.t === 'err' && /PIN/.test(m.msg)) alert(m.msg);
      },
    });
    dot.onclick = () => {
      if (state && state.role === 'screen') return;
      const pin = prompt('PIN ведущего');
      if (pin) ws.send({ t: 'hostAuth', pin, as: 'screen' });
    };
    let t = 0;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => ws.ready && state && state.role === 'screen' && sendDeck(), 60); })
      .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
    // Снимок слайда сервер держит только в памяти: после перезапуска комнаты он пропадает.
    // Поэтому раз в 10 с отправляем его заново, даже если на слайде ничего не менялось.
    let tick = 0;
    setInterval(() => { if (ws.ready && state && state.role === 'screen') sendDeck(++tick % 5 === 0); }, 2000);
  }

  if (!HOST) return; // открыто с диска без адреса сервера: только локальная презентация
  if (typeof window.connect !== 'function') {
    const sc = document.createElement('script'); sc.src = ORIGIN + '/common.js';
    sc.onload = start; document.head.appendChild(sc);
  } else start();
})();
