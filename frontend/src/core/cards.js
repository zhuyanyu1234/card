/**
 * 扑克牌基础模型：54 张牌 id 归一化、点数/花色文案、大小比较与 DOM 牌面元素生成。
 */
export var CARD_RANKS = [
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
  "2",
];

export function normalizeCardId(e) {
  return ((e % 54) + 54) % 54;
}

export function cardRankText(e) {
  let t = normalizeCardId(e);
  return t === 52 ? "BJ" : t === 53 ? "RJ" : CARD_RANKS[Math.floor(t / 4)];
}

export function cardSuitText(e) {
  let t = normalizeCardId(e);
  return t >= 52 ? "joker" : ["\u2666", "\u2663", "\u2665", "\u2660"][t % 4];
}

export function isRedCard(e) {
  let t = normalizeCardId(e);
  if (t === 53) return true;
  if (t === 52) return false;
  let u = t % 4;
  return u === 0 || u === 2;
}

export function cardPower(e) {
  let t = normalizeCardId(e);
  return t === 52 ? 16 : t === 53 ? 17 : Math.floor(t / 4) + 3;
}

export function sortCardsAsc(e) {
  return [...e].sort((t, u) => cardPower(t) - cardPower(u) || t - u);
}

export function createCardEl(e, t = {}) {
  let u = document.createElement("div");
  ((u.className = "card" + (t.small ? " card--small" : "")),
    (u.dataset.card = String(e)),
    isRedCard(e) && u.classList.add("card--red"));
  let n = () => {
      if (
        (t.wild == null && t.wild2 == null) ||
        (cardPower(e) !== t.wild && cardPower(e) !== t.wild2)
      )
        return;
      (u.classList.add("card--wild"),
        (u.title =
          "\u765E\u5B50\uFF1A\u53EF\u5F53\u4EFB\u610F\u724C\uFF083~2\uFF09\u4F7F\u7528"));
      let s = document.createElement("span");
      ((s.className = "card__wild"),
        (s.textContent = "\u765E"),
        u.appendChild(s));
    },
    a = () => {
      if (!Array.isArray(t.wildIds) || !t.wildIds.includes(e)) return;
      (u.classList.add("card--gd-wild"),
        (u.title =
          "\u9022\u4EBA\u914D\uFF08\u7EA2\u6843\u7EA7\u724C\uFF09\uFF1A\u53EF\u5F53\u9664\u5927\u5C0F\u738B\u5916\u7684\u4EFB\u610F\u724C"));
      let s = document.createElement("span");
      ((s.className = "card__gd-wild"),
        (s.textContent = "\u914D"),
        u.appendChild(s));
    },
    i = cardRankText(e);
  if (i === "BJ" || i === "RJ") {
    u.classList.add("card--joker");
    let s = i === "RJ";
    return (
      (u.innerHTML = `
      <span class="card__corner">${s ? "\u5927" : "\u5C0F"}</span>
      <span class="card__center">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none"
             stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">
          <path d="M3 8.5l3.6 3L12 5l5.4 6.5 3.6-3-1.6 9H4.6z"/>
          <path d="M6 20.5h12"/>
        </svg>
      </span>
      <span class="card__corner card__corner--br">${s ? "\u5927" : "\u5C0F"}</span>`),
      n(),
      a(),
      u
    );
  }
  let l = cardSuitText(e);
  return (
    (u.innerHTML = `
    <span class="card__corner">${i}<i>${l}</i></span>
    <span class="card__center">${l}</span>
    <span class="card__corner card__corner--br">${i}<i>${l}</i></span>`),
    n(),
    a(),
    u
  );
}

export function rankValue(e) {
  return e === 52 ? 16 : e === 53 ? 17 : Math.floor(e / 4) + 3;
}
