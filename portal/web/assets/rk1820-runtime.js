(() => {
  const page = document.querySelector("#settings .pagehead");
  if (!page || document.getElementById("rk1820-runtime")) return;
  const endpoint = "/api/rk1820/runtime";
  const {t, subscribe} = window.sdkLocale;
  const card = document.createElement("section");
  card.id = "rk1820-runtime";
  card.className = "card settings-card";
  card.setAttribute("aria-labelledby", "rk1820-runtime-title");
  card.style.cssText = "display:grid;gap:12px;padding:20px;margin-bottom:18px";
  card.innerHTML = `
    <div style="display:flex;align-items:center;flex-wrap:wrap;gap:12px">
      <h2 id="rk1820-runtime-title" style="margin:0"></h2>
      <span class="muted" data-current></span>
    </div>
    <div class="muted" data-guide></div>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <input type="file" hidden accept=".tgz,.tar.gz,application/gzip,application/x-gzip" aria-label="RKNN3 installer">
      <button type="button" class="btn" data-select>Choose package</button>
      <span style="flex:1;min-width:160px;overflow-wrap:anywhere" data-file>EVB1 · .tgz or .tar.gz</span>
      <button type="button" class="btn primary" data-install disabled>Install runtime</button>
    </div>
    <div role="status" aria-live="polite" style="overflow-wrap:anywhere"></div>
    <details hidden><summary>Installed files and package SHA-256</summary>
      <div data-installed style="white-space:pre-line"></div><code style="overflow-wrap:anywhere"></code></details>`;
  page.after(card);
  const get = query => card.querySelector(query);
  const input = get("input"), select = get("[data-select]"), install = get("[data-install]");
  const status = get("[role=status]"), file = get("[data-file]");
  let max = 128 * 1024 * 1024, current, errorMessage;
  function localize() {
    get("h2").textContent = t("RK1820 运行库", "RK1820 runtime");
    get("[data-guide]").textContent = t("上传与主机驱动匹配的可信 ARM64 安装包，可更新容器中的 RKNN3 运行库和工具。主机负责驱动、固件与服务。",
      "Upload a trusted ARM64 package matching the host driver to update the RKNN3 libraries and tools. The host manages drivers, firmware and services.");
    select.textContent = t("选择安装包", "Choose package");
    install.textContent = t("安装运行库", "Install runtime");
    get("summary").textContent = t("已安装文件与安装包 SHA-256", "Installed files and package SHA-256");
    if (!input.files.length) file.textContent = "EVB1 · .tgz / .tar.gz";
    const labels = {missing:t("未安装", "Not installed"), bundled:t("内置默认版本", "Built-in default"),
      uploaded:t("已使用上传版本", "Uploaded runtime active")};
    get("[data-current]").textContent = current ? labels[current.source] +
      (current.smi_version ? " · SMI " + current.smi_version : "") : errorMessage || t("正在检查运行库…", "Checking runtime…");
  }
  subscribe(localize);
  localize();
  function display(info) {
    max = info.max_bytes;
    current = info;
    localize();
    get("details").hidden = !info.sha256;
    get("[data-installed]").textContent = (info.files || []).join("\n");
    get("code").textContent = info.sha256 || "";
  }
  async function request(options) {
    const response = await fetch(endpoint, {cache:"no-store", ...options});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Runtime request failed.");
    return result;
  }
  select.onclick = () => input.click();
  input.onchange = () => {
    const picked = input.files[0];
    if (!picked) return;
    file.textContent = picked.name + " · " + (picked.size / 1048576).toFixed(1) + " MiB";
    install.disabled = !picked.size || picked.size > max || !/\.(tgz|tar\.gz)$/i.test(picked.name);
    status.textContent = install.disabled ? t("请选择不超过 128 MiB 的 .tgz 或 .tar.gz 文件。","Select a .tgz or .tar.gz file up to 128 MiB.") : "";
  };
  install.onclick = async () => {
    const body = input.files[0];
    if (!body || install.disabled) return;
    install.disabled = select.disabled = true;
    card.setAttribute("aria-busy", "true");
    status.textContent = t("正在上传并在板上验证运行库…", "Uploading and testing the runtime on the board…");
    try {
      const info = await request({method:"POST", body,
        headers:{"Content-Type":"application/octet-stream", "X-RK1820-Upload":"1"}});
      input.value = "";
      display(info);
      status.textContent = t("运行库已就绪，已验证 " + info.cards + " 张卡。", "Runtime ready. Verified " + info.cards + (info.cards === 1 ? " card." : " cards."));
    } catch (error) {
      status.textContent = error.message;
    } finally {
      card.removeAttribute("aria-busy");
      select.disabled = false;
      install.disabled = !input.files.length;
    }
  };
  request().then(display).catch(error => { errorMessage = error.message; localize(); });
})();
