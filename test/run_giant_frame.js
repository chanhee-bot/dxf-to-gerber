// 칸 단위 변환(캐드 블록 기준): 패널 전체에 표식이 흩어진 블록 하나(1번 삽입)가 있어도 픽셀 블록 배열이 묶이는지. 사용: node test/run_giant_frame.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'DXF_to_Gerber.html'), 'utf8');
vm.runInThisContext(/<script>([\s\S]*)<\/script>/.exec(html)[1]);
// 픽셀 블록 60×50 배열 + 패널 네 귀퉁이·가장자리에 표식이 흩어진 블록 하나(1번 삽입)
const o = [], w = (c, v) => o.push(String(c), String(v)), rc = (l, x0, y0, x1, y1) => { w(0, 'LWPOLYLINE'); w(8, l); w(90, 4); w(70, 1); for (const q of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) { w(10, q[0].toFixed(4)); w(20, q[1].toFixed(4)); } };
const NX = 60, NY = 50, P = 2.574;
w(0, 'SECTION'); w(2, 'BLOCKS');
w(0, 'BLOCK'); w(8, '0'); w(2, 'PIXEL'); w(70, 0); w(10, 0); w(20, 0); w(30, 0); w(3, 'PIXEL');
rc('CU', 0.2, 0.2, 0.7, 0.9); rc('CU', 1.0, 0.2, 1.5, 0.9); rc('CU', 0.7, 0.5, 1.0, 0.6); rc('CU', 0.4, 0.9, 0.5, 2.0); rc('CU', 1.2, 0.9, 1.3, 2.0);
w(0, 'ENDBLK');
w(0, 'BLOCK'); w(8, '0'); w(2, 'FRAME'); w(70, 0); w(10, 0); w(20, 0); w(30, 0); w(3, 'FRAME');
for (let i = 0; i < 40; i++) { const x = -3 + (i % 2) * (NX * P + 4), y = i * 3; rc('CU', x, y, x + 1, y + 1); }
for (let i = 0; i < 40; i++) { const x = i * 3.5, y = -3 + (i % 2) * (NY * P + 4); rc('CU', x, y, x + 1, y + 1); }
w(0, 'ENDBLK'); w(0, 'ENDSEC'); w(0, 'SECTION'); w(2, 'ENTITIES');
w(0, 'INSERT'); w(8, '0'); w(2, 'PIXEL'); w(10, 0); w(20, 0); w(70, NX); w(71, NY); w(44, P); w(45, P);
w(0, 'INSERT'); w(8, '0'); w(2, 'FRAME'); w(10, 0); w(20, 0);
// 블록 밖: 배열을 ㄷ자로 도는 가는 선(둘레 상자는 패널 전체, 안쪽은 비어 있음)
{ const X0 = -1.5, X1 = NX * P + 0.5, Y0 = -1.5, Y1 = NY * P + 0.5, t = 0.2, pts = [[X0, Y0], [X1, Y0], [X1, Y0 + t], [X0 + t, Y0 + t], [X0 + t, Y1 - t], [X1, Y1 - t], [X1, Y1], [X0, Y1]]; w(0, 'LWPOLYLINE'); w(8, 'CU'); w(90, pts.length); w(70, 1); for (const q of pts) { w(10, q[0].toFixed(4)); w(20, q[1].toFixed(4)); } }
w(0, 'ENDSEC'); w(0, 'EOF');
const cfg = { layers: { CU: 'xc:CU' }, files: {}, mirror: {}, origin: 'll', ratio: 4, grid: 0.002, thr: 0.005, apTol: 0.0001, noMacro: false, ellN: 48, allVoid: true, padCut: true, overrides: {}, voids: {} };
(async () => {
  const base = buildBase(parseDxf(o.join('\n')), 'auto', true), G = planGiant(base, cfg, 'block');
  if (G.fail) { console.log('실패:', G.fail); process.exit(1); }
  const R = await convertAll(G.base, cfg), odb = buildOdb(R, G.base, { job: 'f', units: 'mm', steps: true, minRep: 100 });
  const RF = await convertAll(base, cfg), c = checkOdb(odb, RF, true);
  console.log('도형', G.nShapes, '→', G.nReduced, '종류', G.classes.length, '스텝', odb.steps.map(q => q.name + ' ' + q.nx + '×' + q.ny).join(','), '표본', JSON.stringify(odb.giantCheck), '전부 펼친 결과와 대조', c.ok, c.total);
  const ok = G.nReduced < G.nShapes * 0.3 && odb.steps.length === 1 && odb.steps[0].name === 'pixel' && odb.giantCheck.bad === 0 && c.ok;
  console.log(ok ? '\n모두 통과' : '\n실패'); process.exit(ok ? 0 : 1);
})();
