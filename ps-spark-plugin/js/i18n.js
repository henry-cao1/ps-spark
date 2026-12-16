/*
 * i18n.js — 界面多语言（中文 / English）
 *
 * 设计：
 * - 词典以「中文原文」为 key，英文为 value，调用点零侵入；缺词自动回退中文。
 * - 静态 DOM 在启动时整树替换；运行期新增节点由 MutationObserver 兜底。
 * - 语言存 localStorage `psspark.lang`；未设置时用 BRAND.defaultLang
 *   （开源构建 en，dev/release 构建 zh，由 tools/build.mjs 注入）。
 * - 只翻译文本节点与 placeholder/title/alt，不碰 script/style/textarea。
 */
const I18N = {
  lang: "zh",
  dict: { en: {} },
  records: [],   /* { node, zh, en } 文本节点原始值 */
  attrs: [],     /* { el, attr, zh, en } */
  observer: null,
  applying: false
};

/* ---------------- 词典（中文 → English） ---------------- */

I18N.dict.en = {
  /* ===== 顶栏 / 提示条 / 一句话 ===== */
  "生成": "Generate",
  "编辑": "Edit",
  "拆图": "Split",
  "历史": "History",
  "本软件即将开源，如购买请退款": "Open source soon · Refund if you paid",
  "本软件已开源，如购买请退款": "Open source · Refund if you paid",
  "已开源": "Open source",
  "即将开源": "Open source soon",
  "如购买请退款": "refund if you paid",
  "许可证": "License",
  "密钥与配置仅存于本机": "keys and settings stay on this machine",
  "点击打开源码仓库（": "Open the source repository (",
  "仓库已建、暂未公开：": "Repository created, not public yet: ",
  "开源地址将在发布时公布": "The repository will be announced at release",
  "✨ 一句话：说出你想做什么（自动定位功能）": "✨ One line: say what you want (auto-picks the feature)",
  "解析并定位": "Parse & locate",
  "收起": "Collapse",
  "用此功能 →": "Use this feature →",
  "① 描述": "① Describe",
  "② 蓝图": "② Blueprint",
  "③ 执行": "③ Run",

  /* ===== 队列 / 底栏 ===== */
  "队列空闲": "Queue idle",
  "取消全部": "Cancel all",
  "清空已完成": "Clear finished",
  "就绪": "Ready",

  /* ===== 设置：图像服务 ===== */
  "‹ 返回": "‹ Back",
  "设置": "Settings",
  "服务接入 · 图像服务（PS Spark API）": "Service · Image (PS Spark API)",
  "节点 / Base URL": "Endpoint / Base URL",
  "模型": "Model",
  "尺寸 / 质量 / 分辨率随所选模型自动调整：gpt-image 系列走 OpenAI 兼容端点；nano-banana 系列走统一端点（比例出图 + 分辨率档）":
    "Size / quality / resolution follow the selected model: gpt-image uses the OpenAI-compatible endpoint; nano-banana uses the unified endpoint (aspect ratio + resolution tiers).",
  "测试连接": "Test connection",
  "未配置 · 点「测试连接」可零成本鉴别 Key 有效性": "Not configured · “Test connection” validates the key at no cost",

  /* ===== 设置：本地 ComfyUI ===== */
  "本地 ComfyUI（一条工作流 · 可绑多台机器）": "Local ComfyUI (one workflow · multiple machines)",
  "模型预设": "Model presets",
  "新增": "Add",
  "复制": "Duplicate",
  "删除": "Delete",
  "名称（显示在模型下拉里）": "Name (shown in the model list)",
  "主地址": "Primary URL",
  "其他机器地址（一行一个，可选）": "Other machine URLs (one per line, optional)",
  "能力（决定它能出现在哪些功能里）": "Capabilities (which features can use it)",
  "透明通道": "Alpha channel",
  "本地局部重绘方式": "Local inpainting mode",
  "拆图统一按「纯洋红底 + 抠色 + 原图像素重建」处理，不依赖这项声明；这里只作能力记录。":
    "Layer splitting always uses “magenta background + chroma key + original pixels”, independent of this setting; it is recorded for reference only.",
  "整图重绘 + 蒙版合成（推荐：模型能力较弱时）": "Redraw whole image + mask composite (recommended for weaker models)",
  "工作流自带蒙版（原样）": "Workflow's own mask (as-is)",
  "模型能力较弱时，选「整图重绘 + 蒙版合成」：把选区向外扩大一圈后整张重绘（不依赖工作流的蒙版质量），再用蒙版把结果裁回选区，边缘按羽化过渡。":
    "When the model is weak, pick “Redraw whole image + mask composite”: the area around the selection is included, the whole image is redrawn (independent of the workflow's mask quality), then the result is cut back to the selection with a feathered edge.",
  "透明背景": "Transparent background",
  "工作流 JSON（API 格式）": "Workflow JSON (API format)",
  "导入 JSON…": "Import JSON…",
  "检测全部": "Probe all",
  "未测试": "Not tested",
  "高级：节点角色 / 采样参数": "Advanced: node roles / sampling",
  "PROMPT 节点 ID（留空自动识别）": "PROMPT node ID (blank = auto-detect)",
  "步数": "Steps",
  "重绘幅度": "Denoise",
  "工作流里把节点标题改成 PROMPT / NEGATIVE / INPUT / MASK / SIZE / OUTPUT，插件按角色注入；没改也能靠类型自动识别。":
    "Rename nodes to PROMPT / NEGATIVE / INPUT / MASK / SIZE / OUTPUT to inject by role; without renaming, node types are auto-detected.",
  "添加内置模板": "Add built-in template",
  "补缩略图": "Backfill thumbnails",
  "补图中…": "Backfilling…",
  "适配本机模型": "Match local models",
  "「适配本机模型」按 ComfyUI 里实际的文件名改写工作流：子目录、量化档（Q4/Q8）、大小写不同都能对上；本机没装 GGUF 加载器时会自动换成标准加载器。改不动会明确告诉你缺什么，不会把模型硬套上去。换电脑后先点这一下再跑。":
    "“Match local models” rewrites the workflow to the filenames actually present in ComfyUI: subfolders, quantization (Q4/Q8) and letter case are all tolerated; if the GGUF loaders are missing it switches to the standard loaders. When it cannot match, it tells you exactly what is missing instead of forcing a wrong model. After moving to a new machine, click this once before running.",
  "适配中…（读取本机模型列表）": "Matching… (reading local model list)",
  "内置模板已在列表里": "Built-in templates already added",
  "导出预设…": "Export presets…",
  "导入预设…": "Import presets…",
  "同一条工作流可以填多台机器：运行时自动选第一台在线的，某台离线会顺延到下一台；「检测全部」逐台核对是否缺模型文件。不同模型仍需各自的工作流（节点和模型文件名不同），但同一模型不必为每台机器复制一遍。":
    "One workflow can list several machines: the first online one is used at run time, offline ones are skipped. “Probe all” checks each machine for missing model files. Different models still need their own workflow (different nodes and model filenames), but one model does not need a copy per machine.",

  /* ===== 设置：文本服务 ===== */
  "服务接入 · 文本服务（语言模型 / 图片分析）": "Service · Text (LLM / image analysis)",
  "区域（切换候选模型列表）": "Region (switches the model list)",
  "语言模型（提示词助手 / 蓝图 / 指令解析）": "Language model (prompt assistant / blueprint / command parsing)",
  "Base URL（OpenAI 兼容 · 选择模型后自动填充，可修改）": "Base URL (OpenAI-compatible · auto-filled, editable)",
  "图片分析模型（拆图看图专用 · 仅列支持看图的模型）": "Vision model (used by Split · vision-capable only)",
  "语言模型支持看图时自动跟随；不支持时使用上一次跑通的模型": "Follows the language model when it supports vision; otherwise uses the last working model",
  "未配置（可选）· 用于提示词助手 / 拆图看图分析": "Not configured (optional) · used by the prompt assistant and image analysis",

  /* ===== 设置：模型分配 ===== */
  "模型分配（功能 → 模型）": "Model mapping (feature → model)",
  "编辑 / 拆图逐层": "Edit / per-layer split",
  "提示词助手 / 蓝图": "Prompt assistant / blueprint",
  "「跟随默认」= 不覆盖；拆图逐层跟随「编辑」模型": "“Follow default” = no override; per-layer split follows the Edit model",

  /* ===== 设置：默认参数 ===== */
  "默认参数": "Defaults",
  "默认尺寸": "Default size",
  "默认质量": "Default quality",
  "生成候选张数（文生图 / 相似图）": "Candidates per run (text-to-image / similar)",
  "并发请求数（拆图逐层 / 多候选）": "Concurrency (per-layer split / candidates)",
  "并发越高总耗时越短，但更易触发平台限流；不稳时降到 1–2": "Higher concurrency finishes faster but may hit rate limits; drop to 1–2 if unstable",
  "默认透明背景": "Transparent background by default",
  "默认结果裁剪到选区": "Crop result to selection by default",
  "结果以智能对象插入（可无损缩放；拆图除外）": "Insert as smart object (lossless scaling; except Split)",
  "候选张数 = 每次生成几张备选（并发请求，选一张插入，其余存入历史）；也可在功能面板临时调整":
    "Candidates = alternatives per run (requested concurrently; one is inserted, the rest go to history). Can also be adjusted per feature.",

  /* ===== 设置：功能说明 / 诊断 ===== */
  "功能说明（怎么用 · 特点 · 开销）": "Feature guide (usage · highlights · cost)",
  "每个功能从注册表自动生成。开销 = 每运行一次消耗的请求次数（图像 = 生成请求 · 文本 = 文本请求；多候选张数另计）。":
    "Generated from the feature registry. Cost = requests per run (image = generation request; text = text request; extra candidates counted separately).",
  "▸ 展开说明": "▸ Expand",
  "诊断与数据": "Diagnostics & data",
  "记录调试日志（psspark_debug.log）": "Write debug log (psspark_debug.log)",
  "历史缓存": "History cache",
  "统计中…": "Calculating…",
  "更换缓存位置": "Change cache folder",
  "清理未收藏缓存": "Clear unfavorited cache",
  "恢复默认位置": "Restore default location",
  "缓存仅含插件自建目录（结果图与参数记录）；★ 收藏的任务不会被清理；不触碰其它文件。":
    "Only the plugin's own folder is used (results and params). ★ Favorited jobs are never cleared. No other files are touched.",

  /* ===== 预览 ===== */
  "单图": "Single",
  "并排": "Side by side",
  "滑动": "Swipe",
  "关闭": "Close",
  "重做框内区域": "Redo selection",
  "在图上拖一个矩形，可只重做该区域（图像 ×1）": "Drag a rectangle to redo only that area (image ×1)",

  /* ===== 语言设置 ===== */
  "语言 / Language": "Language / 语言",
  "界面语言 / Interface language": "Interface language / 界面语言",
  "切换后立即生效，设置会保存在本机": "Takes effect immediately; saved on this machine",
  "默认语言": "Default language",
  "中文": "Chinese",
  "English": "English",
  "默认：中文（内部构建）": "Default: Chinese (internal build)",
  "默认：English（开源构建）": "Default: English (open-source build)",
  "切换后立即生效，设置会保存在本机": "Applies immediately and is saved on this machine",

  /* ===== 页面属性 ===== */
  "设置（唯一配置入口）": "Settings (the single place to configure)",
  "点击查看开源地址": "Open the source repository",
  "用一句话描述你想做的事，自动定位到对应功能并填好提示词（消耗 1 次文本请求）":
    "Describe your goal in one line; the feature is picked and the prompt filled in (1 text request)",
  "例：把背景换成海边沙滩 / 去掉画面右侧的水印 / 把标题文字改成「夏日特惠」/ 把这张图拆成图层":
    "e.g. replace the background with a beach / remove the watermark on the right / change the title to \"Summer Sale\" / split this image into layers",
  "点击展开/收起队列": "Expand / collapse the queue",
  "sk-xxxxxxxx（填写后自动保存到本机）": "sk-xxxxxxxx (saved locally once entered)",
  "模型名（如 nano-banana-2）": "Model name (e.g. nano-banana-2)",
  "例如 Klein 4B（本机）": "e.g. Klein 4B (local)",
  "ComfyUI 里 Workflow ▸ Export (API) 导出，或点下面的「导入 JSON…」":
    "Export from ComfyUI ▸ Workflow ▸ Export (API), or use “Import JSON…” below",
  "例如 4": "e.g. 4",
  "模型名（如 deepseek-flash）": "Model name (e.g. deepseek-flash)",
  "自定义图片分析模型名": "Custom vision model name",
  "模型名": "Model name",
  "补充要求（可留空，例：把手部改自然）": "Extra instructions (optional, e.g. make the hands natural)",

  /* ===== 功能名 / 描述 ===== */
  "扩写细节": "Expand details",
  "精简": "Shorten",
  "译成英文": "Translate to English",
  "优化表达": "Polish",
  "文生图": "Text to image",
  "用文字描述生成全新图像": "Create a new image from a text description",
  "描述你想生成的画面，例如：一只坐在窗台上的橘猫，午后阳光":
    "Describe the image, e.g. a ginger cat on a windowsill in the afternoon sun",
  "生 成": "Generate",
  "相似图": "Similar image",
  "基于主源画面生成相似但不同的新图": "Create a similar but different image from the main source",
  "主源": "Main source",
  "局部重绘": "Local redraw",
  "在选区内按提示词重绘，选区外保持原样（支持色框定位 + 结果裁剪）":
    "Redraw inside the selection from your prompt; outside stays untouched (color-box masking + result crop)",
  "描述要修改的内容，例如：把选中的物体换成白色陶瓷材质":
    "Describe the change, e.g. turn the selected object into white ceramic",
  "重 绘": "Redraw",
  "擦除": "Erase",
  "去水印": "Remove watermark",
  "移除物体/瑕疵并用周围背景无缝填补；未框选时对当前选中图层的范围执行（别名：去水印）":
    "Remove objects or blemishes and fill with surrounding background; with no selection the current layer's bounds are used (alias: remove watermark)",
  "擦 除": "Erase",
  "换色": "Recolor",
  "把选中区域的颜色改为指定颜色，保留明暗与材质": "Recolor the selection while keeping shading and texture",
  "换 色": "Recolor",
  "内容修图": "Content edit",
  "含改文字": "Text editing",
  "按描述修改选区内容：换物、改文字、调整细节（别名：高级修图）":
    "Edit the selection as described: replace objects, change text, refine details (alias: advanced retouch)",
  "描述修改内容，例如：把招牌上的文字改成「欢迎光临」": "Describe the edit, e.g. change the sign text to \"Welcome\"",
  "修 图": "Edit",
  "高清修复": "Enhance",
  "提升清晰度与细节，去除噪点与轻微模糊": "Improve clarity and detail, remove noise and slight blur",
  "修 复": "Enhance",
  "老照片修复": "Photo restoration",
  "修复划痕、折痕、褪色，还原老照片": "Repair scratches, creases and fading in old photos",
  "人像精修": "Portrait retouch",
  "自然精修人物皮肤与光影，保持人物特征": "Natural skin and lighting retouch while keeping identity",
  "精 修": "Retouch",
  "线稿上色": "Colorize",
  "为线稿/草图填充自然协调的颜色": "Fill line art and sketches with natural colors",
  "上 色": "Colorize",
  "艺术融合": "Art fusion",
  "把参考图的艺术风格融入主源画面": "Blend the reference style into the main image",
  "风格参考": "Style reference",
  "描述融合方式，例如：用水墨画的笔触重新演绎主体": "Describe the blend, e.g. restyle the subject with ink-brush strokes",
  "融 合": "Fuse",
  "原位合成": "Composite in place",
  "把资产图原位合入底图：位置与透视锁定、资产保形，只做接触处自然融合（不选资产 = 只统一画面光影）":
    "Composite assets into the base image in place: position and perspective locked, asset shape preserved, only contact areas blended (no asset selected = unify lighting only)",
  "底图": "Base image",
  "资产图": "Asset image",
  "描述每张资产放在哪里，例如：把资产1的杯子放在木桌右侧，资产2作为背景装饰（留空则由模型选合理位置）":
    "Describe where each asset goes, e.g. put the cup from asset 1 on the right of the wooden table; use asset 2 as background decoration (blank = model chooses)",
  "合 入": "Composite",
  "商品图": "Product shot",
  "以商品素材制作专业展示图（可附模特/背景）": "Create a professional product shot (optional model / background)",
  "模特图": "Model image",
  "背景图": "Background image",
  "制 作": "Create",
  "图像融合": "Image blend",
  "高级溶图": "Advanced blending",
  "把多张图片无缝合成为一张画面（别名：高级溶图）": "Blend multiple images seamlessly into one (alias: advanced blending)",
  "融合素材": "Blend sources",
  "扩图": "Outpaint",
  "向外扩展画面并同步扩展画布：AI 自然延展场景（新区域生成，原区域保持像素不变）":
    "Extend the image and canvas outward: AI continues the scene (new area generated, original pixels kept)",
  "扩 图": "Outpaint",
  "抠图去背景": "Remove background",
  "免抠图": "Cutout",
  "移除背景、只保留主体（透明背景输出；别名：免抠图）": "Remove the background and keep the subject (transparent output; alias: cutout)",
  "抠 图": "Cut out",
  "默认": "Default",
  "无资产 · 光影统一": "No asset · unify lighting",
  "带资产 · 画布对齐": "With asset · canvas aligned",
  "带资产 · 按描述放置": "With asset · place as described",
  "重绘": "Redraw",
  "修复": "Repair",
  "创意": "Creative",
  "结构": "Structure",

  /* ===== 运行期常用文案 ===== */
  "请先打开一个文档": "Open a document first",
  "自定义…": "Custom…",
  "已取消": "Cancelled",
  "已自动保存": "Saved automatically",
  "参考图": "Reference image",
  "失败": "Failed",
  "点击放大预览": "Click to preview",
  "结果": "Result",
  "当前画面": "Current image",
  "运行中…": "Running…",
  "运行中": "Running",
  "等待": "Waiting",
  "重新生成": "Regenerate",
  "请先填写提示词": "Enter a prompt first",
  "插入为新图层": "Insert as new layer",
  "正在运行，结束后可插入": "Running — insert available when it finishes",
  "没有可插入的结果图（任务失败或文件已被清理）": "No result image to insert (task failed or file was cleaned up)",
  "任务未完成，但结果图已归档，可插入": "Task did not finish, but its image is archived and can be inserted",
  "上次运行未完成（Photoshop 已关闭或中断）": "Last run did not finish (Photoshop closed or interrupted)",
  "☆ 收藏": "☆ Favorite",
  "★ 已收藏": "★ Favorited",
  "选中图层": "Selected layer",
  "请先打开要拆分的文档": "Open a document to split first",
  "正在导出画面…": "Exporting image…",
  "插入": "Insert",
  "分层": "Layers",
  "背景": "Background",
  "AI 结果": "AI result",
  "测试失败": "Test failed",
  "已保存": "Saved",
  "密钥已保存到本机": "Key saved locally",
  "密钥保存失败（见日志）": "Failed to save key (see log)",
  "请先填写 API Key": "Enter an API key first",
  "请填写 Base URL": "Base URL is required",
  "国内": "China",
  "国外": "Global",
  "跟随图像服务模型": "Follow image service model",
  "跟随生成 / 图像服务": "Follow generation / image service",
  "跟随文本服务": "Follow text service",
  "请先解析": "Parse first",
  "生成域": "Generate",
  "编辑域": "Edit",
  "画布": "Canvas",
  "选区／画布": "Selection / canvas",
  "自动取自 PS 当前": "Auto from Photoshop",
  "＋ 当前图层": "+ Current layer",
  "本地模型": "Local model",
  "尚无运行记录": "No runs yet",
  "分割": "Segment",
  "测试": "Test",

  /* ===== 功能面板 / 参数 ===== */
  "提示词（必填）": "Prompt (required)",
  "提示词（可选）": "Prompt (optional)",
  "提示词（内置模板）": "Prompt (built-in template)",
  "补充提示（可选）": "Extra prompt (optional)",
  "补充提示（可选） · 已填写": "Extra prompt (optional) · filled",
  "替换原文": "Replace text",
  "参数": "Parameters",
  "尺寸": "Size",
  "质量": "Quality",
  "候选张数": "Candidates",
  "取 消": "Cancel",
  "参考图（含色框）": "Reference image (with color box)",
  "主源 *": "Main source *",
  "图像输入": "Image input",
  "定位选项": "Locate options",
  "色框标记定位（自动选醒目颜色描边并在提示词中说明）":
    "Color-box locating (auto outline in a vivid color and mention it in the prompt)",
  "结果裁剪到选区（选区外保留原图）": "Crop result to selection (keep the original outside it)",
  "此功能需要选区：请先用选区工具框出区域": "This feature needs a selection: draw one with a selection tool first",
  "当前：只分析选中图层的内容（其余透明）。执行拆图时仍以整个画面为底，各层按原位置对齐。":
    "Current: analyze only the selected layer (the rest transparent). Splitting still uses the whole image as the base and aligns each layer to its original position.",
  "⚠ 当前没有选中图层：请先在 PS 图层面板点选一个图层，或切回「当前画面」":
    "⚠ No layer selected: pick one in the Photoshop Layers panel, or switch back to “Current image”",
  "留空 = 完全由模型看图判断。也可补充偏好，例：只拆文字和 logo / 主体拆成人物与道具两层 / 忽略背景杂物":
    "Leave empty = the model decides from the image. You can add preferences, e.g. split only text and logo / split the subject into character and props / ignore background clutter",
  "运行中…再点「加入队列」会排队执行；队列条里可单独取消":
    "Running… clicking “Add to queue” will queue another run; cancel individual jobs in the queue bar",
  "＋ 加入队列": "+ Add to queue",
  "把本次结果作为新图层再插入一次（图层被删/想多处使用时）":
    "Insert this result again as a new layer (after deleting it, or to reuse it elsewhere)",
  "同参再跑一遍（产生新记录，原记录保留）": "Run again with the same settings (new record; the original is kept)",
  "收藏此任务（清理缓存时豁免）": "Favorite this job (exempt from cache cleanup)",
  "移除（改回自动取当前画面）": "Remove (back to automatic current image)",
  "改用本地图片": "Use a local image",
  "＋ 本地文件": "+ Local file",
  "+ 当前图层": "+ Current layer",
  "请填写提示词": "Enter a prompt",
  "当前画面（未导出）": "Current image (not exported)",
  "选中图层（未导出）": "Selected layer (not exported)",
  "（无，完全由模型看图判断）": "(none, the model decides from the image)",
  "层级顺序：列表越靠下 = 写入越晚 = 越上层（背景层恒在最底）；用每行的 ↑↓ 调整叠放顺序":
    "Layer order: lower in the list = written later = higher in the stack (background always at the bottom); use ↑↓ on each row to reorder",
  "✨ 智能分析补充候选": "✨ Smart analysis suggestions",
  "＋ 添加元素": "+ Add element",
  "② 蓝图（勾选要拆的层；名称与描述可直接修改）":
    "② Blueprint (check the layers to split; names and descriptions are editable)",
  "蓝图还是空的：点上方「✨ 智能分析补充候选」，或「＋ 添加元素」逐条手动填写。":
    "Blueprint is empty: use “✨ Smart analysis suggestions” above, or “+ Add element” to fill it in manually.",
  "自动按已选元素生成：移除所有拆出的元素后自然补全的底图（最后写入，置于最底层）":
    "Generated from the selected elements: a base image with every split element removed and naturally filled in (written last, at the bottom)",
  "开始拆图": "Start split",
  "③ 执行（并发生成 · 串行写入）": "③ Run (concurrent generation · serial writes)",
  "再拆一张（保留描述与蓝图）": "Split another (keep notes & blueprint)",
  "全部清空": "Clear all",
  "强度": "Strength",
  "中（推荐）": "Medium (recommended)",
  "轻（保留原图更多）": "Light (keeps more of the original)",
  "重（完全重渲染光影）": "Strong (fully re-renders lighting)",
  "强度通过结果图层的融合比例实现：轻=更多保留原图，重=完全采用重新渲染的光影":
    "Strength is applied as the blend ratio of the result layer: light = keeps more of the original, strong = fully uses the re-rendered lighting",
  "各层并发生成、串行写入新文档；背景层最后写入并置于最底层。完成后自动建图层组（每层独立计费 ×1）。":
    "Layers are generated concurrently and written serially into a new document; the background is written last and placed at the bottom. A layer group is created at the end (each layer billed ×1).",
  "两种用法：① 不添加资产——先在 PS 里把素材图层拖到目标位置摆好，直接点「合 入」，对已摆好的合成做自然融合（光影 / 边缘 / 接触阴影）；② 添加资产——在 PS 图层面板选中素材图层（可多选）后点「＋ 当前图层」，插件会把它们合并成一张与画布对齐的图（位置原样保留），模型只做融合、不再重新摆放":
    "Two ways to use: ① No assets — place the asset layers where you want them in Photoshop, then click Composite: the existing arrangement is blended naturally (lighting / edges / contact shadows); ② With assets — select the asset layers in the Photoshop Layers panel (multi-select) and click “+ Current layer”: they are merged into one canvas-aligned image (positions kept) and the model only blends, never repositions.",
  "补充说明（可选）": "Notes (optional)",
  "补充说明（可选） · 已填写": "Notes (optional) · filled",
  "云端模型": "Cloud models",
  "本地（ComfyUI）": "Local (ComfyUI)",
  "该本地预设已删除：设置 ▸ 本地 ComfyUI": "This local preset was deleted: Settings ▸ Local ComfyUI",
  "本地预设还没导入工作流：设置 ▸ 本地 ComfyUI": "Local presets have no workflow yet: Settings ▸ Local ComfyUI",
  "全部功能": "All features",
  "拆图对象": "Split target",
  "手动填写蓝图 →": "Write blueprint manually →",
  "预览将发送的画面": "Preview the image that will be sent",
  "自动取自 PS 当前选区／画布（无需手动选择）": "Taken from the current Photoshop selection / canvas",
  "未配置图像服务 · 点右上角 ⚙ 填写 API Key": "Image service not configured · open ⚙ to enter an API key",
  "未配置服务": "Service not configured",
  "本次结果（已归档到本机历史）": "This result (archived to local history)",
  "✨ 提示词助手": "✨ Prompt assistant",
  "📋 粘贴": "📋 Paste",
  "选区可选": "Selection optional",
  "（可框选局部，不选则整幅画面）": "(select an area, or leave it to process the whole image)",
  "未框选 · 按整幅画面处理 · ": "No selection · whole image · ",
  "扩图保留原图区域（挖空蒙版；默认关，关掉融合更自然）":
    "Keep the original area when expanding (punch a mask; off by default — off blends better)",
  "有新任务在跑，插入会在其落图之后执行":
    "A task is running — the insert will happen after it lands",
  "未框选区域：按整幅画面重绘（选区外无法单独保护；只想改局部请先框选）":
    "No selection: redrawing the whole image (areas outside a selection cannot be protected; select first to change just a part)",
  "从系统剪贴板粘贴（UXP 里 Cmd+V 可能无效，用这个）":
    "Paste from the system clipboard (Cmd+V may not work inside UXP — use this)",
  "从系统剪贴板粘贴（UXP 里 Ctrl+V 可能无效，用这个）":
    "Paste from the system clipboard (Ctrl+V may not work inside UXP — use this)",
  "剪贴板里没有文本（或剪贴板权限未生效）":
    "No text on the clipboard (or clipboard permission is not effective)",
  "已从剪贴板粘贴（Cmd+V 未生效的兜底路径）":
    "Pasted from the clipboard (fallback because Cmd+V did not take effect)",
  "已从剪贴板粘贴（Ctrl+V 未生效的兜底路径）":
    "Pasted from the clipboard (fallback because Ctrl+V did not take effect)",
  "✨ 智能分析画面（看图 · 文本 ×1）": "✨ Analyze the image (vision · text ×1)",
  "尚未导出画面（智能分析会自动导出；也可先点下方「预览」确认内容）":
    "Nothing exported yet (Smart analysis exports automatically; or click “Preview” below)",
  "尚未导入工作流": "No workflow imported yet",
  "未配置文本服务：智能分析需在 设置 ▸ 文本服务 填写 Key（也可先「手动填写蓝图」）":
    "Text service not configured: Smart analysis needs a key in Settings ▸ Text service (or write the blueprint manually)",
  "当前：分析整个画布的可见内容（含背景）。这是默认选项，绝大多数场景用它。":
    "Current: analyze the visible canvas including background. This is the default and right for most cases.",
  "暂无历史任务——运行任意功能后会自动归档到这里（仅存本机，可清理）":
    "No history yet — run any feature and results are archived here (local only, can be cleared)",
  "多张候选：并发生成，选一张插入，其余自动存入历史（可从历史再插入）":
    "Multiple candidates: generated concurrently; one is inserted, the rest go to history (and can be re-inserted)",
  "本地预设都不适用于当前功能（需要「文生图」能力）：设置 ▸ 本地 ComfyUI":
    "No local preset matches this feature (requires text-to-image): Settings ▸ Local ComfyUI",
  "本地预设都不适用于当前功能（需要「局部重绘」能力）：设置 ▸ 本地 ComfyUI":
    "No local preset matches this feature (requires inpainting): Settings ▸ Local ComfyUI",
  "跟随语言模型（其支持看图时）": "Follow the language model (when it supports vision)",

  "修图": "Edit",
  "精修": "Retouch",
  "上色": "Colorize",
  "融合": "Fuse",
  "抠图": "Cut out",
  "制作": "Create",
  "合入": "Composite",
  "位图": "Bitmap",

  /* ===== 功能说明「怎么用」 ===== */
  "直接写提示词描述画面 → 点「生 成」。上限 4 张候选（候选张数在参数里调，默认跟随设置）；多张时在结果卡里选一张插入，其余存入历史。":
    "Write a prompt describing the image → click Generate. Up to 4 candidates (adjust in Parameters; defaults follow Settings); with several, pick one in the result card to insert and the rest go to history.",
  "① 先框选参考区域（不选则用整个画面）② 可写补充说明描述变化方向 ③ 点「生 成」，得到相似但不同的新图。":
    "① Select a reference area (skip to use the whole image) ② optionally note the direction of change ③ click Generate to get a similar but different image.",
  "① 用选框/套索框出要改的区域 ② 填提示词描述改成什么 ③ 点「重 绘」。默认开启色框定位（更精准），结果默认裁剪回选区。":
    "① Select the area to change with marquee or lasso ② describe the change ③ click Redraw. Color-box locating is on by default (more precise) and the result is cropped back to the selection.",
  "① 框选要去掉的物体或水印（也可不框选：将自动以当前选中图层的范围为处理区域）② 点「擦 除」（补充提示可留空）③ 模型用周围背景无缝填补。":
    "① Select the object or watermark to remove (or skip: the current layer's bounds are used) ② click Erase (notes optional) ③ the model fills the area with the surrounding background.",
  "① 框选区域 ② 在参数里填目标颜色 ③ 点「换 色」。只改颜色，明暗、材质与纹理保持不变。":
    "① Select the area ② set the target color in Parameters ③ click Recolor. Only the color changes; shading, material and texture stay.",
  "① 框选（也可不选 = 整图）② 用自然语言描述要改什么（换物 / 改文字 / 调细节）③ 点「修 图」。":
    "① Select (or skip = whole image) ② describe the change in natural language (replace an object / edit text / refine details) ③ click Edit.",
  "打开要提质的小图/模糊图 →（可框选局部）→ 点「修 复」。想微调可在参数区展开内置模板改写。":
    "Open the small or blurry image → (optionally select an area) → click Enhance. Expand the built-in template in Parameters for finer control.",
  "打开老照片 → 点「修 复」。自动去划痕、折痕、褪色，保留人物面貌特征。":
    "Open the old photo → click Enhance. Scratches, creases and fading are repaired while faces are preserved.",
  "框选人物（或不选 = 整图）→ 点「精 修」。自然磨皮、保留皮肤质感与五官特征，不会换脸。":
    "Select the person (or skip = whole image) → click Retouch. Natural skin smoothing that keeps texture and facial features; no face swap.",
  "把线稿放在画布上 →（可框选局部）→ 点「上 色」。可在补充提示里写配色与风格要求。":
    "Place the line art on the canvas → (optionally select an area) → click Colorize. Add color and style notes if you like.",
  "① 主源取当前画面（可先框选）② 上传 1 张风格参考图 ③ 写融合方式或留空 ④ 点「融 合」。":
    "① Take the current image as the main source (select first if needed) ② upload one style reference ③ describe the blend or leave it blank ④ click Fuse.",
  "① 上传商品图（必需）② 可选上传模特图 / 背景图 ③ 点「制 作」，得到电商质感的展示图。":
    "① Upload the product image (required) ② optionally add a model / background ③ click Create for a commerce-ready shot.",
  "① 主源取当前画面 ② 上传 1–4 张融合素材 ③ 点「融 合」。布局由模型重新设计、位置可能被重排；要保形请用「原位合成」。":
    "① Take the current image ② upload 1–4 sources ③ click Fuse. The model re-lays out the scene and may move things; use Composite in place to keep positions.",
  "①（可选）框选要合成的区域，或点「改用本地图片」换底图 ② 上传 1–4 张资产图 ③ 写清每张资产放哪（留空由模型选合理位置）④ 点「合 入」。不传资产 = 只统一画面光影（强度轻/中/重）。":
    "① (Optional) select the target area, or switch the base image ② upload 1–4 assets ③ say where each asset goes (blank = model decides) ④ click Composite. No asset = unify lighting only (light / medium / strong).",
  "①（可选）先框选要扩展的方向 ② 在参数里设置四边扩展比例（默认各 25%）③ 点「扩 图」。画布同步扩展，原区域像素保持不变。":
    "① (Optional) select the direction to extend ② set the expansion ratio per side in Parameters (25% each by default) ③ click Outpaint. The canvas grows and original pixels stay unchanged.",
  "框选主体（或不选 = 整图）→ 点「抠 图」。输出透明背景主体，自动裁剪回选区。":
    "Select the subject (or skip = whole image) → click Cut out. Outputs a transparent-background subject, cropped back to the selection.",
  "未知（按不支持处理）": "Unknown (treated as unsupported)",
  "支持透明通道（真 alpha）": "Alpha supported (true alpha)",
  "不支持（拆图用纯色底 + 抠色）": "Not supported (Split uses solid background + color key)",

  /* ===== 模型描述 / 选项后缀 ===== */
  "基础 · 比例/1K": "basic · aspect/1K",
  "默认 · 比例/1K": "default · aspect/1K",
  "默认 · 最新 · 比例/1K": "default · latest · aspect/1K",
  "默认 · 最新 · 比例/1K · 支持透明": "default · latest · aspect/1K · alpha",
  "比例/1K": "aspect/1K",
  "最新": "latest",
  "1–4K · 支持透明": "1–4K · alpha",
  "1–4K · 最高质量": "1–4K · best quality",
  "1–4K · 最高质量 · 支持透明": "1–4K · best quality · alpha",
  "快速 · 仅比例": "fast · aspect only",
  "分辨率 1–4K 可选": "1–4K resolution",
  "1–4K 可选": "1–4K optional",
  "1–2K 可选": "1–2K optional",
  "1–4K · 含极端比例": "1–4K · extreme ratios",
  "1K · 含极端比例": "1K · extreme ratios",
  "2K · 含极端比例": "2K · extreme ratios",
  "4K · 含极端比例": "4K · extreme ratios",
  "最新 · 可分层/透明 · 1–4K": "latest · native layers · 1–4K",
  "支持看图 · 兼容层": "vision · compatibility layer",
  "V4.1 · 支持看图": "V4.1 · vision",
  "深度推理 · 纯文本": "deep reasoning · text only",
  "纯文本 · 需填接入点": "text only · endpoint required",
  "支持看图 · 需填接入点": "vision · endpoint required",
  "支持看图 · 强推理": "vision · strong reasoning",
  "支持看图 · 快": "vision · fast",
  "纯文本": "text only",
  "支持看图 · 以控制台最新名为准": "vision · see vendor console for the latest name",
  "支持看图 · 性价比": "vision · cost effective",
  "支持看图": "vision",
  "纯文本 · 长上下文": "text only · long context",
  "纯文本 · 中文强": "text only · strong Chinese",
  "最稳": "most stable",
  "默认": "default",
  "最快": "fastest",
  "自动": "automatic",
  "自动 · 可微调模板": "automatic · editable template",
  "可选": "optional",
  "必需": "required",
  "无": "none",
  "通义千问（阿里云百炼 · 兼容模式）": "Qwen (Alibaba Cloud Bailian · compatible mode)",
  "智谱 GLM": "Zhipu GLM",
  "Kimi（月之暗面）": "Kimi (Moonshot)",
  "豆包（火山方舟）": "Doubao (Volcano Ark)",
  "国内线路": "China",
  "全球线路": "Global",
  "gpt-image 系列": "gpt-image series",
  "nano-banana 系列": "nano-banana series",
  /* ===== 扩图参数 ===== */
  "扩展 %": "Expand %",
  "扩展 px": "Expand px",
  "扩展方式": "Expansion mode",
  "按百分比（相对原图）": "By percentage (of original)",
  "按像素（绝对值）": "By pixels (absolute)",
  "上": "Top",
  "右": "Right",
  "下": "Bottom",
  "左": "Left",
  "打开一个文档后可预览扩展后的画布尺寸": "Open a document to preview the expanded canvas size",

  /* ===== 二次确认（扩图超限等） ===== */
  "请确认": "Confirm",
  "扩图超出模型上限": "Outpaint exceeds the model limit",
  "这张图会先缩小再放大，效果可能打折": "The image will be downscaled then upscaled — quality may drop",
  "仍然继续": "Continue anyway",
  "返回调整": "Back to adjust",
  "取消": "Cancel",
  "是否仍然继续？": "Continue anyway?",
  "已取消：扩图超出模型上限，参数未提交（可调小扩展量后重试）":
    "Cancelled: the expansion exceeds the model limit, nothing was submitted (reduce it and retry)",
  "接口会先把参考图缩小、生成后再放大：细节和边缘容易发糊，扩展区也更容易跑偏。":
    "The service downscales the reference image, generates, then upscales: detail and edges soften, and the expanded area is more likely to drift.",
  "原图区域可能无法精确对齐；建议减小单侧扩展，或换 nano-banana-2 系列（最高 8:1）。":
    "The original area may not align exactly — reduce one side's expansion, or switch to nano-banana-2 (up to 8:1).",

  /* ===== 运行期提示（toast / 状态行 · 英文发行版补齐） ===== */
  "未框选、也无可用的图层范围（需选中一个普通图层）→ 将对整个画面执行":
    "No selection and no usable layer bounds (needs a normal layer selected) — running on the whole canvas",
  "扩图应用失败：未能定位原文档（文档可能已被关闭，请检查后重试）":
    "Expand failed: the original document could not be located (it may be closed — check and retry)",
  "入队时的选区未能保存，为避免改错区域已跳过（请重新加入队列）":
    "The selection could not be saved when queued, so this item was skipped to avoid editing the wrong area (queue it again)",
  "保留补充说明、拆图对象和蓝图里的元素，只清空上一次的生成结果":
    "Keeps the note, split target and blueprint items; clears only the previous result",
  "可选：对背景补全的额外要求（如「保留地面投影」，留空即可）":
    "Optional: extra requirements for the background fill (e.g. keep the ground shadow; leave empty if none)",
  "目标文档创建异常：拿到了原文档本身，已中止（原文档未改动）":
    "Document creation failed: the original document was returned instead, so the operation was aborted (original untouched)",
  "请先在设置 ▸ 服务接入中配置图像服务 API Key":
    "Configure the image service API key first (Settings ▸ Service)",
  "未配置文本服务：请到 设置 ▸ 文本服务 填写 Key":
    "Text service not configured: add a key in Settings ▸ Text service",
  "未配置文本服务：请到 右上角 ⚙ 设置 ▸ 服务接入 ▸ 文本服务 填写 API Key 与模型":
    "Text service not configured: open ⚙ Settings ▸ Service ▸ Text service and fill in the API key and model",
  "图片分析模型不支持看图，已改用「补充说明」做文字分析…":
    "The analysis model does not support vision, so the note is used for text-only analysis…",
  "将删除未收藏任务的结果图与记录；★ 收藏的任务豁免":
    "Deletes results and records of every unstarred task; ★ starred tasks are kept",
  "扩展量为 0：请至少为一个方向设置大于 0 的数值":
    "Expansion is 0: set a value greater than 0 for at least one side",
  "扩展后画布过大（上限 8000px），请减小扩展量":
    "The expanded canvas would exceed 8000 px: reduce the expansion",
  "智能分析失败：可改用手动填写（蓝图列表可直接编辑）":
    "Smart analysis failed: fill it in manually (the blueprint list is editable)",
  "为缺缩略图的旧记录补图（会逐张短暂打开归档图片）":
    "Backfill thumbnails for old records (each archived image is opened briefly)",
  "发给文本模型看图分析，识别可拆分的元素并填入蓝图":
    "Send the image to the text model so it can find splittable elements and fill the blueprint",
  "连补充说明和蓝图一起清空，回到第一次使用的状态":
    "Clears the note and blueprint too, back to a first-run state",
  "找不到结果图层：请在图层面板选中结果图层后重试":
    "Result layer not found: select the result layer in the Layers panel and retry",
  "局部重做完成：仅重绘框内区域（其余像素未改动）":
    "Partial redo done: only the area inside the box was repainted (other pixels untouched)",
  "（记得检查 API Key 是否属于该平台）":
    "(check that the API key belongs to this provider)",
  "未对位（原图里找不到可信位置，保留模型缩放）":
    "Not aligned (no reliable match in the original, keeping the model scale)",
  "解析结果无法识别，请换个说法或手动选择功能":
    "Could not parse that: rephrase it or pick the feature manually",
  "原文档已关闭，编辑任务已跳过（请重新入队）":
    "The original document was closed, so this edit was skipped (queue it again)",
  "请先输入一句话，例如：把背景换成海边沙滩":
    "Type one line first, e.g. replace the background with a beach",
  "该结果不支持局部重做（缺少图层定位信息）":
    "This result does not support partial redo (missing layer position info)",
  "缓存位置已切换（旧位置内容保留为备份）":
    "Cache location changed (the old location is kept as a backup)",
  "已删除本机历史副本（PS 图层不受影响）":
    "Local history copy deleted (the Photoshop layers are untouched)",
  "删除本机历史副本（PS 中的图层不受影响）":
    "Delete the local history copy (layers in Photoshop are untouched)",
  "生成超时（10 分钟未完成，可稍后在历史中查看）":
    "Timed out after 10 minutes (check History later)",
  "本地 ComfyUI 未接入当前功能，请切回云端模型":
    "Local ComfyUI is not wired into this feature — switch back to a cloud model",
  "未取到合并图层，已中止（原文档未受影响）":
    "Could not get the merged layer, aborted (original document untouched)",
  "复制文档失败：未识别到临时文档，已中止（原文档未受影响）":
    "Document duplication failed: no temporary document found, aborted (original untouched)",
  "⚠ 本次没能保存选区通道，改用工作流自带蒙版（结果可能仍有硬边）":
    "⚠ The selection channel could not be saved this time; using the workflow's own mask instead (edges may still be hard)",
  "⚠ 有层是模型服务端限流失败的（excessive system load / 取图失败），不是本地出错。":
    "⚠ Some layers failed because the model service was rate-limited (excessive system load / image fetch failed), not a local error.",
  "这些层保留的是整幅生成图（没有蒙版）。建议把拆图模型换成 gpt-image-2 / 2.5 后重试。":
    "These layers kept the full generated image (no mask). Switch the split model to gpt-image-2 / 2.5 and retry.",
  "本地模型没有「局部重绘」工作流：设置 ▸ 本地 ComfyUI 添加「Klein 4B 局部重绘」模板，或把「本地局部重绘方式」改为整图重绘":
    "The local model has no local-redraw workflow: add the Klein 4B local-redraw template in Settings ▸ Local ComfyUI, or switch Local redraw mode to full-image redraw",
  "本地模型没有「参考图」工作流：设置 ▸ 本地 ComfyUI 添加「Klein 4B 参考图」模板":
    "The local model has no reference-image workflow: add the Klein 4B reference template in Settings ▸ Local ComfyUI",
  "本地模型没有「文生图」工作流：设置 ▸ 本地 ComfyUI 添加「Klein 4B 文生图」模板":
    "The local model has no text-to-image workflow: add the Klein 4B text-to-image template in Settings ▸ Local ComfyUI",
  "未选中图层：请先在 PS 图层面板中选中要添加的图层（可按住 Ctrl/⌘ 多选）":
    "No layer selected: pick the layers to add in the Photoshop Layers panel first (Ctrl/⌘ for multiple)",
  "（Key 已过期：请到平台续费或换新 Key，然后在设置 ▸ 图像服务 重新保存）":
    "(the key expired: renew or replace it on the platform, then save it again in Settings ▸ Image service)",
  "工作流里找不到正向提示词节点：把该节点标题改成 PROMPT，或在设置里填节点 ID":
    "No positive-prompt node in the workflow: rename that node's title to PROMPT, or enter its node ID in settings",
  "已自动退避重试过；若仍失败，等 1–2 分钟再点「再拆一张」即可（描述与蓝图会保留）。":
    "Automatic backoff retries already ran. If it still fails, wait 1–2 minutes and press Split again (your note and blueprint are kept).",
  "把一张成品图拆分为多个可编辑图层（看图分析 → 蓝图 → 逐层提取）":
    "Split a finished image into editable layers (analyze → blueprint → extract layer by layer)",
  "浏览器预览无法执行拆图，请在 Photoshop 面板中运行":
    "Splitting cannot run in the browser preview — open the panel inside Photoshop",
  "建议改用 nano-banana-3（支持分图层）或 gpt-image-2 / 2.5 系列。":
    "Switching to nano-banana-3 (native layers) or the gpt-image-2 / 2.5 series is recommended.",
  "拆图需要模型严格照做「纯洋红底 + 位置不变」。nano 系列常会重新构图，抠色容易失败——":
    "Splitting needs a model that follows \u201cflat magenta backdrop + unchanged position\u201d strictly. Nano models tend to recompose the scene, so keying often fails —",
  "张候选 —— 请在结果卡中选择一张插入（其余已存入历史）":
    " candidates — pick one to insert in the result card (the rest are saved to History)",
  "个候选（已合并去重，可勾选 / 改名 / 增删）":
    " candidates (merged and de-duplicated; tick, rename, add or remove)",
  "张 · 来源：PS 选中图层（可多选）或本地文件":
    " image(s) · source: selected Photoshop layers (multi-select) or local files",
  "从磁盘选择图片（png / jpg / webp）":
    "Choose an image from disk (png / jpg / webp)",
  "选择一种改写方式（消耗 1 次文本请求）":
    "Pick a rewrite mode (uses 1 text request)",
  "请先在提示词框输入内容，再让助手改写":
    "Type something in the prompt box before asking the assistant to rewrite it",
  "已替换 ✓（可继续让助手改写）":
    "Replaced ✓ (you can keep rewriting)",
  "建议已生成 · 「替换原文」应用，或换一种方式再生成":
    "Suggestion ready · apply it with Replace text, or generate another way",
  "在 PS 图层面板选中图层（可多选）后点此直接加入，无需先导出文件":
    "Select layers in the Photoshop Layers panel (multi-select) and click here — no export needed",
  "正在导出 PS 选中图层…（可多选；图层多时逐张导出）":
    "Exporting the selected layers… (multi-select; many layers export one by one)",
  "正在把选中图层合并为一张画布对齐的资产图…":
    "Merging the selected layers into one canvas-aligned asset image…",
  "用文本服务改写/扩写/翻译提示词（每次消耗 1 次文本请求）":
    "Rewrite, expand or translate the prompt with the text service (1 text request each)",
  "留空 = 使用内置模板（上方灰字即内置模板，可微调后生效）":
    "Empty = use the built-in template (the grey text above is it; tweak it to override)",
  "描述要修改的内容…": "Describe what to change…",
  "补充要求（可留空）…": "Extra requirements (optional)…",
  "（无需手动选择）": " (no manual selection needed)",
  "（此功能固定开启）": " (always on for this feature)",

  /* ===== 拆图：模型能力提示 ===== */
  "拆图需要模型严格照做「纯洋红底 + 位置不变」。nano 系列常会重新构图，抠色容易失败——建议改用 nano-banana-3（支持分图层）或 gpt-image-2 / 2.5 系列。":
    "Splitting needs a model that follows \u201cflat magenta backdrop + unchanged position\u201d strictly. Nano models tend to recompose the scene, so keying often fails — nano-banana-3 (native layers) or gpt-image-2 / 2.5 is recommended.",

  /* ===== 自检向导 ===== */
  "批量": "Batch",
  "环境自检": "Environment check",
  "装好后先跑一遍：PS 版本、API Key、文本服务、本地 ComfyUI、历史目录。失败项右侧有直达设置的按钮；全部只读探测，不会产生生成费用。":
    "Run this once after installing: Photoshop version, API key, text service, local ComfyUI, history folder. Failing rows have a button that jumps to the right setting; all checks are read-only and never bill a generation.",
  "‹ 关闭": "‹ Close",
  "检查 PS 版本、API Key、文本服务、本地 ComfyUI 与历史目录": "Check the Photoshop version, API key, text service, local ComfyUI and history folder",
  "重新检测": "Run checks again",
  "复制诊断": "Copy diagnostics",
  "「复制诊断」导出的是版本、配置摘要和最近日志，Key 已隐藏、路径里的用户名已替换，可直接发给 psspark-feedback@hotmail.com。":
    "“Copy diagnostics” exports the version, a config summary and recent log lines. Keys are masked and usernames in paths are replaced, so it is safe to send to psspark-feedback@hotmail.com.",
  "Photoshop 版本": "Photoshop version",
  "网络通道": "Network",
  "图像服务 API Key": "Image service API key",
  "文本服务（可选）": "Text service (optional)",
  "本地 ComfyUI（可选）": "Local ComfyUI (optional)",
  "历史目录": "History folder",
  "通过": "Pass",
  "注意": "Notice",
  "失败": "Failed",
  "可忽略": "Optional",
  "检测中…": "Checking…",
  "检测中…（网络项可能需要几秒）": "Checking… (network items may take a few seconds)",
  "点「重新检测」开始": "Click “Run checks again” to start",
  "去填写": "Set key",
  "去设置": "Open settings",
  "去配置": "Configure",
  "去检查": "Check",
  "去适配": "Adapt",
  "去处理": "Fix",
  "需升级 Photoshop": "Upgrade Photoshop",
  "查看要求": "View requirements",
  /* 自检动态文案（t() 模板：{占位符} 由 vars 替换） */
  "浏览器预览环境，装到 PS 面板后会检查": "Browser preview — checked once loaded in the Photoshop panel",
  "读不到版本号（面板能加载说明 ≥ {min}，可忽略）；如要核对，看菜单 帮助 ▸ 系统信息":
    "Cannot read the version (the panel loading already means ≥ {min}, safe to ignore); to verify, see Help ▸ System Info",
  "Photoshop {v}（要求 ≥ {min}）": "Photoshop {v} (requires ≥ {min})",
  "Photoshop {v} 低于 {min}，插件无法运行；请升级 Photoshop":
    "Photoshop {v} is below {min}; the plugin cannot run — please upgrade Photoshop",
  "未填写。没有 Key 只能使用本机 ComfyUI": "Not set. Without a key only local ComfyUI is available",
  "Key 已保存，但服务地址为空": "Key is saved, but the service URL is empty",
  "连接正常 · {base} · {ms}ms": "Connected · {base} · {ms}ms",
  "Key 无效（HTTP {status}）· 到后台核对 Key 或切换节点":
    "Invalid key (HTTP {status}) · check the key in the console or switch node",
  "Key 可用（鉴权已通过，HTTP {status} 为参数类响应）· {ms}ms":
    "Key works (auth passed; HTTP {status} is a parameter-class response) · {ms}ms",
  "连不上 {base}：{err}（检查网络 / 代理 / 节点地址）":
    "Cannot reach {base}: {err} (check network / proxy / node URL)",
  "未配置：拆图蓝图、提示词助手、一句话定位不可用；只做生成/编辑可以忽略":
    "Not configured: splitting blueprints, prompt assistant and one-sentence picking are unavailable; ignore if you only generate/edit",
  "已配置": "Configured",
  "已配置（未验证）": "Configured (not verified)",
  "未配置本地模型：不影响云端功能，需要本机出图时再配":
    "No local model configured: cloud features are unaffected; configure it when you need local generation",
  "模型 {f}": "model {f}",
  "{name}（缺 {items}）": "{name} (missing {items})",
  "、": ", ",
  "；": "; ",
  " 等 {n} 个预设": " and {n} more presets",
  "连不上：{names}{more}（先启动 ComfyUI，或核对地址 127.0.0.1 / 局域网 IP）":
    "Cannot connect: {names}{more} (start ComfyUI first, or check the address 127.0.0.1 / LAN IP)",
  "{list} · 点「适配本机模型」或补模型/节点":
    "{list} · click “Adapt local models” or add the missing models/nodes",
  "在线并可跑：{names}{more}": "Online and runnable: {names}{more}",
  "未配置服务地址，跳过": "No service URL configured, skipped",
  "直连正常（{ms}ms）{helper}": "Direct connection OK ({ms}ms){helper}",
  " · 另检测到本地代理": " · local proxy also detected",
  "（代理模式：{mode}）": " (proxy mode: {mode})",
  "直连被阻断": "Direct connection blocked",
  "未执行": "not run",
  "未初始化（不影响生成，结果只留在图层）":
    "Not initialised (generation still works; results stay on the layer only)",
  "可写：{path}": "Writable: {path}",
  "不可写：{err}（在设置 ▸ 历史记录里换一个目录）":
    "Not writable: {err} (choose another folder in Settings ▸ History)",
  "自检本身出错": "Self-check failed internally",
  "未知错误": "Unknown error",
  "有 {bad} 项没通过{rest}；按每行右侧的按钮处理":
    "{bad} check(s) failed{rest}; use the buttons on the right of each row",
  "，{warn} 项待确认": ", {warn} to review",
  "基础功能可用，{warn} 项可选未配置": "Basic features are ready; {warn} optional item(s) not configured",
  "全部通过（{ok} 项）": "All passed ({ok})",
  "PS Spark 诊断包 {time}": "PS Spark diagnostics {time}",
  "{k}：{v}": "{k}: {v}",
  "版本": "Version",
  "环境": "Environment",
  "语言": "Language",
  "图像服务": "Image service",
  "图像 Key": "Image key",
  "文本服务": "Text service",
  "本地预设": "Local presets",
  "已配置": "Configured",
  "未配置": "Not configured",
  "{n} 个": "{n}",
  "自检结果：": "Self-check results:",
  "最近日志：": "Recent log:",
  "当前环境不支持写剪贴板": "Clipboard writing is not supported in this environment",
  "诊断信息已复制（不含 Key，可直接发给反馈邮箱）":
    "Diagnostics copied (no keys included; safe to send to the feedback mailbox)",
  "已保存诊断文件：{path}": "Diagnostics saved to: {path}",
  "导出失败：{err}": "Export failed: {err}",

  /* 批量动态文案（t() 模板） */
  "已选文件夹：{path} · {n} 张图": "Folder selected: {path} · {n} image(s)",
  "选择文件夹失败：{err}": "Failed to choose folder: {err}",
  "已读 CSV：{name} · {rows} 行 · 列：{cols}{same}": "CSV loaded: {name} · {rows} row(s) · columns: {cols}{same}",
  " · 同目录 {n} 张图": " · {n} image(s) in the same folder",
  "读取 CSV 失败：{err}": "Failed to read CSV: {err}",
  "输出目录：{path}": "Output folder: {path}",
  "选择输出目录失败：{err}": "Failed to choose output folder: {err}",
  "请选择功能": "Choose a tool",
  "先选择源文件夹（或换成 CSV）": "Choose a source folder first (or switch to CSV)",
  "先选择 CSV 文件": "Choose a CSV file first",
  "找不到文件：{fname}": "File not found: {fname}",
  "第 {i} 条没有源图（功能「{tool}」需要图片）": "Job {i} has no source image (the tool “{tool}” needs an image)",
  "任务超过 2000 条，请拆小批（当前 {n} 条）": "More than 2000 jobs — split it into smaller batches (currently {n})",
  "共 {total} 条 · 带源图 {withImg} 条 · 纯生成 {pure} 条 · 输出 {fmt} · 模型 {model}{follow} · {outDir}":
    "{total} job(s) · {withImg} with source · {pure} text-only · output {fmt} · model {model}{follow} · {outDir}",
  "未定": "unset",
  "（跟随设置）": " (follow settings)",
  "目录已选": "output folder selected",
  "未选输出目录": "no output folder selected",
  "（新建画布）": "(new canvas)",
  "（无提示词）": "(no prompt)",
  "…… 其余 {n} 条运行时逐条显示": "… {n} more shown one by one while running",
  " 等 {n} 条": " and {n} more",
  "已规划 {n} 条任务，确认后点「开始批量」": "Planned {n} job(s); review then click “Start batch”",
  "打不开源图：{name}": "Cannot open source image: {name}",
  "新建画布失败": "Failed to create canvas",
  "功能不存在：{tool}": "Tool not found: {tool}",
  "未选择输出目录": "No output folder selected",
  "未执行（可能有其它运行占用）": "Not run (another run may be in progress)",
  "没有可执行的任务": "No runnable jobs",
  "先选择输出目录": "Choose an output folder first",
  "画布 {size}": "canvas {size}",
  "批量结束：成功 {ok} · 失败 {err} · 跳过 {skip} · 用时 {sec}s":
    "Batch finished: {ok} succeeded · {err} failed · {skip} skipped · {sec}s elapsed",
  "正在取消…（当前这条跑完就停）": "Cancelling… (stops after the current job)",
  "{state} {done} / {total}（{pct}%）": "{state} {done} / {total} ({pct}%)",
  "已结束": "Finished",
  "已选：{path} · {n} 张图（只读一层）": "Selected: {path} · {n} image(s) (top level only)",
  "选择装源图的文件夹；支持 PNG / JPG / PSD / TIFF / WebP。输出另选目录，不覆盖原图。":
    "Choose the folder containing the source images; supports PNG / JPG / PSD / TIFF / WebP. Output goes to a separate folder and never overwrites the originals.",
  "已读：{name} · {rows} 行 · 列：{cols} · 可用源图 {n} 张（CSV 同目录，只读一层）":
    "Loaded: {name} · {rows} row(s) · columns: {cols} · {n} source image(s) available (same folder as the CSV, top level only)",
  "列名：file / prompt / model / size / tool / output，其余列作为占位符。单元格里用 | 分隔多值可展开矩阵。file 列相对 CSV 所在目录。":
    "Columns: file / prompt / model / size / tool / output; any other column can be used as a placeholder. Separate multiple values in a cell with | to expand a matrix. The file column is relative to the CSV folder.",
  "没读到同目录的图：先切到「文件夹」选一次源图目录，再切回「CSV 清单」，file 列就能对上。":
    "No images found in the same folder: switch to Folder, pick the source folder once, then switch back to CSV list so the file column can resolve.",
  "提示词模板：{{name}} 取文件名，CSV 里任意列都能当占位符，例如：把背景换成{{scene}}，主色{{color}}":
    "Prompt template: {{name}} is the file name; every CSV column can be used as a placeholder, e.g. replace the background with {{scene}}, main colour {{color}}",
  "建议用「相似图 / 抠图 / 局部重绘 / 文生图」；需要选区的功能（换色等）在没有选区的源图上会逐条失败并记在结果里。":
    "Recommended tools: Similar image / Cut out / Inpaint / Text to image; tools that need a selection (e.g. recolour) fail row by row on images without a selection, and the errors are recorded in the results.",
  "输出到：{path}": "Saving to: {path}",
  "另存到独立目录，不覆盖源文件；同名自动加 -2、-3。":
    "Saved into a separate folder; source files are never overwritten; duplicates get -2, -3 automatically.",
  "PSD（保留图层）": "PSD (keep layers)",
  "可用：{index} 序号 · {name} 源文件名 · {{列名}}；非法字符自动替换。":
    "Available: {index} sequence · {name} source file name · {{column}}; invalid characters are replaced automatically.",
  "串行执行：每条 = 打开源图 → 跑一次当前功能 → 导出 → 关文档。失败不中断，结束后看下面列表。":
    "Runs serially: each job = open source image → run the current tool once → export → close document. Failures do not stop the batch; see the list below when finished.",
  "把背景换成{{scene}}，主色{{color}}": "Replace background with {{scene}} · main colour {{color}}",
  "红|蓝": "red|blue",
  "海边|室内": "beach|indoor",
  "把商品放到{{scene}}里，主光{{color}}": "Place product in {{scene}} · key light {{color}}",
  "暖光|冷光": "warm|cool",
  "棚拍": "studio",
  "模板已保存：{path}（file 列填文件夹里的文件名）":
    "Template saved: {path} (put file names from the folder in the file column)",
  "保存模板失败：{err}": "Failed to save template: {err}",

  /* ===== 批量 ===== */
  "1 · 选择输入": "1 · Source",
  "2 · 任务": "2 · Job",
  "3 · 输出": "3 · Output",
  "文件夹": "Folder",
  "CSV 清单": "CSV list",
  "选择源文件夹…": "Choose source folder…",
  "重新选择文件夹…": "Choose another folder…",
  "选择 CSV 文件…": "Choose CSV…",
  "重新选择 CSV…": "Choose another CSV…",
  "选择输出目录…": "Choose output folder…",
  "重新选择输出目录…": "Choose another output folder…",
  "功能": "Tool",
  "提示词模板": "Prompt template",
  "格式": "Format",
  "命名模板": "Name template",
  "预览任务": "Preview jobs",
  "开始批量": "Start batch",
  "取消批量": "Cancel batch",
  "等待": "Waiting",
  "运行中": "Running",
  "完成": "Done",
  "跳过": "Skipped",
  "生成 CSV 模板…": "Save CSV template…",
  "只保留画面中的主体（人物／商品／物体），完整移除背景并输出透明背景图像；主体边缘干净自然（发丝等细节保留），不要改变主体的颜色、质感与细节；背景区域必须完全透明。":
    "Keep only the subject (person / product / object), remove the background completely and output a transparent image; edges must be clean and natural (hair details preserved); do not change the subject's colour, texture or details; the background must be fully transparent.",
  /* ===== 拆图页（动态文案） ===== */
  "… 进行中": "… running",
  "✓ 成功": "✓ Done",
  "✗ 失败": "✗ Failed",
  "生成中…": "Generating…",
  "写入中…": "Writing…",
  "正在停止…": "Stopping…",
  "已停止": "Stopped",
  "已停止（未执行）": "Stopped (not started)",
  "已停止（未写入）": "Stopped (not written)",
  "停止（已完成层保留）": "Stop (keep finished layers)",
  "已生成（{s} 秒），等待写入": "Generated ({s}s), waiting to write",
  "服务端限流，等待 {s} 秒后重试（{k}/{n}）": "Server rate limit — retrying in {s}s ({k}/{n})",
  "用时 {s} 秒": "took {s}s",
  "对回原图位置（{w}×{h} @ {l},{tp}）": "Aligned to original position ({w}×{h} @ {l},{tp})",
  "纯色底抠图": "keyed from flat background",
  "模型未给纯色底": "model ignored the flat key color",
  "抠色失败": "keying failed",
  "透明底直落": "native transparency",
  "模型未给透明底": "model gave no transparency",
  "原图色彩": "original colors",
  "模型颜色": "model colors",
  "整幅保留（未抠出）": "full image kept (not keyed)",
  "写入失败：Photoshop 正忙（可能有未关闭的对话框），关掉后可从历史重新插入": "Write failed: Photoshop is busy (a dialog may be open). Close it, then re-insert from History",
  "写入时 Photoshop 拒绝了某条命令（文档状态特殊），该层已跳过，可从历史重新插入": "Photoshop rejected a command while writing (unusual document state). This layer was skipped — re-insert it from History",
  "拆图失败：{err}": "Split failed: {err}",
  "智能分析失败：{err}": "Smart analysis failed: {err}",
  "⚠ {n} 层没拿到纯洋红底：模型没照做「只画元素 + 平铺洋红」的指令，这些层保留的是整幅生成图（没有蒙版）。建议把拆图模型换成 gpt-image-2 / 2.5 后重试。": "⚠ {n} layer(s) did not get a pure magenta background: the model ignored the “element only on flat magenta” instruction, so these layers keep the full generated image (no mask). Switch the Split model to gpt-image-2 / 2.5 and try again.",
  "⚠ {n} 层没返回透明底 PNG（模型给了不透明图，没有可用 alpha）：这些层保留的是整幅生成图（没有蒙版）。可重试一次；仍不行可改回支持纯色底抠色的模型。": "⚠ {n} layer(s) came back without a transparent PNG (opaque image, no usable alpha): these layers keep the full generated image (no mask). Try again once; if it persists, switch to a model that supports solid-background keying.",
  "⚠ 有层是模型服务端限流失败的（excessive system load / 取图失败），不是本地出错。已自动退避重试过；若仍失败，等 1–2 分钟再点「再拆一张」即可（描述与蓝图会保留）。": "⚠ Some layers failed due to server rate limiting (excessive system load / image fetch failed), not a local error. Automatic backoff retries were already attempted; if they still fail, wait 1–2 minutes and click “Split another” again (notes and blueprint are kept).",
  "完成（总耗时 {total} 秒）：成功 {ok} 层{err} · 已创建文档「{doc}」（图层组可再编辑；各层已归档到历史）": "Done (total {total}s): {ok} layer(s) succeeded{err} · created document “{doc}” (the layer group is editable; each layer is archived in History)",
  "失败 {n} 层": "{n} layer(s) failed",
  "将拆分的画面：当前文档 {w}×{h}（按可见内容导出）": "Image to split: current document {w}×{h} (exported from visible content)",
  "请先打开一个要拆分的文档": "Open a document to split first",
  "浏览器预览：界面可交互，执行需在 Photoshop 面板中": "Browser preview: the UI works, but running requires the Photoshop panel",
  "当前画面（合并可见）：整张画布上所有可见图层叠加后的样子，含背景与全部元素——适合整图分层": "Current image (merged visible): all visible layers on the canvas flattened, including background and every element — best for splitting a whole image",
  "选中图层：只把你在 PS 图层面板点中的那个图层单独导出，其余区域透明——适合画面元素太多、只想让模型盯住某个图层时": "Selected layer: exports only the layer selected in the Photoshop Layers panel, with the rest transparent — best when the image has too many elements and you want the model to focus on one layer",
  "已选中图层：「{name}」": "Selected layer: “{name}”",
  "已导出": "exported",
  "重新导出画面": "Re-export image",
  "已填写": "filled",
  "把{target}发给文本模型看图分析，识别可拆分的元素并填入蓝图": "Send the {target} to the text model for visual analysis, detect splittable elements and fill them into the blueprint",
  "不经过分析，直接进入蓝图，逐条填写要拆的元素（可随时用智能分析补充候选）": "Skip analysis and go straight to the blueprint to list elements manually (Smart analysis can add suggestions anytime)",
  "当前图片分析模型（{model}）为纯文本、不能看图：请在 设置 ▸ 文本服务 ▸「图片分析模型」中选择支持看图的模型；或填写「补充说明」按文字分析。": "The current vision model ({model}) is text-only and cannot see images: pick a vision-capable model in Settings ▸ Text service ▸ “Vision model”; or add Notes to analyze from text.",
  "图片分析模型：{model}（可在 设置 ▸ 文本服务 切换）": "Vision model: {model} (change in Settings ▸ Text service)",
  "浏览器预览无法导出画面": "Cannot export images in browser preview",
  "画面导出失败": "Image export failed",
  "当前画面（图层导出失败·已降级）": "Current image (layer export failed · degraded)",
  "选中图层（其余透明）": "Selected layer (rest transparent)",
  "已导出画面（见上方预览）；{note}": "Image exported (see preview above); {note}",
  "已导出画面（见上方预览）": "Image exported (see preview above)",
  "浏览器预览无法调用文本服务，请在 Photoshop 中运行（可先用「手动填写蓝图」熟悉流程）": "Browser preview cannot call the text service; run inside Photoshop (or use “Write blueprint manually” to explore the flow)",
  "画面导出失败，改为按文字描述分析：{err}": "Image export failed; analyzing from the text description instead: {err}",
  "图片分析模型不能看图（{model}）：请在 设置 ▸ 文本服务 ▸「图片分析模型」选择支持看图的模型，或填写「补充说明」后再分析。": "The vision model cannot see images ({model}): pick a vision-capable model in Settings ▸ Text service ▸ “Vision model”, or add Notes and analyze again.",
  "正在看图分析（文本请求 ×1）…": "Analyzing the image (text request ×1)…",
  "正在按描述分析（文本请求 ×1）…": "Analyzing from the description (text request ×1)…",
  "首次输出无法解析，正在重试…": "First output could not be parsed; retrying…",
  "智能分析完成（{src}）：新增 {n} 个候选（已合并去重，可勾选 / 改名 / 增删）": "Smart analysis done ({src}): {n} suggestion(s) added (merged and de-duplicated; tick, rename, add or remove)",
  "看图：{lab}": "vision: {lab}",
  "按文字描述": "from text description",
  "。注意：{note}": ". Note: {note}",
  "层 {n}": "Layer {n}",
  "⚠ 只勾选了背景层：拆图请至少勾选 1 个元素层（背景层是可选底图，可取消勾选）": "⚠ Only the background layer is checked: check at least 1 element layer (background is optional)",
  "已选 {n} 层{bg} · 将发送 {n} 次图像请求（并发 {conc} 路，写入串行）": "{n} layer(s) selected{bg} · {n} image request(s) will be sent (concurrency {conc}, serial writes)",
  "（含背景 {bg} 层）": " (incl. {bg} background)",
  "分析对象：{target} · 补充说明：{desc}": "Target: {target} · Notes: {desc}",
  "把画面（或选中图层）发给文本模型看图识别元素，候选合并进蓝图（不覆盖已有条目；已导出的画面会复用，不重复导出）": "Send the image (or selected layer) to the text model to detect elements and merge suggestions into the blueprint (existing entries are not overwritten; the already-exported image is reused, not exported again)",
  "最多 12 层": "Up to 12 layers",
  "背景层名称": "Background layer name",
  "层名（如：南瓜灯）": "Layer name (e.g. jack-o'-lantern)",
  "上移一层（更靠底层）": "Move up one (closer to bottom)",
  "下移一层（更靠上层）": "Move down one (closer to top)",
  "收起详细描述": "Collapse description",
  "展开详细描述": "Expand description",
  "描述该元素的外观（形状、颜色、材质、位置…）": "Describe this element's appearance (shape, color, material, position…)",
  "背景·最后": "Background · last",
  "移除该层": "Remove this layer",
  "请至少勾选 1 个元素层：只有背景层时不会拆图（背景层是可选底图）": "Check at least 1 element layer: with only the background nothing is split (the background is an optional base)",
  "原图导出失败": "Failed to export the original image",
  "拆图 · {name}": "Split · {name}",
  "拆图 · 背景": "Split · Background",
  "原图（参考）": "Original (reference)",
  "未能创建目标文档（可在设置中查看日志）": "Could not create the target document (see the log in Settings)",
  "目标文档尺寸异常（{w}×{h}，期望 {ew}×{eh}），已中止": "Target document has an unexpected size ({w}×{h}, expected {ew}×{eh}); aborted"

};

/* 组合型文案：正则 → 英文（$1… 为捕获组） */
I18N.patterns = [
  [/^候选 (\d+) 张$/, "Candidates $1"],
  [/^候选 (\d+)$/, "Candidates $1"],
  [/^(\d+) 张候选$/, "$1 candidates"],
  [/^(\d+) 张（默认 · 单张）$/, "$1 (default · single)"],
  [/^(\d+) 张（默认）$/, "$1 (default)"],
  [/^(\d+) 张$/, "$1"],
  [/^图像 ×(\d+)$/, "image ×$1"],
  [/^第 (\d+) 层$/, "Layer $1"],
  [/^本地 · (.+)$/, function (full, name) { return "Local · " + i18nText(name); }],
  [/^「(.+)」没有可用于当前功能的本地工作流（需要「(.+)」）：设置 ▸ 本地 ComfyUI$/,
    function (full, a, b) {
      return "\u201c" + i18nText(a) + "\u201d has no local workflow for this feature (needs " +
        i18nText(b) + "): Settings ▸ Local ComfyUI";
    }],
  [/^「(.+)」没有「(.+)」工作流：设置 ▸ 本地 ComfyUI$/,
    function (full, a, b) {
      return "\u201c" + i18nText(a) + "\u201d has no \u201c" + i18nText(b) +
        "\u201d workflow: Settings ▸ Local ComfyUI";
    }],
  [/^「(.+)」还没导入工作流：设置 ▸ 本地 ComfyUI$/,
    function (full, a) {
      return "\u201c" + i18nText(a) + "\u201d has no workflow yet: Settings ▸ Local ComfyUI";
    }],
  [/^本地模型 (\d+)$/, "Local model $1"],
  [/^将拆分的画面：当前文档 (.+?)（按可见内容导出）$/, "Image to split: current document $1 (visible content exported)"],
  [/^跟随设置（(.+)）$/, "Follow settings ($1)"],
  [/^模型: (.+)$/, "Model: $1"],
  [/^按钮「(.+)」$/, function (full, x) { return "Button \u201c" + i18nText(x) + "\u201d"; }],
  [/^特点：(.+)$/, function (full, x) { return "Highlights: " + i18nText(x); }],
  [/^怎么用：(.+)$/, function (full, x) { return "How to use: " + i18nText(x); }],
  [/^开销：(.+)$/, function (full, x) { return "Cost: " + i18nText(x); }],
  [/^(\d+) 个节点 · 未测试连接$/, "$1 nodes · not connected yet"],
  [/^画布 (\d+×\d+)$/, "Canvas $1"],
  [/^扩展后画布 (\d+)×(\d+)（原 (\d+)×(\d+) · 左 (\d+) \/ 右 (\d+) \/ 上 (\d+) \/ 下 (\d+) px）$/,
    "Expanded canvas $1×$2 (original $3×$4 · left $5 / right $6 / top $7 / bottom $8 px)"],
  /* 扩图超限二次确认（逐行翻译，见 app.js confirmOutpaintLimit） */
  [/^扩展后画布 (\d+)×(\d+) 超出「(.+)」的原生处理能力。$/,
    "Expanded canvas $1×$2 exceeds what \u201c$3\u201d can handle natively."],
  [/^· 超过上限 (\d+)px（当前 (\d+)px，多出 (\d+)px）$/,
    "· $1px above the limit (currently $2px, $3px over)"],
  [/^建议每边少扩约 (\d+)px，或改用支持更大画布的模型。$/,
    "Try expanding about $1px less per side, or switch to a model with a larger canvas."],
  [/^· 长宽比 ([\d.]+):1 超过该模型支持的 ([\d.]+):1$/,
    "· Aspect $1:1 exceeds this model's $2:1"],
  [/^(⚠ )?扩展后 (\d+)×(\d+) 超过该模型上限 (\d+)px，接口会先缩小再放大，细节可能变糊$/,
    function (full, mark, a, b, c) {
      return (mark || "") + "Expanded " + a + "×" + b + " exceeds this model's " + c +
        "px limit; it will be downscaled then upscaled, so detail may soften";
    }],
  [/^(⚠ )?长宽比 ([\d.]+):1 超出该模型支持（最大 ([\d.]+):1），可能无法精确对齐：建议减小单侧扩展，或换 nano-banana-2 系列（最高 8:1）$/,
    function (full, mark, a, b) {
      return (mark || "") + "Aspect " + a + ":1 is beyond this model's max " + b +
        ":1, so alignment may drift — reduce one side, or switch to nano-banana-2 (up to 8:1)";
    }],
  [/^文档 (\d+×\d+)$/, "Document $1"],
  [/^本地预设都不适用于当前功能（需要「(.+)」能力）：设置 ▸ 本地 ComfyUI$/,
    function (full, x) { return "No local preset matches this feature (requires " + i18nText(x) + "): Settings ▸ Local ComfyUI"; }],
  [/^已选中图层：「(.+)」$/, function (full, x) { return "Selected layer: \u201c" + x + "\u201d"; }],
  [/^图片分析模型：(.+)（可在 设置 ▸ 文本服务 切换）$/,
    function (full, x) { return "Vision model: " + x + " (change in Settings ▸ Text service)"; }],
  [/^(.+) · 用时 (\d+) 秒$/, "$1 · took $2s"],
  [/^用时 (\d+) 秒(?: · (.+))?$/, function (full, s, tail) {
    if (!tail) return "took " + s + "s";
    return "took " + s + "s · " + String(tail).split(" · ")
      .map(function (x) { return i18nText(x); }).join(" · ");
  }],
  [/^抠色失败（保留模型输出）$/, "keying failed (kept model output)"],
  [/^模型未给纯色底$/, "model ignored the flat key color"],
  [/^写入失败：Photoshop 正忙.*$/, "Write failed: Photoshop is busy (a dialog may be open). Close it, then re-insert from History"],
  [/^写入时 Photoshop 拒绝了某条命令.*$/, "Photoshop rejected a command while writing (unusual document state). This layer was skipped — re-insert it from History"],
  [/^纯色底抠图$/, "chroma-key cutout"],
  [/^原图色彩$/, "original colors"],
  [/^模型颜色$/, "model colors"],
  [/^(.+) · 共 (\d+) 张（选中的已插入，其余在历史）$/, "$1 · $2 total (one inserted, rest in history)"],
  [/^(.+) \*$/, function (full, x) { return i18nText(x) + " *"; }],
  [/^自动取自 PS 当前(.+)（也可改用本地图片或选中图层）$/,
    function (full, x) { return "Taken from the current Photoshop " + i18nText(x) + " (or use a local image / selected layer)"; }],
  [/^自动取自 PS 当前(.+)（无需手动选择）$/,
    function (full, x) { return "Taken from the current Photoshop " + i18nText(x); }],
  [/^支持 (\d+)~(\d+) 张 · 来源：PS 选中图层（可多选）或本地文件$/,
    "Supports $1–$2 images · from selected Photoshop layers (multi-select) or local files"],
  [/^提示：(.+)$/, function (full, x) { return "Note: " + i18nText(x); }],
  [/^分析对象：(.+?) · 补充说明：(.+)$/,
    function (full, a, b) { return "Target: " + i18nText(a) + " · Notes: " + i18nText(b); }],
  [/^(.+) · 最后$/, function (full, x) { return i18nText(x) + " · last"; }],
  [/^(.+)·\s*最后$/, function (full, x) { return i18nText(x) + " · last"; }],
  [/^⚠ 只勾选了背景层：拆图请至少勾选 1 个元素层（背景层是可选底图，可取消勾选）$/,
    "⚠ Only the background layer is checked: check at least 1 element layer (background is optional)"],
  [/^已选 (\d+) 层(?:（含背景 (\d+) 层）)? · 将发送 (\d+) 次图像请求（并发 (\d+) 路，写入串行）$/,
    function (full, n, bg, c, conc) {
      return "Selected " + n + " layer(s)" + (bg ? " (incl. " + bg + " background)" : "") +
        " · " + c + " image request(s) (concurrency " + conc + ", serial writes)";
    }],
  [/^编辑域 · (.+)$/, function (full, x) { return "Edit · " + i18nText(x); }],
  [/^需要选区$/, "Selection required"],
  [/^语言模型 (.+?) 支持看图 → 图片分析自动跟随（两者联动） · 当前生效：(.+)$/,
    "Language model $1 supports vision → image analysis follows automatically · active: $2"],
  [/^全部 (\d+)$/, "All $1"],
  [/^成功 (\d+)$/, "Succeeded $1"],
  [/^失败 (\d+)$/, "Failed $1"],
  /* 数字 + 片段拼接（英文发行版补齐） */
  [/^(\d+)张候选 —— 请在结果卡中选择一张插入（其余已存入历史）$/,
    "$1 candidates — pick one to insert in the result card (the rest are in History)"],
  [/^(\d+)个候选（已合并去重，可勾选 \/ 改名 \/ 增删）$/,
    "$1 candidates (merged and de-duplicated; tick, rename, add or remove)"],
  [/^(\d+)张 · 来源：PS 选中图层（可多选）或本地文件$/,
    "$1 image(s) · source: selected Photoshop layers (multi-select) or local files"],
  [/^(\d+) 个图层导出失败：(.*)$/, "$1 layer(s) failed to export: $2"],
  [/^未框选 · 按整幅画面处理 · (.+)$/,
    function (full, x) { return "No selection · whole image · " + i18nText(x); }],
  [/^★ 收藏 (\d+)$/, "★ Favorites $1"],
  /* 开源提示条（可点击仓库地址拼在中间，整句不命中分段规则） */
  [/^已开源 · (.+) · 如购买请退款$/, "Open source · $1 · refund if you paid"],
  [/^即将开源 · (.+) · 如购买请退款$/, "Open source soon · $1 · refund if you paid"],
  [/^点击打开源码仓库（(.+)）：(.+)$/, "Open the source repository ($1): $2"],
  [/^仓库已建、暂未公开：(.+)$/, "Repository created, not public yet: $1"]
];

/* 中文原文 → 英文：精确词典 → 组合规则 → 括号内描述翻译；都不命中则原样返回 */
function i18nText(zh) {
  if (!zh) return zh;
  /* 只有英文模式才替换；中文模式必须原样返回（否则回写文案会变英文） */
  if (I18N.lang !== "en") return zh;
  const exact = I18N.dict.en[zh];
  if (exact) return exact;

  /* 数字 +（最稳/默认/最快） */
  let m = /^(\d+)（(.+)）$/.exec(zh);
  if (m && I18N.dict.en[m[2]]) return m[1] + " (" + I18N.dict.en[m[2]] + ")";

  for (let i = 0; i < I18N.patterns.length; i++) {
    const p = I18N.patterns[i];
    if (p[0].test(zh)) return zh.replace(p[0], p[1]);
  }

  /* 多个「 · 」片段：逐段翻译，全部命中才替换 */
  if (zh.indexOf(" · ") > 0) {
    const segs = zh.split(" · ");
    const mapped = segs.map(function (x) { return i18nText(x); });
    if (mapped.every(function (x, i) { return x !== segs[i]; })) return mapped.join(" · ");
  }

  /* 括号描述：模型名（基础 · 比例/1K） → model (basic · aspect/1K) */
  m = /^(.+?)（(.+?)）(.*)$/.exec(zh);
  if (m) {
    let innerEn = I18N.dict.en[m[2]] || "";
    if (!innerEn) {
      const parts = m[2].split(" · ");
      const mapped = parts.map(function (x) { return I18N.dict.en[x] || ""; });
      if (mapped.every(function (x) { return !!x; })) innerEn = mapped.join(" · ");
    }
    if (innerEn) {
      const head = I18N.dict.en[m[1]] || m[1];
      return head + " (" + innerEn + ")" + m[3];
    }
  }
  return zh;
}

/* ---------------- 语言状态 ---------------- */

function i18nDefaultLang() {
  try {
    if (typeof BRAND !== "undefined" && BRAND.defaultLang === "en") return "en";
  } catch (e) { /* ignore */ }
  return "zh";
}

function i18nSavedLang() {
  try {
    const v = localStorage.getItem("psspark.lang");
    return (v === "en" || v === "zh") ? v : "";
  } catch (e) { return ""; }
}

function i18nLang() { return I18N.lang; }

/* 取英文；未收录则回退中文。vars 支持 {name} 占位 */
function t(zh, vars) {
  let s = zh;
  if (I18N.lang === "en") {
    const en = I18N.dict.en[zh];
    if (en) s = en;
  }
  if (vars) {
    s = String(s).replace(/\{(\w+)\}/g, function (m, k) {
      return (vars[k] != null) ? vars[k] : m;
    });
  }
  return s;
}

/* ---------------- DOM 翻译 ---------------- */

const I18N_SKIP_TAGS = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, OPTION: 1, TITLE: 1 };

function __i18nSkip(node) {
  let p = node.parentNode;
  while (p && p.nodeType === 1) {
    if (I18N_SKIP_TAGS[p.tagName]) return true;
    p = p.parentNode;
  }
  return false;
}

function i18nRestore() {
  I18N.records.forEach(function (r) {
    try {
      if (r.node.nodeValue === r.en) r.node.nodeValue = r.zh;
    } catch (e) { /* ignore */ }
  });
  I18N.attrs.forEach(function (a) {
    try {
      if (a.el.getAttribute(a.attr) === a.en) a.el.setAttribute(a.attr, a.zh);
    } catch (e) { /* ignore */ }
  });
  I18N.records = [];
  I18N.attrs = [];
}

function i18nApply(root) {
  if (I18N.lang !== "en") return;
  const base = root || document.body;
  if (!base) return;
  I18N.applying = true;
  try {
    /* 文本节点 */
    const doc = base.ownerDocument || document;
    const list = [];
    try {
      const walker = doc.createTreeWalker(base, 4 /* SHOW_TEXT */, null);
      let n = walker.nextNode();
      while (n) { list.push(n); n = walker.nextNode(); }
    } catch (e) {
      /* 极端环境没有 TreeWalker：退化为遍历元素子节点 */
      const els = base.querySelectorAll ? base.querySelectorAll("*") : [];
      Array.prototype.forEach.call(els, function (el) {
        Array.prototype.forEach.call(el.childNodes || [], function (c) {
          if (c.nodeType === 3) list.push(c);
        });
      });
    }
    list.forEach(function (node) {
      const raw = node.nodeValue;
      if (!raw) return;
      const zh = raw.trim();
      if (!zh || !/[\u4e00-\u9fa5]/.test(zh)) return;
      const en = i18nText(zh);
      if (!en || en === zh) return;
      if (__i18nSkip(node)) return;
      const lead = raw.match(/^\s*/)[0];
      const tail = raw.match(/\s*$/)[0];
      const next = lead + en + tail;
      if (node.nodeValue === next) return;
      I18N.records.push({ node: node, zh: raw, en: next });
      node.nodeValue = next;
    });

    /* placeholder / title / alt */
    const els = base.querySelectorAll ? base.querySelectorAll("[placeholder],[title],[alt]") : [];
    Array.prototype.forEach.call(els, function (el) {
      ["placeholder", "title", "alt"].forEach(function (attr) {
        const zh = el.getAttribute(attr);
        if (!zh || !/[\u4e00-\u9fa5]/.test(zh)) return;
        const en = i18nText(zh);
        if (!en || en === zh) return;
        I18N.attrs.push({ el: el, attr: attr, zh: zh, en: en });
        el.setAttribute(attr, en);
      });
    });
  } catch (e) {
    if (typeof diag === "function") diag("i18n apply warn: " + (e && e.message));
  } finally {
    I18N.applying = false;
  }
}

/* 运行期新增/更新节点：合并成一次，避免频繁触发 */
let __i18nTimer = null;
function __i18nSchedule(root) {
  if (I18N.lang !== "en") return;
  if (__i18nTimer) return;
  __i18nTimer = setTimeout(function () {
    __i18nTimer = null;
    if (I18N.lang === "en") i18nApply(root && (root.isConnected !== false) ? root : document.body);
  }, 150);
}

function i18nObserve() {
  if (I18N.observer || typeof MutationObserver !== "function" || !document.body) return;
  try {
    I18N.observer = new MutationObserver(function (muts) {
      if (I18N.applying || I18N.lang !== "en") return;
      for (let i = 0; i < muts.length; i++) {
        if (muts[i].type === "childList" && muts[i].addedNodes.length) {
          __i18nSchedule();
          return;
        }
        if (muts[i].type === "characterData") {
          __i18nSchedule();
          return;
        }
      }
    });
    I18N.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  } catch (e) {
    if (typeof diag === "function") diag("i18n observer warn: " + (e && e.message));
  }
}

/* ---------------- 对外接口 ---------------- */

function i18nInit() {
  const saved = i18nSavedLang();
  I18N.lang = saved || i18nDefaultLang();
  i18nApply();
  i18nObserve();
  return I18N.lang;
}

/* 创建即翻译的节点登记，保证切回中文能还原 */
function i18nMark(node, zh, en) {
  if (!node || zh == null || en == null || zh === en) return;
  I18N.records.push({ node: node, zh: String(zh), en: String(en) });
}

/* 渲染完成后立即翻译子树（UXP 下 MutationObserver 不可靠，渲染点主动调用） */
function i18nFlush(root) {
  if (I18N.lang !== "en") return;
  i18nApply(root || document.body);
}

function i18nSetLang(lang) {
  const v = (lang === "en") ? "en" : "zh";
  if (v !== I18N.lang) {
    i18nRestore();
    I18N.lang = v;
    try { localStorage.setItem("psspark.lang", v); } catch (e) { /* ignore */ }
  }
  if (v === "en") i18nApply();
  /* 设置页「语言」状态行是拼接文案，需要按新语言重写 */
  try { if (typeof updateLangStatus === "function") updateLangStatus(); } catch (e) { /* ignore */ }
  return v;
}
