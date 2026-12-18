// 메모리 측정: 예제 도면을 n×n 블록 배열로 펼쳐 단계별 힙 사용량을 본다. 사용: node --max-old-space-size=12000 --expose-gc test/run_mem.js [n] [대상: all|cu1]
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'DXF_to_Gerber.html'), 'utf8');
vm.runInThisContext(/<script>([\s\S]*)<\/script>/.exec(html)[1], { filename: 'DXF_to_Gerber.js' });
const n = +process.argv[2] || 50, only = process.argv[3] || 'all';
const t = makeExampleDxf(), nl = t.includes('\r\n') ? '\r\n' : '\n';
const s = t.indexOf(nl, t.indexOf('ENTITIES')) + nl.length;
const lines = t.slice(s).split(nl), ents = lines.slice(0, lines.indexOf('ENDSEC') - 1).join(nl);
const blk = ['0', 'BLOCK', '8', '0', '2', 'ALL', '70', '0', '10', '0', '20', '0', '30', '0', '3', 'ALL'].join(nl) + nl + ents + nl + ['0', 'ENDBLK', '8', '0'].join(nl);
const be = t.indexOf(nl + 'ENDSEC', t.indexOf('BLOCKS'));
const dxf = t.slice(0, be).replace(/\s*0\s*$/, '') + nl + blk + nl + '0' + t.slice(be, s) + ['0', 'INSERT', '8', '0', '2', 'ALL', '10', '0', '20', '0', '70', n, '71', n, '44', '40', '45', '40', '0', 'ENDSEC', '0', 'EOF'].join(nl) + nl;
const mb = () => { const m = process.memoryUsage(); return Math.round(m.heapUsed / 1e6) + 'MB(힙) ' + Math.round(m.rss / 1e6) + 'MB(전체)'; };
let peak = 0; const iv = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 200);
(async () => {
  const t0 = Date.now(), base = buildBase(parseDxf(dxf), 'auto'); if (global.gc) global.gc();
  console.log('도형', base.shapes.length, '읽기', Date.now() - t0, 'ms', mb());
  const layers = only === 'all' ? { L1_TOP: 'xc:L1_TOP', L2_BOT: 'xc:L2_BOT', SM_TOP: 'xm:SM_TOP', SM_BOT: 'xm:SM_BOT' } : { L1_TOP: 'xc:L1_TOP' };
  const cfg = { layers, files: {}, mirror: {}, origin: 'll', ratio: 4, grid: 0.002, thr: 0.005, apTol: 0.0001, noMacro: false, ellN: 48, allVoid: true, padCut: true, overrides: {}, voids: {} };
  let last = '', lt = Date.now();
  const R = await convertAll(base, cfg, async msg => { const k = msg.replace(/[\d,./ ]+/g, ' ').trim(); if (k !== last || Date.now() - lt > 15000) { console.log('  [' + ((Date.now() - t0) / 1000).toFixed(0) + 's] ' + msg.slice(0, 60) + ' · ' + mb()); last = k; lt = Date.now(); } });
  if (global.gc) global.gc();
  console.log('변환 끝', ((Date.now() - t0) / 1000).toFixed(0) + 's', mb(), '최고', Math.round(peak / 1e6) + 'MB', '기준 초과', R.layers.map(l => l.verify.nBad).join('/'), 'Gerber 글', R.layers.map(l => (l.text.length / 1e6).toFixed(0) + 'MB').join('/'));
  clearInterval(iv);
})().catch(e => { console.error('실패:', e && e.message, mb()); process.exit(1); });
