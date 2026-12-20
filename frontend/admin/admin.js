/* 纸间俱乐部 · 管理后台（独立静态页 /admin）：概览 / 事件流 / 玩家查询与账号处置 */
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var TOKEN_KEY = "pc_admin_token";

  var state = {
    token: "",
    expiresAt: 0,
    tab: "overview",
    loaded: { overview: 0, events: 0, users: 0 },
    ev: { page: 1, pageSize: 30, total: 0 },
    us: { page: 1, pageSize: 20, total: 0 },
    selectedUser: null,
    banPresets: [
      { key: "1d", label: "1 天" },
      { key: "7d", label: "7 天" },
      { key: "30d", label: "30 天" },
      { key: "365d", label: "365 天" },
      { key: "permanent", label: "永久" }
    ]
  };

  var KIND_TEXT = {
    "auth.register": "注册",
    "auth.login": "登录",
    "auth.logout": "登出",
    "auth.rename": "改昵称",
    "auth.denied": "未授权访问被拒",
    "auth.blocked": "封禁拦截",
    "beans.signin": "每日签到",
    "beans.relief": "破产救济",
    "friend.request": "加好友",
    "friend.accept": "通过好友",
    "friend.decline": "拒绝好友",
    "friend.remove": "删除好友",
    "friend.msg": "好友私聊",
    "friend.invite": "房间邀请",
    "friend.invite_dismiss": "忽略邀请",
    "match.join": "匹配加入",
    "match.cancel": "取消匹配",
    "room.join": "进入房间",
    "room.leave": "离开房间",
    "room.disconnect": "牌桌断线",
    "room.chat": "牌桌聊天",
    "room.emote": "牌桌快捷语",
    "room.addbot": "添加人机",
    "casual.join": "进入休闲房",
    "casual.leave": "离开休闲房",
    "casual.disconnect": "休闲房断线",
    "casual.ready": "准备就绪",
    "casual.emote": "休闲房快捷语",
    "game.start": "开局",
    "game.action": "对局动作",
    "game.over": "对局结算",
    "game.rematch": "再来一局",
    "admin.login": "管理员登录",
    "admin.beans": "改欢乐豆",
    "admin.ban": "封禁账号",
    "admin.unban": "解封账号",
    "admin.kick": "踢下线",
    "admin.reset_password": "重置密码",
    "admin.export": "导出事件",
    "api.error": "接口异常"
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function kindLabel(k) { return KIND_TEXT[k] || k; }
  function fmtTime(ts) {
    if (!ts) return "—";
    return new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
  }
  function fmtNum(n) { return Number(n || 0).toLocaleString("en-US"); }
  function pad(n) { return String(n).padStart(2, "0"); }

  function toast(msg, kind) {
    var box = $("#toasts");
    if (!box) return;
    var el = document.createElement("div");
    el.className = "toast" + (kind ? " " + kind : "");
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 3200);
  }

  /* ---------------- 会话与请求 ---------------- */
  function saveToken(token, exp) {
    state.token = token || "";
    state.expiresAt = exp || 0;
    try {
      if (state.token) sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: state.token, expires_at: state.expiresAt }));
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
    var info = $("#sessInfo");
    if (info) info.textContent = state.token && state.expiresAt ? "管理会话有效至 " + fmtTime(state.expiresAt).slice(5, 16) : "";
  }
  function loadToken() {
    try {
      var raw = sessionStorage.getItem(TOKEN_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      state.token = o.token || "";
      state.expiresAt = o.expires_at || 0;
    } catch (e) {}
  }

  function adminFetch(path, body, raw) {
    var headers = { "content-type": "application/json" };
    if (state.token) headers.authorization = "Bearer " + state.token;
    return fetch("/api/admin" + path, {
      method: "POST",
      headers: headers,
      body: JSON.stringify(body || {})
    }).then(function (r) {
      if (r.status === 401 && path !== "/login") {
        logout(true);
        var err = new Error("管理会话无效或已过期，请重新输入管理员密钥");
        err.code = "ADMIN_AUTH";
        throw err;
      }
      if (raw) return r;
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) {
          var e = new Error(data.error || "请求失败（" + r.status + "）");
          e.code = data.code;
          throw e;
        }
        return data;
      });
    });
  }

  function showLogin(msg) {
    $("#appView").hidden = true;
    $("#loginView").hidden = false;
    var err = $("#loginErr");
    if (err) {
      err.hidden = !msg;
      err.textContent = msg || "";
    }
    var input = $("#adminKey");
    if (input) setTimeout(function () { input.focus(); }, 40);
  }

  function logout(silent) {
    saveToken("", 0);
    closeModal();
    showLogin(silent ? "管理会话已失效，请重新登录" : "");
  }

  function enterApp() {
    $("#loginView").hidden = true;
    $("#appView").hidden = false;
    switchTab("overview", true);
  }

  /* ---------------- 标签切换 ---------------- */
  function switchTab(tab, force) {
    state.tab = tab;
    $$("#mainTabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === tab); });
    $$(".tab-panel").forEach(function (p) { p.hidden = p.id !== "tab-" + tab; });
    if (tab === "overview" && (force || !state.loaded.overview)) loadOverview();
    if (tab === "events" && (force || !state.loaded.events)) loadEvents();
    if (tab === "users" && (force || !state.loaded.users)) loadUsers();
  }

  /* ---------------- 概览 ---------------- */
  function statCard(label, value, alert) {
    return '<div class="stat' + (alert ? " is-alert" : "") + '"><span>' + esc(label) + "</span><b>" + fmtNum(value) + "</b></div>";
  }
  function rankList(el, items, render, emptyText) {
    if (!items || !items.length) {
      el.innerHTML = '<div class="empty">' + esc(emptyText || "暂无数据") + "</div>";
      return;
    }
    el.innerHTML = items.map(function (it, i) {
      return '<div class="rank-row"><span class="no">' + pad(i + 1) + '</span><span class="val">' + render(it) + '</span><span class="cnt">' + fmtNum(it.count) + " 次</span></div>";
    }).join("");
  }
  function overviewEventRows(items) {
    if (!items || !items.length) return '<tr><td colspan="6" class="empty">暂无事件</td></tr>';
    return items.map(function (e) {
      return (
        '<tr><td class="mono nowrap">' + fmtTime(e.ts) + "</td>" +
        "<td>" + esc(kindLabel(e.kind)) + ' <code class="kind-code">' + esc(e.kind) + "</code></td>" +
        '<td><span class="res ' + (e.result === "ok" ? "ok" : "fail") + '">' + (e.result === "ok" ? "成功" : "失败") + "</span>" + (e.reason ? ' <span class="reason">' + esc(e.reason) + "</span>" : "") + "</td>" +
        "<td>" + (e.actor_name ? esc(e.actor_name) : "—") + "</td>" +
        "<td>" + (e.target_name ? esc(e.target_name) : "—") + "</td>" +
        '<td class="mono">' + esc(e.ip || "—") + "</td></tr>"
      );
    }).join("");
  }

  function loadOverview() {
    state.loaded.overview = 1;
    adminFetch("/overview", {}).then(function (d) {
      var s = d.stats || {};
      $("#ovStats").innerHTML = [
        statCard("近 24h 注册", s.register, false),
        statCard("近 24h 登录成功", s.loginOk, false),
        statCard("近 24h 登录失败", s.loginFail, s.loginFail > 0),
        statCard("近 24h 管理员处置", s.adminActions, false),
        statCard("当前在线", s.online, false),
        statCard("封禁中账号", s.bannedUsers, s.bannedUsers > 0),
        statCard("总玩家数", s.totalUsers, false),
        statCard("事件累计（永久保留）", s.totalEvents, false)
      ].join("");
      rankList($("#ovFailIp"), d.failTopIp, function (it) { return esc(it.ip || "未知"); }, "近 24 小时没有登录失败记录");
      rankList($("#ovFailName"), d.failTopName, function (it) { return esc(it.name || "未知"); }, "近 24 小时没有登录失败记录");
      $("#ovAdminBody").innerHTML = overviewEventRows(d.recentAdmin);
      $("#ovEventBody").innerHTML = overviewEventRows(d.recentEvents);
      if (Array.isArray(d.banPresets) && d.banPresets.length) state.banPresets = d.banPresets;
    }).catch(function (e) {
      state.loaded.overview = 0;
      toast(e.message, "err");
    });
  }

  /* ---------------- 事件流 ---------------- */
  function evFilterBody() {
    var body = {
      page: state.ev.page,
      page_size: state.ev.pageSize,
      kind: $("#evKind").value,
      result: $("#evResult").value,
      q: $("#evQ").value.trim()
    };
    var range = $("#evRange").value;
    if (range) body.from = Date.now() - Number(range) * 3600 * 1000;
    return body;
  }

  function eventDetailHtml(e) {
    function cell(label, val) {
      return '<div><span>' + esc(label) + "</span><b>" + (val ? esc(val) : "—") + "</b></div>";
    }
    var metaText = e.meta ? JSON.stringify(e.meta, null, 2) : "";
    return (
      '<div class="detail-grid">' +
      cell("事件 ID", "#" + e.id) +
      cell("时间（北京）", fmtTime(e.ts)) +
      cell("类型", e.kind + (e.reason ? " · " + e.reason : "")) +
      cell("玩家", (e.actor_name || "—") + (e.actor_id ? " #" + e.actor_id : "")) +
      cell("目标", (e.target_name || "—") + (e.target_id ? " #" + e.target_id : "")) +
      cell("来源 IP", e.ip) +
      cell("国家 / 机房", [e.country, e.colo].filter(Boolean).join(" · ")) +
      cell("Ray ID", e.ray_id) +
      cell("设备号 device_id", e.device_id) +
      cell("浏览器指纹 fp", e.fp) +
      cell("User-Agent", e.ua) +
      '<div class="detail-meta"><span>META</span><code>' + (metaText ? esc(metaText) : "—") + "</code></div>" +
      "</div>"
    );
  }

  function eventPairs(items) {
    if (!items || !items.length) return '<tr><td colspan="9" class="empty">没有符合条件的事件</td></tr>';
    return items.map(function (e) {
      var region = [e.country, e.colo].filter(Boolean).join(" · ") || "—";
      var dev = e.device_id ? e.device_id.slice(0, 10) + "…" : "";
      var fp = e.fp ? "fp " + e.fp.slice(0, 10) + "…" : "";
      return (
        '<tr class="ev-row" title="点击展开详情">' +
        '<td class="mono nowrap">' + fmtTime(e.ts) + "</td>" +
        "<td><span class=\"kind\">" + esc(kindLabel(e.kind)) + '</span><code class="kind-code">' + esc(e.kind) + "</code></td>" +
        '<td><span class="res ' + (e.result === "ok" ? "ok" : "fail") + '">' + (e.result === "ok" ? "成功" : "失败") + "</span>" + (e.reason ? ' <span class="reason">' + esc(e.reason) + "</span>" : "") + "</td>" +
        "<td>" + (e.actor_name ? esc(e.actor_name) : "—") + (e.actor_id ? ' <small>#' + e.actor_id + "</small>" : "") + "</td>" +
        "<td>" + (e.target_name ? esc(e.target_name) : "—") + (e.target_id ? ' <small>#' + e.target_id + "</small>" : "") + "</td>" +
        '<td class="mono">' + esc(e.ip || "—") + "</td>" +
        "<td>" + esc(region) + "</td>" +
        '<td class="mono">' + (dev ? esc(dev) : "—") + (fp ? "<br><small>" + esc(fp) + "</small>" : "") + "</td>" +
        "</tr>" +
        '<tr class="ev-detail" hidden><td colspan="9">' + eventDetailHtml(e) + "</td></tr>"
      );
    }).join("");
  }

  function loadEvents() {
    state.loaded.events = 1;
    adminFetch("/events", evFilterBody()).then(function (d) {
      state.ev.total = d.total || 0;
      $("#evBody").innerHTML = eventPairs(d.items || []);
      var pages = Math.max(1, Math.ceil(state.ev.total / state.ev.pageSize));
      $("#evPage").textContent = "第 " + d.page + " / " + pages + " 页 · 共 " + fmtNum(state.ev.total) + " 条";
      $("#evPrev").disabled = d.page <= 1;
      $("#evNext").disabled = d.page >= pages;
      var meta = $("#evMeta");
      if (meta) meta.textContent = "当前筛选命中 " + fmtNum(state.ev.total) + " 条 · 永久保留 · 点击行展开完整来源信息";
    }).catch(function (e) {
      state.loaded.events = 0;
      toast(e.message, "err");
    });
  }

  function exportEvents(format) {
    var body = evFilterBody();
    delete body.page;
    delete body.page_size;
    body.format = format;
    adminFetch("/export", body, true).then(function (r) {
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(d.error || "导出失败"); });
      }
      var cd = r.headers.get("content-disposition") || "";
      var m = /filename="([^"]+)"/.exec(cd);
      var name = m ? m[1] : "events." + format;
      return r.blob().then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        toast("已导出 " + name, "info");
        if (state.tab === "overview") state.loaded.overview = 0;
      });
    }).catch(function (e) { toast(e.message, "err"); });
  }

  /* ---------------- 玩家查询 ---------------- */
  function userStatusBadge(u) {
    if (!u.banned) return '<span class="badge normal">正常</span>';
    if (u.banned_forever) return '<span class="badge banned">永久封禁</span>';
    return '<span class="badge banned">封禁至 ' + fmtTime(u.banned_until).slice(5, 16) + "</span>";
  }

  function loadUsers() {
    state.loaded.users = 1;
    var body = { page: state.us.page, page_size: state.us.pageSize, q: $("#usQ").value.trim(), status: $("#usStatus").value };
    adminFetch("/users", body).then(function (d) {
      state.us.total = d.total || 0;
      var items = d.items || [];
      $("#usBody").innerHTML = items.length
        ? items.map(function (u) {
            return (
              "<tr>" +
              '<td class="mono">#' + u.id + "</td>" +
              "<td><b>" + esc(u.name) + "</b>" + (u.nick && u.nick !== u.name ? '<br><small>' + esc(u.nick) + "</small>" : "") + "</td>" +
              '<td class="mono">' + fmtNum(u.beans) + "</td>" +
              "<td>" + fmtNum(u.stars) + "</td>" +
              "<td>" + fmtNum(u.wins) + " 胜 / " + fmtNum(u.games) + " 局</td>" +
              '<td class="mono nowrap">' + fmtTime(u.created_at) + "</td>" +
              "<td>" + userStatusBadge(u) + "</td>" +
              '<td><button type="button" class="link" data-user="' + u.id + '">详情 / 处置</button></td>' +
              "</tr>"
            );
          }).join("")
        : '<tr><td colspan="8" class="empty">没有找到玩家</td></tr>';
      var pages = Math.max(1, Math.ceil(state.us.total / state.us.pageSize));
      $("#usPage").textContent = "第 " + d.page + " / " + pages + " 页 · 共 " + fmtNum(state.us.total) + " 人";
      $("#usPrev").disabled = d.page <= 1;
      $("#usNext").disabled = d.page >= pages;
    }).catch(function (e) {
      state.loaded.users = 0;
      toast(e.message, "err");
    });
  }

  function userEventRows(events) {
    if (!events || !events.length) return '<tr><td colspan="5" class="empty">暂无关联事件</td></tr>';
    return events.map(function (e) {
      return (
        '<tr><td class="mono nowrap">' + fmtTime(e.ts) + "</td>" +
        "<td>" + esc(kindLabel(e.kind)) + ' <code class="kind-code">' + esc(e.kind) + "</code></td>" +
        '<td><span class="res ' + (e.result === "ok" ? "ok" : "fail") + '">' + (e.result === "ok" ? "成功" : "失败") + "</span>" + (e.reason ? ' <span class="reason">' + esc(e.reason) + "</span>" : "") + "</td>" +
        '<td class="mono">' + esc(e.ip || "—") + "</td>" +
        "<td>" + (e.target_name && e.target_name !== "-" ? esc(e.target_name) : "—") + "</td></tr>"
      );
    }).join("");
  }

  function renderUserPanel(d) {
    var u = d.user;
    var panel = $("#userPanel");
    state.selectedUser = u;
    if (Array.isArray(d.banPresets) && d.banPresets.length) state.banPresets = d.banPresets;
    panel.hidden = false;
    panel.innerHTML =
      '<div class="up-head"><div><h2>' + esc(u.nick || u.name) + " <small>#" + u.id + " · 用户名 " + esc(u.name) + "</small></h2>" +
      '<div class="up-chips">' + userStatusBadge(u) +
      (u.banned && u.ban_reason ? '<span class="badge soft">原因：' + esc(u.ban_reason) + "</span>" : "") +
      "</div></div>" +
      '<button type="button" class="btn ghost sm" id="upClose">收起</button></div>' +
      '<div class="up-grid">' +
      "<div><span>欢乐豆</span><b>" + fmtNum(u.beans) + "</b></div>" +
      "<div><span>段位星</span><b>" + fmtNum(u.stars) + "</b></div>" +
      "<div><span>战绩</span><b>" + fmtNum(u.wins) + " 胜 / " + fmtNum(u.games) + " 局</b></div>" +
      "<div><span>注册时间</span><b>" + fmtTime(u.created_at) + "</b></div>" +
      "<div><span>有效会话</span><b>" + fmtNum(d.sessions && d.sessions.count) + "</b></div>" +
      "<div><span>封禁时间</span><b>" + (u.banned ? (u.banned_forever ? "永久" : fmtTime(u.banned_until)) : "—") + "</b></div>" +
      "</div>" +
      '<div class="up-actions">' +
      '<button type="button" class="btn sm" data-act="beans">改欢乐豆</button>' +
      '<button type="button" class="btn ghost sm" data-act="kick">踢下线</button>' +
      '<button type="button" class="btn ghost sm" data-act="reset">重置密码</button>' +
      (u.banned
        ? '<button type="button" class="btn ghost sm" data-act="unban">解封</button>'
        : '<button type="button" class="btn danger sm" data-act="ban">封禁</button>') +
      "</div>" +
      "<h3>最近关联事件 <small>（含作为操作者与作为处置对象，最多 40 条）</small></h3>" +
      '<div class="tbl-wrap"><table class="data compact"><thead><tr><th>时间</th><th>类型</th><th>结果 / 原因</th><th>来源 IP</th><th>目标</th></tr></thead><tbody id="upEvents">' +
      userEventRows(d.events) + "</tbody></table></div>";
    $("#upClose").addEventListener("click", function () {
      panel.hidden = true;
      state.selectedUser = null;
    });
    $$("[data-act]", panel).forEach(function (btn) {
      btn.addEventListener("click", function () { openActionModal(btn.dataset.act, u); });
    });
  }

  function openUser(id) {
    adminFetch("/user", { id: id }).then(function (d) {
      renderUserPanel(d);
      var panel = $("#userPanel");
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }).catch(function (e) { toast(e.message, "err"); });
  }

  /* ---------------- 弹窗与账号处置 ---------------- */
  function closeModal() {
    var back = $("#modalBack");
    if (back) back.hidden = true;
    var box = $("#modalBox");
    if (box) box.innerHTML = "";
  }

  function openModal(html) {
    var back = $("#modalBack");
    var box = $("#modalBox");
    box.innerHTML = html;
    back.hidden = false;
    $$("[data-close-modal]", box).forEach(function (b) { b.addEventListener("click", closeModal); });
    return box;
  }

  function targetBox(u) {
    return '<div class="target-box">目标玩家：<b>' + esc(u.nick || u.name) + "</b>（#" + u.id + " · " + esc(u.name) + "）· 当前欢乐豆 <b>" + fmtNum(u.beans) + "</b> · " + userStatusBadge(u) + "</div>";
  }

  function reasonField(placeholder) {
    return '<div class="field"><label for="actReason">处置原因（必填，2~200 字）</label><textarea id="actReason" maxlength="200" placeholder="' + esc(placeholder || "例如：利用漏洞刷取欢乐豆 / 撞库尝试 / 违规内容") + '"></textarea><div class="hint">原因会写入管理员操作事件与事件记录，请勿填写密码等敏感信息。</div></div>';
  }

  function actionShell(title, sub, bodyHtml, confirmText) {
    return (
      '<div class="modal-head"><div><h3>' + esc(title) + "</h3><p>" + esc(sub) + '</p></div><button type="button" class="x" data-close-modal aria-label="关闭">✕</button></div>' +
      '<div class="modal-body">' + bodyHtml + "</div>" +
      '<div class="modal-err" id="actErr" hidden></div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" data-close-modal>取消</button><button type="button" class="btn primary" id="actConfirm">' + esc(confirmText || "确认执行") + "</button></div>"
    );
  }

  function bindSubmit(box, handler) {
    var btn = $("#actConfirm", box);
    var errEl = $("#actErr", box);
    btn.addEventListener("click", function () {
      if (btn.disabled) return;
      if (errEl) errEl.hidden = true;
      var reasonEl = $("#actReason", box);
      var reason = reasonEl ? reasonEl.value.trim() : "";
      if (reasonEl && (reason.length < 2 || reason.length > 200)) {
        if (errEl) { errEl.hidden = false; errEl.textContent = "请填写处置原因（2~200 字）"; }
        return;
      }
      btn.disabled = true;
      var old = btn.textContent;
      btn.textContent = "执行中…";
      Promise.resolve().then(function () { return handler(reason); }).then(function () {
        btn.disabled = false;
        btn.textContent = old;
      }).catch(function (e) {
        btn.disabled = false;
        btn.textContent = old;
        if (errEl) { errEl.hidden = false; errEl.textContent = e.message || "操作失败"; }
        else toast(e.message || "操作失败", "err");
      });
    });
  }

  function afterAction(user, msg) {
    toast(msg, "info");
    state.loaded.overview = 0;
    state.loaded.events = 0;
    closeModal();
    if (state.tab === "users") {
      loadUsers();
      if (user && user.id) openUser(user.id);
    } else if (user && user.id) {
      openUser(user.id);
    }
  }

  function openActionModal(act, u) {
    var box;
    if (act === "beans") {
      box = openModal(actionShell(
        "改欢乐豆",
        "直接修改玩家欢乐豆余额，会立即生效并写入管理员操作事件",
        targetBox(u) +
          '<div class="field"><label for="actMode">修改方式</label><select id="actMode"><option value="delta">增减（+ 加豆 / − 扣豆）</option><option value="set">设为指定值</option></select></div>' +
          '<div class="field"><label for="actAmount">数量（整数，增减可填负数）</label><input id="actAmount" type="number" step="1" placeholder="例如 1000 或 -500" /></div>' +
          reasonField("例如：补偿对局异常扣豆 / 违规刷豆回收")
      ));
      bindSubmit(box, function (reason) {
        var mode = $("#actMode", box).value;
        var amount = Number($("#actAmount", box).value);
        if (!Number.isInteger(amount)) throw new Error("数量必须是整数");
        return adminFetch("/user/beans", { id: u.id, mode: mode, amount: amount, reason: reason }).then(function (r) {
          afterAction(r.user, "已更新欢乐豆：" + fmtNum(r.before) + " → " + fmtNum(r.after));
        });
      });
      return;
    }
    if (act === "ban") {
      var opts = state.banPresets.map(function (p) { return '<option value="' + esc(p.key) + '">' + esc(p.label) + "</option>"; }).join("");
      box = openModal(actionShell(
        "封禁账号",
        "封禁立即生效并踢下线：清空全部会话，之后登录与所有接口都会被拦截，到期自动恢复",
        targetBox(u) +
          '<div class="field"><label for="actDuration">封禁时长</label><select id="actDuration">' + opts + "</select></div>" +
          reasonField("例如：使用外挂/脚本挂机 / 撞库盗号 / 恶意攻击行为")
      ));
      bindSubmit(box, function (reason) {
        var duration = $("#actDuration", box).value;
        return adminFetch("/user/ban", { id: u.id, duration: duration, reason: reason }).then(function (r) {
          afterAction(r.user, "已封禁，踢下线 " + fmtNum(r.sessions_kicked) + " 个会话");
        });
      });
      return;
    }
    if (act === "unban") {
      box = openModal(actionShell(
        "解除封禁",
        "解除后玩家可立即重新登录；违规记录仍保留在事件中",
        targetBox(u) + reasonField("例如：申诉复核通过 / 误封解除")
      ));
      bindSubmit(box, function (reason) {
        return adminFetch("/user/unban", { id: u.id, reason: reason }).then(function (r) {
          afterAction(r.user, "已解除封禁");
        });
      });
      return;
    }
    if (act === "kick") {
      box = openModal(actionShell(
        "强制踢下线",
        "立即作废该玩家全部现有会话，使其重新登录；不改变密码与封禁状态",
        targetBox(u) + reasonField("例如：账号疑似被盗 / 异常登录需重新验证")
      ));
      bindSubmit(box, function (reason) {
        return adminFetch("/user/kick", { id: u.id, reason: reason }).then(function (r) {
          afterAction(u, "已踢下线，作废 " + fmtNum(r.sessions_kicked) + " 个会话");
        });
      });
      return;
    }
    if (act === "reset") {
      box = openModal(actionShell(
        "重置密码",
        "重置后该玩家全部会话立即失效；站内不提供自助改密，临时密码只显示一次",
        targetBox(u) +
          '<div class="field"><label for="actResetMode">重置方式</label><select id="actResetMode"><option value="generate">生成一次性临时密码（12 位随机）</option><option value="set">指定新密码（6~64 位）</option></select></div>' +
          '<div class="field" id="actPassField" hidden><label for="actPassword">新密码</label><input id="actPassword" type="text" maxlength="64" autocomplete="off" placeholder="6~64 位" /></div>' +
          reasonField("例如：玩家遗忘密码，人工核验身份后重置"),
        "确认重置"
      ));
      var modeEl = $("#actResetMode", box);
      var passField = $("#actPassField", box);
      modeEl.addEventListener("change", function () { passField.hidden = modeEl.value !== "set"; });
      bindSubmit(box, function (reason) {
        var mode = modeEl.value;
        var payload = { id: u.id, mode: mode, reason: reason };
        if (mode === "set") {
          var pass = $("#actPassword", box).value;
          if (pass.length < 6 || pass.length > 64) throw new Error("新密码需为 6~64 位");
          payload.password = pass;
        }
        return adminFetch("/user/reset-password", payload).then(function (r) {
          state.loaded.overview = 0;
          state.loaded.events = 0;
          if (r.temp_password) {
            openModal(
              '<div class="modal-head"><div><h3>临时密码已生成</h3><p>只显示这一次，关闭后无法再次查看；请立即通过站外渠道转交玩家</p></div><button type="button" class="x" data-close-modal aria-label="关闭">✕</button></div>' +
              '<div class="modal-body"><div class="target-box">玩家：<b>' + esc(u.nick || u.name) + "</b>（#" + u.id + "）· 已作废 " + fmtNum(r.sessions_kicked) + " 个会话</div>" +
              '<div class="secret-box"><span>临时密码</span><code id="tempPassText">' + esc(r.temp_password) + '</code><button type="button" class="btn sm" id="copyTempPass">复制临时密码</button></div>' +
              '<p class="hint">密码不会写入事件记录；请提醒玩家登录后尽快联系管理员更换为仅本人知晓的密码。</p></div>' +
              '<div class="modal-foot"><button type="button" class="btn primary" data-close-modal>我已妥善转交</button></div>'
            );
            var copyBtn = $("#copyTempPass");
            if (copyBtn) {
              copyBtn.addEventListener("click", function () {
                var text = r.temp_password;
                var done = function () { toast("已复制", "info"); };
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { toast("复制失败，请手动选择复制", "err"); });
                else toast("请手动选择密码复制", "info");
              });
            }
            toast("已重置密码并踢下线", "info");
            if (state.tab === "users") { loadUsers(); openUser(u.id); }
          } else {
            afterAction(u, "已重置密码（指定新密码），作废 " + fmtNum(r.sessions_kicked) + " 个会话");
          }
        });
      });
      return;
    }
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindEvents() {
    $("#loginForm").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var keyEl = $("#adminKey");
      var key = keyEl.value;
      var errEl = $("#loginErr");
      var btn = $("#loginBtn");
      if (!key) {
        errEl.hidden = false;
        errEl.textContent = "请输入管理员密钥";
        return;
      }
      btn.disabled = true;
      btn.textContent = "校验中…";
      adminFetch("/login", { key: key }).then(function (r) {
        saveToken(r.token, r.expires_at);
        keyEl.value = "";
        errEl.hidden = true;
        enterApp();
      }).catch(function (e) {
        errEl.hidden = false;
        errEl.textContent = e.message || "登录失败";
      }).finally(function () {
        btn.disabled = false;
        btn.textContent = "进入后台";
      });
    });

    $("#logoutBtn").addEventListener("click", function () { logout(false); });
    $$("#mainTabs button").forEach(function (b) {
      b.addEventListener("click", function () { switchTab(b.dataset.tab); });
    });

    $("#ovRefresh").addEventListener("click", loadOverview);

    $("#evSearch").addEventListener("click", function () { state.ev.page = 1; state.loaded.events = 1; loadEvents(); });
    $("#evRefresh").addEventListener("click", function () { state.loaded.events = 1; loadEvents(); });
    $("#evQ").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { state.ev.page = 1; state.loaded.events = 1; loadEvents(); } });
    $("#evKind").addEventListener("change", function () { state.ev.page = 1; loadEvents(); });
    $("#evResult").addEventListener("change", function () { state.ev.page = 1; loadEvents(); });
    $("#evRange").addEventListener("change", function () { state.ev.page = 1; loadEvents(); });
    $("#evPrev").addEventListener("click", function () { if (state.ev.page > 1) { state.ev.page--; loadEvents(); } });
    $("#evNext").addEventListener("click", function () {
      var pages = Math.max(1, Math.ceil(state.ev.total / state.ev.pageSize));
      if (state.ev.page < pages) { state.ev.page++; loadEvents(); }
    });
    $("#evExportCsv").addEventListener("click", function () { exportEvents("csv"); });
    $("#evExportJsonl").addEventListener("click", function () { exportEvents("jsonl"); });

    $("#evBody").addEventListener("click", function (ev) {
      var tr = ev.target.closest ? ev.target.closest("tr.ev-row") : null;
      if (!tr) return;
      var d = tr.nextElementSibling;
      if (d && d.classList.contains("ev-detail")) d.hidden = !d.hidden;
    });

    $("#usSearch").addEventListener("click", function () { state.us.page = 1; state.loaded.users = 1; loadUsers(); });
    $("#usQ").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { state.us.page = 1; state.loaded.users = 1; loadUsers(); } });
    $("#usStatus").addEventListener("change", function () { state.us.page = 1; loadUsers(); });
    $("#usPrev").addEventListener("click", function () { if (state.us.page > 1) { state.us.page--; loadUsers(); } });
    $("#usNext").addEventListener("click", function () {
      var pages = Math.max(1, Math.ceil(state.us.total / state.us.pageSize));
      if (state.us.page < pages) { state.us.page++; loadUsers(); }
    });
    $("#usBody").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("[data-user]") : null;
      if (btn) openUser(Number(btn.dataset.user));
    });

    $("#modalBack").addEventListener("click", function (ev) {
      if (ev.target === $("#modalBack")) closeModal();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !$("#modalBack").hidden) closeModal();
    });
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    bindEvents();
    loadToken();
    if (!state.token) {
      showLogin("");
      return;
    }
    adminFetch("/me", {}).then(function (r) {
      saveToken(state.token, r.expires_at || state.expiresAt);
      enterApp();
    }).catch(function () {
      saveToken("", 0);
      showLogin("管理会话无效或已过期，请重新输入管理员密钥");
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
