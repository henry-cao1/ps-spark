/*
 * batch.js — 批量处理（文件夹 / CSV 清单）
 *
 * 复用现有单图管线：每条任务 = 打开源图（可选）→ 按快照跑一次实例 → 导出 → 关文档。
 * 不复制生成/落图逻辑，保证批量出的图和手动跑的一致。
 *
 * 支持：
 *   - 文件夹：目录内图片逐张跑（png / jpg / psd / tif / webp）
 *   - CSV：列 file / prompt / model / size / tool / output + 任意占位符列
 *   - 矩阵：单元格内用 | 分隔多值，自动展开成笛卡尔积（商品 × 颜色 × 场景）
 *   - 输出：PNG / PSD，命名模板 {index} {name} {{列名}}
 *   - 失败不中断；可取消；先预览（dry-run）再跑
 *
 * 已知边界（MVP）：
 *   - 串行执行（一条跑完再下一条）；云端/本地多路并发留给下一版
 *   - 断点续跑未做：中途取消后重跑会从头开始
 */

const BATCH = {
  src: "folder",
  folder: null,
  files: [],
  csv: null,          /* { entry, name } */
  rows: [],           /* CSV 行 */
  cols: [],
  tool: "similar",
  model: "",          /* "" = 跟随该功能的设置（跨页不再依赖「生成」页的选择） */
  prompt: "",
  outDir: null,
  format: "png",
  nameTpl: "{name}_{index}",
  jobs: [],
  used: {},
  running: false,
  cancel: false,
  done: 0,
  total: 0,
  startedAt: 0,
  results: []
};

const BATCH_IMG_RE = /\.(png|jpe?g|psd|tiff?|webp|bmp)$/i;

/* ---------------- 纯函数（可单测） ---------------- */

function batchBaseName(name) {
  return String(name || "").replace(/\.[^.]+$/, "");
}

/* 解析 CSV：支持引号、转义引号、CRLF、BOM */
function batchParseCsv(text) {
  const src = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; }
        else q = false;
      } else cell += c;
      continue;
    }
    if (c === '"') { q = true; continue; }
    if (c === ",") { row.push(cell); cell = ""; continue; }
    if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; continue; }
    if (c === "\r") continue;
    cell += c;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }

  const clean = rows.filter(function (r) {
    return r.some(function (x) { return String(x).trim() !== ""; });
  });
  if (!clean.length) return { cols: [], rows: [] };
  const cols = clean[0].map(function (s) { return String(s).trim(); });
  const out = [];
  for (let i = 1; i < clean.length; i++) {
    const o = {};
    cols.forEach(function (c, k) { o[c] = String(clean[i][k] == null ? "" : clean[i][k]).trim(); });
    out.push(o);
  }
  return { cols: cols, rows: out };
}

/* 单元格内 "红|蓝|白" → 展开（商品 × 颜色 × 场景） */
function batchExpandVars(vars) {
  const keys = Object.keys(vars).filter(function (k) {
    return String(vars[k] == null ? "" : vars[k]).indexOf("|") >= 0;
  });
  if (!keys.length) return [vars];
  let out = [{}];
  Object.keys(vars).forEach(function (k) {
    const multi = keys.indexOf(k) >= 0;
    const vals = multi
      ? String(vars[k]).split("|").map(function (s) { return s.trim(); }).filter(function (s) { return s !== ""; })
      : [vars[k]];
    const next = [];
    out.forEach(function (o) {
      vals.forEach(function (v) {
        const n = Object.assign({}, o);
        n[k] = v;
        next.push(n);
      });
    });
    out = next;
  });
  return out;
}

/* {name} 与 {{列名}} 两种写法都认；未定义变量留空 */
function batchRenderTpl(tpl, vars) {
  return String(tpl || "")
    .replace(/\{\{\s*([^{}]+?)\s*\}\}/g, function (_, k) {
      return vars[k] != null ? String(vars[k]) : "";
    })
    .replace(/\{([A-Za-z0-9_\u4e00-\u9fa5-]+)\}/g, function (_, k) {
      return vars[k] != null ? String(vars[k]) : "";
    });
}

function batchSafeName(name) {
  return String(name || "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120) || "output";
}

function batchOutName(job) {
  const base = batchSafeName(batchRenderTpl(BATCH.nameTpl || "{name}_{index}", job.vars) || job.vars.name || ("job" + job.i));
  const key = base.toLowerCase();
  BATCH.used[key] = (BATCH.used[key] || 0) + 1;
  const uniq = BATCH.used[key] > 1 ? (base + "-" + BATCH.used[key]) : base;
  return uniq + "." + (BATCH.format === "psd" ? "psd" : "png");
}

/* ---------------- 输入 ---------------- */

async function batchPickFolder() {
  if (BATCH.running) return;
  try {
    const f = await fs.getFolder();
    if (!f) return;
    BATCH.folder = f;
    const entries = await f.getEntries();
    BATCH.files = entries.filter(function (e) {
      return e && e.isFile && BATCH_IMG_RE.test(e.name);
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    showBatchStatus(t("已选文件夹：{path} · {n} 张图", {
      path: (f.nativePath || f.name), n: BATCH.files.length
    }), BATCH.files.length ? "ok" : "err");
    renderBatchView();
  } catch (e) {
    showBatchStatus(t("选择文件夹失败：{err}", { err: ((e && e.message) || e) }), "err");
  }
}

async function batchPickCsv() {
  if (BATCH.running) return;
  try {
    const f = await fs.getFileForOpening({ types: ["csv", "txt"] });
    if (!f) return;
    const text = await f.read({ format: formats.utf8 });
    const parsed = batchParseCsv(text);
    BATCH.csv = { entry: f, name: f.name };
    BATCH.cols = parsed.cols;
    BATCH.rows = parsed.rows;
    /* CSV 的 file 列默认相对 CSV 所在目录：自动读一层，省得先去「文件夹」选一遍。
       有子目录时再手动选源图文件夹覆盖。 */
    if (!BATCH.files.length && f.parent) {
      try {
        const entries = await f.parent.getEntries();
        BATCH.files = entries.filter(function (e) {
          return e && e.isFile && BATCH_IMG_RE.test(e.name);
        }).sort(function (a, b) { return a.name.localeCompare(b.name); });
        BATCH.folder = f.parent;
      } catch (eDir) { diag("batch csv: 读取同目录图片失败 " + ((eDir && eDir.message) || eDir)); }
    }
    showBatchStatus(t("已读 CSV：{name} · {rows} 行 · 列：{cols}{same}", {
      name: f.name,
      rows: parsed.rows.length,
      cols: parsed.cols.join(" / "),
      same: BATCH.files.length ? t(" · 同目录 {n} 张图", { n: BATCH.files.length }) : ""
    }), parsed.rows.length ? "ok" : "err");
    renderBatchView();
  } catch (e) {
    showBatchStatus(t("读取 CSV 失败：{err}", { err: ((e && e.message) || e) }), "err");
  }
}

async function batchPickOutDir() {
  if (BATCH.running) return;
  try {
    const f = await fs.getFolder();
    if (!f) return;
    BATCH.outDir = f;
    showBatchStatus(t("输出目录：{path}", { path: (f.nativePath || f.name) }), "ok");
    renderBatchView();
  } catch (e) {
    showBatchStatus(t("选择输出目录失败：{err}", { err: ((e && e.message) || e) }), "err");
  }
}

/* ---------------- 任务规划 ---------------- */

function batchFindFile(name) {
  const want = String(name || "").replace(/\\/g, "/").split("/").pop().toLowerCase();
  for (let i = 0; i < BATCH.files.length; i++) {
    if (BATCH.files[i].name.toLowerCase() === want) return BATCH.files[i];
  }
  return null;
}

function batchPlan() {
  const jobs = [];
  const errors = [];
  const inst = instById(BATCH.tool);
  if (!inst) return { jobs: [], errors: [t("请选择功能")] };

  if (BATCH.src === "folder") {
    if (!BATCH.files.length) errors.push(t("先选择源文件夹（或换成 CSV）"));
    BATCH.files.forEach(function (f, i) {
      const vars = {
        name: batchBaseName(f.name),
        file: f.name,
        ext: (String(f.name).match(/\.[^.]+$/) || [""])[0].replace(".", "").toLowerCase(),
        index: i + 1
      };
      jobs.push({
        i: jobs.length + 1,
        entry: f,
        vars: vars,
        prompt: batchRenderTpl(BATCH.prompt, vars),
        tool: BATCH.tool,
        model: "",
        size: "",
        name: batchRenderTpl(BATCH.nameTpl, vars)
      });
    });
  } else {
    if (!BATCH.rows.length) errors.push(t("先选择 CSV 文件"));
    BATCH.rows.forEach(function (row) {
      batchExpandVars(row).forEach(function (vars) {
        const fname = vars.file || "";
        const entry = fname ? batchFindFile(fname) : null;
        if (fname && !entry) errors.push(t("找不到文件：{fname}", { fname: fname }));
        const v = Object.assign({}, vars);
        v.name = v.name || batchBaseName(fname || ("row" + (jobs.length + 1)));
        v.index = jobs.length + 1;
        jobs.push({
          i: jobs.length + 1,
          entry: entry,
          vars: v,
          prompt: batchRenderTpl(String(vars.prompt || "") || BATCH.prompt, v),
          tool: vars.tool || BATCH.tool,
          model: vars.model || "",
          size: vars.size || "",
          name: vars.output || batchRenderTpl(BATCH.nameTpl, v)
        });
      });
    });
  }
  /* 编辑类与相似图都必须有源图；只有文生图允许空画布（按行判断，CSV 可混排功能） */
  jobs.forEach(function (j) {
    if (j.entry) return;
    const toolInst = instById(j.tool);
    if (toolInst && toolInst.id !== "text2img") {
      const msg = t("第 {i} 条没有源图（功能「{tool}」需要图片）", { i: j.i, tool: t(toolInst.name) });
      if (errors.indexOf(msg) < 0) errors.push(msg);
    }
  });
  if (jobs.length > 2000) errors.push(t("任务超过 2000 条，请拆小批（当前 {n} 条）", { n: jobs.length }));
  return { jobs: jobs.slice(0, 2000), errors: errors };
}

function batchPreview() {
  const r = batchPlan();
  BATCH.jobs = r.jobs;
  const host = $("batchPreview");
  if (!host) return;
  host.innerHTML = "";
  const sum = el("div", "dim-note");
  const withImg = r.jobs.filter(function (j) { return !!j.entry; }).length;
  const pInst = instById(BATCH.tool);
  const effModel = BATCH.model ||
    ((pInst && typeof defaultModelFor === "function") ? defaultModelFor(pInst.modelUse || "gen") : "");
  sum.textContent = t("共 {total} 条 · 带源图 {withImg} 条 · 纯生成 {pure} 条 · 输出 {fmt} · 模型 {model}{follow} · {outDir}", {
    total: r.jobs.length,
    withImg: withImg,
    pure: r.jobs.length - withImg,
    fmt: (BATCH.format === "psd" ? "PSD" : "PNG"),
    model: (effModel || t("未定")),
    follow: BATCH.model ? "" : t("（跟随设置）"),
    outDir: BATCH.outDir ? t("目录已选") : t("未选输出目录")
  });
  host.appendChild(sum);
  r.jobs.slice(0, 3).forEach(function (j) {
    const row = el("div", "bt-item");
    row.appendChild(el("span", "bt-index", "#" + j.i));
    const main = el("div", "bt-main");
    main.appendChild(el("div", "bt-name", (j.entry ? j.entry.name : t("（新建画布）")) + " → " + batchSafeName(j.name)));
    main.appendChild(el("div", "bt-sub", (j.prompt || t("（无提示词）")).slice(0, 60)));
    row.appendChild(main);
    host.appendChild(row);
  });
  if (r.jobs.length > 3) host.appendChild(el("div", "dim-note",
    t("…… 其余 {n} 条运行时逐条显示", { n: r.jobs.length - 3 })));
  if (r.errors.length) {
    const e = el("div", "status-line err");
    e.textContent = r.errors.slice(0, 3).join(t("；")) +
      (r.errors.length > 3 ? t(" 等 {n} 条", { n: r.errors.length }) : "");
    host.appendChild(e);
  }
  if (r.jobs.length) showBatchStatus(t("已规划 {n} 条任务，确认后点「开始批量」", { n: r.jobs.length }), "");
}

/* ---------------- 执行 ---------------- */

function batchStatusText(st) {
  if (st === "run") return t("运行中");
  if (st === "ok") return t("完成");
  if (st === "err") return t("失败");
  if (st === "skip") return t("跳过");
  return t("等待");
}

async function batchOpenDoc(entry) {
  let doc = null;
  await execModal(async function () {
    doc = await app.open(entry);
  }, "PS Spark: 批量打开源图", 1).catch(function (e) {
    diag("batch open warn: " + ((e && e.message) || e));
  });
  if (!doc) throw new Error(t("打不开源图：{name}", { name: entry.name }));
  try { app.activeDocument = doc; } catch (e) { /* ignore */ }
  return doc;
}

/* 批量自己打开的文档用底层关闭：run 过程中可能被登记为「受保护」，普通关闭会被拦。
   关闭同样是改状态的命令，必须走 executeAsModal。 */
async function batchCloseDoc(doc) {
  if (!doc) return;
  const closeId = doc.id;
  try {
    await execModal(async function () {
      await batchPlay([{
        _obj: "close",
        _target: [{ _ref: "document", _id: closeId }],
        saving: { _enum: "saveOptions", _value: "no" },
        _options: { dialogOptions: "dontDisplay" }
      }]);
    }, "PS Spark: 批量关闭文档", 1);
  } catch (e) {
    try {
      await execModal(async function () { await doc.closeWithoutSaving(); }, "PS Spark: 批量关闭文档（回退）", 1);
    } catch (e2) { diag("batch close warn: " + ((e2 && e2.message) || e2)); }
  }
}

async function batchCreateCanvas(sizeText) {
  const m = String(sizeText || "").match(/^(\d{2,5})x(\d{2,5})$/i);
  const w = m ? Math.max(64, parseInt(m[1], 10)) : 1024;
  const h = m ? Math.max(64, parseInt(m[2], 10)) : 1024;
  let doc = null;
  await execModal(async function () {
    doc = await makeDoc(w, h, "psspark_batch");
  }, "PS Spark: 批量新建画布", 1);
  if (!doc) throw new Error(t("新建画布失败"));
  try { app.activeDocument = doc; } catch (e) { /* ignore */ }
  return doc;
}

async function batchExport(doc, job, fileName) {
  const entry = await BATCH.outDir.createFile(fileName, { overwrite: true });
  /* saveAs 会改文档状态，必须包在 executeAsModal 里，
     否则 UXP 直接抛 "Event: saveDocumentSelection may modify the state of Photoshop" */
  if (BATCH.format === "psd" && doc.saveAs && doc.saveAs.psd) {
    try {
      await execModal(async function () {
        await doc.saveAs.psd(entry, {}, true);
      }, "PS Spark: 批量导出 PSD", 1);
      return entry;
    } catch (e) {
      diag("batch export psd 失败，改存 PNG: " + ((e && e.message) || e));
      try { await entry.delete(); } catch (eDel) { /* 清掉空的 .psd */ }
    }
  }
  const pngName = fileName.replace(/\.psd$/i, ".png");
  const pngEntry = pngName === fileName ? entry : await BATCH.outDir.createFile(pngName, { overwrite: true });
  await execModal(async function () {
    await doc.saveAs.png(pngEntry, { compression: 6 }, true);
  }, "PS Spark: 批量导出 PNG", 1);
  return pngEntry;
}

async function batchRunOne(job) {
  const inst = instById(job.tool);
  if (!inst) throw new Error(t("功能不存在：{tool}", { tool: job.tool }));
  const prevDoc = app.activeDocument;
  let doc = null, opened = false, created = false;
  try {
    if (job.entry) {
      doc = await batchOpenDoc(job.entry);
      opened = true;
    } else {
      doc = await batchCreateCanvas(job.size);
      created = true;
    }
    if (!BATCH.outDir) throw new Error(t("未选择输出目录"));

    const params = {};
    if (job.size) params.size = job.size;
    const snap = {
      userText: job.prompt || "",
      tplOverride: "",
      params: resolveParams(inst, { params: params }),
      locate: resolveLocate(inst, { params: params }),
      slots: {}
    };

    const prevModel = (typeof getModelOverride === "function") ? getModelOverride(inst.modelUse) : "";
    /* 优先级：CSV 行内 model > 批量页选的模型 > 该功能的设置 */
    const wantModel = job.model || BATCH.model || "";
    if (wantModel) {
      try { setModelOverride(inst.modelUse, wantModel); } catch (e) { /* ignore */ }
    }
    let run = null;
    try {
      run = await runCurrentInstance({ instId: job.tool, snapshot: snap, fromQueue: true });
    } finally {
      if (wantModel) {
        try { setModelOverride(inst.modelUse, prevModel || ""); } catch (e2) { /* ignore */ }
      }
    }
    if (BATCH.cancel) {
      const ce = new Error(t("已取消"));
      ce.canceled = true;
      throw ce;
    }
    if (!run || !run.ok) throw new Error((run && run.error) || t("未执行（可能有其它运行占用）"));

    const outName = batchOutName(job);
    const written = await batchExport(doc, job, outName);
    job.outName = (written && written.name) || outName;
  } finally {
    if (opened && doc) await batchCloseDoc(doc);
    if (created && doc) await batchCloseDoc(doc);
    try { restoreActiveDoc(prevDoc); } catch (e3) { /* ignore */ }
  }
}

async function batchRun() {
  if (BATCH.running) return;
  const r = batchPlan();
  if (r.errors.length) {
    showBatchStatus(r.errors.slice(0, 2).join("；"), "err");
    return;
  }
  if (!r.jobs.length) { showBatchStatus(t("没有可执行的任务"), "err"); return; }
  if (!BATCH.outDir) { showBatchStatus(t("先选择输出目录"), "err"); return; }

  BATCH.jobs = r.jobs;
  BATCH.results = r.jobs.map(function (j) {
    return { i: j.i, name: j.entry ? j.entry.name : t("画布 {size}", { size: (j.size || "1024x1024") }), status: "wait", error: "", ms: 0 };
  });
  BATCH.running = true;
  BATCH.cancel = false;
  BATCH.done = 0;
  BATCH.total = r.jobs.length;
  BATCH.startedAt = Date.now();
  BATCH.used = {};
  renderBatchProgress();
  renderBatchView();

  const t0 = Date.now();
  for (let i = 0; i < r.jobs.length; i++) {
    if (BATCH.cancel) {
      BATCH.results[i].status = "skip";
      continue;
    }
    const job = r.jobs[i];
    const rec = BATCH.results[i];
    rec.status = "run";
    BATCH.done = i;
    renderBatchProgress();
    const s = Date.now();
    try {
      await batchRunOne(job);
      rec.status = BATCH.cancel ? "skip" : "ok";
      rec.name = job.outName || rec.name;
    } catch (e) {
      rec.status = (e && e.canceled) || BATCH.cancel ? "skip" : "err";
      rec.error = (e && e.message) || String(e);
    }
    rec.ms = Date.now() - s;
    BATCH.done = i + 1;
    renderBatchProgress();
  }

  BATCH.running = false;
  renderBatchProgress();
  renderBatchView();
  const okN = BATCH.results.filter(function (x) { return x.status === "ok"; }).length;
  const errN = BATCH.results.filter(function (x) { return x.status === "err"; }).length;
  const skipN = BATCH.results.filter(function (x) { return x.status === "skip"; }).length;
  showBatchStatus(t("批量结束：成功 {ok} · 失败 {err} · 跳过 {skip} · 用时 {sec}s", {
    ok: okN, err: errN, skip: skipN, sec: Math.round((Date.now() - t0) / 1000)
  }), errN ? "err" : "ok");
  diag("batch done: ok=" + okN + " err=" + errN + " skip=" + skipN);
}

function batchCancel() {
  if (!BATCH.running) return;
  BATCH.cancel = true;
  showBatchStatus(t("正在取消…（当前这条跑完就停）"), "");
}

/* ---------------- 界面 ---------------- */

function showBatchStatus(text, cls) {
  const elx = $("batchStatus");
  if (elx) {
    elx.textContent = text;
    elx.className = "status-line" + (cls ? (" " + cls) : "");
  }
}

function renderBatchProgress() {
  const host = $("batchProgress");
  if (!host) return;
  host.innerHTML = "";
  if (!BATCH.total) { host.classList.add("hidden"); return; }
  host.classList.remove("hidden");
  const pct = Math.round((BATCH.done / BATCH.total) * 100);
  const bar = el("div", "bt-bar");
  const fill = el("div", "bt-bar-fill");
  fill.style.width = pct + "%";
  bar.appendChild(fill);
  host.appendChild(bar);
  const line = el("div", "status-line" + (BATCH.cancel ? " err" : ""));
  line.textContent = t("{state} {done} / {total}（{pct}%）", {
    state: BATCH.running ? t("运行中") : t("已结束"),
    done: BATCH.done, total: BATCH.total, pct: pct
  });
  host.appendChild(line);

  const list = el("div", "bt-results");
  BATCH.results.slice(0, 30).forEach(function (r) {
    const row = el("div", "bt-item " + r.status);
    row.appendChild(el("span", "bt-index", "#" + r.i));
    const main = el("div", "bt-main");
    main.appendChild(el("div", "bt-name", r.name));
    if (r.error) main.appendChild(el("div", "bt-sub err", r.error.slice(0, 90)));
    row.appendChild(main);
    row.appendChild(el("span", "bt-state", batchStatusText(r.status)));
    list.appendChild(row);
  });
  host.appendChild(list);
}

function batchField(label, node) {
  const wrap = el("div", "bt-field");
  wrap.appendChild(el("label", "", label));
  wrap.appendChild(node);
  return wrap;
}

function renderBatchView() {
  const host = $("batchHost");
  if (!host) return;
  host.innerHTML = "";

  /* 1) 输入源 */
  const c1 = el("div", "card");
  c1.appendChild(el("div", "card-title", "1 · 选择输入"));
  const seg = el("div", "seg");
  [["folder", "文件夹"], ["csv", "CSV 清单"]].forEach(function (p) {
    const b = el("div", "seg-item" + (BATCH.src === p[0] ? " active" : ""), p[1]);
    b.addEventListener("click", function () {
      if (BATCH.running) return;
      BATCH.src = p[0];
      renderBatchView();
    });
    seg.appendChild(b);
  });
  c1.appendChild(seg);

  if (BATCH.src === "folder") {
    const b = el("button", "secondary", BATCH.folder ? "重新选择文件夹…" : "选择源文件夹…");
    b.type = "button";
    b.addEventListener("click", batchPickFolder);
    const row = el("div", "btnRow");
    row.appendChild(b);
    c1.appendChild(row);
    c1.appendChild(el("div", "dim-note", BATCH.folder
      ? t("已选：{path} · {n} 张图（只读一层）", {
          path: (BATCH.folder.nativePath || BATCH.folder.name), n: BATCH.files.length
        })
      : t("选择装源图的文件夹；支持 PNG / JPG / PSD / TIFF / WebP。输出另选目录，不覆盖原图。")));
  } else {
    const b = el("button", "secondary", BATCH.csv ? "重新选择 CSV…" : "选择 CSV 文件…");
    b.type = "button";
    b.addEventListener("click", batchPickCsv);
    const row = el("div", "btnRow");
    row.appendChild(b);
    c1.appendChild(row);
    c1.appendChild(el("div", "dim-note", BATCH.csv
      ? t("已读：{name} · {rows} 行 · 列：{cols} · 可用源图 {n} 张（CSV 同目录，只读一层）", {
          name: BATCH.csv.name, rows: BATCH.rows.length,
          cols: BATCH.cols.join(" / "), n: BATCH.files.length
        })
      : t("列名：file / prompt / model / size / tool / output，其余列作为占位符。单元格里用 | 分隔多值可展开矩阵。file 列相对 CSV 所在目录。")));
    if (BATCH.csv && !BATCH.files.length) {
      c1.appendChild(el("div", "dim-note",
        t("没读到同目录的图：先切到「文件夹」选一次源图目录，再切回「CSV 清单」，file 列就能对上。")));
    }
    if (!BATCH.csv) {
      const tplBtn = el("button", "sc-fix", "生成 CSV 模板…");
      tplBtn.type = "button";
      tplBtn.addEventListener("click", batchSaveCsvTemplate);
      c1.appendChild(tplBtn);
    }
  }
  host.appendChild(c1);

  /* 2) 任务 */
  const c2 = el("div", "card");
  c2.appendChild(el("div", "card-title", "2 · 任务"));
  /* 只显示功能名：面板窄，带描述会被截断成半句话 */
  const toolOpts = [];
  REGISTRY.forEach(function (inst) { toolOpts.push([inst.id, inst.name]); });
  const dd = UI.makeDropdown(toolOpts, BATCH.tool, function (v) {
    BATCH.tool = v;
    BATCH.model = "";   /* 换功能后模型列表随之变化，清掉旧选择避免失效值 */
    renderBatchView();
  });
  c2.appendChild(batchField("功能", dd.el));

  /* 模型也放在本页：批量原有行为是隐式跟随「生成」页选的模型，
     用户改完生成页再回来跑批量，很容易跑错模型（尤其本地/云端切换）。 */
  const curInst = instById(BATCH.tool);
  const curUse = (curInst && curInst.modelUse) || "gen";
  const modelOpts = (typeof modelOptionsFor === "function") ? modelOptionsFor(curUse, curInst) : [];
  if (modelOpts.length) {
    const md = UI.makeDropdown(modelOpts, BATCH.model, function (v) { BATCH.model = v || ""; });
    c2.appendChild(batchField("模型", md.el));
  }

  const ta = el("textarea", "ta-prompt");
  ta.value = BATCH.prompt;
  ta.placeholder = t("提示词模板：{{name}} 取文件名，CSV 里任意列都能当占位符，例如：把背景换成{{scene}}，主色{{color}}");
  ta.addEventListener("input", function () { BATCH.prompt = ta.value; });
  c2.appendChild(el("div", "dim-note",
    t("建议用「相似图 / 抠图 / 局部重绘 / 文生图」；需要选区的功能（换色等）在没有选区的源图上会逐条失败并记在结果里。")));
  c2.appendChild(batchField("提示词模板", ta));
  const tools = el("div", "prompt-tools");
  if (typeof attachPasteTools === "function") attachPasteTools(ta, tools, function () { BATCH.prompt = ta.value; });
  c2.appendChild(tools);
  host.appendChild(c2);

  /* 3) 输出 */
  const c3 = el("div", "card");
  c3.appendChild(el("div", "card-title", "3 · 输出"));
  const ob = el("button", "secondary", BATCH.outDir ? "重新选择输出目录…" : "选择输出目录…");
  ob.type = "button";
  ob.addEventListener("click", batchPickOutDir);
  const orow = el("div", "btnRow");
  orow.appendChild(ob);
  c3.appendChild(orow);
  c3.appendChild(el("div", "dim-note", BATCH.outDir
    ? t("输出到：{path}", { path: (BATCH.outDir.nativePath || BATCH.outDir.name) })
    : t("另存到独立目录，不覆盖源文件；同名自动加 -2、-3。")));

  const fmt = UI.makeDropdown([["png", "PNG"], ["psd", t("PSD（保留图层）")]], BATCH.format, function (v) {
    BATCH.format = v;
    renderBatchView();
  });
  c3.appendChild(batchField("格式", fmt.el));

  const nameInput = el("input", "");
  nameInput.type = "text";
  nameInput.value = BATCH.nameTpl;
  nameInput.placeholder = "{name}_{index}";
  nameInput.addEventListener("input", function () { BATCH.nameTpl = nameInput.value; });
  c3.appendChild(batchField("命名模板", nameInput));
  c3.appendChild(el("div", "dim-note",
    t("可用：{index} 序号 · {name} 源文件名 · {{列名}}；非法字符自动替换。")));
  host.appendChild(c3);

  /* 4) 执行 */
  const c4 = el("div", "card");
  const prow = el("div", "btnRow");
  const prev = el("button", "secondary", "预览任务");
  prev.type = "button";
  prev.addEventListener("click", batchPreview);
  prow.appendChild(prev);
  if (BATCH.running) {
    const stop = el("button", "", "取消批量");
    stop.type = "button";
    stop.addEventListener("click", batchCancel);
    prow.appendChild(stop);
  } else {
    const go = el("button", "", "开始批量");
    go.type = "button";
    go.addEventListener("click", batchRun);
    prow.appendChild(go);
  }
  c4.appendChild(prow);
  const st = el("div", "status-line");
  st.id = "batchStatus";
  st.textContent = BATCH.running ? t("运行中…") : "";
  c4.appendChild(st);
  c4.appendChild(el("div", "dim-note",
    t("串行执行：每条 = 打开源图 → 跑一次当前功能 → 导出 → 关文档。失败不中断，结束后看下面列表。")));
  host.appendChild(c4);

  const prevHost = el("div", "");
  prevHost.id = "batchPreview";
  host.appendChild(prevHost);

  const prog = el("div", "hidden");
  prog.id = "batchProgress";
  host.appendChild(prog);
  if (BATCH.total) renderBatchProgress();

  if (BATCH.jobs.length && !BATCH.running) batchPreview();
}

/* CSV 模板：让用户先跑一条看效果 */
async function batchSaveCsvTemplate() {
  try {
    const sample = [
      "file,prompt,color,scene,size,output",
      "a.png," + t("把背景换成{{scene}}，主色{{color}}") + "," + t("红|蓝") + "," + t("海边|室内") + ",1024x1024,a_{{color}}",
      "b.png," + t("把商品放到{{scene}}里，主光{{color}}") + "," + t("暖光|冷光") + "," + t("棚拍") + ",,b_{{scene}}"
    ].join("\n");
    const f = await fs.getFileForSaving("psspark-batch-template.csv", { types: ["csv"] });
    if (!f) return;
    await f.write(sample, { format: formats.utf8 });
    showBatchStatus(t("模板已保存：{path}（file 列填文件夹里的文件名）", {
      path: (f.nativePath || f.name)
    }), "ok");
  } catch (e) {
    showBatchStatus(t("保存模板失败：{err}", { err: ((e && e.message) || e) }), "err");
  }
}
