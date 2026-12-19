/**
 * 象棋皮卡鱼引擎 —— 浏览器端 Web Worker（module worker）。
 *
 * 为什么引擎跑在浏览器：皮卡鱼 WASM 是重计算负载（depth 14 / 3M 节点），
 * 跑在客户端不占服务端 CPU 配额，hash 还能开更大（32MB vs 服务端 4MB）、
 * 搜索更深更快。服务端 2026-11-22 重编译后也能跑（40MB 初始，见
 * src/vendor/pikafish-engine.mjs 头注释），作为客户端失联的 4.5s 兜底引擎。
 * 服务端只做「轮次 + 合法性」权威校验（casualroom 的 bot-move 入口），
 * 客户端失联不影响对局。
 *
 * ⚠️ NNUE 必须以 ZIP 容器喂引擎（pikafish.nnue.zip，内含 pikafish.nnue）：
 *   引擎装载权重有两条独立代码路径——C++ iostream（ifstream）与 C stdio 的
 *   zip 库（read_zipped_nnue，kuba--/zip 走 fopen/fread）。实测浏览器 module
 *   worker 环境里 ifstream 对 MEMFS **静默失败**（内容/大小都正确也读不到，
 *   Node 同一序列正常），zip 路（stdio）正常。服务端 Node 环境走裸文件
 *   （vendor/pikafish-engine.mjs）。zip 超 25MiB 单资产上限 → 预切 2 片
 *   （pikafish.nnue.zip.p0/p1），worker 拼回后写 MEMFS。
 *
 * 与服务端 vendor/pikafish-engine.mjs 同一套坐标/预算口径：
 *   file a..i = x 0..8，rank = 9 - y；hard = depth 14 / 3M 节点 / 3.5s movetime，
 *   normal = depth 8 / 120k / 1.5s movetime。movetime 只是单步思考上限：
 *   depth/nodes 先到先停（快机棋力不变），慢机（老 CPU 单核弱）不再一步等 5~10 秒。
 */

import PikafishFactory from '/vendor/pikafish/pikafish.js';

const NNUE_ZIP_PATH = '/pikafish.nnue.zip';
const NNUE_ZIP_MIN = 30_000_000;      // zip 容器合理性下界（真完整性由引擎装载哈希兜底）
const NNUE_ZIP_MAX = 45_000_000;      // 上界：超出即装配错位，不值得进引擎
const NNUE_ZIP_PIECES = 2;            // zip 预切 2 片（各 ~18MB，受 25MiB 单资产上限所限）
const FETCH_TIMEOUT_MS = 120000;      // 单片死线：慢链路（~300KB/s）18MB 需 ~60s，留足余量
// 资产内容版本（引擎/NNUE 换版时手动 bump）：force-cache 以完整 URL 为键，带版本
// 参数才能在换权重后绕开旧缓存（国象侧踩过：force-cache 服务了旧 wasm，与新版
// NNUE 混跑 → verify exit，服务端 no-cache 响应头拦不住它）。
// 当前值取自 pikafish.wasm 的 md5 前缀（7f90af3c…）。
const ASSET_V = '7f90af3c';
const ASSET_COUNT = 1 + NNUE_ZIP_PIECES;   // 进度口径：wasm + NNUE 分片

const FILE_CHARS = 'abcdefghi';
const FEN_LETTER = { H: 'N', E: 'B' };

let engine = null;
let busy = false;
let initStarted = false;
let bootFails = 0;                    // 连续 boot 失败次数：驱动指数退避
let nextBootAt = 0;                   // 早于该时间的 boot 请求直接挂起（失败退避）
let pending = null;
let outBuf = [];
const errTail = [];   // 引擎 stderr 尾巴（崩溃诊断用）
const outTail = [];   // 引擎 stdout 尾巴

const pikaDiag = (patch) => self.postMessage({ t: 'diag', ...patch });

/* ------------------------------------------------------------ 坐标转换 */

function toFenChar(p) {
  const upper = p >= 'A' && p <= 'Z';
  const c = FEN_LETTER[p.toUpperCase()] || p.toUpperCase();
  return upper ? c : c.toLowerCase();
}

/** 90 格棋盘 + 行棋方 → 皮卡鱼 FEN */
function xqToFen(board, red) {
  const rows = [];
  for (let y = 0; y < 10; y++) {
    let row = '', empty = 0;
    for (let x = 0; x < 9; x++) {
      const p = board[y * 9 + x];
      if (p) {
        if (empty) { row += empty; empty = 0; }
        row += toFenChar(p);
      } else empty++;
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return `${rows.join('/')} ${red ? 'w' : 'b'} - - 0 1`;
}

function iccsToMove(iccs) {
  if (typeof iccs !== 'string' || iccs.length < 4) return null;
  const fx = FILE_CHARS.indexOf(iccs[0]);
  const fy = Number(iccs[1]);
  const tx = FILE_CHARS.indexOf(iccs[2]);
  const ty = Number(iccs[3]);
  if (fx < 0 || tx < 0 || Number.isNaN(fy) || Number.isNaN(ty)
    || fy < 0 || fy > 9 || ty < 0 || ty > 9) return null;
  return { from: (9 - fy) * 9 + fx, to: (9 - ty) * 9 + tx };
}

/* ------------------------------------------------------------ 引擎 */

let assetDone = 0;
const noteAsset = (label) => {
  assetDone++;
  self.postMessage({ t: 'progress', done: assetDone, total: ASSET_COUNT, asset: label });
  const pct = Math.round((assetDone / ASSET_COUNT) * 100);
  pikaDiag({ loadPct: pct });
};

/**
 * 拉取引擎资产（wasm / NNUE 分片）。
 * ① 带版本键 → force-cache 命中的是新版资产，而不是换权重前的旧缓存；
 * ② 首次失败（abort/网络抖动）降级 no-cache 复验一次——本地缓存被中途截断时
 *    force-cache 会一直复现同一个错，只有绕过缓存重新拉取才能自愈；
 * ③ HTTP 状态错（404/403）不重试，重试只会白等一个死线。
 */
async function fetchAsset(url, label) {
  const one = async (cache) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const r = await fetch(url + '?v=' + ASSET_V, { cache, signal: ctrl.signal });
      if (!r.ok) {
        const e = new Error('HTTP ' + r.status);
        e.httpStatus = r.status;
        throw e;
      }
      const buf = new Uint8Array(await r.arrayBuffer());
      if (!buf.length) throw new Error('空响应');
      return buf;
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    const buf = await one('force-cache');
    noteAsset(label);
    return buf;
  } catch (e) {
    if (e && e.httpStatus) throw e;
    const buf = await one('no-cache');
    noteAsset(label + ':fresh');
    return buf;
  }
}

async function ensureEngine() {
  if (engine) return engine;
  assetDone = 0;
  const wasmBytes = await fetchAsset('/vendor/pikafish/pikafish.wasm', 'wasm');
  const eng = await PikafishFactory({
    wasmBinary: wasmBytes,
    print: (l) => { outTail.push(l); if (outTail.length > 8) outTail.shift(); },
    printErr: (l) => { errTail.push(String(l).slice(0, 200)); if (errTail.length > 10) errTail.shift(); },
  });
  outBuf = [];
  eng.read_stdout = (line) => { outBuf.push(line); outTail.push(line); if (outTail.length > 8) outTail.shift(); };
  eng.send_command('uci');

  // NNUE zip 分片并行拉取（单片 ~18MB）：串行两片在慢链路上是 2×死线叠加，
  // 并行既聚合带宽又让单片体积可控（服务端资产预切时受 25MiB 单资产上限所限）。
  const parts = await Promise.all(
    Array.from({ length: NNUE_ZIP_PIECES }, (_, i) =>
      fetchAsset('/vendor/pikafish/pikafish.nnue.zip.p' + i, 'nnue#' + i)),
  );
  const zip = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let off = 0;
  for (const p of parts) { zip.set(p, off); off += p.length; }
  parts.forEach((p) => p.fill(0));   // 拼完释放分片引用，别让 36MB 常驻两份
  // NNUE 总尺寸合理性带：真正的完整性由引擎装载时的 NNUE 哈希校验兜底
  //（错位/截断在 isready/探针阶段就报 ERROR 或 exit → boot 失败走退避）。
  // 旧实现硬编码 36085847，换权重后字节数一变就直接永久装不上（2026-11 审查修复）
  if (zip.length < NNUE_ZIP_MIN || zip.length > NNUE_ZIP_MAX) {
    throw new Error(`NNUE zip 装配大小异常：${zip.length}`);
  }
  eng.FS.writeFile(NNUE_ZIP_PATH, zip);

  const send = (c) => eng.send_command(c);
  // 浏览器内存充裕：hash 32MB（服务端受 128MB 隔离堆限制只能 8MB）
  send('setoption name Hash value 32');
  send('setoption name EvalFile value ' + NNUE_ZIP_PATH);
  send('isready');
  if (!outBuf.some((l) => l.includes('readyok'))) throw new Error('isready 未收到 readyok');
  // NNUE 探针（必须做，与服务端 pikafish-engine.mjs 同口径）：readyok ≠ 权重装上
  // ——皮卡鱼在**首次 evaluate** 时才真正启用权重，此前 readyok 照常返回。不探一次
  // 就会带着「传统评估」上线：棋力掉几百 Elo、不报任何错，且上层仍以为引擎可用。
  // 二级探针（eval → go depth 1）是为了兼容不同编译版的命令集：只要有一次评估发生
  // 就能确认权重，探针本身几毫秒。
  const nnueSeen = () => outBuf.some((l) => /NNUE evaluation using/i.test(l));
  if (!nnueSeen()) {
    send('position startpos');
    send('eval');
  }
  if (!nnueSeen()) send('go depth 1');
  const nnueEnabled = nnueSeen();
  const nnueError = outBuf.find((l) => /ERROR/i.test(l));
  pikaDiag({ nnueEnabled, nnueError: nnueError || '' });
  if (!nnueEnabled) throw new Error('NNUE 未确认装载（zip 缺失/错位/截断）');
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

/** 同步搜索（与服务端 pikaBestMove 同口径） */
function search(m) {
  const eng = engine;
  const send = (c) => eng.send_command(c);
  // 只喂 FEN：历史着法口径（startpos + moves）在这里是死代码——它要求棋盘仍是
  // 开局局面，而只要 history 非空棋盘就必然已变过，两个条件互斥（P3#32）。
  // 行棋方同样归一化（白名单），别让 'b'/undefined/对象之类落进 FEN 变成非法局面。
  const red = m.red === true || m.red === 1 || m.red === 'w' || m.red === 'r';
  send(`position fen ${xqToFen(m.board || [], red)}`);

  const budget = normBudget(m.budget);
  const cap = budget.movetime > 0 ? ` movetime ${budget.movetime}` : "";
  outBuf = [];
  send(`go depth ${budget.depth} nodes ${budget.nodes}${cap}`);
  const bm = outBuf.find((l) => l.startsWith('bestmove'));
  if (!bm) throw new Error('no bestmove');
  const mv = iccsToMove(bm.split(/\s+/)[1] || '');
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
    // ⚠️ 指数退避（2026-11 审查修复）：旧实现失败后 initStarted=false，下一条
    //    search 立即重 boot——资产一旦不可用（换权重/网络问题），每个 bot 回合
    //    都重新 fetch 36MB NNUE + 实例化 40MB wasm，直到对局结束。失败退避
    //    30s→1m→2m→…封顶 5 分钟；期间着法由服务端 4.5s 兜底引擎接手。
    bootFails++;
    nextBootAt = Date.now() + Math.min(30_000 * 2 ** (bootFails - 1), 5 * 60_000);
    self.postMessage({ t: 'error', msg: String((err && err.message) || err).slice(0, 200) });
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
