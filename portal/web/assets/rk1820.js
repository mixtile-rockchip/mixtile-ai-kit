(() => {
  const host = document.getElementById("host-card");
  if (!host) return;
  const {t, subscribe} = window.sdkLocale;
  const panel = document.createElement("details");
  panel.id = "rk-jobs";
  panel.className = "card";
  panel.innerHTML = '<summary><strong></strong><span class="muted" id="rk-count"></span></summary>' +
    '<div id="rk-slots"></div><form>' +
    '<label>Model<select id="rk-model"></select></label>' +
    '<label>Placement<select id="rk-placement"></select></label>' +
    '<label hidden>Image<select id="rk-image"></select></label>' +
    '<label>Input<input id="rk-prompt" maxlength="1024" required></label>' +
    '<a id="rk-open" class="btn"></a>' +
    '<button type="submit" class="btn primary" disabled>Run model</button></form>' +
    '<p id="rk-hint" class="muted" role="status"></p><div id="rk-results"></div>';
  host.before(panel);
  const find = selector => panel.querySelector(selector);
  const model = find("#rk-model"), placement = find("#rk-placement"), prompt = find("#rk-prompt");
  const image = find("#rk-image"), run = find("button"), hint = find("#rk-hint");
  const results = find("#rk-results"), slots = find("#rk-slots");
  const inputs = {chat: "What is the capital of France?", vision: "Describe the picture in one sentence.",
    translate: "Translate into Chinese: Good morning.", intent: "I was charged twice.",
    rerank: "What is the capital of France? | Paris is the capital of France.",
    embedding: "A short passage about coffee.", asr: "asr_en.wav", ocr: "ocr-sample.png"};
  let data, fetching, active = 0, previousInput = "", previousModel = "";
  const {free, options, configurePlacement, newRun, cardApi, cardResult, cardName, stateLabel, freeLabel} = window.rk1820Apps;
  let downloads = [], catalogKey = "", catalogRequest;
  const selected = () => data?.models.find(m => m.model === model.value) ||
    downloads.find(m => m.id === model.value);
  async function catalog() {
    if (!panel.open || !data) return;
    const key = JSON.stringify([data.devices.length, data.models.map(m => m.model)]);
    if (catalogRequest || catalogKey === key) return;
    catalogRequest = getData("/api/examples/capabilities", {cache:"no-store"});
    try {
      const {items} = await catalogRequest;
      const packages = new Map();
      for (const app of items) {
        const row = app.targets?.rk1820 || app;
        if (!row.task) continue;
        for (const m of row.models || []) {
          if (m.downloads) packages.set(m.package, m);
        }
      }
      downloads = [...packages.values()].sort((a, b) => a.name.localeCompare(b.name));
      catalogKey = key;
      render(data);
    } catch {
      if (!data.models.length) hint.textContent = t("无法获取可下载模型，正在重试…", "Cannot load available models. Retrying…");
    } finally {
      catalogRequest = null;
    }
  }
  function element(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  }
  function configure(keepPlacement = false) {
    const m = selected();
    const link = find("#rk-open");
    link.hidden = !m || !!m.downloads;
    run.textContent = m?.downloads ? t("下载模型", "Download model") : t("运行模型", "Run model");
    if (!m) {
      previousModel = "";
      placement.replaceChildren();
      delete placement.dataset.options;
      image.parentElement.hidden = prompt.parentElement.hidden = true;
      run.disabled = true;
      hint.textContent = !catalogKey ? t("正在加载模型…", "Loading models…") :
        t("未找到可用的 RKNN3 模型。", "No supported RKNN3 packages found.");
      return;
    }
    const cards = data.devices;
    const available = cards.filter(free).length;
    const changed = previousModel !== model.value;
    const choice = configurePlacement(placement, cards, m.cards, changed && !keepPlacement);
    if (m.downloads) {
      image.parentElement.hidden = prompt.parentElement.hidden = true;
      prompt.required = false;
      previousModel = model.value;
      run.disabled = false;
      hint.textContent = m.downloads.map(s => s.source).join(" / ") + " · " +
        (m.downloads[0].size / 1048576).toFixed(1) + " MiB";
      return;
    }
    const photoOnly = ["classify", "detect", "pose", "segment"].includes(m.task);
    image.parentElement.hidden = m.task !== "vision" && !photoOnly;
    if (changed && photoOnly) image.value = m.task === "classify" ? "chelsea.jpg" : "bus.jpg";
    prompt.parentElement.hidden = photoOnly;
    prompt.required = !photoOnly;
    link.href = application(m, placement.value);
    link.textContent = m.task === "chat" || m.image_chat ? t("打开对话", "Open chat") : t("打开示例", "Open example");
    const fixed = ["asr", "ocr"].includes(m.task);
    if (changed && (photoOnly || m.task === "rerank" || previousInput === inputs.rerank || fixed || prompt.readOnly || !prompt.value || prompt.value === previousInput)) {
      prompt.value = inputs[m.task] || "";
    }
    prompt.readOnly = fixed;
    previousInput = inputs[m.task];
    previousModel = m.model;
    run.disabled = !choice || choice[2];
    const count = choice?.[0].includes(":") ? choice[0].split("#").length : Number(choice?.[0] || m.cards[0]);
    let note = count === 2 ? t("运行结束后释放两张卡。", "Both cards stay reserved until the run finishes.") :
      t("其余空闲卡可同时运行其他模型。", "Run another model on any remaining free card.");
    if (m.segmented) note = (count === 1 ? t("两个分段在同一张卡上运行。", "Both stages run on one card. ") : t("每张卡运行一个分段。", "One stage per card. ")) + note;
    if (run.disabled) note = available < count ?
      t("需要 " + count + " 张空闲卡，请更换模型或卡位。", "Requires " + count + (count === 1 ? " free card." : " free cards.") + " Choose a different model or placement.") :
      t("当前卡位不可用，请选择空闲卡或自动分配。", "This selection is unavailable. Choose a free card or use Auto.");
    if (hint.textContent !== note) hint.textContent = note;
  }
  function application(m, selected) {
    const chat = m.task === "chat" || m.image_chat;
    const params = new URLSearchParams({rk1820:m.model});
    if (chat && selected) params.set("placement", selected);
    return (chat ? "#chat" : "#examples/rk1820-" + m.task) + "?" + params;
  }
  window.bindRK1820 = button => {
    const match = data?.models.find(m => m.catalog_folder === button.dataset.rkFolder);
    const status = button.parentElement?.querySelector("[data-rk-status]");
    const state = match ? "ready" : data ? "unlinked" : "checking";
    const key = [state, t("zh","en"), match?.model].join(":");
    if (button.dataset.rkState === key) return;
    button.dataset.rkState = key;
    button.hidden = !match;
    if (status) {
      status.classList.toggle("ok", !!match);
      workspaceLabel(status, match ? ["可运行", "Ready"] : data ?
        ["已挂载 · 暂无对应示例", "Mounted · No linked example"] : ["已挂载 · 检查中", "Mounted · Checking"]);
    }
    if (!match) {
      delete button.dataset.model;
      return;
    }
    button.dataset.model = match.model;
    workspaceLabel(button, match.image_chat ? ["图片对话","Open image chat"] :
      match.task === "chat" ? ["打开对话",t("打开对话", "Open chat")] : ["打开示例",t("打开示例", "Open example")]);
    button.title = match.folder;
  };
  window.openRK1820 = name => {
    const m = data?.models.find(item => item.model === name);
    if (m) location.hash = application(m);
  };
  function render(next) {
    data = next;
    const {devices, models, images} = data;
    const count = freeLabel(devices);
    if (find("#rk-count").textContent !== count) find("#rk-count").textContent = count;
    const key = t("zh","en") + JSON.stringify(devices.map(d => [d.bus, d.state, d.model, d.devices]));
    if (slots.dataset.key !== key) {
      slots.replaceChildren(...devices.map((d, i) => {
        const slot = document.createElement("div");
        slot.dataset.state = d.state;
        slot.title = [d.bus, d.identifier].filter(Boolean).join(" · ");
        slot.append(element("b", cardName(i)), element("span", d.model ?
          (d.state === "Stopping" ? t("正在停止 · ", "Stopping · ") : "") + d.model + (d.devices.length > 1 ? t(" · 双卡", " · paired") : "") : stateLabel(d.state)));
        return slot;
      }));
      slots.dataset.key = key;
    }
    const ready = new Map(models.map(m => [m.catalog_folder.split("/").pop(), m]));
    const current = downloads.find(m => m.id === model.value);
    const installed = current && ready.get(current.package);
    const choices = [...models, ...downloads.filter(m => !ready.has(m.package))];
    options(model, choices.map(m => [m.model || m.id, (m.model || m.name) + " · " + t(m.cards.join(" 或 ") + " 张卡",
      m.cards.join(" or ") + (m.cards.at(-1) === 1 ? " card" : " cards")), Math.min(...m.cards) > devices.length,
      m.downloads ? t("可下载", "Available to download") : t("已安装", "Installed")]));
    if (installed) model.value = installed.model;
    options(image, images.map(s => [s, s]));
    configure(!!installed);
    document.querySelectorAll("[data-rk-folder]").forEach(window.bindRK1820);
    catalog();
  }
  function refresh() {
    if (!fetching) fetching = cardApi().then(render).catch(() => {
      run.disabled = true;
      hint.textContent = t("无法读取卡状态，正在重试…", "Cannot read card status. Retrying…");
    }).finally(() => { fetching = null; });
    return fetching;
  }
  model.onchange = placement.onchange = () => configure();
  panel.addEventListener("toggle", () => {
    if (panel.open) {
      catalogKey = "";
      refresh();
    }
  });
  window.addEventListener("model-installed", () => { if (panel.open) refresh(); });
  find("form").onsubmit = async event => {
    event.preventDefault();
    if (run.disabled || !selected()) return;
    const files = selected().downloads;
    if (files) return window.hubTransfers.open(files[0], files);
    const text = selected().task === "rerank" ? prompt.value.replace("|", "\n") : prompt.value;
    const body = newRun(model.value, text, placement.value);
    body.image = image.value;
    const row = document.createElement("section"), title = element("strong", model.value);
    const status = element("span", t("正在运行…", "Running…")), action = element("button", t("取消", "Cancel"));
    const output = element("p", "");
    status.className = "muted";
    action.className = "btn";
    action.type = "button";
    row.setAttribute("aria-live", "polite");
    row.append(title, status, action, output);
    results.prepend(row);
    action.onclick = async () => {
      action.disabled = true;
      try { await cardApi("/cancel", {token:body.token}); }
      catch { if (row.dataset.done !== "yes") action.disabled = false; }
    };
    const devices = data.devices;
    active++;
    run.disabled = true;
    try {
      const request = cardApi("/run", body);
      setTimeout(refresh, 300);
      const result = await request;
      status.textContent = cardResult(result, devices);
      output.textContent = result.text;
      if (result.png) {
        const img = new Image();
        img.alt = t("模型结果", "Model result");
        img.src = "data:image/png;base64," + result.png;
        row.append(img);
      }
      if (result.embedding) output.textContent += " · [" + result.embedding.slice(0, 6).map(n => n.toFixed(5)).join(", ") + ", …]";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      active--;
      row.dataset.done = "yes";
      action.textContent = t("关闭", "Dismiss");
      action.disabled = false;
      action.onclick = () => row.remove();
      [...results.querySelectorAll('[data-done="yes"]')].slice(8).forEach(old => old.remove());
      refresh();
    }
  };
  function update() {
    if (!document.hidden && (active || /^#(?:device|models)(?:\?|$)/.test(location.hash))) refresh();
  }
  function localize() {
    find("summary strong").textContent = t("RK1820 快速测试", "RK1820 quick test");
    model.parentElement.firstChild.textContent = t("模型", "Model");
    placement.parentElement.firstChild.textContent = t("卡位", "Placement");
    image.parentElement.firstChild.textContent = t("图片", "Image");
    prompt.parentElement.firstChild.textContent = t("输入", "Input");
    run.textContent = t("运行模型", "Run model");
    if (data) render(data);
  }
  localize();
  subscribe(localize);
  window.addEventListener("hashchange", update);
  document.addEventListener("visibilitychange", update);
  setInterval(update, 2000);
  update();
})();
