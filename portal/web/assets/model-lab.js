(() => {
  const make=(tag,cls,text)=>{
    const node=document.createElement(tag);
    node.className=cls;
    if(text!==undefined)workspaceLabel(node,text);
    return node;
  };
  const text=(zh,en)=>workspaceText([zh,en]);
  const errors={
    origin:["请从 SDK 页面重新打开测试。","Reopen the test from the SDK."],
    request:["找不到所选文件，请刷新模型库。","Refresh Model Hub and select an existing file."],
    input:["请检查输入文本或媒体格式，文件上限 8 MiB。","Check the text or media format. File limit 8 MiB."],
    busy:["设备忙，请稍后再试。","The device is busy. Retry shortly."],
    external:["模型需要外部权重，请使用包含权重的 ONNX 文件。","Use a self-contained ONNX file with embedded weights."],
    nonfinite:["输出含非有限数值，请核对输入和权重。","Non-finite output. Check inputs and weights."],
    shape:["张量类型、动态形状或尺寸超出测试范围。","Unsupported tensor type, dynamic shape or size."],
    size:["超过在线测试大小限制。","File exceeds the interactive test limit."],
    changed:["文件已改变，请刷新并重新选择。","File changed. Refresh and select it again."],
    chat:["当前聊天适配器不支持此 RKLLM 文件，请检查架构与配套文件。","This RKLLM needs a compatible chat adapter and companion files."],
    format:["请选用推理入口文件。分片权重、配置和其他架构需要对应的运行时。","Choose an entry model. Shards, configuration files and other architectures require a matching runtime."],
    runtime:["运行失败，请核对芯片、模型格式和输入要求。","Run failed. Check the target chip, model format and input contract."]
  };
  errors.unet_version=["当前运行库不兼容此 RKNN 2.3.0 版 UNet。请使用原始 ONNX 和匹配运行库的 Toolkit2 重新转换 UNet，再选取同分辨率的配套模型。","This RKNN 2.3.0 UNet is incompatible with the installed runtime. Reconvert the original ONNX with the matching Toolkit2 release and use components with the same resolution."];
  errors.vocabulary=["请选择与该识别模型版本匹配的词表。","Select the vocabulary matching this recognition model."];
  errors.peers=["请补齐配套文件，每个角色使用不同的文件。","Choose a different file for each required role."];
  const roleNames={encoder:["编码器","Encoder"],decoder:["解码器","Decoder"],vision:["视觉编码器","Vision encoder"],language:["语言模型","Language model"],detector:["检测器","Detector"],image:["图像编码器","Image encoder"],text:["文本编码器","Text encoder"],det:["文字检测","Detection"],rec:["文字识别","Recognition"],joiner:["连接器","Joiner"],vae:["图像解码器","VAE decoder"],unet:["去噪网络","UNet"]};
  const samples={cat:["猫","Cat"],bus:["公交车","Bus"],dog:["狗","Dog"],coffee:["咖啡","Coffee"],face:["人像","Faces"],plate:["车牌","Plate"],ocr:["文档","Document"],line:["单行文字","Text line"],aerial:["航拍","Aerial"],sam:["分割样例","Segmentation"],stream:["中文语音","Chinese speech"],speech:["英文语音","English speech"],sound:["动物声音","Animal sounds"]};
  const prompts={
    mms:"Hello from the AI development kit.",tts:"Hello from the AI development kit.",translate:"Thank you",
    chat:["用一句话介绍你自己。","Introduce yourself in one sentence."],vqa:["图中有什么交通工具？","What vehicle is in this picture?"],
    mask:"Paris is in [MASK].",qa:"Where is Paris?",ner:"John lives in Paris and works at Microsoft.",
    sentiment:"This is an excellent product!",embed:"A cat sitting on a mat",rerank:"Which animals purr?",diffusion:"A red apple on a wooden table, sunlight"
  };
  const percent=n=>(n*100).toFixed(1)+"%";
  const pretty=v=>Array.isArray(v)?workspaceText(v):v;
  const ref=f=>({name:f.name,location:f.location,sha256:f.sha256||""});
  function select(label,options,value){
    const node=make("select","");
    node.setAttribute("aria-label",pretty(label));
    for(const [k,v] of options)node.add(new Option(pretty(v),k));
    if(value!=null) node.value=value;
    return node;
  }
  const field=(label,node)=>{
    const l=make("label","lab-field");l.append(make("small","lab-muted",label),node);return l;
  };
  function takeFile(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(",")[1]);reader.onerror=reject;reader.readAsDataURL(file);
    });
  }
  window.openModelLab=async(model={})=>{
    const example=model.runExample===true;
    const dialog=make("dialog","sdk-lab");
    dialog.setAttribute("aria-label",example?text("模型示例","Model example"):text("测试模型","Test model"));
    const header=make("header",""),title=make("div",""),heading=make("h2","",model.name||["模型实验室","Model lab"]);
    title.append(make("small","",example?["模型示例","MODEL EXAMPLE"]:["模型测试","MODEL TEST"]),heading);
    header.append(title,modelButton(["关闭","Close"],()=>dialog.close()));
    const main=make("div","lab-main"),input=make("div","lab-box"),output=make("div","lab-box");
    output.setAttribute("aria-live","polite");
    main.append(input,output);dialog.append(header,main);
    document.body.append(dialog);dialog.showModal();
    input.append(make("p","lab-muted",["正在读取模型…","Reading models…"]));
    let controller,url,version=0;
    function clearMedia(){if(url)URL.revokeObjectURL(url);url=null}
    // Observe the open flag even when the browser defers the close event.
    const observer=new MutationObserver(()=>{
      if(dialog.open)return;
      observer.disconnect();
      ++version;controller?.abort();clearMedia();dialog.remove();
      model.onClose?.();
    });
    observer.observe(dialog,{attributes:true,attributeFilter:["open"]});
    let settings;
    try{settings=await getData("/api/model-test")}catch{input.textContent=text("无法读取模型，请刷新页面。","Cannot load models. Reload the page.");return}
    if(!dialog.open)return;
    const {files,tasks,groups}=settings;
    const where=model.reference?"reference":model.downloadOnly?"downloads":model.location||"local";
    let current=files.find(f=>f.name===model.name&&f.location===where);
    if(example && (!current?.executable || current.task!==model.exampleTask ||
        (model.sha256 && current.sha256!==model.sha256))){
      input.replaceChildren(make("p","lab-alert",errors.changed));
      return;
    }
    const names=files.map((f,i)=>[String(i),({converted:text("已转换","Converted"),reference:text("官方对照","Reference"),builtin:text("内置","Bundled"),local:text("本地","Local"),downloads:text("下载","Downloaded")})[f.location]+" · "+(f.label||f.name)]);
    const matches=(f,lab)=>lab && f.executable && f.name===lab.name && f.location===(lab.location||"local") &&
      f.task===lab.exampleTask && f.sha256===lab.sha256;
    const available=names.filter(([i])=>model.appRow ? model.appRow.models.some(m=>matches(files[i],m.lab)) : files[i].executable&&(!model.name||!current?.keys.length||files[i]===current||files[i].keys.some(k=>current.keys.includes(k))));
    const fileSelect=select(["模型文件","Model file"],available);
    if(current?.executable)fileSelect.value=files.indexOf(current);
    else if(!model.name)fileSelect.value=Math.max(0,files.findIndex(f=>f.task==="detect"));
    if(!fileSelect.value&&available.length)fileSelect.selectedIndex=0;
    if(model.name&&!current){fileSelect.selectedIndex=-1}
    const warning=!!model.name&&!current?.executable;
    const code=make("details","lab-code"),pre=make("pre",""),buttons=make("div","lab-line");
    const copy=modelButton(["复制代码","Copy code"],async()=>{
      try{await navigator.clipboard.writeText(pre.textContent)}
      catch{const a=make("textarea","");a.value=pre.textContent;code.append(a);a.select();const ok=document.execCommand("copy");a.remove();if(!ok)return}
      workspaceLabel(copy,["已复制","Copied"]);
    });
    buttons.append(copy,modelButton(["下载 Python","Download Python"],()=>{
      const a=make("a","");a.href=URL.createObjectURL(new Blob([pre.textContent],{type:"text/plain"}));
      a.download="test_model.py";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    }));
    code.append(make("summary","",["测试代码 · Python","Test code · Python"]),buttons,pre);dialog.append(code);

    let choiceField, modelPicker, savedFile, savedSample;
    if(model.appRow) {
      choiceField=make("label","lab-box");
      choiceField.append(make("span","",["应用模型","Application model"]));
      modelPicker=window.appChoices.picker(model.appRow,choiceField,model.signal,choice=>{
        current=files.find(f=>matches(f,choice.lab));
        if(!current){
          ++version;controller?.abort();
          input.replaceChildren(choiceField,make("p","lab-alert",errors.changed));
          output.replaceChildren();code.hidden=true;return;
        }
        Object.assign(model,{location:"local",packageId:null},choice.lab);
        fileSelect.value=files.indexOf(current);
        setup();
      });
    }

    function setup(){
      clearMedia();controller?.abort();++version;
      input.replaceChildren();output.replaceChildren();code.hidden=true;
      if(choiceField)input.append(choiceField);
      if(warning){
        input.append(make("p","lab-alert",current?errors.format:errors.changed),modelLink(["模型库","Model Hub"],"#models"));
        if(!current||!current.keys.length||!available.length){output.append(make("p","lab-muted",model.name));return}
      }
      if(!fileSelect.value){input.append(make("p","lab-muted",errors.request));return}
      const f=files[fileSelect.value];
      if(current===f&&model.sha256)f.sha256=model.sha256;
      heading.textContent=example && model.packageName ? model.packageName : f.label||f.name;
      const taskSelect=select(["推理任务","Task"],Object.keys(tasks).map(k=>[k,tasks[k].slice(0,2)]),f.task);
      const fields=make("div","lab-box");
      if(!example && (available.length>1||warning))input.append(field(["模型文件","Model file"],fileSelect));
      input.append(example?make("strong","",tasks[f.task].slice(0,2)):field(["推理任务","Task"],taskSelect),fields);
      function configure(){
        ++version;clearMedia();controller?.abort();fields.replaceChildren();output.replaceChildren();code.hidden=true;
        const task=taskSelect.value, kind=tasks[task][2];
        if(kind==="none"){output.append(make("p","lab-muted",["无法自动识别模型架构，请选择与模型匹配的推理任务。","Choose a task matching this model architecture."]));return}
        const roles=(/\.rkllm$/i.test(f.name)&&["translate","tts"].includes(task))?[]:(groups[task]||[]);
        const selected=select(["当前文件角色","Selected file role"],roles.map(r=>[r,roleNames[r]]),
          roles.includes(f.selected)?f.selected:task==="ocr"&&f.task==="ocr_rec"?"rec":roles[0]);
        const peers=make("div","lab-box"),choices=new Map();
        function configureRoles(){
          peers.replaceChildren();choices.clear();
          for(const role of roles.filter(r=>r!==selected.value)){
            const candidates=names.filter(([i])=>{
              const p=files[i];
              return p!==f&&p.executable&&(role==="language"?/\.rkllm$/i:/\.(rknn|onnx)$/i).test(p.name);
            });
            const auto=candidates.filter(([i])=>{
              const p=files[i];
              if(p.location!==f.location)return false;
              const paired=p.task===task&&p.selected===role||task==="ocr"&&p.task==="ocr_"+role;
              if(!paired)return false;
              if(f.keys.some(k=>k.includes("/"))&&!p.keys.some(k=>f.keys.includes(k)))return false;
              return task==="tts"||p.name.split(".").pop()===f.name.split(".").pop()||task==="vqa";
            });
            const pick=select(roleNames[role],[["",["请选择配套文件","Choose a companion"]],...candidates],auto.length===1?auto[0][0]:"");
            peers.append(field(roleNames[role],pick));choices.set(role,pick);
          }
          const a=modelLink(["查找配套文件","Find companion files"],"#models");
          a.onclick=()=>{
            const q=document.getElementById("download-search");
            if(q){q.value=f.keys[0]?.split("/").pop().split(/[-_](?:en|de)coder|[-_]clip|[-_]images/)[0]||task;q.dispatchEvent(new Event("input"))}
            dialog.close();
          };peers.append(a);
        }
        if(roles.length){
          configureRoles();
          if(!example || [...choices.values()].some(p=>!p.value))
            fields.append(field(["当前文件角色","Selected role"],selected),peers);
          selected.onchange=()=>{configureRoles();refresh()};
        }
        const vocabs=names.filter(([i])=>/\.txt$/i.test(files[i].name)&&files[i].location==="local");
        const vocab=select(["词表","Vocabulary"],[["",["内置词表","Bundled vocabulary"]],...vocabs]);
        if(vocabs.length&&["embed","qa","mask","rerank","ner","sentiment","speech","zipformer","ocr","ocr_rec"].includes(task)){
          const own=vocabs.filter(([i])=>files[i].keys.some(k=>f.keys.includes(k))&&/token|vocab|dict|keys/i.test(files[i].name));
          if(own.length===1)vocab.value=own[0][0];
          fields.append(field(["词表","Vocabulary"],vocab));
        }
        let file,file2;
        const audio=kind==="audio",visual=["image","pair","question","labels","point"].includes(kind);
        const demo={face:"face",plate:"plate",obb:"aerial",sam:"sam",classify:"cat",clip:"cat",ocr:"ocr",ocr_det:"ocr",ocr_rec:"line",zipformer:"stream",audio:"sound"};
        const picker=select(["内置样例","Sample"],Object.entries(samples).filter(([k])=>settings.samples[k].endsWith(".wav")===audio),demo[task]||(audio?"speech":"bus"));
        const frame=make("div","lab-frame"),media=make(audio?"audio":"img",""),dot=make("span","lab-dot");
        if(audio)media.preload="none";
        media.controls=true;media.alt=text("输入图片","Input image");
        frame.append(media);
        let point=[.5,.5];
        if(kind==="point"){
          frame.append(dot);frame.classList.add("lab-point");
          media.onclick=ev=>{
            const b=media.getBoundingClientRect();
            point=[(ev.clientX-b.left)/b.width,(ev.clientY-b.top)/b.height];
            dot.style.left=point[0]*100+"%";dot.style.top=point[1]*100+"%";refresh();
          };
        }
        if(visual||audio){
          const line=make("div","lab-line"),upload=make("input",""),fileInfo=make("small","lab-muted");
          upload.type="file";upload.accept=audio?"audio/*":"image/jpeg,image/png,image/webp";upload.hidden=true;
          const choose=modelButton(audio?["上传音频","Upload audio"]:["上传图片","Upload image"],()=>upload.click());
          picker.onchange=()=>{clearMedia();file=savedFile=null;savedSample=picker.value;upload.value="";media.src=settings.samples[picker.value];fileInfo.textContent="";refresh()};
          upload.onchange=()=>{
            const v=upload.files[0];if(!v)return;
            if(!v.size||v.size>8*1024**2){fileInfo.textContent=pretty(errors.input);return}
            clearMedia();file=savedFile=v;picker.selectedIndex=-1;media.src=url=URL.createObjectURL(file);fileInfo.textContent=file.name;refresh();
          };
          if(choiceField && savedFile){
            file=savedFile;picker.selectedIndex=-1;media.src=url=URL.createObjectURL(file);fileInfo.textContent=file.name;
          }else{
            if(choiceField && savedSample)picker.value=savedSample;
            media.src=settings.samples[picker.value];
          }
          line.append(picker,choose,upload);
          fields.append(line,frame,fileInfo);
          if(kind==="point")fields.append(make("small","lab-muted",["点击图片指定分割点","Click the image to place a point"]));
          if(audio)fields.append(make("small","lab-muted",task==="audio"?["分析前 3 秒","First 3 seconds"]:["分析前 20 秒","First 20 seconds"]));
        }

        const second=select(["第二张图片","Second image"],Object.entries(samples).filter(([k])=>!settings.samples[k].endsWith(".wav")),"dog");
        if(kind==="pair"){
          const upload2=make("input",""),img=make("img","lab-result");
          upload2.type="file";upload2.accept="image/jpeg,image/png,image/webp";img.src=settings.samples.dog;
          upload2.onchange=async()=>{
            file2=upload2.files[0];
            if(file2&&file2.size>4*1024**2){file2=null;upload2.value="";output.textContent=pretty(errors.input);return}
            img.src=file2?"data:"+file2.type+";base64,"+await takeFile(file2):settings.samples[second.value];
            refresh();
          };
          second.onchange=()=>{file2=null;upload2.value="";img.src=settings.samples[second.value];refresh()};
          fields.append(field(["第二张图片 · 最大 4 MiB","Second image · 4 MiB max"],second),upload2,img);
        }
        const prompt=make("textarea",""),other=make("textarea",""),labels=make("textarea","");
        prompt.value=pretty(prompts[task]||"");prompt.rows=3;prompt.maxLength=1000;
        if(example && task==="chat")prompt.value=text("请用一句话回答，法国的首都是哪里？","Reply in one short sentence. What is the capital of France?");
        if(["prompt","question","compare"].includes(kind))fields.append(field(kind==="question"||task==="qa"?["问题","Question"]:task==="translate"?["英文短句 · 最多 15 个词元","English · up to 15 tokens"]:["输入文本","Text input"],prompt));
        if(kind==="compare"){
          other.value=task==="qa"?"Paris is in France. London is in England.":"A kitten sleeps on the rug.\nA bus is on the road.\nCats purr when relaxed.";
          other.rows=3;other.maxLength=2000;
          fields.append(field(task==="qa"?["原文","Passage"]:["候选文本 · 每行一条","Candidates · one per line"],other));
        }
        if(kind==="labels"||["classify","detect","segment"].includes(task)){
          labels.value=task==="clip"?"a cat, a dog, a bus":task==="world"?"person, bus, car, bicycle":"";
          labels.rows=2;labels.maxLength=12000;
          const label=field(kind==="labels"?["英文类别 · 逗号分隔","English labels · comma-separated"]:["类别名 · 按索引顺序，每行一个","Class names · one per line in index order"],labels);
          if(kind==="labels")fields.append(label);
          else{const more=make("details","");more.append(make("summary","",["自定义类别名","Custom labels"]),label);fields.append(more)}
        }
        const threshold=make("input","");threshold.type="range";threshold.min="5";threshold.max="95";threshold.step="5";threshold.value=task==="face"?"60":"25";
        if(["detect","segment","face","world","obb","ocr","ocr_det"].includes(task)){
          const line=make("div","lab-line"),n=make("b","",""+threshold.value+"%");
          threshold.oninput=()=>n.textContent=threshold.value+"%";
          threshold.setAttribute("aria-label",text("置信度阈值","Confidence threshold"));
          line.append(make("small","lab-muted",["置信度阈值","Confidence threshold"]),threshold,n);fields.append(line);
        }
        const lang=select(["转写语言","Transcription language"],[["en","English"],["zh","中文"]]);
        if(task==="whisper"||task==="whisper_turbo")fields.append(field(["转写语言","Transcription language"],lang));
        if(task==="diffusion"||task==="tts"||task==="mms"||task==="whisper"||task==="translate"){
          const family={diffusion:"LCM DreamShaper",tts:"Piper EN-US",mms:"MMS EN",whisper:"Whisper Base 20s",translate:"Lite Transformer 16"};
          if(roles.length)fields.append(make("small","lab-muted",["所需模型结构 · "+family[task],"Required architecture · "+family[task]]));
        }
        const run=modelButton(example?["重新运行","Run again"]:["运行测试","Run test"],execute);
        run.classList.add("primary");
        const actions=make("div","lab-line");
        actions.append(run);
        function link(copy,href){const a=modelLink(copy,href);a.onclick=()=>dialog.close();actions.append(a)}
        if(model.application&&current===f)link(["打开 AI 应用","Open AI app"],"#examples/"+model.application.app+"?model="+model.application.id);
        if(/\.onnx$/i.test(f.name)&&f.location==="local")link(["转换为 RKNN","Convert to RKNN"],converterURL(f.name));
        fields.append(actions);
        function request(){
          const params=new URLSearchParams({name:f.name,location:f.location,task});
          if(f.sha256)params.set("sha",f.sha256);
          const payload={};
          if(audio||visual)params.set("sample",file?"upload":picker.value);
          if(prompt.parentNode)payload.text=prompt.value;
          if(other.parentNode)payload.other=other.value;
          if(labels.value)payload.labels=labels.value.split(/[,，\n]/).map(v=>v.trim()).filter(Boolean);
          if(threshold.parentNode)payload.threshold=+threshold.value/100;
          if(kind==="pair")payload.second=second.value;
          if(kind==="point")payload.point=point;
          if(task==="whisper"||task==="whisper_turbo")payload.locale=lang.value;
          if(example && model.packageId)payload.package=model.packageId;
          if(vocab.value)payload.vocab=ref(files[vocab.value]);
          if(roles.length){
            payload.role=selected.value;payload.peers={};
            for(const [role,pick] of choices)if(pick.value)payload.peers[role]=ref(files[pick.value]);
          }
          return {api:location.origin+"/api/model-test?"+params,payload};
        }
        function refresh(){
          ++version;controller?.abort();
          run.disabled=Array.from(choices.values()).some(s=>!s.value);
          output.replaceChildren(make("h3","",["推理结果","Inference result"]),make("p",run.disabled?"lab-alert":"lab-muted",run.disabled?errors.peers:["选择输入后运行，结果将显示在这里。","Choose an input and run the model to see results here."]));
          code.hidden=run.disabled;
          const {api,payload}=request();
          const inputs = Number(!!file) + Number(!!file2);
          const usage = "python3 test_model.py" + [" INPUT_FILE", " SECOND_FILE"].slice(0, inputs).join("");
          const lines=["# "+usage, "import base64, json, sys","from pathlib import Path","from urllib.request import Request, urlopen","",
            "# "+tasks[task][1]+" · "+f.name,
            "url = "+JSON.stringify(api),"payload = json.loads("+JSON.stringify(JSON.stringify(payload))+")"];
          if(inputs)lines.push("if len(sys.argv) != "+(inputs + 1)+":", '    raise SystemExit("Usage: '+usage+'")');
          if(file)lines.push('payload["data"] = base64.b64encode(Path(sys.argv[1]).read_bytes()).decode()');
          if(file2)lines.push('payload["secondData"] = base64.b64encode(Path(sys.argv['+(file?2:1)+']).read_bytes()).decode()');
          lines.push('req = Request(url, json.dumps(payload).encode(), {"Content-Type":"application/json","X-Model-Test":"1"})',
            'with urlopen(req, timeout=300) as response:',"    report = json.load(response)");
          if(visual||task==="diffusion")lines.push('if "preview" in report:', '    Path("result.jpg").write_bytes(base64.b64decode(report.pop("preview")))');
          if(["tts","mms"].includes(task))lines.push('Path("result.wav").write_bytes(base64.b64decode(report.pop("audio")))');
          lines.push('print(json.dumps(report, indent=2, ensure_ascii=False))');
          pre.textContent=lines.join("\n")+"\n";
          workspaceLabel(copy,["复制代码","Copy code"]);
        }
        fields.oninput=refresh;fields.onchange=refresh;refresh();
        if(example && !run.disabled)run.click();

        async function execute(){
          const token=++version;
          const active=new AbortController();
          controller=active;
          const {api,payload}=request();
          if(modelPicker)modelPicker.disabled=true;
          output.replaceChildren(make("p","lab-metric",["正在加载模型并执行推理…","Loading model and running inference…"]));
          try{
            if(file)payload.data=await takeFile(file);if(file2)payload.secondData=await takeFile(file2);
            if(token!==version)return;
            const response=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json","X-Model-Test":"1"},body:JSON.stringify(payload),signal:controller.signal});
            const result=await response.json();
            if(token!==version)return;
            if(!response.ok||result.error||result.check_only){
              output.replaceChildren(make("p","lab-alert",errors[result.error||result.reason]||errors.runtime));
              return;
            }
            display(result);
          }catch(e){if(version===token)output.replaceChildren(make("p","lab-alert",errors.runtime))}
          finally{if(modelPicker && controller===active)modelPicker.disabled=false}
        }
        function display(r){
          f.sha256=r.sha256;
          for(const [role,choice] of choices)if(choice.value&&r.components?.[role])files[choice.value].sha256=r.components[role].sha256;
          refresh();
          output.replaceChildren(make("h3","",["推理结果","Inference result"]),make("div","lab-metric",r.runtime + " · " + inferenceTiming(r)));
          if(r.warning==="classification"){
            output.append(make("p","lab-alert",["分类结果异常，请核对模型与预处理参数。","Unexpected prediction. Check preprocessing and the selected model."]));
          }
          if(r.warning==="mask")output.append(make("p","lab-alert",["填空候选置信度低，请核对词表和量化版本。","Low confidence. Check the vocabulary and quantization."]));
          if(r.warning==="joints")output.append(make("p","lab-alert",["模型输出的关键点置信度丢失，空心点仅展示候选位置。请核对量化版本。","Joint confidences collapsed. Hollow points show unverified coordinates. Check the quantized export."]));
          if(r.warning==="low")output.append(make("p","lab-alert",["文字识别置信度较低，请复核结果。","Low recognition confidence. Check the result."]));
          if(r.warning==="objectness")output.append(make("p","lab-alert",["目标分数全部为零，请检查模型量化及输入规格。","All objectness scores are zero. Check quantization and input format."]));
          for(const [key,type,ext] of [["preview","image/jpeg","jpg"],["audio","audio/wav","wav"]]){
            if(!r[key])continue;
            const a=make("a","",["下载结果","Save result"]),el=make(key==="audio"?"audio":"img","lab-result");
            el.controls=true;el.alt=text("模型输出","Model output");a.download="result."+ext;
            a.href=el.src="data:"+type+";base64,"+r[key];output.append(el,a);
          }
          if(r.text!==undefined&&(!r.detections||r.text))output.append(make("p","lab-answer",r.text||["未识别到文本","No text recognized"]));
          const count=r.detections?.length;
          if(count!==undefined)output.append(make("strong","",[count+" 个目标",count+" detections"]));
          if(r.points!==undefined)output.append(make("strong","",[r.points+" 个特征点",r.points+" keypoints"]));
          if(r.similarity!==undefined)output.append(make("strong","",["余弦相似度 "+r.similarity.toFixed(4),"Cosine similarity "+r.similarity.toFixed(4)]));
          if(r.people!==undefined)output.append(make("strong","",[r.people+" 人",r.people+" people"]));
          if(r.coverage!==undefined)output.append(make("strong","",["掩膜覆盖 "+percent(r.coverage),"Mask coverage "+percent(r.coverage)]));
          if(r.confidence!==undefined)output.append(make("small","lab-muted",["置信度 "+percent(r.confidence),"Confidence "+percent(r.confidence)]));
          const scores=make("div","lab-scores");
          for(const item of r.matches||r.predictions||r.regions||r.detections||[]){
            const n=item.score??item.share,line=make("div","lab-score"),bar=make("progress","");
            bar.max=1;bar.value=n;line.append(make("span","",item.class||item.label||"—"),bar,make("b","",r.matches?n.toFixed(3):percent(n)));
            scores.append(line);
          }
          if(scores.childNodes.length)output.append(scores);
          if(r.entities)output.append(make("p","lab-answer",r.entities.map(e=>e.token+" · "+e.tag).join("\n")||["未识别到实体","No entities"]));
          if(r.intervals)output.append(make("p","lab-answer",r.intervals.map(([a,b])=>a+" – "+b+" s").join("\n")||["没有语音","No speech"]));
          const details=make("details","lab-file");
          details.append(make("summary","",["实际运行文件与 SHA-256","Executed files and SHA-256"]));
          for(const p of Object.values(r.components))details.append(make("p","",p.name),make("small","lab-muted",p.sha256));
          output.append(details);
        }
      }
      taskSelect.onchange=configure;configure();
    }
    fileSelect.onchange=setup;setup();
  };
  const toolbar=document.getElementById("library-actions");
  if(toolbar)toolbar.insertBefore(modelButton(["模型实验室","Model lab"],()=>window.openModelLab()),toolbar.lastElementChild);
})();
