/*
 * net.js — 网络策略模块（唯一出口）
 *
 * 职责边界：
 *   1. 决定走直连还是本地代理（helper）
 *   2. 错误分类：网络错误（可降级）vs 业务错误（不降级）
 *   3. 提供探测 / 审计 / 统计
 *
 * 不负责：XHR 的具体实现。传输层由 api.js 注入（transport），
 * 这样取消、超时、responseType 等既有行为完全不变。
 *
 * 依赖：无（diag 通过 setLogger 可选注入）
 * 加载顺序：net.js 必须在 api.js 之前
 */

var NET = (function () {
  var HELPER_BASE = "http://127.0.0.1:18765";
  var PROXY_PATH = "/proxy?url=";

  var transport = null;      // (opts) => Promise<{status, response}>  —— 由 api.js 注入
  var logger = null;         // (msg) => void

  var state = {
    strategy: "direct",      // direct | helper
    probed: false,
    stats: { direct: 0, helper: 0, failed: 0, downgraded: 0 },
  };

  /* ── 注入 ───────────────────────────────────────────── */

  function attach(t) {
    if (typeof t !== "function") throw new Error("NET.attach 需要一个 transport 函数");
    transport = t;
  }

  function setLogger(fn) {
    logger = (typeof fn === "function") ? fn : null;
  }

  function log(msg) {
    if (logger) { try { logger(msg); } catch (e) { /* ignore */ } }
  }

  function requireTransport() {
    if (!transport) throw new Error("NET 未初始化：请先调用 NET.attach(rawXHR)");
    return transport;
  }

  /* ── 判定 ───────────────────────────────────────────── */

  /* 只有「连不上」才可降级。401/404/429 等业务错误绝不降级，
     否则会把鉴权失败误诊成网络问题。 */
  function isNetworkError(e) {
    if (!e) return false;
    if (e.canceled) return false;
    var m = String(e.message || e);
    return /网络错误|NetworkError|Failed to fetch|ECONNREFUSED|ERR_NETWORK|超时|timed out/i.test(m);
  }

  /* helper 健康响应：解析 JSON，不依赖序列化空格格式 */
  function healthy(raw) {
    var t = String(raw || "");
    try { return JSON.parse(t).ok === true; } catch (e) { /* 继续 */ }
    return /"ok"\s*:\s*true/.test(t);
  }

  /* ── 直连（不改写 URL）─────────────────────────────── */

  function direct(opts) {
    return requireTransport()(opts);
  }

  /* ── 代理探测（只探一次）────────────────────────────── */

  function probe() {
    if (state.probed) return Promise.resolve(state.strategy === "helper");
    state.probed = true;
    return direct({
      method: "GET", url: HELPER_BASE + "/health", timeout: 1500,
    }).then(function (r) {
      if (r.status === 200 && healthy(r.response)) {
        state.strategy = "helper";
        log("网络策略: helper（本地代理可用）");
        return true;
      }
      log("网络策略: direct");
      return false;
    }).catch(function () {
      log("网络策略: direct");
      return false;
    });
  }

  /* ── 强制切换（自检里可以让用户手动指定）──────────── */

  function useHelper(on) {
    state.strategy = on ? "helper" : "direct";
    state.probed = true;
    return state.strategy;
  }

  function reset() {
    state.strategy = "direct";
    state.probed = false;
  }

  /* ── 统一请求入口 ───────────────────────────────────── */

  function toProxy(url) {
    return HELPER_BASE + PROXY_PATH + encodeURIComponent(url);
  }

  function request(opts) {
    if (state.strategy === "helper") {
      state.stats.helper++;
      return direct(Object.assign({}, opts, { url: toProxy(opts.url) }));
    }
    return direct(opts).then(function (r) {
      state.stats.direct++;
      return r;
    }).catch(function (e) {
      if (!isNetworkError(e)) {
        state.stats.failed++;
        throw e;
      }
      return probe().then(function (ok) {
        if (!ok) {
          state.stats.failed++;
          throw e;
        }
        state.stats.downgraded++;
        return request(opts);
      });
    });
  }

  /* ── 审计：查 helper 记录过的目标 ──────────────────── */

  function seen() {
    return direct({ method: "GET", url: HELPER_BASE + "/seen", timeout: 2000 })
      .then(function (r) {
        try { return JSON.parse(String(r.response)); } catch (e) { return null; }
      })
      .catch(function () { return null; });
  }

  function allowlist() {
    return direct({ method: "GET", url: HELPER_BASE + "/allowlist", timeout: 2000 })
      .then(function (r) {
        try { return JSON.parse(String(r.response)); } catch (e) { return null; }
      })
      .catch(function () { return null; });
  }

  /* ── 自述 ───────────────────────────────────────────── */

  function info() {
    return {
      strategy: state.strategy,
      probed: state.probed,
      helper: HELPER_BASE,
      stats: { direct: state.stats.direct, helper: state.stats.helper,
               failed: state.stats.failed, downgraded: state.stats.downgraded },
    };
  }

  return {
    attach: attach,
    setLogger: setLogger,
    isNetworkError: isNetworkError,
    healthy: healthy,
    direct: direct,
    probe: probe,
    request: request,
    useHelper: useHelper,
    reset: reset,
    seen: seen,
    allowlist: allowlist,
    info: info,
    get strategy() { return state.strategy; },
  };
})();
