/**
 * 启动门禁（独立入口，构建为 /captcha-gate.js，不打包进 app.js）：
 * 1) 在加载面中运行 Cap 人机验证，实时更新百分比与进度条；
 * 2) 将 token 提交 POST /api/captcha/verify 做服务端校验；
 * 3) 校验通过后才动态加载 /app.js 启动应用；失败展示原因与重试按钮。
 */

const DEFAULT_APP_SRC = "/app.js";
const DEFAULT_CAP_ENDPOINT = "https://cap.zhuyanyu.dpdns.org/47be8fcbf1/";
const DEFAULT_VERIFY_URL = "/api/captcha/verify";
const WIDGET_SCRIPT = "/vendor/cap/widget-0.1.69.js";
const VERIFY_TIMEOUT_MS = 15000;
const SOLVE_TIMEOUT_MS = 120000;
const LEAVE_DELAY_MS = 420;

const gate = document.getElementById("captchaGate");
if (gate) {
  const refs = {
    fill: document.getElementById("captchaGateFill"),
    bar: document.getElementById("captchaGateBar"),
    percent: document.getElementById("captchaGatePercent"),
    status: document.getElementById("captchaGateStatus"),
    errorBox: document.getElementById("captchaGateError"),
    errorText: document.getElementById("captchaGateErrText"),
    retry: document.getElementById("captchaGateRetry"),
  };

  const capEndpoint = ensureTrailingSlash(gate.getAttribute("data-cap-endpoint") || DEFAULT_CAP_ENDPOINT);
  const verifyUrl = gate.getAttribute("data-verify-url") || DEFAULT_VERIFY_URL;
  const appSrc = gate.getAttribute("data-app-src") || DEFAULT_APP_SRC;

  let attempt = 0;
  let phase = "captcha";
  let capInstance = null;
  let widgetLoadPromise = null;
  let appLoadPromise = null;
  let appLoaded = false;
  let watchdogTimer = null;

  function ensureTrailingSlash(value) {
    return value.endsWith("/") ? value : value + "/";
  }

  function clampPercent(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function setProgress(percent, text) {
    const value = clampPercent(percent);
    if (refs.fill) refs.fill.style.width = value + "%";
    if (refs.percent) refs.percent.textContent = value + "%";
    if (refs.bar) refs.bar.setAttribute("aria-valuenow", String(value));
    if (typeof text === "string" && refs.status) refs.status.textContent = text;
  }

  function setStatus(text) {
    if (refs.status) refs.status.textContent = text;
  }

  function setBusy(busy) {
    gate.setAttribute("aria-busy", busy ? "true" : "false");
  }

  function clearError() {
    if (refs.errorBox) refs.errorBox.hidden = true;
    if (refs.retry) refs.retry.disabled = true;
  }

  function showError(message) {
    clearWatchdog();
    if (refs.errorText) refs.errorText.textContent = message;
    if (refs.errorBox) refs.errorBox.hidden = false;
    if (refs.retry) {
      refs.retry.disabled = false;
      refs.retry.textContent = phase === "app" ? "重试加载" : "重试验证";
      try {
        refs.retry.focus({ preventScroll: true });
      } catch {}
    }
    setBusy(false);
  }

  function clearWatchdog() {
    if (watchdogTimer) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  }

  function cleanupCap() {
    if (!capInstance) return;
    try {
      const el = capInstance.widget;
      if (el && typeof el.remove === "function") el.remove();
    } catch {}
    capInstance = null;
  }

  function readDeviceId() {
    try {
      const value = localStorage.getItem("ddz_dev");
      return value && /^[0-9a-f]{16,64}$/.test(value) ? value : "";
    } catch {
      return "";
    }
  }

  function loadWidgetScript() {
    if (typeof window.Cap === "function") return Promise.resolve();
    if (widgetLoadPromise) return widgetLoadPromise;
    widgetLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = WIDGET_SCRIPT;
      script.async = true;
      script.dataset.capWidgetLoader = "1";
      script.onload = () => {
        widgetLoadPromise = null;
        if (typeof window.Cap === "function") resolve();
        else reject(Object.assign(new Error("Cap widget 未正确加载"), { code: "CAP_WIDGET_LOAD" }));
      };
      script.onerror = () => {
        widgetLoadPromise = null;
        script.remove();
        reject(Object.assign(new Error("Cap widget 加载失败"), { code: "CAP_WIDGET_LOAD" }));
      };
      document.head.appendChild(script);
    });
    return widgetLoadPromise;
  }

  async function verifyOnServer(token) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);
    const payload = { token };
    const dev = readDeviceId();
    if (dev) payload.dev = dev;
    try {
      const res = await fetch(verifyUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "same-origin",
        signal: controller.signal,
      });
      let data = {};
      try {
        data = await res.json();
      } catch {}
      if (!res.ok || !data || data.ok !== true) {
        const err = new Error((data && data.error) || "服务端校验失败");
        err.code = (data && data.code) || (res.status === 429 ? "CAP_RATE_LIMITED" : "CAP_REJECTED");
        err.status = res.status;
        throw err;
      }
      return data;
    } catch (err) {
      if (err && err.name === "AbortError") {
        throw Object.assign(new Error("校验超时，请重试"), { code: "TIMEOUT" });
      }
      if (err && err.code) throw err;
      throw Object.assign(new Error("无法连接校验服务，请检查网络后重试"), { code: "NETWORK" });
    } finally {
      clearTimeout(timer);
    }
  }

  function describeError(err) {
    const code = err && err.code ? String(err.code) : "";
    const messages = {
      CAP_WIDGET_LOAD: "验证组件加载失败，请检查网络后重试",
      CAP_NOT_CONFIGURED: "人机验证服务暂不可用，请稍后重试",
      CAP_CONFIG: "人机验证服务暂不可用，请稍后重试",
      CAP_UPSTREAM: "验证服务暂时不可用，请稍后重试",
      CAP_RATE_LIMITED: "验证请求过于频繁，请稍后重试",
      CAP_REJECTED: "人机验证未通过，请重新验证",
      CAP_TOKEN_MISSING: "未获取到验证结果，请重试",
      CAP_INVALID: "人机验证未通过，请重新验证",
      TIMEOUT: "验证超时，请重试",
      NETWORK: "网络异常，请检查网络后重试",
      APP_LOAD: "应用加载失败，请重试",
      missing_endpoint: "验证服务不可用，请稍后重试",
      network_error: "验证服务连接失败，请检查网络后重试",
      challenge_unsupported: "当前浏览器不支持该人机验证，请更换浏览器",
      solve_failed: "验证未能完成，请重试",
      invalid_solution: "验证已失效，请重新验证",
      expired: "验证已过期，请重新验证",
    };
    if (messages[code]) return messages[code];
    if (err && typeof err.message === "string" && /[\u4e00-\u9fff]/.test(err.message)) {
      return err.message.slice(0, 120);
    }
    return "验证失败，请重试";
  }

  function ensureAppScript() {
    if (appLoaded) return Promise.resolve();
    if (appLoadPromise) return appLoadPromise;
    appLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.type = "module";
      script.id = "pc-app-script";
      script.src = appSrc;
      script.onload = () => {
        appLoaded = true;
        resolve();
      };
      script.onerror = () => {
        script.remove();
        appLoadPromise = null;
        reject(Object.assign(new Error("应用脚本加载失败"), { code: "APP_LOAD" }));
      };
      document.body.appendChild(script);
    });
    return appLoadPromise;
  }

  function finishGate() {
    cleanupCap();
    clearWatchdog();
    setBusy(false);
    gate.classList.add("is-leaving");
    gate.setAttribute("aria-hidden", "true");
    if (refs.retry) refs.retry.disabled = true;
    setTimeout(() => {
      if (gate.parentNode) gate.parentNode.removeChild(gate);
    }, LEAVE_DELAY_MS);
  }

  async function startApp(id) {
    phase = "app";
    setProgress(100, "正在进入牌桌…");
    setBusy(true);
    clearError();
    try {
      await ensureAppScript();
      if (id !== attempt) return;
      finishGate();
    } catch (err) {
      if (id !== attempt) return;
      setStatus("应用加载失败");
      showError(describeError(err));
    }
  }

  async function runVerification() {
    const id = ++attempt;
    phase = "captcha";
    clearWatchdog();
    cleanupCap();
    clearError();
    setBusy(true);
    setProgress(0, "正在加载人机验证…");
    try {
      await loadWidgetScript();
      if (id !== attempt) return;

      setStatus("正在获取验证题目…");
      const cap = new window.Cap({ apiEndpoint: capEndpoint });
      capInstance = cap;

      let serverChecking = false;
      cap.addEventListener("progress", (event) => {
        if (id !== attempt || serverChecking) return;
        const progress = clampPercent(event && event.detail ? event.detail.progress : 0);
        setProgress(progress, progress >= 100 ? "正在完成验证…" : `正在进行人机验证 ${progress}%`);
      });

      const timer = setTimeout(() => {
        if (id !== attempt) return;
        attempt++;
        cleanupCap();
        setStatus("验证超时");
        showError("验证耗时过长，请重试");
      }, SOLVE_TIMEOUT_MS);
      watchdogTimer = timer;

      let result;
      try {
        result = await cap.solve();
      } finally {
        if (watchdogTimer === timer) clearWatchdog();
      }
      if (id !== attempt) return;

      const token = result && typeof result.token === "string" ? result.token.trim() : "";
      if (!token) {
        throw Object.assign(new Error("未获取到验证结果"), { code: "CAP_TOKEN_MISSING" });
      }

      serverChecking = true;
      setProgress(100, "正在校验验证结果…");
      await verifyOnServer(token);
      if (id !== attempt) return;

      cleanupCap();
      setProgress(100, "验证通过，正在进入…");
      await startApp(id);
    } catch (err) {
      if (id !== attempt) return;
      cleanupCap();
      console.error("[captcha-gate]", (err && err.code) || "error", (err && err.message) || err);
      setStatus("验证未通过");
      showError(describeError(err));
    }
  }

  if (refs.retry) {
    refs.retry.addEventListener("click", () => {
      if (refs.retry.disabled) return;
      if (phase === "app") {
        const id = ++attempt;
        startApp(id);
      } else {
        runVerification();
      }
    });
  }

  runVerification();
}
