(() => {
  const { get, t, set, subscribe } = window.sdkLocale;
  const nav = {
    overview:["仪表盘","Dashboard"], device:["设备监控","Device Monitor"], tasks:["任务中心","Task Center"],
    models:["模型库","Model Hub"], convert:["模型转换","Model Converter"],
    Vision:["视觉应用","Vision"], Audio:["音频应用","Audio"], Language:["语言应用","Language"], chat:["大模型对话","LLM Chat"],
    sdk:["SDK 快速上手","SDK Quick Start"], docs:["开发文档","Documentation"], api:["API 调试","API Explorer"],
    benchmark:["性能测试","Benchmark"], settings:["设置","Settings"],
  };
  const groups = [
    ["工作区","Workspace"],["模型中心","Model Center"],["AI 应用","AI Applications"],
    ["开发者中心","Developer Center"],["系统","System"]
  ];
  const bindings = [];
  const bind = (node, values, key="textContent") => {
    if (node && values) bindings.push(() => {node[key] = t(...values);});
  };
  document.querySelectorAll(".side .group").forEach((node,i) => bind(node,groups[i]));
  document.querySelectorAll(".side .nav").forEach(link => {
    const labels = nav[link.dataset.category || link.dataset.page];
    link.dataset.search = labels.join(" ");
    bind(link.querySelector(".nav-label"),labels);
  });
  document.querySelectorAll("[data-preference=startup] option").forEach(el => bind(el,nav[el.value]));
  for (const id of ["overview","settings","device","tasks","models","benchmark"]) {
    const title=document.querySelector("#"+id+" .pagehead h1");
    if (title && !title.children.length) bind(title,nav[id]);
  }
  // Capture only static markup, never translate user content or model output.
  const labels = {
    "模型库":"Model Hub","导入模型包":"Import package",
    "支持 ONNX、RKNN、RKLLM、ZIP、PT、PTH。单文件最大 1 GiB，ONNX 转换上限 256 MiB。":"ONNX, RKNN, RKLLM, ZIP, PT or PTH. Limit 1 GiB per file, 256 MiB for ONNX conversion.",
    "选择文件":"Choose files","本地模型":"Local models","刷新":"Refresh","正在读取模型文件…":"Reading models…","Rockchip 官方模型目录":"Rockchip model catalog",
    "正在加载官方模型目录…":"Loading catalog…","正在检查下载环境…":"Checking the download environment…","打开模型库":"Open Model Hub",
    "已下载文件":"Downloaded files","正在读取本地文件…":"Reading local files…","在线模型目录":"Online catalog","正在加载模型目录…":"Loading catalog…",
    "更多模型来源":"More sources","从本地上传模型":"Upload a model","查看离线示例包":"View offline packages",
    "SDK 快速上手":"SDK Quick Start","部署指南":"Deployment guide","下载完整离线包":"Download offline bundle",
    "当前环境":"Current environment","正在读取状态…":"Reading status…","本机门户":"Local portal","复制地址":"Copy URL",
    "Docker 交付清单":"Docker package", "安装与扩展说明":"Installation guide",
    "正在读取容器应用清单…":"Reading the container app list…",
    "自定义分类":"Custom classifier","全部示例":"All examples","检查运行环境":"Check environment","本地设置":"Settings",
    "仅界面模式下可管理模型和浏览文档。启用推理前，请检查设备驱动并使用完整模式启动。":"Portal-only mode supports model management and documentation. Check the device drivers and start in full mode to run inference.",
    "快速上手":"Quick start","在线安装":"Online setup","离线安装":"Offline setup","服务管理":"Manage services",
    "在已联网的目标设备上运行，安装器会校验并加载 ARM64 门户镜像。":"Run on a network-connected target device to verify and load the ARM64 portal image.",
    "复制安装命令":"Copy command","操作":"Action","查看状态":"Show status","环境预检":"Preflight","启动":"Start","重启":"Restart","停止":"Stop",
    "复制命令":"Copy command","安装后在设备浏览器中打开":"After installation, open","。NPU 推理和硬件视频解码需要宿主机驱动。":" in the local browser. NPU inference and video decoding require host drivers.",
    "SDK 交付物":"SDK downloads","正在读取文件…":"Reading files…",
    "YOLO26s FP16 单图稳态基准":"YOLO26s FP16 single-image benchmark","运行稳态测试":"Run benchmark",
    "平均延迟":"Mean latency","全部测量调用的平均值":"Mean across all measured calls","P95 延迟":"P95 latency","95% 的调用在此耗时以内":"95% of calls complete within this time",
    "吞吐率":"Throughput","按平均延迟折算的帧率":"Frame rate derived from mean latency","延迟对比":"Latency comparison",
    "运行测试后显示 P50、平均值和 P95。":"Run a benchmark to see P50, mean and P95 latency.",
    "复用一次 RKNN 初始化；计时覆盖预处理、NPU 推理与后处理。":"RKNN initializes once. Timings include preprocessing, NPU inference and postprocessing.",
    "测试样图结果":"Sample output","完成一次基准测试后显示标注图。":"Annotated output appears after the first run.",
    "常驻服务请求耗时":"Service latency","上传单张图像，测量常驻 YOLO26 服务的一次请求。":"Upload one image to measure a YOLO26 service request.",
    "选择图像":"Choose image","上传并推理":"Run inference","JPEG、PNG 或 WebP，最大 25 MiB。":"JPEG, PNG or WebP, up to 25 MiB.",

    "网络设置保存在设备上，其余偏好保存在此浏览器。":"Network settings apply to the device. Preferences stay in this browser.",
    "界面外观":"Appearance","界面语言":"Interface language","主题":"Theme","Mixtile（默认）":"Mixtile (default)","浅色（白色）":"Light (white)","深色（黑色）":"Dark (black)","跟随系统":"System",
    "显示密度":"Density","舒展":"Comfortable","紧凑":"Compact","导航侧栏":"Sidebar","自动模式会在小屏幕收起侧栏。":"Auto hides the sidebar on small screens.",
    "自动":"Auto","显示":"Visible","隐藏":"Hidden","工作区":"Workspace","启动页":"Start page","打开平台首页时进入此页面。":"Shown when you open the portal.",
    "设备监控":"Device monitoring","面板刷新间隔":"Refresh interval","设备继续每秒采样，图表保留原始采样点。":"Charts keep every one-second sample.",
    "趋势时间窗":"Chart window","温度单位":"Temperature unit","摄氏 °C":"Celsius °C","华氏 °F":"Fahrenheit °F",
    "显示 CPU 每核图":"Show CPU core charts","显示仪表盘推理服务":"Show inference services on Dashboard","恢复默认设置":"Restore defaults",
    "实时硬件监控":"Real-time hardware monitoring","更新于":"Updated","暂停显示":"Pause","总占用率":"Total utilization","窗口峰值":"Peak",
    "已用":"Used","可用":"Available","总计":"Total","频率":"Frequency","核 0":"Core 0","核 1":"Core 1","核 2":"Core 2",
    "根分区已用":"Root used","下载":"Down","上传":"Up","CPU 每核占用率":"CPU usage by core","能效核":"Efficiency","性能核":"Performance",
    "推理服务":"Inference services","目标检测":"Object detection",
    "系统 RKNN Runtime":"System RKNN Runtime",
    "硬件、运行环境与板载温度传感器":"Hardware, runtime and temperature sensors","刷新设备":"Refresh","主机与系统":"Host and system",
    "正在读取设备信息…":"Reading device…","推理环境":"Inference runtime","NPU 当前频率":"NPU frequency","NPU 核心占用率":"NPU usage by core",
    "采样网卡":"Network interfaces","查看实时趋势":"View live charts","温度传感器":"Thermal sensors","正在读取":"Loading",
    "查看转换进度，浏览和下载模型。":"Track conversion jobs and download models.",
    "模型转换":"Model Converter","正在读取转换队列…":"Reading queue…","打开转换器":"Open converter","模型下载":"Model Download",
    "浏览官方来源与可下载文件。":"Browse official sources and files.","浏览下载目录":"Browse downloads","性能测试":"Benchmark",
    "测量 YOLO26s 的稳态延迟和吞吐。":"Measure YOLO26s latency and throughput.","打开性能测试":"Open benchmark","转换任务":"Conversion jobs","暂无转换记录。":"No conversions yet.",
    "监控设置":"Monitor settings","快捷操作":"Keyboard shortcuts","切换侧栏":"Toggle sidebar",
    "查找页面和应用":"Find pages and apps","搜索当前文档库":"Search documentation","退出专注阅读或关闭弹窗":"Exit focus mode or close dialog",
    "操作会在当前浏览器生效。":"These shortcuts work in this browser.",
  };
  for (const seconds of [1,2,5,15,30,60]) labels[seconds+" 秒"] = seconds+" s";
  for (const root of document.querySelectorAll("#settings,#overview,#device,#tasks,#models,#sdk,#benchmark")) {
    const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    let node;
    while ((node=walker.nextNode())) {
      const label=node.data.trim();
      if (!Object.hasOwn(labels,label) || node.parentElement.closest("[data-preference=startup]")) continue;
      bind(node,[node.data,node.data.replace(label,labels[label])],"data");
    }
  }
  for (const [name,zh] of Object.entries({Memory:"内存",Temperature:"温度",Network:"网络",Storage:"存储"})) {
    const heading = [...document.querySelectorAll("#overview h2")].find(node=>node.textContent===name);
    bind(heading,[zh,name]);
  }
  window.sdkNav = Object.freeze({label:key=>nav[key] ? t(...nav[key]) : key});
  const setAttr = (selector,key,zh,en) => {
    const el = document.querySelector(selector);
    if (el) bindings.push(() => el.setAttribute(key,t(zh,en)));
  };
  setAttr(".side nav","aria-label","主导航","Main navigation");
  setAttr("#jump-open","aria-label","快速查找","Quick search");
  setAttr("#jump-dialog","aria-label","快速查找","Quick search");
  setAttr("#jump-close","aria-label","关闭","Close");
  setAttr("#jump-list","aria-label","搜索结果","Search results");
  setAttr("#settings form","aria-label","平台设置","Platform settings");
  setAttr("#sdk-offline-sha","aria-label","下载完整离线包的 SHA-256 校验文件","Download the SHA-256 checksum for the offline bundle");
  setAttr("#sdk-models","aria-label","本机模型","Local models");
  setAttr("#sdk-command-tabs","aria-label","选择操作","Choose an action");
  setAttr("#sdk-online .range-toggle","aria-label","下载工具","Download tool");
  for (const attr of ["placeholder","aria-label"]) setAttr("#jump-input",attr,"搜索页面、应用、开发文档","Search pages, apps and docs");
  bind(document.querySelector("#jump-open span"),["快速查找","Quick search"]);
  bind(document.querySelector(".jump-footer span:last-child"),["↑ ↓ 选择　↵ 打开　Esc 关闭","↑ ↓ Select　↵ Open　Esc Close"]);
  const aria = {
    "搜索本地文件":"Search local files", "搜索本地模型文件":"Search local models", "搜索模型或任务":"Search models or tasks",
    "搜索官方模型目录":"Search model catalog","搜索模型、任务或格式":"Search models, tasks or formats", "搜索在线模型目录":"Search online catalog",
    "更多模型来源":"More sources","图表时间范围":"Chart window","YOLO26s 基准测试样图和检测框":"YOLO26s annotated sample image",
  };
  for (const el of document.querySelectorAll("#models input,#models nav,#overview [aria-label],#benchmark img")) {
    for (const key of ["placeholder","aria-label","alt"]) {
      const value=el.getAttribute(key);
      if (aria[value]) bindings.push(()=>el.setAttribute(key,t(value,aria[value])));
    }
  }
  const toggle = document.getElementById("language-toggle");
  toggle.onclick = () => set(get()==="zh" ? "en" : "zh");
  function render() {
    for (const update of bindings) update();
    toggle.querySelector("span").textContent = t("EN","中");
    toggle.title = t("Switch to English","切换到简体中文");
    toggle.setAttribute("aria-label",toggle.title);
    toggle.lang = t("en","zh-CN");
  }
  subscribe(render);
  render();
})();

// The memory policy belongs to the device. Only its presentation follows the browser locale.
(() => {
  const {t} = window.sdkLocale;
  const states = {
    loaded:["已加载","Loaded","pass"], standby:["按需待命","Standby","neutral"],
    loading:["加载中","Loading","neutral"], generating:["生成中","Generating","pass"],
    unloading:["正在释放","Unloading","neutral"], error:["异常","Error","fail"],
    disabled:["未启用","Disabled","neutral"], unknown:["未知","Unknown","neutral"]
  };
  const fmt = (n,unit) => Number.isFinite(n) && n >= 0
    ? n.toLocaleString(t('zh-CN','en-US'),{maximumFractionDigits:1}) + ' ' + unit : '—';
  const label = state => t(...(states[state] || states.unknown));
  const tone = state => (states[state] || states.unknown)[2];
  function badge(element, state) {
    element.textContent=label(state);
    element.dataset.state=state || "unknown";
    element.className="pill llm-state "+({pass:"ok",fail:"llm-error",neutral:"llm-neutral"}[tone(state)]);
  }
  const duration = n => fmt(n, t("秒","s"));
  function metrics(memory) {
    return {
      rss: Number.isFinite(memory?.rss_bytes) ? fmt(memory.rss_bytes/1048576, "MiB") : "—",
      load: fmt(memory?.last_load_ms, "ms"),
      mode: memory?.mode === 'resident' ? t("常驻","Resident")
        : memory?.mode === 'idle' ? t("空闲后释放","Unload when idle") + " · " + duration(memory.idle_seconds) : "—",
      remaining: memory?.mode === 'idle' && memory.state === 'loaded' && !memory.busy
        ? duration(memory.idle_remaining_seconds) : "—",
    };
  }
  function hint(memory) {
    if (!memory) return t("无法读取模型状态，请检查设备连接。","Check the device connection to read the model state.");
    if (memory.state==='disabled') return t("当前未启用硬件推理。请检查驱动并以硬件模式启动。","Check the drivers and start in hardware mode to enable inference.");
    if (memory.state==='error') {
      const messages = {
        load_failed: ["加载失败。请检查模型文件和可用内存。","Load failed. Check the model files and available memory."],
        run_failed: ["生成失败。请检查可用内存并重试。","Generation failed. Check available memory and retry."],
        service_unavailable: ["无法连接 RKLLM 服务。请在设备监控中检查运行环境。","RKLLM is unavailable. Check the environment in Device Monitor."],
        runtime_failed: ["运行库异常。请检查 RKLLM 运行库和 NPU 驱动。","Runtime error. Check the RKLLM library and NPU driver."],
      };
      return t(...(messages[memory.error] || ["模型不可用。请检查模型文件、可用内存与服务状态。","Model unavailable. Check model files, available memory and service status."]));
    }
    if (!memory.managed) return t("当前服务不支持内存策略。请更新 RKLLM 服务。","Update the RKLLM service to manage model memory.");
    if (memory.state==='loading') return t("正在加载 Qwen2.5-0.5B，完成后即可对话。","Loading Qwen2.5-0.5B for chat.");
    if (memory.state==='unloading') return t("正在释放模型内存。","Releasing model memory.");
    if (memory.state==='standby') return t("模型已释放。下次发送消息时会自动加载。","Model unloaded. Your next message will load it automatically.");
    if (memory.busy || memory.state==='generating') return t("正在生成回复。生成期间模型保持加载。","Generating a reply. The model stays loaded during generation.");
    return memory.mode==='idle' ? t("每次回复结束后，空闲计时重新开始。","The idle timer restarts after each reply.")
      : t("模型保持加载，可直接开始对话。","The model stays loaded for immediate replies.");
  }
  window.sdkLlmMemory=Object.freeze({label,tone,badge,metrics,hint});
})();
