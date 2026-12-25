(() => {
  const shell = document.querySelector(".shell");
  const nav = [...document.querySelectorAll(".nav[data-page]")];
  const button = document.getElementById("sidebar-toggle");
  const exampleCatalog = document.getElementById("example-catalog");
  const preferences = window.bladePreferences;
  const viewport = matchMedia("(max-width: 650px)");
  let collapsed;
  let drawerOpen = false;

  function applySidebar() {
    const choice = preferences.get().sidebar;
    collapsed = viewport.matches ? !drawerOpen : choice === "hidden";
    shell.classList.toggle("sidebar-collapsed", collapsed);
    button.setAttribute("aria-expanded", String(!collapsed));
    button.setAttribute("aria-label", collapsed ? window.sdkLocale.t("显示侧边栏", "Show sidebar") : window.sdkLocale.t("隐藏侧边栏", "Hide sidebar"));
    button.title = button.getAttribute("aria-label");
  }

  function setSidebar(value) {
    if (viewport.matches) {
      drawerOpen = !value;
      applySidebar();
      if (drawerOpen) document.querySelector(".side .active")?.focus({preventScroll:true});
      else button.focus({preventScroll:true});
    } else preferences.set("sidebar", value ? "hidden" : "visible");
  }

  function route() {
    const [requested, example] = location.hash.slice(1).split("?")[0].split("/");
    const native = { chat: "chat" };
    if (requested === "examples" && !location.hash.endsWith("/download") && Object.hasOwn(native, example)) return native[example];
    const aliases = { dashboard: "overview", catalog: "models", analyzer: "convert" };
    const id = aliases[requested] || requested || preferences.get().startup;
    return id === "chat" || nav.some(link => link.dataset.page === id) ? id : "overview";
  }

  function exampleCategory() {
    const hash = location.hash.split("?")[0];
    const landing = nav.find(link => link.dataset.category && link.hash === hash);
    if (landing) return landing.dataset.category;
    if (exampleCatalog?.dataset.categoryHash === location.hash) return exampleCatalog.dataset.category;
    if (!hash || hash === "#examples") return "Vision";
  }

  function markNavigation(current) {
    const section = current === "chat" ? "examples" : current;
    const group = current === "chat" ? "Language" : exampleCategory();
    for (const link of nav) {
      const active = link.dataset.page === section && (!link.dataset.category || link.dataset.category === group);
      link.classList.toggle("active", active);
      if (active) {
        link.setAttribute("aria-current", "page");
        document.getElementById("crumb").textContent = link.querySelector(".nav-label").textContent;
        document.title = link.querySelector(".nav-label").textContent + " · Mixtile AI Kit";
      } else {
        link.removeAttribute("aria-current");
      }
    }
  }

  document.addEventListener("examples-category", () => markNavigation(route()));
  window.sdkLocale.subscribe(() => markNavigation(route()));

  function showPage() {
    const path = location.hash.split("?")[0];
    if (path === "#downloads" || (!path && preferences.get().startup === "downloads")) {
      location.replace("#models" + location.hash.slice("#downloads".length));
      return;
    }
    if (path === "#examples" || path === "#examples/" || path === "#benchmark") {
      const next = path === "#benchmark" ? "#tasks" : nav.find(link => link.dataset.category && !link.hidden)?.hash || "#examples/vision";
      location.replace(next + location.hash.slice(path.length));
      return;
    }
    if (!path) {
      const startup = preferences.get().startup;
      const category = nav.find(link => link.dataset.category === startup);
      if (category) { location.replace(category.hash); return; }
      if (startup === "benchmark") { location.replace("#tasks"); return; }
    }
    if (path === "#vision" || path === "#examples/vision-demo" || (!path && preferences.get().startup === "vision")) {
      location.replace("#examples/image-detection");
      return;
    }
    const current = route();
    if (window.scrollY && (current === "examples" || current !== document.documentElement.dataset.page)) window.scrollTo(0,0);
    document.documentElement.dataset.page = current;
    document.querySelectorAll(".page").forEach(page => page.classList.toggle("hidden", page.id !== current));
    markNavigation(current);
    const init = {
      device: window.loadDeviceDetails,
      tasks: window.initTaskCenter,
      models: window.loadModelHub,
      chat: window.initLlmChat,
      docs: window.initDocsCenter,
      sdk: window.initDeveloperReleases,
      convert: window.initModelConverter,
      api: window.initApiCenter,
    }[current];
    if (current === "device") window.initSdkPanel?.();
    if (init) Promise.resolve().then(init).catch(error => console.error(error));
  }

  button.addEventListener("click", () => setSidebar(!collapsed));
  document.querySelector("#nav-shade").addEventListener("click", () => setSidebar(true));
  nav.forEach(link => link.addEventListener("click", () => {
    if (viewport.matches) setSidebar(true);
  }));
  preferences.subscribe((next, previous) => {
    if (next.sidebar !== previous.sidebar) drawerOpen = next.sidebar === "visible";
    applySidebar();
  });
  viewport.addEventListener("change", () => { drawerOpen = false; applySidebar(); });
  window.addEventListener("hashchange", showPage);
  window.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b" &&
        !event.altKey && !event.shiftKey && !event.isComposing &&
        !document.querySelector("dialog[open]") && !event.target.closest?.("input,textarea,select,[contenteditable]")) {
      event.preventDefault();
      setSidebar(!collapsed);
    }
    if (event.key === "Escape" && viewport.matches && !collapsed && !document.querySelector("dialog[open]")) setSidebar(true);
  });
  window.go = page => { location.hash = page; };
  applySidebar();
  showPage();
})();
