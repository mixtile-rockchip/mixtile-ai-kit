(() => {
  const {t} = window.sdkLocale;
  const series = {
    cpu: [["CPU", "var(--plot-blue)", x => x.cpu.percent]],
    memory: [["Memory", "var(--plot-violet)", x => x.memory.percent]],
    npu: [
      ["核心 0", "var(--plot-blue)", x => x.npu.cores?.[0], x => Number.isFinite(x.npu.cores?.[0])],
      ["核心 1", "var(--plot-teal)", x => x.npu.cores?.[1], x => Number.isFinite(x.npu.cores?.[1])],
      ["核心 2", "var(--plot-orange)", x => x.npu.cores?.[2], x => Number.isFinite(x.npu.cores?.[2])],
      ["NPU", "var(--plot-teal)", x => hasNpuCores(x) ? null : x.npu.percent, x => !hasNpuCores(x)],
    ],
    frequency: [["Frequency", "var(--plot-violet)", x => x.npu.frequency_hz && x.npu.frequency_hz / 1e6]],
    storage: [["Storage", "var(--plot-slate)", x => x.storage.percent]],
    temperature: [
      ["CPU", "var(--plot-orange)", x => x.temperature.cpu_c],
      ["GPU", "var(--plot-violet)", x => x.temperature.gpu_c],
      ["NPU", "var(--plot-teal)", x => x.temperature.npu_c],
    ],
    network: [
      ["下载", "var(--plot-blue)", x => x.network.download_bytes_per_second],
      ["上传", "var(--plot-teal)", x => x.network.upload_bytes_per_second],
    ],
  };
  const byId = id => document.getElementById(id);
  const memoryUI = window.sdkLlmMemory;
  const memoryCard = document.createElement("article");
  memoryCard.className = "card detail-span llm-device";
  memoryCard.innerHTML = `
    <div class="metric-heading">
      <svg class="ui-icon" aria-hidden="true"><use href="/assets/icons.svg#chat"></use></svg>
      <h2>RKLLM · Qwen2.5-0.5B</h2>
      <span id="device-llm-state" class="pill">—</span>
      <a href="#settings?memory=1" id="device-llm-settings"></a>
    </div>
    <dl class="llm-measures">
      <div><dt id="device-llm-mode-label"></dt><dd id="device-llm-mode">—</dd></div>
      <div><dt id="device-llm-rss-label"></dt><dd id="device-llm-rss">—</dd></div>
      <div><dt id="device-llm-load-label"></dt><dd id="device-llm-load">—</dd></div>
      <div><dt id="device-llm-remaining-label"></dt><dd id="device-llm-remaining">—</dd></div>
    </dl>
    <p class="llm-policy-note" id="device-llm-note"></p>`;
  byId("device-thermal").closest("article").before(memoryCard);
  function renderMemory(memory) {
    memoryUI.badge(byId("device-llm-state"),memory?.state);
    for (const [name,value] of Object.entries(memoryUI.metrics(memory))) set("device-llm-"+name,value);
    set("device-llm-note",memoryUI.hint(memory));
    const sdk = byId("sdk-rkllm-memory-state");
    if (sdk && memory) {
      sdk.textContent = memoryUI.label(memory.state);
      sdk.dataset.tone = memoryUI.tone(memory.state);
    }
  }
  function memoryLabels() {
    set("device-llm-settings",t("管理内存","Manage memory"));
    set("device-llm-mode-label",t("加载策略","Load policy"));
    set("device-llm-rss-label",t("进程 RSS","Process RSS"));
    set("device-llm-load-label",t("上次加载","Last load"));
    set("device-llm-remaining-label",t("距释放","Unload in"));
  }
  const set = (id, text) => { byId(id).textContent = text; };
  const number = (value, unit = "") => Number.isFinite(value) ? value.toFixed(1) + unit : "—";
  const formatBytes = (value, rate = false) => {
    if (!Number.isFinite(value)) return "—";
    const units = ["B", "KiB", "MiB", "GiB", "TiB"];
    let order = 0;
    while (value >= 1024 && order < units.length - 1) {
      value /= 1024;
      order++;
    }
    return value.toFixed(order ? 1 : 0) + " " + units[order] + (rate ? "/s" : "");
  };
  const chartNames = {
    cpu: "CPU 总占用率", memory: "内存使用率", npu: "NPU 占用率",
    frequency: "NPU 频率", storage: "磁盘使用率",
    temperature: "CPU、GPU 和 NPU 温度", network: "上传和下载速率",
  };
  const charts = [];
  const freeze = byId("monitor-freeze");
  const clock = new Intl.DateTimeFormat("zh-CN", {hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"});
  const preferences = window.bladePreferences;
  let samples = [];
  let frozen = null;
  let after = "";
  let timer;
  let inFlight = false;
  let forceFull = true;
  let lastChange = 0;

  function temperature(value, tick = false) {
    if (!Number.isFinite(value)) return "—";
    const fahrenheit = preferences.get().temperature === "fahrenheit";
    const amount = fahrenheit ? value * 9 / 5 + 32 : value;
    const unit = fahrenheit ? " °F" : " °C";
    return tick && Number.isInteger(amount) ? amount + unit : number(amount, unit);
  }

  function chartValue(name, value, tick = false) {
    if (name === "network") return formatBytes(value, true);
    if (name === "temperature") return temperature(value, tick);
    const unit = name === "frequency" ? " MHz" : "%";
    return tick && Number.isInteger(value) ? value + unit : number(value, unit);
  }

  const detail = byId("telemetry-detail");
  let expanded;
  let healthy = false;

  function timeWindow(history) {
    const range = Number(preferences.get().range);
    const end = Date.parse(history.at(-1).timestamp);
    const start = end - range * 1000;
    const points = history.map(data => ({ time: Date.parse(data.timestamp), data }))
      .filter(point => point.time >= start && point.time <= end);
    return { points, start, end, range };
  }

  function renderCharts() {
    const history = frozen || samples;
    if (!history.length) return;
    const { points, start, end } = timeWindow(history);
    const cpu = points.map(sample => sample.data.cpu.percent).filter(Number.isFinite);
    set("cpu-peak", cpu.length ? number(Math.max(...cpu), "%") : "—");
    set("cpu-average", t("平均 ", "Avg ") + (cpu.length ? number(mean(cpu), "%") : "—"));
    // Use one shared scale for all visible cores so their heights remain comparable.
    const maxCore = Math.max(...points.flatMap(({ data }) => data.cpu.cores).filter(Number.isFinite));
    const scale = [0, [10, 25, 50, 100].find(value => value >= maxCore) || 100];
    charts.forEach(chart => chart.render(points, start, end, /^cpu\d+$/.test(chart.kind) ? scale : undefined));
    if (expanded) showDetail(points, start, end);
  }

  function mean(values) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  const zoneLabels = {
    "soc-thermal": ["SoC", "SoC"], "gpu-thermal": ["GPU", "GPU"], "npu-thermal": ["NPU", "NPU"],
    "bigcore0-thermal": ["CPU 大核 0", "CPU big 0"], "bigcore1-thermal": ["CPU 大核 1", "CPU big 1"],
    "littlecore-thermal": ["CPU 小核", "CPU little"], "center-thermal": ["芯片中心", "Die center"],
  };
  const sensorCells = new Map();

  function updateSensors(sample) {
    const zones = sample.temperature?.zones || {};
    const list = byId("device-thermal");
    const active = Object.keys(zones).sort();
    const { points, start, end, range } = timeWindow(samples);
    set("device-sensor-time", t("近 ", "Last ") + range + t(" 秒 · ", " s · ") + clock.format(end));
    if (!active.length) {
      sensorCells.clear();
      if (!list.firstElementChild || list.textContent !== t("暂无传感器数据","No sensor readings")) {
        const empty = document.createElement("div");
        empty.className = "sensor-cell muted";
        empty.textContent = t("暂无传感器数据","No sensor readings");
        list.replaceChildren(empty);
      }
      return;
    }
    if (active.length !== sensorCells.size || active.some(zone => !sensorCells.has(zone))) {
      sensorCells.clear();
      list.replaceChildren();
      for (const zone of active) {
        const cell = document.createElement("div");
        cell.className = "sensor-cell";
        cell.title = zone;
        const name = document.createElement("dt");
        name.textContent = zoneLabels[zone] ? t(...zoneLabels[zone]) : zone;
        const reading = document.createElement("dd");
        const value = document.createElement("strong");
        const sparkline = document.createElement("div");
        sparkline.className = "telemetry-chart";
        sparkline.dataset.compact = "";
        const color = zone.startsWith("npu") ? "var(--plot-teal)" : zone.startsWith("gpu")
          ? "var(--plot-violet)" : "var(--plot-orange)";
        const chart = new window.TelemetryChart(sparkline, name.textContent, "temperature",
          [[name.textContent, color, data => data.temperature?.zones?.[zone]]], temperature,
          (source, point) => sensorCells.forEach(entry => entry.chart.select(point, entry.chart === source)));
        chart.missing.textContent = "—";
        reading.append(value, sparkline);
        cell.append(name, reading);
        list.append(cell);
        sensorCells.set(zone, { value, chart });
      }
    }
    const readings = points.flatMap(({ data }) => Object.values(data.temperature?.zones || {})).filter(Number.isFinite);
    const scale = readings.length ? [Math.floor(Math.min(...readings)) - 1, Math.ceil(Math.max(...readings)) + 1] : undefined;
    for (const [zone, { value, chart }] of sensorCells) {
      value.textContent = temperature(zones[zone]);
      chart.render(points, start, end, scale);
    }
  }

  function updatePercent(name, value) {
    const reading = byId(name + "-value");
    reading.textContent = number(value, "%");
    if (Number.isFinite(value)) reading.style.setProperty("--usage", value + "%");
    else reading.style.removeProperty("--usage");
    reading.classList.toggle("has-reading", Number.isFinite(value));
  }

  function npuFrequency(sample) {
    const hz = sample.npu.frequency_hz;
    return Number.isFinite(hz) ? number(hz / 1e6, " MHz") : "—";
  }

  function hasNpuCores(sample) {
    return Boolean(sample.npu.cores?.some(Number.isFinite));
  }

  function npuCore(value) {
    return Number.isFinite(value) ? value + "%" : "—";
  }

  function updateText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function updateMetrics(list, entries) {
    entries.forEach(([name, value], i) => {
      let pair = list.children[i];
      if (!pair) {
        pair = document.createElement("div");
        pair.append(document.createElement("dt"), document.createElement("dd"));
        list.append(pair);
      }
      updateText(pair.firstChild, name);
      updateText(pair.lastChild, value);
    });
  }

  function updateCore(container, index, label, value, max, text) {
    let line = container.children[index];
    if (!line) {
      line = document.createElement("label");
      line.append(label, document.createElement("progress"), document.createElement("span"));
      container.append(line);
    }
    updateText(line.firstChild, label);
    const bar = line.querySelector("progress");
    const valid = Number.isFinite(value) && max > 0;
    if (valid && bar.max !== max) bar.max = max;
    if (bar.value !== (valid ? value : 0) || !bar.hasAttribute("value")) bar.value = valid ? value : 0;
    updateText(line.lastChild, valid ? text : "—");
  }

  function deviceStatus(status) {
    return t(({Online:"在线", Offline:"离线"})[status] || status, status);
  }

  function updateCardStatus(card, status) {
    const badge = card.querySelector("strong");
    updateText(badge, deviceStatus(status));
    const color = status === "Online" ? "available" : "unavailable";
    if (badge.className !== color) badge.className = color;
  }

  function renderAccelerators(sample) {
    const grid = byId("rk1820-devices");
    const devices = sample.accelerators?.devices;
    if (!grid || !devices) return;
    const host = byId("host-card");
    const pct = n => Number.isFinite(n) ? n + "%" : "—";
    if (host && document.documentElement.dataset.soc === "RK3588") {
      if (host.hidden) host.hidden = false;
      updateText(host.querySelector("h2"), t("RK3588 · 主控", "RK3588 · Host"));
      updateText(host.querySelector("h3"), t("NPU 各核占用率", "NPU core utilization"));
      updateCardStatus(host, "Online");
      updateMetrics(host.querySelector("dl"), [
        [t("CPU 占用率", "CPU load"), pct(sample.cpu.percent)],
        [t("GPU 占用率", "GPU load"), pct(sample.gpu?.percent)],
        [t("内存", "Memory"), formatBytes(sample.memory.used_bytes) + " / " + formatBytes(sample.memory.total_bytes)],
        [t("NPU 占用率", "NPU load"), pct(sample.npu.percent)],
        [t("NPU 频率", "NPU clock"), npuFrequency(sample)],
        [t("温度", "Temperature"), temperature(sample.temperature.cpu_c)]
      ]);
      const cores = host.querySelector(".host-cores");
      for (let i = 0; i < 3; i++) {
        const value = sample.npu.cores?.[i];
        updateCore(cores, i, t("核 ", "Core ") + i, value, 100, pct(value));
      }
    }
    if (grid.hidden) grid.hidden = false;
    const previous = new Map([...grid.children].map(card => [card.dataset.bus, card]));
    for (const [i, device] of devices.entries()) {
      let card = previous.get(device.bus);
      if (!card) {
        card = document.createElement("article");
        card.className = "card rk-card";
        card.dataset.bus = device.bus;
        card.innerHTML = '<header><h2></h2><strong></strong></header><p class="muted"></p>' +
          '<dl></dl><h3>Core memory</h3><div class="card-cores"></div>';
        grid.append(card);
      }
      previous.delete(device.bus);
      updateText(card.querySelector("h3"), t("各核内存", "Core memory"));
      updateCardStatus(card, device.status);
      updateText(card.querySelector("h2"), "RK1820 · " + (device.identifier || t("卡 ", "Card ") + i));
      updateText(card.querySelector("p"), "PCIe " + device.bus + (device.firmware ? t("  ·  固件 ", "  ·  Firmware ") + device.firmware : ""));
      updateMetrics(card.querySelector("dl"), [
        [t("NPU 占用率", "NPU load"), pct(device.percent)],
        [t("温度", "Temperature"), device.temperature_c == null ? "—" : device.temperature_c + " °C"],
        [t("内存", "Memory"), device.total_mib == null ? "—" : device.used_mib + " / " + device.total_mib + " MiB"]
      ]);
      // Reserve all eight rows even when a card misses a memory sample.
      const cores = card.querySelector(".card-cores");
      for (let j = 0; j < 8; j++) {
        const node = device.core_memory?.[j];
        const text = node ? node.used_mib.toFixed(1) + " / " + node.total_mib.toFixed(1) +
          " MiB · " + Math.round(100 * node.used_mib / node.total_mib) + "%" : "—";
        updateCore(cores, j, t("核 ", "Core ") + (j + 1), node?.used_mib, node?.total_mib, text);
      }
    }
    for (const card of previous.values()) card.remove();
  }

  function onlineCount(npu) {
    return (npu.online ?? "—") + "/" + npu.total + t(" 在线", " online");
  }

  function showCards(npu) {
    const value = byId("npu-value");
    const tile = value.closest("article");
    tile.querySelector("h2").textContent = "RK1820";
    value.textContent = onlineCount(npu);
    value.classList.remove("has-reading");
    const frequency = tile.querySelector(".npu-frequency");
    frequency.style.display = "none";
    let list = byId("accelerator-cards");
    if (!list) {
      list = document.createElement("div");
      list.id = "accelerator-cards";
      frequency.after(list);
    }
    list.replaceChildren(...npu.devices.map((device, index) => {
      const item = document.createElement("div");
      const status = document.createElement("strong");
      status.textContent = deviceStatus(device.status);
      status.className = device.status === "Online" ? "available" : "unavailable";
      item.title = device.bus;
      item.append(t("卡 ", "Card ") + index + " · ", status);
      if (device.percent != null) item.append(" · " + device.percent + "%");
      if (device.used_mib != null) item.append(" · " + device.used_mib + "/" + device.total_mib + " MiB");
      return item;
    }));
  }

  function renderOverview(sample) {
    byId("monitor-time").dateTime = sample.timestamp;
    set("monitor-time", clock.format(Date.parse(sample.timestamp)));
    for (const name of ["cpu", "memory", "npu", "storage"]) updatePercent(name, sample[name].percent);
    set("memory-used", formatBytes(sample.memory.used_bytes));
    set("memory-available", formatBytes(sample.memory.available_bytes));
    set("memory-total", formatBytes(sample.memory.total_bytes));
    document.querySelector("#overview .npu-readings").hidden = !hasNpuCores(sample);
    for (let i=0; i<3; i++) {
      const core = byId("npu-core-"+i);
      core.parentElement.hidden = i >= (sample.npu.cores?.length || 0);
      core.textContent = npuCore(sample.npu.cores?.[i]);
    }
    set("npu-freq", npuFrequency(sample));
    if (sample.npu.devices) showCards(sample.npu);
    set("storage-used", formatBytes(sample.storage.used_bytes));
    set("storage-available", formatBytes(sample.storage.available_bytes));
    set("storage-total", formatBytes(sample.storage.total_bytes));
    set("temperature-cpu", temperature(sample.temperature.cpu_c));
    set("temperature-gpu", temperature(sample.temperature.gpu_c));
    set("temperature-npu", temperature(sample.temperature.npu_c));
    set("network-rx", formatBytes(sample.network.download_bytes_per_second, true));
    set("network-tx", formatBytes(sample.network.upload_bytes_per_second, true));
    set("network-interfaces", sample.network.interfaces.join(", ") || "—");
    showCores(sample.cpu);
    renderCharts();
  }

  function render(sample) {
    renderAccelerators(sample);
    set("device-npu-node", sample.npu.node || "—");
    set("device-npu-frequency", npuFrequency(sample));
    if (byId("device-npu-cores")) {
      const target = byId("device-npu-cores");
      if (sample.npu.devices) target.textContent = onlineCount(sample.npu);
      else if (!hasNpuCores(sample)) target.textContent = "—";
      else for (const index of sample.npu.cores.keys()) {
        while (target.children.length > sample.npu.cores.length) target.lastElementChild.remove();
        if (!target.children.length) target.replaceChildren();
        const core = target.children[index] || target.appendChild(document.createElement("span"));
        const value = sample.npu.cores[index];
        core.textContent = t("核 ", "Core ") + index + " · " + npuCore(value);
        core.style.setProperty("--usage", Number.isFinite(value) ? value + "%" : "0%");
      }
    }
    set("device-network", sample.network.interfaces.join(", ") || "—");
    if (!byId("device").classList.contains("hidden")) updateSensors(sample);
    const services = Object.entries(sample.services);
    renderMemory(sample.services.rkllm?.memory);
    const running = ([,service]) => service.state === "listening" && !["disabled","error"].includes(service.memory?.state);
    set("service-summary", services.filter(running).length + " / " + services.length + t(" 运行中"," running"));
    for (const [name, service] of services) {
      const status = byId("service-" + name);
      if (!status) continue;
      set("service-port-" + name, service.port ? " · TCP " + service.port : "");
      status.textContent = ({ listening: t("运行中","Running"), stopped: t("已停止","Stopped"), unknown: t("未知","Unknown") })[service.state];
      status.className = "pill " + (service.state === "listening" ? "ok" : "warn");
      if (name === "rkllm" && service.memory) memoryUI.badge(status,service.memory.state);
      if (name === "yolo26" && byId("vision-service")) {
        set("vision-service", status.textContent);
        byId("vision-service").className = status.className;
      }
    }
    freeze.disabled = false;
    if (!frozen && !byId("overview").classList.contains("hidden")) renderOverview(sample);
    for (const chart of charts) if (chart.expand) chart.expand.disabled = false;
  }

  function detailRows(points) {
    return expanded.traces.flatMap(([name, color, read, visible], index) => {
      if (expanded.hidden.has(index) || (visible && !points.some(({data}) => visible(data)))) return [];
      const values = points.map(({ data }) => read(data));
      const valid = values.filter(Number.isFinite);
      return [{ name, color, values, stats: [
        values.at(-1), valid.length ? mean(valid) : null, valid.length ? Math.min(...valid) : null,
        valid.length ? Math.max(...valid) : null,
      ] }];
    });
  }

  function showDetail(points, start, end) {
    expanded.render(points, start, end);
    set("telemetry-detail-title", expanded.label);
    set("detail-period", clock.format(start) + " – " + clock.format(end) + " · " + points.length + t(" 个采样点", " samples"));
    const body = byId("detail-values");
    const rows = detailRows(points);
    if (body.rows.length !== rows.length) body.replaceChildren();
    rows.forEach(({ name, color, stats }, index) => {
      const row = body.rows[index] || body.insertRow();
      [name, ...stats.map(value => expanded.format(value))].forEach((value, column) => {
        const cell = row.cells[column] || row.insertCell();
        if (cell.textContent !== value) cell.textContent = value;
        if (!column) cell.style.setProperty("--series", color);
      });
    });
    byId("detail-download").disabled = !rows.some(row => row.values.some(Number.isFinite));
  }

  function openDetail(chart) {
    const host = byId("detail-chart");
    host.replaceChildren();
    expanded = new window.TelemetryChart(host, chart.label, chart.kind, chart.traces, chart.format,
      (active, sample) => active.select(sample, true));
    expanded.hidden = new Set(chart.hidden);
    expanded.missing.textContent = chart.missing.textContent;
    detail.showModal();
    renderCharts();
  }

  function exportSeries() {
    const { points } = timeWindow(frozen || samples);
    const rows = detailRows(points);
    const unit = expanded.kind === "temperature" ? (preferences.get().temperature === "fahrenheit" ? "F" : "C")
      : expanded.kind === "network" ? "B/s" : "%";
    const columns = ["timestamp_utc", ...rows.map(row => `${row.name} (${unit})`)];
    const lines = points.map(({data}, index) => [data.timestamp, ...rows.map(({ values }) => {
      const value = values[index];
      if (!Number.isFinite(value)) return "";
      return unit === "F" ? +(value * 9 / 5 + 32).toFixed(3) : value;
    })]);
    const csv = [columns, ...lines].map(line => line.join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `mixtile-${expanded.kind}-${points.at(-1).time}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  detail.addEventListener("close", () => {
    expanded = null;
    byId("detail-chart").replaceChildren();
  });
  byId("detail-close").onclick = () => detail.close();
  byId("detail-download").onclick = exportSeries;
  byId("detail-pause").onclick = () => freeze.click();

  function chartActions(chart, host) {
    const tile = host.closest(".monitor-tile");
    if (!tile || chart.compact) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "monitor-icon";
    button.innerHTML = '<svg class="ui-icon" aria-hidden="true"><use href="/assets/icons.svg#maximize-2"></use></svg>';
    button.onclick = () => openDetail(chart);
    button.disabled = true;
    tile.querySelector(".metric-heading").append(button);
    chart.expand = button;
    const legend = tile.querySelector("[data-legend]");
    if (!legend) return;
    const buttons = [...legend.querySelectorAll(".legend")].map((item, index) => {
      const control = document.createElement("button");
      control.type = "button";
      control.className = "legend";
      control.style.cssText = item.style.cssText;
      control.append(...item.childNodes);
      if (chart.kind === "npu") control.querySelector("strong").before(" ");
      control.setAttribute("aria-pressed", "true");
      control.onclick = () => {
        if (chart.hidden.has(index)) chart.hidden.delete(index);
        else if (chart.hidden.size === buttons.length - 1) chart.hidden.clear();
        else chart.hidden.add(index);
        buttons.forEach((entry, i) => entry.setAttribute("aria-pressed", String(!chart.hidden.has(i))));
        renderCharts();
      };
      item.replaceWith(control);
      return control;
    });
    chart.legend = buttons;
  }

  byId("device-refresh").addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    try { await window.loadDeviceDetails(); }
    finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  });

  let topology = "";
  let clusters = [];
  function configureCores(cpu) {
    const layout = cpu.layout || cpu.cores.map((_,id)=>({id}));
    const key = JSON.stringify(layout);
    if (key === topology) return;
    topology = key;
    const grid = byId("core-grid");
    grid.closest("article").hidden = !layout.length;
    grid.replaceChildren();
    for (let i=charts.length-1;i>=0;i--) {
      if (/^cpu\d+$/.test(charts[i].kind)) charts.splice(i,1);
    }
    const groups = new Map();
    layout.forEach(({type},index)=>{
      const label = type || "CPU";
      if (!groups.has(label)) groups.set(label,[]);
      groups.get(label).push(index);
    });
    clusters = [];
    for (const [type,indices] of groups) {
      const section = document.createElement("section");
      section.className = "core-cluster";
      if (groups.size===1) section.style.gridColumn="1 / -1";
      const title = document.createElement("h3");
      title.textContent = type;
      const average = document.createElement("span");
      title.append(average);
      const list = document.createElement("div");
      list.className = "core-cluster-grid";
      section.append(title,list);
      grid.append(section);
      const color = clusters.length ? "var(--plot-violet)" : "var(--plot-blue)";
      clusters.push({average,indices});
      for (const index of indices) {
        const core = document.createElement("div");
        const id = layout[index].id;
        const kind = "cpu" + id;
        core.className = "core-slot";
        core.innerHTML = '<div><span></span><strong>—</strong></div><div class="telemetry-chart" data-compact></div>';
        core.querySelector("span").textContent = "CPU " + id;
        core.querySelector("strong").id = "core-value-" + index;
        const el = core.lastElementChild;
        el.dataset.chart = kind;
        list.append(core);
        const traces = [["CPU " + id,color,x=>x.cpu.cores[index]]];
        const chart = new window.TelemetryChart(el, "CPU " + id, kind, traces,
          (value,tick)=>chartValue(kind,value,tick), inspectCharts);
        chart.missing.textContent = "—";
        charts.push(chart);
      }
    }
  }
  function showCores(cpu) {
    configureCores(cpu);
    const count = cpu.cores.length;
    set("cpu-count", count ? t(count+" 核总占用率", "All "+count+" cores") : t("总占用率","Total utilization"));
    cpu.cores.forEach((value,i)=>set("core-value-"+i,number(value,"%")));
    for (const {average,indices} of clusters) {
      const values = indices.map(i=>cpu.cores[i]);
      average.textContent = t("平均 ","Avg ")+number(values.every(Number.isFinite)?mean(values):null,"%");
    }
  }

  let currentSoc = "", previousTarget = null;
  window.devicePlatformLabel = () => currentSoc;
  function showIdentity(soc) {
    const next = typeof soc==="string" && /^RK[0-9]{4}[A-Z]{0,2}$/.test(soc) ? soc : "";
    if (currentSoc === next) return;
    currentSoc = next;
    for (const cell of document.querySelectorAll("[data-device-soc]")) cell.textContent=next || "—";

  }
  const statusEnglish = {"正在采样":"Sampling", "实时采样":"Live", "采样中断":"Stale data", "设备监控连接中断":"Offline"};
  function updateIndicator() {
    const indicator = byId("monitor-state");
    const status = indicator.dataset.state || "正在采样";
    const message = t(status, statusEnglish[status] || status);
    const label = currentSoc || (healthy ? t("平台未识别","Unknown platform") : "");
    const npu = samples.at(-1)?.accelerators;
    indicator.textContent = currentSoc && healthy && npu?.devices
      ? (currentSoc === "RK1820" ? "" : currentSoc + " · ") + "RK1820 · " + onlineCount(npu)
      : label ? label+" · "+message : message;
    indicator.dataset.soc = currentSoc;
    indicator.title = indicator.textContent;
    indicator.setAttribute("aria-label", indicator.textContent);
  }
  window.sdkLocale.subscribe(memoryLabels);
  memoryLabels();
  window.sdkLocale.subscribe(updateIndicator);
  updateIndicator();
  let lastStatus;
  function setStatus(status, live) {
    healthy = live;
    if (!live) byId("example-activity").hidden = true;
    if (!live) {
      showIdentity(null);
      for (const card of document.querySelectorAll("#device .rk-card")) {
        updateCardStatus(card, "Stale");
        for (const node of card.querySelectorAll("dd, label span")) updateText(node, "—");
        for (const bar of card.querySelectorAll("progress")) bar.value = 0;
      }
      if (byId("accelerator-cards")) {
        byId("accelerator-cards").textContent = "Waiting for telemetry";
        set("npu-value", "—");
      }
    }
    const usage = byId("example-usage");
    if (usage) {
      const sample = live ? samples.at(-1) : null;
      const metrics = [["CPU",sample?.cpu.percent],["RAM",sample?.memory.percent]];
      if (usage.dataset.device === "rk1820") {
        for (const [index, device] of (sample?.accelerators?.devices || []).entries()) {
          metrics.push(["RK1820 · " + t("卡 ", "Card ") + index, device.percent]);
        }
      } else if (sample && hasNpuCores(sample)) {
        sample.npu.cores.forEach((value,i)=>metrics.push(["NPU "+i,value]));
      } else metrics.push(["NPU",sample?.npu.percent]);
      if (usage.dataset.layout !== metrics.map(([label])=>label).join(",")) {
        usage.dataset.layout = metrics.map(([label])=>label).join(",");
        usage.replaceChildren(...metrics.map(([label])=>{
          const item = document.createElement("span");
          item.append(label+" ",document.createElement("strong"));
          return item;
        }));
      }
      metrics.forEach(([,value],i)=>{
        usage.children[i].lastElementChild.textContent = Number.isFinite(value) ? Math.round(value)+"%" : "—";
      });
    }
    for (const id of ["device", "overview"]) byId(id).classList.toggle("monitor-stale", !live && !!samples.length);
    const indicator = byId("monitor-state");
    indicator.dataset.state = status;
    updateIndicator();
    indicator.classList.toggle("online", healthy);
    const key = status + "/" + currentSoc;
    if (key !== lastStatus) {
      lastStatus=key;
      window.dispatchEvent(new CustomEvent("sdk-monitor-change",{detail:{live,soc:currentSoc}}));
    }
    if (healthy) return;
    renderMemory(null);
    set("service-summary", t("等待更新","Awaiting update"));
    for (const id of ["service-rkllm", "service-yolo26", "vision-service"]) {
      const badge = byId(id);
      if (!badge) continue;
      badge.textContent = t("未知","Unknown");
      badge.className = "pill warn";
      delete badge.dataset.state;
    }
  }

  function showActivity(result) {
    const revision = byId("portal-revision");
    revision.hidden = !result.source_revision;
    revision.textContent = t("门户源码版本 ", "Portal revision ") + (result.source_revision || "");
    const activity = byId("example-activity");
    const jobs = result.running_examples || [];
    activity.hidden = !jobs.length;
    const items = jobs.map(job => {
      const item = document.createElement("span");
      const title = t(job.zhTitle || job.title, job.title) || job.id;
      item.textContent = [title, job.model, job.seconds + " s"].filter(Boolean).join(" · ");
      return item;
    });
    const label = document.createElement("strong");
    label.textContent = t("运行中的示例", "Running examples");
    activity.replaceChildren(label, ...items);
  }

  async function refresh() {
    if (inFlight || document.hidden) return;
    const start = performance.now();
    inFlight = true;
    clearTimeout(timer);
    try {
      const query = forceFull || !after ? "" : "?after=" + encodeURIComponent(after);
      const response = await fetch("/api/device/monitor" + query, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw Error(response.status);
      const result = await response.json();
      if(document.hidden)return;
      if (!result.latest) {
        setStatus("正在采样", false);
        return;
      }
      if ((previousTarget !== null && result.soc !== previousTarget) ||
          (samples.length && JSON.stringify(samples.at(-1).cpu.layout)!==JSON.stringify(result.latest.cpu.layout))) {
        frozen=null;
        freeze.setAttribute("aria-pressed","false");
        updateFreeze();
        samples=[];
        if(detail.open)detail.close();
      }
      samples = (query ? samples.concat(result.history) : result.history).slice(-60);
      if (!samples.length) samples = [result.latest];
      const clockReset = Boolean(after && result.latest.timestamp < after);
      if (clockReset) samples = [result.latest];
      if (after !== result.latest.timestamp || forceFull) lastChange = performance.now();
      after = result.latest.timestamp;
      forceFull = clockReset;
      const fresh = result.fresh !== false && performance.now() - lastChange < Math.max(4500, Number(preferences.get().refresh) * 2200);
      previousTarget = result.soc || "";
      showIdentity(fresh ? result.soc : null);
      showActivity(fresh ? result : {});
      render(result.latest);
      setStatus(fresh ? "实时采样" : "采样中断", fresh);
    } catch {
      setStatus("设备监控连接中断", false);
      forceFull = true;
    } finally {
      inFlight = false;
      const interval = Number(preferences.get().refresh) * 1000;
      if (!document.hidden) timer = setTimeout(refresh, Math.max(0, interval - (performance.now() - start)));
    }
  }

  if (byId("examples")) {
    byId("service-open-yolo26").href = "#examples/image-detection";
    byId("service-open-rkllm").href = "#examples/chat";
  }
  freeze.addEventListener("click", () => {
    frozen = frozen ? null : samples.slice();
    freeze.setAttribute("aria-pressed", String(Boolean(frozen)));
    updateFreeze();
    if (!frozen) renderOverview(samples.at(-1));
  });
  function updateFreeze() {
    freeze.textContent = frozen ? t("恢复实时","Resume") : t("暂停显示","Pause");
    set("detail-pause", freeze.textContent);
    byId("detail-pause").setAttribute("aria-pressed", String(Boolean(frozen)));
    set("monitor-time-label", frozen ? t("暂停于","Paused at") : t("更新于","Updated"));
  }
  function inspectCharts(active, sample) {
    for (const chart of charts) chart.select(sample, chart === active);
  }
  document.querySelectorAll("#overview [data-chart]").forEach(element => {
    const name = element.dataset.chart;
    const chart = new window.TelemetryChart(element, chartNames[name] || name.toUpperCase(), name,
      series[name], (value, tick) => chartValue(name, value, tick), inspectCharts);
    charts.push(chart);
    chartActions(chart, element);
  });
  const english = {cpu:"CPU utilization",memory:"Memory usage",npu:"NPU utilization",frequency:"NPU clock",storage:"Disk usage",temperature:"CPU, GPU and NPU temperature",network:"Network transfer rates"};
  function updateChartLabels() {
    updateFreeze();
    sensorCells.clear();
    if (samples.length) updateSensors(samples.at(-1));
    set("monitor-interval", t("· 每秒采样", "· 1 s sampling"));
    byId("detail-close").title = t("关闭", "Close");
    byId("detail-close").setAttribute("aria-label", byId("detail-close").title);
    byId("detail-download").title = t("导出当前时间窗", "Export this time window");
    const headers = byId("detail-labels");
    headers.replaceChildren();
    const row = headers.insertRow();
    for (const pair of [["指标", "Metric"], ["最新", "Last"], ["平均", "Mean"], ["最低", "Min"], ["最高", "Max"]]) {
      const cell = document.createElement("th");
      cell.textContent = t(...pair);
      row.append(cell);
    }
    for (const chart of expanded ? [...charts, expanded] : charts) {
      const {kind} = chart;
      chart.label = t(chartNames[kind] || kind.toUpperCase(),english[kind] || kind.toUpperCase());
      chart.svg.setAttribute("aria-label",chart.label);
      chart.plot.setAttribute("aria-label", chart.label + t("，使用方向键查看采样值", ", use arrow keys to inspect samples"));
      if (chart.expand) {
        chart.expand.title = t("放大查看", "Expand ") + chart.label;
        chart.expand.setAttribute("aria-label", chart.expand.title);
      }
      for (const control of chart.legend || []) control.title = t("点击显示或隐藏曲线", "Show or hide this series");
      chart.missing.textContent = chart.compact?"—":t("暂无采样值","No data");
      chart.popupEntries.forEach(({row},i) => {
        const name = ({network:[t("下载","Download"),t("上传","Upload")],
          npu:[0,1,2].map(n=>t("核心 ","Core ")+n),memory:[t("内存","Memory")],
          frequency:[t("频率","Frequency")],storage:[t("存储","Storage")]})[kind]?.[i];
        if (name) {
          chart.traces[i][0] = name;
          row.children[1].textContent = name;
        }
      });
    }
  }
  updateChartLabels();
  window.sdkLocale.subscribe(updateChartLabels);
  const ranges = [...document.querySelectorAll("[data-range]")];
  const selectRange = value => ranges.forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.range === value)));
  ranges.forEach(button => button.addEventListener("click", () => preferences.set("range", button.dataset.range)));
  selectRange(preferences.get().range);
  preferences.subscribe((current, previous) => {
    if (current.range !== previous.range) selectRange(current.range);
    if (samples.length && (current.temperature !== previous.temperature || current.language !== previous.language
        || current.range !== previous.range)) {
      render(samples.at(-1));
      if (frozen) renderOverview(frozen.at(-1));
      if (!healthy) setStatus(byId("monitor-state").dataset.state, false);
    }
    if (current.refresh !== previous.refresh) refresh();
  });
  document.addEventListener("visibilitychange", () => {
    clearTimeout(timer);
    if (document.hidden) clearTimeout(timer);
    if (!document.hidden) {
      forceFull = true;
      refresh();
    }
  });
  window.addEventListener("hashchange", () => {
    if (detail.open) detail.close();
    requestAnimationFrame(() => {
      if (!samples.length) return;
      if (!byId("overview").classList.contains("hidden")) renderOverview((frozen || samples).at(-1));
      if (!byId("device").classList.contains("hidden")) updateSensors(samples.at(-1));
    });
  });
  window.refreshDeviceMonitor = refresh;
  refresh();
})();
