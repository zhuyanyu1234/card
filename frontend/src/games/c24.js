/**
 * 24 点求解核心：分数运算（Rational）、四则运算 DFS 搜索与题目生成。
 */
import { gcd, randomFloat } from "../core/utils.js";

export var Rational = class en {
    constructor(t, u = 1) {
      if (u === 0) throw new Error("div0");
      u < 0 && ((t = -t), (u = -u));
      let n = gcd(t, u);
      ((this.n = t / n), (this.d = u / n));
    }
    add(t) {
      return new en(this.n * t.d + t.n * this.d, this.d * t.d);
    }
    sub(t) {
      return new en(this.n * t.d - t.n * this.d, this.d * t.d);
    }
    mul(t) {
      return new en(this.n * t.n, this.d * t.d);
    }
    div(t) {
      return new en(this.n * t.d, this.d * t.n);
    }
    is(t) {
      return this.d === 1 && this.n === t;
    }
    get val() {
      return this.n / this.d;
    }
    toString() {
      return this.d === 1 ? String(this.n) : `${this.n}/${this.d}`;
    }
  },
  ARITH_OPS = {
    "+": { sym: "+", fn: (e, t) => e.add(t) },
    "-": { sym: "\u2212", fn: (e, t) => e.sub(t) },
    "*": { sym: "\xD7", fn: (e, t) => e.mul(t) },
    "/": { sym: "\xF7", fn: (e, t) => e.div(t) },
  };

export function solve24Search(e) {
  if (e.length === 1) return e[0].f.is(24) ? e[0].e : null;
  for (let t = 0; t < e.length; t++)
    for (let u = 0; u < e.length; u++) {
      if (t === u) continue;
      let n = e.filter((l, s) => s !== t && s !== u),
        a = e[t],
        i = e[u];
      for (let l of Object.keys(ARITH_OPS)) {
        let s = ARITH_OPS[l],
          o;
        try {
          o = s.fn(a.f, i.f);
        } catch {
          continue;
        }
        let p = solve24Search([...n, { f: o, e: `(${a.e} ${s.sym} ${i.e})` }]);
        if (p) return p;
      }
    }
  return null;
}

export function stripOuterParens(e) {
  if (e[0] === "(" && e[e.length - 1] === ")") {
    let t = 0,
      u = true;
    for (let n = 0; n < e.length - 1; n++)
      if (e[n] === "(") t++;
      else if (e[n] === ")" && (t--, t === 0)) {
        u = false;
        break;
      }
    if (u) return stripOuterParens(e.slice(1, -1));
  }
  return e;
}

export function generate24Puzzle(e = 10) {
  for (let u = 0; u < 300; u++) {
    let n = Array.from({ length: 4 }, () => 1 + Math.floor(randomFloat() * e)),
      a = solve24Search(n.map((i) => ({ f: new Rational(i), e: String(i) })));
    if (a) return { nums: n, solution: stripOuterParens(a) };
  }
  let t = [6, 6, 4, 8];
  return {
    nums: t,
    solution: stripOuterParens(
      solve24Search(t.map((u) => ({ f: new Rational(u), e: String(u) }))) ||
        "6\xD74",
    ),
  };
}
