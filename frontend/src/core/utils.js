/**
 * 通用工具：随机数、最大公约数、DOM 单例查询/元素创建、localStorage 封装、计时格式化。
 */
export function randomFloat() {
  let e = new Uint32Array(1);
  return (crypto.getRandomValues(e), e[0] / 2 ** 32);
}

export function gcd(e, t) {
  for (e = Math.abs(e), t = Math.abs(t); t;) {
    let u = e % t;
    ((e = t), (t = u));
  }
  return e || 1;
}

export var getById = (e) => document.getElementById(e);

export function makeEl(e, t, u) {
  let n = document.createElement(e);
  return (t && (n.className = t), u != null && (n.textContent = u), n);
}

export var localStore = {
    get(e, t) {
      try {
        return localStorage.getItem(e) ?? t;
      } catch {
        return t;
      }
    },
    set(e, t) {
      try {
        localStorage.setItem(e, t);
      } catch {}
    },
  },
  C24_MAX_OPTIONS = [10, 13];

export function formatDuration(e) {
  let t = Math.max(0, Math.floor(e / 1e3));
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
