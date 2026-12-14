// Проверка public/engine/p2p.js в настоящем браузере (Chromium через Playwright). Без интернета и брокера:
// описания соединения передаёт этот скрипт. Страницы открываются с file://, как будет открыт deck.html с диска.
//
//   node tools/p2p-test.cjs          # проверки + нагрузочный прогон на 10, 30 и 60 телефонов
//   node tools/p2p-test.cjs --quick  # только проверки
//
// Нужен Playwright (require('playwright')). В зависимости проекта он не входит.
// Нагрузочный прогон идёт внутри одного браузера по loopback: он показывает, что код не ломается и не тормозит
// на десятках соединений, но НЕ заменяет проверку на реальных телефонах в реальной сети.
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const BLANK = 'file://' + path.join(ROOT, 'public/fonts/LICENSE.txt'); // любая локальная страница file://
const LIB = path.join(ROOT, 'public/engine/p2p.js');
const QUICK = process.argv.includes('--quick');

let failed = 0;
const ok = (c, name, extra) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!c) failed++; };

async function open(browser) {
  const page = await browser.newPage();
  await page.goto(BLANK);
  await page.addScriptTag({ path: LIB });
  return page;
}

// Ноутбук: принимает описание, отвечает, складывает каналы в window.links и отвечает эхом.
const hostSetup = () => {
  window.links = [];
  window.got = 0;
  window.accept = async (offer) => {
    const r = await P2P.accept(offer);
    r.link.then((l) => { window.links.push(l); l.onmessage = (m) => { window.got++; if (m.echo !== undefined) l.send({ echo: m.echo }); }; });
    return r.answer;
  };
};

(async () => {
  const browser = await chromium.launch();
  const host = await open(browser);
  await host.evaluate(hostSetup);

  // Подключает новую страницу-телефон к host. Возвращает страницу, когда канал открыт.
  async function phone() {
    const p = await open(browser);
    await p.exposeFunction('exchange', (offer) => host.evaluate((o) => window.accept(o), offer));
    await p.evaluate(async () => {
      window.inbox = [];
      window.link = await P2P.dial((offer) => window.exchange(offer));
      window.link.onmessage = (m) => window.inbox.push(m);
    });
    return p;
  }

  // 1. file:// и базовое соединение
  const p1 = await phone();
  ok(await p1.evaluate(() => location.protocol === 'file:' && typeof RTCPeerConnection === 'function'), 'страница с file:// создаёт WebRTC-соединение');
  ok(await p1.evaluate(() => window.link.ready), 'канал открыт');

  // 2. эхо: короткое сообщение
  await p1.evaluate(() => window.link.send({ echo: 'привет' }));
  await p1.waitForFunction(() => window.inbox.length === 1);
  ok(await p1.evaluate(() => window.inbox[0].echo === 'привет'), 'короткое сообщение доходит и возвращается');

  // 3. большое сообщение: кириллица и эмодзи на границах кадров (15000 символов)
  const big = await p1.evaluate(() => {
    let s = '';
    while (s.length < 400000) s += 'Слайд №' + s.length + ' 😀 текст ';
    window.link.send({ echo: s });
    return s.length;
  });
  await p1.waitForFunction(() => window.inbox.length === 2, null, { timeout: 15000 });
  const same = await p1.evaluate((n) => {
    const r = window.inbox[1].echo; let s = '';
    while (s.length < 400000) s += 'Слайд №' + s.length + ' 😀 текст ';
    return r.length === n && r === s;
  }, big);
  ok(same, 'сообщение ' + big + ' символов (кириллица, эмодзи) целое, без порчи', 'после нарезки на кадры');

  // 4. порядок: 200 сообщений подряд приходят по порядку
  await p1.evaluate(() => { window.inbox.length = 0; for (let i = 0; i < 200; i++) window.link.send({ echo: i }); });
  await p1.waitForFunction(() => window.inbox.length === 200, null, { timeout: 15000 });
  ok(await p1.evaluate(() => window.inbox.every((m, i) => m.echo === i)), '200 сообщений подряд приходят по порядку');

  // 5. закрытие: хост видит, что телефон ушёл
  await host.evaluate(() => { window.closedAt = 0; window.links[0].onclose = () => { window.closedAt = 1; }; });
  await p1.evaluate(() => window.link.close());
  await host.waitForFunction(() => window.closedAt === 1, null, { timeout: 10000 }).catch(() => {});
  ok(await host.evaluate(() => window.closedAt === 1), 'хост получает onclose, когда телефон закрыл канал');

  // 6. таймаут: ответ не применён, канал не откроется (так выглядит сеть, где WebRTC не соединяется)
  const p6 = await open(browser);
  await p6.exposeFunction('exchange', (offer) => host.evaluate((o) => window.accept(o), offer));
  const res = await p6.evaluate(async () => {
    P2P.timeout = 1500;
    const orig = RTCPeerConnection.prototype.setRemoteDescription;
    RTCPeerConnection.prototype.setRemoteDescription = async function () {};
    try { await P2P.dial((o) => window.exchange(o)); return 'opened'; } catch (e) { return e.message; } finally { RTCPeerConnection.prototype.setRemoteDescription = orig; }
  });
  ok(res === 'timeout', 'если канал не открылся, dial завершается ошибкой timeout', '(' + res + ')');

  // 7. нагрузка: N телефонов к одному ноутбуку, рассылка с ноутбука всем, ответ каждого
  if (!QUICK) {
    for (const n of [10, 30, 60]) {
      await host.evaluate(() => { window.links.length = 0; window.got = 0; });
      const t0 = Date.now();
      const phones = [];
      let err = null;
      try { for (let i = 0; i < n; i++) phones.push(await phone()); } catch (e) { err = e.message; }
      const tConn = Date.now() - t0;
      if (err) { ok(false, `${n} телефонов: подключились ${phones.length}`, err); for (const p of phones) await p.close(); continue; }
      const t1 = Date.now();
      await host.evaluate(() => window.links.forEach((l) => l.send({ t: 'ping', pad: 'x'.repeat(2000) })));
      await Promise.all(phones.map((p) => p.evaluate(() => { window.link.onmessage = null; window.link.send({ vote: 1 }); })));
      await host.waitForFunction((n) => window.got >= n, n, { timeout: 15000 }).catch(() => {});
      const got = await host.evaluate(() => window.got);
      ok(got >= n, `${n} телефонов подключены и ответили`, `подключение ${tConn} мс, ответы ${Date.now() - t1} мс, получено ${got}`);
      for (const p of phones) await p.close();
    }
  }

  await browser.close();
  console.log(failed ? '\nПровалено проверок: ' + failed : '\nВсе проверки пройдены');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
