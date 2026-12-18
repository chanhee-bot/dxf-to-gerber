// 브라우저 확인: 패드 크기별 판정 표. 예제 도면에서 표가 나오고, 고른 뒤 변환하면 그 크기 전부가 바뀐다.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..'), shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
let fails = 0; const check = (name, cond, info) => { if (!cond) fails++; console.log((cond ? '  ok   ' : '  FAIL ') + name + (info ? '  ' + info : '')); };
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  const errors = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(String(e)));
  await page.goto('file:///' + path.join(root, 'DXF_to_Gerber.html').replace(/\\/g, '/'));
  const done = () => page.waitForFunction(() => window.__app.S.result && !window.__app.S.busy && !window.__app.S.dirty, null, { timeout: 120000 });
  await page.click('#btnExample'); await page.waitForFunction(() => window.__app.S.base && !window.__app.S.busy); if (await page.isEnabled('#btnConvert')) await page.click('#btnConvert'); await done();
  const rows = await page.$$eval('#szTbl tbody tr', a => a.map(tr => [...tr.cells].slice(0, 4).map(c => c.textContent).join(' | ')));
  check('표에 패드 모양·크기별 줄이 나옴', rows.length >= 4 && rows.some(r => /사각/.test(r)) && rows.some(r => /원 지름/.test(r)), rows.length + '줄 · ' + rows.slice(0, 3).join(' / '));
  // 패드로 판정된 사각 한 종류를 골라 패드 아님으로
  const pick = await page.evaluate(() => { const S = window.__app.S; for (const L of S.result.layers) for (const s of L.shapes) if (s.pad && s.pad.type === 'R' && s.role === 'pad' && !/^xm|mask/.test(L.target)) { const k = padKey(L.target, s.pad); return { k, n: L.shapes.filter(q => q.pad && padKey(L.target, q.pad) === k && q.role === 'pad').length }; } return null; });
  await page.selectOption('#szTbl select[data-key="' + pick.k + '"]', 'nopad');
  check('고르면 변환 단추가 다시 켜짐(바로 변환하지 않음)', await page.evaluate(() => window.__app.S.dirty === true));
  await page.click('#btnConvert'); await done();
  const after = await page.evaluate(k => { const S = window.__app.S; let pad = 0, n = 0; for (const L of S.result.layers) for (const s of L.shapes) if (s.pad && padKey(L.target, s.pad) === k) { n++; if (s.role === 'pad') pad++; } return { n, pad, bad: S.result.layers.map(l => l.verify.nBad).join('/'), sel: document.querySelector('#szTbl select[data-key="' + k + '"]').value }; }, pick.k);
  check('그 크기 전부가 패드가 아니게 됨, 표의 지정은 유지', pick.n > 0 && after.pad === 0 && after.sel === 'nopad', JSON.stringify(pick) + ' → ' + JSON.stringify(after));
  await page.locator('#szBox').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, 'pad_sizes.png') });
  await page.click('#szAuto'); await page.click('#btnConvert'); await done();
  check('모두 자동으로 되돌리면 원래대로', await page.evaluate(([k, n]) => { const S = window.__app.S; let pad = 0; for (const L of S.result.layers) for (const s of L.shapes) if (s.pad && padKey(L.target, s.pad) === k && s.role === 'pad') pad++; return pad === n && Object.keys(S.sizeRoles).length === 0; }, [pick.k, pick.n]));
  check('콘솔 오류 없음', errors.length === 0, errors.join(' | ').slice(0, 300));
  await browser.close(); console.log(fails ? '\n실패 ' + fails + '건' : '\n모두 통과'); process.exit(fails ? 1 : 0);
})();
