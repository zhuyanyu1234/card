/**
 * 四川麻将牌面编码（花色/点数）、胡牌判定（七对/标准型/对对胡/清一色）与番型计算。
 */
export var MJ_SUIT_KEYS = ["t", "s", "w"],
  MJ_SUIT_NAMES = { t: "\u7B52", s: "\u6761", w: "\u4E07" },
  MJ_NUMBER_NAMES = [
    "",
    "\u4E00",
    "\u4E8C",
    "\u4E09",
    "\u56DB",
    "\u4E94",
    "\u516D",
    "\u4E03",
    "\u516B",
    "\u4E5D",
  ];

export function mjSuitOf(e) {
  return MJ_SUIT_KEYS[Math.floor(e / 36)] || null;
}

export function mjNumberTile(e) {
  return Math.floor((e % 36) / 4) + 1;
}

export function mjTileLabel(e) {
  let t = mjSuitOf(e);
  return t ? `${MJ_NUMBER_NAMES[mjNumberTile(e)]}${MJ_SUIT_NAMES[t]}` : "";
}

export var MJ_SEAT_NAMES = ["\u4E1C", "\u5357", "\u897F", "\u5317"],
  MJ_FAN_POINTS = {
    PINGHU: 1,
    PENG_PENG: 2,
    QIDUI: 4,
    LONG_QIDUI: 8,
    QING_YI_SE: 4,
    TIANHU: 32,
    ZIMO: 1,
    GANG_SHANG: 1,
    HUAZHU: 8,
  };

export function mjCountBySuit(e) {
  let t = [null, null, null].map(() => new Array(10).fill(0));
  for (let u of e) t[Math.floor(u / 36)][Math.floor((u % 36) / 4) + 1]++;
  return t;
}

export function mjCanFormMelds(e) {
  for (let t = 1; t <= 9; t++)
    if (e[t]) {
      if (e[t] >= 3) {
        e[t] -= 3;
        let u = mjCanFormMelds(e);
        if (((e[t] += 3), u)) return true;
      }
      if (t <= 7 && e[t + 1] > 0 && e[t + 2] > 0) {
        (e[t]--, e[t + 1]--, e[t + 2]--);
        let u = mjCanFormMelds(e);
        if ((e[t]++, e[t + 1]++, e[t + 2]++, u)) return true;
      }
      return false;
    }
  return true;
}

export function mjCheckPungsAndPair(e) {
  let t = false;
  for (let u = 1; u <= 9; u++) {
    let n = e[u];
    if (n) {
      if (n === 2 && !t) {
        t = true;
        continue;
      }
      if (n !== 3) return { ok: false, pair: t };
    }
  }
  return { ok: true, pair: t };
}

export function mjFindWinningShape(e, t, u) {
  let n = mjCountBySuit(e);
  if (u) {
    let a = MJ_SUIT_KEYS.indexOf(u);
    for (let i = 1; i <= 9; i++) if (n[a][i] > 0) return null;
  }
  if (t.length === 0) {
    let a = true,
      i = false;
    for (let l of n)
      for (let s = 1; s <= 9; s++)
        (l[s] % 2 && (a = false), l[s] === 4 && (i = true));
    if (a) return { qidui: true, long: i };
  }
  for (let a = 0; a < 3; a++)
    for (let i = 1; i <= 9; i++) {
      if (n[a][i] < 2) continue;
      n[a][i] -= 2;
      let l = true;
      for (let s = 0; s < 3 && l; s++) l = mjCanFormMelds(n[s]);
      if (((n[a][i] += 2), l)) return { qidui: false, long: false };
    }
  return null;
}

export function mjEvaluateWin(e, t, u, n, a, i) {
  let l = mjFindWinningShape(e, t, u);
  if (!l) return null;
  let s = [],
    o = 0;
  if (l.qidui)
    (s.push(l.long ? "\u9F99\u4E03\u5BF9" : "\u4E03\u5BF9"),
      (o += l.long ? MJ_FAN_POINTS.LONG_QIDUI : MJ_FAN_POINTS.QIDUI));
  else {
    let m = mjCountBySuit(e),
      h = mjCheckPungsAndPair(m[0]),
      f = mjCheckPungsAndPair(m[1]),
      F = mjCheckPungsAndPair(m[2]);
    h.ok &&
      f.ok &&
      F.ok &&
      h.pair + f.pair + F.pair === 1 &&
      (s.push("\u5BF9\u5BF9\u80E1"), (o += MJ_FAN_POINTS.PENG_PENG));
  }
  {
    let m = /* @__PURE__ */ new Set();
    for (let h of e) m.add(mjSuitOf(h));
    for (let h of t) m.add(mjSuitOf(h.tile));
    m.size === 1 &&
      (s.push("\u6E05\u4E00\u8272"), (o += MJ_FAN_POINTS.QING_YI_SE));
  }
  (s.length || (s.push("\u5E73\u80E1"), (o = MJ_FAN_POINTS.PINGHU)),
    i && (s.push("\u5929\u80E1"), (o += MJ_FAN_POINTS.TIANHU)));
  let p = 0;
  if (!l.qidui) {
    for (let h of t)
      (h.type === "gang" && p++,
        (mjNumberTile(h.tile) === 1 || mjNumberTile(h.tile) === 9) && p++);
    let m = mjCountBySuit(e);
    for (let h of m) (h[1] >= 3 && p++, h[9] >= 3 && p++);
  }
  return {
    fan:
      (o + (n ? MJ_FAN_POINTS.ZIMO : 0) + (a ? MJ_FAN_POINTS.GANG_SHANG : 0)) *
      2 ** p,
    patterns: s,
    gen: p,
  };
}
