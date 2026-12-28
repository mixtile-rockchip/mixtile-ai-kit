(() => {
  const host = document.querySelector("#example-catalog");
  let catalog, active, mediaURL, capabilities;
  const categories = ["Vision", "Audio", "Language"];
  const t = (zh, en) => window.sdkLocale?.t(zh, en) ?? en;
  const categoryNames = { Vision:"视觉应用", Audio:"音频应用", Language:"语言应用" };
  const descriptions = {
    "image-detection":"识别图片中的常见物体，查看类别和检测框。",
    classification:"查看图片最可能所属的五个类别及置信度。",
    video:"最多预览四路视频，也可在后台检测样例、本地 MP4 或 RTSP 视频。",
    asr:"使用样例、上传音频或接入 RTSP 音轨，将语音实时转写为文字。",
    recordings:"使用多语种录音样例，或上传自己的音频进行转写。",
    tts:"输入英文文本，在本地合成并播放美式英语语音。",
    depth:"从一张照片生成相对深度图，观察画面中的远近关系。",
    grounding:"用文字描述要查找的物体，在图片中定位目标。",
    pose:"从照片或视频中估计每个人的 17 个人体关键点。",
    segmentation:"为图片中的每个目标分别绘制分割掩码。",
    ocr:"定位图片中的文字区域并提取文本。",
    translate:"中英短句双向翻译，可交换语种并复制译文。",
    chat:"与设备上的 Qwen 模型对话，可附加短文本并查看历史记录。",
    embedding:"计算各句与首句之间的余弦相似度。",
    rerank:"按与查询内容的相关程度为候选段落排序。",
  };
  const actions = {
    "image-detection":"检测目标", classification:"识别类别", video:"开始预览",
    asr:"转写样例", recordings:"转写录音", tts:"生成语音", depth:"估计深度",
    grounding:"定位目标", pose:"估计姿态", segmentation:"分割图片", ocr:"识别文字",
    translate:"打开翻译", chat:"开始对话", embedding:"比较句子", rerank:"排序段落",
  };
  const streamNames = {video:"最多 4 路 RTSP 视频", asr:"RTSP 音频输入", pose:"单路 RTSP 视频"};
  const titleFor = row => {
    if (row.targets && row.id === "translate") return t("短句翻译", "Short text translation");
    if (row.mode === "package") return row.title;
    if (row.id === "oriented-detection") return t("旋转目标检测", row.title);
    if (row.task && window.rk1820Apps) return window.rk1820Apps.describe(row).title;
    return t(row.zhTitle || row.title, row.title);
  };
  const descriptionFor = row => row.mode === "package" ? t("上传音频或运行样例，试听和下载分离后的音轨。", row.description) :
    row.task && window.rk1820Apps ? window.rk1820Apps.describe(row).description :
    row.id === "oriented-detection" ? t("检测图片中的目标并绘制旋转框。", row.description) :
    row.targets && row.id === "translate" ? t("RK3588 支持中英互译，RK1820 可选择多种目标语言。", "Translate between English and Chinese on RK3588 or choose more languages on RK1820.") :
    t(descriptions[row.id] || row.description, row.id === "chat"
    ? "Chat with Qwen on your device, attach short text files and revisit earlier conversations."
    : row.description);
  function localize(signal, render) {
    render();
    const off = window.sdkLocale?.subscribe(render);
    if (off) signal.addEventListener("abort", off, {once:true});
  }
  // Store the message in both languages. Switching locale never reruns a request.
  function feedback(target, signal) {
    let current;
    const render = () => {
      target.textContent = current ? t(current.zh, current.en) : "";
      target.dataset.state = current?.state || "";
    };
    localize(signal, render);
    return (zh, en, state) => { current = zh ? {zh, en, state} : null; render(); };
  }
  function issue(zh, en) { return Object.assign(new Error(en), {zh}); }
  function reportError(report, error) {
    if (error.zh) return report(error.zh, error.message, "error");
    const text = String(error.message || "");
    const known = [
      [/one card for a single/i, "单路视频请选择一张卡。", "Select one card for a single video input."],
      [/free RK1820|available RK1820|selected card/i, "请选择空闲的 RK1820 卡。", "Select an available RK1820 card."],
      [/12 megapixels/i, "请使用不超过 1200 万像素的 JPEG、PNG 或 WebP 图片。", "Use a JPEG, PNG or WebP photo up to 12 megapixels."],
      [/megapixels/i, "请使用不超过 2500 万像素的 JPEG、PNG 或 WebP 图片。", "Use a JPEG, PNG or WebP photo up to 25 megapixels."],
      [/storage|disk space|no space/i, "存储空间不足，请检查可用空间后重试。", "Check available storage and try again."],
      [/timed out|timeout/i, "推理超时，请等其他任务结束后重试。", "Inference timed out. Wait for other jobs to finish and try again."],
      [/not installed|unknown example/i, "当前安装不含此应用。", "This app is not installed."],
      [/仅界面|未启用硬件/, "界面预览模式未启用硬件推理。", "Hardware inference is disabled in preview mode."],
      [/another|busy|already running/i, "已有任务正在运行，请稍后重试。", "Another task is running. Try again shortly."],
      [/memory/i, "内存可能不足，请停止其他推理任务后重试。", "Memory may be low. Stop other inference jobs and retry."],
      [/exceeds|too large/i, "输入超过大小限制，请缩小文件或缩短文本。", "Input too large. Use a smaller file or shorter text."],
      [/fetch|network|connection/i, "无法连接服务，请检查网络。", "Could not reach the service. Check the connection."],
      [/rtsp|camera/i, "无法读取 RTSP 流，请检查地址和网络。", "Could not read the RTSP stream. Check its address and network."],
      [/file|format|supported|decode/i, "无法读取文件，请检查格式。", "Could not read the file. Check its format."],
    ].find(([match]) => match.test(text));
    report(known?.[1] || "任务未完成，请检查输入和推理服务。", known?.[2] || "Task failed. Check the input and inference service.", "error");
  }
  const rtspExample = "rtsp://camera-address:554/stream";
  const node = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  function link(text, href, cls="ex-action") {
    const el = node("a",text,cls); el.href = href; return el;
  }
  function btn(text, fn, cls="ex-action") {
    const el = node("button",text,cls); el.type="button"; el.onclick=fn; return el;
  }
  function revoke() { if (mediaURL) URL.revokeObjectURL(mediaURL); mediaURL = null; }
  function release() {
    active?.abort(); revoke();
  }
  const categoryIcons = {Vision:"scan", Audio:"waveform", Language:"messages"};
  const exampleIcons = {
    "image-detection":"scan", classification:"image", video:"play", pose:"play",
    depth:"focus", grounding:"focus", segmentation:"scan", ocr:"text",
    asr:"mic", recordings:"headphones", tts:"volume",
    translate:"translation", chat:"chat", embedding:"brain-circuit", rerank:"file-text",
  };
  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "ui-icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", "/assets/icons.svg#" + name);
    svg.append(use);
    return svg;
  }
  function illustration(id) {
    const graphic = node("div", "", "ex-art");
    graphic.setAttribute("aria-hidden", "true");
    const pair = {
      asr:["mic","text"], recordings:["headphones","file-text"], tts:["text","volume"],
      translate:["translation","messages"], chat:["chat","brain-circuit"],
      embedding:["text","layers"], rerank:["file-text","list-tree"],
    }[id];
    if (!pair) return graphic;
    const ns = "http://www.w3.org/2000/svg";
    const diagram = document.createElementNS(ns, "svg");
    diagram.setAttribute("viewBox", "0 0 108 68");
    function draw(shape, props) {
      const el = document.createElementNS(ns, shape);
      for (const [key,value] of Object.entries(props)) el.setAttribute(key, value);
      diagram.append(el);
    }
    if (["asr","recordings","tts"].includes(id)) {
      const wave = [7,16,11,23,37,20,28,9,17,42,59,38,17,32,46,24,13,22,16,9,5];
      if (id === "recordings") wave.reverse();
      if (id === "tts") wave.push(...wave.splice(0, 6));
      wave.forEach((h,i) => draw("rect", {x:2+i*5, y:34-h/2, width:3, height:h, rx:1.5, opacity:.5+h/116}));
    } else if (id === "chat" || id === "translate") {
      draw("rect", {x:1,y:8,width:74,height:23,rx:9,opacity:.58});
      draw("rect", {x:33,y:37,width:74,height:23,rx:9});
      for (let i=0;i<3;i++) draw("circle",{cx:64+i*7,cy:48.5,r:2,fill:"var(--panel)"});
      draw("path",{d:"M13 17h45m-45 5h31",stroke:"var(--panel)","stroke-width":2,"stroke-linecap":"round"});
    } else {
      const layers = id === "rerank" ? [2,0,1] : [0,2,1];
      layers.forEach((index,i) => {
        const from = 12+i*22, to = 12+index*22;
        draw("path",{d:`M19 ${from} C53 ${from} 55 ${to} 89 ${to}`,fill:"none",stroke:"currentColor","stroke-width":2,opacity:.55});
        [from,to].forEach((cy,j) => draw("circle",{cx:j?90:18,cy,r:5}));
      });
    }
    graphic.append(icon(pair[0]), diagram, icon(pair[1]));
    return graphic;
  }
  function cover(row) {
    const art = node("div", "", "ex-cover");
    if (row.category !== "Vision") art.append(illustration(row.art || row.id));
    const mark = node("span", "", "ex-mark");
    mark.append(icon(exampleIcons[row.id] || categoryIcons[row.category]));
    if (row.category === "Vision") art.append(mark);
    const files = {
      video: ["00", "01", "02", "03"].map(n => "posters/shibuya-" + n + ".jpg"),
      pose: ["posters/dance-trio.jpg"],
      grounding: ["coffee-cup-detection.jpg"],
      segmentation: ["bus-masks.jpg"],
    }[row.id] || (row.sample ? [row.sample.file] : []);
    if (files.length) {
      const photos = node("div", "", "ex-photos");
      if (files.length > 1) photos.classList.add("ex-mosaic");
      for (const file of files) {
        const photo = node("img");
        photo.alt = "";
        photo.loading = "lazy";
        photo.decoding = "async";
        photo.onerror = () => photos.remove();
        photo.src = "/assets/demos/" + file;
        photos.append(photo);
      }
      art.append(photos);
    }
    if (row.rtsp) art.append(node("span", row.rtsp, "ex-stream-tag"));
    return art;
  }
  const stateNames = {
    builtin:["内置","Built-in"], installed:["已安装","Installed"],
    installable:["下载模型","Download model"], damaged:["需要修复","Needs repair"],
    docs:["仅文档","Docs only"],
  };
  function badge(row, signal) {
    const el = node("span", "", "ex-app-state");
    el.dataset.state = row.state;
    localize(signal, () => { el.textContent = row.targets ? t("可切换设备", "Switch device") : t(...stateNames[row.state]); });
    return el;
  }
  function classifierLink(signal) {
    const action = link("", "#convert?classifiers=1", "ex-action ex-custom-classifier");
    localize(signal, () => action.replaceChildren(icon("plus"), t("自定义分类", "Custom classifier")));
    return action;
  }
  const guideURL = row => window.sdkDocIndex?.find(doc => doc.target === "#examples/" + row.id)?.href
    || "?doc=example-" + encodeURIComponent(row.id) + "#docs";
  function previewNote(signal) {
    const note = node("div", "", "ex-preview-note");
    localize(signal, () => note.replaceChildren(icon("info"), t(
      "当前为界面预览模式，未启用硬件推理。", "Preview mode is active. Hardware inference is disabled.")));
    return note;
  }
  function landing(category, signal) {
    host.replaceChildren();
    const head = node("div", "", "ex-head");
    const heading = node("h1");
    const tabs = node("nav", "", "ex-categories");
    const search = node("input");
    search.type = "search";
    const searchBox = node("label", "", "ex-search");
    searchBox.append(icon("search"), search);
    const tabLabels = new Map();
    for (const name of categories) {
      const count = catalog.filter(example => example.category === name).length;
      if (!count) continue;
      const tab = link("", "#examples/" + name.toLowerCase(), "ex-category");
      if (name === category) tab.setAttribute("aria-current", "page");
      const label = document.createTextNode("");
      tabLabels.set(name, label);
      tab.append(icon(categoryIcons[name]), label, node("span", String(count)));
      tabs.append(tab);
    }
    const headActions = node("div", "", "ex-heading-actions");
    headActions.append(searchBox);

    head.append(heading, headActions);
    const tools = node("div", "", "ex-catalog-tools");
    const countLabel = node("span", "", "ex-match-count");
    tools.append(tabs, countLabel);
    const grid = node("div", "", "ex-grid");
    const guides = node("section", "", "ex-guide-group");
    const guideTitle = node("h2"), guideInfo = node("p");
    const guideList = node("div", "", "ex-guide-list");
    guides.append(guideTitle, guideInfo, guideList);
    const empty = node("p", "", "ex-status");
    empty.setAttribute("role", "status");
    const cards = [];
    for (const row of catalog.filter(example => example.category === category)) {
      const docs = row.state === "docs";
      const card = docs ? link("", guideURL(row), "ex-guide-row") : link("", "#examples/" + row.id, "ex-card");
      if (row.mode === "download") {
        card.href = "#examples/" + row.id + "/download";
      }
      card.dataset.example = row.id;
      card.dataset.state = row.state;
      const info = node("div", "", "ex-info");
      const model = node("div", "", "ex-meta");
      model.append(icon("chip"), node("span", row.model), icon(row.state === "installable" ? "download" : "arrow-up-right"));
      const title = node("h2"), description = node("p");
      if (docs) {
        const summary = node("div");
        summary.append(title, description);
        card.append(icon(exampleIcons[row.id]), summary, node("span", row.model, "ex-guide-model"), icon("book"));
        guideList.append(card);
      } else {
        const label = node("div", "", "ex-app-name");
        label.append(title, badge(row, signal));
        info.append(label, description, model);
        card.append(cover(row), info);
        grid.append(card);
      }
      const keywords = [row.title, row.zhTitle, row.model, row.description, descriptions[row.id],
        row.action, actions[row.id], row.rtsp, streamNames[row.id], row.id, ...stateNames[row.state]].join(" ").toLowerCase();
      cards.push({row, card, title, description, keywords});
    }
    function filter() {
      const terms = search.value.trim().toLowerCase().split(/\s+/);
      let matches = 0, docs = 0;
      for (const {row, card, keywords} of cards) {
        const visible = terms.every(term => keywords.includes(term));
        card.style.display = visible ? "" : "none";
        if (visible) row.state === "docs" ? docs++ : matches++;
      }
      grid.hidden = !matches;
      guides.hidden = !docs;
      empty.hidden = matches + docs > 0;
      countLabel.textContent = [
        matches ? matches + t(" 个应用", matches === 1 ? " app" : " apps") : "",
        docs ? docs + t(" 篇文档", docs === 1 ? " guide" : " guides") : "",
      ].filter(Boolean).join(" · ");
      empty.textContent = cards.length ? t("本分类下未找到匹配的应用。", "No matches in this category.")
        : t("尚未安装应用。", "No examples installed.");
    }
    search.addEventListener("input", filter);
    localize(signal, () => {
      heading.textContent = t(categoryNames[category], category + " examples");
      guideTitle.textContent = t("仅文档", "Documentation only");
      guideInfo.textContent = t("当前版本未安装以下应用。选择一项查看模型要求和使用说明。",
        "These apps are not installed. Open a guide to review the model requirements and usage.");
      tabs.setAttribute("aria-label", t("应用分类", "Example categories"));
      for (const [name, label] of tabLabels) label.nodeValue = t(categoryNames[name], name);
      search.placeholder = t("搜索当前分类的应用或模型", "Search apps or models");
      search.setAttribute("aria-label", search.placeholder);
      for (const {row, card, title, description} of cards) {
        title.textContent = titleFor(row);
        description.textContent = descriptionFor(row);
        if (row.rtsp && row.state !== "docs") card.querySelector(".ex-stream-tag").textContent =
          (row.targets && !row.targets.rk1820.rtsp ? "RK3588 · " : "") + t(streamNames[row.id], row.rtsp);
        if (row.targets) card.querySelector(".ex-meta span").textContent = window.rk1820Apps.summary(row);
      }
      filter();
    });
    host.append(head, tools);
    if (capabilities.ui_only) host.append(previewNote(signal));
    host.append(grid, guides, empty);
  }
  function field(parent,label,input,id = "ex-input-"+parent.querySelectorAll("label").length) {
    const l=node("label",label); l.htmlFor=id; input.id=id; parent.append(l,input); return input;
  }
  function showVideo(pane, signal, {id: kind, rtsp}, picker) {
    const api = "/api/examples/" + kind + "/";
    const pose = kind === "pose";
    const form = node("form", "", "ex-video-form");
    form.noValidate = true;
    const inputs = node("fieldset", "", "ex-video-inputs");
    inputs.setAttribute("aria-label", "Video inputs");
    if (pose) inputs.classList.add("ex-single-video");
    const slots = Array.from({length: pose ? 1 : 4}, (_, i) => {
      const slot = node("div", "", "ex-video-input");
      const label = node("label", "Input " + (i + 1));
      const select = node("select");
      select.id = "video-input-" + i;
      label.htmlFor = select.id;
      if (pose) {
        select.add(new Option("Dance trio", "dance-trio.mp4"));
      } else {
        for (let clip = 0; clip < 4; clip++) {
          const file = "shibuya-0" + clip + ".mp4";
          select.add(new Option("Sample " + (clip + 1) + " · " + file, file));
        }
      }
      select.add(new Option("RTSP stream", "rtsp"));
      if (!pose) select.add(new Option("Disabled", ""));
      select.selectedIndex = i;
      const address = node("input");
      address.type = "url";
      address.placeholder = rtspExample;
      address.setAttribute("aria-label", "RTSP address for input " + (i + 1));
      address.maxLength = 2048;
      address.autocomplete = "off";
      address.spellcheck = false;
      address.hidden = true;
      select.onchange = () => {
        address.required = select.value === "rtsp";
        address.hidden = !address.required;
        address.setCustomValidity("");
      };
      address.oninput = () => address.setCustomValidity("");
      const state = node("div", "", "ex-video-input-state");
      slot.append(label, select, address, state);
      inputs.append(slot);
      return {select, address, state};
    });

    const run = node("button", "Start preview", "ex-action primary");
    run.type = "submit";
    const status = node("span", "", "ex-status");
    status.setAttribute("role", "status");
    const report = feedback(status, signal);
    const actions = node("div", "", "ex-video-actions");
    actions.append(run, status);
    form.append(inputs, actions);

    const wall = node("div", "", "ex-video-wall");
    const posters = node("div", "", "ex-video-posters");
    const picture = node("img");
    picture.alt = pose ? "Live pose keypoints" : "Live preview with person detections";
    picture.hidden = true;
    wall.append(posters, picture);
    const totals = node("dl", "", "ex-video-totals");
    const metrics = ["Total Video FPS", "Total Analysis FPS"].map(name => {
      const item = node("div");
      const value = node("dd", "–");
      item.append(node("dt", name), value);
      totals.append(item);
      return value;
    });
    const guide = node("p", rtsp + ". Select RTSP stream and enter a camera URL such as ", "ex-stream-help");
    guide.append(node("code", rtspExample), ".");
    const previewPane = node("article", "", "ex-panel ex-video-output");
    pane.parentElement.classList.add("ex-video-workspace");
    pane.replaceChildren(panelTitle("network", "视频输入", "Video inputs", signal), guide, form);
    pane.after(previewPane);
    const emptyWall = node("div", "", "ex-video-empty");
    wall.append(emptyWall);
    previewPane.append(panelTitle("play","视频预览","Preview",signal), wall, totals);

    if (!pose && !picker.accelerator) window.videoTasks?.editor(pane.parentElement, slots, signal);
    let activePreview, pictureURL, latestStats;
    const previewLabel = () => activePreview ? t("停止预览", "Stop preview") : t("开始预览", "Start preview");
    function posterLabel(index, external) {
      return t("输入 ", "Input ") + index + (external ? t(" · RTSP 视频", " · RTSP stream") : t(" · 样例", " · Sample"));
    }
    localize(signal, () => {
      picture.alt = pose ? t("实时姿态关键点","Live pose keypoints") : t("实时人物检测","Live person detections");
      emptyWall.textContent = t("请选择视频输入。","Choose a video input to preview.");
      if (latestStats) showStats(latestStats);
      else if (activePreview) slots.forEach(({select,state}) => {
        if (select.value) state.textContent = t("正在连接…","Connecting…");
      });
      guide.firstChild.nodeValue = t(streamNames[kind] + "。选择 RTSP 视频并输入摄像头地址，例如 ",
        rtsp + ". Select RTSP stream and enter a camera URL such as ");
      guide.lastChild.nodeValue = t("。", ".");
      inputs.setAttribute("aria-label", t("视频输入", "Video inputs"));
      run.textContent = previewLabel();
      slots.forEach(({select,address}, i) => {
        select.labels[0].textContent = t("输入 ", "Input ") + (i + 1);
        address.setAttribute("aria-label", t("RTSP 地址 ", "RTSP address for input ") + (i + 1));
        [...select.options].forEach((option, n) => {
          if (!option.value) option.text = t("停用", "Disabled");
          else if (option.value === "rtsp") option.text = t("RTSP 视频", "RTSP stream");
          else option.text = pose ? t("三人舞", "Dance trio") : t("样例 ", "Sample ") + (n + 1) + " · " + option.value;
        });
      });
      totals.querySelectorAll("dt").forEach((dt, i) => dt.textContent = i
        ? t("分析总帧率 (FPS)", "Total Analysis FPS") : t("视频总帧率 (FPS)", "Total Video FPS"));
      posters.querySelectorAll("figcaption").forEach(caption => {
        caption.textContent = posterLabel(caption.dataset.input, caption.dataset.external === "true");
      });
    });
    function showPosters() {
      if (activePreview) return;
      const selected = slots.map(({select}, i) => ({source: select.value, index: i + 1}))
        .filter(({source}) => source);
      wall.style.aspectRatio = selected.length === 2 ? "32 / 9" : "16 / 9";
      posters.dataset.single = String(selected.length === 1);
      emptyWall.hidden = selected.length > 0;
      posters.hidden = !selected.length;
      posters.replaceChildren();
      for (const {source, index} of selected) {
        const tile = node("figure", "", "ex-video-poster");
        const external = source === "rtsp";
        if (!external) {
          const poster = node("img");
          poster.alt = "";
          poster.src = "/assets/demos/posters/" + source.replace(/\.mp4$/, ".jpg");
          tile.append(poster);
        } else tile.append(icon("network"));
        const caption = node("figcaption", posterLabel(index, external));
        caption.dataset.external = String(external);
        caption.dataset.input = index;
        tile.append(caption);
        posters.append(tile);
      }
      revokePicture();
      picture.removeAttribute("src");
      picture.hidden = true;
    }
    function resetStats() {
      latestStats = undefined;
      slots.forEach(({state}) => { state.textContent = ""; });
      metrics.forEach(value => { value.textContent = "—"; });
    }
    inputs.addEventListener("change", () => { report(); resetStats(); showPosters(); });
    showPosters();
    function showStats(data) {
      if (!Array.isArray(data.streams)) return;
      latestStats = data;
      const fps = n => Number.isFinite(n) ? n.toFixed(1) : "—";
      metrics[0].textContent = fps(data.source_fps);
      metrics[1].textContent = fps(data.analysis_fps);
      for (const stream of data.streams) {
        const line = slots[stream.input - 1]?.state;
        if (!line) continue;
        if (stream.reconnecting) {
          line.textContent = t("正在重连 · 尝试 ", "Reconnecting · attempts ") + stream.reconnect_attempts;
        } else if (stream.error) {
          line.textContent = t("输入不可用，请检查视频源。", "Input unavailable. Check the source.");
        } else {
          const rates = t("输入 ", "Input ") + fps(stream.source_fps) + " · "
            + t("分析 ", "Analysis ") + fps(stream.analysis_fps) + " FPS";
          const details = [rates];
          const card = picker.cardLabel?.(stream.device);
          if (card) details.push(card);
          if (Number.isInteger(stream.dropped_frames)) details.push(t("丢帧 ", "Dropped ") + stream.dropped_frames);
          if (stream.reconnects) details.push(t("重连 ", "Reconnects ") + stream.reconnects);
          line.textContent = stream.analyzed_frames ? details.join(" · ") : t("正在连接…", "Connecting…");
        }
        line.classList.toggle("ex-video-input-error", Boolean(stream.error));
      }
    }
    function revokePicture() {
      if (pictureURL) URL.revokeObjectURL(pictureURL);
      pictureURL = undefined;
    }
    async function stop() {
      const old = activePreview;
      activePreview = undefined;
      resetStats();
      showPosters();
      old?.controller.abort();
      if (!old?.session) return;
      const response = await fetch(api + "stop", {
        method: "POST", headers: {"X-Preview-Session": old.session}, keepalive: true,
      });
      if (!response.ok && response.status !== 410) throw Error("Could not confirm preview stop.");
      return response.status;
    }
    signal.addEventListener("abort", () => {
      stop().catch(() => {});
      revokePicture();
    }, {once: true});

    async function refresh(preview) {
      const options = {
        cache: "no-store", signal: preview.controller.signal, headers: {"X-Preview-Session": preview.session},
      };
      try {
        // The server waits for a new JPEG. Only one frame request is in flight.
        while (preview === activePreview) {
          if (performance.now() >= preview.nextStats && !preview.readingStats) {
            preview.nextStats = performance.now() + 1000;
            preview.readingStats = true;
            fetch(api + "stats", options)
              .then(response => response.ok ? response.json() : null)
              .then(data => { if (data && preview === activePreview) showStats(data); })
              .catch(() => {}) // A missed metric must not interrupt playback.
              .finally(() => { preview.readingStats = false; });
          }
          const frame = await fetch(api + "frame", options);
          if (!frame.ok) throw issue("预览已结束，请重新启动。", "Preview ended. Start it again.");
          if (frame.status === 202) continue;
          const blob = await frame.blob();
          if (preview !== activePreview) return;
          const previous = pictureURL;
          pictureURL = URL.createObjectURL(blob);
          picture.src = pictureURL;
          if (previous) URL.revokeObjectURL(previous);
          if (picture.hidden) {
            posters.hidden = true;
            picture.hidden = false;
            report("正在预览", "Preview running", "success");
          }
        }
      } catch (error) {
        if (preview !== activePreview) return;
        stop().catch(() => {});
        reportError(report, error);
        inputs.disabled = picker.disabled = false;
        run.textContent = t("开始预览", "Start preview");
      }
    }

    form.onsubmit = async event => {
      event.preventDefault();
      if (activePreview) {
        run.disabled = true;
        try {
          const status = await stop();
          if (status === 202) report("正在停止预览…", "Preview is shutting down…");
          else report("预览已停止", "Preview stopped");
        } catch {
          report("未能确认停止，预览将在空闲后结束。", "Stop unconfirmed. The preview will expire when idle.", "error");
        } finally {
          inputs.disabled = picker.disabled = false;
          run.disabled = false;
          run.textContent = t("开始预览", "Start preview");
        }
        return;
      }

      const sources = [];
      for (const {select, address} of slots) {
        if (select.value === "rtsp") {
          const value = address.value.trim();
          if (!value.startsWith("rtsp://")) {
            report("请输入以 rtsp:// 开头的地址。","Enter an address beginning with rtsp://.", "error");
            address.focus();
            return;
          }
          sources.push(value);
        } else {
          sources.push(select.value || null);
        }
      }
      const count = sources.filter(Boolean).length;
      if (!count) {
        report("请至少选择一路视频。", "Choose at least one video input.", "error");
        return;
      }

      showPosters();
      for (const value of metrics) value.textContent = "–";
      slots.forEach(({state}, i) => {
        state.textContent = sources[i] ? t("正在连接…", "Connecting…") : "";
        state.classList.remove("ex-video-input-error");
      });
      inputs.disabled = picker.disabled = true;
      run.disabled = true;
      report("正在启动预览…", "Starting preview…", "busy");
      const preview = {controller: new AbortController(), session: undefined, nextStats: 0};
      activePreview = preview;
      try {
        const card = picker.accelerator?.(count);
        const response = await fetch(card ? "/api/rk1820/" + kind + "/start" : api + "start", {
          method: "POST", signal: preview.controller.signal,
          headers: {...(card ? {} : window.applicationModels.headers(picker.value)), "Content-Type": "application/json"},
          body: JSON.stringify({sources, ...card}),
        });
        const data = await response.json();
        if (!response.ok) throw Error(data.error || "Could not start preview.");
        if (preview !== activePreview) return;
        preview.session = data.session;
        if (card) picker.assigned = data.devices;
        run.textContent = t("停止预览", "Stop preview");
        refresh(preview);
      } catch (error) {
        if (preview !== activePreview) return;
        activePreview = undefined;
        reportError(report, error);
        resetStats();
        inputs.disabled = picker.disabled = false;
      } finally {
        run.disabled = false;
      }
    };
  }
  function audioClip(title, url) {
    const figure = node("figure", "", "ex-audio-preview");
    const player = node("audio", "", "ex-source-audio");
    player.controls = true;
    player.preload = "none";
    if (url) player.src = url;
    figure.append(node("figcaption", title), player);
    return {figure, player};
  }

  function mediaInput(row, pane, signal) {
    const photo = row.sample;
    const recording = row.id === "recordings";
    const streaming = row.id === "asr";
    const noun = photo ? "photo" : "audio";
    const fields = node("fieldset", "", "ex-media-input");
    const source = field(fields, "Source", node("select"), "example-source");
    source.add(new Option(photo ? "Sample photo" : "Sample audio", "sample"));
    source.add(new Option("Upload " + noun, "upload"));
    if (streaming) source.add(new Option("RTSP audio", "rtsp"));

    const sampleRow = node("div");
    const sample = field(sampleRow, "Recording", node("select"), "example-sample");
    for (const [code, label] of Object.entries({en:"English", zh:"Mandarin", yue:"Cantonese", ja:"Japanese", ko:"Korean"})) {
      sample.add(new Option(label, code + ".wav"));
    }
    const uploadRow = node("div");
    const file = field(uploadRow, photo ? "Photo file" : "Audio file", node("input"), "example-upload");
    file.type = "file";
    file.accept = photo ? "image/jpeg,image/png,image/webp" : "audio/*,.wav,.mp3,.flac,.m4a,.aac,.ogg,.webm";
    const fileBox = node("div", "", "ex-file");
    const fileLabel = node("span");
    const fileHelp = node("small");
    const limit = photo ? (row.uploadLimit || 6) : 24;
    uploadRow.append(fileBox);
    fileBox.append(icon("upload"), fileLabel, fileHelp, file);
    function updateFileText() {
      fileLabel.textContent = file.files[0]?.name || t("选择文件或拖放到这里", "Choose or drop a file here");
      fileHelp.textContent = (photo ? "JPEG / PNG / WebP" : t("音频文件","Audio files")) + " · " + t("上限 ", "Up to ") + limit + " MiB";
    }
    const urlRow = node("div");
    const address = field(urlRow, "RTSP address", node("input"), "example-rtsp");
    address.type = "url";
    address.placeholder = rtspExample;
    address.autocomplete = "off";
    address.spellcheck = false;
    address.maxLength = 2048;
    fields.append(sampleRow, uploadRow, urlRow);
    pane.append(fields);

    const samplePath = photo && "/assets/demos/" + photo.file;
    const clip = photo ? null : audioClip("Sample audio");
    const preview = photo ? node("figure", "", "ex-photo-preview") : clip.figure;
    const picture = photo && node("img");
    const caption = photo && node("figcaption");
    if (photo) preview.append(caption, picture);
    let previewURL;
    function photoCaption() {
      if (!photo || !picture.hasAttribute("src")) return;
      const label = {
        "bus.jpg":"公交车与行人", "coffee.jpg":"咖啡杯", "chelsea.jpg":"小猫 Chelsea",
        "artemis.jpg":"阿尔忒弥斯二号乘组", "ocr-sample.png":"设备领用表",
      }[photo.file];
      picture.alt = source.value === "upload" ? file.files[0]?.name || "" : t(label || photo.label, photo.label);
      caption.textContent = t("输入图片 · ", "Input photo · ") + picture.alt;
    }
    localize(signal, () => {
      source.labels[0].textContent = t("输入来源", "Source");
      source.options[0].text = photo ? t("样例图片", "Sample photo") : t("样例音频", "Sample audio");
      source.options[1].text = photo ? t("上传图片", "Upload photo") : t("上传音频", "Upload audio");
      if (streaming) source.options[2].text = t("RTSP 音频", "RTSP audio");
      sample.labels[0].textContent = t("录音", "Recording");
      const languages = [t("英语","English"),t("普通话","Mandarin"),t("粤语","Cantonese"),t("日语","Japanese"),t("韩语","Korean")];
      languages.forEach((name,i) => sample.options[i].text = name);
      file.labels[0].textContent = photo ? t("图片文件", "Photo file") : t("音频文件", "Audio file");
      updateFileText();
      address.labels[0].textContent = t("RTSP 地址", "RTSP address");
      if (clip && source.value !== "upload") clip.figure.querySelector("figcaption").textContent = t("样例音频", "Sample audio");
      photoCaption();
    });

    function clearPreviewURL() {
      if (previewURL) {
        URL.revokeObjectURL(previewURL);
        previewURL = undefined;
      }
    }
    function pause() {
      if (clip && !clip.player.paused) clip.player.pause();
    }
    function showPreview() {
      preview.hidden = photo ? !picture.hasAttribute("src") : !clip.player.hasAttribute("src");
    }
    function update() {
      updateFileText();
      sampleRow.hidden = !recording || source.value !== "sample";
      uploadRow.hidden = source.value !== "upload";
      urlRow.hidden = source.value !== "rtsp";

      if (photo) {
        const upload = source.value === "upload" && file.files[0];
        const previous = previewURL;
        previewURL = upload ? URL.createObjectURL(upload) : undefined;
        if (upload || source.value === "sample") {
          picture.src = previewURL || samplePath;
          photoCaption();
        } else {
          picture.removeAttribute("src");
          caption.textContent = "";
        }
        if (previous) URL.revokeObjectURL(previous);
      } else {
        pause();
        clearPreviewURL();
        if (source.value === "sample") {
          const url = recording ? "/assets/demos/recordings/" + sample.value : "/assets/demos/stream-sample.wav";
          if (clip.player.getAttribute("src") !== url) clip.player.src = url;
        } else if (source.value === "upload" && file.files[0]) {
          previewURL = URL.createObjectURL(file.files[0]);
          clip.player.src = previewURL;
        } else {
          clip.player.removeAttribute("src");
        }
        clip.figure.querySelector("figcaption").textContent = source.value === "upload" ? file.files[0]?.name || "" : t("样例音频","Sample audio");
      }
      showPreview();
    }
    fields.addEventListener("change", update);
    signal.addEventListener("abort", () => {
      pause();
      clearPreviewURL();
    }, {once: true});
    update();

    function payload(fields = {}) {
      if (source.value === "upload") {
        if (!file.files.length) throw issue("请选择文件。", "Choose a " + noun + " file.");
        const input = file.files[0];
        if (!input.size) throw issue("请选择非空文件。", "Choose a nonempty " + noun + " file.");
        if (input.size > limit * 1024 * 1024) throw issue("文件大小上限为 " + limit + " MiB。", "Choose a file under " + limit + " MiB.");
        const extension = input.name.split(".").pop().toLowerCase();
        const imageTypes = {jpeg:"image/jpeg", jpg:"image/jpeg", png:"image/png", webp:"image/webp"};
        const type = photo ? (imageTypes[extension] || input.type) : (input.type || "application/octet-stream");
        if (photo && !Object.values(imageTypes).includes(type)) throw issue(
          "请选择 JPEG、PNG 或 WebP 图片。", "Choose a JPEG, PNG or WebP image.");
        return {type, body: input};
      }
      let data = fields;
      if (source.value === "rtsp") {
        const url = address.value.trim();
        if (!url.startsWith("rtsp://")) throw issue("请输入以 rtsp:// 开头的地址。", "Enter an address beginning with rtsp://.");
        data = {source: url};
      } else if (recording) {
        data = {sample: sample.value};
      }
      return {type:"application/json", body:JSON.stringify(data)};
    }
    return {fields, payload, preview, showPreview, pause};
  }
  // Only encode a bounded working surface on memory-constrained devices.
  // JSON keeps the original coordinates. Neither export submits a second inference.
  async function annotatedJpeg(photo, data, signal) {
    await photo.decode();
    if (signal.aborted) return;
    const sourceWidth = photo.naturalWidth, sourceHeight = photo.naturalHeight;
    const scale = Math.min(1, 2560 / Math.max(sourceWidth, sourceHeight));
    const w = Math.max(1, Math.round(sourceWidth * scale));
    const h = Math.max(1, Math.round(sourceHeight * scale));
    const classes = data.detections ? [] : data.predictions.slice(0,5);
    const font = Math.max(12, Math.min(32, Math.round(w / 30)));
    const line = Math.ceil(font * 1.65);
    const canvas = node("canvas");
    canvas.width = Math.max(w, classes.length ? 260 : 1);
    canvas.height = h + classes.length * line;
    try {
      const ctx = canvas.getContext("2d", {alpha:false});
      ctx.fillStyle = "#132333";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(photo, (canvas.width - w) >> 1, 0, w, h);
      ctx.font = "600 " + font + "px system-ui";
      ctx.textBaseline = "middle";
      const percent = score => (score * 100).toFixed(1) + "%";
      classes.forEach((item, i) => {
        const y = h + (i + .5) * line;
        const score = percent(item.score);
        ctx.fillStyle = "#f4f7fb";
        ctx.fillText((i + 1) + ".  " + item.class.replace(/^n\d+\s+/, ""), 10, y,
          canvas.width - ctx.measureText(score).width - 32);
        ctx.fillStyle = "#50ddff";
        ctx.fillText(score, canvas.width - ctx.measureText(score).width - 10, y);
      });
      const colors = new Map();
      (data.detections || []).forEach((item, i) => {
        if (!Array.isArray(item.box) || item.box.length !== 4 || !item.box.every(Number.isFinite)) return;
        const [x,y,right,bottom] = item.box.map((v,axis) => {
          const length = axis % 2 ? h : w, source = axis % 2 ? sourceHeight : sourceWidth;
          return Math.min(length, Math.max(0, v * length / source));
        });
        if (right <= x || bottom <= y) return;
        const label = item.class && item.class !== "null" ? item.class : "—";
        if (!colors.has(label)) colors.set(label, ["#50ddff","#bde969","#ffca70","#fbb2ff"][colors.size % 4]);
        ctx.strokeStyle = colors.get(label);
        ctx.lineWidth = Math.max(2, Math.round(font / 8));
        ctx.strokeRect(x, y, right - x, bottom - y);
        const title = (i+1) + "  " + label + "  " + percent(item.score);
        const width = Math.min(w, Math.ceil(ctx.measureText(title).width) + 14);
        const left = Math.min(w - width, x), top = y < line ? y : y - line;
        ctx.fillStyle = colors.get(label);
        ctx.fillRect(left, top, width, line);
        ctx.fillStyle = "#132333";
        ctx.fillText(title, left + 7, top + line / 2, Math.max(1, width - 14));
      });
      return await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .94));
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  function imageDownloads(output, id, signal) {
    const bar = node("div", "", "ex-exports");
    const note = node("small");
    const picture = resultDownload(bar, id + "-annotated", signal, () => t("保存标注图", "Save annotated JPG"));
    const json = resultDownload(bar, id, signal);
    bar.append(note);
    bar.hidden = true;
    output.append(bar);
    let annotation;
    localize(signal, () => { if (annotation) note.textContent = t(...annotation); });
    return {
      reset() {
        picture.reset();
        json.reset();
        annotation = null;
        note.textContent = "";
        bar.hidden = true;
      },
      async publish(photo, data, current) {
        // Keep the response accessible if a canvas encoder or preview is unavailable.
        if (signal.aborted || !current()) return;
        this.reset();
        json.set(new Blob([JSON.stringify(data, null, 2)], {type:"application/json"}), "json");
        bar.hidden = false;
        let timeout;
        const jpeg = await Promise.race([
          annotatedJpeg(photo, data, signal).catch(() => null),
          new Promise(resolve => { timeout = setTimeout(() => resolve(null), 10000); })
        ]);
        clearTimeout(timeout);
        if (signal.aborted || !current()) return;
        if (jpeg) picture.set(jpeg, "jpg");
        annotation = !jpeg
          ? ["标注图生成失败，仍可保存 JSON。", "The image could not be rendered. JSON is available."]
          : id === "classification"
          ? ["标注图在图片下方列出类别与置信度。", "The image includes the top classes and their scores below the photo."]
          : data.detections.length
          ? ["标注图含编号、类别和置信度。JSON 保留原图坐标。", "The image shows numbered boxes, labels and scores. JSON uses original pixel coordinates."]
          : ["没有检测框，保存的图片保留原始画面。", "No objects detected. The saved photo has no boxes."];
        note.textContent = t(...annotation);
        bar.hidden = false;
      },
    };
  }


  function resultDownload(output, id, signal, title) {
    const save = link("", "", "ex-action ex-download");
    save.hidden = true;
    output.append(save);
    let extension, owned;
    function update() {
      const format = extension?.toUpperCase();
      save.replaceChildren(icon("download"), title ? title() : t("保存 ", "Save ") + format);
    }
    function reset() {
      if (owned) URL.revokeObjectURL(owned);
      owned = undefined;
      save.hidden = true;
      save.removeAttribute("href");
    }
    localize(signal, () => { if (!save.hidden) update(); });
    signal.addEventListener("abort", reset, {once:true});
    return {
      reset,
      set(file, ext) {
        reset();
        if (!file || signal.aborted) return;
        extension = ext;
        if (typeof file === "string") save.href = file;
        else {
          owned = URL.createObjectURL(file);
          save.href = owned;
        }
        save.download = "mixtile-" + id + "." + ext;
        save.hidden = false;
        update();
      },
    };
  }
  const transcriptFile = text => new Blob([text + "\n"], {type:"text/plain;charset=utf-8"});

  function showTranscription(pane, input, output, signal) {
    const status = node("div", "", "ex-status");
    status.setAttribute("role", "status");
    const report = feedback(status, signal);
    const transcript = node("div", "", "ex-result ex-transcript");
    transcript.setAttribute("aria-label", "Transcript");
    output.append(transcript);
    const download = resultDownload(output, "asr", signal);
    let controller, started = false;
    const placehold = () => {
      if (!started) transcript.textContent = t("开始转写后，文字会显示在这里。", "Start transcription to see the text here.");
    };
    input.fields.addEventListener("change", () => {
      if (controller) return;
      started = false;
      download.reset();
      placehold();
      report();
    });
    signal.addEventListener("abort", () => controller?.abort(), {once: true});
    const run = btn("Start transcription", async () => {
      if (controller) {
        controller.abort();
        return;
      }
      try {
        const {type, body} = input.payload();
        controller = new AbortController();
        input.fields.disabled = true;
        started = true;
        download.reset();
        run.textContent = t("停止转写", "Stop transcription");
        report("正在打开音频…", "Opening audio…", "busy");
        transcript.textContent = "";
        const response = await fetch("/api/examples/asr/live", {
          method: "POST", headers: {"Content-Type": type}, body, signal: controller.signal,
        });
        if (!response.ok) throw Error((await response.json()).error || "Could not start speech recognition.");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const finals = [];
        let pending = "", complete = false;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          pending += decoder.decode(part.value, {stream:true});
          let boundary;
          while ((boundary = pending.indexOf("\n")) >= 0) {
            const event = JSON.parse(pending.slice(0, boundary));
            pending = pending.slice(boundary + 1);
            if (event.heartbeat) continue;
            if (event.error) throw Error(event.error);
            if (event.done) { complete = true; continue; }
            if (event.final) finals.push(event.text);
            transcript.textContent = [...finals, ...(event.final ? [] : [event.text])].join("\n");
            if (event.final) report("转写结果", "Final transcript"); else report("正在聆听…", "Listening…", "busy");
          }
        }
        if (!complete) throw issue("语音识别流已中断。", "The recognition stream was interrupted.");
        report(transcript.textContent.trim() ? "已完成" : "未识别到语音。",
          transcript.textContent.trim() ? "Completed" : "No speech recognized.", "success");
      } catch (error) {
        if (!signal.aborted) {
          if (error.name === "AbortError") report("已停止转写", "Transcription stopped");
          else reportError(report, error);
        }
      } finally {
        if (controller && transcript.textContent.trim()) download.set(transcriptFile(transcript.textContent), "txt");
        controller = undefined;
        input.fields.disabled = false;
        run.textContent = t("开始转写", "Start transcription");
      }
    }, "ex-action primary");
    localize(signal, () => {
      run.textContent = controller ? t("停止转写", "Stop transcription") : t("开始转写", "Start transcription");
      transcript.setAttribute("aria-label", t("转写结果", "Transcript"));
      placehold();
    });
    const actions = node("div", "", "ex-video-actions");
    actions.append(run, status);
    pane.append(actions, input.preview);
  }
  // Keep the standalone translator usable directly and theme only its embedded view.
  function styleTranslator(frame, signal) {
    const doc = frame.contentDocument;
    if (!doc || signal.aborted) return;
    const root = doc.documentElement;
    root.classList.add("ex-embedded");
    const css = doc.createElement("link");
    css.rel = "stylesheet";
    css.href = "/assets/demos/examples.css";
    doc.head.append(css);
    function applyTheme() {
      const theme = getComputedStyle(document.documentElement);
      root.style.colorScheme = theme.colorScheme;
      for (const key of ["text", "panel", "panel2", "muted", "line", "accent", "accent-soft", "red", "dark-action"]) {
        root.style.setProperty("--" + key, theme.getPropertyValue("--" + key));
      }
    }
    applyTheme();
    localize(signal, () => frame.contentWindow.applyTranslatorLocale?.(window.sdkLocale?.get() || "en"));
    const observer = new MutationObserver(applyTheme);
    observer.observe(document.documentElement, {attributes:true, attributeFilter:["data-theme"]});
    const size = new ResizeObserver(() => {
      frame.style.height = doc.body.offsetHeight + "px";
    });
    size.observe(doc.body);
    signal.addEventListener("abort", () => {
      observer.disconnect();
      size.disconnect();
    }, {once:true});
  }
  function panelTitle(image, zh, en, signal) {
    const title = node("h2", "", "ex-panel-title");
    const label = node("span");
    localize(signal, () => { label.textContent = t(zh,en); });
    title.append(icon(image), label);
    return title;
  }
  const resultNames = {
    depth:["原图与深度图","Original and depth map"],
    "image-detection":["目标检测结果","Detected objects"],
    classification:["分类结果","Top predictions"], segmentation:["实例掩码","Instance masks"],
    ocr:["文字区域","Text regions"], recordings:["转写文本","Transcript"], tts:["合成语音","Generated audio"],
    embedding:["句子相似度","Sentence similarity"], rerank:["段落排序","Ranked passages"],
    grounding:["定位结果","Located objects"], pose:["人体关键点","Pose keypoints"], asr:["实时转写","Live transcript"],
  };
  const packageMessages = {
    checksum:["校验失败。请使用此版本发布的原始 ZIP 文件。", "Verification failed. Use the original ZIP for this release."],
    offline:["当前没有可用的发布源，请导入离线包。", "No release source is available. Import the offline ZIP."],
    runtime:["缺少可信的 OCR 运行程序，请更新门户镜像。", "Trusted OCR runtime unavailable. Update the portal image."],
    download:["下载失败。请检查网络或导入离线包。", "Download failed. Check the network or import an offline ZIP."],
    conflict:["扩展目录中存在未知文件，已停止操作。", "Unexpected files in the extension directory. No files were removed."],
    damaged:["请先卸载损坏的扩展包，再重新安装。", "Remove the damaged extension before installing again."],
    busy:["应用或扩展管理任务正在运行，请稍后再试。", "An app or package operation is running. Try again shortly."],
    storage:["请检查剩余存储空间和写入权限。", "Check available storage and write permissions."],
    origin:["请在此门户内管理扩展包。", "Manage this extension from the portal."],
    builtin:["内置应用不可卸载。", "Built-in apps cannot be removed."],
    input:["请重新选择官方扩展包。", "Select the official extension archive and try again."],
    unknown:["操作未完成，请刷新查看当前安装状态。", "Operation incomplete. Refresh to check the installation status."],
  };
  function ocrPanel(row, signal, notice) {
    const pkg = capabilities.packages.ocr;
    const builtin = row.state === "builtin", installed = row.state === "installed";
    const damaged = row.state === "damaged", canInstall = row.state === "installable";
    const panel = node("section", "", "ex-panel ex-package");
    const summary = node("div", "", "ex-package-summary");
    const heading = node("h2"), hint = node("p"), content = node("div");
    const badgeEl = badge(row, signal);
    const details = node("details", "", "ex-package-files");
    const title = node("summary");
    const checksum = node("code", "SHA-256  " + pkg.sha256);
    details.append(title, node("code", pkg.models.join("  ·  ")), checksum);
    const tools = node("div", "", "ex-tools");
    const download = pkg.url && link("", pkg.url);
    if (download) {
      download.download = pkg.name;
      download.rel = "noreferrer";
    }
    const docs = link("", guideURL(row), "ex-action ex-package-docs");
    const picker = node("input");
    picker.type = "file";
    picker.accept = ".zip,application/zip";
    picker.hidden = true;
    const status = node("div", "", "ex-status");
    status.setAttribute("role", "status");
    const report = feedback(status, signal);
    if (notice === "install") report("校验通过，OCR 扩展已安装。", "OCR package verified and installed.", "success");
    if (notice === "uninstall") report("OCR 扩展已卸载，原始 ZIP 已保留。", "OCR removed. The source ZIP was kept.", "success");

    const install = btn("", () => update("install"), "ex-action primary");
    const upload = btn("", () => picker.click(), "ex-action" + (!pkg.source ? " primary" : ""));
    const remove = btn("", () => {
      if (window.confirm(t("卸载 OCR 扩展？只会删除安装的两个模型文件，保留原始 ZIP。",
        "Remove OCR? This removes the two installed model files and keeps the original ZIP."))) update("uninstall");
    }, "ex-action ex-remove");
    picker.onchange = () => {
      const file = picker.files[0];
      picker.value = "";
      if (file) update("install", file);
    };
    async function update(action, file) {
      if (file && file.size !== pkg.bytes) return report(...packageMessages.checksum, "error");
      const message = action === "uninstall" ? ["正在卸载…", "Removing…"]
        : file ? ["正在导入并校验…", "Importing and verifying…"]
        : pkg.source === "online" ? ["正在下载并校验…", "Downloading and verifying…"]
        : ["正在校验并安装…", "Verifying and installing…"];
      report(...message, "busy");
      const controls = [install, upload, remove];
      controls.forEach(button => button.disabled = true);
      try {
        const res = await fetch("/api/examples/packages/ocr/" + action, {
          method:"POST", signal, headers:{"Content-Type":file ? "application/zip" : "application/json"},
          body:file || "{}",
        });
        const data = await res.json();
        if (signal.aborted) return;
        if (!res.ok) return report(...(packageMessages[data.code] || packageMessages.unknown), "error");
        document.dispatchEvent(new Event("apps-updated"));
        await route(action);
      } catch (error) {
        if (!signal.aborted) report(...packageMessages.unknown, "error");
      } finally {
        controls.forEach(button => button.disabled = false);
      }
    }
    const size = (pkg.bytes / 1048576).toFixed(1) + " MiB";
    localize(signal, () => {
      heading.replaceChildren(icon("cube"), t("OCR 扩展包", "OCR extension"), badgeEl);
      title.textContent = pkg.name + " · " + size + " · " + t("查看文件与校验值", "Files and checksum");
      const buttonText = pkg.source === "online" ? t("下载并安装", "Download and install") : t("从本机安装", "Install locally");
      install.replaceChildren(icon("download"), buttonText);
      upload.replaceChildren(icon("upload"), t("导入离线包", "Import ZIP"));
      remove.textContent = t("卸载扩展", "Uninstall");
      if (download) download.replaceChildren(icon("download"), t("保存 ZIP", "Save ZIP"));
      docs.replaceChildren(icon("book"), t("使用文档", "Guide"));
      hint.textContent = damaged ? t(...packageMessages.damaged)
        : !pkg.supported ? t(...packageMessages.runtime)
        : canInstall && !pkg.source ? t("请从联网设备下载下方指定的 ZIP 并导入。安装前自动校验 SHA-256。",
          "Download the ZIP listed below on a connected device, then import it here. SHA-256 is verified before installation.")
        : canInstall ? t("安装文字检测与识别模型后即可使用。在线与离线安装使用同一份 ZIP，安装前自动校验 SHA-256。",
          "Install the detection and recognition models to enable OCR. Both methods verify the same ZIP with SHA-256.")
        : "";
      hint.hidden = !hint.textContent;
    });
    content.append(heading, hint);
    if (!builtin || download) content.append(details);
    if (canInstall) {
      if (pkg.source) tools.append(install);
      tools.append(upload, picker);
    }
    if (download) tools.append(download);
    tools.append(docs);
    if (installed || damaged) tools.append(remove);
    summary.append(content, tools);
    panel.append(summary);
    if (canInstall) {
      panel.classList.add("ex-package-setup");
      const sample = node("figure");
      const caption = node("figcaption");
      const photo = node("img");
      photo.src = "/assets/demos/" + row.sample.file;
      photo.alt = "";
      localize(signal, () => {
        caption.textContent = t("安装后可使用这张样例图片或上传自己的图片。", "After installation, try this sample or upload your own image.");
      });
      sample.append(photo, caption);
      panel.append(sample);
    }
    panel.append(status);
    return panel;
  }
  function poseViews(photo, device, signal) {
    const views = node("nav", "", "ex-tools ex-pose-views");
    const query = device ? "?device=" + device : "";
    const video = link("Video", "#examples/pose" + query);
    const image = link("Photo", "#examples/pose/photo" + query);
    localize(signal, () => {
      video.textContent = t("视频", "Video");
      image.textContent = t("图片", "Photo");
    });
    (photo ? image : video).setAttribute("aria-current", "page");
    views.append(video, image);
    return views;
  }
  function details(row,signal,notice,device) {
    const back = link("", "#examples/" + row.category.toLowerCase(), "ex-back");
    const head = node("div", "", "ex-head"), heading = node("h1");
    const model = node("span","","ex-meta");
    model.append(icon("chip"), row.model);
    const headActions = node("div", "", "ex-heading-actions");
    headActions.append(model);
    model.replaceChildren(icon("chip"));
    const picker = device === "rk1820" ? window.rk1820Apps.videoPicker(row, model, signal)
                                       : window.appChoices.picker(row, model, signal);
    if (row.id === "classification") headActions.append(classifierLink(signal));
    const docs = link("", guideURL(row), "ex-action ex-guide");
    localize(signal, () => docs.replaceChildren(icon("book"), t("使用文档", "Guide")));
    headActions.append(docs);
    if (!capabilities.ui_only && row.state === "builtin") {
      const operation = {
        "image-detection": "inferImage", video: "example_video_start", asr: "example_asr_live",
        pose: location.hash.endsWith("/photo") ? "example_pose" : "example_pose_start",
      }[row.id] || "example_" + row.id;
      headActions.append(link("REST API", "#api?operation=" + operation));
    }
    head.append(heading,headActions);
    host.replaceChildren(back, head);
    const description = node("p", "", "ex-description");
    localize(signal, () => {
      back.replaceChildren(icon("arrow-left"), t(categoryNames[row.category], row.category));
      heading.textContent = titleFor(row);
      description.textContent = descriptionFor(row);
    });
    const body = node("div", "", "ex-body"), pane = node("article", "", "ex-panel");
    body.append(pane);
    host.append(description);
    if (capabilities.ui_only) host.append(previewNote(signal));
    if (row.id === "ocr") {
      host.append(ocrPanel(row, signal, notice));
      if (!capabilities.packages.ocr.supported || !["installed","builtin"].includes(row.state)) return;
    }
    if (capabilities.ui_only) return;
    const usage = node("footer", "", "ex-usage");
    usage.id = "example-usage";
    if (device === "rk1820") usage.dataset.device = device;
    const usageLabels = ["CPU", "RAM", "NPU"];
    for (const label of usageLabels) {
      const item = node("span", label + " ");
      item.append(node("strong", "—"));
      usage.append(item);
    }
    host.append(body, usage);
    if (row.id === "video") {
      showVideo(pane, signal, row, picker);
      return;
    }
    if (row.id === "pose") {
      const photo = location.hash.split("?")[0].split("/")[2] === "photo";
      body.before(poseViews(photo, device, signal));
      if (!photo) {
        showVideo(pane, signal, row, picker);
        return;
      }
    }
    if (row.id === "translate") {
      const frame=node("iframe");frame.src="/assets/demos/translate.html";
      localize(signal, () => { frame.title = titleFor(row); });
      frame.addEventListener("load", () => styleTranslator(frame, signal), {once:true});
      pane.classList.add("ex-trans");pane.replaceChildren(frame);return;
    }
    body.classList.add("ex-split");
    const output = node("article", "", "ex-panel ex-results");
    pane.append(panelTitle(exampleIcons[row.id], "输入", "Input", signal));
    output.append(panelTitle("layers", ...resultNames[row.id], signal));
    body.append(output);
    if (row.id === "asr") {
      const guide = node("p", "Select RTSP audio and enter a URL such as ", "ex-stream-help");
      guide.append(node("code", rtspExample), ".");
      localize(signal, () => {
        guide.firstChild.nodeValue = t("选择 RTSP 音频并输入地址，例如 ", "Select RTSP audio and enter a URL such as ");
        guide.lastChild.nodeValue = t("。", ".");
      });
      pane.append(guide);
    }
    let text, passages, media, restore;
    if (row.sample || row.id === "asr" || row.id === "recordings") {
      body.classList.add("ex-media-layout");
      media = mediaInput(row, pane, signal);
      if (row.id === "asr") {
        showTranscription(pane, media, output, signal);
        return;
      }
    }

    const labels = {
      embedding: "2 to 8 sentences, one per line",
      grounding: "Object description",
      rerank: "Query",
      tts: "Text to speak",
    };
    if (row.default) {
      text = field(pane, labels[row.id] || "Text", node("textarea"));
      text.value = row.default;
      text.maxLength = row.id === "embedding" ? 1927 : 240;
    }
    if (row.id === "rerank") {
      passages = field(pane, "Candidate passages, one per line", node("textarea"));
      passages.value = "Our office opens at nine.\nUse the password reset link on the sign-in screen.";
    }

    const exampleClip = row.id === "tts" && audioClip("Sample playback", "/assets/demos/tts-sample.wav");
    if (exampleClip) signal.addEventListener("abort", () => {
      if (!exampleClip.player.paused) exampleClip.player.pause();
    }, {once: true});
    const result = node("section", "", "ex-output");
    const placeholder = node("div", "", "ex-placeholder");
    const hint = node("p");
    placeholder.append(icon(exampleIcons[row.id]), hint);
    output.append(placeholder, result);
    const includePhoto = row.id === "classification" || row.id === "image-detection";
    const download = includePhoto ? imageDownloads(output, row.id, signal) : resultDownload(output, row.id, signal);
    let revision = 0;
    const updateResultLabels = () => {
      hint.textContent = result.getAttribute("aria-busy")==="true"
        ? t("正在处理输入…","Processing input…")
        : t("点击“" + actions[row.id] + "”后，结果将在此显示。","Choose “" + row.action + "” to see the result here.");
      const caption = result.querySelector(".ex-ocr-text h2");
      if (caption) caption.textContent = t("识别文本", "Recognized text");
      const empty = result.querySelector(".ex-no-text");
      if (empty) empty.textContent = t("未检测到文字。","No text found.");
      const picture = result.querySelector(":scope > img");
      if (picture) picture.alt = t(...resultNames[row.id]);
      const headings = {
        classification:[["类别","Class"],["置信度","Confidence"]],
        embedding:[["句子","Sentence"],["相似度","Similarity"]],
        rerank:[["排名","Rank"],["段落","Passage"]],
      }[row.id];
      if (headings) result.querySelectorAll("th").forEach((cell,i) => {
        if (headings[i]) cell.textContent = t(...headings[i]);
      });
    };
    localize(signal, updateResultLabels);
    const status = node("div", "", "ex-status");
    status.setAttribute("role", "status");
    const report = feedback(status, signal);
    const tools = node("div", "", "ex-tools");

    function resetResult() {
      revision++;
      revoke();
      download.reset();
      result.replaceChildren();
      result.hidden = true;
      placeholder.hidden = false;
      updateResultLabels();
      report();
      media?.showPreview();
      if (exampleClip) exampleClip.figure.hidden = false;
    }

    picker.onchange = resetResult;
    const cancellable = capabilities.worker_cancel && row.id !== "image-detection";
    let request;
    const cancel = btn("", () => request?.abort());
    cancel.hidden = true;
    localize(signal, () => { cancel.textContent = cancellable ? t("取消任务", "Cancel task") : t("取消等待", "Cancel wait"); });
    const run = btn(row.action, async () => {
      request = new AbortController();
      const controller = request;
      const headers = window.applicationModels.headers(picker.value);
      let cancellation;
      if (cancellable) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        headers["X-Example-Request"] = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
        controller.signal.addEventListener("abort", () => {
          cancellation = fetch("/api/examples/cancel", {
            method:"POST", headers, keepalive:true, signal:AbortSignal.timeout(4000),
          }).then(response => response.status === 202).catch(() => false);
        }, {once:true});
      }
      const abort = () => controller.abort();
      signal.addEventListener("abort", abort, {once:true});
      const started = performance.now();
      const clock = setInterval(() => {
        const seconds = Math.floor((performance.now() - started) / 1000);
        report("正在运行 · " + seconds + " 秒", "Running · " + seconds + " s", "busy");
        cancel.hidden = false;
      }, 1000);
      run.disabled = picker.disabled = true;
      if (media) media.fields.disabled = true;
      if (text) text.readOnly = true;
      if (restore) restore.disabled = true;
      if (passages) passages.readOnly = true;
      const ticket = ++revision;
      const current = () => !signal.aborted && revision === ticket;
      result.setAttribute("aria-busy", "true");
      updateResultLabels();
      report("正在设备上运行…", "Running on device…", "busy");
      // Prepare the replacement while the current photo stays visible.
      const next = node("div", "", "ex-render-buffer");
      next.setAttribute("aria-hidden", "true");
      pane.append(next);
      try {
        const data = {};
        if (text && !text.value.trim()) throw issue("请输入文本。","Enter some text.");
        if (text) data.text = text.value;
        if (row.id === "embedding") data.sentences = text.value.split("\n").map(line => line.trim()).filter(Boolean);
        if (passages) data.sentences = passages.value.split("\n").map(line => line.trim()).filter(Boolean);
        if (data.sentences) {
          if (passages && data.sentences.length !== 2) throw issue("请输入两段候选内容，每行一段。","Enter two passages, one per line.");
          if (data.sentences.length < 2 || data.sentences.length > 8) throw issue("请输入 2 至 8 个句子，每行一句。","Enter 2 to 8 sentences, one per line.");
          if (data.sentences.some(line => Array.from(line).length > 240)) throw issue("每行最多输入 240 个字符。","Each line may contain up to 240 characters.");
        }
        let {body, type} = media?.payload(data) || {body: JSON.stringify(data), type: "application/json"};
        let path = "/api/examples/" + row.id;
        if (row.id === "image-detection") {
          if (type === "application/json") {
            const sample = await fetch("/assets/demos/" + row.sample.file, {signal:controller.signal});
            if (!sample.ok) throw issue("无法加载样例图片。", "Could not load the sample photo.");
            body = new File([await sample.blob()], row.sample.file, {type: "image/jpeg"});
            type = body.type;
          }
          path = "/api/yolo26/infer?" + new URLSearchParams({filename: body.name});
        } else if (row.id === "grounding" && type.startsWith("image/")) {
          path += "?" + new URLSearchParams({text: data.text});
        }

        const response = await fetch(path, {method:"POST", headers:{...headers, "Content-Type":type}, body, signal:controller.signal});
        if (!response.ok) {
          const error = await response.json().catch(() => null);
          throw Error(error?.error || "Request failed.");
        }
        if (!current()) return;
        const input = {file: body, photo: media?.preview.querySelector("img"), current: () => current() && !controller.signal.aborted};
        const nextURL = await showResult(row, next, response, input, controller.signal, download);
        if (!current()) {
          if (nextURL) URL.revokeObjectURL(nextURL);
          return;
        }
        if (controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        const previousURL = mediaURL;
        mediaURL = nextURL;
        result.replaceChildren(...next.childNodes);
        result.hidden = false;
        placeholder.hidden = true;
        if (previousURL) URL.revokeObjectURL(previousURL);
        if (exampleClip) {
          if (!exampleClip.player.paused) exampleClip.player.pause();
        }
        const detail = inferenceTiming({
          inference_ms: Number(response.headers.get("X-Inference-Ms")),
          load_ms: Number(response.headers.get("X-Model-Load-Ms"))
        }, "Completed");
        report(detail, detail, "success");
      } catch (error) {
        if (current()) {
          if (controller.signal.aborted) {
            clearInterval(clock);
            cancel.hidden = true;
            if (await cancellation) report("已请求停止任务。", "Cancellation requested.");
            else report("已取消等待，板端任务可能仍在运行。", "Stopped waiting. The board may still be processing.");
          } else reportError(report, error);
        }
      } finally {
        clearInterval(clock);
        signal.removeEventListener("abort", abort);
        cancel.hidden = true;
        request = undefined;
        next.remove();
        result.removeAttribute("aria-busy");
        updateResultLabels();
        run.disabled = picker.disabled = false;
        if (text) text.readOnly = false;
        if (restore) restore.disabled = false;
        if (passages) passages.readOnly = false;
        if (media) media.fields.disabled = false;
      }
    }, "ex-action primary");
    const zhLabels = {embedding:"输入 2 至 8 个句子，每行一句", grounding:"目标描述", rerank:"查询内容", tts:"朗读文本"};
    localize(signal, () => {
      run.replaceChildren(icon("play"), t(actions[row.id] || row.action, row.action));
      if (text) text.labels[0].textContent = t(zhLabels[row.id] || "文本", labels[row.id] || "Text");
      if (passages) passages.labels[0].textContent = t("两个候选段落，每行一段", "Two candidate passages, one per line");
      if (exampleClip) exampleClip.figure.querySelector("figcaption").textContent = t("播放样例", "Sample playback");
    });
    tools.append(run, cancel, status);
    if (text) {
      restore = btn("", () => {
        text.value = row.default;
        if (passages) passages.value = passages.defaultValue;
        resetResult();
        text.focus();
      });
      if (passages) passages.defaultValue = passages.value;
      localize(signal, () => restore.replaceChildren(icon("refresh"), t("恢复样例","Reset sample")));
      tools.insertBefore(restore,status);
    }
    pane.append(tools);
    if (media) {
      pane.append(media.preview);
      media.fields.addEventListener("change", resetResult);
    }
    if (exampleClip) pane.append(exampleClip.figure);
    text?.addEventListener("input", resetResult);
    passages?.addEventListener("input", resetResult);
    resetResult();
  }

  function renderScoreTable(output, id, result) {
    const lines = result.trim().split("\n");
    const table = node("div", "", "table-wrap");
    const rows = lines.map(line => {
      const tab = line.indexOf("\t");
      if (tab < 0) return null;
      const first = line.slice(0, tab);
      const second = line.slice(tab + 1);
      return id === "embedding" ? [second, first] : [first, second];
    });
    if (rows.some(row => !row)) {
      output.append(node("p", result, "ex-transcript"));
    } else {
      tableContent(table, id === "embedding" ? ["Sentence", "Similarity"] : ["Rank", "Passage"], rows);
      output.append(table);
    }
  }

  function loadResultImage(picture, url, signal) {
    return new Promise((resolve, reject) => {
      const complete = () => {
        cleanup();
        resolve();
      };
      const failed = () => {
        cleanup();
        reject(issue("无法加载结果图片。", "The result image could not be loaded."));
      };
      const abort = () => {
        cleanup();
        reject(new DOMException("Preview closed.", "AbortError"));
      };
      function cleanup() {
        picture.removeEventListener("load", complete);
        picture.removeEventListener("error", failed);
        signal.removeEventListener("abort", abort);
      }
      if (signal.aborted) {
        abort();
        return;
      }
      picture.addEventListener("load", complete, {once: true});
      picture.addEventListener("error", failed, {once: true});
      signal.addEventListener("abort", abort, {once: true});
      picture.decoding = "sync";
      picture.src = url;
    });
  }

  async function showResult(row, output, response, input, signal, download) {
    const mime = response.headers.get("Content-Type") || "";
    if (mime.startsWith("image/") || mime.startsWith("audio/")) {
      const file = await response.blob();
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const url = URL.createObjectURL(file);
      if (mime.startsWith("audio/")) {
        const player = node("audio");
        player.preload = "none";
        player.controls = true;
        player.src = url;
        output.append(player);
      } else {
        const player = node("img");
        player.alt = row.title + " result";
        output.append(player);
        try {
          await loadResultImage(player, url, signal);
        } catch (error) {
          URL.revokeObjectURL(url);
          throw error;
        }
      }
      download.set(url, mime.startsWith("audio/") ? "wav" : "jpg");
      return url;
    }

    const data = await response.json();
    if (signal.aborted) return;
    if (row.id === "image-detection") {
      const detection = node("div");
      window.renderExampleDetections(detection, data, input.photo, input.file.name);
      if (data.version) {
        const version = node("code", (data.model || "YOLO26s") + " · " + data.precision + " · " + data.version.slice(0,12));
        version.title = data.version;
        output.append(version);
      }
      output.append(detection);
    } else if (row.id === "classification") {
      const table = node("div", "", "table-wrap");
      tableContent(table, ["Class", "Confidence"], data.predictions.map(item => [
        item.class.replace(/^n\d+\s+/, ""), (item.score * 100).toFixed(1) + "%",
      ]));
      output.append(table);
    } else if (row.id === "ocr") {
      const marked = node("img");
      marked.alt = "Detected text regions";
      output.append(marked);
      await loadResultImage(marked, data.image, signal);
      const recognized = node("section", "", "ex-ocr-text");
      recognized.append(node("h2", "Recognized text"));
      const text = data.lines.map(line => line.text).join("\n");
      recognized.append(node("p", text, text ? "ex-transcript" : "ex-transcript ex-no-text"));
      output.append(recognized);
    } else if (row.id === "embedding" || row.id === "rerank") {
      renderScoreTable(output, row.id, data.result);
    } else {
      if (!data.result?.trim()) throw issue("未识别到语音，请检查录音。", "No speech recognized. Check the recording.");
      output.append(node("p", data.result, "ex-transcript"));
    }
    if (download.publish) {
      // An idle browser may defer canvas encoding indefinitely. Do not block model selection.
      void download.publish(input.photo, data, input.current);
      return;
    }
    if (row.id === "recordings") download.set(transcriptFile(data.result), "txt");
    else download.set(new Blob([JSON.stringify(data, null, 2)], {type:"application/json"}), "json");
  }

  async function route(notice) {
    release();
    active = new AbortController();
    const {signal} = active;
    const hash = location.hash;
    const path = hash.split("?")[0];
    if(!/^#examples(?:\/|$)/.test(path))return;
    // Never leave links or controls from the previous route active during a fetch.
    host.replaceChildren();
    const id = path.split("/")[1];
    const selectedCategory = categories.find(group => group.toLowerCase() === id);
    try {
      const response = await fetch("/api/examples/capabilities", {cache:"no-store", signal});
      if (!response.ok) throw Error(t("无法加载应用目录。", "Catalog unavailable."));
      const next = await response.json();
      if(signal.aborted || location.hash !== hash)return;
      capabilities = next;
      catalog = capabilities.items;
      const item = catalog.find(example => example.id === id || example.targets?.rk1820.id === id);
      if (item?.id === "chat" && item.targets) {
        if (path.endsWith("/download")) location.replace("#examples/chat");
        return;
      }
      const target = item?.targets && window.rk1820Apps.targetFor(item, path, hash);
      const row = window.appChoices.current(target ? item.targets[target] : item);
      const selector = target && window.rk1820Apps.selector(item, target, signal);
      const category = row?.category || (catalog.some(item => item.category === selectedCategory)
        ? selectedCategory : catalog[0]?.category) || "Vision";
      host.dataset.categoryHash = hash;
      host.dataset.category = category;
      document.dispatchEvent(new CustomEvent("examples-category", {detail: category}));
      if (selector) {
        queueMicrotask(() => {
          if (!signal.aborted && location.hash === hash) host.prepend(selector);
        });
      }
      if (row?.mode === "package") return window.modelPackages.mount(host, row, signal);
      if (row?.mode === "rk1820") {
        const pose = row.task === "pose" && row.rtsp;
        if (row.task === "video" || (pose && path.split("/")[2] !== "photo")) {
          return details({...row, id:row.task}, signal, notice, "rk1820");
        }
        window.rk1820Apps.mount(host, row, signal, guideURL(item));
        if (pose) host.querySelector("form").before(poseViews(true, "rk1820", signal));
        return;
      }
      if (row?.mode === "download" || row?.missing) {
        return window.appChoices.setup(host, row, titleFor(row), descriptionFor(row), signal);
      }
      if (row?.mode === "model-lab") {
        landing(category, signal);
        window.openModelLab({...row.lab, appRow:row, signal, onClose: () => {
          if (location.hash === hash) location.replace("#examples/" + (selector ? item.id : category.toLowerCase()));
        }});
        const dialog = document.querySelector("dialog.sdk-lab[open]");
        signal.addEventListener("abort", () => dialog?.close(), {once:true});
        return;
      }
      if (row?.mode === "native") return; // The portal mounts the existing native pages.
      if (row?.state === "docs") return location.replace(guideURL(row));
      if (row) details(row, signal, notice, target); else landing(category, signal);
    } catch(e) {if(!signal.aborted)localize(signal, () => {host.textContent=t("无法加载应用，请刷新重试。", "Could not load this app. Refresh and try again.");});}
  }
  window.addEventListener("model-installed", () => {
    if (/^#examples\/(vision|audio|language)$/.test(location.hash)) route();
  });
  window.addEventListener("hashchange", route);
  window.addEventListener("pagehide", release);
  window.addEventListener("pageshow", event => { if (event.persisted) route(); });
  route();
})();
