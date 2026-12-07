// Общий клиент WebSocket: переподключение, хранение токенов, приветствие роли.
(function () {
  window.connect = function (o) {
    let ws, delay = 500;
    const api = {
      ready: false,
      send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); },
      reset() { try { ws.close(); } catch (e) {} },
    };
    function open() {
      const host = o.host || location.host;
      const proto = o.host ? 'wss' : location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(proto + '://' + host + '/ws');
      ws.onopen = () => {
        delay = 500; api.ready = true;
        o.onStatus && o.onStatus(true);
        api.send({ t: 'hello', role: o.role, token: localStorage.getItem(o.tokenKey) || undefined, ...(o.hello ? o.hello() : {}) });
      };
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.t === 'token') localStorage.setItem(o.tokenKey, m.token);
        if (m.t === 'hostToken') localStorage.setItem('hs_host', m.token); // один токен для пульта и экрана
        if (m.t === 'state') o.onState && o.onState(m);
        else o.onMsg && o.onMsg(m);
      };
      ws.onclose = () => {
        api.ready = false; o.onStatus && o.onStatus(false);
        setTimeout(open, delay); delay = Math.min(delay * 1.7, 8000);
      };
      ws.onerror = () => { try { ws.close(); } catch (e) {} };
    }
    open();
    return api;
  };
  window.esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  window.$ = (s, r) => (r || document).querySelector(s);
  window.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  // Варианты ответа для вопросов single/multi из настроек (src/config.js).
  // sel — объект ответов { [id вопроса]: значение }; после клика по варианту вызывается onChange.
  window.renderQuestion = function (q, prefix) {
    const id = (prefix || '') + q.id;
    if (q.type === 'text') return `<label class="f" for="${esc(id)}">${esc(q.label)}</label><textarea id="${esc(id)}" data-q="${esc(q.id)}" maxlength="${q.max || 500}"></textarea>`;
    return `<label class="f">${esc(q.label)}</label><div class="opts${q.row ? ' row' : ''}" data-q="${esc(q.id)}">` +
      q.options.map((o) => `<div class="opt" role="button" tabindex="0" data-q="${esc(q.id)}" data-id="${esc(o.id)}">${esc(o.label)}</div>`).join('') + '</div>';
  };
  window.pickOption = function (q, sel, rawId) {
    const o = q.options.find((x) => String(x.id) === rawId); if (!o) return;
    if (q.type === 'single') { sel[q.id] = o.id; return; }
    const cur = (sel[q.id] || []).slice();
    const has = cur.some((x) => String(x) === rawId);
    if (o.exclusive) { sel[q.id] = has ? [] : [o.id]; return; }
    const ex = q.options.filter((x) => x.exclusive).map((x) => String(x.id));
    sel[q.id] = has ? cur.filter((x) => String(x) !== rawId) : [...cur.filter((x) => !ex.includes(String(x))), o.id];
  };
  window.isPicked = function (q, sel, rawId) {
    const v = sel[q.id];
    return Array.isArray(v) ? v.some((x) => String(x) === rawId) : v != null && String(v) === rawId;
  };
})();
