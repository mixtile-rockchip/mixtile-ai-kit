(() => {
  const t = (zh, en) => window.sdkLocale?.t(zh, en) ?? zh;
  const targets = [['auto', '自动识别', 'Auto-detect'], ['rk3588', 'RK3588'], ['rk3568', 'RK3568'], ['rk1820', 'RK1820']];
  const explanations = {
    "Disabled in portal-only mode.": "仅界面模式已停用此项。",
    "Required model files are readable.": "模型所需文件可读取。",
    "Required model files are missing, empty or unreadable.": "模型所需文件缺失、为空或无法读取。",
    "Restore the model files from the matching RK3588 release and check read permissions.": "请从对应版本的 RK3588 发行包恢复文件，再检查读取权限。",
    "The worker loaded the bundled ARM64 runtime. System copies are inactive.": "已确认服务使用随包 ARM64 运行库，未加载系统副本。",
    "No runtime library was found in the standard or bundled locations.": "在系统目录和随包目录中均未找到运行库。",
    "Install the matching ARM64 runtime or restore the platform's vendor bundle.": "请安装匹配的 ARM64 运行库，或恢复平台提供的运行包。",
    "A discovered runtime does not identify as an ELF64 AArch64 library.": "检测到的运行库与 ELF64 AArch64 架构不匹配。",
    "Replace the incompatible library with the vendor's Linux AArch64 build, then restart its worker.": "请改用厂商提供的 Linux AArch64 运行库，并重启相应服务。",
    "Check the worker's loaded library and align Toolkit, runtime, and model versions before deployment.": "请检查服务实际加载的运行库，确保工具链、运行库和模型版本匹配。",
    "The worker uses a runtime outside the known package and bundle locations.": "服务使用了系统目录和随包目录以外的运行库。",
    "Confirm the worker's runtime ABI and release before comparing inference results.": "请先确认服务所用运行库的 ABI 和版本。",
    "A system library is present. The platform-specific bundle is missing.": "已找到系统运行库，缺少平台随包运行库。",
    "Restore the deployment bundle or verify that the worker and converter are configured to load the system library.": "请恢复部署包，或确认服务与转换器都配置为加载系统运行库。",
    "The vendor bundle contains an ELF64 AArch64 runtime.": "随包运行库为 ELF64 AArch64 架构。",
    "The device tree matches the RK3588 deployment profile.": "设备树与 RK3588 部署要求匹配。",
    "The RK3588 deployment requires little-endian Linux AArch64 with a 64-bit userspace.": "RK3588 需要小端序的 Linux AArch64 系统及 64 位用户空间。",
    "Run the SDK check under a compatible ARM64 Linux image.": "请在兼容的 ARM64 Linux 镜像中运行 SDK 检查。",
    "The kernel exposes RKNPU driver or device evidence.": "内核中已检测到 RKNPU 驱动或设备节点。",
    "RKNPU driver and device evidence is unavailable.": "未检测到 RKNPU 驱动或设备节点。",
    "Check the Mixtile vendor kernel, device tree and RKNPU driver initialization.": "请检查内核、设备树和 RKNPU 驱动初始化状态。",
    "Effective credentials permit read/write access to an identified RKNPU device.": "当前进程可以读写已识别的 RKNPU 设备。",
    "The calling process lacks read/write permission on the identified RKNPU device.": "当前进程缺少 RKNPU 设备的读写权限。",
    "Check the device's group or ACL and run the worker under the intended service account.": "请检查设备用户组或访问控制列表，并使用配置的服务账户运行进程。",
    "No RKNPU character device could be positively identified for permission checks.": "无法确定 RKNPU 字符设备，未能检查权限。",
    "Use the vendor device-tree and driver binding to identify the NPU device and check its privileges.": "请根据设备树和驱动绑定确认 NPU 设备并检查权限。",
    "The platform reads frequency and load from the vendor NPU devfreq node.": "平台从 NPU 的 devfreq 节点读取频率和负载。",
    "Check the vendor devfreq layout and read access to the load and frequency nodes.": "请检查 devfreq 目录结构以及负载和频率节点的读取权限。",
    "The RK3588 NPU is integrated and its platform checks use the board's BSP and runtime.": "RK3588 内置 NPU，检查依据为 BSP 和运行库。",
    "The converter expects Toolkit2 2.5.0 in its dedicated Python environment.": "转换器需要在独立的 Python 环境中安装 Toolkit2 2.5.0。",
    "Install the ARM64 Toolkit2 build in the converter environment and check its package version.": "请在转换环境中安装 ARM64 版 Toolkit2 并核对版本。",
    "The converter environment reports Toolkit2 2.5.0.": "已检测到 Toolkit2 2.5.0。",
    "The native example projects use a C++ compiler and CMake.": "本地示例工程需要 C++ 编译器和 CMake。",
    "Install g++ and CMake before building the native SDK examples.": "请先安装 g++ 和 CMake，再构建 SDK 示例。",
    "The expected worker owns its listening socket.": "已确认服务进程正在监听预期端口。",
    "A TCP listener is present. Worker ownership could not be established.": "TCP 端口正在监听，暂时无法确认所属进程。",
    "Verify the service PID, its executable and socket ownership under the deployment account.": "请使用部署账户核对服务进程号、可执行文件和套接字归属。",
    "The expected local listener could not be confirmed.": "未能确认本机服务正在监听预期端口。",
    "Check the worker's startup log, model and runtime, then start or restore the service.": "请检查启动日志、模型和运行库，再启动或恢复服务。",
    "The local device tree does not identify the requested RK3588 target.": "本机设备树未识别到 RK3588。",
    "Run the checker in the RK3588 environment with its device tree available.": "请在可读取设备树的 RK3588 环境中重新检查。",
    "Environment checks were validated for RK3588.": "环境检查适用于 RK3588。",
    "Run device and inference validation on the selected hardware with its matching SDK.": "请在目标平台上配合相应的 SDK 检查设备和推理服务。"
  };
  function explanation(message) {
    const versions = /^System package (.+) differs from bundled release (.+)\.$/.exec(message);
    const english = message.replace('Mixtile vendor kernel', 'platform kernel');
    const chinese = versions
      ? `系统版 ${versions[1]} 与随包版 ${versions[2]} 不一致。`
      : explanations[message];
    return t(chinese || message, english);
  }
  const statuses = {
    active: ['服务就绪', 'Services ready', 'pass'], limited: ['服务降级', 'Degraded', 'warn'],
    ui_only: ['仅界面', 'Portal only', 'neutral'], disabled: ['已停用', 'Disabled', 'neutral'],
    listener_only: ['归属未确认', 'Unverified owner', 'warn'], stopped: ['未监听', 'Not listening', 'fail'],
    unknown: ['无法确认', 'Unknown', 'neutral'],
    ready: ['已就绪', 'Ready', 'pass'], degraded: ['有待核对', 'Needs review', 'warn'],
    blocked: ['检查未通过', 'Blocked', 'fail'], unverified: ['尚未验证', 'Unverified', 'neutral'],
    pass: ['通过', 'Passed', 'pass'], warn: ['需核对', 'Review', 'warn'],
    fail: ['未通过', 'Failed', 'fail'], not_applicable: ['不适用', 'Not applicable', 'neutral'],
  };
  const checkNames = {
    yolo26_model: ['YOLO26 模型和标签', 'YOLO26 model & labels'], rkllm_model: ['RKLLM 模型', 'RKLLM model'],
    board: ['设备识别', 'Device detection'], os_abi: ['系统与 ABI', 'OS and ABI'], npu_driver: ['RKNPU 驱动', 'RKNPU driver'],
    npu_access: ['NPU 设备权限', 'NPU permissions'], npu_telemetry: ['NPU 监控节点', 'NPU telemetry'],
    firmware: ['加速器固件', 'Accelerator firmware'], toolkit: ['RKNN Toolkit2', 'RKNN Toolkit2'],
    cpp_tools: ['C++ 构建工具', 'C++ build tools'], yolo26_service: ['YOLO26 服务', 'YOLO26 service'],
    rkllm_service: ['RKLLM 服务', 'RKLLM service'], target: ['目标支持', 'Target support'],
    host_connection: ['主机通信', 'Host communication'],
  };
  const unavailable = () => t('暂无数据', 'N/A');
  const textOrUnavailable = value => typeof value === 'string' && value ? value : unavailable();
  const format = (value, unit) => Number.isFinite(value)
    ? value.toLocaleString(t('zh-CN', 'en-US'), { maximumFractionDigits: 2 }) + (unit ? ' ' + unit : '') : unavailable();
  const targetName = value => typeof value === 'string' && value !== 'unknown' ? value.toUpperCase() : unavailable();

  function activeRuntime(runtime) {
    if (runtime.active_origin === 'bundled') return textOrUnavailable(runtime.bundled?.version) + t(' · 随包', ' · Bundled');
    if (runtime.active_origin === 'system') return textOrUnavailable(runtime.installed?.version) + t(' · 系统', ' · System');
    return runtime.active_origin === 'other' ? t('其他来源', 'Other source') : unavailable();
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function badge(status) {
    const [zh, en, tone] = statuses[status] || ['状态未知', 'Unknown', 'neutral'];
    const result = element('span', 'sdk-panel-badge', t(zh, en));
    result.dataset.tone = tone;
    return result;
  }

  function fact(label, value) {
    const result = element('div', 'sdk-panel-fact');
    result.append(element('dt', '', label), element('dd', '', value));
    return result;
  }

  function panel(host, id, title) {
    const section = element('article', 'card module-section sdk-panel');
    section.id = id;
    const heading = element('h2', '', title);
    heading.id = `${id}-heading`;
    section.setAttribute('aria-labelledby', heading.id);
    const header = element('div', 'sdk-panel-header');
    const actions = element('div', 'sdk-panel-actions');
    header.append(heading, actions);
    section.append(header);
    host.append(section);
    return { section, actions, heading };
  }

  function link(label, url, filename) {
    const entry = element('a', 'btn sdk-panel-link', label);
    entry.href = url;
    entry.download = filename;
    return entry;
  }

  async function readReport(url, options) {
    const response = await fetch(url, { cache: 'no-store', ...options });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  function runtimeSummary(runtime, summary, pending) {
    summary.replaceChildren();
    if (!runtime) {
      summary.append(element('span', 'muted', pending
        ? t('正在检查运行环境…', 'Checking environment…') : t('无法确认服务状态', 'Service status unavailable')));
      return;
    }
    const kind = runtime.kind === 'container' ? t('容器', 'Container') : t('宿主机', 'Host');
    const group = element('div', 'sdk-runtime-item');
    group.append(element('strong', '', kind),
      badge(({ready:'active', degraded:'limited'})[runtime.state] || runtime.state));
    summary.append(group);
    for (const [key, label] of [['yolo26','YOLO26'], ['rkllm','RKLLM']]) {
      const service = runtime.services?.[key];
      if (!service) continue;
      const item = element('div', 'sdk-runtime-item');
      item.append(element('strong', '', label));
      if (service.state !== 'disabled') item.append(element('code', '', ':' + service.port));
      const mark = badge(service.state);
      if (key === "rkllm") {
        mark.id = "sdk-rkllm-memory-state";
        if (service.memory) {
          mark.textContent = window.sdkLlmMemory.label(service.memory.state);
          mark.dataset.tone = window.sdkLlmMemory.tone(service.memory.state);
        }
      }
      item.append(mark);
      summary.append(item);
    }
  }

  function readOnlyCommand(command) {
    const line = element('div', 'sdk-repair-command');
    const code = element('code', '', command);
    const copy = element('button', 'btn', t('复制命令', 'Copy command'));
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(command);
        copy.textContent = t('已复制', 'Copied');
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        copy.textContent = document.execCommand?.('copy') ? t('已复制','Copied') : t('请手动复制','Copy manually');
      }
      setTimeout(() => { copy.textContent = t('复制命令', 'Copy command'); }, 2400);
    });
    line.append(code, copy);
    return line;
  }

  function runtimeGuidance(runtime, area) {
    area.replaceChildren();
    area.hidden = !runtime;
    if (!runtime) return;
    const issues = new Set(runtime.issues);
    const details = element('div', 'sdk-repair-details');
    const guide = element('a', '', t('部署指南', 'Deployment guide'));
    guide.href = '/?doc=deploy#docs';
    let title, action, command;
    if (runtime.state === 'ui_only') {
      title = t('仅界面模式已启用', 'Portal-only mode enabled');
      action = t('可查阅文档和管理模型。如需推理，先确认宿主机驱动，再去掉 --ui-only 重新安装。重启会保留当前模式。',
        'Documentation and model files are available. Check the host driver and reinstall without --ui-only to enable inference. Restart preserves this mode.');
      command = 'ls -l /dev/dri/ /dev/rknpu* /sys/bus/platform/drivers/rknpu/';
    } else if (issues.has('board') || issues.has('npu_driver') || issues.has('npu_access')) {
      title = issues.has('board') ? t('核对设备树', 'Check the device tree') : t('核对驱动与设备权限', 'Check the driver and device permissions');
      action = runtime.kind === 'container'
        ? t('在宿主机核对设备树和 RKNPU 节点。检查容器设备映射和附加组，修正后按原参数重新部署。',
          'Verify the device tree and RKNPU nodes on the host. Correct device mappings and supplementary groups, then redeploy with the original options.')
        : t('在宿主机核对设备树和 RKNPU 节点。请管理员核对服务账户的设备组或 ACL。无需安装 Docker。',
          'Check the device tree and RKNPU nodes. Ask the administrator to verify service account groups or ACLs. Docker is optional.');
      command = "tr '\\0' '\\n' </proc/device-tree/compatible; id; ls -l /dev/dri/ /dev/rknpu* /sys/bus/platform/drivers/rknpu/";
    } else if (issues.has('yolo26_model') || issues.has('rkllm_model')) {
      title = t('检查模型文件', 'Check model files');
      action = t('在模型库中选择设备对应的模型，下载完成后再打开示例。', 'Download the model for your device before opening its example.');
      guide.href = '#models';
      guide.textContent = t('模型库', 'Model Hub');
    } else if (runtime.state === 'degraded') {
      title = t('检查服务归属和启动日志', 'Check worker ownership and startup logs');
      action = t('在宿主机查看监听端口和容器日志，检查端口冲突及运行库。', 'Check listening ports and container logs on the host for port conflicts or runtime errors.');
      const ports = Object.values(runtime.services || {}).map(s => s.port).filter(p => Number.isInteger(p) && p > 0 && p <= 65535);
      command = ports.length ? "ss -ltnp '(" + ports.map(p => ' sport = :' + p).join(' or') + " )'" : 'ss -ltnp';
    } else {
      title = t('推理服务已就绪', 'Inference services ready');
      action = t('已核对 YOLO26、RKLLM 的进程、监听端口和模型文件。此次检查未提交推理请求。', 'Worker identities, listening sockets and model files were verified for YOLO26 and RKLLM. No inference requests were sent.');
    }
    details.append(element('strong','',title), element('p','',action));
    area.append(details,guide);
    if (command) area.append(readOnlyCommand(command));
    area.dataset.state = runtime.state;
  }

  const operationNames = {
    gateway_started: ['网关已启动', 'Gateway started'],
    worker_exited: ['服务进程已退出', 'Worker exited'],
    worker_ready: ['服务已就绪', 'Worker ready'],
    worker_unavailable: ['服务连接中断', 'Worker unavailable'],
    model_loaded: ['模型已加载', 'Model loaded'],
    model_unloaded: ['模型已释放', 'Model unloaded'],
    initialization_failed: ['模型初始化失败', 'Model initialization failed'],
    inference_failed: ['推理失败', 'Inference failed'],
    inference_recovered: ['推理已恢复', 'Inference resumed'],
    model_missing: ['缺少模型文件', 'Model files missing'],
    conversion_failed: ['转换失败', 'Conversion failed'],
    video_disconnected: ['视频流中断', 'Stream disconnected'],
    video_reconnecting: ['正在重连', 'Reconnecting'],
    video_recovered: ['重连后推理已恢复', 'Inference resumed after reconnect'],
    video_input_failed: ['视频输入失败', 'Video input failed'],
    frame_output_failed: ['逐帧输出失败', 'Frame output failed'],
    storage_full: ['存储空间或配额已用尽', 'Storage or quota exhausted'],
    storage_low: ['可用空间不足', 'Low disk space'],
    storage_recovered: ['存储已恢复', 'Storage recovered'],
    storage_write_failed: ['存储写入失败', 'Write failed'],
    storage_read_only: ['存储只读', 'Read-only storage'],
    runtime_version: ['运行库版本不兼容', 'Incompatible runtime version'],
    runtime_missing: ['缺少运行库', 'Runtime missing'],
    permission_denied: ['权限不足', 'Permission denied'],
    accelerator_missing: ['NPU 不可用', 'NPU unavailable'],
    socket_in_use: ['监听端口被占用', 'Port in use'],
    out_of_memory: ['内存不足', 'Out of memory'],
    runtime_release_failed: ['模型释放失败', 'Model release failed'],
    request_failed: ['请求失败', 'Request failed']
  };

  function operationTimeline(data) {
    const box = element('section', 'sdk-ops');
    const title = element('div', 'sdk-ops-title');
    title.append(element('strong', '', t('运行事件', 'Runtime events')));
    if (Number.isFinite(data.free_bytes)) {
      const free = (data.free_bytes / 1024 ** 3).toFixed(2) + ' GiB';
      const label = element('span', '', t('可用空间 ' + free, free + ' free'));
      if (data.free_bytes < data.low_space_bytes) label.className = 'sdk-ops-alert';
      title.append(label);
    }
    const copies = data.backups + 1;
    const limit = data.log_bytes / 1024 ** 2 + ' MiB × ' + copies;
    const journal = data.journal_bytes / 1024 + ' KiB × ' + copies;
    box.append(title, element('p', '', t('每份服务日志 ' + limit + ' · 事件日志 ' + journal + ' · 仅导出脱敏事件',
      'Per service ' + limit + ' · Event log ' + journal + ' · Only redacted events are exported')));
    box.append(element('p', '', t('诊断包包含检查结果、配置和近期事件。任务与模型仅显示短标识，省略原始日志、地址和文件路径。',
      'The ZIP includes checks, configuration and recent events. Task and model references are shortened. Raw logs, addresses and file paths are excluded.')));
    if (data.pending) box.append(element('p', 'sdk-ops-alert', t(data.pending + ' 条事件仅保存在内存中，请检查存储权限和空间。',
      data.pending + ' events held in memory. Check write permissions and disk space.')));
    if (!data.timeline.length) {
      box.append(element('p', '', t('尚无事件记录。', 'No events recorded.')));
      return box;
    }
    const names = {
      gateway: t('网关', 'Gateway'), video: t('视频', 'Video'), storage: t('存储', 'Storage'),
      converter: t('转换', 'Conversion'), model: t('模型', 'Model'), yolo26: 'YOLO26', rkllm: 'RKLLM'
    };
    const list = element('ol', 'sdk-ops-list');
    const filters = element('div', 'sdk-ops-filters');
    const task = element('select', 'sdk-panel-select');
    task.setAttribute('aria-label', t('按任务筛选', 'Filter by task'));
    task.append(new Option(t('全部任务', 'All tasks'), ''));
    const ids = new Set(data.timeline.map(event => event.id).filter(Boolean));
    for (const id of ids) task.append(new Option('#' + id, id));
    task.hidden = !ids.size;
    const failures = element('button', 'sdk-review-toggle', t('仅异常', 'Errors only'));
    failures.setAttribute('aria-pressed', 'false');
    failures.type = 'button';
    const count = element('span', '');
    count.setAttribute('role', 'status');
    filters.append(task, failures, count);
    box.append(filters);
    const format = new Intl.DateTimeFormat(t('zh-CN', 'en-GB'), {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    for (const event of data.timeline) {
      const row = element('li');
      const when = new Date(event.at_ms);
      const stamp = element('time', '', format.format(when));
      stamp.dateTime = when.toISOString();
      stamp.title = when.toISOString();
      const tone = /recovered$|_started$|_ready$|loaded$/.test(event.code) ? 'ok'
        : event.code === 'video_reconnecting' ? 'retry' : 'error';
      row.dataset.tone = tone;
      const detail = [t(...(operationNames[event.code] || ['其他事件', 'Other event']))];
      if (event.attempt) detail.push(t('第 ' + event.attempt + ' 次', 'Attempt ' + event.attempt));
      if (event.http_status) detail.push('HTTP ' + event.http_status);
      if (Number.isFinite(event.duration_ms)) detail.push((event.duration_ms / 1000).toFixed(2) + ' s');
      if (event.id) {
        row.dataset.task = event.id;
        detail.push(t('任务 #', 'Task #') + event.id);
      }
      if (event.model) detail.push(t('模型 ', 'Model ') + event.model);
      if (event.input_kind) detail.push(event.input_kind.toUpperCase());
      if (event.fps) detail.push(event.fps + ' FPS');
      if (event.queue_size) detail.push(t('队列 ', 'Queue ') + event.queue_size);
      row.append(stamp, element('span', '', names[event.source]), element('span', '', detail.join(' · ')));
      list.append(row);
    }
    list.tabIndex = 0;
    const empty = element('p', '', t('没有匹配的事件。', 'No matching events.'));
    function apply() {
      const only = failures.getAttribute('aria-pressed') === 'true';
      let visible = 0;
      for (const row of list.children) {
        row.hidden = (only && row.dataset.tone !== 'error') || (task.value && task.value !== row.dataset.task);
        if (!row.hidden) visible++;
      }
      count.textContent = t('显示 ' + visible + ' / ' + data.timeline.length + ' 条', visible + ' of ' + data.timeline.length + ' events');
      empty.hidden = visible > 0;
      list.hidden = !visible;
      list.scrollTop = 0;
    }
    failures.onclick = () => {
      failures.setAttribute('aria-pressed', String(failures.getAttribute('aria-pressed') !== 'true'));
      apply();
    };
    task.onchange = apply;
    box.append(list, empty);
    apply();
    return box;
  }

  function renderEnvironment(report, output, status, attention) {
    if (!Array.isArray(report.checks)) throw new Error('invalid-report');
    status.replaceChildren(badge(report.status));
    const facts = element('dl', 'sdk-panel-facts');
    facts.append(
      fact(t('检查目标', 'Target'), report.requested_target === 'auto' ? t('自动识别', 'Auto-detect') : targetName(report.target)),
      fact(t('识别到的 SoC', 'Detected SoC'), window.devicePlatformLabel?.() || '—'),
      fact(t('系统架构', 'Architecture'), textOrUnavailable(report.system?.architecture)),
      fact(t('RKNPU 驱动', 'RKNPU driver'), textOrUnavailable(report.npu?.driver_version)),
    );
    facts.children[1].querySelector("dd").setAttribute("data-device-soc","");
    if (report.runtimes?.rknn) facts.append(fact(t('已加载的 RKNN Runtime', 'Loaded RKNN Runtime'), activeRuntime(report.runtimes.rknn)));
    if (report.runtimes?.rkllm) facts.append(fact(t('已加载的 RKLLM Runtime', 'Loaded RKLLM Runtime'), activeRuntime(report.runtimes.rkllm)));
    for (const [key, label] of [['rknn', 'RKNN'], ['rkllm', 'RKLLM']]) {
      const item = report.runtimes?.[key];
      if (item?.installed?.present && item.active_origin === 'bundled') {
        facts.append(fact(label + t(' 系统备用库', ' system fallback'),
          textOrUnavailable(item.installed.version) + t(' · 未加载', ' · Not loaded')));
      }
    }
    const needsAttention = c => ['warn','fail','unverified'].includes(c.status);
    const flagged = report.checks.filter(needsAttention);
    const all = element('span','',t(`共 ${report.checks.length} 项`,`${report.checks.length} checks`));
    const toggle = element('button','sdk-review-toggle');
    toggle.type = 'button';
    status.append(all,toggle);
    const checks = element('ul', 'sdk-panel-checks');
    function apply() {
      toggle.setAttribute('aria-pressed',String(attention.only));
      toggle.textContent = t(`需关注 ${flagged.length}`,`Needs attention (${flagged.length})`);
      for(const item of checks.children)item.hidden = attention.only && item.dataset.attention !== 'true';
      empty.hidden = !attention.only || flagged.length>0;
    }
    const empty = element('p','sdk-panel-message',t('没有需要关注的检查项。','No issues need attention.'));
    toggle.addEventListener('click',()=>{attention.only=!attention.only;apply()});
    for (const check of report.checks) {
      const row = element('li', 'sdk-panel-check');
      row.dataset.attention = String(needsAttention(check));
      const title = element('div', 'sdk-panel-check-title');
      title.append(element('strong', '', checkNames[check.id] ? t(...checkNames[check.id]) : check.title), badge(check.status));
      const detail = element('div', 'sdk-panel-check-detail');
      if (check.detail) detail.append(element('p', '', explanation(check.detail)));
      if (check.action) detail.append(element('p', 'muted', explanation(check.action)));
      row.append(title, detail);
      checks.append(row);
    }
    apply();
    if (report.checks.length) output.replaceChildren(facts, checks, empty);
    else output.replaceChildren(facts, element('p', 'sdk-panel-message', t('当前目标没有返回检查项目。', 'No checks were returned for this target.')));
    if (Array.isArray(report.operations?.timeline)) facts.after(operationTimeline(report.operations));
  }

  let reopen;
  window.initSdkPanel = () => {
    const host = document.getElementById('device');
    if (!host) return;
    if (reopen) { reopen(); return; }
    const { section, actions, heading } = panel(host, 'sdk-environment-panel', '');
    const overview = element('div', 'card sdk-runtime');
    const summary = element('div', 'sdk-runtime-summary');
    const jump = element('a', 'btn');
    jump.href = '#device?diagnostics=1';
    overview.append(summary, jump);
    host.querySelector('.pagehead').after(overview);
    heading.tabIndex = -1;
    const guidance = element('div', 'sdk-repair');
    guidance.hidden = true;
    const label = element('label', 'sdk-panel-target');
    const labelText = element('span');
    const select = element('select', 'sdk-panel-select');
    targets.forEach(([id, name]) => select.append(new Option(name, id)));
    label.append(labelText, select);
    const refresh = element('button', 'btn');
    refresh.type = 'button';
    const download = link('', '/api/sdk/diagnostics?target=auto', 'mixtile-diagnostics.zip');
    actions.append(label, refresh, download);
    const status = element('p', 'sdk-panel-status');
    status.setAttribute('role', 'status');
    const output = element('div', 'sdk-panel-environment');
    section.append(guidance, status, output);
    let active;
    let latest;
    const attention = {only:false};
    let failure;
    const render = () => {
      heading.textContent = t('SDK 环境检查', 'SDK environment');
      jump.textContent = t('环境诊断与修复', 'Diagnostics & fixes');
      runtimeSummary(latest?.readiness, summary, !latest && !failure);
      runtimeGuidance(latest?.readiness, guidance);
      labelText.textContent = t('目标芯片', 'Target chip');
      select.setAttribute('aria-label', labelText.textContent);
      targets.forEach(([, zh, en], i) => { select.options[i].textContent = t(zh, en || zh); });
      refresh.textContent = t('重新检查', 'Check again');
      download.textContent = t('下载脱敏诊断包', 'Download redacted diagnostics');
      const indicator = document.getElementById("monitor-state");
      if (!indicator.classList.contains("online")) {
        const note = indicator.title || t("等待设备连接","Waiting for device");
        summary.replaceChildren(element("span","muted",note));
        guidance.hidden=true;
        status.textContent=note;
        output.replaceChildren();
        return;
      }
      if (failure) {
        const reason = failure.message === 'invalid-report' ? t('响应缺少环境检查结果', 'Missing checks in response')
          : failure.message === 'Failed to fetch' ? t('连接失败', 'Connection failed') : failure.message;
        status.textContent = t('环境检查暂不可用（' + reason + '）。请重新检查或下载脱敏诊断包。',
          'Environment check unavailable (' + reason + '). Check again or download redacted diagnostics.');
      } else if (latest) renderEnvironment(latest, output, status, attention);
      else status.textContent = t('正在检查当前设备…', 'Checking this device…');
    };
    window.sdkLocale?.subscribe(render);
    const load = async (jumpToPanel = false) => {
      active?.abort();
      const request = new AbortController();
      active = request;
      section.style.minHeight = section.offsetHeight + 'px';
      const query = new URLSearchParams({ target: select.value });
      download.href = `/api/sdk/diagnostics?${query}`;
      latest = failure = null;
      render();
      status.classList.remove('sdk-panel-error');
      output.replaceChildren();
      output.setAttribute('aria-busy', 'true');
      refresh.disabled = true;
      try {
        const report = await readReport(`/api/sdk/environment?${query}`, { signal: request.signal });
        if (active === request) {
          latest = {...report, requested_target:select.value};
          render();
        }
      } catch (error) {
        if (active === request) {
          latest = null;
          failure = error;
          render();
          status.classList.add('sdk-panel-error');
        }
      } finally {
        if (active === request) {
          refresh.disabled = false;
          output.removeAttribute('aria-busy');
          if (latest) {
            section.style.removeProperty('min-height');
            overview.style.removeProperty('min-height');
          }
          if (jumpToPanel === true && diagnostics()) focusPanel();
        }
      }
    };
    window.addEventListener("sdk-monitor-change", event => {
      if (host.classList.contains("hidden")) return;
      if (!event.detail.live) {
        // Keep the diagnostic area in place until the next successful report.
        section.style.minHeight = section.offsetHeight + "px";
        overview.style.minHeight = overview.offsetHeight + "px";
        active?.abort();
        active = null;
        refresh.disabled = false;
        output.removeAttribute("aria-busy");
        latest = failure = null;
        render();
      } else {
        load();
        window.loadDeviceDetails?.();
      }
    });
    refresh.addEventListener('click', load);
    select.addEventListener('change', load);
    document.getElementById('device-refresh')?.addEventListener('click', load);
    const focusPanel = () => requestAnimationFrame(() => {
      if (host.classList.contains('hidden')) return;
      heading.focus({preventScroll:true});
      section.scrollIntoView({block:'start'});
    });
    const diagnostics = () => new URLSearchParams(location.hash.split('?')[1]).get('diagnostics') === '1';
    reopen = () => load(diagnostics());
    jump.addEventListener('click', event => {
      if (location.hash === jump.hash) {
        event.preventDefault();
        reopen();
      }
    });
    reopen();
  };
  window.openSdkDiagnostics = () => {
    if (location.hash === '#device?diagnostics=1') window.initSdkPanel();
    else location.hash = '#device?diagnostics=1';
  };

  let benchmarkPanel;
  let currentReport;

  function showBenchmark(report) {
    if (!report?.metrics?.end_to_end_ms) return;
    currentReport = report;
    const view = benchmarkView();
    if (!view) return;
    const endToEnd = report.metrics.end_to_end_ms;
    const facts = element('dl', 'sdk-panel-facts');
    facts.append(
      fact(t('端到端平均', 'End-to-end mean'), format(endToEnd.mean, 'ms')),
      fact(t('端到端 P95', 'End-to-end P95'), format(endToEnd.p95, 'ms')),
      fact(t('端到端测量次数', 'End-to-end samples'), format(endToEnd.count, t('次', ''))),
      fact(t('输入帧率', 'Input frame rate'), format(report.metrics.input_fps, 'FPS')),
    );
    view.output.replaceChildren(facts, element('p', 'sdk-panel-message',
      t('单图顺序模式。端到端测量覆盖本机连接、图片读取和解码、推理及完整 JSON 响应。',
        'Sequential, single-image measurements include local connection, image loading and decoding, inference and the full JSON response.')));
    if (endToEnd.unavailable_reason) {
      const reason = endToEnd.unavailable_reason;
      const detail = reason === 'Resident YOLO26 worker rejected the test image'
        ? '常驻 YOLO26 服务未接受测试图片。'
        : reason.replace('Resident YOLO26 worker measurement unavailable: ', '常驻 YOLO26 服务测量不可用 · ');
      view.output.append(element('p', 'sdk-panel-message sdk-panel-error', t(detail, reason)));
    }
    view.exports.hidden = false;
  }

  function benchmarkView() {
    if (benchmarkPanel) return benchmarkPanel;
    const host = document.getElementById('benchmark');
    if (!host) return null;
    const { section, actions, heading } = panel(host, 'sdk-benchmark-panel', '');
    const json = link('', '/api/sdk/benchmark-report?format=json', 'mixtile-benchmark.json');
    const csv = link('', '/api/sdk/benchmark-report?format=csv', 'mixtile-benchmark.csv');
    actions.append(json, csv);
    actions.hidden = true;
    const output = element('div', 'sdk-panel-benchmark-output');
    output.setAttribute('aria-live', 'polite');
    const localize = () => {
      heading.textContent = t('SDK 基准报告', 'SDK benchmark report');
      json.textContent = t('下载 JSON', 'Download JSON');
      csv.textContent = t('下载 CSV', 'Download CSV');
      if (currentReport) showBenchmark(currentReport);
      else output.replaceChildren(element('p', 'sdk-panel-message', t('运行一次稳态测试后，可查看端到端测量并导出报告。',
        'Run a steady-state benchmark to view end-to-end measurements and export a report.')));
    };
    section.append(output);
    benchmarkPanel = { output, exports: actions };
    window.sdkLocale?.subscribe(localize);
    localize();
    return benchmarkPanel;
  }

  window.initSdkBenchmark = () => {
    const view = benchmarkView();
    if (!view || currentReport || view.requestedLatest) return;
    view.requestedLatest = true;
    readReport('/api/sdk/benchmark-report?format=json').then(report => {
      if (!currentReport) showBenchmark(report);
    }).catch(() => {});
  };

  window.addEventListener('sdk-benchmark-ready', event => showBenchmark(event.detail), true);
  const openBenchmark = () => {
    if (location.hash === '#benchmark' && document.querySelector('.nav[data-page=benchmark]')) window.initSdkBenchmark();
  };
  window.addEventListener('hashchange', openBenchmark);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openBenchmark, { once: true });
  else openBenchmark();
})();
