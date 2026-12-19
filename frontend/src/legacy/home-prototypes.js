/**
 * 旧版首页「对局页原型」交互脚本（军棋/飞行棋原型占位与牌扇角标演示），仅作历史兼容保留。
 */
(function () {
  "use strict";
  ((window.openHallView = function () {}),
    (window.closeHallView = function () {}));
  var e = document.getElementById("screen-lobby") || document.body;
  new MutationObserver(function () {
    var a = document.getElementById("app");
    if (a) {
      for (
        var i = document.querySelectorAll(".board-view"), l = 0;
        l < i.length;
        l++
      )
        ((i[l].hidden = true), (i[l].style.display = "none"));
      a.style.display = "";
    }
  }).observe(e, { attributes: true, attributeFilter: ["class"] });
  function t(a) {
    var i = document.getElementById("view-" + a);
    if (!i) return false;
    var l = document.getElementById("app");
    l && (l.style.display = "none");
    for (
      var s = document.querySelectorAll(".board-view"), o = 0;
      o < s.length;
      o++
    )
      ((s[o].hidden = true), (s[o].style.display = "none"));
    return (
      (i.hidden = false),
      (i.style.display = "block"),
      window.scrollTo(0, 0),
      true
    );
  }
  function u(a) {
    a && ((a.hidden = true), (a.style.display = "none"));
    var i = document.getElementById("app");
    (i && (i.style.display = ""), window.scrollTo(0, 0));
  }
  (document.addEventListener("click", function (a) {
    var i = a.target,
      l = i.closest && i.closest("[data-board]");
    if (!(l && t(l.getAttribute("data-board")))) {
      var s =
        i.closest && i.closest(".board-view [data-back], .bv-back[data-back]");
      if (s) {
        u(s.closest(".board-view"));
        return;
      }
      i.hasAttribute && i.hasAttribute("data-back") && window.closeHallView();
      var o = i.closest && i.closest("[data-close]");
      if (o) {
        var p = document.getElementById(o.getAttribute("data-close"));
        p && ((p.hidden = true), (p.style.display = "none"));
      }
    }
  }),
    document.addEventListener("keydown", function (a) {
      if (a.key === "Escape") {
        ["loginOverlay", "matchOverlay", "rankOverlay"].forEach(function (l) {
          var s = document.getElementById(l);
          s &&
            s.style.display !== "none" &&
            !s.hidden &&
            ((s.hidden = true), (s.style.display = "none"));
        });
        var i = document.querySelector(".board-view:not([hidden])");
        i && i.style.display !== "none" && u(i);
      }
    }));
  function n() {
    var a = document.getElementById("jqGrid");
    if (!(!a || a.childElementCount > 0))
      for (
        var i = {
            "1,2": 1,
            "3,2": 1,
            "2,3": 1,
            "1,4": 1,
            "3,4": 1,
            "1,7": 1,
            "3,7": 1,
            "2,8": 1,
            "1,9": 1,
            "3,9": 1,
          },
          l = { "1,0": 1, "3,0": 1, "1,11": 1, "3,11": 1 },
          s = {
            "0,7": "\u53F8\u4EE4",
            "2,7": "\u519B\u957F",
            "4,7": "\u5E08\u957F",
            "0,9": "\u65C5\u957F",
            "2,9": "\u5DE5\u5175",
          },
          o = { "0,1": 1, "2,1": 1, "4,1": 1, "0,3": 1, "2,3": 1 },
          p = function (C, k) {
            return k === 1 || k === 5 || k === 9 || C === 0 || C === 4;
          },
          m = 0;
        m < 12;
        m++
      )
        for (var h = 0; h < 5; h++) {
          var f = h + "," + m,
            F = document.createElement("div");
          ((F.className = "jq-cell"),
            p(h, m) && F.classList.add("rail"),
            i[f]
              ? (F.classList.add("camp"),
                (F.innerHTML = '<span class="camp-lab">\u884C\u8425</span>'))
              : l[f] &&
                (F.innerHTML =
                  '<span class="hq-lab">\u5927\u672C\u8425</span>'),
            m === 5 && F.classList.add("frontline"));
          var g = s[f];
          if (g) {
            var E = document.createElement("button");
            ((E.type = "button"),
              (E.className = "jq-piece"),
              (E.textContent = g),
              F.appendChild(E));
          } else if (o[f]) {
            var y = document.createElement("button");
            ((y.type = "button"),
              (y.className = "jq-piece opp"),
              (y.textContent = "\u2605"),
              F.appendChild(y));
          }
          a.appendChild(F);
        }
  }
  document.readyState === "loading"
    ? document.addEventListener("DOMContentLoaded", n)
    : n();
})();

(function () {
  "use strict";
  function e() {
    let E = new Uint32Array(1);
    return (crypto.getRandomValues(E), E[0] / 4294967296);
  }
  var t = document.getElementById("fanRing"),
    u = document.getElementById("fanSecs"),
    n = document.getElementById("fanTurnName"),
    a = document.getElementById("fanActLine");
  if (!t || !u || !n) return;
  var i = [
      "\u5730\u4E3B\u56DE\u5408",
      "\u519C\u6C11 \xB7 \u4E0A\u5BB6",
      "\u519C\u6C11 \xB7 \u4E0B\u5BB6",
    ],
    l = 0,
    s = 12,
    o = 12;
  function p() {
    ((t.textContent = String(o)), (u.textContent = String(o)));
    var E = Math.max(0, Math.min(100, Math.round((o / s) * 100)));
    t.style.setProperty("--ring", E + "%");
  }
  function m() {
    ((o -= 1),
      o <= 0 &&
        ((l = (l + 1) % i.length),
        (n.textContent = i[l]),
        (s = 8 + Math.floor(e() * 8)),
        (o = s)),
      p());
  }
  var h = null;
  (document.hidden || (h = setInterval(m, 1e3)), p());
  var f = null;
  if (a) {
    var F = [
        "\u521A\u521A\u6253\u51FA\u4E00\u4E2A\u70B8\u5F39",
        "\u53EB\u4E86\u4E09\u5206 \xB7 \u62A2\u5230\u5730\u4E3B",
        "\u53EA\u5269\u4E24\u5F20\u724C \xB7 \u62A5\u5355",
        "\u8FC7\u724C\uFF0C\u624B\u91CC\u8FD8\u7559\u7740\u738B\u70B8",
        "\u8FDE\u5BF9\u6536\u5C3E\uFF0C\u8FD9\u5C40\u7A33\u4E86",
      ],
      g = 0;
    (a.classList.add("chip-sub--swap"),
      (f = setInterval(function () {
        ((g = (g + 1) % F.length),
          a.classList.remove("chip-sub--swap"),
          a.offsetWidth,
          (a.textContent = F[g]),
          a.classList.add("chip-sub--swap"));
      }, 5e3)));
  }
  document.addEventListener("visibilitychange", function () {
    document.hidden
      ? (clearInterval(h), (h = null), f && (clearInterval(f), (f = null)))
      : (h || (h = setInterval(m, 1e3)),
        a &&
          !f &&
          (f = setInterval(function () {
            ((g = (g + 1) % F.length),
              a.classList.remove("chip-sub--swap"),
              a.offsetWidth,
              (a.textContent = F[g]),
              a.classList.add("chip-sub--swap"));
          }, 5e3)));
  });
})();
