(() => {
  const key = "blade3.preferences.v1";
  const legacySidebarKey = "blade3.sidebar.collapsed";
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  const choices = {
    language: ["en", "zh"],
    theme: ["mixtile", "light", "dark", "system"],
    density: ["comfortable", "compact"],
    sidebar: ["auto", "visible", "hidden"],
    startup: ["overview", "device", "tasks", "models", "downloads", "convert", "Vision", "Audio", "Language", "chat", "sdk", "docs", "api", "benchmark"],
    refresh: ["1", "2", "5"],
    range: ["60", "30", "15"],
    temperature: ["celsius", "fahrenheit"],
    showCores: [true, false],
    showServices: [true, false],
  };
  const defaults = Object.freeze(Object.fromEntries(
    Object.entries(choices).map(([name, allowed]) => [name, allowed[0]])
  ));
  const listeners = new Set();

  function normalize(input) {
    return Object.freeze(Object.fromEntries(Object.entries(choices).map(([name, allowed]) => [
      name, allowed.includes(input?.[name]) ? input[name] : defaults[name],
    ])));
  }

  function load() {
    try {
      const saved = localStorage.getItem(key);
      const oldLanguage = localStorage.getItem("ai-docs-language") === "zh" ? "zh" : "en";
      if (saved !== null) return normalize({language:oldLanguage, ...JSON.parse(saved)});
      const legacy = localStorage.getItem(legacySidebarKey);
      if (legacy === "true" || legacy === "false") {
        return normalize({ language:oldLanguage, sidebar: legacy === "true" ? "hidden" : "visible" });
      }
      return normalize({language:oldLanguage});
    } catch {}
    return defaults;
  }

  let state = load();

  function applyAppearance() {
    const root = document.documentElement;
    root.lang = state.language === "en" ? "en" : "zh-CN";
    root.dataset.theme = state.theme === "system" ? (systemTheme.matches ? "dark" : "light") : state.theme;
    root.dataset.density = state.density;
    root.dataset.showCores = String(state.showCores);
    root.dataset.showServices = String(state.showServices);
  }

  function update(next) {
    const previous = state;
    state = next;
    applyAppearance();
    if (Object.keys(choices).some(name => previous[name] !== state[name])) {
      // A failing view must not prevent the rest of the UI from switching language.
      for (const listener of listeners) {
        try { listener(state, previous); }
        catch (error) { window.reportError ? window.reportError(error) : console.error(error); }
      }
    }
  }

  function write(next) {
    let saved = false;
    try {
      localStorage.setItem(key, JSON.stringify(next));
      saved = true;
    } catch {}
    update(next);
    return saved;
  }

  window.bladePreferences = {
    get: () => state,
    set: (name, value) => write(normalize({ ...state, [name]: value })),
    reset: () => write(defaults),
    subscribe: listener => listeners.add(listener),
  };
  window.sdkLocale = Object.freeze({
    get: () => state.language,
    set: language => window.bladePreferences.set("language", language),
    t: (zh,en) => state.language === "en" ? en : zh,
    subscribe(fn) {
      const listener = (next, previous) => {
        if (next.language !== previous.language) fn(next.language, previous.language);
      };
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });

  systemTheme.addEventListener("change", applyAppearance);
  window.addEventListener("storage", event => {
    if (event.storageArea === localStorage && (event.key === key || event.key === null)) update(load());
  });
  applyAppearance();
})();
