/**
 * 账号与个人资料：登录/注册、登出、昵称修改、欢乐豆/救济/签到、登录态 UI 渲染与记住登录。
 */
import { formatBeans, toast, roomState } from "./table-core.js";
import { setLoginVisible } from "./bootstrap.js";
import { saveSession, apiRequest } from "./api.js";
import { storage, dom } from "./dom-cache.js";
import { renderRoomTip, updateMatchButton } from "./matching.js";
import { updateFriendsBadge } from "./friends.js";
import { getDeviceId, computeFingerprint } from "./identity.js";
import { playSfx } from "./audio.js";

export function displayName() {
  let e = roomState.session;
  return (e && (e.nick || e.name)) || "";
}

export function guestNickname() {
  let e = "";
  try {
    e = localStorage.getItem("ddz_guest_name") || "";
  } catch {}
  if (/^游客#\d{4}$/.test(e)) return e;
  let t = crypto.getRandomValues(new Uint8Array(2));
  e = `游客#${String(((t[0] << 8) | t[1]) % 10000).padStart(4, "0")}`;
  try {
    localStorage.setItem("ddz_guest_name", e);
  } catch {}
  return e;
}

export function defaultNickname() {
  return displayName() || guestNickname();
}

export function openRenameModal() {
  if (!roomState.session) {
    setLoginVisible(true);
    return;
  }
  let e = document.getElementById("renameLogin");
  e && (e.textContent = roomState.session.name || "\u2014");
  let t = document.getElementById("renameInput");
  t && (t.value = displayName());
  let u = document.getElementById("renameErr");
  u && (u.textContent = "");
  let n = document.getElementById("renameOverlay");
  n &&
    (n.classList.add("show"),
    (n.hidden = false),
    (n.style.display = ""),
    setTimeout(() => {
      t && (t.focus(), t.select());
    }, 60));
}

export async function submitRename(e) {
  if ((e && e.preventDefault(), !roomState.session)) return;
  let t = document.getElementById("renameInput"),
    u = document.getElementById("renameErr"),
    n = document.getElementById("renameSubmit"),
    a = document.getElementById("renameOverlay"),
    i = ((t && t.value) || "").trim();
  if (!/^[\u4e00-\u9fa5A-Za-z0-9_]{2,16}$/u.test(i)) {
    u &&
      (u.textContent =
        "\u6635\u79F0\u9700 2~16 \u4F4D\uFF0C\u4EC5\u9650\u4E2D\u6587/\u5B57\u6BCD/\u6570\u5B57/\u4E0B\u5212\u7EBF");
    return;
  }
  (u && (u.textContent = ""), n && (n.disabled = true));
  try {
    let l = await apiRequest("/auth/rename", {
      token: roomState.session.token,
      nick: i,
    });
    ((roomState.session = { ...roomState.session, nick: l.nick }),
      saveSession(roomState.session),
      storage.set("ddz_name", l.nick),
      renderAuthState(),
      a &&
        (a.classList.remove("show"),
        (a.hidden = true),
        (a.style.display = "none")),
      toast(
        l.unchanged
          ? "\u6635\u79F0\u6CA1\u6709\u53D8\u5316"
          : `\u6635\u79F0\u5DF2\u6539\u4E3A\u300C${l.nick}\u300D`,
        "info",
      ));
  } catch (l) {
    u &&
      (u.textContent =
        l.message ||
        "\u6539\u540D\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5");
  } finally {
    n && (n.disabled = false);
  }
}

export async function refreshAccountBeans() {
  if (!roomState.session) {
    ((roomState.beans = null),
      (roomState.stars = null),
      (roomState.rankInfo = null));
    return;
  }
  try {
    let e = await apiRequest("/beans/get", { token: roomState.session.token });
    ((roomState.beans = e.beans),
      (roomState.stars = e.stars),
      (roomState.rankInfo = e.rank || null),
      (roomState.debt = Math.max(0, Number(e.debt) || 0)),
      dom.walletBeans &&
        (dom.walletBeans.title =
          roomState.debt > 0
            ? `\u6B20\u6B3E ${roomState.debt} \u6B22\u4E50\u8C46\uFF1A\u8FD8\u6E05\u524D\u6240\u6709\u65B0\u5F97\u6B22\u4E50\u8C46\u81EA\u52A8\u62B5\u6263`
            : "\u6B22\u4E50\u8C46\u4F59\u989D"),
      roomState.debt > 0 &&
        !roomState._debtWarned &&
        ((roomState._debtWarned = true),
        toast(
          `\u{1FA78} \u4F60\u6709\u4F5C\u5F0A\u6B20\u6B3E ${formatBeans(roomState.debt)}\uFF1A\u8FD8\u6E05\u524D\u6240\u6709\u65B0\u5F97\u6B22\u4E50\u8C46\u81EA\u52A8\u62B5\u6263`,
          "error",
        )));
    // 低于 1000 豆时服务端自动发放救济金（每日 3 次），这里给出提示。
    if (e.relief && e.relief.amount > 0) {
      playSfx("coin");
      toast(
        `💊 欢乐豆不足 1000，已自动发放救济金 ${e.relief.amount} 豆${e.relief.left > 0 ? `（今日还可自动救济 ${e.relief.left} 次）` : "（今日救济次数已用完）"}`,
        "info",
      );
    } else if (e.relief && e.relief.exhausted) {
      let t = todayKey();
      storage.get("ddz_relief_notice") !== t &&
        (storage.set("ddz_relief_notice", t),
        toast(
          "💊 欢乐豆不足 1000，但今日 3 次自动救济已用完，明天再来",
          "warn",
        ));
    }
  } catch {}
  updateMatchButton();
}

export function renderAuthState() {
  let e = !!roomState.session;
  if (e) {
    let u = document.getElementById("loginOverlay");
    u && (u.style.display = "none");
  }
  ((dom.authUser.style.display = e ? "" : "none"),
    dom.btnFriends && (dom.btnFriends.style.display = e ? "" : "none"),
    dom.btnHistory && (dom.btnHistory.style.display = e ? "" : "none"),
    dom.btnSignin && (dom.btnSignin.style.display = e ? "" : "none"),
    dom.beansChip && (dom.beansChip.style.display = e ? "" : "none"),
    e ||
      ((roomState.friendsData = null),
      updateFriendsBadge(),
      dom.friendsOverlay &&
        dom.friendsOverlay.classList.contains("show") &&
        dom.friendsOverlay.classList.remove("show"),
      dom.dmOverlay &&
        dom.dmOverlay.classList.contains("show") &&
        (clearInterval(roomState.dm.timer),
        (roomState.dm.timer = 0),
        dom.dmOverlay.classList.remove("show"))));
  let t = document.getElementById("loginBtn");
  if (
    (t && (t.style.display = e ? "none" : ""),
    (dom.btnLogout.style.display = e ? "" : "none"),
    e)
  ) {
    let u = displayName();
    dom.authName.textContent = u;
    let n = document.getElementById("userAvatar");
    n && (n.textContent = (u || "\u6E38").slice(0, 1));
    let a = document.getElementById("userChip");
    (a &&
      (a.title = `\u6635\u79F0\uFF1A${u}\uFF08\u70B9\u51FB\u4FEE\u6539\uFF09`),
      (dom.walletBeans.textContent =
        roomState.beans == null ? "\u2014" : formatBeans(roomState.beans)));
    let i = todayKey(),
      l = storage.get("ddz_signin") === i;
    ((dom.btnSignin.disabled = !1),
      (dom.btnSignin.title = l
        ? "\u4ECA\u65E5\u5DF2\u7B7E\u5230 \u2713 \u00B7 \u67E5\u770B\u8FDE\u7B7E\u8FDB\u5EA6"
        : "\u8FDE\u7B7E 1~7 \u5929\uFF0C\u5956\u52B1\u9010\u65E5\u52A0\u7801"));
  } else {
    (dom.walletBeans && (dom.walletBeans.textContent = "\u2014"),
      dom.authName && (dom.authName.textContent = "\u6E38\u5BA2"));
    let u = document.getElementById("userAvatar");
    u && (u.textContent = "\u6E38");
    let n = document.getElementById("userChip");
    n && (n.title = "\u70B9\u51FB\u767B\u5F55");
  }
  syncNicknameInputs();
  renderRoomTip();
}

function syncNicknameInputs() {
  let e = defaultNickname().slice(0, 12);
  dom.name && (dom.name.value = e);
  dom.hallJoinName && (dom.hallJoinName.value = e);
  let t = document.getElementById("co-name");
  t && (t.value = e);
}

export function todayKey() {
  return new Date(Date.now() + 8 * 3600 * 1e3).toISOString().slice(0, 10);
}

export var rememberRowEl = document.getElementById("rememberRow");

export function isRememberChecked() {
  return (
    !rememberRowEl || rememberRowEl.getAttribute("aria-checked") !== "false"
  );
}

if (rememberRowEl) {
  let e = () => {
    let t = rememberRowEl.getAttribute("aria-checked") !== "false";
    (rememberRowEl.setAttribute("aria-checked", t ? "false" : "true"),
      rememberRowEl.classList.toggle("is-off", t));
  };
  (rememberRowEl.addEventListener("click", e),
    rememberRowEl.addEventListener("keydown", (t) => {
      (t.key === " " || t.key === "Enter") && (t.preventDefault(), e());
    }));
}

export var authMode = "login";

export function switchAuthTab(e) {
  ((authMode = e),
    dom.tabLogin.classList.toggle("on", e === "login"),
    dom.tabLogin.classList.toggle("active", e === "login"),
    dom.tabLogin.setAttribute("aria-selected", String(e === "login")),
    dom.tabRegister.classList.toggle("on", e === "register"),
    dom.tabRegister.classList.toggle("active", e === "register"),
    dom.tabRegister.setAttribute("aria-selected", String(e === "register")),
    (dom.btnAuth.textContent =
      e === "login" ? "\u767B \u5F55" : "\u6CE8 \u518C"));
  let t = document.getElementById("confirmField"),
    u = document.getElementById("confirmInput");
  (t && (t.style.display = e === "register" ? "" : "none"),
    e !== "register" && u && (u.value = ""));
}

export async function submitAuth() {
  let e = dom.inputUser.value.trim(),
    t = dom.inputPass.value;
  if (!e || !t)
    return toast("\u8BF7\u586B\u5199\u7528\u6237\u540D\u548C\u5BC6\u7801");
  if (authMode === "register") {
    let u = document.getElementById("confirmInput");
    if (u && u.value && u.value !== t)
      return toast(
        "\u4E24\u6B21\u8F93\u5165\u7684\u5BC6\u7801\u4E0D\u4E00\u81F4",
      );
  }
  dom.btnAuth.disabled = true;
  try {
    let u = getDeviceId(),
      n = await computeFingerprint().catch(() => ""),
      a;
    if (authMode === "login")
      a = await apiRequest("/auth/login", { name: e, pass: t, dev: u, fp: n });
    else
      a = await apiRequest("/auth/register", {
        name: e,
        pass: t,
        dev: u,
        fp: n,
      });
    (saveSession({
      token: a.token,
      name: a.name,
      nick: a.nick || a.name,
      remember: isRememberChecked(),
    }),
      (dom.inputPass.value = ""),
      toast(
        authMode === "login"
          ? `\u6B22\u8FCE\u56DE\u6765\uFF0C${a.nick || a.name}`
          : "\u6CE8\u518C\u6210\u529F\uFF0C\u5DF2\u81EA\u52A8\u767B\u5F55",
        "info",
      ),
      await refreshAccountBeans(),
      renderAuthState());
  } catch (u) {
    toast((u && u.message) || "\u8BF7\u6C42\u5931\u8D25");
  } finally {
    dom.btnAuth.disabled = false;
  }
}

export async function logout() {
  if (roomState.session)
    try {
      await apiRequest("/auth/logout", { token: roomState.session.token });
    } catch {}
  saveSession(null);
  try {
    for (let e of Object.keys(localStorage))
      (e.startsWith("ddz_token_") || e.startsWith("ddz_casual_")) &&
        localStorage.removeItem(e);
  } catch {}
  ((roomState.beans = null),
    (roomState.stars = null),
    (roomState.rankInfo = null),
    (roomState.friendsData = null),
    (roomState.myRoom = null),
    (roomState.inviteSeen = {}),
    updateFriendsBadge(),
    renderAuthState(),
    toast("\u5DF2\u9000\u51FA\u767B\u5F55", "info"));
}

export async function claimSignin() {
  if (!roomState.session)
    return toast(
      "\u767B\u5F55\u540E\u624D\u80FD\u7B7E\u5230\u9886\u8C46",
      "warn",
    );
  dom.btnSignin.disabled = true;
  try {
    let e = await apiRequest("/beans/signin", {
      token: roomState.session.token,
    });
    ((roomState.beans = e.beans),
      storage.set("ddz_signin", todayKey()),
      playSfx("coin"),
      toast(
        `\u7B7E\u5230\u6210\u529F\uFF0C\u83B7\u5F97 ${e.amount} \u6B22\u4E50\u8C46${e.streak > 1 ? `\uFF08\u8FDE\u7EED\u7B2C ${e.streak} \u5929\uFF09` : ""}`,
        "info",
      ),
      renderAuthState());
  } catch (e) {
    if (/已经签到/.test(e.message)) {
      storage.set("ddz_signin", todayKey());
      dom.btnSignin.disabled = false;
      dom.btnSignin.title =
        "\u4ECA\u65E5\u5DF2\u7B7E\u5230 \u2713 \u00B7 \u67E5\u770B\u8FDE\u7B7E\u8FDB\u5EA6";
      toast(e.message, "info");
    } else {
      dom.btnSignin.disabled = false;
      toast(e.message);
    }
  }
}
