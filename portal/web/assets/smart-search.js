// A single collection view for on-device text and image retrieval.
window.smartSearch = function (pane, row, picker, device, signal, {node, icon, btn, localize, t}) {
  const card = device === "rk1820", api = window.rk1820Apps;
  const model = card ? picker.model : picker;
  const supportsPhotos = () => card && row.models.some(m => m.id === model.value && m.image_search);
  const sample = (zh, en) => card ? t(zh, en) : en; // MiniLM here is English.
  const photos = ["chelsea.jpg", "aerial.jpg", "coffee.jpg", "bus.jpg", "artemis.jpg", "dog.jpg"].map(file => ({
    name:file, data:file, src:"/assets/" + (["aerial.jpg","dog.jpg"].includes(file) ? "lab-samples/" : "demos/") + file
  }));
  const defaults = () => [
    sample("在设置页面检查更新，确认后安装新版容器。", "Install software updates from the Settings page."),
    sample("语音转写可识别音频中的对话。", "Speech recognition turns a recording into a written transcript."),
    sample("输入摄像头的 RTSP 地址即可查看实时画面。", "Enter the RTSP address to watch a live camera feed."),
    sample("设备监控显示处理器、内存和加速卡的负载。", "Device Monitor shows CPU load, memory usage and NPU activity.")
  ];
  const prompts = () => images
    ? [t("一杯咖啡","A cup of coffee"), t("一只猫","A cat"), t("公交车","A bus"), t("小狗","A dog")]
    : [sample("怎么查看摄像头画面？","How can I watch a live camera?"), sample("如何升级系统？","How can I install a software update?"),
       sample("怎么查看内存占用？","Where can I check memory usage?")];

  let images = supportsPhotos(), gallery = photos, passages = defaults();
  let session, expiry, busy = false, result, error = "", editing = false;
  const queries = {};
  const tabs = node("div", "", "ss-tabs");
  const photoTab = btn("", () => switchTo(true)), textTab = btn("", () => switchTo(false));
  tabs.append(photoTab, textTab);
  const toggle = btn("", () => session ? unload() : request(true)), download = btn("", saveVector);
  const toolbar = node("div", "", "ss-bar"), tools = node("div", "", "ss-tools");
  tools.append(download, toggle);
  toolbar.append(tabs, tools);

  const form = node("form", "", "ss-form"), query = node("input"), submit = node("button", "", "ex-action primary");
  query.name = "query";
  query.maxLength = 240;
  query.type = "search";
  query.required = true;
  query.value = prompts()[0];
  form.append(icon("search"), query, submit);
  const hints = node("div", "", "ss-hints"), status = node("div", "", "ss-status");
  status.setAttribute("role","status");
  const heading = node("div", "", "ss-bar"), title = node("h2"), actions = node("div", "", "ss-tools");
  const upload = node("input");
  upload.type = "file";
  upload.accept = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
  upload.multiple = upload.hidden = true;
  const edit = btn("", () => {
    if (images) return upload.click();
    if (editing) return applyEdit();
    editor.value = passages.join("\n");
    error = "";
    editing = true;
    render();
    editor.focus();
  });
  const reset = btn("", () => {
    if (images) gallery = photos;
    else passages = defaults();
    editing = false;
    clear();
  });
  actions.append(reset, edit, upload);
  heading.append(title, actions);
  const editor = node("textarea"), list = node("ol");
  editor.rows = 6;
  editor.maxLength = 1700;
  pane.classList.add("smart-search");
  pane.append(toolbar, form, hints, status, heading, editor, list);

  function clear() {
    result = null;
    error = "";
    render();
  }
  function switchTo(next) {
    if (images === next) return;
    queries[images] = query.value;
    images = next;
    editing = false;
    previousPrompt = prompts()[0];
    query.value = queries[images] ?? previousPrompt;
    clear();
  }
  function applyEdit() {
    const lines = editor.value.split("\n").map(s => s.trim()).filter(Boolean);
    if (!lines.length || lines.length > 7 || lines.some(s => Array.from(s).length > 240)) {
      error = t("请输入 1 至 7 个段落，每行一段，每段最多 240 字。","Enter 1–7 passages, one per line, up to 240 characters each.");
      render();
      return false;
    }
    passages = lines;
    editing = false;
    clear();
    return true;
  }
  function unload() {
    clearTimeout(expiry);
    if (!session) return;
    const {token} = session;
    session = null;
    if (!signal.aborted) render();
    const close = card ? api.cardApi("/cancel", {token}) : hostSession({action:"unload", token});
    return close.catch(() => {});
  }
  function saveVector() {
    const a = node("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(result.embedding)], {type:"application/json"}));
    a.download = "query-embedding.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function message(items) {
    if (busy === "upload") return t("正在准备图片…","Preparing photos…");
    if (busy === "load" || (busy && card && !session?.leased))
      return t("正在加载模型并建立索引，请稍候…","Loading the model and indexing the collection…");
    if (busy) return t("正在搜索…","Searching…");
    const deviceLabel = card && session?.leased ? picker.cardLabel(session.leased[0]) : "";
    if (result) return [t("查询","Query") + " “" + result.prompt + "”",
      card && picker.cardLabel(result.devices[0]), inferenceTiming(result),
      result.indexed != null && (result.indexed ? t("新增索引 ","Indexed ") + result.indexed : t("复用索引","Index reused")),
      result.indexed != null && !session && t("模型已释放","Model unloaded")].filter(Boolean).join(" · ");
    if (session?.leased) return [deviceLabel, t("模型已加载","Model loaded"),
      session.index === items && t("索引已就绪","Index ready"),
      t("空闲 60 秒后自动释放","Unloads after 60 seconds idle")].filter(Boolean).join(" · ");
    return t("可以先加载模型并建立索引，也可以直接搜索。","Load the model and index the collection now, or search directly.") +
      (card ? "" : t(" MiniLM 建议用英文搜索。"," Use English with MiniLM."));
  }
  let shownItems, shownResult;
  function render() {
    const items = images ? gallery : passages;
    photoTab.hidden = !supportsPhotos();
    photoTab.replaceChildren(icon("image"), t("搜图片","Images"));
    textTab.replaceChildren(icon("file-text"), t("搜文档","Passages"));
    textTab.setAttribute("aria-pressed", !images);
    photoTab.setAttribute("aria-pressed", images);
    download.hidden = !result?.embedding;
    download.textContent = t("下载查询向量","Download vector");
    toggle.textContent = busy === "load" ? t("加载中…","Loading…") :
      session?.leased ? t("释放模型","Unload model") : t("加载模型","Load model");
    query.placeholder = images ? t("描述要找的图片","Describe a photo") : t("输入要查找的问题","Ask a question");
    query.setAttribute("aria-label", query.placeholder);
    submit.textContent = busy === "search" ? t("处理中…","Working…") : t("搜索","Search");
    hints.replaceChildren(node("span", t("试试","Try")), ...prompts().map(prompt =>
      btn(prompt, () => { query.value = prompt; form.requestSubmit(); })));
    title.textContent = editing ? t("每行一段，最多 7 段，每段最多 240 字","One passage per line · up to 7 passages of 240 characters") :
      (result ? t("按余弦相似度排序","Ranked by cosine similarity") : images ? t("图库","Gallery") : t("文档段落","Passages")) + " · " + items.length;
    reset.hidden = images && gallery === photos;
    reset.textContent = t("恢复示例","Restore samples");
    edit.textContent = images ? t("替换图库","Replace gallery") : editing ? t("应用","Apply") : t("编辑段落","Edit passages");
    editor.hidden = !editing;
    editor.setAttribute("aria-label", title.textContent);
    list.hidden = editing;
    for (const control of pane.querySelectorAll("button, input")) control.disabled = !!busy;
    picker.disabled = !!busy;
    if (card && session?.leased) picker.assigned = session.leased;
    status.classList.toggle("error", !!error);
    status.setAttribute("aria-busy", !!busy);
    status.textContent = error || message(items);
    if (shownItems === items && shownResult === result) return;
    shownItems = items;
    shownResult = result;
    list.className = images ? "ss-grid" : "ss-docs";
    const order = result?.results || items.map((_, index) => ({index}));
    list.replaceChildren(...order.map(({index, score}, rank) => {
      const item = items[index], tile = node("li");
      if (images) {
        const photo = new Image();
        photo.src = item.src;
        photo.alt = item.name;
        if (item.data === "dog.jpg") photo.style.objectPosition = "50% 78%";
        tile.append(photo);
      }
      const caption = node("div", "", "ss-caption");
      if (result) caption.append(node("b", String(rank + 1)));
      caption.append(node("span", images ? item.name : item));
      if (result) {
        if (!rank) tile.className = "best";
        caption.append(node("strong", score.toFixed(3)));
      }
      tile.append(caption);
      return tile;
    }));
  }

  async function hostSearch(prompt) {
    const response = await fetch("/api/examples/embedding", {method:"POST", signal,
      headers:{...window.applicationModels.headers(model.value), "Content-Type":"application/json"},
      body:JSON.stringify({sentences:[prompt, ...passages]})});
    const data = await response.json();
    if (!response.ok) throw Error(data.error || response.statusText);
    const scores = data.result.trim().split("\n").map(line => Number(line.split("\t")[0]));
    if (scores.length !== passages.length || !scores.every(Number.isFinite)) throw Error("Unexpected MiniLM scores.");
    return {inference_ms:Number(response.headers.get("X-Inference-Ms")),
      results:scores.map((score, index) => ({index, score})).sort((a,b) => b.score - a.score)};
  }
  async function hostSession(body) {
    const closing = body.action === "unload";
    return getData("/api/examples/embedding/session", {method:"POST", keepalive:closing,
      signal:closing ? undefined : signal, headers:{...window.applicationModels.headers(model.value),
        "Content-Type":"application/json"}, body:JSON.stringify(body)});
  }
  form.onsubmit = event => {
    event.preventDefault();
    request(false);
  };
  async function request(load) {
    const prompt = query.value.trim();
    if (busy || (!load && !prompt) || (editing && !applyEdit())) return;
    clearTimeout(expiry);
    error = "";
    busy = load ? "load" : "search";
    try {
      if (card || load || session) {
        session ??= api.newRun(model.value, "", picker.placement?.value || "1");
        render();
        const collection = images ? {images:gallery.map(item => item.data)} : {passages};
        const {token, model: name, devices, cards} = session;
        const body = {token, ...collection, ...(load ? {action:"load"} : {prompt})};
        const data = card ? await api.cardApi("/search", {...body, model:name, devices, cards}, signal)
                          : await hostSession(body);
        if (signal.aborted || !session) return;
        if (!load) result = {...data, prompt};
        else result = null;
        session.leased = data.devices;
        session.index = images ? gallery : passages;
        expiry = setTimeout(unload, data.idle_seconds * 1000);
      } else {
        render();
        result = {...await hostSearch(prompt), prompt};
      }
    } catch (e) {
      error = e.message;
      unload();
    } finally {
      busy = false;
      if (!signal.aborted) render();
    }
  }
  upload.onchange = async () => {
    const files = Array.from(upload.files);
    upload.value = "";
    if (!files.length) return;
    try {
      if (files.length > 7) throw Error(t("最多选择 7 张图片。","Choose up to 7 images."));
      busy = "upload";
      render();
      const next = [];
      for (const file of files) {
        const {media, preview} = await api.imageData(file, true, 640);
        next.push({name:file.name, src:preview, data:{media}});
      }
      gallery = next;
      result = null;
      error = "";
    } catch (e) { error = e.message; }
    finally { busy = false; if (!signal.aborted) render(); }
  };
  model.addEventListener("change", () => {
    unload();
    if (images !== supportsPhotos()) switchTo(supportsPhotos());
    else clear();
  }, {signal});
  picker.placement?.addEventListener("change", () => { unload(); clear(); }, {signal});
  signal.addEventListener("abort", unload, {once:true});
  window.addEventListener("pagehide", unload, {signal});
  let previousPrompt = prompts()[0], previousDefaults = passages;
  localize(signal, () => {
    if (!result && !busy && !editing) {
      if (query.value === previousPrompt) query.value = prompts()[0];
      if (passages === previousDefaults) passages = previousDefaults = defaults();
    }
    previousPrompt = prompts()[0];
    render();
  });
};
