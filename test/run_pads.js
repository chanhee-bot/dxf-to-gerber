// 패드 판정 검증: ① 마주 보는 두 변이 모두 다른 객체에 맞닿은 사각형(이음 토막)은 패드가 아니다 ② 패드 크기 표(cfg.sizeRoles)로 같은 크기를 한꺼번에 정한다.
// 사용: node test/run_pads.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'DXF_to_Gerber.html'), 'utf8');
vm.runInThisContext(/<script>([\s\S]*)<\/script>/.exec(html)[1], { filename: 'DXF_to_Gerber.js' });
let fails = 0; const check = (name, cond, info) => { if (!cond) fails++; console.log((cond ? '  ok   ' : '  FAIL ') + name + (info ? '  ' + info : '')); };
const o = [], w = (c, v) => o.push(String(c), String(v)), rc = (l, x0, y0, x1, y1) => { w(0, 'LWPOLYLINE'); w(8, l); w(90, 4); w(70, 1); for (const q of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) { w(10, q[0]); w(20, q[1]); } };
w(0, 'SECTION'); w(2, 'ENTITIES');
for (let i = 0; i < 4; i++) { rc('CU', 0, i * 1.9, 1.6, i * 1.9 + 1.6); if (i < 3) rc('CU', 0.5, i * 1.9 + 1.6, 1.1, i * 1.9 + 1.9); } // 1.6 패드 4개를 0.6×0.3 토막으로 이음(토막의 긴 변이 패드에 맞닿음)
rc('CU', 1.6, 0.4, 5, 0.6);                                   // 첫 패드에서 나가는 배선
for (let i = 0; i < 3; i++) rc('CU', 10 + i, 0, 10.3 + i, 0.6); // 따로 떨어진 0.3×0.6 사각 3개
for (let i = 0; i < 2; i++) rc('CU', 10 + i, 2, 10.5 + i, 2.5); // 따로 떨어진 0.5 정사각 2개
rc('CU', 10, 4, 10.2, 5.4);                                   // 따로 떨어진 0.2×1.4(비율 7, 자동은 배선)
for (let i = 0; i < 2; i++) { w(0, 'CIRCLE'); w(8, 'CU'); w(10, 15 + i * 3); w(20, 1); w(40, 1); } // 지름 2 원 2개
rc('SM', 9.9, -0.1, 10.4, 0.7);
w(0, 'ENDSEC'); w(0, 'EOF');
const cfgOf = sz => ({ layers: { CU: 'xc:CU', SM: 'xm:SM' }, files: {}, mirror: {}, origin: 'dxf', ratio: 4, grid: 0.002, thr: 0.005, apTol: 0.0001, noMacro: false, ellN: 48, allVoid: true, padCut: true, touchPad: true, overrides: {}, voids: {}, sizeRoles: sz || {} });
const run = async sz => { const R = await convertAll(buildBase(parseDxf(o.join('\n')), 'auto'), cfgOf(sz)), L = R.layers.find(l => l.target === 'xc:CU'); const by = (lo, hi, t) => L.shapes.filter(s => s.pad && s.pad.type === (t || 'R') && Math.abs(padDims(s.pad)[0] - lo) < 1e-6 && Math.abs(padDims(s.pad)[1] - hi) < 1e-6); return { R, L, by, roles: a => a.map(s => s.role).join(',') }; };
(async () => {
  { const { L, by, roles } = await run();
    console.log('== 자동 판정');
    check('1.6 패드 4개는 패드', roles(by(1.6, 1.6)) === 'pad,pad,pad,pad', roles(by(1.6, 1.6)));
    const stub = by(0.3, 0.6).filter(s => s.bbox[0] < 5), lone = by(0.3, 0.6).filter(s => s.bbox[0] > 5);
    check('패드 사이 이음 토막 3개는 패드가 아님(영역)', stub.length === 3 && stub.every(s => s.role === 'region' && /마주 보는 두 변/.test(s.why)), roles(stub) + ' ' + (stub[0] && stub[0].why));
    check('이음 토막은 경고 없이', !L.warnings.some(w => w.type === 'fallback'), L.warnings.map(w => w.type).join(','));
    check('따로 떨어진 같은 크기는 그대로 패드', lone.length === 3 && lone.every(s => s.role === 'pad'), roles(lone));
    check('형상 비교 기준 이내', L.verify.nBad === 0, L.verify.worst.toFixed(4)); }
  { const sz = { 'xc:CU|R 0.3x0.6': 'nopad', 'xc:CU|R 0.5x0.5': 'nopad', 'xc:CU|C 2x2': 'nopad', 'xc:CU|R 0.2x1.4': 'pad' }, { R, L, by, roles } = await run(sz);
    console.log('== 패드 크기 표');
    check('열쇠 모양', padKey('xc:CU', by(0.3, 0.6)[0].pad) === 'xc:CU|R 0.3x0.6' && padKey('xc:CU', by(2, 2, 'C')[0].pad) === 'xc:CU|C 2x2', padKey('xc:CU', by(2, 2, 'C')[0].pad));
    check('0.3×0.6 패드 아님 → 길쭉한 사각은 배선', by(0.3, 0.6).filter(s => s.bbox[0] > 5).every(s => s.role === 'trace' && s.out === 'line'), roles(by(0.3, 0.6)));
    check('0.5 정사각 패드 아님 → 영역', by(0.5, 0.5).length === 2 && by(0.5, 0.5).every(s => s.role === 'region'), roles(by(0.5, 0.5)));
    check('원 패드 아님 → 영역', by(2, 2, 'C').length === 2 && by(2, 2, 'C').every(s => s.role === 'region'), roles(by(2, 2, 'C')));
    check('0.2×1.4(자동은 배선)를 패드로', by(0.2, 1.4).length === 1 && by(0.2, 1.4)[0].role === 'pad' && by(0.2, 1.4)[0].out === 'flash', roles(by(0.2, 1.4)));
    check('고르지 않은 1.6 패드는 그대로', roles(by(1.6, 1.6)) === 'pad,pad,pad,pad');
    check('다른 층(면)은 그 층의 열쇠로만 바뀜', R.layers.find(l => l.target === 'xm:SM').shapes.every(s => s.role === 'pad'));
    check('지정으로 낸 영역은 경고 없이', !L.warnings.some(w => w.type === 'fallback'), L.warnings.map(w => w.type).join(','));
    check('형상 비교 기준 이내', L.verify.nBad === 0, L.verify.worst.toFixed(4));
    const R2 = await convertAll(R.base, cfgOf(sz), null, R), R3 = await convertAll(R.base, cfgOf({}), null, R);
    check('같은 지정이면 층을 다시 변환하지 않음, 지정이 바뀌면 다시 변환', R2.layers.every(l => l.reused) && !R3.layers.find(l => l.target === 'xc:CU').reused && R3.layers.find(l => l.target === 'xm:SM').reused); }
  console.log(fails ? '\n실패 ' + fails + '건' : '\n모두 통과'); process.exit(fails ? 1 : 0);
})();
