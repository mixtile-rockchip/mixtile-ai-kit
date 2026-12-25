const $ = id => document.getElementById(id);

// Bind localized UI copy to existing cells and controls. Language changes
// leave user-entered filters, file names and in-flight actions untouched.
const workspaceCopy = new WeakMap();
const workspaceText = pair => window.sdkLocale?.t(...pair) ?? pair[0];
function renderWorkspaceText(element) {
  const copy = workspaceCopy.get(element);
  if (copy?.text) element.textContent = workspaceText(copy.text);
  if (copy?.caption) element.dataset.label = workspaceText(copy.caption);
}
function workspaceLabel(element, value, key = "text") {
  const copy = workspaceCopy.get(element) || {};
  if (Array.isArray(value)) {
    copy[key] = value;
    workspaceCopy.set(element, copy);
    element.dataset.workspaceCopy = "";
    renderWorkspaceText(element);
  } else {
    delete copy[key];
    if (key === "caption") element.dataset.label = value;
    else element.textContent = value ?? "—";
  }
}
window.sdkLocale?.subscribe(() => {
  document.querySelectorAll("[data-workspace-copy]").forEach(renderWorkspaceText);
});

const libraryTerms = [
  ["音轨分离","Audio separation"],["本地导入","Imported package"],["外部挂载","Mounted"],
  ["上传文件","Uploaded"],["转换生成","Converted"],["本地文件","Local file"],["下载","Downloaded"],
  ["多模态","Multimodal"],["视觉语言","Vision Language"],["特征提取与重排","Embedding / Reranker"],
  ["语音识别","Speech Recognition"],["语音合成","Text to Speech"],["语音分类","Speech Classification"],
  ["人脸关键点","Face Key Points"],["图文匹配","Image-Text Matching"],["图像生成","Image Generation"],
  ["车牌识别","Car Plate Recognition"],["机器翻译","Neural Machine Translation"],["计算机视觉","Computer Vision"],
  ["文本检测","Text Detection"],["文本识别","Text Recognition"],["决策模型","Decision"],["其他","Other"],["模型仓库","Repository"],
  ["目标检测", "Object Detection"], ["图像分类", "Image Classification"], ["图像分割", "Image Segmentation"],
  ["姿态估计", "Pose Estimation"], ["大模型对话", "LLM Chat"], ["大模型转换源文件", "LLM conversion source"],
  ["RKLLM 转换源文件", "RKLLM conversion source"], ["Rockchip Model Zoo / 网盘", "Rockchip Model Zoo / Filez"],
  ["Ultralytics / RKNN Model Zoo 移植", "Ultralytics / RKNN Model Zoo port"],
  ["Qwen2.5-1.5B-Instruct (原始权重)", "Qwen2.5-1.5B-Instruct (original weights)"],
  ["已在 RK3588 完成 FP16 NPU 推理", "FP16 inference verified on RK3588 NPU"],
  ["官方列出支持 RK3588；待本机验证", "RK3588 supported. Device verification pending."],
  ["官方列出支持 RK3588；INT8；待本机验证", "INT8 supported on RK3588. Device verification pending."],
  ["RK3588 预转换仓库；需匹配 RKLLM Runtime v1.2.4", "Converted for RK3588. Requires RKLLM Runtime v1.2.4."],
  ["原始权重约 3.1GB；不能直接交给 RKLLM Runtime，需在 PC 转换", "Convert the 3.1 GB weights on a PC before using RKLLM Runtime."],
  ["RKLLM 支持 Llama 架构；模型下载需接受 Meta 许可并完成转换", "RKLLM supports Llama. Accept the Meta license and convert the model."],
];
const libraryTerm = text => libraryTerms.find(pair => pair.includes(text)) || text;
const libraryHeaders = {
  platform: ['适用平台','Target platform'],
  filename: ["文件名", "File name"], format: ["格式", "Format"], size: ["大小", "Size"], actions: ["操作", "Actions"],
  modified: ["修改时间", "Modified"], model: ["模型", "Model"], task: ["任务", "Task"], source: ["来源", "Source"],
  precision: ["精度", "Precision"], verification: ["验证状态", "Verification"], notes: ["兼容性说明", "Compatibility"],
  status: ["状态", "Status"], submitted: ["提交时间", "Submitted"],
};
const columns = (...names) => names.map(name => libraryHeaders[name]);
const libraryIssue = error => [
  ["连接失败，请检查网络。", "Failed to fetch"],
  ["不支持此格式", "Unsupported file format"],
  ["文件名无效或过长。", "The filename is invalid or too long."],
  ["文件需在 1 字节至 1 GiB 之间。", "Choose a file between 1 byte and 1 GiB."],
  ["存储空间不足，请释放空间后重试。", "Free some storage and try again."],
  ["写入模型失败，请检查存储和权限。", "Could not save the model. Check storage and permissions."],
  ["模型目录不可用。", "The model directory is unavailable."],
  ["文件传输不完整，请重试。", "The transfer was interrupted. Try again."],
  ["文件扩展名过长，请重命名后再试。", "The extension is too long. Rename the file and try again."],
  ["同名文件过多，请更换文件名。", "Too many files share this name. Rename the file and try again."],
  ["请选择下载目录中的 ONNX 文件。", "Choose an ONNX file in the download directory."],
  ["ONNX 文件需在 1 字节至 256 MiB 之间。", "ONNX files must be between 1 byte and 256 MiB."],
  ["文件已移除，请刷新下载列表。", "The file was removed. Refresh the downloads."],
  ["不能导入符号链接。", "Symbolic links cannot be imported."],
  ["无法访问本地模型文件，请检查存储和权限。", "Could not open the local files. Check storage and permissions."],
  ["当前是离线部署，可从本地导入模型文件。", "Offline mode. Import a local model file."],
  ["模型下载目录不可用。", "The download directory is unavailable."],
  ["同名文件已存在，请在模型库中使用该文件或更改文件名。", "This file already exists. Use it in Model Hub or rename the file."],
  ["下载源未返回二进制文件。", "Model source did not return a binary file"],
  ["模型大小超过 2 GiB。", "Model file exceeds the 2 GiB limit"],
  ["下载不完整或文件过小。", "Model download is incomplete or too small"],
  ["无法下载模型文件。", "Could not download the model file"],
].find(pair => pair.includes(error.message)) || [error.message, error.message];
function libraryFailure(zh, en, error) {
  return libraryIssue(error).map((detail, i) => [zh, en][i] + " · " + detail);
}

function bytes(value) {
  if (value === null || value === undefined) return "—";
  const units = ["B", "KiB", "MiB", "GiB"];
  let n = value;
  let unit = 0;
  while (n >= 1024 && unit < units.length - 1) {
    n /= 1024;
    unit++;
  }
  return n.toFixed(unit ? 1 : 0) + " " + units[unit];
}

async function getData(path, options) {
  const response = await fetch(path, options);
  const result = await response.json();
  if (!response.ok) throw Error(result.detail || result.error?.message || result.error || response.statusText);
  return result;
}

function inferenceTiming({inference_ms, latency_ms, load_ms}, fallback = "Timing unavailable") {
  const duration = ms => ms < 1000 ? ms.toFixed(2) + " ms" : (ms / 1000).toFixed(3) + " s";
  const run = inference_ms ?? latency_ms;
  return [Number.isFinite(run) && run > 0 ? workspaceText(["推理 ","Inference "]) + duration(run) : fallback,
          Number.isFinite(load_ms) && load_ms > 0 && workspaceText(["模型加载 ","Model load "]) + duration(load_ms)].filter(Boolean).join(" · ");
}

function tableContent(node, headers, rows) {
  const table = node.tagName === "TABLE" ? node : document.createElement("table");
  table.className = "table";
  table.replaceChildren();
  if (headers.length) {
    const head = table.createTHead().insertRow();
    for (const label of headers) {
      const cell = document.createElement("th");
      cell.scope = "col";
      workspaceLabel(cell, label);
      head.append(cell);
    }
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const value of row) {
      const cell = tr.insertCell();
      if (value instanceof Node) cell.append(value);
      else workspaceLabel(cell, value);
    }
  }
  if (node !== table) node.replaceChildren(table);
}

function statusPill(label, tone = "") {
  const badge = document.createElement("span");
  badge.className = "pill" + (tone ? " " + tone : "");
  workspaceLabel(badge, label);
  return badge;
}

async function loadDeviceDetails() {
  try {
    const info = await getData("/api/system");
    tableContent($("devtable"), [], [
      ["SoC", window.devicePlatformLabel?.() || "—"], [["系统版本", "OS version"], info.os],
      [["内核版本", "Kernel version"], info.kernel], [["CPU 架构", "CPU architecture"], info.arch], [["CPU 核心", "CPU cores"], info.cores],
      [["总内存", "Total memory"], bytes(info.mem_total)],
    ]);
    workspaceLabel($("device-rknn-runtime"), info.rknn_runtime && info.rknn_runtime !== "unknown" ? info.rknn_runtime : ["未检测到系统包","No system package detected"]);
    $("devtable").querySelector("tr td:last-child")?.setAttribute("data-device-soc","");
    window.refreshDeviceMonitor?.();
  } catch (error) {
    tableContent($("devtable"), [], [[["设备信息读取失败", "Could not load device information"], libraryIssue(error)]]);
  }
}

function modelLink(label, href, external = false) {
  const link = document.createElement("a");
  workspaceLabel(link, label);
  link.href = href;
  if (external) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  return link;
}

function modelButton(text, run) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn";
  workspaceLabel(button, text);
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await run(button);
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

function modelActions(...actions) {
  const group = document.createElement("div");
  group.className = "library-actions";
  group.append(...actions);
  return group;
}

function modelName(name, detail = "", task = "") {
  const file = document.createElement("div");
  file.className = "library-name";
  const glyph = ({
    "Object Detection": "scan", "Image Classification": "image", "Image Segmentation": "layers",
    "Pose Estimation": "focus", "LLM Chat": "chat", "LLM conversion source": "brain-circuit",
  })[task] || (task ? "cube" : "file-code");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "ui-icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", "/assets/icons.svg#" + glyph);
  svg.append(use);
  const title = document.createElement("strong");
  workspaceLabel(title, name);
  file.append(svg, title);
  if (detail) {
    const note = document.createElement("small");
    workspaceLabel(note, detail);
    file.append(note);
  }
  return file;
}

// Keep controls mounted through refreshes and locale changes. Select values use
// the raw API identifiers, independent of display language.
function libraryFilters(prefix, definitions, defaults = {}) {
  const host = $(prefix + "-filters");
  const search = $(prefix + "-search");
  const controls = { search };
  const reset = document.createElement("button");
  reset.className = "library-reset";
  reset.type = "button";
  reset.hidden = true;
  workspaceLabel(reset, ["重置", "Reset"]);
  const syncReset = () => {
    reset.hidden = !Object.entries(controls).some(([key, control]) => control.value !== (defaults[key] || ""));
  };
  const update = () => {
    syncReset();
    search.oninput?.();
  };
  function choices(key, options) {
    const select = controls[key];
    const before = select.options.length ? select.value : defaults[key];
    select.replaceChildren(...options.map(([value, text]) => {
      const option = new Option("", value);
      workspaceLabel(option, text);
      return option;
    }));
    select.value = options.some(([value]) => value === before) ? before : defaults[key] || "";
    syncReset();
  }
  for (const [key, name, options] of definitions) {
    const label = document.createElement("label");
    const caption = document.createElement("span");
    caption.className = "visually-hidden";
    workspaceLabel(caption, name);
    const select = document.createElement("select");
    select.id = prefix + "-" + key;
    controls[key] = select;
    choices(key, options);
    label.append(caption, select);
    host.append(label);
    select.addEventListener("change", update);
  }
  reset.addEventListener("click", () => {
    for (const [key, control] of Object.entries(controls)) control.value = defaults[key] || "";
    update();
    search.focus();
  });
  search.addEventListener("input", syncReset);
  host.append(reset);
  return { ...controls, choices };
}
const deviceSoc = document.documentElement.dataset.soc;
const localTargets = [deviceSoc, document.documentElement.dataset.pcie].filter(Boolean);
const downloadFilters = libraryFilters("download", [
  ["platform", ["适用平台","Target platform"],[
    ["",["全部平台","All platforms"]],
    ["RK3588","RK3588"],["RK3568","RK3568"],["RK1820","RK1820"]
  ]],
  ["source", ["按来源筛选","Filter by source"],[
    ["",["全部来源","All sources"]],["ModelScope","ModelScope"],["Hugging Face","Hugging Face"],
    ["RKNN Model Zoo","RKNN Model Zoo"],["RKNN3 Model Zoo","RKNN3 Model Zoo"]
  ]],
  ["format",["按格式筛选","Filter by format"],[["",["全部格式","All formats"]]]],
  ["task", ["按任务筛选", "Filter by task"], [["", ["全部任务", "All tasks"]]]],

], {platform:""});
const browseOnly = item => !!item.browse_only || !!deviceSoc && !localTargets.some(chip => item.platforms.includes(chip));
function libraryOptions(first, values) {
  return [["", first], ...Array.from(new Set(values.filter(Boolean)), value => [value, libraryTerm(value)])];
}
function libraryMatches(query, terms) {
  const haystack = terms.filter(Boolean).map(libraryTerm).flat().join(" ").toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every(part => haystack.includes(part));
}
function modelRows(id, headers, rows, emptyText) {
  const target = $(id);
  workspaceCopy.delete(target);
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "library-empty";
    workspaceLabel(empty, emptyText);
    target.replaceChildren(empty);
    return;
  }
  tableContent(target, headers, rows);
  for (const row of target.querySelectorAll("tbody tr")) {
    for (const cell of row.cells) workspaceLabel(cell, headers[cell.cellIndex], "caption");
  }
}

function modelFormat(filename) {
  return filename.includes(".") ? filename.split(".").pop().toUpperCase() : "—";
}

function modelMessage(id, message, failed = false) {
  const output = $(id);
  workspaceLabel(output, message);
  output.classList.toggle("library-error", failed);
}

const converterURL = filename => "#convert?source=" + encodeURIComponent(filename);

function incompatibleTarget(model) {
  const target = (model?.target || model?.conversionJob?.target || "").toUpperCase();
  return deviceSoc && target && target !== deviceSoc && /\.(rknn|rkllm)$/i.test(model.name) ? target : "";
}

function unsupportedButton(target) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn unsupported-target";
  button.disabled = true;
  workspaceLabel(button, [target + " · 本机不支持", target + " · Unsupported on this device"]);
  return button;
}

const applicationTitles = {
  video:["多路视频检测","Multi-stream video"],
  "image-detection":["图片目标检测","Image detection"],
  classification:["图片分类","Image classification"],
  chat:["本地聊天","Local chat"]
};
async function applicationMatches() {
  const results = await Promise.allSettled(Object.keys(applicationTitles).map(async app => {
    const rows = await getData("/api/application-models?app=" + app);
    return rows.map(row => ({...row, app}));
  }));
  return {matches:results.flatMap(r=>r.value||[]), failed:results.some(r=>r.status==="rejected")};
}

const pendingImports = new Set();
function syncImports() {
  for (const button of document.querySelectorAll("#models [data-import-name]")) {
    const active = pendingImports.has(button.dataset.importName);
    button.disabled = active;
    workspaceLabel(button, active ? ["正在导入…", "Importing…"] : ["导入到转换器", "Open in converter"]);
  }
}

function importAction(model) {
  if(model.imported) return modelActions(statusPill(["已入库","Imported"],"ok"),
    model.imported && /[.]onnx$/i.test(model.name) && model.size<=256*1024**2 ?
    modelLink(["打开转换器","Open converter"],converterURL(model.name)) : modelLink(["模型库","Model Hub"],"#models"));
  if (!model.importable) {
    if (!model.size) return statusPill(["空文件", "Empty file"], "warn");
    if (/\.onnx$/i.test(model.name)) return statusPill(["超出 256 MiB", "Over 256 MiB"], "warn");
    return statusPill(["已保存", "Saved"], "ok");
  }
  const action = modelButton(["导入到转换器", "Open in converter"], async () => {
    if (pendingImports.has(model.name)) return;
    const page = "models";
    const feedback = "download-status";
    pendingImports.add(model.name);
    syncImports();
    try {
      const result = await getData("/api/model-library/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: model.name }),
      });
      modelMessage(feedback, [(result.reused ? "已在模型库中找到 " : "已加入模型库 · ") + result.name,
        (result.reused ? "Already in Model Hub · " : "Added to Model Hub · ") + result.name]);
      if (!$(page).classList.contains("hidden")) location.hash = converterURL(result.name);
    } catch (error) {
      modelMessage(feedback, libraryFailure("导入失败", "Import failed", error), true);
    } finally {
      pendingImports.delete(model.name);
      syncImports();
    }
  });
  action.dataset.importName = model.name;
  if (pendingImports.has(model.name)) {
    action.disabled = true;
    workspaceLabel(action, ["正在导入…", "Importing…"]);
  }
  return action;
}

let downloadRequest = 0;
let catalogOffline = true, manualNetwork = false, networkEnabled = false;
const modelNetworkHeaders = (confirmed=false) => confirmed || (catalogOffline && manualNetwork && networkEnabled)
  ? {"X-Model-Network":"allow"} : {};
function updateCatalogMode() {
  const toggle = $("catalog-network");
  toggle.hidden = !manualNetwork;
  toggle.setAttribute("aria-pressed",String(networkEnabled));
  workspaceLabel(toggle,networkEnabled ? ["关闭联网下载","Disable online downloads"]
    : ["启用联网下载","Enable online downloads"]);
  $("catalog-sync").hidden = catalogOffline && !networkEnabled;
  workspaceLabel($("model-download-mode"),["按模型管理下载和导入的文件。ONNX 原始文件请在模型转换中上传。",
    "Download or import models here. Upload ONNX source files in Model Converter."]);
}
$("catalog-network").onclick=()=>{
  if (!manualNetwork) return;
  networkEnabled=!networkEnabled;
  updateCatalogMode();
};
const directModel = item => !!item.recipe || (item.direct && item.url.startsWith("https://ftrg.zbox.filez.com/"));
function savedSource(file, item) {
  if (file.keys?.includes(item.id)) return true;
  if (item.repo) return file.keys?.includes(item.repository_id) && file.path?.startsWith(item.folder + "/");
  return directModel(item) && file.name === item.id + ".onnx";
}

// A mirror is another way of obtaining the same package. ONNX sources are
// separate artifacts, even when shown on the same card as an RKNN build.
function downloadedPackages(catalog, files, profiles, matches) {
  const byKey = new Map(), grouped = new Set(), rows = [];
  for (const item of catalog) {
    if (browseOnly(item)) continue;
    const providers = item.sources.filter(s=>s.repo || s.recipe);
    if (!providers.length) continue;
    const saved = files.filter(f=>providers.some(s=>savedSource(f,s)) || (item.recipe && f.keys?.includes(item.recipe)));
    if (!saved.length) continue;
    const present = new Set(saved.map(f=>providers[0].recipe ? f.path : f.path?.split("/").slice(1).join("/")));
    const complete = item.required_files?.every(name=>present.has(name));
    const graphs = saved.filter(f=>/\.(rknn|rkllm)$/i.test(f.name));
    const main = graphs.find(f=>/encoder|_det\.rknn$/i.test(f.name)) || graphs[0] || saved.find(f=>/\.onnx$/i.test(f.name));
    const entry = {item,files:saved,main,complete};
    for (const src of providers) byKey.set(src.id,entry);
    saved.forEach(f=>grouped.add(f));
    rows.push(entry);
  }
  for (const file of files) {
    if (grouped.has(file)) continue;
    const entry = {files:[file],main:file,complete:true};
    rows.push(entry);
    for (const key of file.keys || []) byKey.set(key,entry);
    if (!file.keys?.length && /\.onnx$/i.test(file.name) && !byKey.has(file.name.slice(0,-5)))
      byKey.set(file.name.slice(0,-5),entry);
  }
  for (const row of rows) {
    const f = row.main;
    if (!f) continue;
    row.profile = profiles.find(p=>p.name===f.name && p.location===(f.imported?"local":"downloads")
      && (!f.sha256 || p.sha256===f.sha256));
    row.application = matches.find(m=>m.id===f.sha256 || (m.source==="download" && m.name===f.name && !f.sha256));
  }
  rows.sort((a,b)=>files.indexOf(a.files[0])-files.indexOf(b.files[0]));
  return {rows,byKey};
}

function deviceDownloadButton(item, partial=false) {
  const label = partial ? ["补全模型包","Complete package"] : ["下载到设备","Download to device"];
  const button = modelButton(label, () => window.hubTransfers.open(item));
  button.classList.add("library-download","hub-choose");
  button.setAttribute("aria-haspopup","dialog");
  return button;
}

function useDownload(entry, close=()=>{}) {
  const {item,main,profile,application,complete} = entry;
  const target=incompatibleTarget(main);
  if(target)return modelActions(unsupportedButton(target));
  const actions = modelActions();
  const link = (label,href) => {
    const a = modelLink(label,href);
    a.className="btn primary";
    a.onclick=close;
    actions.append(a);
  };
  const foreign = item && (deviceSoc ? browseOnly(item) : !item.platforms.includes("RK3588"));
  // Older Center downloads used the repository key and stored just the
  // graph. Only allow that for a verified, self-contained single graph.
  const legacyGraph = !foreign && !complete && main?.imported && main.sha256 &&
    item?.sources.some(s=>s.repo && main.keys?.includes(s.repository_id) &&
      main.path?.startsWith(item.folder + "/")) &&
    item.required_files?.length===2 && item.required_files.includes("config.json") &&
    item.required_files.includes(main.path.split("/").slice(1).join("/")) &&
    /\.(rknn|rkllm)$/i.test(main.name);
  if (!foreign && complete && entry.route) {
    link(["运行示例","Run example"], entry.route);
    return actions;
  }
  if (!foreign && main && application) {
    const [zh,en] = applicationTitles[application.app];
    link(["打开"+zh,"Open "+en],"#examples/"+application.app+"?model="+application.id);
  }
  if (!complete && !legacyGraph) {
    if (!actions.childElementCount) actions.append(statusPill(["文件不全","Incomplete"],"warn"));
    if (!catalogOffline || manualNetwork) {
      const src=item.sources.find(s=>s.repo || s.recipe);
      actions.append(deviceDownloadButton({...src,size:item.size},true));
    }
  } else if (foreign) {
    const chip=item.platforms[0];
    actions.append(statusPill(["需在 "+chip+" 上运行","Requires "+chip]));
  } else if (item?.sources[0]?.recipe && item.sources[0].example) {
    link(["运行示例","Run example"], "#examples/" + item.sources[0].example + "?device=rk3588");
  } else if (main && /\.onnx$/i.test(main.name)) {
    if (main.imported && main.size<=256*1024**2) link(["打开转换器","Open converter"],converterURL(main.name));
    else actions.append(importAction(main));
  } else if (main && profile?.executable && profile.task!=="unsupported"
             && /\.(rknn|rkllm)$/i.test(main.name)) {
    const example=modelButton(["运行示例","Run example"],()=>{
      close();
      return window.openModelLab({...main,application,downloadOnly:!main.imported,
        runExample:true,exampleTask:profile.task,packageId:item?.id,packageName:item?.folder});
    });
    example.classList.add(application?"lab-launch":"primary");
    actions.append(example);
  }
  if (legacyGraph && (!catalogOffline || manualNetwork)) {
    actions.append(deviceDownloadButton({...item.sources.find(s=>s.repo),size:item.size},true));
  }
  if (!actions.childElementCount) {
    actions.append(statusPill(["暂无适配示例","No compatible example"]));
    if (item?.entry) actions.append(modelLink(["模型说明 ↗","Model details ↗"],item.entry,true));

  }
  return actions;
}

function downloadActions(item, downloads) {
  const saved=downloads.get(item.id);
  if (saved) return useDownload(saved);
  if (item.repo || directModel(item)) {
    if (catalogOffline && !manualNetwork) return modelActions(statusPill(["联网下载未启用","Downloads disabled"]));
    return modelActions(deviceDownloadButton(item));
  }
  const source = modelLink(["来源 ↗","Source ↗"], item.reference||item.url, true);
  const open=modelLink(item.evidence==="example"?["部署指南 ↗","Deployment guide ↗"]:["获取文件 ↗","Get file ↗"],item.url,true);
  open.className="btn";
  if(item.evidence==="example")return modelActions(open,modelLink(["预转换模型 ↗","Converted models ↗"],"https://github.com/airockchip/rknn3-model-zoo#211-pre-converted-rknn-models",true));
  return modelActions(source,open);
}

const onlineLabels = {
  conversion:["需要转换","Conversion required"], example:["部署示例","Deployment example"],
  repo:["仓库标注","Repository metadata"], card:["模型卡标注","Model card"],
  original:["原始权重 · 需转换","Source weights · convert first"],
  external:["网盘模型包","External package"],
  unknown:["平台待确认","Platform unconfirmed"],
};
// A library item is an installed package or one ungrouped local artifact.
// Keep catalog IDs stable when a user changes the download mirror.
function localItem(name, task, files, source, platform, extra={}) {
  const format = extra.pkg ? ({"rkllm":"RKLLM","rknn3-llm":"RKNN3","onnx-cpu":"ONNX"})[extra.pkg.runtime] : modelFormat(name);
  return {name, task, platforms:[platform || deviceSoc], size:files.reduce((n,f)=>n+f.size,0),
    sources:[{source, format, name}], format, files, local:true, ...extra};
}

function libraryItems(catalog, saved, local, jobs, packages, apps) {
  const installed = new Map(saved.rows.filter(r=>r.item).map(row=>[row.item,row]));
  const items = catalog.map(item=>({...item, entryData:installed.get(item)}));
  for (const entry of saved.rows.filter(r=>!r.item)) {
    const f=entry.main;
    items.push(localItem(f.name,"Local file",[f],"Downloaded",f.target,{entryData:entry}));
  }
  for (const file of local) {
    items.push(localItem(file.name,"Local file",[file],"Uploaded",null,{file}));
  }
  for (const job of jobs) {
    if(!job.output)continue;
    const match = apps.find(a=>a.job===job.id);
    items.push(localItem(job.output.name,job.template,[job.output],"Converted",job.target?.toUpperCase(),{job,match}));
  }
  for (const pkg of packages) {
    items.push(localItem(pkg.name,pkg.task==="chat"?"LLM Chat":"Audio separation",pkg.files,"Imported package",
      pkg.target==="CPU"?deviceSoc:pkg.target,{pkg,version:pkg.version}));
  }
  for (const item of items) {
    item.installed = !!(item.local || item.mounted || item.entryData?.complete);
    item.partial = !item.installed && !!item.entryData;
  }
  return items.sort((a,b)=>Number(!!b.pkg)-Number(!!a.pkg) ||
    Number(b.installed)-Number(a.installed) || Number(b.partial)-Number(a.partial));
}

function hubManage(action, body) {
  return getData("/api/hub/"+action,{method:"POST",headers:{"Content-Type":"application/json","X-Hub-Request":"1"},
    body:JSON.stringify(body)});
}

function openFiles(item) {
  const dialog=document.createElement("dialog");
  dialog.className="library-files";
  const title=document.createElement("h2"), list=document.createElement("div"), note=document.createElement("p");
  title.textContent=item.name;
  const close=modelButton(["关闭","Close"],()=>dialog.close());
  const buttons=modelActions(close);
  note.className="muted";
  dialog.append(title,note,list,buttons);
  document.body.append(dialog);
  dialog.onclose=()=>dialog.remove();
  dialog.showModal();
  const render=(files,managed)=>{
    const labels=item.pkg ? ["本地导入 · "+item.pkg.runtime,"Imported · "+item.pkg.runtime] :
      item.mounted ? managed ? ["下载到设备","Downloaded to device"] : ["外部挂载 · 只读","External mount · Read only"] :
      item.job ? ["转换生成","Converted"] : item.file ? ["本地上传","Uploaded"] : ["下载到设备","Downloaded to device"];
    workspaceLabel(note,labels);
    if(item.mounted){
      const path=document.createElement("code");
      path.textContent=item.mounted;
      list.append(path);
    }
    for (const file of files) {
      const row=document.createElement("div"),label=document.createElement("span"),size=document.createElement("small");
      label.textContent=file.name;
      size.textContent=bytes(file.size);
      row.append(label,size);
      if(!item.job && !item.mounted && !item.pkg && (file.imported || item.file) && window.openProjectExport &&
         /\.(onnx|rknn|rkllm)$/i.test(file.name)) {
        row.append(modelButton(["导出项目","Export project"],()=>{
          dialog.close();
          window.openProjectExport({filename:file.name});
        }));
      }
      list.append(row);
    }
    if(!managed)return;
    const remove=modelButton(["删除模型","Delete model"], async ()=>{
      const question=item.job ? ["删除转换产物，保留任务记录？","Delete the output and keep the conversion record?"] :
        ["删除该模型及其专用文件？共享文件会保留。","Delete this model and its files? Shared files will be kept."];
      if(!confirm(item.name+"\n"+workspaceText(question)))return;
      try{
        if(item.pkg) await window.modelPackages.remove(item.pkg.id);
        else if(item.file) await getData("/api/models/"+encodeURIComponent(item.file.name),{method:"DELETE"});
        else await hubManage("remove",item.job?{job:item.job.id}:{id:item.id});
        dialog.close();
        window.hubTransfers?.dismiss();
        modelMessage("download-status",["已删除 "+item.name,"Deleted "+item.name]);
        await loadModelHub();
      }catch(error){
        workspaceLabel(note,libraryFailure("删除失败","Delete failed",error));
        note.classList.add("library-error");
      }
    });
    remove.classList.add("library-remove");
    buttons.prepend(remove);
  };
  if(item.mounted){
    workspaceLabel(note,["正在读取文件…","Reading files…"]);
    hubManage("details",{id:item.id}).then(result=>render(result.files,result.managed))
      .catch(()=>workspaceLabel(note,["无法读取目录，请刷新后重试。","Could not read the directory. Refresh and try again."]));
  }else render(item.files || item.entryData.files, !!(item.file||item.pkg||item.job||item.id&&item.entryData));
}

function storedActions(item){
  const group=modelActions();
  const link=(text,url)=>{
    const a=modelLink(text,url);
    a.className="btn primary";
    group.append(a);
  };
  if(item.mounted){
    const run=modelButton("",()=>window.openRK1820(run.dataset.model));
    run.dataset.rkFolder=item.mounted;
    run.classList.add("primary");
    run.hidden=true;
    const status=statusPill(["已挂载","Mounted"]);
    status.dataset.rkStatus="";
    group.append(status,run);
    window.bindRK1820?.(run);
  } else if(item.pkg) link(item.pkg.task==="chat"?["打开对话","Open chat"]:["运行示例","Run example"],window.modelPackages.route(item.pkg));
  else if(item.job){
    if(item.match) link(["打开应用","Open app"],"#examples/"+item.match.app+"?model="+item.match.id);
    else group.append(statusPill(["未适配应用","No linked app"]));
    group.append(modelLink(["下载 RKNN","Download RKNN"],item.job.output.url),
      modelLink(["转换记录","Job"],"#convert?job="+item.job.id));
  } else if(item.file){
    if(/\.onnx$/i.test(item.name) && item.size<=256*1024**2) link(["打开转换器","Open converter"],converterURL(item.name));
    else if(/\.(rkllm|rknn|onnx)$/i.test(item.name)){
      group.append(modelButton(["模型实验室","Model lab"],()=>window.openModelLab(item.file)));
    } else group.append(statusPill(["仅文件","File only"]));
  } else group.append(...useDownload(item.entryData).childNodes);
  group.append(modelButton(["查看文件","Files"],()=>openFiles(item)));
  return group;
}

function packageCells(item,downloads){
  const sources=item.sources;
  const platforms=platformNotes(item);
  const actions=document.createElement("div"), format=document.createElement("span");
  const stored=item.installed||item.partial;
  const blocked=browseOnly(item)&&!item.local;
  const state=blocked ? ["仅浏览","Browse only"] : item.partial ? ["文件不全","Incomplete"] :
    item.installed ? ["已安装","Installed"] : ["未安装","Not installed"];
  const status=statusPill(state,blocked ? "" : item.installed ? "ok" : "");
  status.classList.add("library-state");
  platforms.append(status);
  if(stored && !blocked){
    format.textContent=item.format || sources[0].format;
    const provider=document.createElement("span");
    const via=item.entryData?.files[0];
    if(item.pkg?.target==="CPU")platforms.firstElementChild.textContent="CPU · "+deviceSoc;
    const name=item.mounted ? (item.mounted.startsWith("/models/")?"Mounted":"Downloaded") :
      item.local ? sources[0].source : via?.source || item.sources.find(s=>savedSource(via,s))?.source || "Downloaded";
    workspaceLabel(provider,libraryTerm(name));
    platforms.append(provider);
    actions.append(storedActions(item));
  } else {
    const picker=document.createElement("select");
    picker.className="package-source";
    picker.setAttribute("aria-label",workspaceText(["下载来源","Download source"])+" · "+item.name);
    sources.forEach((s,i)=>picker.add(new Option(s.source+(s.recipe ? "" : " · "+s.format),String(i))));
    const update=()=>{
      const src=sources[picker.selectedIndex];
      format.textContent=src.format;
      actions.replaceChildren(blocked ? modelActions(unsupportedButton(item.platforms.join(" / "))) :
        downloadActions({...src,size:item.size||src.size},downloads));
    };
    if(sources.length===1){
      const provider=document.createElement("span");
      provider.textContent=sources[0].source;
      platforms.append(provider);
    }else platforms.append(picker);
    picker.onchange=update;
    update();
  }
  const total=item.entryData?.files.reduce((n,f)=>n+f.size,0)||item.size;
  const info=[item.version,total && bytes(total)].filter(Boolean).join(" · ");
  const title=modelName(item.name,info,item.task);
  if(blocked)title.dataset.incompatible="";
  return [title,libraryTerm(item.task || "Other"),format,platforms,actions];
}
function platformNotes(item) {
  const group=document.createElement("div");
  group.className="on-platforms";
  for (const chip of item.platforms) {
    const badge=document.createElement("span");
    badge.dataset.chip=chip;
    badge.textContent=chip;
    group.append(badge);
  }
  return group;
}
let catalogTimer;
async function syncStatus(start=false) {
  const button=$("catalog-sync"), status=$("catalog-updated");
  clearTimeout(catalogTimer);
  if ($("download-online").hidden) return;
  if (start) button.disabled=true;
  try {
    const data=await getData(start?"/api/catalog/sync":"/api/catalog/status",
      start?{method:"POST",headers:{"X-Catalog-Sync":"1",...modelNetworkHeaders()}}:undefined);
    const stamps=Object.values(data.updated);
    const stamp=stamps.length?new Date(Math.min(...stamps)*1000).toLocaleDateString():"—";
    const failed=data.failed.join(", ");
    workspaceLabel(status, data.running?["更新中，仍可浏览当前目录","Updating · current catalog available"]:
      failed?[failed+" 更新失败，已保留缓存",failed+" unavailable · retained cached entries"]:
      ["目录日期 "+stamp,"Catalog updated "+stamp]);
    workspaceLabel(button,data.running?["同步中…","Syncing…"]:["同步目录","Sync catalog"]);
    button.disabled=data.running||data.retry>0;
    if (data.running) {
      catalogTimer=setTimeout(()=>syncStatus(),3500);
    } else {
      if (data.retry) catalogTimer=setTimeout(()=>{button.disabled=false},data.retry*1000);
      if (button.dataset.syncing) {
        delete button.dataset.syncing;
        await loadModelHub();
      }
    }
    if (data.running) button.dataset.syncing="1";
  } catch {
    workspaceLabel(button,["同步目录","Sync catalog"]);
    workspaceLabel(status,["暂时无法同步，请稍后再试","Sync unavailable. Try again later."]);
    button.disabled=false;
  }
}
$("catalog-sync").onclick=()=>syncStatus(true);
const perPage=50;
let downloadPage=0;
function showCatalog(items,downloads) {
  const pages=Math.max(1,Math.ceil(items.length/perPage));
  downloadPage=Math.min(downloadPage,pages-1);
  const first=downloadPage*perPage;
  modelRows("downloadlist",columns("model","task","format","platform","actions"),
    items.slice(first,first+perPage).map(item=>packageCells(item,downloads)),
    ["没有匹配的模型。调整筛选条件或重置。","No matching models. Change or reset the filters."]);
  const nav=$("catalog-pages");
  nav.replaceChildren();
  nav.hidden=pages<=1;
  if (nav.hidden) return;
  const go=n=>{
    downloadPage=n;
    showCatalog(items,downloads);
    $("download-online").scrollIntoView({block:"start"});
  };
  const back=modelButton(["上一页","Previous"],()=>go(downloadPage-1));
  const next=modelButton(["下一页","Next"],()=>go(downloadPage+1));
  back.disabled=!downloadPage;
  next.disabled=downloadPage+1===pages;
  const jump=document.createElement("select");
  for(let n=0;n<pages;n++)jump.add(new Option((n+1)+" / "+pages,n,false,downloadPage===n));
  jump.onchange=()=>go(Number(jump.value));
  const label=document.createElement("label");
  const caption=document.createElement("span");
  workspaceLabel(caption,["页码","Page"]);
  label.append(caption,jump);
  nav.append(back,label,next);
}
let libraryTab = "all";
function bindCatalog(catalog,downloads) {
  const {search,source,platform,task,format}=downloadFilters;
  const tabs=$("model-tabs");
  tabs.replaceChildren();
  const scopes = {all:["全部模型","All models"],installed:["已安装","Installed"],available:["未安装","Not installed"]};
  for(const [key, label] of Object.entries(scopes)){
    const button=document.createElement("button"), caption=document.createElement("span");
    button.type="button";
    button.dataset.scope=key;
    workspaceLabel(caption,label);
    button.append(caption,document.createElement("b"));
    button.onclick=()=>{libraryTab=key;downloadPage=0;render()};
    tabs.append(button);
  }

  downloadFilters.choices("task",libraryOptions(["全部任务","All tasks"],catalog.map(item=>item.task)));
  const formats=catalog.flatMap(item=>item.sources.map(s=>s.format));
  downloadFilters.choices("format",libraryOptions(["全部格式","All formats"],formats));
  downloadFilters.choices("source",libraryOptions(["全部来源","All sources"],catalog.flatMap(item=>item.sources.map(s=>s.source))));
  const shortcuts=$("chip-shortcuts");
  shortcuts.replaceChildren();
  for (const opt of platform.options) {
    const control=document.createElement("button");
    control.type="button";
    control.dataset.platform=opt.value;
    const caption=document.createElement("span");
    workspaceLabel(caption,localTargets.includes(opt.value) ? [opt.value+" · 本机",opt.value+" · This device"]
      : opt.value||["全部平台","All platforms"]);
    control.append(caption,document.createElement("b"));
    control.onclick=()=>{
      platform.value=opt.value;
      platform.dispatchEvent(new Event("change"));
    };
    shortcuts.append(control);
  }
  function render(){
    const hits=[];
    for (const item of catalog) {
      if (task.value && task.value !== item.task) continue;
      const sources=item.sources.filter(src=>{
        if (source.value && source.value !== src.source) return false;
        if (format.value && format.value !== src.format) return false;
        return true;
      });
      if (sources.length && libraryMatches(search.value,[item.name,item.version,item.task,...item.platforms,
          ...(item.files || item.entryData?.files || []).map(f=>f.name),
          ...sources.flatMap(src=>[src.name,src.repo,src.source,src.format,...(onlineLabels[src.evidence]||[])])])) {
        hits.push({...item,sources});
      }
    }
    const matches=(item,chip)=>!chip||item.platforms.includes(chip);
    const selected=platform.value;
    const belongs=(item,scope)=>scope==="all" || item.installed===(scope==="installed");
    for(const button of tabs.children){
      const key=button.dataset.scope;
      button.setAttribute("aria-pressed",String(key===libraryTab));
      button.lastElementChild.textContent=hits.filter(item=>matches(item,selected)&&belongs(item,key)).length;
    }
    const visible=hits.filter(item=>belongs(item,libraryTab));
    for(const button of shortcuts.children){
      const chip=button.dataset.platform;
      button.setAttribute("aria-pressed",String(chip===selected));
      button.lastElementChild.textContent=visible.filter(item=>matches(item,chip)).length;
    }
    const items=visible.filter(item=>matches(item,selected));
    workspaceLabel($("download-results"),[items.length+" 个模型",items.length+(items.length===1?" model":" models")]);
    showCatalog(items,downloads);
  }
  search.oninput=()=>{downloadPage=0;render()};
  workspaceLabel($("catalog-tip"),[
    "可浏览所有平台的模型，仅支持下载与本机兼容的模型。",
    "Browse models for any platform. Only compatible models can be downloaded to this device."
  ]);
  render();
  syncStatus();
}

async function loadModelHub() {
  const request = ++downloadRequest, list=$("downloadlist");
  list.setAttribute("aria-busy","true");
  try {
    const [library,catalog,local,jobs,packages,caps,profiles,apps] = await Promise.all([
      getData("/api/model-library"),getData("/api/catalog/browse"),getData("/api/models"),
      getData("/api/converter/jobs"),getData("/api/packages"),getData("/api/examples/capabilities"),
      getData("/api/model-test").catch(()=>({files:[]})),applicationMatches()
    ]);
    if(request!==downloadRequest)return;
    catalogOffline=library.offline;
    manualNetwork=!!library.manual_model_network && catalogOffline;
    if(!manualNetwork)networkEnabled=false;
    updateCatalogMode();
    const categories=new Set(caps.items.map(a=>a.category));
    document.querySelectorAll(".nav[data-category]").forEach(a=>a.hidden=!categories.has(a.dataset.category));
    const saved=downloadedPackages(catalog,library.downloads,profiles.files,apps.matches);
    for(const row of saved.rows){
      if(!row.item || !row.complete)continue;
      for(const app of caps.items){
        const host=app.targets?.rk3588 || app;
        const model=host.models?.find(m=>!m.downloads && m.package===row.item.name);
        if(!model)continue;
        const query=new URLSearchParams({model:model.id});
        if(app.targets)query.set("device","rk3588");
        row.route="#examples/"+app.id+"?"+query;
        break;
      }
    }
    const names=new Set(library.downloads.filter(f=>f.imported).map(f=>f.name));
    const items=libraryItems(catalog,saved,local.filter(f=>!names.has(f.name)),jobs,packages,apps.matches);
    bindCatalog(items,saved.byKey);
    window.hubTransfers?.updateUsage(saved.byKey);
    if(!catalogOffline||manualNetwork)window.hubTransfers?.refresh();
  } catch(error) {
    if(request!==downloadRequest)return;
    $("download-search").oninput=null;
    for(const id of ["catalog-pages","chip-shortcuts","model-tabs","download-results"])$(id).replaceChildren();
    workspaceLabel(list,libraryFailure("读取模型库失败","Could not load Model Hub",error));
    console.error(error);
  } finally {
    if(request===downloadRequest)list.removeAttribute("aria-busy");
  }
}

function revealInstalled() {
  libraryTab="installed";
  downloadPage=0;
  $("download-filters").querySelector(".library-reset").click();
  return loadModelHub();
}
