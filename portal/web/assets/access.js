(()=>{
 const page=document.querySelector('#settings'), {t,subscribe}=window.sdkLocale;
 const card=document.createElement('section');
 card.className='card access-card';
 card.id='access-panel';
 page.querySelector('.pagehead').after(card);
 const $=s=>card.querySelector(s);
 let state,dirty=false,busy=false;
 async function call(path,data){
   const r=await fetch('/api/access/'+path,data?{method:'POST',headers:{'Content-Type':'application/json','X-SDK-Access':'1'},body:JSON.stringify(data)}:{cache:'no-store'});
   const v=await r.json();
   if(!r.ok)throw Error(v.error);
   return v;
 }
 function message(s,bad=false){
   const n=$('#access-msg');if(n){n.textContent=s;n.classList.toggle('access-error',bad)}
 }
 function showError(e){
   message(({bind:t('该端口已占用或网卡已变化，原设置仍然有效。','Port unavailable or network changed. Previous settings retained.'),
    port:t('请选择 1024 至 65535 的可用端口，保留 18091 和 18092。','Choose a free port from 1024 to 65535, excluding 18091 and 18092.'),
    local_only:t('请在设备本机调整网络设置。','Change network settings on the device.')})[e.message]||t('设备设置暂不可用，请刷新。','Device settings unavailable. Refresh the page.'),true);
 }
 async function copy(url,btn){
   try{
    if(navigator.clipboard)await navigator.clipboard.writeText(url);
    else{
     const field=document.createElement('textarea');field.value=url;card.append(field);field.select();
     const ok=document.execCommand('copy');field.remove();if(!ok)throw Error();
    }
    btn.textContent=t('已复制','Copied');
   }catch{window.prompt(t('复制地址','Copy URL'),url)}
 }
 function addresses(){
   const target=$('#access-urls');target.replaceChildren();
   function add(title,url,qr){
     const row=document.createElement('div');row.className='access-url';
     const group=document.createElement('div'),label=document.createElement('small'),a=document.createElement('a');
     label.textContent=title;a.textContent=url;a.href=url;a.target='_blank';a.rel='noopener';
     const b=document.createElement('button');b.className='btn';b.textContent=t('复制','Copy');b.onclick=()=>copy(url,b);
     group.append(label,a);row.append(group,b);
     if(qr){
      const btn=document.createElement('button');btn.className='btn';btn.textContent=t('二维码','QR');
      btn.onclick=()=>{
        const dlg=document.createElement('dialog');dlg.className='access-qr';
        const q=qrcode(0,'M');q.addData(url);q.make();
        const image=document.createElement('div');image.innerHTML=q.createSvgTag(6,24);
        const text=document.createElement('p');text.textContent=url;
        const close=document.createElement('button');close.className='btn';close.textContent=t('关闭','Close');close.onclick=()=>dlg.close();
        dlg.append(image,text,close);dlg.onclose=()=>dlg.remove();card.append(dlg);dlg.showModal();
      };row.append(btn);
     }
     target.append(row);
   }
   add(t('设备本机','On the device'),'http://127.0.0.1:'+state.port,false);
   for(const x of state.addresses)add(x.nic,'http://'+x.ip+':'+state.port,true);
 }
 function render(){
   if(!state)return;
   dirty=false;
   card.innerHTML=`
   <header class="access-head"><div><h2>${t('网络与访问','Network & access')}</h2><small id="access-host"></small></div>
    <span>● ${t('运行中','Running')}</span></header>
   <div class="access-grid">
    <form id="access-net">
     <label class="access-line">${t('网页端口','Web port')}<input id="access-port" required type="number" min="1024" max="65535"></label>
     <small>${t('监听地址为 ','Listening on ')}<code id="access-bind"></code>${t('。能访问该端口的用户无需登录即可使用 SDK。','. Anyone who can reach this port can use the SDK without signing in.')}</small>
     <button class="btn primary" id="access-save" disabled>${t('保存并应用','Save & apply')}</button>
    </form>
    <section><h3>${t('访问地址','Portal addresses')}</h3><div id="access-urls"></div>
</section></div>
    <div id="access-msg" role="status"></div>`;

   $('#access-host').textContent=state.hostname+' · '+t('设备级设置','Device settings');
   const port=$('#access-port'),save=$('#access-save');
   port.value=state.port;addresses();
   $('#access-bind').textContent=state.bind+':'+state.port;
   if(!state.local){
     $('#access-net').querySelectorAll('input,select,button').forEach(el=>el.disabled=true);
     save.hidden=true;
     message(t('请在设备本机打开上方本机地址，调整网络设置。','Open the local address on the device to change network settings.'));
     return;
   }
   $('#access-net').oninput=()=>{dirty=true;save.disabled=false;message('')};
   $('#access-net').onsubmit=async e=>{
    e.preventDefault();
    busy=true;save.disabled=true;
    try{
     const next=await call('settings',{port:Number(port.value)});
     state=next;render();
     if(String(next.port)!==location.port){const u=new URL(location);u.port=next.port;location.assign(u.href);return}
     message(t('设置已应用。','Changes applied.'));
    }catch(err){showError(err);save.disabled=false}finally{busy=false}
   };
 }
 async function load(){
   if(page.classList.contains('hidden')||busy||dirty||$('dialog'))return;
   try{
    const v=await call('settings');
    if(JSON.stringify(v)!==JSON.stringify(state)&&!dirty){state=v;render()}
   }catch{if(!state)card.textContent=t('暂时无法读取网络设置。','Network settings unavailable.')}
 }
 subscribe(()=>{state=null;dirty=false;load()});
 new MutationObserver(load).observe(page,{attributes:true,attributeFilter:['class']});
 setInterval(load,5000);load();
})();
