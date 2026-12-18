// 칸 단위 변환(큰 도면) 검증: 같은 도면을 ① 전부 펼쳐 변환한 결과와 ② 칸 단위로 변환해 ODB++로 펼친 결과가 요소 하나하나 같은지 본다.
// 사용: node test/run_giant.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'DXF_to_Gerber.html'), 'utf8');
vm.runInThisContext(/<script>([\s\S]*)<\/script>/.exec(html)[1], { filename: 'DXF_to_Gerber.js' });
let fails = 0; const check = (name, cond, info) => { if (!cond) fails++; console.log((cond ? '  ok   ' : '  FAIL ') + name + (info ? '  ' + info : '')); };
const cfgOf = (layers, extra) => Object.assign({ layers, files: {}, mirror: {}, origin: 'll', ratio: 4, grid: 0.002, thr: 0.005, apTol: 0.0001, noMacro: false, ellN: 48, allVoid: true, padCut: true, overrides: {}, voids: {} }, extra || {});
const W = () => { const o = []; const w = (c, v) => o.push(String(c), String(v)); return { o, w, pl: (layer, pts, closed) => { w(0, 'LWPOLYLINE'); w(8, layer); w(90, pts.length); w(70, closed === false ? 0 : 1); for (const p of pts) { w(10, p[0].toFixed(6)); w(20, p[1].toFixed(6)); if (p[2]) w(42, p[2]); } }, rc(layer, x0, y0, x1, y1) { this.pl(layer, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); } }; };
async function both(label, dxf, layers, extra, opt) {
  opt = opt || {};
  const cfg = cfgOf(layers, extra), full = buildBase(parseDxf(dxf), 'auto'), nFull = full.shapes.length;
  const t0 = Date.now(), RF = await convertAll(full, cfg), t1 = Date.now();
  const G = planCells(buildBase(parseDxf(dxf), 'auto'), cfg);
  console.log('\n== ' + label + ' (도형 ' + nFull + '개)');
  if (G.fail) { check('칸 단위 계획', !!opt.expectFail, '실패: ' + G.fail); return null; }
  const RG = await convertAll(G.base, cfg), t2 = Date.now();
  const odb = buildOdb(RG, G.base, { job: 't', units: 'mm', steps: true, minRep: opt.minRep || 2 });
  const cnt = checkOdb(odb, RG), fullChk = checkOdb(odb, RF, true);
  console.log('   칸 ' + G.px.toFixed(4) + ' × ' + G.py.toFixed(4) + ', 내용 있는 칸 ' + G.nCells + '개, 종류 ' + G.classes.length + ', 변환한 도형 ' + G.nReduced + '/' + G.nShapes + ' (조각 ' + G.nPieces + ', 전역 ' + G.nGlobal + ') · 전부 ' + (t1 - t0) + 'ms / 칸 단위 ' + (t2 - t1) + 'ms · 스텝 ' + odb.steps.length + '개 ' + odb.nInst + '곳' + (G.notes.length ? ' · ' + G.notes.join(' / ') : ''));
  check('줄어듦', G.nReduced < nFull * (opt.maxFrac || 0.6), G.nReduced + ' / ' + nFull);
  check('대표 칸 형상 비교 기준 이내', RG.layers.every(l => l.verify.nBad === 0), RG.layers.map(l => l.label + ' ' + l.verify.worst.toFixed(4)).join(', '));
  check('표본 칸 대조 일치', odb.giantCheck && odb.giantCheck.n > 0 && odb.giantCheck.bad === 0, JSON.stringify(odb.giantCheck));
  check('다시 읽기: 요소 수·형식', cnt.ok, '요소 ' + cnt.total + ' / 기대 ' + cnt.expect + ' 오류 ' + cnt.errors);
  if (!opt.noFull) check('전부 펼쳐 변환한 결과와 요소 하나하나 일치', fullChk.ok, '요소 ' + fullChk.total + ' 빠짐 ' + fullChk.miss + ' 남음 ' + fullChk.extra + ' 오류 ' + fullChk.errors + (fullChk.at ? ' 예 ' + fullChk.at.map(v => v.toFixed(3)) : ''));
  return { G, RG, RF, odb, fullChk };
}
(async () => {
  { // 1. 블록 없이 그린 반복 무늬: 패드 2개 + 꺾인 배선 + 패드에서 나온 짧은 배선, 30×24칸, 가장자리 열은 내용이 다름
    const d = W(), B = Math.tan(Math.PI / 8); d.w(0, 'SECTION'); d.w(2, 'ENTITIES');
    for (let c = 0; c < 30; c++) for (let r = 0; r < 24; r++) { const X = 7.3 + c * 2.574, Y = 11.7 + r * 2.574;
      d.rc('CU', X + 0.2, Y + 0.2, X + 0.8, Y + 0.8); d.rc('CU', X + 1.5, Y + 1.4, X + 2.1, Y + 2.0);
      d.pl('CU', [[X + 0.8, Y + 0.4], [X + 1.75, Y + 0.4], [X + 1.9, Y + 0.55], [X + 1.9, Y + 1.4], [X + 1.7, Y + 1.4], [X + 1.7, Y + 0.65], [X + 1.65, Y + 0.6], [X + 0.8, Y + 0.6]]);
      if (c < 29) d.rc('CU', X + 2.1, Y + 1.6, X + 2.774, Y + 1.8); // 다음 칸의 패드까지 가는 이음(칸 경계를 넘는다)
      d.rc('SM', X + 0.15, Y + 0.15, X + 0.85, Y + 0.85); d.rc('SM', X + 1.45, Y + 1.35, X + 2.15, Y + 2.05); }
    d.w(0, 'ENDSEC'); d.w(0, 'EOF');
    await both('반복 무늬 30×24 (피치 2.574, 이음이 칸 경계를 넘음)', d.o.join('\n'), { CU: 'xc:CU', SM: 'xm:SM' });
  }
  { // 2. 블록 배열(R12 식 INSERT 배열) + 블록 밖의 외형
    const d = W(); d.w(0, 'SECTION'); d.w(2, 'BLOCKS'); d.w(0, 'BLOCK'); d.w(8, '0'); d.w(2, 'PX'); d.w(70, 0); d.w(10, 0); d.w(20, 0); d.w(30, 0); d.w(3, 'PX');
    d.rc('CU', 0.3, 0.3, 0.9, 0.9); d.rc('CU', 2.0, 0.3, 2.6, 0.9); d.rc('CU', 0.9, 0.5, 2.0, 0.7); d.w(0, 'CIRCLE'); d.w(8, 'CU'); d.w(10, 1.5); d.w(20, 2.2); d.w(40, 0.3);
    d.rc('SM', 0.25, 0.25, 0.95, 0.95);
    d.w(0, 'ENDBLK'); d.w(0, 'ENDSEC'); d.w(0, 'SECTION'); d.w(2, 'ENTITIES');
    d.w(0, 'INSERT'); d.w(8, '0'); d.w(2, 'PX'); d.w(10, 20); d.w(20, 30); d.w(70, 40); d.w(71, 35); d.w(44, 3.2); d.w(45, 3.0);
    d.rc('EDGE', 15, 25, 155, 140);
    d.w(0, 'ENDSEC'); d.w(0, 'EOF');
    const r = await both('블록 배열 40×35 + 외형', d.o.join('\n'), { CU: 'xc:CU', SM: 'xm:SM', EDGE: 'xo:EDGE' });
    if (r) check('종류가 몇 개뿐(안쪽 + 가장자리)', r.G.classes.length <= 49, '종류 ' + r.G.classes.length);
  }
  { // 3. 기판 길이의 레일(칸보다 큰 도형)에 칸마다 패드가 붙은 무늬: 레일은 칸 경계에서 잘려 조각이 된다
    const d = W(); d.w(0, 'SECTION'); d.w(2, 'ENTITIES');
    for (let c = 0; c < 40; c++) { const X = 5 + c * 4; d.rc('CU', X + 0.3, 9.6, X + 0.8, 10 + 80 * 4 + 0.4);
      for (let r = 0; r < 80; r++) { const Y = 10 + r * 4; d.rc('CU', X + 0.8, Y + 1.0, X + 1.6, Y + 1.3); d.rc('CU', X + 1.6, Y + 0.8, X + 2.4, Y + 1.5); d.rc('CU', X + 2.9, Y + 2.3, X + 3.5, Y + 2.9); } }
    d.w(0, 'ENDSEC'); d.w(0, 'EOF');
    const r = await both('레일 40줄 × 80칸(칸보다 큰 도형)', d.o.join('\n'), { CU: 'xc:CU' }, {}, { noFull: true });
    if (r) {
      check('레일이 조각으로 잘림', r.G.nPieces >= 40 * 80, '조각 ' + r.G.nPieces);
      // 조각으로 잘라 냈으므로 요소 수는 다르다 → 넓이로 견준다(겹침 없는 플래시·영역·선의 합은 어렵다. 대신 형상 비교가 대표 칸에서 통과했고 표본 대조가 맞는지로 본다)
    }
  }
  { // 4. 넓은 면 안에 칸마다 구멍(빈 곳)이 있는 도면: 면과 그 안의 도형은 통째로 남는다
    const d = W(); d.w(0, 'SECTION'); d.w(2, 'ENTITIES'); d.pl('CU', [[0, 0], [60, 0], [60, 50], [30, 50], [30, 48.5], [0, 48.5]]);
    for (let c = 0; c < 20; c++) for (let r = 0; r < 16; r++) d.rc('CU', 2 + c * 2.8, 2 + r * 2.8, 2 + c * 2.8 + 1.2, 2 + r * 2.8 + 1.2);
    for (let c = 0; c < 40; c++) for (let r = 0; r < 30; r++) d.rc('SM', 70 + c * 2.8, 2 + r * 2.8, 70 + c * 2.8 + 1.2, 2 + r * 2.8 + 1.2);
    d.w(0, 'ENDSEC'); d.w(0, 'EOF');
    await both('넓은 면 + 구멍(전역) / 옆에 반복 무늬', d.o.join('\n'), { CU: 'xc:CU', SM: 'xm:SM' }, {}, { maxFrac: 0.9 });
  }
  console.log(fails ? '\n실패 ' + fails + '건' : '\n모두 통과'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
