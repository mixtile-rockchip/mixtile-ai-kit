// Shared by native examples and the model lab. A download never replaces the active selection.
window.appChoices = (() => {
  const t = (zh, en) => window.sdkLocale.t(zh, en);
  const selectModel = (row, choice) => {
    const params = new URLSearchParams(location.hash.split("?")[1]);
    params.set("model", choice.id);
    location.hash = "#examples/" + row.id + "?" + params;
  };
  function current(row) {
    if (!row?.models || row.mode === "download" || row.mode === "rk1820" || row.id === "chat") return row;
    const key = new URLSearchParams(location.hash.split("?")[1]).get("model");
    if (!key) return row;
    const choice = row.models.find(m => m.id === key && !m.downloads);
    if (!choice) return {...row, missing:true};
    return {...row, selected:key, model:choice.name, lab:choice.lab, mode:choice.lab ? "model-lab" : undefined};
  }
  let pending;
  function download(model, row) {
    pending = {model, card:!!row.task, hash:location.hash};
    window.hubTransfers.open(model.downloads[0], model.downloads);
  }
  window.addEventListener("hashchange", () => { pending = null; });
  window.addEventListener("model-installed", async event => {
    const request = pending;
    if (!request || request.hash !== location.hash ||
        !request.model.downloads.some(s => s.id === event.detail)) return;
    const path = request.hash.split("?")[0].split("/");
    const params = new URLSearchParams(request.hash.split("?")[1]);
    try {
      const response = await fetch("/api/examples/capabilities", {cache:"no-store"});
      const caps = await response.json();
      const app = caps.items.find(row => row.id === path[1] || row.targets?.rk1820.id === path[1]);
      const device = request.card ? "rk1820" : "rk3588";
      const row = app?.targets?.[device] || app;
      const installed = row?.models?.find(m => !m.downloads && m.package === request.model.package);
      if (!installed && row?.id !== "chat") return;
      const activate = () => {
        if (pending !== request || request.hash !== location.hash) return;
        pending = null;
        if (app.targets) params.set("device", device);
        params.delete(request.card ? "model" : "rk1820");
        if (installed) params.set(request.card ? "rk1820" : "model", installed.id);
        const view = path[2] === "photo" ? "/photo" : "";
        location.hash = "#examples/" + app.id + view + (params.size ? "?" + params : "");
      };
      const dialog = document.querySelector("dialog[open]:not(.sdk-lab)");
      if (dialog) dialog.addEventListener("close", activate, {once:true});
      else activate();
    } catch { /* The next visit will fetch the updated model list. */ }
  });
  function picker(row, container, signal, onSelect) {
    const select = document.createElement("select");
    select.className = "app-model-picker";
    select.setAttribute("aria-label", t("应用模型", "Application model"));
    let active = row.selected;
    const ready = row.models.filter(m => !m.downloads);
    const online = row.models.filter(m => m.downloads);
    function group(label, models) {
      if (!models.length) return;
      const group = document.createElement("optgroup");
      group.label = label;
      for (const model of models) {
        const opt = new Option(model.name, model.id);
        opt.title = model.package || model.name;
        group.append(opt);
      }
      select.append(group);
    }
    group(t("已安装", "Installed"), ready.filter(m => m.source !== "converted"));
    group(t("已转换", "Converted"), ready.filter(m => m.source === "converted"));
    group(t("可下载", "Available to download"), online);
    select.value = active;
    select.title = select.selectedOptions[0]?.text || "";
    select.addEventListener("change", event => {
      if (select.disabled || select.value === active) {
        select.value = active;
        event.stopImmediatePropagation();
        return;
      }
      const next = row.models.find(m => m.id === select.value);
      if (!next) return;
      if (next.downloads && ready.length) {
        select.value = active;
        event.stopImmediatePropagation();
        download(next, row);
        return;
      }
      const previous = row.models.find(m => m.id === active);
      if (!!previous?.lab !== !!next.lab) return selectModel(row, next);
      active = next.id;
      select.title = next.name;
      onSelect?.(next);
    }, {signal});
    container.append(select);
    if (row.models.length === 1) {
      const note = document.createElement("small");
      note.textContent = t("仅此模型兼容", "Only compatible model");
      container.append(note);
    }
    return select;
  }
  function setup(host, row, title, description, signal) {
    const back = document.createElement("a");
    back.className = "ex-back";
    back.href = "#examples/" + row.category.toLowerCase();
    back.textContent = "← " + row.category;
    const head = document.createElement("div");
    head.className = "ex-head";
    const heading = document.createElement("h1");
    heading.textContent = title;
    const details = document.createElement("p");
    details.className = "ex-description";
    details.textContent = description;
    const panel = document.createElement("article");
    panel.className = "ex-panel";
    const controls = document.createElement("div");
    controls.className = "ex-heading-actions";
    const label = document.createElement("label");
    label.className = "ex-meta";
    label.textContent = t("模型", "Model");
    const button = document.createElement("button");
    button.className = "ex-action primary";
    const size = document.createElement("span");
    size.className = "ex-meta";
    let selected;
    function update(choice) {
      selected = choice;
      const files = choice.downloads;
      size.textContent = files ? files.map(s => s.source).join(" / ") + " · " +
        (files[0].size / 1048576).toFixed(1) + " MiB" : "";
      button.textContent = files ? t("下载模型", "Download model") : t("运行示例", "Run example");
    }
    picker(row, label, signal, update);
    update(row.models.find(m => m.id === row.selected));
    button.onclick = () => selected.downloads ? download(selected, row) : selectModel(row, selected);
    controls.append(label, size, button);
    head.append(heading);
    if (row.missing) details.textContent = t("所选模型不可用，请重新选择。", "The selected model is unavailable. Choose another model.");
    panel.append(controls);
    host.replaceChildren(back, head, details, panel);
  }
  return {current, picker, setup, download};
})();
