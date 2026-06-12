'use strict';

// ── State ─────────────────────────────────────────────────────────────────
let currentTab = null;
let allData = null;
let activeCategory = 'all-files';
let activeType = 'all';
let searchQuery = '';
let selectedFiles = new Set();
let activeTabName = 'files';

// ── Utils ─────────────────────────────────────────────────────────────────
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function hl(text, q) {
  if (!q) return escHtml(text);
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');
  return escHtml(text).replace(re, m=>`<mark>${m}</mark>`);
}
function fmtSize(b) { if(!b)return''; if(b<1024)return b+'B'; if(b<1048576)return(b/1024).toFixed(1)+'KB'; return(b/1048576).toFixed(1)+'MB'; }
function getName(url) {
  if(url==='[srcdoc]')return '[inline srcdoc]';
  try{const u=new URL(url);const p=u.pathname.split('/').filter(Boolean);return p[p.length-1]||u.hostname||url;}catch(e){return url.slice(0,60);}
}
function getHost(url) { try{return new URL(url).hostname;}catch(e){return '';} }
function tagClass(type){const m={js:'tag-js',mjs:'tag-js',css:'tag-css',scss:'tag-css',png:'tag-image',jpg:'tag-image',jpeg:'tag-image',gif:'tag-image',webp:'tag-image',ico:'tag-image',avif:'tag-image',bmp:'tag-image',svg:'tag-svg',mp4:'tag-video',webm:'tag-video',mov:'tag-video',mp3:'tag-audio',wav:'tag-audio',ogg:'tag-audio',aac:'tag-audio',woff:'tag-font',woff2:'tag-font',ttf:'tag-font',otf:'tag-font',html:'tag-html',htm:'tag-html',json:'tag-json',xml:'tag-json',wasm:'tag-wasm','data-uri':'tag-data-uri'};return m[type]||'tag-other';}

// ── Category metadata ─────────────────────────────────────────────────────
const CAT_META = {
  'all-files':{icon:'📋',label:'All Files'},
  'Embed':{icon:'🔧',label:'Embeds'},
  'Game':{icon:'🎮',label:'Games'},
  'Iframe':{icon:'🖼',label:'Iframes'},
  'JavaScript':{icon:'⚡',label:'JavaScript'},
  'CSS':{icon:'🎨',label:'CSS'},
  'Image':{icon:'🖼',label:'Images'},
  'Video':{icon:'🎬',label:'Video'},
  'Audio':{icon:'🎵',label:'Audio'},
  'Font':{icon:'🔤',label:'Fonts'},
  'HTML':{icon:'📄',label:'HTML'},
  'Data':{icon:'📊',label:'Data'},
  'API':{icon:'🔌',label:'API'},
  'WebAssembly':{icon:'⚙️',label:'WASM'},
  'Other':{icon:'📦',label:'Other'},
  'localStorage':{icon:'💾',label:'localStorage'},
  'sessionStorage':{icon:'🗂',label:'sessionStorage'},
  'cookies':{icon:'🍪',label:'Cookies'},
};

// ── Tab switching ─────────────────────────────────────────────────────────
document.querySelectorAll('.tab').forEach(t => {
  t.addEventListener('click', function() {
    document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(x=>x.style.display='none');
    this.classList.add('active');
    activeTabName = this.dataset.tab;
    const content = document.getElementById('tab-'+activeTabName);
    content.style.display = activeTabName==='files' ? 'flex' : (activeTabName==='ai'?'flex':'block');
    if(activeTabName==='export') renderExportTab();
  });
});

// ── Sidebar builder ───────────────────────────────────────────────────────
function buildSidebar(data) {
  const cats = {};
  data.files.forEach(f => { cats[f.cat]=(cats[f.cat]||0)+1; });
  let html = '';
  const catItem = (key, icon, label, count) =>
    `<div class="cat-item${activeCategory===key?' active':''}" data-cat="${escHtml(key)}">
      <span class="cat-icon">${icon}</span>
      <span class="cat-label">${label}</span>
      <span class="cat-badge">${count}</span>
    </div>`;

  html += catItem('all-files','📋','All Files', data.files.length);
  if((data.embeds||[]).length) html += catItem('embeds','🔧','Embeds', data.embeds.length);
  Object.keys(CAT_META).filter(k=>!['all-files','Embed','localStorage','sessionStorage','cookies'].includes(k)&&cats[k])
    .forEach(k=>{ const m=CAT_META[k]||{icon:'📦',label:k}; html+=catItem(k,m.icon,m.label,cats[k]); });
  if(data.localStorage.length||data.sessionStorage.length||data.cookies.length){
    html += `<div class="cat-divider"></div><div class="storage-header">Storage</div>`;
    if(data.localStorage.length) html+=catItem('localStorage','💾','localStorage',data.localStorage.length);
    if(data.sessionStorage.length) html+=catItem('sessionStorage','🗂','sessionStorage',data.sessionStorage.length);
    if(data.cookies.length) html+=catItem('cookies','🍪','Cookies',data.cookies.length);
  }
  return html;
}

// ── File item builder ─────────────────────────────────────────────────────
function buildFileItem(file, i, globalIdx) {
  const name = getName(file.url);
  const ext = file.ext||file.type||'?';
  const tc = tagClass(file.type);
  const catMeta = CAT_META[file.cat]||{icon:'📦'};
  const checked = selectedFiles.has(globalIdx)?'checked':'';
  return `<div class="file-item${selectedFiles.has(globalIdx)?' selected':''}" data-gidx="${globalIdx}">
    <input type="checkbox" class="file-cb" data-gidx="${globalIdx}" ${checked}>
    <div class="file-icon">${catMeta.icon}</div>
    <div class="file-info">
      <div class="file-name">${hl(name,searchQuery)}</div>
      <div class="file-url">${hl(file.url==='[srcdoc]'?'[inline HTML]':file.url,searchQuery)}</div>
      <div class="file-meta">
        <span class="tag ${tc}">${ext}</span>
        <span class="tag tag-other">${file.cat}</span>
        ${fmtSize(file.size)?`<span class="size-tag">${fmtSize(file.size)}</span>`:''}
        ${file.duration?`<span class="size-tag">${file.duration}ms</span>`:''}
      </div>
    </div>
    <div class="file-actions">
      <button class="fact" data-copy="${escHtml(file.url)}">Copy</button>
      ${file.url!=='[srcdoc]'?`<button class="fact" data-open="${escHtml(file.url)}">Open</button>`:''}
    </div>
  </div>`;
}

// ── Filter logic ──────────────────────────────────────────────────────────
function typeMatch(f){
  if(activeType==='all')return true;
  if(activeType==='image')return['png','jpg','jpeg','gif','webp','svg','ico','avif','bmp','image'].includes(f.type);
  if(activeType==='js')return['js','mjs','jsx'].includes(f.type);
  if(activeType==='css')return['css','scss','sass'].includes(f.type);
  if(activeType==='other')return['other','data-uri','manifest','icon','css-bg'].includes(f.type)||!f.type;
  return f.type===activeType;
}
function searchMatch(f){
  if(!searchQuery)return true;
  const q=searchQuery.toLowerCase();
  return f.url.toLowerCase().includes(q)||getName(f.url).toLowerCase().includes(q);
}
function storageSearch(item){
  if(!searchQuery)return true;
  const q=searchQuery.toLowerCase();
  return item.key.toLowerCase().includes(q)||(item.value||'').toLowerCase().includes(q);
}

// ── Main render ───────────────────────────────────────────────────────────
function render() {
  if(!allData) return;
  const main = document.getElementById('mainArea');
  const sidebar = document.createElement('div');
  sidebar.className = 'sidebar';
  sidebar.innerHTML = buildSidebar(allData);

  // Embeds view
  if(activeCategory==='embeds'){
    const items=(allData.embeds||[]).filter(e=>{if(!searchQuery)return true;const q=searchQuery.toLowerCase();return e.html.toLowerCase().includes(q)||e.label.toLowerCase().includes(q);});
    const view=document.createElement('div');view.className='storage-view';
    view.innerHTML=`<div class="storage-section-title">🔧 Embeds — ${items.length}</div>`+
      (items.length?items.map((em,i)=>`<div class="storage-item">
        <div class="storage-key" style="color:var(--orange)">${escHtml(em.label)} <button class="copy-btn" data-copy="${escHtml(em.html)}">copy</button></div>
        <div style="font-size:8px;color:var(--muted);margin-bottom:4px">${escHtml((em.frameUrl||'').slice(0,80))}</div>
        <div class="storage-val" style="color:#7dd3fc;background:#0d1117;border:1px solid var(--border);border-radius:3px;padding:6px;font-size:8px">${escHtml(em.html.slice(0,500))}${em.html.length>500?'…':''}</div>
        <div style="display:flex;gap:5px;margin-top:5px">
          <button class="fact" data-copy="${escHtml(em.html)}">📋 Copy HTML</button>
          <button class="fact" data-save-embed="${i}">↓ .html</button>
        </div>
      </div>`).join(''):`<div class="no-results">No embeds yet — hard-refresh page and scan</div>`);
    main.innerHTML=''; main.appendChild(sidebar); main.appendChild(view);
    view.querySelectorAll('.storage-val').forEach(el=>el.addEventListener('click',()=>el.classList.toggle('expanded')));
    view.querySelectorAll('[data-save-embed]').forEach(btn=>{
      btn.addEventListener('click',()=>{const em=(allData.embeds||[])[+btn.dataset.saveEmbed];if(!em)return;const b=new Blob([em.html],{type:'text/html'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=`embed-${+btn.dataset.saveEmbed+1}.html`;a.click();});
    });
    attachCopy(view); attachSidebar(sidebar); updateCount(items.length,items.length); return;
  }

  // Storage views
  if(['localStorage','sessionStorage','cookies'].includes(activeCategory)){
    const items=(allData[activeCategory]||[]).filter(storageSearch);
    const view=document.createElement('div');view.className='storage-view';
    view.innerHTML=`<div class="storage-section-title">${CAT_META[activeCategory]?.label||activeCategory} — ${items.length}</div>`+
      (items.length?items.map((it,i)=>`<div class="storage-item" data-idx="${i}">
        <div class="storage-key">${hl(it.key,searchQuery)} <button class="copy-btn" data-copy="${escHtml(it.key)}">key</button><button class="copy-btn" data-copy="${escHtml(it.value||'')}" style="margin-left:3px">val</button></div>
        <div class="storage-val">${hl(escHtml(it.value||'').slice(0,300),searchQuery)}${(it.value||'').length>300?'…':''}</div>
        <div class="storage-size">${fmtSize(it.size)}</div>
      </div>`).join(''):`<div class="no-results">No items match</div>`);
    main.innerHTML=''; main.appendChild(sidebar); main.appendChild(view);
    view.querySelectorAll('.storage-val').forEach(el=>el.addEventListener('click',()=>el.classList.toggle('expanded')));
    attachCopy(view); attachSidebar(sidebar); updateCount(items.length,allData[activeCategory].length); return;
  }

  // File list
  let files = allData.files;
  if(activeCategory!=='all-files') files=files.filter(f=>f.cat===activeCategory);
  const filtered = files.filter(typeMatch).filter(searchMatch);
  const globalIndices = filtered.map(f=>allData.files.indexOf(f));

  const list=document.createElement('div'); list.className='file-list';
  list.innerHTML = filtered.length
    ? filtered.map((f,i)=>buildFileItem(f,i,globalIndices[i])).join('')
    : `<div class="no-results">No files match${searchQuery?` "${escHtml(searchQuery)}"`:''}</div>`;

  main.innerHTML=''; main.appendChild(sidebar); main.appendChild(list);

  list.querySelectorAll('.file-cb').forEach(cb=>{
    cb.addEventListener('change',function(){
      const idx=+this.dataset.gidx;
      if(this.checked) selectedFiles.add(idx); else selectedFiles.delete(idx);
      this.closest('.file-item').classList.toggle('selected',this.checked);
      updateSelBar();
    });
    cb.addEventListener('click',e=>e.stopPropagation());
  });
  list.querySelectorAll('[data-copy]').forEach(btn=>{ btn.addEventListener('click',e=>{e.stopPropagation();navigator.clipboard.writeText(btn.dataset.copy).then(()=>{const o=btn.textContent;btn.textContent='✓';setTimeout(()=>{btn.textContent=o;},1400);});});});
  list.querySelectorAll('[data-open]').forEach(btn=>{ btn.addEventListener('click',e=>{e.stopPropagation();chrome.tabs.create({url:btn.dataset.open});});});

  attachSidebar(sidebar);
  updateCount(filtered.length, allData.files.length);
  updateSelBar();
}

function attachCopy(el){
  el.querySelectorAll('[data-copy]').forEach(btn=>{btn.addEventListener('click',e=>{e.stopPropagation();navigator.clipboard.writeText(btn.dataset.copy).then(()=>{const o=btn.textContent;btn.textContent='✓';setTimeout(()=>{btn.textContent=o;},1400);});});});
}
function attachSidebar(sidebar){
  sidebar.querySelectorAll('.cat-item').forEach(item=>{ item.addEventListener('click',()=>{activeCategory=item.dataset.cat;render();});});
}
function updateCount(shown,total){
  const el=document.getElementById('resultCount');
  if(el) el.textContent = shown===total?`${total} files`:`${shown}/${total}`;
}
function updateSelBar(){
  const bar=document.getElementById('selBar');
  if(!bar)return;
  if(selectedFiles.size>0){ bar.classList.add('visible'); document.getElementById('selCount').textContent=`${selectedFiles.size} selected`; }
  else bar.classList.remove('visible');
}

// ── Selection bar ─────────────────────────────────────────────────────────
document.getElementById('selAll').addEventListener('click',()=>{
  if(!allData)return;
  allData.files.forEach((_,i)=>selectedFiles.add(i));
  render();
});
document.getElementById('selNone').addEventListener('click',()=>{selectedFiles.clear();render();});
document.getElementById('selClear').addEventListener('click',()=>{selectedFiles.clear();render();});
document.getElementById('selDownload').addEventListener('click',()=>downloadSelectedAsZip());

// ── Search + filters ──────────────────────────────────────────────────────
document.getElementById('searchBox').addEventListener('input',function(){searchQuery=this.value.trim();render();});
document.querySelectorAll('.fchip').forEach(c=>{c.addEventListener('click',function(){document.querySelectorAll('.fchip').forEach(x=>x.classList.remove('active'));this.classList.add('active');activeType=this.dataset.type;render();});});

// ── ZIP download helpers ──────────────────────────────────────────────────
function base64ToBytes(b64){const bin=atob(b64);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return bytes;}
function strToBytes(s){return new TextEncoder().encode(s);}

// Minimal ZIP builder (stored, no compression — works for all file types)
function buildZip(entries){
  // entries: [{name, data: Uint8Array}]
  const localHeaders=[];
  const centralDir=[];
  let offset=0;

  function u16(n){return[n&0xff,(n>>8)&0xff];}
  function u32(n){return[n&0xff,(n>>8)&0xff,(n>>16)&0xff,(n>>24)&0xff];}

  function crc32(bytes){
    let c=0xFFFFFFFF;
    for(let i=0;i<bytes.length;i++){c^=bytes[i];for(let j=0;j<8;j++)c=(c>>>1)^(c&1?0xEDB88320:0);}
    return(c^0xFFFFFFFF)>>>0;
  }

  for(const {name,data} of entries){
    const nameBytes=strToBytes(name);
    const crc=crc32(data);
    const size=data.length;
    const local=[0x50,0x4b,0x03,0x04,20,0,0,0,0,0,0,0,0,0,...u32(crc),...u32(size),...u32(size),...u16(nameBytes.length),0,0,...nameBytes,...data];
    const central=[0x50,0x4b,0x01,0x02,20,0,20,0,0,0,0,0,0,0,0,0,...u32(crc),...u32(size),...u32(size),...u16(nameBytes.length),0,0,0,0,0,0,0,0,...u32(0),...u32(offset),...nameBytes];
    localHeaders.push(local);
    centralDir.push(central);
    offset+=local.length;
  }

  const cdSize=centralDir.reduce((a,b)=>a+b.length,0);
  const eocd=[0x50,0x4b,0x05,0x06,0,0,0,0,...u16(entries.length),...u16(entries.length),...u32(cdSize),...u32(offset),0,0];
  const allBytes=[...localHeaders.flat(),...centralDir.flat(),...eocd];
  return new Uint8Array(allBytes);
}

function sanitizePath(url, pageUrl){
  try{
    const u=new URL(url);
    const pageU=new URL(pageUrl);
    // Include subdomain in path if different from page host
    const host=u.hostname;
    let path=u.pathname;
    if(path==='/'||!path)path='/index.html';
    // Remove leading slash
    path=path.replace(/^\//,'');
    // If on different host/subdomain, prefix with hostname
    if(host!==pageU.hostname) path=host+'/'+path;
    // Ensure no double slashes
    path=path.replace(/\/+/g,'/');
    // Add extension if missing
    if(!/\.[a-zA-Z0-9]+$/.test(path)) path+='/index.html';
    return path;
  }catch(e){ return 'file_'+Math.random().toString(36).slice(2); }
}

async function fetchFileViaBackground(url){
  return new Promise(res=>{
    chrome.runtime.sendMessage({action:'fetchFile',url},r=>res(r||{ok:false,error:'no response'}));
  });
}

// ── Download selected files as ZIP ────────────────────────────────────────
async function downloadSelectedAsZip(fileList, zipName){
  const files = fileList || Array.from(selectedFiles).map(i=>allData.files[i]).filter(Boolean);
  if(!files.length){alert('No files selected.');return;}
  const name = zipName || 'page-export.zip';

  // Use export tab progress if available
  showProgress('Downloading '+files.length+' files…');
  const entries=[];
  const pageUrl = allData?._url||currentTab?.url||'';

  for(let i=0;i<files.length;i++){
    const f=files[i];
    logLine(`[${i+1}/${files.length}] ${getName(f.url)}`);
    setProgress(i/files.length);
    if(f.url==='[srcdoc]'&&f.srcdoc){
      entries.push({name:`srcdoc_${i}.html`,data:strToBytes(f.srcdoc)});
      continue;
    }
    if(f.url.startsWith('data:')){
      const m=f.url.match(/^data:[^;]+;base64,(.+)/);
      if(m) entries.push({name:`data_${i}.bin`,data:base64ToBytes(m[1])});
      continue;
    }
    try{
      const result=await fetchFileViaBackground(f.url);
      if(result.ok){
        const path=sanitizePath(f.url,pageUrl);
        entries.push({name:path,data:base64ToBytes(result.base64)});
        logLine(`  ✓ ${path}`,'ok');
      } else {
        logLine(`  ✗ ${f.url.slice(0,60)} — ${result.error}`,'err');
      }
    }catch(e){ logLine(`  ✗ ${e.message}`,'err'); }
  }

  if(!entries.length){logLine('Nothing downloaded.','err');return;}

  setProgress(1);
  logLine(`Building ZIP with ${entries.length} files…`,'info');

  const zip=buildZip(entries);
  const blob=new Blob([zip],{type:'application/zip'});
  const dataUrl=await blobToDataUrl(blob);
  chrome.runtime.sendMessage({action:'downloadBlob',dataUrl,filename:name,saveAs:true});
  logLine(`✓ ZIP ready: ${name}`,'ok');
  setProgress(1,true);
}

function blobToDataUrl(blob){return new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(blob);});}

// ── Export Tab ────────────────────────────────────────────────────────────
let progressBar=null,progressFill=null,progressText=null,exportLog=null;

function showProgress(msg){
  if(!progressBar){
    progressBar=document.querySelector('.progress-bar');
    progressFill=document.querySelector('.progress-fill');
    progressText=document.querySelector('.progress-text');
    exportLog=document.querySelector('.export-log');
  }
  if(progressBar){progressBar.style.display='block';progressText.style.display='block';exportLog.style.display='block';}
  if(progressText) progressText.textContent=msg;
  if(exportLog) exportLog.innerHTML='';
}
function setProgress(pct,done){
  if(progressFill) progressFill.style.width=(pct*100)+'%';
  if(done&&progressText) progressText.textContent='Done!';
}
function logLine(text,cls){
  if(!exportLog){exportLog=document.querySelector('.export-log');}
  if(!exportLog)return;
  exportLog.style.display='block';
  const d=document.createElement('div');d.className='log-line'+(cls?' '+cls:'');d.textContent=text;
  exportLog.appendChild(d);exportLog.scrollTop=exportLog.scrollHeight;
}

function renderExportTab(){
  const panel=document.getElementById('exportPanel');
  if(!allData){panel.innerHTML=`<div class="empty"><span class="big">📦</span>Scan the page first.</div>`;return;}
  const pageUrl=allData._url||currentTab?.url||'';
  let domain='';try{domain=new URL(pageUrl).hostname;}catch(e){}
  const repoName=domain.replace(/\./g,'-')||'page-export';
  const total=allData.files.length;
  const selCount=selectedFiles.size;

  panel.innerHTML=`
    <div class="export-card">
      <div class="section-title">📦 Export as ZIP <span class="badge">${total} files</span></div>
      <div class="export-desc">
        Download all files on this page as a .zip archive, preserving the folder structure.
        Works across subdomains — files from <em>sub.domain.com</em> are placed in a subfolder.
      </div>
      <div class="export-options">
        <label class="option-row"><input type="checkbox" id="expAll" checked> All files (${total})</label>
        <label class="option-row"><input type="checkbox" id="expSel"${selCount?' checked':''}> Selected files only (${selCount||0} selected)</label>
        <label class="option-row"><input type="checkbox" id="expEmbeds"${(allData.embeds||[]).length?' checked':''}> Include embed HTML blocks (${(allData.embeds||[]).length})</label>
        <div class="option-row">Filename: <input type="text" id="zipName" value="${repoName}.zip"></div>
      </div>
      <button class="export-btn btn-zip" id="doZip">↓ Download ZIP</button>
      <div class="progress-bar"><div class="progress-fill" style="width:0%"></div></div>
      <div class="progress-text"></div>
      <div class="export-log"></div>
    </div>

    <div class="export-card">
      <div class="section-title">🐙 Export for GitHub <span class="badge">repo-ready</span></div>
      <div class="export-desc">
        Creates a ZIP structured as a GitHub repository with an <code>index.html</code>, relative paths,
        and a <code>README.md</code>. Upload it to GitHub and the site will work as a GitHub Pages site.
      </div>
      <div class="export-options">
        <div class="option-row">Repo name: <input type="text" id="repoName" value="${repoName}"></div>
        <label class="option-row"><input type="checkbox" id="ghPages" checked> Add GitHub Pages config</label>
        <label class="option-row"><input type="checkbox" id="ghReadme" checked> Generate README.md</label>
        <label class="option-row"><input type="checkbox" id="rewritePaths" checked> Rewrite URLs to relative paths</label>
      </div>
      <button class="export-btn btn-github" id="doGithub">🐙 Export for GitHub</button>
    </div>`;

  progressBar=panel.querySelector('.progress-bar');
  progressFill=panel.querySelector('.progress-fill');
  progressText=panel.querySelector('.progress-text');
  exportLog=panel.querySelector('.export-log');

  panel.querySelector('#expAll').addEventListener('change',function(){if(this.checked)panel.querySelector('#expSel').checked=false;});
  panel.querySelector('#expSel').addEventListener('change',function(){if(this.checked)panel.querySelector('#expAll').checked=false;});

  panel.querySelector('#doZip').addEventListener('click',async()=>{
    const useAll=panel.querySelector('#expAll').checked;
    const useEmbeds=panel.querySelector('#expEmbeds').checked;
    const zipName=panel.querySelector('#zipName').value||'export.zip';
    let files=useAll?allData.files:Array.from(selectedFiles).map(i=>allData.files[i]).filter(Boolean);
    if(useEmbeds&&(allData.embeds||[]).length){
      (allData.embeds||[]).forEach((em,i)=>{ files=files.concat([{url:'[srcdoc]',srcdoc:em.html,ext:'html',cat:'Embed',type:'html',size:em.html.length,_name:`embed-${i+1}.html`}]); });
    }
    await downloadSelectedAsZip(files,zipName);
  });

  panel.querySelector('#doGithub').addEventListener('click',async()=>{
    await exportForGithub(
      panel.querySelector('#repoName').value||repoName,
      panel.querySelector('#ghPages').checked,
      panel.querySelector('#ghReadme').checked,
      panel.querySelector('#rewritePaths').checked
    );
  });
}

async function exportForGithub(repoName, addPages, addReadme, rewritePaths){
  showProgress('Preparing GitHub export…');
  const files=allData.files;
  const pageUrl=allData._url||currentTab?.url||'';
  const entries=[];
  const urlToPath={};

  // Fetch all files
  for(let i=0;i<files.length;i++){
    const f=files[i];
    logLine(`[${i+1}/${files.length}] ${getName(f.url)}`);
    setProgress(i/files.length);
    if(f.url==='[srcdoc]'||f.url.startsWith('data:')||f.url.startsWith('javascript:')) continue;
    try{
      const result=await fetchFileViaBackground(f.url);
      if(result.ok){
        const path=sanitizePath(f.url,pageUrl);
        urlToPath[f.url]=path;
        entries.push({name:path,data:base64ToBytes(result.base64)});
        logLine(`  ✓ ${path}`,'ok');
      }else{logLine(`  ✗ ${getName(f.url)} — ${result.error}`,'err');}
    }catch(e){logLine(`  ✗ ${e.message}`,'err');}
  }

  // Get page HTML and rewrite paths
  logLine('Fetching page HTML…','info');
  try{
    const htmlResult=await fetchFileViaBackground(pageUrl);
    if(htmlResult.ok){
      let html=new TextDecoder().decode(base64ToBytes(htmlResult.base64));
      if(rewritePaths){
        // Rewrite absolute URLs to relative
        Object.entries(urlToPath).forEach(([url,path])=>{
          html=html.split(url).join(path);
        });
      }
      entries.push({name:'index.html',data:strToBytes(html)});
      logLine('  ✓ index.html','ok');
    }
  }catch(e){logLine('  ! Could not fetch page HTML','err');}

  if(addPages){
    entries.push({name:'_config.yml',data:strToBytes(`theme: null\n`)});
  }
  if(addReadme){
    const readme=`# ${repoName}\n\nExported from [${pageUrl}](${pageUrl}) using Page File Reader.\n\n## Files\n${entries.map(e=>`- \`${e.name}\``).join('\n')}\n\n## Deploy\nEnable GitHub Pages in repo Settings → Pages → main branch.\n`;
    entries.push({name:'README.md',data:strToBytes(readme)});
  }

  setProgress(1);
  logLine(`Building ZIP with ${entries.length} files…`,'info');
  const zip=buildZip(entries);
  const blob=new Blob([zip],{type:'application/zip'});
  const dataUrl=await blobToDataUrl(blob);
  chrome.runtime.sendMessage({action:'downloadBlob',dataUrl,filename:repoName+'.zip',saveAs:true});
  logLine(`✓ ${repoName}.zip ready for GitHub!`,'ok');
  setProgress(1,true);
}

// ── AI Query Tab ──────────────────────────────────────────────────────────
async function callClaude(systemPrompt, userMessage){
  const resp=await fetch('https://api.anthropic.com/v1/messages',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      model:'claude-sonnet-4-20250514',
      max_tokens:1000,
      system:systemPrompt,
      messages:[{role:'user',content:userMessage}]
    })
  });
  const data=await resp.json();
  return data.content?.map(c=>c.text||'').join('')||'';
}

function addMessage(role, html){
  const msgs=document.getElementById('aiMessages');
  const d=document.createElement('div');d.className=`msg ${role}`;d.innerHTML=html;
  msgs.appendChild(d);msgs.scrollTop=msgs.scrollHeight;
  return d;
}

async function handleAiQuery(query){
  if(!query.trim())return;
  const btn=document.getElementById('aiSend');
  btn.disabled=true;
  addMessage('user',escHtml(query));
  const thinking=addMessage('ai','<span class="thinking">Thinking…</span>');

  const fileSummary=(allData?.files||[]).map(f=>`${f.cat}|${f.type}|${getName(f.url)}|${f.url}`).join('\n');
  const system=`You are a file assistant for a browser extension. The user is on page: ${currentTab?.url||'unknown'}.
Here are all files found on the page (category|type|name|url):
${fileSummary||'No files scanned yet.'}

When the user asks to download or export files, respond with JSON:
{"action":"download","files":[{"url":"...","name":"..."}...],"zipName":"...","message":"..."}

When the user asks questions about the files, respond in plain text.
Keep responses concise. For download requests, pick only the files that match the query.`;

  try{
    const reply=await callClaude(system,query);
    thinking.remove();

    // Try parsing as JSON action
    let parsed=null;
    try{
      const jsonMatch=reply.match(/\{[\s\S]*\}/);
      if(jsonMatch) parsed=JSON.parse(jsonMatch[0]);
    }catch(e){}

    if(parsed?.action==='download'&&parsed.files?.length){
      const fileList=parsed.files.map(f=>{
        // Find matching file in allData
        const found=(allData?.files||[]).find(af=>af.url===f.url)||{url:f.url,cat:'Other',type:'other',ext:''};
        return found;
      });
      const msgHtml=`${escHtml(parsed.message||'Found these files:')}<div class="msg-files">${
        fileList.map((f,i)=>`<div class="msg-file-item"><span class="msg-file-name">${escHtml(getName(f.url))}</span><button class="msg-file-dl" data-fidx="${i}">↓</button></div>`).join('')
      }</div><br><button class="msg-file-dl" style="padding:4px 10px;font-size:9px" id="dlAllAi">↓ Download all as ZIP</button>`;
      const msgEl=addMessage('ai',msgHtml);
      msgEl.querySelectorAll('[data-fidx]').forEach(btn=>{
        btn.addEventListener('click',()=>{
          const f=fileList[+btn.dataset.fidx];
          chrome.tabs.create({url:f.url});
        });
      });
      msgEl.querySelector('#dlAllAi')?.addEventListener('click',()=>{
        downloadSelectedAsZip(fileList, parsed.zipName||'ai-export.zip');
        // Switch to export tab to show progress
        document.querySelector('[data-tab="export"]').click();
      });
    }else{
      addMessage('ai',escHtml(reply).replace(/\n/g,'<br>'));
    }
  }catch(e){
    thinking.remove();
    addMessage('ai',`<span style="color:var(--red)">Error: ${escHtml(e.message)}</span>`);
  }
  btn.disabled=false;
}

document.getElementById('aiSend').addEventListener('click',()=>{
  const input=document.getElementById('aiInput');
  handleAiQuery(input.value);
  input.value='';
});
document.getElementById('aiInput').addEventListener('keydown',function(e){
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();document.getElementById('aiSend').click();}
});

// ── Scan ──────────────────────────────────────────────────────────────────
async function doScan(){
  const btn=document.getElementById('scanBtn');
  btn.disabled=true;btn.textContent='…';
  document.getElementById('mainArea').innerHTML=`<div class="empty"><span class="big">⏳</span>Scanning…</div>`;
  try{
    let resp;
    try{
      resp=await new Promise((res,rej)=>{chrome.tabs.sendMessage(currentTab.id,{action:'scanFiles'},r=>{if(chrome.runtime.lastError)rej(chrome.runtime.lastError);else res(r);});});
    }catch(e){
      await chrome.scripting.executeScript({target:{tabId:currentTab.id},files:['content.js']});
      await new Promise(r=>setTimeout(r,500));
      resp=await new Promise((res,rej)=>{chrome.tabs.sendMessage(currentTab.id,{action:'scanFiles'},r=>{if(chrome.runtime.lastError)rej(chrome.runtime.lastError);else res(r);});});
    }
    if(resp?.success){
      allData=resp.data;
      allData._url=resp.url;
      activeCategory='all-files';
      render();
    }
  }catch(e){
    document.getElementById('mainArea').innerHTML=`<div class="empty"><span class="big">❌</span>${escHtml(e.message)}</div>`;
  }
  btn.disabled=false;btn.textContent='↺ RESCAN';
}

// ── Init ──────────────────────────────────────────────────────────────────
(async()=>{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  currentTab=tab;
  const t=tab?.title||tab?.url||'';
  document.getElementById('pageTitle').textContent=t.length>50?t.slice(0,50)+'…':t;
  document.getElementById('scanBtn').addEventListener('click',doScan);
})();
