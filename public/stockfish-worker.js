/**
 * 国际象棋 Stockfish 13 引擎 —— 浏览器端 Web Worker（module worker）。
 *
 * 与 pikafish-worker.js 完全同架构（2026-11-28 国象接入）：引擎跑在客户端
 * 不占服务端 CPU 配额，hash 开更大（32MB vs 服务端 4MB）、搜索更深更快；
 * 算出着法经服务端 bot-move 入口提交（权威轮次+合法性校验）。服务端
 * vendor/stockfish-engine.mjs 作为客户端失联时的 4.5s 兜底引擎。
 *
 * ⚠️ NNUE 必须以 ZIP 容器喂引擎（stockfish.nnue.zip，内含 nn-5af11540bbfe.nnue）：
 *   引擎装载权重有两条独立代码路径——C++ iostream（ifstream）与 C stdio 的
 *   zip 库（read_zipped_nnue，kuba--/zip 走 fopen/fread）。实测浏览器 module
 *   worker 环境里 ifstream 对 MEMFS **静默失败**，zip 路（stdio）正常；服务端
 *   Node/workerd 走裸文件。zip 超 25MiB 单资产上限 → 预切 2 片拼回后写 MEMFS。
 *
 * 与服务端 vendor/stockfish-engine.mjs 同一套坐标/预算口径：
 *   index = y*8+x（index 0 = a8，白在下），hard = depth 14 / 3M 节点 / 3.5s movetime，
 *   normal = depth 8 / 120k / 1.5s movetime。movetime 只是单步思考上限：
 *   depth/nodes 先到先停（快机棋力不变），慢机（老 CPU 单核弱）不再一步等 5~10 秒。
 */

import StockfishFactory from '/vendor/stockfish/stockfish.js';

const NNUE_ZIP_PATH = '/stockfish.nnue.zip';
const NNUE_ZIP_MIN = 16_000_000;      // zip 容器合理性下界（SF13 网络 20.2MB；完整性由引擎装载哈希兜底）
const NNUE_ZIP_MAX = 26_000_000;      // 上界：超出即装配错位，不值得进引擎
const NNUE_ZIP_PIECES = 8;            // zip 预切 8 片（~2.6MB/片）并行拉取
const FETCH_TIMEOUT_MS = 120000;      // 单片死线：慢链路（~300KB/s）2.6MB 也需 ~9s，留足余量
// 资产内容版本（= NNUE 文件名/引擎换版时手动 bump）：force-cache 以完整 URL 为键，
// 带版本参数才能在换引擎/换网络后绕开旧缓存（2026-11-28 生产实测：force-cache
// 服务了旧 SF16 wasm，与 SF13 网络混跑 → verify exit；服务端 no-cache 头拦不住它）
const ASSET_V = '62ef826d';

const FILE_CHARS = 'abcdefgh';

let engine = null;
let busy = false;
let initStarted = false;
let bootFails = 0;                    // 连续 boot 失败次数：驱动指数退避
let nextBootAt = 0;                   // 早于该时间的 boot 请求直接挂起（失败退避）
let pending = null;
let outBuf = [];
const errTail = [];   // 引擎 stderr 尾巴（崩溃诊断用）
const outTail = [];   // 引擎 stdout 尾巴

const sfDiag = (patch) => self.postMessage({ t: 'diag', ...patch });

/* ------------------------------------------------------------ 坐标转换 */

/** 格索引 0..63 → 代数格（index 0 = a8；file = x，rank = 8 - y） */
function idxToSquare(idx) {
  const x = idx % 8;
  const y = (idx - x) / 8;
  return FILE_CHARS[x] + String(8 - y);
}

function squareToIdx(sq) {
  const x = FILE_CHARS.indexOf(sq[0]);
  const y = Number(sq[1]);
  if (x < 0 || Number.isNaN(y) || y < 1 || y > 8) return -1;
  return (8 - y) * 8 + x;
}

/** UCI 一步（'e2e4' / 'e7e8q'）→ { from, to, promo? }；非法输入返回 null */
function uciToMove(iccs) {
  if (typeof iccs !== 'string' || iccs.length < 4) return null;
  const from = squareToIdx(iccs.slice(0, 2));
  const to = squareToIdx(iccs.slice(2, 4));
  if (from < 0 || to < 0) return null;
  const mv = { from, to };
  if (iccs.length >= 5) {
    const promo = iccs[4].toLowerCase();
    if (!'qrbn'.includes(promo)) return null;
    mv.promo = promo;
  }
  return mv;
}

/** 64 格棋盘 + 国象状态 → Stockfish FEN（6 字段齐全；与服务端 chessToFen 同口径） */
function chessToFen(m) {
  const rows = [];
  for (let y = 0; y < 8; y++) {
    let row = '', empty = 0;
    for (let x = 0; x < 8; x++) {
      const p = m.board[y * 8 + x];
      if (p) {
        if (empty) { row += empty; empty = 0; }
        row += p;
      } else empty++;
    }
    if (empty) row += empty;
    rows.push(row);
  }
  const c = m.castling || {};
  const castling = (c.wK ? 'K' : '') + (c.wQ ? 'Q' : '') + (c.bK ? 'k' : '') + (c.bQ ? 'q' : '');
  return `${rows.join('/')} ${m.turn} ${castling || '-'} ${m.ep >= 0 ? idxToSquare(m.ep) : '-'} ${m.halfmove || 0} ${m.fullmove || 1}`;
}

/* ------------------------------------------------------------ 引擎 */

async function fetchAsset(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const r = await fetch(url + '?v=' + ASSET_V, { cache: 'force-cache', signal: ctrl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

async function ensureEngine() {
  if (engine) return engine;
  const wasmBytes = await fetchAsset('/vendor/stockfish/stockfish.wasm');
  const eng = await StockfishFactory({
    wasmBinary: wasmBytes,
    print: (l) => { outTail.push(l); if (outTail.length > 8) outTail.shift(); },
    printErr: (l) => { errTail.push(String(l).slice(0, 200)); if (errTail.length > 10) errTail.shift(); },
  });
  outBuf = [];
  eng.read_stdout = (line) => { outBuf.push(line); outTail.push(line); if (outTail.length > 8) outTail.shift(); };
  eng.send_command('uci');

  // NNUE zip 8 片并行拉取（单片 ~5MB）：40MB 单流在慢链路上会撞死线（生产实测
  // 12s/60s 都 aborted），并行多流聚合带宽 + 单片小体积，下载完进 force-cache。
  const parts = await Promise.all(
    Array.from({ length: NNUE_ZIP_PIECES }, (_, i) => fetchAsset('/vendor/stockfish/stockfish.nnue.zip.p' + i)),
  );
  const zip = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let off = 0;
  for (const p of parts) { zip.set(p, off); off += p.length; }
  parts.forEach((p) => p.fill(0));
  // NNUE 总尺寸合理性带：真正的完整性由引擎装载时的 NNUE 哈希校验兜底
  //（错位/截断在 isready/eval 阶段就报错 → boot 失败走退避）
  if (zip.length < NNUE_ZIP_MIN || zip.length > NNUE_ZIP_MAX) {
    throw new Error(`NNUE zip 装配大小异常：${zip.length}`);
  }
  eng.FS.writeFile(NNUE_ZIP_PATH, zip);

  const send = (c) => eng.send_command(c);
  // 浏览器内存充裕：hash 32MB（服务端受 128MB 隔离堆限制只能 4MB）
  send('setoption name Hash value 32');
  send('setoption name EvalFile value ' + NNUE_ZIP_PATH);
  send('isready');
  if (!outBuf.some((l) => l.includes('readyok'))) throw new Error('isready 未收到 readyok');
  // NNUE 探针（必须做，与服务端 stockfish-engine.mjs 同口径）：readyok ≠ 权重装上
  // （SF16 的 "NNUE evaluation using" 在首次评估的 verify 里才打印）。权重缺失/
  // 截断时引擎会退回传统评估、棋力掉几百 Elo 且不报错——探针是一次静态评估，
  // 几毫秒；失败即 boot 失败走指数退避，着法交给服务端 4.5s 兜底引擎。
  send('position startpos');
  send('eval');
  const nnueEnabled = outBuf.some((l) => l.includes('NNUE evaluation using'));
  const nnueError = outBuf.find((l) => l.includes('ERROR') || l.includes('unexpected'));
  if (!nnueEnabled) throw new Error('NNUE 未确认装载（zip 缺失/错位/截断）');
  sfDiag({ nnueEnabled, nnueError: nnueError || '' });
  // ⚠️ 不 unlink：ucinewgame 会按 EvalFile 重新装载 NNUE（2023 版行为），
  //    删了文件 ucinewgame 后搜索直接 terminate（实测教训）。
  send('ucinewgame');
  outBuf = [];
  engine = eng;
  return eng;
}

/**
 * 预算归一化：worker 消息可能来自任何地方（页面脚本、控制台、伪造的 postMessage），
 * 未校验的 depth/nodes 会把引擎钉死（depth 1e9 = 永不出 bestmove，worker 从此
 * busy 卡住，对局只能等服务器兜底）。clamp 到与服务端一致的档位上限。
 */
function normBudget(b) {
  const depth = Math.floor(Number(b && b.depth));
  const nodes = Math.floor(Number(b && b.nodes));
  const movetime = Math.floor(Number(b && b.movetime));
  return {
    depth: Number.isFinite(depth) ? Math.min(30, Math.max(1, depth)) : 8,
    nodes: Number.isFinite(nodes) ? Math.min(5_000_000, Math.max(1000, nodes)) : 120_000,
    // 单步思考上限（毫秒），0 = 不限制：depth/nodes 命中即停，movetime 只是慢机兜底。
    movetime: Number.isFinite(movetime) ? Math.min(15_000, Math.max(0, movetime)) : 0,
  };
}

/** 同步搜索（与服务端 sfBestMove 同口径） */
function search(m) {
  const eng = engine;
  const send = (c) => eng.send_command(c);
  // 只喂 FEN：历史着法口径（startpos + moves）在这里是死代码——它要求棋盘仍是
  // 开局局面，而只要 history 非空棋盘就必然已变过，两个条件互斥（P3#32）。
  // 行棋方同样归一化（白名单），别让 'x'/undefined/对象之类落进 FEN 变成非法局面。
  const turn = m.turn === 'b' || m.turn === 'B' || m.turn === 0 ? 'b' : 'w';
  send(`position fen ${chessToFen({ ...m, turn })}`);

  const budget = normBudget(m.budget);
  const cap = budget.movetime > 0 ? ` movetime ${budget.movetime}` : "";
  outBuf = [];
  send(`go depth ${budget.depth} nodes ${budget.nodes}${cap}`);
  const bm = outBuf.find((l) => l.startsWith('bestmove'));
  if (!bm) throw new Error('no bestmove');
  const mv = uciToMove(bm.split(/\s+/)[1] || '');
  if (!mv) throw new Error(`bad bestmove: ${bm.slice(0, 40)}`);
  const info = [...outBuf].reverse().find((l) => l.startsWith('info depth') && /score (cp|mate)/.test(l));
  let scoreCp;
  if (info) {
    const cp = info.match(/score cp (-?\d+)/);
    const mate = info.match(/score mate (-?\d+)/);
    if (cp) scoreCp = Number(cp[1]);
    else if (mate) scoreCp = Number(mate[1]) > 0 ? 100000 : -100000;
  }
  return { ...mv, scoreCp };
}

function runSearch(m) {
  busy = true;
  try {
    const mv = search(m);
    busy = false;
    self.postMessage({ t: 'bestmove', gen: m.gen, ...mv });
  } catch (err) {
    busy = false;
    const msg = String((err && err.message) || err).slice(0, 200);
    self.postMessage({ t: 'error', msg: msg + ' | stderr: ' + errTail.join(' / ') + ' | stdout: ' + outTail.slice(-4).join(' / ') });
  }
  if (pending) { const nx = pending; pending = null; runSearch(nx); }
}

async function boot() {
  try {
    await ensureEngine();
    bootFails = 0;
    nextBootAt = 0;
    self.postMessage({ t: 'ready' });
  } catch (err) {
    initStarted = false;
    // ⚠️ 指数退避（对齐 pikafish-worker）：失败后 30s→1m→2m→…封顶 5 分钟内不重
    //    boot——资产不可用时每个 bot 回合都重新 fetch 40MB NNUE 会拖垮对局；
    //    期间着法由服务端 4.5s 兜底引擎接手。
    bootFails++;
    nextBootAt = Date.now() + Math.min(30_000 * 2 ** (bootFails - 1), 5 * 60_000);
    // 失败信息带上引擎 stdout/stderr 尾巴（verify 失败的 ERROR 行在这里，光有
    // 异常 message 排不了因——2026-11-28 生产排障教训）
    self.postMessage({
      t: 'error',
      msg: String((err && err.message) || err).slice(0, 200)
        + ' | stderr: ' + errTail.join(' / ').slice(-300)
        + ' | stdout: ' + outTail.slice(-6).join(' / ').slice(-300),
    });
    pending = null;
    return;
  }
  if (pending) { const m = pending; pending = null; runSearch(m); }
}

self.onmessage = (e) => {
  const m = e.data || {};
  if (m.t === 'warmup') { if (!initStarted && !engine && Date.now() >= nextBootAt) { initStarted = true; boot(); } return; }
  if (m.t !== 'search') return;
  // 单实例引擎天然串行：初始化/搜索期间的请求只保留最新一条（旧局面算完
  // 也是被上层 gen 校验丢弃的结果），结束后 drain 最新的
  if (!engine || busy) { pending = m; if (!initStarted && Date.now() >= nextBootAt) { initStarted = true; boot(); } return; }
  runSearch(m);
};
