(() => {
  const {t, subscribe} = window.sdkLocale;
  const {soc, pcie} = document.documentElement.dataset;
  const start = document.getElementById("sdk-start");
  let service = pcie ? "mixtile-rk1820" : "mixtile-ai";
  function section(title, summary, links, command) {
    const card = document.createElement("article");
    card.className = "card release-runtime";
    const heading = document.createElement("h2"), description = document.createElement("p");
    heading.textContent = title;
    description.textContent = summary;
    description.className = "muted";
    card.append(heading, description);
    if (command) {
      const code = document.createElement("pre");
      code.textContent = command;
      card.append(code);
    }
    const actions = document.createElement("div");
    actions.className = "release-actions";
    for (const [href, text, id] of links) {
      const link = document.createElement("a");
      link.href = href;
      link.textContent = text;
      link.className = id ? "btn primary" : "btn";
      if (id) link.id = id;
      actions.append(link);
    }
    card.append(actions);
    return card;
  }
  function render() {
    const category = document.querySelector(".nav[data-category]:not([hidden])");
    document.getElementById("sdk-package-target").textContent = [soc, pcie].filter(Boolean).join(" + ");
    start.replaceChildren(
      section(t("运行第一个示例", "Run your first example"),
        t("在应用中选择设备和模型。缺少权重时，按提示下载，再用样例输入验证推理。", "Choose a device and model in an application. Download any missing weights, then run the sample input."),
        [[category?.hash || "#examples/vision", t("浏览应用", "Browse applications"), "sdk-all-examples"],
         ["#models", t("模型库", "Model Hub")]]),
      section(t("检查设备", "Check the device"),
        pcie ? t("在主机上运行下列命令查看容器和加速卡状态。设置中可更新 RKNN3 运行库和工具。", "Run these commands on the host to check the container and cards. Update RKNN3 libraries and tools in Settings.")
          : t("在主机上查看容器状态。可在设备监控中检查 NPU 和运行环境。", "Check the container on the host. Use Device Monitor to inspect the NPU and runtime."),
        [["#device?diagnostics=1", t("环境检查", "Diagnostics")], ["#settings", t("设置", "Settings")]],
        "sudo docker ps -a --filter name=" + service + (pcie ? "\nsudo docker exec " + service + " rknn-smi info" : "")),
      section(t("接入应用", "Integrate your application"),
        t("在板上使用 C/C++ SDK 调用主控 NPU，或通过 HTTP 请求运行中的服务。", "Use the C/C++ SDK for the host NPU or call the running service over HTTP."),
        [["/?doc=delivery#docs", t("SDK 接入指南", "SDK integration")], ["#api", t("API 调试", "API Explorer")]],
        "curl -fsS " + location.origin + (pcie ? "/api/rk1820" : "/api/health")));
  }
  subscribe(() => { if (start.childElementCount) render(); });
  window.initDeveloperReleases = async () => {
    render();
    try {
      const {instance} = await getData("/api/health");
      if (typeof instance === "string" && /^mixtile-[a-z0-9_.-]+$/i.test(instance) && instance !== service) {
        service = instance;
        render();
      }
    } catch { /* Keep the standard container name if health is unavailable. */ }
  };
})();
