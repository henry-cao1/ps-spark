/*
 * selfcheck.js — 环境自检向导
 *
 * 目的：装完插件最常见的失败不是「功能不会用」，而是「不知道缺什么」——
 * PS 版本低、Key 没填、ComfyUI 没起、模型文件不在。这里把能自动判定的项
 * 一次查完，逐条给「通过 / 注意 / 失败 / 可忽略」和一条可执行动作。
 *
 * 触发：
 *   1) 首次启动 / 升级后首次启动（按 BRAND.version 记一次，看过就不再弹）；
 *   2) 设置页「环境自检」或右上角提示点开。
 *
 * 不做：自动下载模型、自动改用户环境。所有探测都是只读请求（Key 用 __key_test__ 零成本验证）。
 */

const SELFCHECK = {
  open: false,
  running: false,
  items: [],
  at: 0,
  auto: false
};

const SC_MIN_PS = "24.4";
const SC_SEEN_KEY = "psspark.selfcheck.v";

/* ---------------- 版本比较 ---------------- */

function scVerParts(v) {
  return String(v || "").split(/[.\s-]/).slice(0, 3).map(function (x) {
    const n = parseInt(x, 10);
    return isNaN(n) ? 0 : n;
  });
}

function scVerAtLeast(v, min) {
  const a = scVerParts(v), b = scVerParts(min);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return true;
}

/* ---------------- 检查项 ---------------- */

function scItem(id, label, status, detail, fix) {
  return { id: id, label: label, status: status, detail: detail || "", fix: fix || null };
}

function scErrText(e) {
  return String((e && e.message) || e || t("未知错误")).slice(0, 160);
}

/* 宿主版本：不同 PS/UXP 组合下 app.version 可能为空，按可靠性依次回退。
 * uxp.host.version 是官方给的宿主版本，比 app.version 稳。 */
function scHostVersion() {
  let v = "";
  try { if (app && app.version) v = String(app.version); } catch (e) { /* ignore */ }
  if (!v) {
    try {
      const uxp = require("uxp");
      if (uxp && uxp.host && uxp.host.version) v = String(uxp.host.version);
    } catch (e2) { /* ignore */ }
  }
  if (!v) {
    try {
      const ps = require("photoshop");
      if (ps && ps.app && ps.app.version) v = String(ps.app.version);
    } catch (e3) { /* ignore */ }
  }
  if (!v) {
    /* 最后回退：UXP 的 UA 里带 Photoshop/25.0.0 */
    try {
      const ua = String(navigator.userAgent || "");
      const m = ua.match(/Photoshop\/([0-9][0-9.]*)/i);
      if (m) v = m[1];
    } catch (e4) { /* ignore */ }
  }
  return v.trim();
}

/* 宿主名 / 平台，用于诊断包 */
function scHostInfo() {
  let name = "Photoshop", plat = "";
  try {
    const uxp = require("uxp");
    if (uxp && uxp.host && uxp.host.name) name = String(uxp.host.name);
  } catch (e) { /* ignore */ }
  try {
    const osMod = require("os");
    if (osMod && typeof osMod.platform === "function") plat = String(osMod.platform());
  } catch (e2) { /* ignore */ }
  if (!plat) plat = IS_UXP ? "uxp" : "browser";
  return { name: name, platform: plat };
}

/* 1) Photoshop 版本 / 面板环境 */
function scCheckPs() {
  if (!IS_UXP) {
    return scItem("ps", "Photoshop 版本", "skip",
      t("浏览器预览环境，装到 PS 面板后会检查"));
  }
  const v = scHostVersion();
  if (!v) {
    return scItem("ps", "Photoshop 版本", "warn",
      t("读不到版本号（面板能加载说明 ≥ {min}，可忽略）；如要核对，看菜单 帮助 ▸ 系统信息", { min: SC_MIN_PS }));
  }
  if (scVerAtLeast(v, SC_MIN_PS)) {
    return scItem("ps", "Photoshop 版本", "ok",
      t("Photoshop {v}（要求 ≥ {min}）", { v: v, min: SC_MIN_PS }));
  }
  return scItem("ps", "Photoshop 版本", "fail",
    t("Photoshop {v} 低于 {min}，插件无法运行；请升级 Photoshop", { v: v, min: SC_MIN_PS }),
    { text: "查看要求", action: "ps" });
}

/* 2) 图像服务地址 + API Key（零成本探测，不产生生成费用） */
async function scCheckImage() {
  let key = "";
  try { key = await getImageKey(); } catch (e) { key = ""; }
  if (!key) {
    return scItem("image", "图像服务 API Key", "fail",
      t("未填写。没有 Key 只能使用本机 ComfyUI"),
      { text: "去填写", section: "secImage" });
  }
  const base = ((typeof currentImgBaseUrl === "function") ? currentImgBaseUrl() : "") ||
    ((typeof getImageService === "function") ? getImageService().baseUrl : "");
  if (!base) {
    return scItem("image", "图像服务 API Key", "fail",
      t("Key 已保存，但服务地址为空"),
      { text: "去设置", section: "secImage" });
  }
  const t0 = Date.now();
  try {
    const res = await xhrRequest({
      method: "POST",
      url: base + "/v1/images/generations",
      headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "__key_test__", prompt: "ping", size: "1024x1024" }),
      timeout: 20000
    });
    const text = (typeof res.response === "string") ? res.response : "";
    const lower = text.toLowerCase();
    const ms = Date.now() - t0;
    if (res.status === 200) {
      return scItem("image", "图像服务 API Key", "ok",
        t("连接正常 · {base} · {ms}ms", { base: base, ms: ms }));
    }
    if (res.status === 401 || res.status === 403 ||
      lower.indexOf("apikey") >= 0 || lower.indexOf("api key") >= 0 || lower.indexOf("unauthorized") >= 0) {
      return scItem("image", "图像服务 API Key", "fail",
        t("Key 无效（HTTP {status}）· 到后台核对 Key 或切换节点", { status: res.status }),
        { text: "去设置", section: "secImage" });
    }
    /* 非鉴权类 4xx（参数校验）说明网关已认这个 Key */
    return scItem("image", "图像服务 API Key", "ok",
      t("Key 可用（鉴权已通过，HTTP {status} 为参数类响应）· {ms}ms", { status: res.status, ms: ms }));
  } catch (e) {
    return scItem("image", "图像服务 API Key", "fail",
      t("连不上 {base}：{err}（检查网络 / 代理 / 节点地址）", { base: base, err: scErrText(e) }),
      { text: "去设置", section: "secImage" });
  }
}

/* 3) 文本服务（可选）：拆图蓝图与提示词助手依赖 */
async function scCheckText() {
  let key = "";
  try { key = await getTextKey(); } catch (e) { key = ""; }
  if (!key) {
    return scItem("text", "文本服务（可选）", "warn",
      t("未配置：拆图蓝图、提示词助手、一句话定位不可用；只做生成/编辑可以忽略"),
      { text: "去配置", section: "secText" });
  }
  return scItem("text", "文本服务（可选）", "ok",
    App.hasTextKey === false ? t("已配置（未验证）") : t("已配置"));
}

/* 4) 本地 ComfyUI：连通性 + 每个预设缺什么（没配就跳过，不算失败） */
async function scCheckComfy() {
  const list = (typeof getComfyPresets === "function") ? getComfyPresets() : [];
  const used = list.filter(function (p) { return String(p && p.workflow || "").trim(); });
  if (!used.length) {
    return scItem("comfy", "本地 ComfyUI（可选）", "skip",
      t("未配置本地模型：不影响云端功能，需要本机出图时再配"),
      { text: "去配置", section: "secComfy" });
  }
  const offline = [], missing = [], ok = [];
  for (let i = 0; i < used.length; i++) {
    const p = used[i];
    const urls = (typeof comfyPresetUrls === "function") ? comfyPresetUrls(p) : [p.url];
    let online = false;
    for (let k = 0; k < urls.length && !online; k++) {
      let ping = null;
      try { ping = await comfyProbe(urls[k]); } catch (e) { ping = { ok: false }; }
      if (!ping || !ping.ok) continue;
      online = true;
      try {
        const r = await comfyCheckPreset(p, urls[k]);
        if ((r.files && r.files.length) || (r.classes && r.classes.length)) {
          const items = (r.classes || []).concat((r.files || []).map(function (f) {
            return t("模型 {f}", { f: f });
          })).slice(0, 2);
          missing.push(t("{name}（缺 {items}）", { name: p.name, items: items.join(t("、")) }));
        } else {
          ok.push(p.name);
        }
      } catch (e2) {
        ok.push(p.name);
      }
    }
    if (!online) offline.push(p.name);
  }
  if (offline.length) {
    return scItem("comfy", "本地 ComfyUI（可选）", "fail",
      t("连不上：{names}{more}（先启动 ComfyUI，或核对地址 127.0.0.1 / 局域网 IP）", {
        names: offline.slice(0, 3).join(t("、")),
        more: offline.length > 3 ? t(" 等 {n} 个预设", { n: offline.length }) : ""
      }),
      { text: "去检查", section: "secComfy" });
  }
  if (missing.length) {
    return scItem("comfy", "本地 ComfyUI（可选）", "fail",
      t("{list} · 点「适配本机模型」或补模型/节点", { list: missing.join(t("；")) }),
      { text: "去适配", section: "secComfy" });
  }
  return scItem("comfy", "本地 ComfyUI（可选）", "ok",
    t("在线并可跑：{names}{more}", {
      names: ok.slice(0, 3).join(t("、")),
      more: ok.length > 3 ? t(" 等 {n} 个预设", { n: ok.length }) : ""
    }));
}

/* 6) 网络通道：区分「被防火墙拦」和「服务端问题」
   屏蔽 Adobe 联网的用户里，PS 进程可能被整段阻断，
   这时所有服务检测都会失败，但原因不是服务挂了——这一项专门把话说清楚。 */
async function scCheckNetwork() {
  const base = (typeof getBaseUrl === "function") ? getBaseUrl() : "";
  if (!base) return scItem("network", "网络通道", "skip", t("未配置服务地址，跳过"));

  const t0 = Date.now();
  let direct = { ok: false, ms: 0, err: null };
  try {
    /* 只求「有没有 HTTP 响应」：4xx/5xx 都说明网络是通的 */
    await NET.direct({ method: "GET", url: String(base).replace(/\/+$/, "") + "/", timeout: 6000 });
    direct = { ok: true, ms: Date.now() - t0 };
  } catch (e) {
    direct = { ok: false, ms: Date.now() - t0, err: e };
  }

  /* helper 探测：先 XHR，失败再用 fetch 兜底。
     UXP 的 XHR 对 plugin:// 源访问 http 回环有已知限制，fetch 通常更宽松。 */
  let helper = false, helperErr = "";
  const HEALTH = "http://127.0.0.1:18765/health";
  try {
    const r = await NET.direct({ method: "GET", url: HEALTH, timeout: 1500 });
    helper = (r.status === 200 && NET.healthy(r.response));
    if (!helper) helperErr = "XHR HTTP " + r.status;
  } catch (e) {
    helperErr = "XHR: " + String((e && e.message) || e);
    try {
      const r2 = await fetch(HEALTH, { method: "GET" });
      const t2 = await r2.text();
      if (r2.status === 200 && NET.healthy(t2)) {
        helper = true; helperErr = "";
      } else {
        helperErr += " | fetch HTTP " + r2.status;
      }
    } catch (e3) {
      helperErr += " | fetch: " + String((e3 && e3.message) || e3);
    }
  }
  if (direct.ok) {
    return scItem("network", "网络通道", "ok",
      t("直连正常（{ms}ms）{helper}", {
        ms: direct.ms,
        helper: helper ? t(" · 另检测到本地代理") : ""
      }));
  }
  if (helper) {
    return scItem("network", "网络通道", "warn", t("直连被阻断"));
  }
  return scItem("network", "网络通道", "fail", t("直连被阻断"),
    { text: "去设置", section: "secImage" });
}

/* 5) 历史目录可写（换个目录/没权限时，结果无法归档） */
async function scCheckStorage() {
  if (!IS_UXP || !fs) {
    return scItem("storage", "历史目录", "skip",
      t("浏览器预览环境，装到 PS 面板后会检查"));
  }
  try {
    const root = await storeResolveRoot();
    if (!root) return scItem("storage", "历史目录", "warn",
      t("未初始化（不影响生成，结果只留在图层）"));
    const name = ".psspark-write-test";
    let f = null;
    try { f = await root.getEntry(name); } catch (e) { f = null; }
    if (!f) f = await root.createFile(name, { overwrite: true });
    await f.write("ok", { format: formats.utf8 });
    try { await f.delete(); } catch (e2) { /* 删不掉不影响结论 */ }
    return scItem("storage", "历史目录", "ok",
      t("可写：{path}", { path: (root.nativePath || root.name || "") }));
  } catch (e) {
    return scItem("storage", "历史目录", "fail",
      t("不可写：{err}（在设置 ▸ 历史记录里换一个目录）", { err: scErrText(e) }),
      { text: "去设置", section: "secHistory" });
  }
}

/* ---------------- 运行与渲染 ---------------- */

async function runSelfCheck() {
  if (SELFCHECK.running) return SELFCHECK.items;
  SELFCHECK.running = true;
  SELFCHECK.items = [];
  SELFCHECK.at = Date.now();
  scRender();

  const add = function (it) {
    SELFCHECK.items = SELFCHECK.items.concat([it]);
    scRender();
    return it;
  };

  try {
    add(scCheckPs());
    add(await scCheckNetwork());
    add(await scCheckImage());
    add(await scCheckText());
    add(await scCheckComfy());
    add(await scCheckStorage());
  } catch (e) {
    add(scItem("internal", t("自检本身出错"), "warn", scErrText(e)));
  } finally {
    SELFCHECK.running = false;
    scRender();
    diag("selfcheck: " + SELFCHECK.items.map(function (i) { return i.id + "=" + i.status; }).join(" "));
  }
  return SELFCHECK.items;
}

function scStatusLabel(s) {
  if (s === "ok") return t("通过");
  if (s === "warn") return t("注意");
  if (s === "fail") return t("失败");
  return t("可忽略");
}

function scRender() {
  const host = $("scList");
  if (!host) return;
  host.innerHTML = "";

  const items = SELFCHECK.items || [];
  if (!items.length) {
    host.appendChild(el("div", "sc-empty",
      SELFCHECK.running ? t("检测中…") : t("点「重新检测」开始")));
  }
  items.forEach(function (it) {
    const row = el("div", "sc-row " + it.status);
    row.appendChild(el("span", "sc-dot"));
    const main = el("div", "sc-main");
    const head = el("div", "sc-head");
    head.appendChild(el("span", "sc-label", it.label));
    head.appendChild(el("span", "sc-badge", scStatusLabel(it.status)));
    main.appendChild(head);
    if (it.detail) main.appendChild(el("div", "sc-detail", it.detail));
    row.appendChild(main);
    if (it.fix && it.fix.section) {
      const b = el("button", "sc-fix", it.fix.text || t("去处理"));
      b.type = "button";
      b.addEventListener("click", function () {
        closeSelfCheck();
        openSettings(it.fix.section);
      });
      row.appendChild(b);
    } else if (it.fix && it.fix.action === "ps") {
      row.appendChild(el("span", "sc-fix sc-fix-note", t("需升级 Photoshop")));
    }
    host.appendChild(row);
  });

  const sum = $("scSummary");
  if (sum) {
    if (SELFCHECK.running) {
      sum.textContent = t("检测中…（网络项可能需要几秒）");
      sum.className = "status-line";
    } else if (items.length) {
      const bad = items.filter(function (i) { return i.status === "fail"; }).length;
      const warn = items.filter(function (i) { return i.status === "warn"; }).length;
      const ok = items.filter(function (i) { return i.status === "ok"; }).length;
      sum.textContent = bad
        ? t("有 {bad} 项没通过{rest}；按每行右侧的按钮处理", {
            bad: bad,
            rest: warn ? t("，{warn} 项待确认", { warn: warn }) : ""
          })
        : (warn
            ? t("基础功能可用，{warn} 项可选未配置", { warn: warn })
            : t("全部通过（{ok} 项）", { ok: ok }));
      sum.className = "status-line " + (bad ? "err" : (warn ? "" : "ok"));
    } else {
      sum.textContent = "";
      sum.className = "status-line";
    }
  }
}

function openSelfCheck(opts) {
  const ov = $("selfcheckOverlay");
  if (!ov) return;
  SELFCHECK.open = true;
  SELFCHECK.auto = !!(opts && opts.auto);
  ov.classList.remove("hidden");
  try { document.body.classList.add("selfcheck-open"); } catch (e) { /* ignore */ }
  SELFCHECK.items = [];
  scRender();
  runSelfCheck();
}

function closeSelfCheck() {
  const ov = $("selfcheckOverlay");
  if (ov) ov.classList.add("hidden");
  SELFCHECK.open = false;
  try { document.body.classList.remove("selfcheck-open"); } catch (e) { /* ignore */ }
  try { localStorage.setItem(SC_SEEN_KEY, (typeof BRAND !== "undefined" && BRAND.version) || "1"); } catch (e2) { /* ignore */ }
}

/* 首次/升级后自动弹一次；读不到宿主版本时不弹（预览环境） */
function scMaybeAuto() {
  if (!IS_UXP) return;
  if (!scHostVersion()) return;
  let seen = "";
  try { seen = localStorage.getItem(SC_SEEN_KEY) || ""; } catch (e2) { seen = ""; }
  const ver = (typeof BRAND !== "undefined" && BRAND.version) ? BRAND.version : "1";
  if (seen === ver) return;
  setTimeout(function () { openSelfCheck({ auto: true }); }, 600);
}

/* 诊断包：版本 / 环境 / 配置摘要 / 最近日志；不含 Key，路径里的用户名做脱敏 */
function scDiagText() {
  const line = function (k, v) { return t("{k}：{v}", { k: k, v: v }); };
  const out = [];
  out.push(t("PS Spark 诊断包 {time}", { time: new Date().toISOString() }));
  out.push(line(t("版本"), (typeof BRAND !== "undefined" ? BRAND.version : "?")));
  out.push(line(t("环境"), (function () {
    const hi = scHostInfo();
    return hi.platform + " · " + hi.name + " " + (scHostVersion() || "?");
  })()));
  out.push(line(t("语言"), (typeof i18nLang === "function") ? i18nLang() : "?"));
  out.push(line(t("图像服务"), (function () {
    try { return currentImgBaseUrl() || getImageService().baseUrl || t("未配置"); } catch (e) { return "?"; }
  })()));
  out.push(line(t("图像 Key"), (typeof App !== "undefined" && App.hasImageKey) ? t("已配置") : t("未配置")));
  out.push(line(t("文本服务"), (typeof App !== "undefined" && App.hasTextKey) ? t("已配置") : t("未配置")));
  out.push(line(t("本地预设"), (typeof getComfyPresets === "function") ? t("{n} 个", { n: getComfyPresets().length }) : "?"));
  out.push("");
  out.push(t("自检结果："));
  (SELFCHECK.items || []).forEach(function (it) {
    out.push("  [" + scStatusLabel(it.status) + "] " + it.label + " — " + it.detail);
  });
  out.push("");
  out.push(t("最近日志："));
  const buf = (typeof diagBuffer !== "undefined" && diagBuffer) ? diagBuffer.slice(-60) : [];
  buf.forEach(function (l) { out.push("  " + l); });
  let text = out.join("\n");
  /* 脱敏：路径里的用户名 / 形似 Key 的串 */
  text = text.replace(/\/(Users|home)\/[^/\s]+/g, "/$1/<user>");
  text = text.replace(/C:\\\\Users\\\\[^\\\s]+/g, "C:\\\\Users\\\\<user>");
  text = text.replace(/\b[A-Za-z0-9_-]{20,}\b/g, function (m) {
    return /^[A-Za-z0-9_-]{20,}$/.test(m) ? (m.slice(0, 4) + "…" + m.slice(-3)) : m;
  });
  return text;
}

async function scCopyDiag() {
  const text = scDiagText();
  try {
    const clip = (typeof navigator !== "undefined") ? navigator.clipboard : null;
    if (clip && typeof clip.setContent === "function") {
      await clip.setContent({ "text/plain": text });
    } else if (clip && typeof clip.writeText === "function") {
      await clip.writeText(text);
    } else {
      throw new Error(t("当前环境不支持写剪贴板"));
    }
    setStatusEl("scSummary", t("诊断信息已复制（不含 Key，可直接发给反馈邮箱）"), "ok");
  } catch (e) {
    /* 剪贴板不可用时退到保存文件 */
    try {
      const f = await fs.getFileForSaving("psspark-diagnose.txt", { types: ["txt"] });
      if (!f) return;
      await f.write(text, { format: formats.utf8 });
      setStatusEl("scSummary", t("已保存诊断文件：{path}", { path: (f.nativePath || f.name) }), "ok");
    } catch (e2) {
      setStatusEl("scSummary", t("导出失败：{err}", { err: scErrText(e2) }), "err");
    }
  }
}

function scBindEvents() {
  const ov = $("selfcheckOverlay");
  if (!ov) return;
  if ($("btnScClose")) $("btnScClose").addEventListener("click", closeSelfCheck);
  if ($("btnScRerun")) $("btnScRerun").addEventListener("click", function () { SELFCHECK.items = []; runSelfCheck(); });
  if ($("btnScDiag")) $("btnScDiag").addEventListener("click", scCopyDiag);
  if ($("btnSelfCheck")) {
    $("btnSelfCheck").addEventListener("click", function () {
      /* 从设置页进入：先退出设置，避免两层覆盖层叠在一起 */
      try { closeSettings(); } catch (e) { /* ignore */ }
      openSelfCheck({ auto: false });
    });
  }
}
