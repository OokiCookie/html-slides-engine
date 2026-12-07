// Отчёт по ответам анкет: один и тот же лист для экрана (поверх слайдов) и для страницы /report (печать в PDF).
// Что показывать, задаёт CONFIG.report в src/config.js.
(function () {
  const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (v) => String(v).replace('.', ',');

  const css = `
.trp{width:1600px;height:900px;box-sizing:border-box;padding:48px 72px;background:#F5F5F7;color:#16171D;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;flex-direction:column;gap:24px;position:relative;overflow:hidden}
.trp *{box-sizing:border-box}
.trp::before{content:"";position:absolute;right:-200px;top:-260px;width:900px;height:700px;background:radial-gradient(closest-side,rgba(91,77,255,.16),transparent);pointer-events:none}
.trp-h{display:flex;align-items:flex-end;justify-content:space-between;position:relative}
.trp-h h1{margin:0;font-size:64px;line-height:1;letter-spacing:-.04em;font-weight:800}
.trp-h h1 span{background:linear-gradient(90deg,#5B4DFF,#38BDF8);-webkit-background-clip:text;background-clip:text;color:transparent}
.trp-k{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;position:relative}
.trp-c{background:#fff;border-radius:24px;padding:22px 26px;box-shadow:0 1px 2px rgba(16,17,26,.04),0 12px 40px rgba(60,50,160,.06)}
.trp-k .trp-c{padding:18px 26px;display:flex;flex-direction:column;gap:6px}
.trp-k b{font-size:56px;line-height:1;font-weight:800;letter-spacing:-.03em;background:linear-gradient(90deg,#5B4DFF,#38BDF8);-webkit-background-clip:text;background-clip:text;color:transparent}
.trp-k b em{font-style:normal;font-size:26px;color:#9A9DA8;-webkit-text-fill-color:#9A9DA8}
.trp-k span{font-size:20px;font-weight:600;color:#6E717C}
.trp-g{flex:1;display:grid;grid-template-columns:1.15fr 1fr 1fr;gap:20px;min-height:0;position:relative}
.trp-g.two{grid-template-columns:1.15fr 1fr}
.trp-g .trp-c{display:flex;flex-direction:column;gap:9px;min-height:0;overflow:hidden}
.trp-w{display:flex;gap:10px;padding:14px 0}
.trp-w i{width:14px;height:14px;border-radius:50%;background:#5B4DFF;animation:trpw 1.2s infinite ease-in-out}
.trp-w i:nth-child(2){animation-delay:.15s}.trp-w i:nth-child(3){animation-delay:.3s}
@keyframes trpw{0%,80%,100%{opacity:.2;transform:scale(.8)}40%{opacity:1;transform:none}}
.trp-t{font-size:22px;font-weight:750;letter-spacing:-.01em;margin-bottom:2px}
.trp-r{display:grid;grid-template-columns:1.5fr 1fr 30px;align-items:center;gap:12px;font-size:16px;font-weight:550}
.trp-r .l{line-height:1.2}
.trp-r .t{height:14px;border-radius:7px;background:#EDEDF3;overflow:hidden;display:flex}
.trp-r .t i{display:block;height:100%;background:linear-gradient(90deg,#5B4DFF,#38BDF8);border-radius:7px}
.trp-r .t i.m0{background:#16A34A;border-radius:0}.trp-r .t i.m1{background:#F5A623;border-radius:0}.trp-r .t i.m2{background:#C9CBD3;border-radius:0}
.trp-r .n{text-align:right;font-weight:750}
.trp-leg{display:flex;gap:16px;font-size:15px;color:#6E717C;font-weight:600}
.trp-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}
.trp-sep{height:1px;background:#E4E5EB;margin:6px 0}
.trp-v{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:12px}
.trp-v li{font-size:19px;line-height:1.3;font-weight:600;padding-left:22px;position:relative}
.trp-v li::before{content:"";position:absolute;left:0;top:9px;width:9px;height:9px;border-radius:50%;background:#5B4DFF}
.trp-q{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}
.trp-q li{font-size:16px;line-height:1.3;color:#3A3C46;background:#F6F6FA;border-radius:12px;padding:8px 12px}
`;
  const MET_COLORS = ['#16A34A', '#F5A623', '#C9CBD3'];

  function bars(opts, arr, sort) {
    let order = opts.map((o, i) => i);
    if (sort) order = order.sort((a, b) => (arr[b] || 0) - (arr[a] || 0));
    const max = Math.max(1, ...arr);
    return order.map((i) => `<div class="trp-r"><span class="l">${esc(opts[i].label)}</span><span class="t"><i style="width:${(arr[i] || 0) / max * 100}%"></i></span><span class="n">${arr[i] || 0}</span></div>`).join('');
  }

  // Вопрос по ссылке из настроек: 'level' — анкета в начале, 'fb:take' — обратная связь.
  function ref(cfg, a, key) {
    if (!key) return null;
    const fb = /^fb:/.test(key), id = key.replace(/^fb:/, '');
    const q = ((fb ? cfg.feedback.questions : cfg.survey.questions) || []).find((x) => x.id === id);
    if (!q || !q.options) return null;
    const arr = (fb ? (a.fb && a.fb.q) || {} : a.q || {})[id] || [];
    return { q, arr, multi: q.type === 'multi' };
  }
  const block = (r) => (r ? `<div class="trp-t">${esc(r.q.short || r.q.label)}</div>${bars(r.q.options, r.arr, r.multi)}` : '');

  function html(a, cfg) {
    const R = cfg.report, N = a.total, f = a.fb || { total: 0 };
    const kpi = (v, l) => `<div class="trp-c"><b>${v}</b><span>${esc(l)}</span></div>`;
    const kpis = (R.kpis || []).slice(0, 4).map((k) => {
      if (k.kind === 'total') return kpi(N, k.label);
      if (k.kind === 'option') {
        const r = ref(cfg, a, k.q); const i = r ? r.q.options.findIndex((o) => String(o.id) === String(k.option)) : -1;
        return kpi(N && i >= 0 ? r.arr[i] || 0 : '–', k.label);
      }
      if (k.kind === 'avg') {
        const r = ref(cfg, a, k.q); let s = 0, n = 0;
        if (r) r.q.options.forEach((o, i) => { const c = r.arr[i] || 0; if (typeof o.id === 'number') { s += o.id * c; n += c; } });
        return kpi(n ? `${num((s / n).toFixed(1))}${k.suffix ? `<em> ${esc(k.suffix)}</em>` : ''}` : '–', k.label);
      }
      if (k.kind === 'rating') return kpi(f.total ? `${num(f.rating)}${k.suffix ? `<em> ${esc(k.suffix)}</em>` : ''}` : '–', f.total ? `${k.label}, ${f.total} ${plural(f.total, 'отзыв', 'отзыва', 'отзывов')}` : k.label);
      return '';
    }).join('');

    // Колонка 1: ожидания; если в отзывах есть «сбылись ли», полоска делится по ответам.
    const g = ref(cfg, a, R.goals), M = cfg.feedback.met;
    let col1 = '';
    if (g) {
      const order = g.q.options.map((o, i) => i).sort((x, y) => (g.arr[y] || 0) - (g.arr[x] || 0)).filter((i) => g.arr[i]);
      const maxG = Math.max(1, ...g.arr);
      const metOf = (id) => (M && f.total && f.met && f.met[id]) || null;
      const hasMet = M && order.some((i) => { const m = metOf(g.q.options[i].id); return m && m.some(Boolean); });
      const rows = order.map((i) => {
        const m = metOf(g.q.options[i].id), s = m ? m.reduce((x, y) => x + y, 0) : 0;
        const bar = s ? m.map((n, j) => `<i class="m${Math.min(j, 2)}" style="width:${n / s * 100}%"></i>`).join('') : `<i style="width:${g.arr[i] / maxG * 100}%"></i>`;
        return `<div class="trp-r"><span class="l">${esc(g.q.options[i].label)}</span><span class="t">${bar}</span><span class="n">${g.arr[i]}</span></div>`;
      }).join('');
      const legend = hasMet ? `<div class="trp-leg">${M.options.map((o, j) => `<span><i style="background:${MET_COLORS[Math.min(j, 2)]}"></i>${esc(o.label)}</span>`).join('')}</div>` : '';
      col1 = `<div class="trp-c"><div class="trp-t">${esc(g.q.short || g.q.label)}</div>${legend}${rows}</div>`;
    }

    const mid = R.middle || {};
    const top = ref(cfg, a, mid.top), bottom = ref(cfg, a, f.total && mid.bottomWithFeedback ? mid.bottomWithFeedback : mid.bottom);
    const col2 = top || bottom ? `<div class="trp-c">${block(top)}${top && bottom ? '<div class="trp-sep"></div>' : ''}${block(bottom)}</div>` : '';

    const ai = (a.ai && a.ai.items) || [], busy = !!(a.ai && a.ai.busy);
    const tq = R.texts && (cfg.feedback.questions || []).find((x) => x.id === R.texts.replace(/^fb:/, ''));
    const texts = !ai.length && !busy && tq && f.texts && f.texts.length
      ? `<div class="trp-t">${esc(tq.short || tq.label)}</div><ul class="trp-q">${f.texts.slice(-5).map((t) => `<li>${esc(t.length > 90 ? t.slice(0, 88) + '…' : t)}</li>`).join('')}</ul>` : '';
    const col3 = busy ? '<div class="trp-c"><div class="trp-t">Выводы ИИ</div><div class="trp-w"><i></i><i></i><i></i></div></div>'
      : ai.length ? `<div class="trp-c"><div class="trp-t">Выводы ИИ</div><ul class="trp-v">${ai.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`
      : texts ? `<div class="trp-c">${texts}</div>` : '';
    const cols = [col1, col2, col3].filter(Boolean);
    const title = R.title || ['Отчёт', ''];

    return `<div class="trp">
  <div class="trp-h"><h1>${esc(title[0])} <span>${esc(title[1] || '')}</span></h1></div>
  <div class="trp-k">${kpis}</div>
  <div class="trp-g${cols.length < 3 ? ' two' : ''}">${cols.join('')}</div>
</div>`;
  }

  window.slidesReport = { css, html };
})();
