// Вписывает правки заметок и «вопросов залу», сделанные на пульте, в файлы презентации.
// На пульте правки хранятся на сервере поверх заметок из deck.html; этот скрипт переносит их в сами файлы.
//
//   node tools/apply-notes.mjs                       — локальный сервер (ws://localhost:8788), PIN из .dev.vars
//   node tools/apply-notes.mjs --url wss://ваш-сайт   — свой сайт; PIN из --pin или переменной SLIDES_PIN
//   node tools/apply-notes.mjs --dry                 — только показать, что изменится
//   node tools/apply-notes.mjs file1.html file2.html — какие файлы править (по умолчанию public/deck.html)
//
// Перед записью копии файлов кладутся в папку notes-backup (она в .gitignore).
// Нужен Node.js 22+ (встроенный WebSocket).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const DRY = args.includes('--dry'); if (DRY) args.splice(args.indexOf('--dry'), 1);

let url = opt('--url') || process.env.SLIDES_URL || 'ws://localhost:8788';
url = url.replace(/^http/, 'ws').replace(/\/+$/, '');
if (!/\/ws$/.test(url)) url += '/ws';

let PIN = opt('--pin') || process.env.SLIDES_PIN;
if (!PIN) {
  const dv = path.join(ROOT, '.dev.vars');
  if (fs.existsSync(dv)) PIN = (fs.readFileSync(dv, 'utf8').match(/^HOST_PIN\s*=\s*"?([^"\s]+)/m) || [])[1];
}
if (!PIN) throw new Error('Нет PIN: передайте --pin, задайте SLIDES_PIN или HOST_PIN в .dev.vars');

const FILES = args.length ? args.map((f) => path.resolve(f)) : [path.join(ROOT, 'public', 'deck.html')];

const edits = await new Promise((resolve, reject) => {
  const ws = new WebSocket(url);
  const t = setTimeout(() => { ws.close(); reject(new Error('Сервер не ответил')); }, 10000);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hostAuth', pin: PIN, as: 'host' }));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'hostToken') ws.send(JSON.stringify({ t: 'edits' }));
    if (m.t === 'edits') { clearTimeout(t); ws.close(); resolve(m.edits); }
    if (m.t === 'err') { clearTimeout(t); ws.close(); reject(new Error(m.msg)); }
  };
  ws.onerror = () => { clearTimeout(t); reject(new Error('Нет связи с ' + url)); };
});

const ids = Object.keys(edits);
if (!ids.length) { console.log('Правок нет.'); process.exit(0); }

const enc = (v) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '&#10;');
const dec = (v) => v.replace(/&#10;/g, '\n').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function setAttr(tag, name, value) {
  const re = new RegExp('(\\s)' + name + '="[^"]*"');
  if (value === '') return tag.replace(new RegExp('\\s' + name + '="[^"]*"'), '');
  if (re.test(tag)) return tag.replace(re, (_, sp) => `${sp}${name}="${enc(value)}"`);
  // атрибута не было: data-ask ставим после data-id, data-notes в конец тега
  if (name === 'data-ask') return tag.replace(/(data-id="[^"]*")/, `$1 ${name}="${enc(value)}"`);
  return tag.replace(/>$/, ` ${name}="${enc(value)}">`);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
for (const file of FILES) {
  let html = fs.readFileSync(file, 'utf8');
  const done = [];
  for (const id of ids) {
    const re = new RegExp('<section\\b(?:[^>"]|"[^"]*")*?\\sdata-id="' + id.replace(/[^\w-]/g, '\\$&') + '"(?:[^>"]|"[^"]*")*>');
    const m = html.match(re);
    if (!m) { console.log(`  ! ${path.basename(file)}: нет слайда ${id}`); continue; }
    let tag = m[0];
    const e = edits[id];
    const was = (n) => { const x = tag.match(new RegExp('\\s' + n + '="([^"]*)"')); return x ? dec(x[1]) : ''; };
    if (typeof e.notes === 'string' && was('data-notes') !== e.notes) { tag = setAttr(tag, 'data-notes', e.notes); done.push(id + ' (заметки)'); }
    if (typeof e.ask === 'string' && was('data-ask') !== e.ask) { tag = setAttr(tag, 'data-ask', e.ask); done.push(id + ' (вопрос залу)'); }
    html = html.replace(m[0], () => tag);
  }
  console.log(`${path.basename(file)}: ${done.length ? done.join(', ') : 'без изменений'}`);
  if (DRY || !done.length) continue;
  const bdir = path.join(ROOT, 'notes-backup');
  fs.mkdirSync(bdir, { recursive: true });
  fs.copyFileSync(file, path.join(bdir, `${stamp} ${path.basename(file)}`));
  fs.writeFileSync(file, html);
}
if (!DRY) console.log('Готово. Чтобы сайт отдавал новый deck.html, выложите его заново (npm run deploy).');
