// Транспорт WebRTC (канал данных) для режима C: связь ноутбука и телефона без своего сервера.
// Здесь только передача сообщений. Как договориться о соединении (брокер, QR), решает вызывающий код:
// P2P.dial и P2P.accept принимают и отдают описания соединения (offer, answer) как обычные объекты.
//
// Телефон:   const link = await P2P.dial((offer) => /* доставить offer ноутбуку, вернуть его answer */);
// Ноутбук:   const { answer, link } = await P2P.accept(offer); /* отправить answer телефону */  const l = await link;
// Дальше у link: send(объект), onmessage(объект), onclose(), opened (Promise), ready, close().
//
// Объекты уходят как JSON. Большие сообщения (например, текст презентации) режутся на части и собираются обратно.
// Протокол кадров: первый символ M (целое сообщение), P (часть), E (последняя часть).
(function () {
  const CHUNK = 15000;       // символов в одном кадре; даже в худшем случае (3 байта на символ) это меньше 64 КБ
  const HIGH = 1 << 20;      // не копить в очереди канала больше 1 МБ
  const P2P = (window.P2P = { iceServers: [], timeout: 15000 });

  // Без STUN-серверов соединяются только устройства одной сети. Для связи через интернет добавьте серверы:
  // P2P.iceServers = [{ urls: 'stun:...' }]
  const newPc = () => new RTCPeerConnection({ iceServers: P2P.iceServers });

  // Ждём, пока браузер соберёт все адреса, чтобы отправить описание одним сообщением (без обмена по частям).
  // Не дольше 3 с: в тестовой песочнице сбор не сообщал о завершении, и каждое соединение занимало ровно эти 3 с.
  function gathered(pc) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((res) => {
      const t = setTimeout(res, 3000);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); }
      });
    });
  }
  const desc = (pc) => ({ type: pc.localDescription.type, sdp: pc.localDescription.sdp });

  function link(dc, pc) {
    const q = [];
    let buf = '', closed = false;
    const api = {
      ready: dc.readyState === 'open', onmessage: null, onclose: null,
      opened: new Promise((res) => { if (dc.readyState === 'open') res(); else dc.addEventListener('open', res, { once: true }); }),
      send(m) {
        const s = JSON.stringify(m);
        if (s.length <= CHUNK) q.push('M' + s);
        else {
          for (let i = 0; i < s.length;) {
            let end = Math.min(i + CHUNK, s.length);
            // не разрезаем суррогатную пару (эмодзи): иначе символ испортится
            if (end < s.length && s.charCodeAt(end - 1) >= 0xd800 && s.charCodeAt(end - 1) <= 0xdbff) end--;
            q.push((end >= s.length ? 'E' : 'P') + s.slice(i, end));
            i = end;
          }
        }
        pump();
      },
      close() { try { dc.close(); } catch (e) {} try { pc.close(); } catch (e) {} },
    };
    function pump() {
      while (q.length && dc.readyState === 'open') {
        if (dc.bufferedAmount > HIGH) return; // продолжим по событию bufferedamountlow
        dc.send(q.shift());
      }
    }
    function end() { if (closed) return; closed = true; api.ready = false; api.onclose && api.onclose(); }
    dc.bufferedAmountLowThreshold = HIGH / 2;
    dc.onbufferedamountlow = pump;
    dc.addEventListener('open', () => { api.ready = true; pump(); });
    dc.addEventListener('close', end);
    pc.addEventListener('connectionstatechange', () => { if (/failed|closed/.test(pc.connectionState)) end(); });
    dc.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      const t = e.data[0], d = e.data.slice(1);
      let s;
      if (t === 'M') s = d; else if (t === 'P') { buf += d; return; } else if (t === 'E') { s = buf + d; buf = ''; } else return;
      let m; try { m = JSON.parse(s); } catch (x) { return; }
      api.onmessage && api.onmessage(m);
    };
    return api;
  }

  // Сторона, которая начинает соединение (телефон). exchange(offer) должен вернуть answer от другой стороны.
  // Если за P2P.timeout мс канал не открылся (например, WebRTC закрыт сетью), бросает ошибку 'timeout'.
  P2P.dial = async function (exchange) {
    const pc = newPc(), dc = pc.createDataChannel('slides');
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    await pc.setRemoteDescription(await exchange(desc(pc)));
    const l = link(dc, pc);
    let t;
    try {
      await Promise.race([l.opened, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), P2P.timeout); })]);
    } catch (e) { l.close(); throw e; } finally { clearTimeout(t); }
    return l;
  };

  // Сторона, которая отвечает (ноутбук). Возвращает answer сразу, а link (Promise) появляется, когда канал создан.
  P2P.accept = async function (offer) {
    const pc = newPc();
    const link$ = new Promise((res) => { pc.ondatachannel = (e) => res(link(e.channel, pc)); });
    await pc.setRemoteDescription(offer);
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    return { answer: desc(pc), link: link$ };
  };
})();
