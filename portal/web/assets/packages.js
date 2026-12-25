window.modelPackages = (() => {
  const {t,subscribe}=window.sdkLocale;
  const base="/api/packages";
  const post=(path,body,signal)=>getData(base+"/"+path,{method:"POST",signal,
    headers:{"X-Model-Package":"1","Content-Type":"application/octet-stream"},body});
  const route=pkg=>{
    if(pkg.task!=="chat")return "#examples/package-"+pkg.id;
    return "#chat?"+new URLSearchParams(pkg.target==="RK1820"?{rk1820:pkg.key}:{model:pkg.key,placement:"host"});
  };
  const ui=(tag,text,cls)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text)el.textContent=text;
    return el;
  };

  async function showTemplates(panel){
    const select=ui("select"), files=ui("code"), link=ui("a",t("下载 manifest.json","Download manifest.json"));
    select.setAttribute("aria-label",t("模型包类型","Package type"));
    link.download="manifest.json";
    try{
      const rows=await getData(base+"/templates");
      for(const {target,manifest} of rows){
        const task=manifest.task==="chat"?t("对话","Chat"):t("音轨分离","Audio separation");
        select.add(new Option(task+" · "+target+(target==="RK1820"?t(" 单卡"," single card"):""),target));
      }
      select.value=localTargets.includes("RK3588")?"RK3588":localTargets.includes("RK1820")?"RK1820":"CPU";
      select.onchange=()=>{
        const row=rows[select.selectedIndex];
        files.textContent=["manifest.json",...row.files].join(", ");
        link.href="data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(row.manifest,null,2)+"\n");
      };
      select.onchange();
      panel.append(select,files,link,ui("p",t("修改模板中的名称和 ID，把这些文件直接放在 ZIP 根目录。","Edit the name and ID in the template. Put these files at the root of the ZIP."),"muted"));
    }catch(error){panel.append(ui("p",error.message))}
  }

  document.getElementById("import-package").onclick=()=>{
    const dialog=ui("dialog","","library-files");
    const input=ui("input"), hint=ui("p","","muted");
    input.type="file";
    const raw=localTargets.includes("RK3588");
    input.accept=".zip,application/zip"+(raw?",.rkllm":"");
    input.setAttribute("aria-label",t("模型包","Model package"));
    const submit=modelButton(["导入","Import"],async()=>{
      const f=input.files[0];
      if(!f)return;
      hint.textContent=t("正在导入模型包…","Importing package…");
      input.disabled=true;
      try{
        const pkg=await post(/\.rkllm$/i.test(f.name)?"import?filename="+encodeURIComponent(f.name):"import",f);
        await revealInstalled();
        if(!dialog.open)return;
        const run=modelLink(pkg.task==="chat"?["打开对话","Open chat"]:["运行示例","Run example"],route(pkg));
        run.className="btn primary";
        run.onclick=()=>dialog.close();
        dialog.replaceChildren(ui("h2",t("已导入","Imported")+" · "+pkg.name),
          ui("p",pkg.task==="chat"?t("已加入对话模型列表。打开对话后点击加载模型。","Added to Chat. Open Chat and select Load model."):t("可在模型库或音频应用中再次打开。","Reopen it in Model Hub or Audio."),"muted"),modelActions(cancel,run));
        workspaceLabel(cancel,["完成","Done"]);
      }catch(e){
        input.disabled=false;
        hint.textContent=e.message;
      }
    });
    submit.classList.add("primary");
    submit.disabled=true;
    input.onchange=()=>{
      const f=input.files[0];
      submit.disabled=!f || !(/\.zip$/i.test(f.name)||raw&&/\.rkllm$/i.test(f.name))||!f.size||f.size>3*1024**3;
      hint.textContent=submit.disabled?t("请检查文件类型和大小。","Check the file type and size."):f.name+" · "+bytes(f.size);
    };
    const cancel=modelButton(["取消","Cancel"],()=>dialog.close());
    const panel=ui("details","","package-templates");
    panel.append(ui("summary",t("制作 ZIP 模型包","Create a ZIP package")));
    panel.ontoggle=()=>{if(panel.open){panel.ontoggle=null;showTemplates(panel)}};
    dialog.append(ui("h2",t("导入模型包","Import package")),
      ui("p",raw?t("选择 ZIP 模型包或 RK3588 的 .rkllm 对话模型，最大 3 GiB。","Choose a ZIP package or an RK3588 .rkllm chat model up to 3 GiB."):
        t("选择不超过 3 GiB 的 ZIP 模型包。","Choose a ZIP package up to 3 GiB."),"muted"),
      input,hint,panel,modelActions(cancel,submit));
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  };

  async function mount(host,row,signal){
    const page=ui("div","","audio-package");
    const id=row.package, endpoint=base+"/"+id;
    host.replaceChildren(page);
    const info=(await getData(base,{signal})).find(p=>p.id===id);
    if(!info||signal.aborted)return;
    const $=s=>page.querySelector(s);
    page.innerHTML=`<a href="#examples/audio"></a><h1></h1><p class="muted"></p>
      <div class="package-grid">
        <section class="card"><h2></h2><strong></strong><audio controls preload="metadata"></audio>
          <input type="file" accept=".wav,.mp3,.flac,audio/wav,audio/mpeg,audio/flac" hidden>
          <div class="library-actions"><button class="btn" type="button"></button>
          <button class="btn" type="button"></button></div>
          <small></small>
          <div><button class="btn primary"></button></div><p role="status"></p>
        </section>
        <section class="card"><h2></h2><p class="muted"></p><div class="package-tracks"></div></section>
      </div>`;
    const title=$("h1"),player=$("audio"),input=$("input"),status=$("[role=status]"),tracks=$(".package-tracks");
    const [choose,sample,run]=page.querySelectorAll("button");
    let source,urls=[],running=false,metrics;
    function clear(){
      for(const url of urls)URL.revokeObjectURL(url);
      urls=[];
      tracks.replaceChildren();
      metrics=null;
    }
    function paint(){
      $("a").textContent=t("← 音频应用","← Audio applications");
      title.textContent=info.name;
      $("p").textContent=t("音轨分离","Audio separation")+" · ONNX · CPU · "+info.sample_rate+" Hz";
      $("h2").textContent=t("输入音频","Input audio");
      $("strong").textContent=input.files[0]?.name||t("内置样例","Sample recording");
      choose.textContent=t("上传音频","Upload audio");
      sample.textContent=t("使用样例","Use sample");
      $("small").textContent="WAV / MP3 / FLAC · 32 MiB · "+t("仅处理前 "+info.seconds+" 秒","First "+info.seconds+" seconds only");
      run.textContent=running?t("分离中…","Separating…"):t("分离音轨","Separate tracks");
      $("section:last-child h2").textContent=t("分离结果","Separated tracks");
      $("section:last-child p").textContent=metrics ? inferenceTiming(metrics) :
        running ? t("正在处理音频…","Processing audio…") : t("分离后可分别试听和下载。","Preview or download each track after separation.");
      tracks.querySelectorAll("a").forEach(a=>a.textContent=t("下载 WAV","Download WAV"));
      run.disabled=choose.disabled=running;
      sample.disabled=running||!source;
    }
    function change(){
      if(source)URL.revokeObjectURL(source);
      clear();
      status.textContent="";
      const file=input.files[0];
      if(file && file.size>32*1024**2){
        input.value="";
        status.textContent=t("请选择不超过 32 MiB 的音频。","Choose audio up to 32 MiB.");
      }
      source=input.files[0] && URL.createObjectURL(input.files[0]);
      player.src=source||endpoint+"/sample";
      paint();
    }
    choose.onclick=()=>input.click();
    input.onchange=change;
    sample.onclick=()=>{input.value="";change()};
    signal.addEventListener("abort",subscribe(paint),{once:true});
    signal.addEventListener("abort",()=>{
      clear();
      player.pause();
      if(source)URL.revokeObjectURL(source);
    },{once:true});
    run.onclick=async()=>{
      if(running)return;
      clear();
      player.pause();
      running=true;
      status.textContent="";
      paint();
      try{
        const data=await post(id+"/run",input.files[0],signal);
        if(signal.aborted)return;
        metrics=data;
        for(const [i,track] of data.tracks.entries()){
          const audio=ui("audio"),download=ui("a");
          const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(track.wav),c=>c.charCodeAt(0))],{type:"audio/wav"}));
          urls.push(url);
          audio.controls=true;
          audio.src=download.href=url;
          download.download=id+"-"+(i+1)+".wav";
          const bar=ui("div");
          bar.append(ui("strong",track.name),download);
          tracks.append(bar,audio);
        }
      }catch(e){status.textContent=e.message}
      finally{running=false;paint()}
    };
    change();
  }
  return {mount,route,remove:id=>post(id+"/remove")};
})();
