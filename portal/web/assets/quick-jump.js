(() => {
  const get = id => document.getElementById(id);
  const {t,subscribe} = window.sdkLocale;
  const dialog = get("jump-dialog"), input = get("jump-input"), list = get("jump-list");
  const openButton = get("jump-open"), theme = get("theme-toggle");
  const dark = () => document.documentElement.dataset.theme === "dark";
  const nextTheme = () => dark() ? "light" : document.documentElement.dataset.theme === "mixtile" ? "dark" : "mixtile";
  const updateTheme = () => {
    theme.title = nextTheme()==="mixtile" ? t("切换到 Mixtile 主题","Switch to Mixtile theme") : dark() ? t("切换到浅色主题","Switch to light mode") : t("切换到深色主题","Switch to dark mode");
    theme.setAttribute("aria-label", theme.title);
    theme.querySelector("use").setAttribute("href", "/assets/icons.svg#" + (nextTheme()==="mixtile"?"layers": dark() ? "sun" : "moon"));
  };
  updateTheme();
  subscribe(updateTheme);
  new MutationObserver(updateTheme).observe(document.documentElement, { attributes:true, attributeFilter:["data-theme"] });
  theme.onclick = () => window.bladePreferences.set("theme", nextTheme());
  if (/Mac|iPhone|iPad/.test(navigator.platform)) openButton.querySelector("kbd").textContent = "⌘ K";

  const aliases = {
    overview: "仪表盘 实时监控 温度 CPU NPU network memory temperature live storage trends", device: "设备监控 环境检查 runtime sensors diagnostics", tasks: "任务中心 队列 jobs queue",
    models: "模型库 模型下载 导入 已安装 download import installed packages", convert: "模型转换 ONNX RKNN INT8 FP16",
    Vision: "视觉 图像", Language: "语言 对话 LLM", Audio: "声音 语音 音频",
    sdk: "在线 离线 部署 安装 快速上手 C++ Docker 验收报告 online offline deployment install download report", docs: "开发文档 manual guides",
    api: "接口 调试 Key OpenAPI", benchmark: "性能 基准测试 latency throughput", settings: "设置 主题 侧栏 语言 偏好 theme sidebar preferences shortcuts language",
  };
  const pages = [...document.querySelectorAll(".side a.nav")].map(link => ({
    get title() {return link.textContent.trim();}, href: link.hash, keywords: [link.dataset.search, aliases[link.dataset.category || link.dataset.page]].join(" "),
    get group() {return t("页面","Page");}, icon:link.querySelector("use").getAttribute("href").split("#")[1],
  }));
  const docs = document.documentElement.dataset.soc ? [] : (window.sdkDocIndex || []).map(row => ({...row, get title(){return t(row.title,row.english);}, get group(){return t("文档","Guide");}, icon:"book"}));
  let examples, selected;
  subscribe(() => { if (dialog.open) render(true); });
  function select(index) {
    if (!list.children.length) return;
    list.children[selected]?.setAttribute("aria-selected", "false");
    selected = (index + list.children.length) % list.children.length;
    const item = list.children[selected];
    input.setAttribute("aria-activedescendant", item.id);
    item.setAttribute("aria-selected", "true");
    item.scrollIntoView({block:"nearest"});
  }
  function render(keepSelection = false) {
    const words = input.value.trim().toLowerCase().split(/\s+/);
    const rows = [...pages, ...(examples || []), ...docs].filter(row => {
      const line = [row.title, row.english, row.keywords, row.group].join(" ").toLowerCase();
      return words.every(word => line.includes(word));
    });
    const focus = keepSelection ? list.children[selected]?.getAttribute("href") : null;
    list.replaceChildren();
    input.removeAttribute("aria-activedescendant");
    get("jump-count").textContent = rows.length ? rows.length + t(" 个结果",rows.length === 1 ? " result" : " results") : t("未找到匹配项，请换个关键词","No results. Try another search.");
    for (const [i, row] of rows.entries()) {
      const link = document.createElement("a");
      link.href = row.href;
      link.id = "jump-" + i;
      link.setAttribute("role","option");
      link.tabIndex = -1;
      const icon = openButton.querySelector("svg").cloneNode(true);
      icon.querySelector("use").setAttribute("href", "/assets/icons.svg#" + row.icon);
      const title = document.createElement("span");
      title.textContent = row.title;
      const kind = document.createElement("small");
      kind.textContent = row.group;
      link.append(icon, title, kind);
      link.onclick = () => dialog.close();
      list.append(link);
    }
    select(Math.max(0, rows.findIndex(row => row.href === focus)));
  }
  async function open() {
    if (dialog.open) return;
    if (matchMedia("(max-width:650px)").matches) get("nav-shade").click();
    dialog.showModal();
    input.value = "";
    input.focus();
    render();
    if (examples && !document.documentElement.dataset.soc) return;
    try {
      const response = await fetch("/assets/demos/catalog.json");
      if (!response.ok) return;
      examples = (await response.json()).map(row => ({
        get title(){return t(row.zhTitle || row.title, row.title);}, href:"#examples/" + row.id, get group(){return t("应用","App");},
        keywords: [row.model, row.category, row.description, row.zhTitle, row.title].join(" "),
        icon:({Vision:"scan",Audio:"waveform",Language:"chat"})[row.category] || "chip",
      }));
      if (dialog.open) render(true);
    } catch { /* Navigation and the local documentation index remain searchable. */ }
  }
  openButton.onclick = open;
  get("jump-close").onclick = () => dialog.close();
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  input.oninput = () => render();
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === "Enter") list.children[selected]?.click();
    else if (["ArrowDown","ArrowUp"].includes(event.key)) {
      event.preventDefault();
      select(selected + (event.key === "ArrowDown" ? 1 : -1));
    }
  };
  window.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      open();
    }
  });
})();
