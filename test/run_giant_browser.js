// 브라우저 확인: 칸 단위 변환(큰 도면). 시험에서는 기준(30만 개)을 낮춰 작은 블록 배열 도면으로 돌린다.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..'), shots = path.join(__dirname, 'shots'), out = path.join(__dirname, 'out');
fs.mkdirSync(shots, { recursive: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0; const check = (name, cond, info) => { if (!cond) fails++; console.log((cond ? '  ok   ' : '  FAIL ') + name + (info ? '  ' + info : '')); };
const o = [], w = (c, v) => o.push(String(c), String(v)), rc = (l, x0, y0, x1, y1) => { w(0, 'LWPOLYLINE'); w(8, l); w(90, 4); w(70, 1); for (const q of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) { w(10, q[0]); w(20, q[1]); } };
w(0, 'SECTION'); w(2, 'BLOCKS'); w(0, 'BLOCK'); w(8, '0'); w(2, 'PX'); w(70, 0); w(10, 0); w(20, 0); w(30, 0); w(3, 'PX');
rc('L1_TOP', 0.3, 0.3, 0.9, 0.9); rc('L1_TOP', 2.0, 0.3, 2.6, 0.9); rc('L1_TOP', 0.9, 0.5, 2.0, 0.7); rc('SM_TOP', 0.25, 0.25, 0.95, 0.95); rc('SM_TOP', 1.95, 0.25, 2.65, 0.95);
w(0, 'ENDBLK'); w(0, 'ENDSEC'); w(0, 'SECTION'); w(2, 'ENTITIES');
w(0, 'INSERT'); w(8, '0'); w(2, 'PX'); w(10, 20); w(20, 30); w(70, 60); w(71, 50); w(44, 3.2); w(45, 3.0);
w(0, 'ENDSEC'); w(0, 'EOF');
fs.writeFileSync(path.join(out, 'giant.dxf'), o.join('\n'));
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, acceptDownloads: true });
  const errors = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(String(e)));
  await page.goto('file:///' + path.join(root, 'DXF_to_Gerber.html').replace(/\\/g, '/'));
  await page.evaluate(() => { window.__app.S.giantMin = 5000; });
  await page.evaluate(() => { window.__plans = []; const f = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'dxf2gerber_lastplan') window.__plans.push(v); return f.call(this, k, v); }; });
  const done = () => page.waitForFunction(() => window.__app.S.result && !window.__app.S.busy && !window.__app.S.dirty, null, { timeout: 120000 });
  await page.setInputFiles('#file', path.join(out, 'giant.dxf'));
  check('읽기: 큰 도면은 개수만 센다(15,000개)', /객체 약 15,000개/.test(await page.textContent('#fileMsg')) && await page.evaluate(() => window.__app.S.base.shapes.length === 0), (await page.textContent('#fileMsg')).slice(0, 60));
  await page.click('#btnConvert'); await done(); await page.waitForTimeout(300);
  const st = await page.evaluate(() => { const S = window.__app.S, G = S.base.giant; return G ? { n: G.nShapes, cells: G.nCells, cls: G.classes.length, red: G.nReduced, shapes: S.base.shapes.length, bad: S.result.layers.map(l => l.verify.nBad).join('/'), full: S.result.layers.map(l => l.full.pads + '/' + l.full.traces).join(' ') } : null; });
  check('칸 단위로 변환됨: 대표 칸만 남음', st && st.n === 15000 && st.cells === 3000 && st.cls < 60 && st.red < 3000 && st.bad === '0/0', JSON.stringify(st));
  check('전체 환산 수: 패드 6000·배선 3000 / 마스크 6000', st && st.full === '6000/3000 6000/0', st && st.full);
  { const pl = await page.evaluate(() => ({ a: window.__plans, left: localStorage.getItem('dxf2gerber_lastplan') }));
    check('변환 중 계획과 멈춘 곳을 적어 두고 끝나면 지움', pl.a.length >= 2 && /칸 단위/.test(pl.a[0]) && pl.a.some(t => /멈춘 곳: /.test(t)) && pl.left === null, pl.a.length + '번 · ' + (pl.a[pl.a.length - 1] || '').slice(-80)); }
  { // 미리보기는 패널 전체: 대표에서 가장 먼 자리에도 결과가 그려진다(멀리서는 칸을 간략히 칠하고, 확대하면 패드·빈 곳이 제 모양)
    const r = await page.evaluate(async () => { const { S, V } = window.__app, cv = document.getElementById('cv'), R = S.result, q = S.base.giant.classes.slice().sort((a, b) => b.n - a.n)[0], ox = R.offset[0], oy = R.offset[1];
      const px = (x, y) => { const d = cv.getContext('2d').getImageData(Math.round(cv.width / 2 + (x - V.cx) * V.scale), Math.round(cv.height / 2 - (y - V.cy) * V.scale), 1, 1).data; return d[0] + d[1] + d[2]; };
      const wait = () => new Promise(r => setTimeout(r, 500));
      let far = 0; for (let c = 0; c < q.n; c++) if (Math.hypot(q.xs[c] - q.rx, q.ys[c] - q.ry) > Math.hypot(q.xs[far] - q.rx, q.ys[far] - q.ry)) far = c;
      const X = q.xs[far] - ox, Y = q.ys[far] - oy; await wait(); const whole = px(X + 1.4, Y + 0.6);
      V.cx = X + 1.5; V.cy = Y + 1.5; V.scale = 150; window.dispatchEvent(new Event('resize')); await wait();
      const r = { n: q.n, far: Math.hypot(q.xs[far] - q.rx, q.ys[far] - q.ry), whole, pad: px(X + 0.6, Y + 0.6), trace: px(X + 1.4, Y + 0.6), gap: px(X + 1.5, Y + 1.8) };
      V.scale = 14; window.dispatchEvent(new Event('resize')); await wait(); // 중간 배율: 같은 칸을 도장으로 찍는 구간
      r.midPad = px(X + 0.6, Y + 0.6); r.midGap = px(X + 1.5, Y + 1.8); r.midNear = px(X + 0.6 - 3.2 * 5, Y + 0.6 - 3.0 * 4); r.stamped = !!(S.result && window.__app.gvStat && window.__app.gvStat()); return r; });
    check('미리보기: 대표에서 먼 자리에도 그려짐(패널 전체)', r.far > 50 && r.whole > 75 && r.pad > 150 && r.trace > 150 && r.gap < 75 && r.midPad > 150 && r.midNear > 150 && r.midGap < 75 && r.stamped, JSON.stringify(r));
    await page.screenshot({ path: path.join(shots, 'giant_far_cell.png') });
    await page.click('#btnFit').catch(() => {}); await page.waitForTimeout(400);
  }
  check('요약에 안내', /칸 단위 변환/.test(await page.textContent('#sumBox')) && /3,000개/.test(await page.textContent('#sumBox')));
  check('Gerber 내려받기는 잠김, 안내 표시', await page.isDisabled('#btnZip') && await page.isDisabled('[id="dl_xc:L1_TOP"]') && await page.isVisible('#giantOut'));
  await page.screenshot({ path: path.join(shots, 'giant_gerber.png') });
  // 대표 칸의 객체를 눌러 바꾸면 그 종류의 칸 전부에 반영된다
  await page.selectOption('#oFormat', 'odb'); await page.click('#btnConvert'); await done(); await page.waitForTimeout(200);
  check('ODB++로 바꿔도 칸 단위 유지', await page.evaluate(() => !!window.__app.S.base.giant));
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#btnOdbZip')]);
  await page.waitForFunction(() => /다시 읽기/.test(document.getElementById('odbMsg').textContent), null, { timeout: 60000 });
  const msg = await page.textContent('#odbMsg'), z = fs.readFileSync(await d.path());
  check('ODB++ 결과: 칸 단위·표본 일치·요소 수', /칸 단위 변환/.test(msg) && /표본 칸 대조[^:]*: 모두 일치/.test(msg) && /요소 15,000개, 형식 오류 없음/.test(msg), msg.slice(0, 200));
  check('스텝으로 반복 배치(파일이 작음)', /스텝 \d+개/.test(msg) && z.length < 30000, (msg.match(/스텝 \d+개[^:]*: [^<]{0,60}/) || [''])[0] + ' zip ' + z.length + 'B');
  await page.screenshot({ path: path.join(shots, 'giant_odb.png') });
  // 옵션을 끄면 전부 펼쳐 변환한다
  await page.uncheck('#oGiant'); await page.evaluate(() => { document.getElementById('oGiant').dispatchEvent(new Event('change')); });
  await page.click('#btnConvert'); await done();
  check('옵션을 끄면 전부 펼쳐 변환', await page.evaluate(() => !window.__app.S.base.giant && window.__app.S.base.shapes.length === 15000 && window.__app.S.result.layers[0].shapes.length >= 9000));
  check('콘솔 오류 없음', errors.length === 0, errors.join(' | ').slice(0, 300));
  await browser.close();
  console.log(fails ? '\n실패 ' + fails + '건' : '\n모두 통과'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
