/*
 * test-batch.cjs — 批量处理 + 自检向导（jsdom）
 *
 * 覆盖：CSV 解析、矩阵展开、模板渲染、命名去重、任务规划、自检项判定与状态文案。
 * 不发网络请求：图像/文本 Key 都为空，ComfyUI 预设为空。
 */
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "../ps-spark-plugin");

let pass = 0, fail = 0;
function ck(name, ok, detail) {
  if (ok) { pass++; console.log("PASS | " + name + (detail ? " -> " + detail : "")); }
  else { fail++; process.exitCode = 1; console.log("FAIL | " + name + (detail ? " -> " + detail : "")); }
}

const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8")
  .replace(/<script src="[^"]+"><\/script>/g, "");
const dom = new JSDOM(html, { runScripts: "dangerously", url: "http://localhost/", pretendToBeVisual: true });
const w = dom.window;
const d = w.document;
const errors = [];
w.addEventListener("error", (e) => errors.push(String(e.message)));

const stub = d.createElement("script");
stub.textContent = [
  "const __doc = { id: 1, name: 't.psd', width: 1080, height: 810, resolution: 72, layers: [], activeLayers: [] };",
  "const __folder = { getEntry: async function(){ throw new Error('no'); }, createFile: async function(n){ return { name:n, read:async function(){ return 'x'; }, write:async function(){}, delete:async function(){} }; } };",
  "window.require = function (m) {",
  "  if (m === 'photoshop') return { app: { activeDocument: __doc, documents: [__doc] }, core: { executeAsModal: async function(fn){ return fn(); } }, action: { batchPlay: async function(){ return [{}]; } }, imaging: {} };",
  "  if (m === 'uxp') return { storage: { localFileSystem: __folder, secureStorage: { getItem: async function(){ return null; }, setItem: async function(){}, removeItem: async function(){} }, formats: { utf8:'utf8', binary:'binary' } } };",
  "  throw new Error('unknown module ' + m);",
  "};"
].join("\n");
d.body.appendChild(stub);

["diag.js", "services.js", "i18n.js", "net.js", "api.js", "ps.js", "registry.js", "ui.js", "store.js", "app.js", "selfcheck.js", "batch.js"].forEach(function (f) {
  const s = d.createElement("script");
  s.textContent = fs.readFileSync(path.join(ROOT, "js", f), "utf8");
  d.body.appendChild(s);
});

(async function () {
  /* ---- 1) CSV 解析 ---- */
  const csv1 = JSON.parse(w.eval('JSON.stringify(batchParseCsv("file,prompt\\na.png,\\"把背景换成海边, 暖光\\"\\nb.png,简单"))'));
  ck("CSV：表头与两行数据", csv1.cols.join("/") === "file/prompt" && csv1.rows.length === 2, JSON.stringify(csv1.rows[0]));
  ck("CSV：引号内的逗号不切列", csv1.rows[0].prompt === "把背景换成海边, 暖光", csv1.rows[0].prompt);

  const csv2 = JSON.parse(w.eval('JSON.stringify(batchParseCsv("\\uFEFFa,b\\r\\n1,\\"x\\"\\"y\\"\\r\\n"))'));
  ck("CSV：BOM / CRLF / 转义引号", csv2.cols[0] === "a" && csv2.rows[0].b === 'x"y', JSON.stringify(csv2.rows[0]));

  /* ---- 2) 矩阵展开 ---- */
  const expanded = JSON.parse(w.eval('JSON.stringify(batchExpandVars({color:"红|蓝", scene:"海边|室内", sku:"A1"}))'));
  ck("矩阵：2 色 × 2 场景 = 4 条", expanded.length === 4, String(expanded.length));
  ck("矩阵：非多值列保持原样", expanded.every(function (x) { return x.sku === "A1"; }), JSON.stringify(expanded[0]));
  const noSplit = JSON.parse(w.eval('JSON.stringify(batchExpandVars({a:"1|2|", b:""}))'));
  ck("矩阵：空值不产生空条目", noSplit.length === 2, String(noSplit.length));

  /* ---- 3) 模板与命名 ---- */
  ck("模板：{{列名}} 与 {name} 都替换",
    w.eval('batchRenderTpl("{name}_{{color}}", {name:"a", color:"红"})') === "a_红",
    w.eval('batchRenderTpl("{name}_{{color}}", {name:"a", color:"红"})'));
  ck("模板：缺失变量留空", w.eval('batchRenderTpl("x{{none}}y", {})') === "xy", "");
  ck("命名：非法字符替换", w.eval('batchSafeName("a/b:c*?.png")') === "a_b_c__.png",
    w.eval('batchSafeName("a/b:c*?.png")'));

  /* ---- 4) 任务规划 ---- */
  w.eval('(function(){ BATCH.src="folder"; BATCH.tool="similar"; BATCH.prompt="把背景换成{{name}}风格"; BATCH.nameTpl="{name}_{index}"; BATCH.files=[{name:"a.png",isFile:true},{name:"b.jpg",isFile:true}]; })()');
  const planF = JSON.parse(w.eval('JSON.stringify(batchPlan())'));
  ck("规划：文件夹逐张出任务", planF.jobs.length === 2 && planF.errors.length === 0, JSON.stringify(planF.errors));
  ck("规划：变量带 index / name / ext", planF.jobs[1].vars.index === 2 && planF.jobs[1].vars.ext === "jpg" &&
    planF.jobs[1].vars.name === "b", JSON.stringify(planF.jobs[1].vars));
  ck("规划：提示词模板已展开", planF.jobs[0].prompt === "把背景换成a风格", planF.jobs[0].prompt);

  w.eval('(function(){ BATCH.src="csv"; BATCH.rows=[{file:"a.png",color:"红|蓝",scene:"海边|室内",prompt:"把{{color}}放到{{scene}}"}]; BATCH.files=[{name:"a.png",isFile:true}]; })()');
  const planC = JSON.parse(w.eval('JSON.stringify(batchPlan())'));
  ck("规划：CSV 行按矩阵展开", planC.jobs.length === 4, String(planC.jobs.length));
  ck("规划：行内 prompt 优先于模板", planC.jobs[0].prompt.indexOf("把红放到海边") === 0, planC.jobs[0].prompt);
  ck("规划：找不到源图时报错", JSON.parse(w.eval('JSON.stringify((function(){BATCH.rows[0].file="nope.png";var r=batchPlan();return r.errors;})())')).length >= 1, "");

  /* ---- 5) 输出命名去重 ---- */
  const n1 = w.eval('(function(){BATCH.used={};BATCH.format="png";BATCH.nameTpl="{name}_{index}";return batchOutName({i:1,vars:{name:"a",index:1}});})()');
  const n2 = w.eval('(function(){return batchOutName({i:2,vars:{name:"a",index:1}});})()');
  ck("命名：同名自动加 -2", n1 === "a_1.png" && n2 === "a_1-2.png", n1 + " / " + n2);

  /* ---- 6) 自检：版本比较与状态 ---- */
  ck("自检：26.0 ≥ 24.4", w.eval('scVerAtLeast("26.0.0","24.4")') === true, "");
  ck("自检：24.0 < 24.4", w.eval('scVerAtLeast("24.0","24.4")') === false, "");
  ck("自检：状态文案", w.eval('scStatusLabel("fail")') === "失败" && w.eval('scStatusLabel("skip")') === "可忽略", "");

  w.eval('app.version = "26.1.0"');
  const psOk = JSON.parse(w.eval('JSON.stringify(scCheckPs())'));
  ck("自检：PS 版本通过", psOk.status === "ok", psOk.detail);
  w.eval('app.version = "23.0"');
  const psBad = JSON.parse(w.eval('JSON.stringify(scCheckPs())'));
  ck("自检：低版本判失败并给动作", psBad.status === "fail" && psBad.fix && psBad.fix.action === "ps", psBad.detail);
  w.eval('app.version = "26.1.0"');

  /* ---- 7) 自检：完整跑一轮（无 Key、无本地预设） ---- */
  const items = JSON.parse(await w.eval('(async function(){ var r = await runSelfCheck(); return JSON.stringify(r); })()'));
  ck("自检：输出 6 项（含网络通道）", items.length === 6, items.map(function (i) { return i.id; }).join(","));
  ck("自检：未配置 Key 判失败并指向设置", (function () {
    const it = items.filter(function (x) { return x.id === "image"; })[0];
    return it && it.status === "fail" && it.fix && it.fix.section === "secImage";
  })(), JSON.stringify(items.filter(function (x) { return x.id === "image"; })[0] || {}));
  ck("自检：文本服务缺失只提示（可忽略）", (function () {
    const it = items.filter(function (x) { return x.id === "text"; })[0];
    return it && it.status === "warn";
  })(), "");
  ck("自检：没配本地模型不算失败", (function () {
    const it = items.filter(function (x) { return x.id === "comfy"; })[0];
    return it && it.status === "skip";
  })(), "");

  /* ---- 8) 自检：渲染与诊断脱敏 ---- */
  w.openSelfCheck({});
  await new Promise(function (r) { setTimeout(r, 60); });
  const rows = d.querySelectorAll("#scList .sc-row");
  ck("自检：界面渲染出每项一行", rows.length >= 4, String(rows.length));
  ck("自检：失败项有修复按钮", !!d.querySelector("#scList .sc-row.fail .sc-fix"), "");
  ck("自检：打开时隐藏底层（防 UXP 穿透）", d.body.classList.contains("selfcheck-open"), "");
  w.closeSelfCheck();
  ck("自检：关闭后恢复底层", !d.body.classList.contains("selfcheck-open"), "");

  w.eval('diagBuffer.push("[x] 读图 /Users/hh/secret/a.png key sk-ABCDEFGHIJKLMNOPQRSTUV")');
  const diagText = w.eval("scDiagText()");
  ck("诊断：路径用户名脱敏", diagText.indexOf("/Users/<user>") >= 0 && diagText.indexOf("/Users/hh") < 0,
    (diagText.match(/Users\/[^\s]*/) || [""])[0]);
  ck("诊断：长 Key 串被截断", diagText.indexOf("sk-ABCDEFGHIJKLMNOPQRSTUV") < 0, "");

  /* ---- 8.4) 导出 / 关闭必须走 executeAsModal ----
     UXP 对改文档状态的命令要求模态：漏掉会报
     "saveDocumentSelection may modify the state of Photoshop"（实机踩过） */
  w.eval(`(function(){
    window.__modal = 0; window.__saved = null;
    core.executeAsModal = async function(fn){ window.__modal++; return fn(); };
    BATCH.format = "png";
    BATCH.outDir = { createFile: async function(n){ return { name:n, delete: async function(){} }; } };
    window.__fakeDoc = { id: 77, saveAs: { png: async function(e,o,c){ window.__saved = e.name + ":" + c; } } };
  })()`);
  await w.eval('batchExport(window.__fakeDoc, {vars:{}}, "t.png")');
  ck("批量：导出包在 executeAsModal 内", w.eval("window.__modal") >= 1, String(w.eval("window.__modal")));
  ck("批量：PNG 按副本方式保存", w.eval("String(window.__saved)") === "t.png:true", w.eval("String(window.__saved)"));

  w.eval("window.__modal = 0");
  await w.eval('batchCloseDoc({ id: 78, closeWithoutSaving: async function(){} })');
  ck("批量：关闭文档包在 executeAsModal 内", w.eval("window.__modal") >= 1, String(w.eval("window.__modal")));

  /* ---- 8.5) 批量执行循环（用假文档 / 假导出验证流程与失败不中断） ---- */
  w.eval(`(function(){
    BATCH.src="folder"; BATCH.tool="similar"; BATCH.prompt="p-{{name}}"; BATCH.nameTpl="{name}";
    BATCH.format="png"; BATCH.used={}; BATCH.jobs=[]; BATCH.total=0; BATCH.done=0;
    BATCH.files=[{name:"a.png",isFile:true},{name:"b.png",isFile:true}];
    BATCH.outDir={name:"out"};
    window.__calls=[];
    window.batchOpenDoc=async function(e){ window.__calls.push("open:"+e.name); return {id:(e.name==="a.png"?9:10),name:e.name}; };
    window.batchCloseDoc=async function(d){ window.__calls.push("close:"+d.name); };
    window.batchExport=async function(doc,job,name){ window.__calls.push("save:"+name); return {name:name}; };
    window.runCurrentInstance=async function(o){ window.__calls.push("run:"+o.snapshot.userText); if(o.snapshot.userText === "p-b") throw new Error("模拟失败"); return {ok:true}; };
  })()`);
  await w.eval("batchRun()");
  const bres = JSON.parse(w.eval("JSON.stringify(BATCH.results)"));
  const bcalls = JSON.parse(w.eval("JSON.stringify(window.__calls)"));
  ck("批量：两条都执行了", bres.length === 2, JSON.stringify(bres));
  ck("批量：单条失败不中断整批", bres[0].status === "ok" && bres[1].status === "err",
    bres.map(function (r) { return r.status; }).join("/"));
  ck("批量：失败项带原因", /模拟失败/.test(bres[1].error || ""), bres[1].error || "");
  ck("批量：每条都开/关了源文档", ["open:a.png", "close:a.png", "open:b.png", "close:b.png"].every(function (x) {
    return bcalls.indexOf(x) >= 0;
  }), bcalls.join(","));
  ck("批量：成功项按命名模板落盘", bcalls.indexOf("save:a.png") >= 0, bcalls.join(","));
  ck("批量：失败项不落盘", bcalls.indexOf("save:b.png") < 0, bcalls.join(","));

  /* ---- 8.6) 批量页自选模型（不再依赖「生成」页） ---- */
  w.eval(`(function(){
    BATCH.tool="similar"; BATCH.model="gpt-image-2.6"; BATCH.format="png";
    BATCH.files=[{name:"c.png",isFile:true}]; BATCH.jobs=[]; BATCH.results=[];
    BATCH.total=0; BATCH.done=0; BATCH.cancel=false; BATCH.used={};
    window.__mdl=[];
    window.batchOpenDoc=async function(e){ return {id:11,name:e.name}; };
    window.batchCloseDoc=async function(){};
    window.batchExport=async function(doc,job,name){ return {name:name}; };
    window.runCurrentInstance=async function(o){ window.__mdl.push(resolveModel(instById("similar").modelUse)); return {ok:true}; };
  })()`);
  await w.eval("batchRun()");
  const mdl = JSON.parse(w.eval("JSON.stringify(window.__mdl)"));
  ck("批量：模型下拉覆盖实际请求模型", mdl[0] === "gpt-image-2.6", mdl.join(","));
  ck("批量：跑完还原该功能原模型", w.eval('getModelOverride(instById("similar").modelUse)') === "", "");
  w.eval('BATCH.model=""');

  /* ---- 8.7) 网络策略模块（net.js） ---- */
  ck("网络：NET 已由 api.js 注入 transport", w.eval('NET.info().strategy') === "direct", w.eval('NET.info().strategy'));
  ck("网络：只有网络错误可降级（取消/业务错误不降级）",
    w.eval('NET.isNetworkError(new Error("网络错误（检查节点/网络）"))') === true &&
    w.eval('NET.isNetworkError(new Error("已取消"))') === false &&
    w.eval('NET.isNetworkError(new Error("请求超时（120s）"))') === true &&
    w.eval('NET.isNetworkError(new Error("HTTP 401 鉴权失败"))') === false, "");
  ck("网络：helper 健康响应解析（紧凑/带空格均可）",
    w.eval('NET.healthy("{\\"ok\\":true}")') === true &&
    w.eval('NET.healthy("{\\"ok\\": true}")') === true &&
    w.eval('NET.healthy("{\\"ok\\":false}")') === false, "");

  /* ---- 8.8) multipart boundary 不得含空格（否则服务端解析失败 → HTTP 400 Parameter data type error） ---- */
  ck("multipart：文本表单 boundary 无空格且与 body 一致",
    w.eval('(function(){var m=buildMultipart({model:"m",prompt:"p"});var b=m.contentType.split("boundary=")[1];return !!b && !/\\s/.test(b) && m.contentType==="multipart/form-data; boundary="+b;})()') === true, "");
  ck("multipart：二进制表单 boundary 无空格、带文件名与 Content-Type",
    w.eval('(function(){var m=buildBinaryMultipart({model:"m"},[{field:"image",filename:"image.png",type:"image/png",bytes:new Uint8Array([137,80,78,71])}]);var b=m.contentType.split("boundary=")[1];if(!b||/\\s/.test(b))return "bad-boundary";var s="";var u=new Uint8Array(m.body);for(var i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return /name="image"; filename="image.png"/.test(s)&&/Content-Type: image\\/png/.test(s)&&s.indexOf("--"+b+"--")>=0?"ok":"bad-body";})()') === "ok",
    w.eval('(function(){var m=buildBinaryMultipart({model:"m"},[{field:"image",filename:"image.png",type:"image/png",bytes:new Uint8Array([1])}]);return m.contentType;})()'));

  /* ---- 9) 界面接入 ---- */
  ck("界面：顶栏有批量 Tab", !!d.querySelector('.tab[data-tab="batch"]'), "");
  w.switchTab("batch");
  ck("界面：批量视图显示", !d.getElementById("view-batch").classList.contains("hidden"), "");
  ck("界面：批量面板已渲染", d.querySelectorAll("#batchHost .card").length >= 3,
    String(d.querySelectorAll("#batchHost .card").length));
  ck("界面：批量页不显示一句话入口", d.getElementById("nlBar").classList.contains("hidden"), "");
  w.switchTab("gen");
  ck("界面：切回生成页正常", !d.getElementById("view-gen").classList.contains("hidden"), "");

  ck("无 JS 运行时错误", errors.length === 0, errors.slice(0, 2).join(" | "));

  console.log("\n结果：PASS " + pass + " · FAIL " + fail);
  process.exit(fail ? 1 : 0);
})();
