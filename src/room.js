import { DurableObject } from 'cloudflare:workers';
import { CONFIG } from './config.js';

// Одна «комната» на весь сайт: анкета, обратная связь, состояние презентации, правки заметок.
// Роли соединений: player (анкета), fb (обратная связь), host (пульт), screen (презентация), guest.

const DAY = 24 * 3600 * 1000;
const MAX_ROWS = 300;
const CMDS = ['next', 'prev', 'goto', 'tap', 'reload'];
const NOTES_MAX = 6000;
const VIEW_MODES = ['deck', 'results', 'report', 'page'];
const clipNotes = (v) => String(v ?? '').replace(/\r\n?/g, '\n').slice(0, NOTES_MAX);
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// ---------- вопросы из CONFIG ----------
const SQ = CONFIG.survey.questions;
const FQ = CONFIG.feedback.questions || [];
const MET = CONFIG.feedback.met || null;
const RATING_MAX = (CONFIG.feedback.rating && CONFIG.feedback.rating.max) || 5;
const isChoice = (q) => q.type === 'single' || q.type === 'multi';
const optOf = (q, v) => (q.options || []).find((o) => String(o.id) === String(v));
const labelOf = (q, v) => (optOf(q, v) || {}).label || '';
const qById = (list, id) => list.find((q) => q.id === id);
const CHARTS = SQ.filter(isChoice).map((q) => q.id);

// Проверяет ответ на вопрос; бросает ошибку с понятным текстом.
function readAnswer(q, raw) {
  if (q.type === 'text') return clip(raw, q.max || 500);
  if (q.type === 'single') {
    const o = optOf(q, raw);
    if (!o) throw new Error('Ответьте на вопрос: ' + (q.short || q.label));
    return o.id;
  }
  const list = (Array.isArray(raw) ? raw : []).map((v) => optOf(q, v)).filter(Boolean).map((o) => o.id);
  return [...new Set(list)];
}

// Обезличенная часть настроек, которую видят все клиенты.
const PUBLIC_CFG = {
  brand: CONFIG.brand,
  survey: CONFIG.survey,
  feedback: CONFIG.feedback,
  report: CONFIG.report,
};

const freshSurvey = () => ({ open: true, rows: {}, fb: {}, wipeAt: null });
const freshDeck = () => ({ slides: [], i: 0 });

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.failures = 0;
    this.lockUntil = 0;
    ctx.blockConcurrencyWhile(async () => {
      this.survey = (await ctx.storage.get('survey')) || freshSurvey();
      if (!this.survey.fb) this.survey.fb = {};
      this.tokens = (await ctx.storage.get('tokens')) || [];
      this.view = (await ctx.storage.get('view')) || { mode: 'deck', chart: CHARTS[0] || null };
      this.deck = (await ctx.storage.get('deck')) || freshDeck();
      // Правки заметок с пульта: { [data-id]: { notes?, ask? } }. Исходные тексты из презентации: base.
      this.edits = (await ctx.storage.get('edits')) || {};
      this.base = (await ctx.storage.get('base')) || {};
    });
  }

  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: 'guest' });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 400000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment() || { role: 'guest' };
    try {
      await this.handle(ws, att, m);
    } catch (e) {
      try { ws.send(JSON.stringify({ t: 'err', msg: String(e.message || e) })); } catch {}
    }
    this.broadcast();
  }

  webSocketClose(ws) {
    try { ws.close(); } catch {}
    this.broadcast(ws);
  }

  webSocketError(ws) { this.broadcast(ws); }

  async alarm() {
    const w = this.survey.wipeAt;
    if (!w) return;
    if (Date.now() >= w) { await this.wipe(); this.broadcast(); }
    else await this.ctx.storage.setAlarm(w);
  }

  async wipe() {
    this.survey = freshSurvey();
    this.view = { mode: 'deck', chart: this.view.chart };
    await this.ctx.storage.put('survey', this.survey);
    await this.ctx.storage.put('view', this.view);
    await this.ctx.storage.deleteAlarm();
  }

  async saveSurvey() {
    // Ответы удаляются сами через сутки после последнего ответа.
    this.survey.wipeAt = Object.keys(this.survey.rows).length || Object.keys(this.survey.fb).length ? Date.now() + DAY : null;
    await this.ctx.storage.put('survey', this.survey);
    if (this.survey.wipeAt) await this.ctx.storage.setAlarm(this.survey.wipeAt);
    else await this.ctx.storage.deleteAlarm();
  }

  // Накладывает правки на слайды; правка, совпавшая с текстом в презентации, больше не нужна.
  applyEdits() {
    for (const [id, e] of Object.entries(this.edits)) {
      const b = this.base[id];
      if (!b) continue;
      if ('notes' in e && e.notes === b.notes) delete e.notes;
      if ('ask' in e && e.ask === b.ask) delete e.ask;
      if (!('notes' in e) && !('ask' in e)) delete this.edits[id];
    }
    for (const s of this.deck.slides) {
      const b = this.base[s.id] || { notes: s.notes, ask: s.ask };
      const e = (s.id && this.edits[s.id]) || {};
      s.notes = 'notes' in e ? e.notes : b.notes;
      s.ask = 'ask' in e ? e.ask : b.ask;
    }
  }

  async handle(ws, att, m) {
    const now = Date.now();
    const set = (a) => { ws.serializeAttachment(a); att = a; };
    const host = () => { if (att.role !== 'host') throw new Error('Нет доступа'); };

    switch (m.t) {
      case 'hello': {
        if (m.role === 'player') {
          const pid = typeof m.token === 'string' && this.survey.rows[m.token] ? m.token : null;
          set({ role: 'player', pid });
        } else if (m.role === 'fb') {
          // обратная связь: свой токен + токен первой анкеты (чтобы спросить про ожидания)
          const fid = typeof m.token === 'string' && this.survey.fb[m.token] ? m.token : null;
          const pid = typeof m.pid === 'string' && this.survey.rows[m.pid] ? m.pid : null;
          set({ role: 'fb', fid, pid });
        } else if (m.role === 'host' || m.role === 'screen') {
          set({ role: this.tokens.includes(m.token) ? m.role : 'guest' });
        }
        return;
      }

      case 'hostAuth': {
        if (now < this.lockUntil) throw new Error('Слишком много попыток, подождите 30 с');
        const pin = this.env.HOST_PIN;
        if (pin && String(m.pin) === String(pin)) {
          this.failures = 0;
          const tok = crypto.randomUUID();
          this.tokens.push(tok);
          if (this.tokens.length > 20) this.tokens.shift();
          await this.ctx.storage.put('tokens', this.tokens);
          set({ role: m.as === 'screen' ? 'screen' : 'host' });
          ws.send(JSON.stringify({ t: 'hostToken', token: tok }));
        } else {
          if (++this.failures >= 5) { this.lockUntil = now + 30000; this.failures = 0; }
          throw new Error(pin ? 'Неверный PIN' : 'На сервере не задан HOST_PIN');
        }
        return;
      }

      // ---------- участник ----------
      case 'submit': {
        if (att.role !== 'player') throw new Error('Не участник');
        if (!this.survey.open) throw new Error('Приём ответов закрыт');
        const nameOn = CONFIG.survey.name && CONFIG.survey.name.enabled;
        const name = nameOn ? clip(m.name, 60) : '';
        if (nameOn && !name) throw new Error(CONFIG.survey.name.title || 'Введите имя');
        const src = m.ans && typeof m.ans === 'object' ? m.ans : {};
        const ans = {};
        for (const q of SQ) ans[q.id] = readAnswer(q, src[q.id]);
        let pid = att.pid;
        if (!pid || !this.survey.rows[pid]) {
          if (Object.keys(this.survey.rows).length >= MAX_ROWS) throw new Error('Слишком много ответов');
          pid = crypto.randomUUID();
          ws.send(JSON.stringify({ t: 'token', token: pid }));
        }
        this.survey.rows[pid] = { name, ans, ts: now };
        set({ role: 'player', pid });
        await this.saveSurvey();
        return;
      }

      case 'feedback': {
        if (att.role !== 'fb') throw new Error('Нет доступа');
        const rating = parseInt(m.rating, 10);
        if (!(rating >= 1 && rating <= RATING_MAX)) throw new Error('Поставьте оценку');
        const row = att.pid && this.survey.rows[att.pid];
        const met = {};
        if (MET && row) {
          const mq = qById(SQ, MET.from);
          for (const x of [].concat((row.ans || {})[MET.from] || [])) {
            const v = m.met && m.met[x];
            if (mq && optOf(mq, x) && MET.options.some((o) => o.id === v)) met[x] = v;
          }
        }
        const src = m.ans && typeof m.ans === 'object' ? m.ans : {};
        const ans = {};
        for (const q of FQ) ans[q.id] = q.type === 'single' && src[q.id] == null ? null : readAnswer(q, src[q.id]);
        let fid = att.fid;
        if (!fid || !this.survey.fb[fid]) {
          if (Object.keys(this.survey.fb).length >= MAX_ROWS) throw new Error('Слишком много ответов');
          fid = crypto.randomUUID();
          ws.send(JSON.stringify({ t: 'token', token: fid }));
        }
        this.survey.fb[fid] = { rating, met, ans, ts: now };
        set({ ...att, fid });
        await this.saveSurvey();
        return;
      }

      // ---------- экран (презентация) ----------
      case 'deck': {
        if (att.role !== 'screen') throw new Error('Нет доступа');
        if (Array.isArray(m.slides)) {
          this.deck.slides = m.slides.slice(0, 120).map((s, i) => ({
            i, title: clip(s.title, 90), block: parseInt(s.block, 10) || 0, notes: clipNotes(s.notes), ask: clip(s.ask, 300), id: clip(s.id, 40),
            remote: clip(s.remote, 60), overlay: /^\/[\w\-./?=&]*$/.test(s.overlay || '') ? clip(s.overlay, 200) : '',
          }));
          this.base = {};
          for (const s of this.deck.slides) if (s.id) this.base[s.id] = { notes: s.notes, ask: s.ask };
          this.applyEdits();
          await this.ctx.storage.put('base', this.base);
          await this.ctx.storage.put('edits', this.edits);
        }
        if (Number.isInteger(m.i)) this.deck.i = m.i;
        if (typeof m.url === 'string' && /^\/[\w\-./]*$/.test(m.url)) this.deck.url = m.url.slice(0, 120);
        if (m.snap && Array.isArray(m.snap.cls)) {
          // классы элементов текущего слайда для копии на пульте; в памяти, на диск не пишется
          this.snap = { i: Number.isInteger(m.snap.i) ? m.snap.i : this.deck.i, cls: m.snap.cls.slice(0, 1500).map((c) => String(c).slice(0, 200)) };
        }
        await this.ctx.storage.put('deck', this.deck);
        return;
      }

      // ---------- ведущий ----------
      case 'cmd': {
        host();
        if (!CMDS.includes(m.cmd)) throw new Error('Неизвестная команда');
        const msg = JSON.stringify({
          t: 'cmd', cmd: m.cmd,
          i: Number.isInteger(m.i) ? m.i : undefined,
          path: Array.isArray(m.path) && m.path.length <= 30 && m.path.every((n) => Number.isInteger(n) && n >= 0 && n < 1000) ? m.path : undefined,
        });
        for (const s of this.ctx.getWebSockets()) {
          const a = s.deserializeAttachment();
          if (a && a.role === 'screen') { try { s.send(msg); } catch {} }
        }
        return;
      }
      case 'edit': {
        host();
        const id = clip(m.id, 40);
        if (!id || !this.deck.slides.some((s) => s.id === id)) throw new Error('Слайд не найден');
        const e = this.edits[id] || {};
        if (typeof m.notes === 'string') e.notes = clipNotes(m.notes);
        if (typeof m.ask === 'string') e.ask = clip(m.ask, 300);
        this.edits[id] = e;
        this.applyEdits();
        await this.ctx.storage.put('edits', this.edits);
        await this.ctx.storage.put('deck', this.deck);
        return;
      }
      case 'edits':
        host();
        ws.send(JSON.stringify({ t: 'edits', edits: this.edits }));
        return;
      case 'view': {
        host();
        const mode = VIEW_MODES.includes(m.mode) ? m.mode : 'deck';
        const chart = CHARTS.includes(m.chart) ? m.chart : this.view.chart;
        const url = mode === 'page' && /^\/[\w\-./?=&]*$/.test(m.url || '') ? String(m.url).slice(0, 200) : null;
        if (mode === 'page' && !url) throw new Error('Нет адреса страницы');
        this.view = { mode, chart, url };
        await this.ctx.storage.put('view', this.view);
        return;
      }
      case 'surveyOpen':
        host();
        this.survey.open = !!m.open;
        await this.ctx.storage.put('survey', this.survey);
        return;
      case 'removeRow':
        host();
        delete this.survey.rows[m.pid];
        await this.saveSurvey();
        return;
      case 'removeFb':
        host();
        delete this.survey.fb[m.fid];
        await this.saveSurvey();
        return;
      case 'wipe':
        host();
        await this.wipe();
        return;
      case 'csv': {
        host();
        const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const nameOn = CONFIG.survey.name && CONFIG.survey.name.enabled;
        const head = [...(nameOn ? ['Имя'] : []), ...SQ.map((x) => x.short || x.label), 'Время'];
        const lines = [head.map(q).join(';')];
        for (const r of Object.values(this.survey.rows).sort((a, b) => a.ts - b.ts)) {
          lines.push([...(nameOn ? [r.name] : []), ...SQ.map((x) => answerText(x, r.ans[x.id])), new Date(r.ts).toISOString()].map(q).join(';'));
        }
        ws.send(JSON.stringify({ t: 'csv', name: 'anketa', text: lines.join('\r\n') }));
        return;
      }
      case 'fbcsv': {
        host();
        const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const mq = MET && qById(SQ, MET.from);
        const head = [CONFIG.feedback.rating.short || 'Оценка', ...(MET ? ['Ожидания'] : []), ...FQ.map((x) => x.short || x.label), 'Время'];
        const lines = [head.map(q).join(';')];
        for (const r of Object.values(this.survey.fb).sort((a, b) => a.ts - b.ts)) {
          const met = MET ? [Object.entries(r.met).map(([x, v]) => labelOf(mq, x) + ': ' + (MET.options.find((o) => o.id === v) || {}).label).join('; ')] : [];
          lines.push([r.rating, ...met, ...FQ.map((x) => answerText(x, r.ans[x.id])), new Date(r.ts).toISOString()].map(q).join(';'));
        }
        ws.send(JSON.stringify({ t: 'csv', name: 'otzyvy', text: lines.join('\r\n') }));
        return;
      }
    }
  }

  // ---------- сводки ----------
  // Сводки для экрана: числа по вариантам и последние ответы на текстовый вопрос обратной связи (fb.texts). Имён нет.
  agg() {
    const rows = Object.values(this.survey.rows);
    const q = {};
    for (const x of SQ.filter(isChoice)) q[x.id] = countOpts(x, rows.map((r) => r.ans[x.id]));
    return {
      total: rows.length,
      q,
      fb: this.fbAgg(),
    };
  }

  // Сводка обратной связи. texts — последние ответы на текстовый вопрос из report.texts (без имён: отзывы анонимные).
  fbAgg() {
    const F = Object.values(this.survey.fb).sort((a, b) => a.ts - b.ts);
    const met = {};
    if (MET) {
      const mq = qById(SQ, MET.from);
      for (const o of (mq ? mq.options : [])) met[o.id] = MET.options.map((v) => F.filter((r) => r.met[o.id] === v.id).length);
    }
    const q = {};
    for (const x of FQ.filter(isChoice)) q[x.id] = countOpts(x, F.map((r) => r.ans[x.id]));
    const tq = (CONFIG.report.texts || '').replace(/^fb:/, '');
    const texts = tq ? [...new Set(F.map((r) => r.ans[tq]).filter(Boolean))].slice(-8) : [];
    return {
      total: F.length,
      rating: F.length ? Math.round(F.reduce((a, r) => a + r.rating, 0) / F.length * 10) / 10 : 0,
      dist: Array.from({ length: RATING_MAX }, (_, k) => F.filter((r) => r.rating === k + 1).length),
      met, q, texts,
    };
  }

  // ---------- рассылка ----------
  liveScreens(exclude) {
    let n = 0;
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const a = ws.deserializeAttachment();
      if (a && a.role === 'screen') n++;
    }
    return n;
  }

  broadcast(exclude) {
    const agg = this.agg();
    const base = { t: 'state', now: Date.now(), cfg: PUBLIC_CFG };
    const live = this.liveScreens(exclude);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const att = ws.deserializeAttachment() || { role: 'guest' };
      let v;
      if (att.role === 'host') {
        v = {
          ...base, role: 'host', view: this.view, agg,
          survey: {
            open: this.survey.open,
            rows: Object.entries(this.survey.rows).map(([pid, r]) => ({ pid, ...r })).sort((a, b) => a.ts - b.ts),
            fb: Object.entries(this.survey.fb).map(([fid, r]) => ({ fid, ...r })).sort((a, b) => a.ts - b.ts),
          },
          deck: { ...this.deck, live, snap: this.snap || null },
        };
      } else if (att.role === 'screen') {
        // На экран уходят только сводки: ни имён, ни отдельных ответов.
        v = { ...base, role: 'screen', view: this.view, agg };
      } else if (att.role === 'player') {
        const r = att.pid && this.survey.rows[att.pid];
        v = { ...base, role: 'player', open: this.survey.open, me: r ? { name: r.name, ans: r.ans } : null };
      } else if (att.role === 'fb') {
        const r = att.pid && this.survey.rows[att.pid];
        const f = att.fid && this.survey.fb[att.fid];
        v = { ...base, role: 'fb', goals: MET && r ? [].concat(r.ans[MET.from] || []) : [], me: f ? { rating: f.rating, met: f.met, ans: f.ans } : null };
      } else {
        v = { t: 'state', now: base.now, role: 'guest' };
      }
      try { ws.send(JSON.stringify(v)); } catch {}
    }
  }
}

function countOpts(q, values) {
  return q.options.map((o) => values.filter((v) => (Array.isArray(v) ? v.some((x) => String(x) === String(o.id)) : String(v) === String(o.id))).length);
}

function answerText(q, v) {
  if (v == null) return '';
  if (q.type === 'text') return v;
  return [].concat(v).map((x) => labelOf(q, x)).join(', ');
}
