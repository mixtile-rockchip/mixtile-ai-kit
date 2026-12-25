// Keep defaults on the server. Only save explicit overrides for this model.
window.chatSettings = (() => {
  const t = (zh, en) => window.sdkLocale?.t(zh, en) ?? en;
  const storage = "chat-load-settings-v1";
  const contextLabel = n => n % 1024 === 0 ? n / 1024 + "K" : n.toLocaleString("en-US");

  function options(defaults, values) {
    const context = values.context_tokens ?? defaults.context_tokens;
    const output = values.max_output_tokens ?? defaults.max_output_tokens;
    const room = context - output - defaults.reserve;
    const tokens = values.max_input_tokens != null;
    const input = tokens ? values.max_input_tokens : values.input_bytes ?? defaults.input_bytes;
    const standard = context === defaults.context_tokens && output === defaults.max_output_tokens;
    const maxInput = tokens ? room : Math.min(defaults.max_text_bytes,
      Math.max(room, standard ? defaults.input_bytes : 1));
    const valid = defaults.contexts.includes(context) && Number.isInteger(output) && output >= 2 && room > 0 &&
      (!tokens || defaults.token_input) && Number.isInteger(input) && input > 0 && input <= maxInput;
    const settings = {context_tokens:context, max_output_tokens:output, history:values.history ?? true,
      [tokens ? "max_input_tokens" : "input_bytes"]:input};
    return {context, output, room, tokens, input, maxInput, settings, valid};
  }

  function useSettings(React, key, name, defaults, locked) {
    const h = React.createElement;
    const ref = React.useRef(null);
    const [saved, save] = React.useState(() => {
      try { return JSON.parse(localStorage.getItem(storage)) || {}; } catch { return {}; }
    });
    const [draft, edit] = React.useState({});
    if (!defaults || !key) return {};
    const selected = options(defaults, saved[key] || {});
    const settings = selected.valid ? selected.settings : {};
    const current = options(defaults, settings);
    const limits = {...defaults, ...settings, input_bytes:current.tokens ? defaults.max_text_bytes : current.input};
    const form = options(defaults, draft);
    function adjustedSettings(values, update) {
      const next = {...values.settings, ...update};
      if (update.context_tokens && next.max_output_tokens >= update.context_tokens - defaults.reserve)
        next.max_output_tokens = Math.min(defaults.max_output_tokens, update.context_tokens / 2);
      const adjusted = options(defaults, next);
      if (!("max_input_tokens" in update || "input_bytes" in update) && adjusted.maxInput > 0 &&
          adjusted.input > adjusted.maxInput)
        next[values.tokens ? "max_input_tokens" : "input_bytes"] = adjusted.maxInput;
      return next;
    }
    const change = update => edit(adjustedSettings(form, update));
    function persist(values) {
      if (!values.valid || locked) return;
      const next = {...saved, [key]:values.settings};
      if (JSON.stringify(values.settings) === JSON.stringify(options(defaults, {}).settings)) delete next[key];
      save(next);
      try { localStorage.setItem(storage, JSON.stringify(next)); } catch {}
    }
    function apply(e) {
      e.preventDefault();
      if (!form.valid || locked) return;
      persist(form);
      ref.current.close();
    }
    const sizes = defaults.contexts.filter(n => n >= 2048 || n === current.context || n === defaults.context_tokens);
    const label = n => contextLabel(n) + (!defaults.fast_context_tokens ? "" :
      n <= defaults.fast_context_tokens ? t(" · 快速", " · Fast") : t(" · 长上下文", " · Long"));
    const picker = h("select", {className:"app-model-picker", "aria-label":t("上下文长度", "Context window"),
      value:current.context, disabled:locked || sizes.length < 2,
      title:locked ? t("卸载模型后可调整上下文长度。", "Unload the model to change the context window.") : t("上下文长度（tokens）", "Context window in tokens"),
      onChange:e => persist(options(defaults, adjustedSettings(current, {context_tokens:Number(e.target.value)})))},
      sizes.map(n => h("option", {value:n, key:n}, t("上下文 ", "Context ") + label(n))));
    const field = (title, id, value, max) => h("label", null, title, h("input", {
      name:id, type:"number", min:id === "max_output_tokens" ? 2 : 1, max, step:1, required:true,
      value:value || "", onChange:e => change({[id]:Number(e.target.value)})}));
    const control = h(React.Fragment, null,
      h("button", {type:"button", className:"rk-chat-settings secondary", disabled:locked,
        title:locked ? t("卸载模型后可调整设置。", "Unload the model to edit settings.") : t("加载前可调整", "Adjust before loading"),
        onClick:() => { edit(settings); ref.current.showModal(); }}, t("高级设置", "Advanced settings")),
      h("dialog", {ref, className:"rk-chat-dialog", "aria-labelledby":"chat-settings-title"},
        h("form", {onSubmit:apply},
          h("h2", {id:"chat-settings-title"}, t("高级设置", "Advanced settings")),
          h("p", null, name + t(" · 最大上下文 ", " · Max context ") + (defaults.max_context_tokens ?? defaults.context_tokens).toLocaleString("en-US") + " tokens"),
          h("div", {className:"rk-chat-fields"},
            h("label", null, t("上下文（tokens）", "Context (tokens)"), h("select", {name:"context_tokens", value:form.context,
              disabled:defaults.contexts.length === 1, onChange:e => change({context_tokens:Number(e.target.value)})},
              defaults.contexts.map(n => h("option", {value:n, key:n}, label(n))))),
            field(t("最大输出（tokens）", "Max output (tokens)"), "max_output_tokens", form.output, form.context - defaults.reserve - 1),
            h("label", null, t("输入单位", "Input unit"), h("select", {name:"unit", value:form.tokens ? "tokens" : "bytes",
              disabled:!defaults.token_input, onChange:e => {
                const next = {...form.settings};
                delete next.input_bytes;
                delete next.max_input_tokens;
                if (e.target.value === "tokens") next.max_input_tokens = Math.max(1, form.room);
                else next.input_bytes = Math.min(defaults.input_bytes, options(defaults, next).maxInput);
                edit(next);
              }}, h("option", {value:"bytes"}, t("UTF-8 字节", "UTF-8 bytes")), defaults.token_input && h("option", {value:"tokens"}, "Tokens"))),
            field(t("最大输入", "Max input"), form.tokens ? "max_input_tokens" : "input_bytes", form.input, form.maxInput)),
          h("p", {role:"status"}, form.valid ?
            form.room.toLocaleString("en-US") + t(" tokens 可用于消息和历史记录。", " tokens available for the message and history. ") +
            defaults.reserve + t(" tokens 预留给", " reserved for ") + (defaults.reserve > 96 ? t("图片和模板。", "the image and template.") : t("模板。", "the template.")) +
            (form.tokens ? t("加载后开始计算 token，文本上限为 ", " Token counting starts after loading. Text limit ") +
              defaults.max_text_bytes.toLocaleString("en-US") + t(" 字节。", " bytes.") : "") :
            form.room <= 0 || form.output < 2 ? t("请缩小输出上限，为输入预留空间。", "Adjust output to leave room for the prompt.") :
            t("输入上限范围为 1 至 ", "Choose an input limit from 1 to ") + form.maxInput + "."),
          h("label", {className:"rk-chat-history"}, h("input", {name:"history", type:"checkbox",
            checked:form.settings.history, onChange:e => change({history:e.target.checked})}), t("包含对话历史", "Include conversation history")),
          h("footer", null,
            h("button", {type:"button", className:"secondary", onClick:() => edit({})}, t("恢复默认", "Reset defaults")),
            h("button", {type:"button", className:"secondary", onClick:() => ref.current.close()}, t("取消", "Cancel")),
            h("button", {type:"submit", className:"primary", disabled:!form.valid || locked}, t("应用", "Apply"))))));
    return {picker, control, limits, settings};
  }

  function useCount(React, meter, content) {
    const [result, setResult] = React.useState(null);
    const {token, max_input_tokens:limit, input_bytes:bytes, busy} = meter;
    const text = limit && token && !busy && new TextEncoder().encode(content).length <= bytes ? content.trim() : "";
    React.useEffect(() => {
      if (!text) return;
      const controller = new AbortController();
      const timer = setTimeout(async () => {
        try {
          const data = await getData("/api/chat/session", {method:"POST", signal:controller.signal,
            headers:{"Content-Type":"application/json", "X-Chat-Session":token},
            body:JSON.stringify({action:"count", text})});
          setResult({token, text, count:data.tokens});
        } catch {
          if (!controller.signal.aborted) setResult({token, text, error:true});
        }
      }, 220);
      return () => { clearTimeout(timer); controller.abort(); };
    }, [text, token]);
    if (!limit || !token) return {};
    const match = result?.text === text && result?.token === token;
    const count = text ? (match ? result.count : null) : 0;
    const error = match && result.error ? t("无法计算 token 数量，请编辑消息后重试。", "Could not count tokens. Edit the message to retry.") :
      count > limit ? t("消息和附件超出限制", "Message and attachment exceed the limit by ") + (count - limit) + " tokens." : "";
    return {blocked:count == null || !!error, label:(count ?? "…") + " / " + limit + " tokens",
      warning:error && React.createElement("p", {className:"blade-chat-error", role:"status"}, error)};
  }

  return {useSettings, useCount};
})();
