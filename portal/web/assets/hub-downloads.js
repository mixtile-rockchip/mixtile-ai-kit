(() => {
  const msg = {
    conversion:["设备转换失败，请检查可用内存。","Conversion failed. Check available memory."],
    offline:["离线模式下无法访问在线仓库。","Repositories are unavailable in offline mode."],
    space:["空间不足，请清理磁盘后重试。","Not enough space. Free up storage and retry."],
    expired:["文件清单已过期，请刷新。","The file list expired. Refresh to continue."],
    busy:["设备正在下载，请等待当前任务完成。","The device is busy. Wait for the current download."],
    integrity:["文件不完整或摘要不匹配，已丢弃该文件。","File incomplete or checksum mismatch. The file was discarded."],
    rate:["源站请求受限，请稍后重试。","Rate limited by the provider. Try again later."],
    storage:["无法写入模型库，请检查磁盘和权限。","Cannot write to Model Hub. Check storage and permissions."],
    restricted:["仓库限制访问，仅支持公开文件。","Access restricted. Only public files are supported."],
    redirect:["来源重定向到了未受信任的域名。","Blocked a redirect to an untrusted domain."],
    unavailable:["设备无法读取仓库，请检查网络或稍后重试。","Repository unavailable. Check device connectivity or retry later."],
    incomplete:["来源缺少可校验的模型或配套文件，请切换来源。","Missing verified model or companion files. Try another source."],
    queued:["排队中","Queued"], downloading:["正在下载","Downloading"], importing:["正在导入","Importing"],
    cancelling:["正在取消","Cancelling"], cancelled:["已取消","Cancelled"], failed:["下载失败","Download failed"],
    done:["已自动导入模型库","Imported into Model Hub"],
  };
  const active=j=>["queued","downloading","importing","cancelling"].includes(j?.state);
  const source=val=>val==="mirror"?"Hugging Face · hf-mirror.com":val;
  const usesHuggingFace=item=>item.source==="Hugging Face";
  const el=(tag,cls,copy)=>{
    const n=document.createElement(tag);
    n.className=cls;
    if(copy)workspaceLabel(n,copy);
    return n;
  };
  const api=(action,body)=>getData("/api/hub/"+action,body?{method:"POST",
    headers:{"Content-Type":"application/json","X-Hub-Request":"1",...modelNetworkHeaders(action==="start")},body:JSON.stringify(body)}:undefined);
  const errorText=e=>msg[e.message]||msg.unavailable;
  const dlg=el("dialog","hub-dialog");
  dlg.setAttribute("aria-labelledby","hub-name");
  document.body.append(dlg);
  const card=$("hub-status");
  const sessionKey="mixtile.hub.task";
  function lastJob(id){
    try{
      if(id!==undefined)sessionStorage.setItem(sessionKey,id);
      return sessionStorage.getItem(sessionKey);
    }catch{return null}
  }
  let serial=0,watch=false,job={},timer,request=0,hidden="",finished="";
  dlg.onclose=()=>{serial++;watch=false;dlg.replaceChildren()};
  const close=()=>dlg.close();
  function header(repo,caption,working=false){
    const head=el("div","hub-head");
    const name=el("h2","",repo);
    name.id="hub-name";
    const box=el("div","hub-title");
    box.append(el("small","",caption),name);
    head.append(box,modelButton(working?["后台下载","Run in background"]:["关闭","Close"],close));
    return head;
  }
  function show(j){
    const running=active(j);
    const wrap=el("div","hub-progress");
    const row=el("div","hub-row");
    const pct=j.state==="done"?100:Math.min(99.9,Math.floor(1000*j.done/j.total)/10);
    row.append(el("strong",j.state==="failed"?"hub-error":"",j.state==="importing" && j.preparing==="compile" ? ["正在转换为 RKNN","Converting to RKNN"] : msg[j.state]),el("b","",pct+"%"));
    const progress=el("progress",""); progress.max=j.total;progress.value=j.done;
    const path=el("div","hub-path",j.path);
    const details=el("div","hub-row hub-muted");
    details.append(el("span","",bytes(j.done)+" / "+bytes(j.total)),
      el("span","",[j.results.length+" / "+j.count+" 个文件已入库",j.results.length+" / "+j.count+" files imported"]));
    wrap.append(row,path,progress,details);
    if(running && j.retry_after)wrap.append(el("small","hub-muted","Rate limited. Retrying after "+j.retry_after+" s."));
    if(j.attempt>1)wrap.append(el("small","hub-muted",["第 "+j.attempt+" 次尝试 · 续传位置 "+bytes(j.resume),"Attempt "+j.attempt+" · Resume offset "+bytes(j.resume)]));
    if(j.state==="failed")wrap.append(el("p","hub-error",msg[j.error]||msg.unavailable));
    const buttons=el("div","hub-buttons");
    if(running){
      const stop=modelButton(["取消下载","Cancel download"],async()=>{
        try{render(await api("cancel",{id:j.id}))}catch{refresh()}
      });
      stop.disabled=j.state==="cancelling"||j.state==="importing";
      buttons.append(stop);
    }else{
      if(j.results.length){
        if(j.state==="done" && j.installed_folder){
          const run=modelButton(["Open example","Open example"],()=>{close();window.openRK1820(run.dataset.model)});
          run.dataset.rkFolder=j.installed_folder;
          run.hidden=true;
          window.bindRK1820?.(run);
          buttons.append(run);
        }else if(j.state==="done"){
          const slot=el("div","hub-saved",["正在查找兼容示例…","Checking compatible examples…"]);
          slot.dataset.hubUsage=j.key;
          const entry=usage.get(j.key);
          if(entry?.complete)slot.replaceChildren(useDownload(entry,close));
          wrap.append(slot);
        }
        const link=j.installed_folder ? modelLink(["模型库","Model Hub"],"#models") :
          modelLink(["打开模型库","Open Model Hub"],"#models");
        link.className="btn";link.onclick=close;buttons.append(link);
      }
      buttons.prepend(modelButton(["收起","Dismiss"],()=>{hidden=j.id;lastJob("");card.hidden=true;close()}));
    }
    wrap.append(buttons);
    return wrap;
  }
  function render(j){
    if(j.retry_after===job.retry_after&&j.attempt===job.attempt&&j.resume===job.resume&&j.id&&j.id===job.id&&j.state===job.state&&j.done===job.done&&j.path===job.path
      &&(!watch||dlg.querySelector("progress")))return;
    const previous=job;
    job=j;
    if(active(j))lastJob(j.id);
    if(!j.id||hidden===j.id||(!active(j)&&previous.id!==j.id&&lastJob()!==j.id)){card.hidden=true;return}
    if(previous.retry_after===j.retry_after&&previous.attempt===j.attempt&&previous.resume===j.resume&&previous.provider===j.provider&&active(j)&&previous.id===j.id&&previous.state===j.state&&previous.path===j.path
      &&previous.results.length===j.results.length&&(!watch||dlg.querySelector("progress"))){
      for(const block of document.querySelectorAll(".hub-progress")){
        block.querySelector("progress").value=j.done;
        block.querySelector("b").textContent=Math.min(99.9,Math.floor(1000*j.done/j.total)/10)+"%";
        block.querySelector(".hub-muted span").textContent=bytes(j.done)+" / "+bytes(j.total);
      }
      return;
    }
    card.hidden=false;
    card.replaceChildren(el("small","hub-muted",source(j.provider)+" · "+(j.name||j.repo)),show(j));
    if(dlg.open&&watch)dlg.replaceChildren(header(j.name||j.repo,source(j.provider),active(j)),show(j));
    if(!active(j)&&finished!==j.id){
      finished=j.id;
      if(j.results.length){
        if(j.state==="done")window.dispatchEvent(new CustomEvent("model-installed",{detail:j.key}));
        loadModelHub();
      }
    }
  }
  async function refresh(){
    const version=++request;
    clearTimeout(timer);
    try{
      const j=await api("status");
      if(version!==request)return;
      render(j);
    }catch{
      if(version===request&&active(job))timer=setTimeout(refresh,2500);
      return;
    }
    if(active(job))timer=setTimeout(refresh,job.total<32*1024*1024 ? 100 : 450);
  }
  let pending=false, usage=new Map();
  function updateUsage(byKey){
    usage=byKey;
    if(job.state!=="done")return;
    for(const slot of document.querySelectorAll("[data-hub-usage]")){
      if(slot.dataset.hubUsage!==job.key)continue;
      const entry=usage.get(job.key);
      slot.replaceChildren(...(entry?.complete?[useDownload(entry,close)]:[]));
    }
  }
  function open(item, choices=null){
    if(dlg.open)return;
    watch=false;
    const name=item.folder&&!item.folder.includes("/") ? item.folder : item.name;
    if(active(job)){
      dlg.replaceChildren();
      dlg.showModal();
      watch=true;
      render(job);
      return;
    }
    if(pending)return;
    const title=el("h2","",["下载到设备？","Download to device?"]);
    title.id="hub-name";
    const details=el("div","hub-title");
    details.append(el("strong","hub-path",name));
    const sources=document.createElement("select");
    sources.className="package-source";
    sources.setAttribute("aria-label","Download source");
    if(choices?.length){
      for(const c of choices)sources.add(new Option(c.source,c.id));
      sources.value=item.id;
      sources.onchange=()=>{
        item=choices[sources.selectedIndex];
        info.textContent=[item.platforms?.join(" / "),item.format,item.tag,item.size&&bytes(item.size),item.source].filter(Boolean).join(" · ");
        mirrorInfo.hidden=!usesHuggingFace(item);
        workspaceLabel(note,description(item));
      };
    }
    const meta=[item.platforms?.join(" / "),item.format,item.tag,item.size&&bytes(item.size),item.source];
    const info=el("div","hub-muted",meta.filter(Boolean).join(" · "));
    const description=item=>item.mode==="compile" ?
      ["下载 ONNX 后将在本机自动转换为 RKNN，首次运行可能需要几分钟。","Downloads ONNX and converts it to RKNN on the device. This can take several minutes."] :
      item.repo || item.recipe ?
      ["设备将联网下载模型及配套文件，并自动导入模型库。","The device will download the model and its companion files, then import them into Model Hub."]:
      ["设备将联网下载 ONNX 文件，导入后可在转换器中使用。","The device will download the ONNX file and import it for conversion."];
    const note=el("div","hub-muted",description(item));
    const buttons=el("div","hub-buttons");
    const cancel=modelButton(["取消","Cancel"],close);
    const confirm=modelButton(["确认下载","Download"],async()=>{
      if(pending)return;
      pending=true;
      const key=++serial;
      const status=el("div","hub-muted",["正在检查模型包和可用空间…","Checking package and free space…"]);
      status.setAttribute("role","status");
      dlg.replaceChildren(header(name,item.source,true),status);
      try{
        const j=await api("start",{key:item.id,mirror:usesHuggingFace(item)});
        watch=key===serial&&dlg.open;
        lastJob(j.id);
        render(j);
        refresh();
      }catch(e){
        if(key===serial&&dlg.open){
          dlg.replaceChildren(header(name,item.source),el("p","hub-error",errorText(e)));
        }else modelMessage("download-status",errorText(e),true);
        refresh();
      }finally{pending=false}
    });
    confirm.classList.add("primary","hub-confirm");
    buttons.append(cancel,confirm);
    dlg.replaceChildren(title,details,info,note);
    if(choices?.length>1)dlg.append(sources);
    const mirrorInfo=el("small","hub-muted",
      ["官方源不可用时将使用 hf-mirror.com。","If unavailable, Hugging Face will use hf-mirror.com."]);
    mirrorInfo.hidden=!usesHuggingFace(item);dlg.append(mirrorInfo);
    dlg.append(buttons);
    dlg.showModal();
  }
  window.hubTransfers={open,refresh,updateUsage,dismiss(){if(!active(job)){hidden=job.id;lastJob("");card.hidden=true;}}};
  if(location.hash.startsWith("#models"))refresh();
})();
