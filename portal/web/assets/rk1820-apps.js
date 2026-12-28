window.rk1820Apps = (() => {
  const imageTypes = ["image/jpeg", "image/png", "image/webp", ".jpg", ".jpeg", ".png", ".webp"];
  const imageAccept = imageTypes.join(",");
  const isImage = file => imageTypes.includes(file.type.toLowerCase()) ||
    imageTypes.includes(file.name.slice(file.name.lastIndexOf(".")).toLowerCase());
  const query = () => new URLSearchParams(location.hash.split("?")[1]);
  const free = d => d.state === "Free";
  function placements(devices, count) {
    const available = devices.filter(free).length;
    const choices = [["", t("自动 · " + count + " 张卡", "Auto · " + count + (count === 1 ? " card" : " cards")), available < count]];
    for (const [i, a] of devices.entries()) {
      if (count === 1) choices.push([a.bus, cardName(i) + " · " + stateLabel(a.state), !free(a)]);
      else for (const [j, b] of devices.entries()) {
        if (j > i) choices.push([a.bus + "#" + b.bus, cardName(i) + " + " + cardName(j), !free(a) || !free(b)]);
      }
    }
    return choices;
  }
  function options(select, items, reset = false) {
    const key = JSON.stringify(items);
    if (select.dataset.options !== key) {
      const value = select.value;
      const list = document.createDocumentFragment();
      let parent = list;
      for (const [value, name, disabled, group] of items) {
        if (group && parent.label !== group) {
          parent = document.createElement("optgroup");
          parent.label = group;
          list.append(parent);
        }
        const option = new Option(name, value);
        option.disabled = !!disabled;
        (group ? parent : list).append(option);
      }
      select.replaceChildren(list);
      if (items.some(item => item[0] === value)) select.value = value;
      select.dataset.options = key;
    }
    if (reset) select.selectedIndex = 0;
  }
  function configurePlacement(select, devices, counts, reset) {
    const choices = counts.flatMap(count => placements(devices, count)
      .map(([id, label, disabled]) => [id || String(count), label, disabled]));
    if (!reset && select.value && !choices.some(([id]) => id === select.value))
      choices.push([select.value, t("所选卡不可用", "Selected card unavailable"), true]);
    options(select, choices, reset);
    return choices[select.selectedIndex];
  }

  function newRun(model, prompt, placement) {
    const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    const target = placement.includes(":") ? {devices:placement.split("#")} : {cards:Number(placement)};
    return {token, model, prompt, ...target};
  }

  function cardApi(path = "", body, signal) {
    return getData("/api/rk1820" + path, body ? {method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(body), signal, keepalive:path === "/cancel"} : {cache:"no-store", signal});
  }

  function cardResult(result, devices) {
    const names = result.devices.map(bus => cardName(devices.findIndex(d => d.bus === bus)));
    return names.join(" + ") + " · " + inferenceTiming(result);
  }

  async function session(action, token, payload = {}) {
    const headers = {"Content-Type":"application/json"};
    if (token) headers["X-Chat-Session"] = token;
    return getData("/api/chat/session", {method:"POST", headers,
      body:JSON.stringify({action, ...payload}), keepalive:action === "unload"});
  }

  // The SDK serializes conversations to localStorage. Symbol keys keep
  // thumbnails in this page while preserving filenames in saved history.
  const thumbnail = Symbol("chat photo");
  function messagePhoto(React, message) {
    if (message.role !== "user" || !message.photoName) return null;
    return message[thumbnail] ? React.createElement("img", {className:"rk-message-photo",
      src:message[thumbnail], alt:message.photoName, title:message.photoName}) :
      React.createElement("small", {className:"rk-chat-filename"}, message.photoName);
  }

  function speed(React, message) {
    const m = message.metrics;
    if (message.role !== "assistant" || !m) return null;
    const rate = Number.isFinite(m.tokens_per_second) ? m.tokens_per_second.toFixed(1) + " tok/s" : t("速度不可用", "Speed unavailable");
    return React.createElement("small", {className:"rk-reply-speed",
      title:t("生成速度不包含模型加载与输入处理时间。", "Generation speed excludes model loading and prompt processing.")},
      [message.deviceLabel, rate, m.generation_tokens && m.generation_tokens +
        (m.generation_tokens === 1 ? " token in " : " tokens in ") +
        (m.generation_ms / 1000).toFixed(3) + " s", message.limited && t("已达输出上限", "Token limit reached")].filter(Boolean).join(" · "));
  }

  async function readStream(response, onText) {
    if (!response.ok || !response.headers.get("Content-Type")?.includes("text/event-stream"))
      return response.json();
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = "", text = "", result;
    try {
      while (true) {
        const {value, done} = await reader.read();
        if (done) throw new Error("Incomplete chat response.");
        buffer += decoder.decode(value, {stream:true});
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const payload = line.slice(6).trim();
          if (payload === "[DONE]") {
            if (!result) throw new Error("Missing generation statistics.");
            result.choices[0].message = {role:"assistant", content:text.trim()};
            return result;
          }
          const chunk = JSON.parse(payload);
          if (chunk.error) throw new Error(chunk.error);
          const choice = chunk.choices[0];
          if (choice.delta.content) {
            text += choice.delta.content;
            onText(text);
          }
          if (choice.finish_reason) result = chunk;
        }
      }
    } finally { reader.releaseLock(); }
  }

  function useChat(React, host, service, busy, thread, conversations) {
    const h = React.createElement;
    const [saved, setSaved] = React.useState(() => {
      try { return JSON.parse(localStorage.getItem("rk1820-chat-models")) || {}; }
      catch { return {}; }
    });
    const [config, setConfig] = React.useState(null);
    const [hostModels, setHostModels] = React.useState(null);
    const [targets, setTargets] = React.useState(null);
    const pcie = document.documentElement.dataset.pcie === "RK1820";
    const [loaded, setLoaded] = React.useState(null);
    const [promptThread, setPromptThread] = React.useState(null);
    const [phase, setPhase] = React.useState("");
    const [partial, setPartial] = React.useState("");
    const [problem, setProblem] = React.useState("");
    const [picture, setPicture] = React.useState(null);
    const upload = React.useRef(null);
    const image = loaded?.vision && picture?.thread === thread && picture?.token === loaded.token ? picture : null;
    const sent = image && conversations.find(c => c.id === thread)?.messages
      .some(m => m.role === "user" && m.imageId === image.id && m[thumbnail]);
    const attach = async file => {
      if (!file || !loaded?.vision || busy || phase) return;
      setPhase("encoding");
      setProblem("");
      try {
        if (file.size > 16 * 1024 * 1024) throw new Error(t("请选择小于 16 MB 的图片。", "Choose an image smaller than 16 MB."));
        const {media, preview} = await imageData(file, true);
        const result = await session("image", loaded.token, {media});
        setPicture({thread, token:loaded.token, id:result.image_id, preview, name:file.name});
      } catch (error) { setProblem(error.message); }
      finally { setPhase(""); }
    };
    const refresh = () => host.dispatchEvent(new Event("blade-chat-refresh"));
    const update = (model, device = "") => {
      setProblem("");
      setSaved(old => {
        const next = Object.fromEntries([...Object.entries(old).filter(([id]) => id !== thread).slice(-29),
          [thread, {model, device}]]);
        try { localStorage.setItem("rk1820-chat-models", JSON.stringify(next)); } catch {}
        return next;
      });
    };
    React.useEffect(() => {
      let request;
      const activate = async event => {
        if (host.classList.contains("hidden")) return;
        const params = query(), name = params.get("rk1820") || params.get("model");
        if (name) {
          update(name, params.get("placement") || "");
          window.history.replaceState(null, "", location.hash.split("?")[0]);
        }
        request?.abort();
        request = new AbortController();
        const {signal} = request;
        const read = url => getData(url, {cache:"no-store", signal});
        try {
          const [settings, rows, caps] = await Promise.all([
            read("/api/chat/session"),
            document.documentElement.dataset.soc === "RK3588" ? read("/api/application-models?app=chat") : [],
            pcie ? read("/api/examples/capabilities") : null
          ]);
          if (signal.aborted) return;
          setConfig(settings);
          setHostModels(rows);
          setTargets(caps?.items.find(row => row.id === "chat")?.targets);
          if (event?.type === "model-installed") { setPromptThread(null); refresh(); }
        } catch {
          if (!signal.aborted) setProblem(t("无法读取对话模型，请重试。", "Cannot read chat models. Reopen this page to retry."));
        }
      };
      activate();
      host.addEventListener("blade-chat-activate", activate);
      window.addEventListener("model-installed", activate);
      return () => {
        request?.abort();
        host.removeEventListener("blade-chat-activate", activate);
        window.removeEventListener("model-installed", activate);
      };
    }, [host, thread]);
    React.useEffect(() => {
      if (!loaded) return;
      let active = true;
      const close = () => session("unload", loaded.token).catch(() => {});
      const check = () => session("status", loaded.token).then(data => {
        if (active && !data.loaded) {
          setLoaded(null);
          setPicture(null);
          setProblem("Session ended. Load the model to continue.");
          refresh();
        }
      }).catch(() => {});
      const timer = setInterval(check, 5000);
      window.addEventListener("pagehide", close);
      window.addEventListener("pageshow", check);
      return () => {
        active = false;
        clearInterval(timer);
        window.removeEventListener("pagehide", close);
        window.removeEventListener("pageshow", check);
      };
    }, [loaded]);

    const devices = service.rk1820?.devices || config?.devices || [];
    const options = [];
    if (document.documentElement.dataset.soc === "RK3588") {
      const choices = targets?.rk3588.models || [];
      const items = (hostModels || []).map(m => ({key:m.id, name:m.name,
        package:choices.find(c => c.id === m.id || c.file === m.name)?.package}));
      for (const m of choices.filter(m => m.downloads)) items.push({...m, key:m.id});
      options.push({id:"host", label:t("RK3588 · 主控", "RK3588 · Host"), items, blocked:!items.length, buses:[]});
    }
    for (const count of [1, 2]) {
      const items = targets?.rk1820.models.filter(m => m.cards.includes(count)).map(m => ({...m, key:m.id}))
        || (service.rk1820?.models || []).filter(m => m.cards === count).map(m => ({...m, key:m.name}));
      if (!items.length) continue;
      for (const [id, text, blocked] of placements(devices, count).slice(1)) {
        const label = "RK1820 · " + text.split(" · ")[0];
        options.push({id, label, items, buses:id.split("#"), blocked});
      }
    }
    const choice = saved[thread] || {};
    const preferred = choice.model === "default" ? hostModels?.[0]?.id : choice.model || service.model;
    const matches = m => m.key === preferred || (preferred && m.package === preferred);
    const match = o => o.items.some(matches);
    const auto = o => o.buses.length === Number(choice.device) && match(o);
    const selected = loaded?.option || options.find(o => o.id === choice.device && match(o))
      || (choice.device && (options.find(o => auto(o) && !o.blocked) || options.find(auto)))
      || options.find(o => match(o) && !o.blocked) || options.find(match)
      || options.find(o => !o.blocked && o.items.some(m => !m.downloads))
      || options.find(o => !o.blocked) || options[0];
    const model = loaded || selected?.items.find(matches) || selected?.items[0];
    const sources = model?.downloads;
    const disabled = busy || !!phase;
    const defaults = sources ? null : selected?.id === "host" ? config?.host_limits?.[model?.key] || config?.limits?.host
      : config?.placement_limits?.[model?.key]?.[selected?.buses.length] || config?.card_limits?.[model?.key];
    const placementsForModel = config?.placement_limits?.[model?.key];
    const settingsKey = placementsForModel && Object.keys(placementsForModel).length > 1
      ? model.key + "/" + selected.buses.length : model?.key;
    const preferences = window.chatSettings.useSettings(React, settingsKey, model?.name, defaults, disabled || !!loaded);
    const limits = loaded || preferences.limits;
    const changeDevice = id => {
      const items = options.find(o => o.id === id).items;
      update(items.find(m => m.key === model?.key)?.key || items[0]?.key, id);
    };
    const toggle = async () => {
      if (sources) {
        update(model.package, selected.id);
        window.hubTransfers.open(sources[0], sources);
        return;
      }
      setPhase(loaded ? "unloading" : "loading");
      setProblem("");
      try {
        if (loaded) {
          await session("unload", loaded.token);
          setLoaded(null);
          setPicture(null);
        } else {
          const result = await session("load", null, {target:selected.id === "host" ? "rk3588" : "rk1820",
            key:model.key, devices:selected.buses, settings:preferences.settings});
          setPromptThread(null);
          update(model.key, selected.id);
          setLoaded({...result, option:selected, name:result.model});
        }
        refresh();
      } catch (e) { setProblem(e.message); }
      finally { setPhase(""); }
    };
    const select = (label, items, key, onChange) => h("select", {
      className:"app-model-picker", "aria-label":label, value:key || "", disabled:disabled || !!loaded,
      onChange:e => onChange(e.target.value)
    }, items.map(([id, text, blocked]) => h("option", {key:id, value:id, disabled:blocked}, text)));
    const button = {loading:t("加载中…", "Loading…"), unloading:t("卸载中…", "Unloading…")}[phase] || (loaded ? t("卸载模型", "Unload model") : t("加载模型", "Load model"));
    const toggleButton = h("button", {type:"button", className:"rk-chat-toggle " + (loaded ? "secondary" : "primary"),
      disabled:disabled || (!loaded && !sources && (!model || !limits || selected?.blocked)), onClick:toggle},
      sources ? t("下载模型", "Download model") : button);
    const promptLoad = !loaded && !disabled ? () => setPromptThread(thread) : null;
    const notice = !loaded && promptThread === thread && h("div", {className:"rk-chat-load-notice", role:"status"},
      !model ? (hostModels?.length === 0
        ? h("a", {href:"#examples/chat/download"}, t("请先下载对话模型。", "Download a chat model to send your message."))
        : t("正在检查可用模型…", "Checking available models…"))
      : sources ? t("请先下载并加载所选模型。", "Download and load the selected model first.")
      : selected.blocked ? t("请在可用设备上加载模型。", "Select an available device to load the model.")
      : h(React.Fragment, null,
          h("span", null, phase === "loading" ? t("正在加载 ", "Loading ") + model.name + "…" :
            t("请先加载 ", "Load ") + model.name + t(" 再发送消息。", " to send your message.")), toggleButton));
    const control = h("span", {className:"rk-chat-controls"},
      h("span", {className:"rk-chat-selectors"},
        select(t("运行设备", "Run on"), options.map(o => [o.id, o.label + (o.blocked && loaded?.option.id !== o.id ?
          (o.items.length ? t(" · 忙碌", " · Busy") : hostModels ? t(" · 无模型", " · No models") : t(" · 检查中…", " · Checking…")) : ""), o.blocked && !o.items.some(m => m.downloads)]), selected?.id, changeDevice),
        select(t("对话模型", "Chat model"), (selected?.items || []).map(m => [m.key, m.name + (m.vision ? t(" · 支持图片", " · Image") : "") + (m.downloads ? t(" · 可下载", " · Download") : "")]), model?.key,
          id => update(id, selected.id)),
        preferences.picker, toggleButton, preferences.control),
      sources && h("span", {className:"rk-chat-info"},
        sources.map(s => s.source).join(" / ") + " · " + (sources[0].size / 1048576).toFixed(1) + " MiB"),
      limits && h("span", {className:"rk-chat-info"},
        t("输入 ≤ ", "Input ≤ ") + (limits.max_input_tokens || limits.input_bytes).toLocaleString("en-US") +
        (limits.max_input_tokens ? " tokens" : t(" 字节", " bytes")) + t(" · 上下文 ", " · Context ") +
        limits.context_tokens.toLocaleString("en-US") + t(" tokens · 输出 ≤ ", " tokens · Output ≤ ") +
        limits.max_output_tokens.toLocaleString("en-US") + " tokens",
        !limits.history && t(" · 历史记录已关闭", " · History off"),
        loaded && t(" · 加载用时 ", " · Loaded in ") + loaded.load_seconds.toFixed(2) + t(" 秒 · 空闲自动卸载时间 ", " s · Idle unload after ") + loaded.idle_seconds / 60 + t(" 分钟", " min")),
      model?.vision && !loaded && h("span", null, t("加载模型后即可上传图片提问。", "Load the model to ask about an image.")),
      loaded && choice.model && preferred !== loaded.key && h("span", {role:"status"},
        t("请先卸载当前模型，再加载所选模型。", "Unload the active model before loading your selection.")),
      problem && h("span", {role:"alert"}, problem));
    const imageControl = loaded?.vision && h("div", {className:"rk-chat-photo"},
      h("input", {hidden:true, ref:upload, type:"file", accept:imageAccept,
        onChange:e => { const file = e.target.files[0]; e.target.value = ""; attach(file); },
        "aria-label":t("对话图片", "Chat image"), disabled}),
      image && !sent && h("img", {src:image.preview, alt:image.name}),
      h("button", {type:"button", className:"rk-image-button secondary", disabled,
        onClick:() => upload.current.click()}, phase === "encoding" ? t("正在处理图片…", "Processing image…") :
          image ? t("更换图片", "Change image") : t("上传图片", "Upload image")),
      h("span", {title:image?.name}, image ? image.name : t("JPEG、PNG 或 WebP", "JPEG, PNG or WebP")));
    // Only carry forward turns that refer to the active picture.
    const history = turns => {
      const recent = turns.slice(limits?.history === false ? -1 : -12);
      const boundary = recent.findLastIndex(turn => turn.imageId !== (image?.id || undefined));
      return recent.slice(boundary + 1);
    };
    async function read(response) {
      let latest = "", frame = 0;
      try {
        return await readStream(response, text => {
          latest = text;
          if (!frame) frame = requestAnimationFrame(() => {
            setPartial(latest);
            frame = 0;
          });
        });
      } finally {
        cancelAnimationFrame(frame);
        setPartial("");
      }
    }
    const live = (conversation, active) => active && partial ? {...conversation, messages:[
      ...conversation.messages, {id:"live", role:"assistant", model:model.name, content:partial}
    ]} : conversation;
    return {name:model?.name, key:model?.key || "select", control, promptLoad, notice, deviceLabel:selected?.label, read, live,
      meter:{input_bytes:limits?.input_bytes || 1024, max_input_tokens:limits?.max_input_tokens,
        token:loaded?.token, busy:disabled},
      images:loaded?.vision ? {control:imageControl, accept:imageAccept, matches:isImage, attach, disabled,
        title:t("添加 JPEG、PNG、WebP 图片或文本文件", "Attach a JPEG, PNG, WebP or text file"),
        label:phase === "encoding" ? t("正在处理图片…", "Processing image…") : t("图片或文本", "Image or text")} : null,
      status:{...service, ready:!!loaded && !phase && (!loaded.vision || !!image),
        state:phase === "encoding" ? "loaded" : phase || (busy ? "generating" : loaded ? "loaded" : "standby"), output:undefined},
      photo:image ? {imageId:image.id, ...(!sent && {photoName:image.name, [thumbnail]:image.preview})} : {}, history,
      headers:{"X-Chat-Session":loaded?.token || ""}, placement:image ? {image_id:image.id} : {}};
  }

  const samples = {
    vision: "Describe this picture in one sentence.",
    grounding: "coffee cup",
    translate: "Good morning. The train leaves in ten minutes.",
    embedding: "The café serves fresh coffee each morning.",
    rerank: "What is the capital of France?",
    intent: "I was charged twice for one order."
  };
  function encode(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  async function imageData(file, withPreview = false, maxSide = 1440) {
    const img = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    let preview;
    if (withPreview) {
      const thumb = document.createElement("canvas");
      const ratio = Math.min(1, 420 / Math.max(img.width, img.height));
      thumb.width = Math.max(1, Math.round(img.width * ratio));
      thumb.height = Math.max(1, Math.round(img.height * ratio));
      thumb.getContext("2d").drawImage(img, 0, 0, thumb.width, thumb.height);
      preview = thumb.toDataURL("image/jpeg", .8);
    }
    img.close();
    const media = await encode(await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .94)));
    return withPreview ? {media, preview} : media;
  }
  async function audioData(file) {
    const ctx = new OfflineAudioContext(1, 16000, 16000);
    const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    const channel = decoded.getChannelData(0);
    const pcm = Int16Array.from(channel.subarray(0, 12 * 16000), v => Math.min(32767, Math.max(-32768, v * 32768)));
    return encode(new Blob([pcm]));
  }
  async function drawBoxes(preview, output, boxes, label) {
    await preview.decode();
    const canvas = document.createElement("canvas");
    const w = canvas.width = preview.naturalWidth, h = canvas.height = preview.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(preview, 0, 0);
    const size = Math.max(14, Math.round(w / 42));
    ctx.lineWidth = Math.max(2, size / 6);
    ctx.font = "bold " + size + "px sans-serif";
    for (const box of boxes) {
      const [x, y, right, bottom] = box.map((value,i) => value * (i % 2 ? h : w) / 1000);
      ctx.strokeStyle = ctx.fillStyle = "#00e6a1";
      ctx.strokeRect(x, y, right - x, bottom - y);
      const width = Math.min(w, ctx.measureText(label).width + 12);
      const left = Math.min(x, w - width), top = Math.max(0, y - size - 8);
      ctx.fillRect(left, top, width, size + 8);
      ctx.fillStyle = "#05251e";
      ctx.fillText(label, left + 6, top + size, width - 12);
    }
    output.src = canvas.toDataURL("image/jpeg", .94);
    output.hidden = false;
  }
  function mount(host, row, signal, guideURL) {
    const task = row.task, photo = row.category === "Vision", audio = task === "asr";
    const page = document.createElement("div");
    page.className = "rk-example";
    page.innerHTML = '<div class="rk-row"><a class="muted"></a><a class="rk-guide"></a></div><h1></h1><p class="muted"></p>' +
      '<form><div class="card"><div class="rk-picks"><label>Model<select name="model"></select></label>' +
      '<label>RK1820 placement<select name="placement"></select></label></div>' +
      '<div class="rk-source"><img alt="Input"><audio controls preload="metadata"></audio>' +
      '<input name="upload" type="file"><button type="button" class="btn">Use sample</button><small></small></div>' +
      '<label>Target language<select name="language"></select></label>' +
      '<label><span>Text</span><textarea name="prompt" rows="4"></textarea></label>' +
      '<label>Passage<textarea name="passage" rows="3">The capital of France is Paris.</textarea></label>' +
      '<div class="rk-row"><button class="btn primary" disabled></button><span role="status"></span></div></div>' +
      '<section class="card"><h2></h2><p class="muted"></p><img alt="Model output" hidden><pre></pre>' +
      '<a class="btn" hidden>Download vector</a></section></form>';
    const $ = s => page.querySelector(s);
    const form = $("form"), fields = form.elements;
    const {model, placement, prompt, upload, language, passage} = fields;
    const status = $('[role="status"]'), submit = $(".primary"), result = $("pre");
    const preview = photo ? $("img") : $("audio"), output = $("section img"), save = $("section a");
    const hint = $("section p");
    $("a").href = "#examples/" + row.category.toLowerCase();
    $(".rk-guide").href = guideURL;
    $(".rk-source").hidden = !photo && !audio;
    $("img").hidden = !photo;
    $("audio").hidden = !audio;
    upload.accept = photo ? "image/jpeg,image/png,image/webp" : "audio/*";
    if (photo) {
      if (!samples[task]) $(".rk-picks").after($(".rk-row"));
      enableZoom(preview, signal);
      enableZoom(output, signal);
    }
    const sample = photo ? "/assets/demos/" + row.sample.file : "/api/rk1820/audio";
    if (audio || photo) preview.src = sample;
    language.parentElement.hidden = task !== "translate";
    for (const name of ["Chinese", "English", "German", "French", "Spanish", "Japanese"]) language.add(new Option(name, name));
    prompt.parentElement.hidden = !samples[task];
    if (task === "grounding") prompt.rows = 2;
    prompt.value = samples[task] || "";
    passage.parentElement.hidden = task !== "rerank";
    addModelOptions(model, row, signal);
    let src, download, data, timer, busy = false, token;
    const clear = () => {
      if (download) URL.revokeObjectURL(download);
      save.hidden = output.hidden = true;
      hint.hidden = false;
      result.textContent = "";
      result.hidden = true;
    };
    clear();
    function changeFile() {
      if (src) URL.revokeObjectURL(src);
      const file = upload.files[0];
      src = file && URL.createObjectURL(file);
      preview.src = src || sample;
      clear();
    }
    upload.onchange = changeFile;
    $(".rk-source button").onclick = () => { upload.value = ""; changeFile(); };
    function configure(reset) {
      if (!data || busy) return;
      const devices = data.devices;
      const get = name => data.models.find(m => m.model === name);
      for (const option of model.options) {
        if (option.parentElement !== model) continue;
        const counts = get(option.value)?.cards || [];
        option.disabled = !counts.some(n => n <= devices.length);
      }
      const choice = configurePlacement(placement, devices, get(model.value)?.cards || [], reset);
      submit.disabled = !choice || choice[2];
      status.textContent = submit.disabled ? t("请选择可用卡位。", "Select an available placement.") :
        freeLabel(devices);
    }
    async function refresh() {
      try {
        data = await cardApi("", null, signal);
        configure(false);
      } catch {
        submit.disabled = true;
        status.textContent = t("无法读取设备状态。", "Cannot read device status.");
      } finally {
        if (!signal.aborted) timer = setTimeout(refresh, 2500);
      }
    }
    model.onchange = () => { clear(); configure(true); };
    placement.onchange = () => configure(false);
    const cancel = () => token && cardApi("/cancel", {token}).catch(() => {});
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      cancel();
      if (src) URL.revokeObjectURL(src);
      if (download) URL.revokeObjectURL(download);
      if (audio) preview.pause();
    }, {once:true});
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy || submit.disabled) return;
      busy = true;
      clear();
      for (const control of fields) control.disabled = true;
      status.textContent = t("运行中…", "Running…");
      result.hidden = false;
      hint.hidden = true;
      result.textContent = t("正在加载模型并推理…", "Loading model and running inference…");
      try {
        let input = prompt.value.trim();
        if (samples[task] && !input) throw Error(t("请先输入文本。", "Enter text to run this example."));
        if (task === "translate") input = "Translate into " + language.value + ": " + input;
        if (task === "rerank") input = input.replace(/\s+/g," ") + "\n" + passage.value;
        const body = newRun(model.value, input, placement.value);
        const file = upload.files[0];
        if (file) {
          if (file.size > 25 * 1024 * 1024) throw Error(t("请选择小于 25 MiB 的文件。", "Select a file under 25 MiB."));
          body.media = await (photo ? imageData(file) : audioData(file));
        } else if (photo && task !== "ocr") body.image = row.sample.file;
        if (signal.aborted) return;
        token = body.token;
        const locate = task === "grounding";
        const value = await cardApi(locate ? "/grounding" : "/run", body, signal);
        let text = value.text;
        if (locate) {
          await drawBoxes(preview, output, value.boxes, input);
          text = value.boxes.length ? input + " × " + value.boxes.length : t("未找到目标。", "No matching objects.");
        }
        result.textContent = value.model + " · " + cardResult(value, data.devices) + "\n\n" + text;
        if (value.png) {
          output.src = "data:image/png;base64," + value.png;
          output.hidden = false;
        }
        if (value.embedding) {
          result.textContent += "\n[" + value.embedding.slice(0, 12).map(x => x.toFixed(5)).join(", ") + ", …]";
          download = URL.createObjectURL(new Blob([JSON.stringify(value.embedding)], {type:"application/json"}));
          save.href = download;
          save.download = value.model + ".json";
          save.hidden = false;
        }
      } catch (error) {
        result.textContent = error.message || t("无法处理该输入。", "Unable to process this input.");
      } finally {
        token = null;
        busy = false;
        for (const control of fields) control.disabled = false;
        configure(false);
      }
    };
    localize(signal, () => {
      const copy = describe(row);
      $("a").textContent = "← " + t(categories[row.category], row.category + " applications");
      $(".rk-guide").textContent = t("使用文档","Guide");
      $("h1").textContent = copy.title;
      $("p").textContent = copy.description;
      submit.textContent = copy.action;
      const languages = ["中文","英语","德语","法语","西班牙语","日语"];
      [...language.options].forEach((opt, i) => { opt.textContent = t(languages[i], opt.value); });
      model.parentElement.firstChild.textContent = t("模型","Model");
      placement.parentElement.firstChild.textContent = t("RK1820 卡位","RK1820 placement");
      language.parentElement.firstChild.textContent = t("目标语言","Target language");
      passage.parentElement.firstChild.textContent = t("候选段落","Passage");
      prompt.parentElement.firstChild.textContent = task === "vision" ? t("问题","Question") :
        task === "grounding" ? t("目标描述", "Object description") :
        task === "rerank" ? t("查询","Query") : t("文本","Text");
      $("small").textContent = audio ? t("仅转写前 12 秒，流式模型会分块处理。","Only the first 12 seconds are transcribed. Streaming models process the clip in chunks.") : "";
      $("img").alt = t("放大输入图片","Enlarge input image");
      output.alt = t("放大结果图片","Enlarge result image");
      $(".rk-source button").textContent = t("使用样例","Use sample");
      $("h2").textContent = t("推理结果","Result");
      hint.textContent = t("运行模型后，结果将显示在这里。","Run the model to see the result.");
      save.textContent = t("下载向量","Download vector");
      configure(false);
    });
    host.replaceChildren(page);
    refresh();
  }
  const t = (zh, en) => window.sdkLocale?.t(zh, en) ?? en;
  const cardName = i => t("卡 ", "Card ") + i;
  const stateLabel = name => t(({Free:"空闲", Running:"运行中", Busy:"忙碌", Stopping:"停止中", Offline:"离线"})[name] || name, name);
  const freeLabel = list => {
    const available = list.filter(free).length;
    return t("空闲卡 " + available + " / " + list.length, available + " of " + list.length + " cards free");
  };
  const categories = {Vision:"视觉应用", Audio:"音频应用", Language:"语言应用"};
  const tasks = {
    video:["多路视频目标检测","选择最多四路样例或 RTSP 视频。每路由指定卡持续检测行人。","开始预览"],
    grounding:["开放词汇目标检测","选择图片并描述要查找的目标。","定位目标"],
    classify:["图像分类","查看图片最可能所属的五个 ImageNet 类别。","识别类别"],
    detect:["图片目标检测","识别图片中的物体并标注检测框。","检测目标"],
    segment:["实例分割","用不同颜色标出图片中的各个目标。","分割图片"],
    pose:["多人姿态估计","标注图片中每个人的人体关键点。","估计姿态"],
    vision:["图片问答","选择样例或上传图片，输入与图片有关的问题。","提问"],
    ocr:["文字识别","读取文档或截图中的印刷文字。","识别文字"],
    asr:["语音识别","选择流式或离线模型转写一段音频。","转写音频"],
    translate:["短句翻译","选择目标语言，翻译一段短文本。","翻译"],
    embedding:["智能搜索","用自然语言搜索文档，选择 GME 还可以搜图片。","搜索"],
    rerank:["文本重排","计算段落与问题的相关程度。","计算得分"],
    intent:["文本分类","根据主题对客服请求进行分类。","分类"]
  };
  function describe(row) {
    if (row.id === "video") return {title:t(tasks.video[0], row.title),
      description:t(tasks.video[1], "Detect people on up to four sample or RTSP streams. Each input runs on one selected card.")};
    if (row.id === "pose") return {title:t(tasks.pose[0], row.title),
      description:t("从视频或照片中估计每个人的 17 个人体关键点。", "Estimate 17 body keypoints per person in a video or photo.")};
    const [title, description, action] = tasks[row.task] || [row.title, row.description, row.action];
    return {title:t(title, row.title), description:t(description, row.description), action:t(action, row.action)};
  }
  function localize(signal, update) {
    update();
    signal.addEventListener("abort", window.sdkLocale.subscribe(update), {once:true});
  }
  function targetFor(item, path, hash) {
    const params = new URLSearchParams(hash.split("?")[1]);
    const device = params.get("device");
    if (path.split("/")[1] !== item.id) return "rk1820";
    if (Object.hasOwn(item.targets, device)) return device;
    if (params.has("rk1820")) return "rk1820";
    if (path.split("/")[2] || params.has("model")) return "rk3588";
    return item.targets.rk1820.mode === "download" ? "rk3588" : "rk1820";
  }
  function availability(row) {
    if (row.mode === "download" || row.missing) return t("需下载", "Download required");
    return t("已就绪", "Ready");
  }
  function summary(item) {
    return Object.entries(item.targets).map(([key, row]) => key.toUpperCase() + " " + availability(row)).join("  ·  ");
  }
  function addModelOptions(select, row, signal) {
    for (const name of row.choices) select.add(new Option(name, name));
    const requested = query().get("rk1820");
    if (row.choices.includes(requested)) select.value = requested;
    const online = row.models?.filter(m => m.downloads) || [];
    if (!online.length) return;
    const group = document.createElement("optgroup");
    localize(signal, () => { group.label = t("可下载", "Available to download"); });
    for (const item of online) group.append(new Option(item.name, item.id));
    select.append(group);
    let active = select.value;
    select.addEventListener("change", event => {
      const item = online.find(m => m.id === select.value);
      if (!item) { active = select.value; return; }
      select.value = active;
      event.stopImmediatePropagation();
      window.appChoices.download(item, row);
    }, {signal});
  }
  function devicePicker(row, host, signal) {
    const model = document.createElement("select"), placement = document.createElement("select");
    host.className = "rk-video-controls";
    host.append(model, placement);
    model.name = "model";
    placement.name = "placement";
    addModelOptions(model, row, signal);
    let devices = [], timer, running = false, assigned = [];
    const update = () => {
      model.setAttribute("aria-label", t("模型", "Model"));
      placement.setAttribute("aria-label", t("RK1820 卡位", "RK1820 placement"));
      if (!running) {
        configurePlacement(placement, devices, row.task === "video" ? [1, 2] : [1], false);
      }
      if (assigned.length && placement.selectedOptions[0]) {
        placement.selectedOptions[0].disabled = false;
        placement.selectedOptions[0].textContent = assigned.map(bus => {
          const i = devices.findIndex(d => d.bus === bus);
          return i < 0 ? bus : cardName(i);
        }).join(" + ") + " · " + stateLabel("Running");
        delete placement.dataset.options;
      }
    };
    async function refresh() {
      try {
        devices = (await cardApi("", null, signal)).devices;
        update();
      } catch {
        devices = [];
        update();
      } finally {
        if (!signal.aborted) timer = setTimeout(refresh, 2500);
      }
    }
    localize(signal, update);
    refresh();
    signal.addEventListener("abort", () => clearTimeout(timer), {once:true});
    return {
      model, placement,
      set assigned(buses) {
        assigned = buses;
        update();
      },
      set disabled(value) {
        running = model.disabled = placement.disabled = value;
        if (!running) {
          assigned = [];
          update();
        }
      },
      accelerator(inputs) {
        const option = placement.selectedOptions[0];
        if (!option || option.disabled) throw Error("Select an available RK1820 card.");
        const {cards, devices} = newRun(model.value, "", placement.value);
        if ((cards || devices.length) > inputs) {
          throw Error("Select one card for a single video input.");
        }
        return {model:model.value, cards, devices};
      },
      cardLabel(bus) {
        const index = devices.findIndex(d => d.bus === bus);
        return index >= 0 ? cardName(index) : "";
      }
    };
  }
  function selector(item, selected, signal) {
    const section = document.createElement("section");
    section.className = "rk-device-choice";
    const nav = document.createElement("nav"), caption = document.createElement("span");
    nav.append(caption);
    section.append(nav);
    const labels = [];
    for (const [device, row] of Object.entries(item.targets)) {
      const link = document.createElement("a"), detail = document.createElement("small");
      const photo = item.id === "pose" && location.hash.split("?")[0].endsWith("/photo");
      link.href = "#examples/" + item.id + (photo ? "/photo" : "") + "?device=" + device;
      link.dataset.device = device;
      link.append(device.toUpperCase(), detail);
      if (selected === device) link.setAttribute("aria-current", "page");
      labels.push(() => {
        let input = "";
        if (item.id === "pose") input = row.rtsp ? t("图片、视频、RTSP", "Image, video, RTSP") : t("仅图片", "Images only");
        if (item.id === "video") input = t("最多 4 路 RTSP", "Up to 4 RTSP inputs");
        if (item.id === "asr") input = device === "rk3588" ? t("音频、RTSP", "Audio, RTSP") : t("前 12 秒", "First 12 s");
        detail.textContent = [availability(row), input].filter(Boolean).join(" · ");
      });
      nav.append(link);
    }
    localize(signal, () => {
      caption.textContent = t("运行设备", "Run on");
      nav.setAttribute("aria-label", caption.textContent);
      labels.forEach(update => update());
    });
    return section;
  }
  function enableZoom(img, signal) {
    img.tabIndex = 0;
    img.setAttribute("role", "button");
    img.onclick = () => {
      if (!img.naturalWidth) return;
      const popup = document.createElement("dialog"), full = new Image();
      popup.className = "rk-zoom";
      full.src = img.src;
      full.alt = img.alt;
      popup.append(full);
      popup.onclick = () => popup.close();
      const close = () => popup.close();
      signal.addEventListener("abort", close, {once:true});
      popup.onclose = () => { signal.removeEventListener("abort", close); popup.remove(); };
      document.body.append(popup);
      popup.showModal();
    };
    img.onkeydown = event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); img.click(); }
    };
  }
  return {useChat, mount, placements, speed, messagePhoto, selector, devicePicker, imageData,
          free, options, configurePlacement, newRun, cardApi, cardResult,
          describe, targetFor, summary, cardName, stateLabel, freeLabel};
})();
