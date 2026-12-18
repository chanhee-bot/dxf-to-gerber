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
  const G = (opt.by === 'block' ? planBlocks : opt.by === 'auto' ? (b, c) => planGiant(b, c, 'auto') : planCells)(buildBase(parseDxf(dxf), 'auto'), cfg);
  console.log('\n== ' + label + ' (도형 ' + nFull + '개)');
  if (G.fail) { check('칸 단위 계획', !!opt.expectFail, '실패: ' + G.fail); return null; }
  const RG = await convertAll(G.base, cfg), t2 = Date.now();
  const odb = buildOdb(RG, G.base, { job: 't', units: 'mm', steps: true, minRep: opt.minRep || 2 });
  const cnt = checkOdb(odb, RG), fullChk = checkOdb(odb, RF, true);
  console.log('   ' + (G.mode === 'block' ? '캐드 블록 기준(' + G.blocks.map(a => a[0] + '×' + a[1]).join(', ') + '), 삽입 ' : '칸 ' + G.px.toFixed(4) + ' × ' + G.py.toFixed(4) + ', 내용 있는 칸 ') + G.nCells + '개, 종류 ' + G.classes.length + ', 변환한 도형 ' + G.nReduced + '/' + G.nShapes + ' (조각 ' + G.nPieces + ', 전역 ' + G.nGlobal + ') · 전부 ' + (t1 - t0) + 'ms / 칸 단위 ' + (t2 - t1) + 'ms · 스텝 ' + odb.steps.length + '개 ' + odb.nInst + '곳' + (G.notes.length ? ' · ' + G.notes.join(' / ') : ''));
  check('줄어듦', G.nReduced < nFull * (opt.maxFrac || 0.6), G.nReduced + ' / ' + nFull);
  check('대표 칸 형상 비교 기준 이내', RG.layers.every(l => l.verify.nBad === 0), RG.layers.map(l => l.label + ' ' + l.verify.worst.toFixed(4)).join(', '));
  check('표본 칸 대조 일치', odb.giantCheck && odb.giantCheck.n > 0 && odb.giantCheck.bad === 0, JSON.stringify(odb.giantCheck));
  check('다시 읽기: 요소 수·형식', cnt.ok, '요소 ' + cnt.total + ' / 기대 ' + cnt.expect + ' 오류 ' + cnt.errors);
  if (!opt.noFull) check('전부 펼쳐 변환한 결과와 요소 하나하나 일치', fullChk.ok, '요소 ' + fullChk.total + ' 빠짐 ' + fullChk.miss + ' 남음 ' + fullChk.extra + ' 오류 ' + fullChk.errors + (fullChk.at ? ' 예 ' + fullChk.at.map(v => v.toFixed(3)) : ''));
  { // 미리보기(패널 전체 그리기): 대표 칸의 결과를 모든 자리에 놓은 그림이 전부 펼쳐 변환한 결과와 같은 곳을 칠하는지 점을 찍어 본다
    const V = giantView(RG), rnd = (s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)(12345);
    const segD = (x, y, a) => { const dx = a.x2 - a.x1, dy = a.y2 - a.y1, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a.x1) * dx + (y - a.y1) * dy) / L)) : 0; return Math.hypot(x - a.x1 - t * dx, y - a.y1 - t * dy); };
    const hit = (it, x, y) => { const b = it.bb; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false; return it.s ? pip(it.s.flat, x, y) : it.a.t === 'c' ? segD(x, y, it.a) <= it.a.r : pip(it.a.pts, x, y); };
    let nPt = 0, nDiff = 0, nIn = 0, cntOk = true; const info = [];
    for (const L of RG.layers) { const v = V.get(L.target), F = RF.layers.find(l => l.target === L.target); if (!v || !F) continue;
      let n = v.globShapes.filter(s => !s.dup && !s.sk).length; for (const q of v.cls) n += q.n * q.shapes.filter(s => !s.dup && !s.sk).length; if (n !== L.full.shapes) cntOk = false; info.push(L.label + ' ' + n + '/' + L.full.shapes);
      const fs2 = F.shapes.filter(s => !s.dup && !s.sk), bb = RG.bbox;
      for (let i = 0; i < 3000; i++) { const x = bb[0] + rnd() * (bb[2] - bb[0]), y = bb[1] + rnd() * (bb[3] - bb[1]);
        let lf = -1; for (const s of fs2) { const b = s.bbox; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && (s.level || 0) > lf && pip(s.flat, x, y)) lf = s.level || 0; }
        let lg = -1; for (const it of v.glob) if (it.lv > lg && hit(it, x, y)) lg = it.lv;
        for (const q of v.cls) { const b = q.bb; if (!(b[2] >= b[0])) continue; for (let c = 0; c < q.n; c++) { const px = x - q.dx[c], py = y - q.dy[c]; if (px < b[0] || px > b[2] || py < b[1] || py > b[3]) continue; for (const lv of q.byLv) for (const it of lv) if (it.lv > lg && hit(it, px, py)) lg = it.lv; } }
        const a = lf >= 0 && lf % 2 === 0, g = lg >= 0 && lg % 2 === 0; nPt++; if (a) nIn++; if (a !== g) nDiff++; } }
    check('미리보기 자료: 도형 수가 전체 환산과 같음', cntOk, info.join(', '));
    check('미리보기 자료: 칠하는 곳이 전부 펼친 결과와 같음', nIn > nPt * 0.02 && nDiff <= nPt * 0.003, '점 ' + nPt + ' 안쪽 ' + nIn + ' 다름 ' + nDiff);
  }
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
  { // 4-2. 칸보다 큰 틀(바깥 사각 + 안쪽 사각): 자르지 않고 통째로, 안쪽은 빈 곳
    const d = W(); d.w(0, 'SECTION'); d.w(2, 'ENTITIES'); d.rc('CU', 140, 10, 170, 40); d.rc('CU', 141, 11, 169, 39);
    for (let c = 0; c < 40; c++) for (let r = 0; r < 30; r++) { d.rc('CU', 5 + c * 3, 5 + r * 3, 5.8 + c * 3, 5.8 + r * 3); d.rc('CU', 6.2 + c * 3, 6.4 + r * 3, 7.2 + c * 3, 7.0 + r * 3); }
    d.w(0, 'ENDSEC'); d.w(0, 'EOF');
    const r = await both('큰 틀(안이 빈 사각) + 반복 무늬', d.o.join('\n'), { CU: 'xc:CU' });
    if (r) { const pf = r.odb.files.get('steps/panel/layers/cu/features') || ''; check('틀은 조각 내지 않고 안쪽은 음극성', r.G.nPieces === 0 && /^(S N |P .* N )/m.test(pf), '조각 ' + r.G.nPieces); }
  }
  // ---- 캐드 블록 기준 ----
  const blkStart = (d, name) => { d.w(0, 'BLOCK'); d.w(8, '0'); d.w(2, name); d.w(70, 0); d.w(10, 0); d.w(20, 0); d.w(30, 0); d.w(3, name); };
  const ins = (d, name, x, y, cols, rows, dc, dr) => { d.w(0, 'INSERT'); d.w(8, '0'); d.w(2, name); d.w(10, x); d.w(20, y); if (cols) { d.w(70, cols); d.w(71, rows); d.w(44, dc); d.w(45, dr); } };
  { // 5. 블록 배열(시험 2와 같은 도면)을 블록 기준으로
    const d = W(); d.w(0, 'SECTION'); d.w(2, 'BLOCKS'); blkStart(d, 'PX');
    d.rc('CU', 0.3, 0.3, 0.9, 0.9); d.rc('CU', 2.0, 0.3, 2.6, 0.9); d.rc('CU', 0.9, 0.5, 2.0, 0.7); d.w(0, 'CIRCLE'); d.w(8, 'CU'); d.w(10, 1.5); d.w(20, 2.2); d.w(40, 0.3); d.rc('SM', 0.25, 0.25, 0.95, 0.95);
    d.w(0, 'ENDBLK'); d.w(0, 'ENDSEC'); d.w(0, 'SECTION'); d.w(2, 'ENTITIES'); ins(d, 'PX', 20, 30, 40, 35, 3.2, 3.0); d.rc('EDGE', 15, 25, 155, 140); d.w(0, 'ENDSEC'); d.w(0, 'EOF');
    const r = await both('[블록 기준] 블록 배열 40×35 + 외형', d.o.join('\n'), { CU: 'xc:CU', SM: 'xm:SM', EDGE: 'xo:EDGE' }, {}, { by: 'block' });
    if (r) { check('블록 기준으로 나눔, 스텝 이름 = 블록 이름', r.G.mode === 'block' && r.odb.steps.length >= 1 && r.odb.steps.every(s => /^px/.test(s.name)), r.odb.steps.map(s => s.name + ' ' + s.nx + '×' + s.ny).join(', ')); check('종류가 몇 개뿐(안쪽 + 가장자리)', r.G.classes.length <= 49, '종류 ' + r.G.classes.length); }
  }
  { // 6. 배열 안의 배열(ARRAYRECT 식: 이름 없는 블록 안에 항목 블록을 하나씩 삽입) + 줄 블록에 직접 든 레일 + 이웃 항목으로 넘어가는 이음
    const d = W(); d.w(0, 'SECTION'); d.w(2, 'BLOCKS');
    blkStart(d, '*U1'); d.rc('CU', 0.9, 0.3, 1.5, 0.9); d.rc('CU', 1.5, 0.5, 2.2, 0.7); d.rc('CU', 2.2, 0.3, 2.8, 0.9); d.rc('CU', 2.8, 0.52, 3.474, 0.68); d.rc('SM', 0.85, 0.25, 1.55, 0.95); d.w(0, 'ENDBLK'); // 항목: 패드-배선-패드 + 다음 항목의 패드로 가는 이음
    blkStart(d, '*U2'); for (let i = 0; i < 12; i++) ins(d, '*U1', i * 2.574, 0); d.rc('CU', -0.6, 1.4, 12 * 2.574, 1.7); for (let i = 0; i < 12; i++) d.rc('CU', i * 2.574 + 1.1, 0.9, i * 2.574 + 1.3, 1.4); d.w(0, 'ENDBLK'); // 한 줄: 항목 12개 + 레일 + 레일에서 패드로 내려오는 가지
    blkStart(d, '*U3'); for (let j = 0; j < 10; j++) ins(d, '*U2', 0, j * 2.574); d.w(0, 'ENDBLK');                // 줄 10개
    blkStart(d, '*U4'); for (let k = 0; k < 4; k++) ins(d, '*U3', k * 12 * 2.574, 0); d.w(0, 'ENDBLK');           // 묶음 4개(가로로 이어짐)
    d.w(0, 'ENDSEC'); d.w(0, 'SECTION'); d.w(2, 'ENTITIES'); for (let m = 0; m < 3; m++) ins(d, '*U4', 50, 40 + m * 10 * 2.574); d.w(0, 'ENDSEC'); d.w(0, 'EOF');
    const r = await both('[블록 기준] 배열 안의 배열(48×30) + 줄마다 레일', d.o.join('\n'), { CU: 'xc:CU', SM: 'xm:SM' }, {}, { by: 'auto' });
    if (r) check('블록 기준, 레일은 자르지 않음(조각 0)', r.G.mode === 'block' && r.G.nPieces === 0, r.G.mode + ' 조각 ' + r.G.nPieces + ' · 스텝 ' + r.odb.steps.map(s => s.name + ' ' + s.nx + '×' + s.ny).slice(0, 6).join(', '));
  }
  { // 7. 블록 없이 그린 도면은 자동에서 도형 간격 기준으로 넘어간다
    const d = W(); d.w(0, 'SECTION'); d.w(2, 'ENTITIES'); for (let c = 0; c < 40; c++) for (let r = 0; r < 30; r++) { d.rc('CU', 5 + c * 3, 5 + r * 3, 5.8 + c * 3, 5.8 + r * 3); d.rc('CU', 6.2 + c * 3, 6.4 + r * 3, 7.2 + c * 3, 7.0 + r * 3); } d.w(0, 'ENDSEC'); d.w(0, 'EOF');
    const r = await both('[자동] 블록 없는 반복 무늬', d.o.join('\n'), { CU: 'xc:CU' }, {}, { by: 'auto' });
    if (r) check('도형 간격 기준으로 나눔', r.G.mode === 'pitch' && r.G.notes.some(n => /캐드 블록 기준으로는/.test(n)), r.G.mode + ' · ' + r.G.notes.join(' / '));
  }
  { // 8. 넓은 면(틀) 안의 빈 곳에 개구부 블록이 한도보다 많이 든 면 규칙 층: 통째로 남기지 않고 스텝으로, 빈 곳은 면의 구멍 윤곽으로
    const keepIn = GIANT_IN; GIANT_IN = 200;
    const d = W(), B = Math.tan(Math.PI / 8); d.w(0, 'SECTION'); d.w(2, 'BLOCKS');
    blkStart(d, '*U1'); d.pl('SM', [[0, 0], [1.2, 0], [1.2, 0.4], [1.0, 0.4], [1.0, 0.8], [1.2, 0.8], [1.2, 1.2], [0, 1.2]]); d.w(0, 'ENDBLK');
    blkStart(d, '*U2'); for (let i = 0; i < 60; i++) ins(d, '*U1', i * 2.574, 0); d.w(0, 'ENDBLK');
    blkStart(d, '*U3'); d.rc('SM', -10, -10, 170, 145); d.pl('SM', [[-4, -5], [159, -5, B], [160, -4], [160, 133, B], [159, 134], [-4, 134, B], [-5, 133], [-5, -4, B]]); for (let j = 0; j < 50; j++) ins(d, '*U2', 0, j * 2.574); d.w(0, 'ENDBLK');
    d.w(0, 'ENDSEC'); d.w(0, 'SECTION'); d.w(2, 'ENTITIES'); ins(d, '*U3', 100, 200); d.rc('SM', 60, 150, 70, 160); d.rc('SM', 62, 152, 68, 158); d.rc('SM', 64, 154, 66, 156); d.w(0, 'ENDSEC'); d.w(0, 'EOF');
    const r = await both('[블록 기준] 넓은 면의 빈 곳 안에 개구부 60×50(한도 초과)', d.o.join('\n'), { SM: 'xm:SM' }, {}, { by: 'block', noFull: true });
    GIANT_IN = keepIn;
    if (r) {
      const pf = r.odb.files.get('steps/panel/layers/sm/features') || '', st = r.odb.steps;
      check('개구부는 스텝 하나 60×50', r.G.deep && st.length === 1 && st[0].nx === 60 && st[0].ny === 50, st.map(q => q.name + ' ' + q.nx + '×' + q.ny).join(', '));
      check('빈 곳은 면의 구멍 윤곽(H)으로, 패널에 음극성 면 없음', / H\n/.test(pf) && !/^S N /m.test(pf), (pf.match(/ H\n/g) || []).length + '개');
      const sf = r.odb.files.get('steps/' + (st[0] ? st[0].name : '') + '/layers/sm/features') || ''; check('스텝 안 개구부는 양극성', /^S P /m.test(sf) && !/^S N /m.test(sf));
      // 넓이로 대조(면 요소만): 틀 180×155 − 빈 곳(165×139, 모서리 R1) + 개구부 3000×1.36 + 따로 그린 3겹 사각의 바깥 100 − 36(안쪽 2×2는 플래시라 뺌)
      const areaF = 180 * 155 - (165 * 139 - (4 - Math.PI)) + 3000 * 1.36 + 100 - 36;
      let areaO = 0; const poly = t => { let tot = 0; for (const blk of t.split('\nS ').slice(1)) { const sg = blk[0] === 'N' ? -1 : 1; for (const c of blk.split('\nOB ').slice(1)) { const P = [c.split('\n')[0].split(' ').slice(0, 2).map(Number)], hole = / H$/.test(c.split('\n')[0]); for (const l of c.split('\n').slice(1)) if (l.startsWith('OS ')) P.push(l.split(' ').slice(1, 3).map(Number)); let q = 0; for (let i = 0; i < P.length; i++) { const u = P[i], v = P[(i + 1) % P.length]; q += u[0] * v[1] - v[0] * u[1]; } tot += sg * (hole ? -1 : 1) * Math.abs(q) / 2; } } return tot; };
      areaO = poly('\n' + pf) + (st[0] ? st[0].nx * st[0].ny * poly('\n' + sf) : 0);
      check('알짜 넓이가 도면과 같음', Math.abs(areaF - areaO) < 0.02, areaF.toFixed(3) + ' / ' + areaO.toFixed(3));
    }
  }
  console.log(fails ? '\n실패 ' + fails + '건' : '\n모두 통과'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
