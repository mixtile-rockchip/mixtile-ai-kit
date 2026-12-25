(() => {
  const page=document.getElementById("settings");
  if(!page || document.getElementById("sdk-updates")) return;
  const {subscribe}=window.sdkLocale;
  const card=document.createElement("section");
  card.id="sdk-updates";
  card.className="card settings-card";
  card.style.cssText="margin-bottom:18px;padding:20px;display:grid;gap:12px";
  card.innerHTML='<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">'+
    '<div style="flex:1;min-width:200px"><h2 style="margin:0 0 6px"></h2><span class="muted"></span></div>'+
    '<button type="button" class="btn" id="sdk-check"></button><button type="button" class="btn primary" id="sdk-install" hidden></button></div>'+
    '<div role="status" aria-live="polite"></div><div class="muted" id="sdk-notes"></div>'+
    '<small class="muted" id="sdk-checked"></small>';
  page.querySelector(".pagehead").after(card);
  const $=s=>card.querySelector(s), check=$("#sdk-check"), install=$("#sdk-install");
  const api="/api/system-update";
  const labels={
    idle:"Check for updates for this device.",
    checking:"Checking for updates…",
    available:"Update available. This page will reconnect after a brief interruption.",
    current:"You are up to date.",
    downloading:"Downloading and verifying the image…",
    installing:"Installing. This page will reconnect automatically…",
    reconnect:"Waiting for the device to reconnect…",
    installed:"Update complete. The new version is ready.",
    rolled_back:"The new version failed its checks. The previous version was restored.",
    changed:"The published version changed. Check again.",
    failed:"Request failed. Check the release server or device update log.",
    disabled:"Web updates are not enabled on this device.",
    busy:"Another request is in progress.",
    offline:"Device unavailable. Check again shortly."
  };
  let state={},phase="idle",timer=0,job="",since=0,active=false,lastPage=false,epoch=0;
  const busy=()=>["checking","downloading","installing","reconnect"].includes(phase);
  function paint(){
    $("h2").textContent="System Update";
    const current=state.running_version || "Build "+state.running;
    const latest=state.version || "Build "+state.latest;
    const revision=state.revision && state.revision!=="local" ? " · "+state.revision.slice(0,7) : "";
    $(".muted").textContent=state.running?"Current  ·  "+current+revision+
      (state.latest>state.running?"    →    Available  ·  "+latest:""):"";
    check.textContent="Check for updates";
    check.disabled=busy()||phase==="disabled";
    install.textContent="Update now";
    install.hidden=phase!=="available"||!(state.latest>state.running);
    install.style.display=install.hidden?"none":"";
    $('[role="status"]').textContent=labels[phase]||labels.failed;
    $("#sdk-notes").textContent=state.notes && phase==="available"?state.notes:"";
    $("#sdk-notes").hidden=!$("#sdk-notes").textContent;
    $("#sdk-checked").textContent=state.time&&!busy()&&["current","available","installed"].includes(phase)
      ?"Last checked  ·  "+new Date(state.time*1000).toLocaleString():"";
    $("#sdk-checked").hidden=!$("#sdk-checked").textContent;
    card.setAttribute("aria-busy",String(busy()));
  }
  function poll(){clearTimeout(timer);timer=setTimeout(()=>refresh(false),1100)}
  async function refresh(auto){
    const id=++epoch;
    try{
      const r=await fetch(api,{cache:"no-store",signal:AbortSignal.timeout(5500)});
      if(!r.ok)throw Error();
      const data=await r.json();
      if(id!==epoch)return;
      if(job && data.id!==job){
        if(Date.now()-since<20000){poll();return}
        job="";phase="offline";paint();return;
      }
      const previous=state.running;
      state=data;phase=data.enabled?data.stage:"disabled";
      // Keep tracking the same install if the user refreshes during the pull.
      if(phase==="installing" || phase==="downloading")active=true;
      if(busy()){if(!since)since=Date.now();poll()}
      else{
        const done=active && phase==="installed";
        active=false;job="";since=0;
        if(done && (!previous || data.running!==previous || data.running===data.latest)){
          paint();setTimeout(()=>location.reload(),800);return;
        }
        if(auto && data.enabled && ["idle","current","installed","available"].includes(phase)){
          await submit("check");return;
        }
      }
    }catch{
      if(id!==epoch)return;
      if(since && Date.now()-since<240000){phase="reconnect";poll()}
      else{job="";active=false;phase="offline"}
    }
    paint();
  }
  async function submit(action){
    clearTimeout(timer);++epoch;
    active=action==="install";phase=active?"installing":"checking";
    since=Date.now();paint();
    try{
      const body=active?{action,build:state.latest}:{action};
      const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json","X-SDK-Update":"1"},
        body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
      const data=await r.json();
      if(!r.ok){phase=data.error||"failed";active=false;paint();return}
      job=data.id;poll();
    }catch{phase="reconnect";poll();paint()}
  }
  function enter(){
    const visible=location.hash.split("?")[0]==="#settings" || !page.classList.contains("hidden");
    if(visible && !lastPage && !busy())refresh(true);
    lastPage=visible;
  }
  subscribe(paint);check.onclick=()=>submit("check");install.onclick=()=>submit("install");
  new MutationObserver(enter).observe(page,{attributes:true,attributeFilter:["class"]});
  addEventListener("hashchange",enter);
  paint();enter();
})();
