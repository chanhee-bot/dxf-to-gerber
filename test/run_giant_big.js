// 칸 단위 변환을 실제 규모로 재 본다: 칸 하나(도형 약 47개)를 블록으로 만들어 nx×ny 배열. 사용: node --max-old-space-size=4096 --expose-gc test/run_giant_big.js [nx] [ny]
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'DXF_to_Gerber.html'), 'utf8');
vm.runInThisContext(/<script>([\s\S]*)<\/script>/.exec(html)[1], { filename: 'DXF_to_Gerber.js' });
const NX = +process.argv[2] || 194, NY = +process.argv[3] || 427, P = 2.574;
const o = [], w = (c, v) => o.push(String(c), String(v)), rc = (l, x0, y0, x1, y1) => { w(0, 'LWPOLYLINE'); w(8, l); w(90, 4); w(70, 1); for (const q of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) { w(10, q[0].toFixed(4)); w(20, q[1].toFixed(4)); } };
w(0, 'SECTION'); w(2, 'BLOCKS'); w(0, 'BLOCK'); w(8, '0'); w(2, 'PX'); w(70, 0); w(10, 0); w(20, 0); w(30, 0); w(3, 'PX');
// 동박 1: 패드 6 + 배선 8, 동박 2: 패드 4 + 배선 6, 마스크 1·2: 개구부 6 + 4, 그 밖 13 → 47개
for (let k = 0; k < 6; k++) { const x = 0.15 + (k % 3) * 0.8, y = 0.15 + Math.floor(k / 3) * 1.2; rc('L1', x, y, x + 0.4, y + 0.4); rc('SM1', x - 0.03, y - 0.03, x + 0.43, y + 0.43); if (k % 3 < 2) rc('L1', x + 0.4, y + 0.15, x + 0.8, y + 0.25); }
for (let k = 0; k < 4; k++) rc('L1', 0.3 + k * 0.5, 2.0, 0.36 + k * 0.5, 2.5);
for (let k = 0; k < 4; k++) { const x = 0.2 + k * 0.6, y = 0.7; rc('L2', x, y, x + 0.3, y + 0.3); rc('SM2', x - 0.03, y - 0.03, x + 0.33, y + 0.33); if (k < 3) rc('L2', x + 0.3, y + 0.1, x + 0.6, y + 0.2); }
for (let k = 0; k < 3; k++) rc('L2', 0.2 + k * 0.6 + 0.12, 1.0, 0.2 + k * 0.6 + 0.18, 1.9);
for (let k = 0; k < 13; k++) rc('L2', 0.1 + k * 0.18, 2.1, 0.16 + k * 0.18, 2.45);
w(0, 'ENDBLK'); w(0, 'ENDSEC'); w(0, 'SECTION'); w(2, 'ENTITIES');
w(0, 'INSERT'); w(8, '0'); w(2, 'PX'); w(10, 12.3); w(20, 8.7); w(70, NX); w(71, NY); w(44, P); w(45, P);
w(0, 'ENDSEC'); w(0, 'EOF');
const dxf = o.join('\n'), mb = () => { if (global.gc) global.gc(); const m = process.memoryUsage(); return Math.round(m.heapUsed / 1e6) + 'MB(힙) ' + Math.round(m.rss / 1e6) + 'MB(전체)'; };
(async () => {
  const cfg = { layers: { L1: 'xc:L1', L2: 'xc:L2', SM1: 'xm:SM1', SM2: 'xm:SM2' }, files: {}, mirror: {}, origin: 'll', ratio: 4, grid: 0.002, thr: 0.005, apTol: 0.0001, noMacro: false, ellN: 48, allVoid: true, padCut: true, overrides: {}, voids: {} };
  let t = Date.now(); let base = buildBase(parseDxf(dxf), 'auto', true);
  console.log('DXF ' + (dxf.length / 1e6).toFixed(2) + 'MB · 닫힌 도형 ' + base.shapes.length + '개 · 읽기 ' + ((Date.now() - t) / 1000).toFixed(1) + 's · ' + mb());
  t = Date.now(); const G = planGiant(base, cfg, process.argv[4] || 'auto'); if (G.fail) { console.log('실패:', G.fail); process.exit(1); }
  console.log('칸 찾기(' + G.mode + ') ' + ((Date.now() - t) / 1000).toFixed(1) + 's · ' + (G.mode === 'block' ? '블록 ' + G.blocks.map(a => a.join('×')).join(', ') + ' 삽입 ' : '칸 ' + G.px.toFixed(4) + '×' + G.py.toFixed(4) + ' ') + G.nCells + '개, ' + G.classes.length + '종, 변환할 도형 ' + G.nReduced + '개 · ' + mb());
  base = null; console.log('전체 도면을 놓은 뒤 ' + mb());
  t = Date.now(); const R = await convertAll(G.base, cfg);
  console.log('변환 ' + ((Date.now() - t) / 1000).toFixed(1) + 's · 기준 초과 ' + R.layers.map(l => l.verify.nBad).join('/') + ' · 전체 환산 ' + R.layers.map(l => l.label + ' 패드 ' + l.full.pads + ' 배선 ' + l.full.traces + ' 영역 ' + l.full.areas).join(' | ') + ' · ' + mb());
  t = Date.now(); const odb = buildOdb(R, G.base, { job: 'big', units: 'mm', steps: true, minRep: 100 });
  console.log('ODB++ 쓰기 ' + ((Date.now() - t) / 1000).toFixed(1) + 's · ' + (odb.bytes / 1e6).toFixed(2) + 'MB · 스텝 ' + odb.steps.length + '개 ' + odb.nInst + '곳 · 표본 ' + JSON.stringify(odb.giantCheck) + ' · ' + mb());
  t = Date.now(); const c = checkOdb(odb, R);
  console.log('다시 읽기 ' + ((Date.now() - t) / 1000).toFixed(1) + 's · 요소 ' + c.total + ' / 기대 ' + c.expect + ' 오류 ' + c.errors + ' → ' + (c.ok ? '통과' : '실패') + ' · ' + mb());
  process.exit(c.ok ? 0 : 1);
})().catch(e => { console.error('실패:', e); process.exit(2); });
