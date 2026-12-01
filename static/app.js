const $ = (s) => document.querySelector(s);
const dropzone = $("#dropzone"), input = $("#file-input"), workspace = $("#workspace"), intro = $("#intro");
let state = { files: [], assets: [], session: "", active: 0, mode: "visual" };
let toastTimer;
function toast(message) { const el=$("#toast"); el.textContent=message; el.classList.add("show"); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove("show"),2800); }
function esc(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function isImageKey(key) { return /image|photo|picture|preview|thumbnail|cover|attachment|media/i.test(String(key)); }
function isUrl(value) { return typeof value === "string" && /^https?:\/\//i.test(value); }
function assetFor(value) {
  if (typeof value !== "string") return null;
  const normalized=value.replace(/^\.\//,"").replace(/^\//,"");
  return state.assets.find(a => a.name === normalized || a.name.endsWith("/"+normalized) || a.name.split("/").pop()===normalized.split("/").pop());
}
function mediaMarkup(key, value) {
  const values = Array.isArray(value) ? value : [value], found=[];
  for (const v of values) {
    if (typeof v === "string") {
      const asset=assetFor(v);
      if (asset) found.push({url:asset.url,download:asset.url.replace("/api/asset/","/api/download/"),name:asset.name});
      else if (isUrl(v)) found.push({url:v,download:v,name:v.split("/").pop().split("?")[0]||"image"});
    } else if (v && typeof v === "object") {
      for (const val of Object.values(v)) if (typeof val==="string" && (isUrl(val)||assetFor(val))) {
        const a=assetFor(val); found.push({url:a?a.url:val,download:a?a.url.replace("/api/asset/","/api/download/"):val,name:a?a.name:"image"});
      }
    }
  }
  if (!found.length) return "";
  return '<div class="media-grid">'+found.slice(0,12).map(m=>'<div class="media-item"><img loading="lazy" src="'+esc(m.url)+'" alt="'+esc(key)+'" onerror="this.parentElement.style.display=\'none\'"><a class="media-download" href="'+esc(m.download)+'" download>↓ Save</a></div>').join("")+'</div>';
}
function flattenMeta(obj) {
  const entries=[];
  for (const [k,v] of Object.entries(obj)) if (v!==null && typeof v!=="object" && /date|time|created|published|author|owner|likes|views|comments|reposts|url|link|id|type|status/i.test(k)) entries.push([k,v]);
  return entries.slice(0,12);
}
function findText(obj) {
  for (const [k,v] of Object.entries(obj)) if (/^(text|message|content|caption|description|body|post_text)$/i.test(k) && typeof v==="string" && v.trim()) return [k,v];
  return null;
}
function renderPost(obj, title) {
  const text=findText(obj), titleValue=obj.title || obj.name || obj.subject || title, media=[];
  for (const [k,v] of Object.entries(obj)) if (isImageKey(k)) media.push(mediaMarkup(k,v));
  const meta=flattenMeta(obj);
  const textHtml=text?'<div class="post-body">'+esc(text[1])+'</div>':"";
  return '<article class="post-card"><div class="post-head"><div><div class="post-kicker">CONTENT PREVIEW</div><div class="post-title">'+esc(titleValue)+'</div></div><span class="type-pill">Structured data</span></div>'+textHtml+(meta.length?'<div class="post-meta">'+meta.map(([k,v])=>'<span class="meta-chip">'+esc(k)+' · '+esc(v)+'</span>').join("")+'</div>':"")+media.join("")+'</article>';
}
function renderValue(key,value,depth=0) {
  if (depth>8) return '<span class="kv-value">Nested value hidden</span>';
  if (value===null || typeof value!=="object") {
    if (typeof value==="string" && isUrl(value)) return '<a class="kv-value" href="'+esc(value)+'" target="_blank" rel="noreferrer">'+esc(value)+'</a>';
    return '<span class="kv-value">'+esc(value===null?"null":value)+'</span>';
  }
  if (Array.isArray(value)) return '<div class="kv-value nested-list">'+value.slice(0,100).map((v,i)=>'<div class="array-item"><span class="kv-key">['+i+']</span>'+renderValue(String(i),v,depth+1)+'</div>').join("")+(value.length>100?'<small>… '+(value.length-100)+' more items</small>':"")+'</div>';
  return '<div class="kv-value nested-list">'+Object.entries(value).slice(0,150).map(([k,v])=>'<div class="array-item"><div class="kv-key">'+esc(k)+'</div>'+renderValue(k,v,depth+1)+'</div>').join("")+'</div>';
}
function renderDocument(doc,title,index) {
  if (doc===null || doc===undefined) return '<div class="data-card"><h3>Empty document</h3></div>';
  if (Array.isArray(doc)) return '<div class="data-card"><div class="data-card-head"><h3>'+esc(title)+' · '+(index+1)+'</h3><span class="type-pill">Array · '+doc.length+' items</span></div>'+renderValue("items",doc)+'</div>';
  if (typeof doc!=="object") return '<div class="data-card"><div class="data-card-head"><h3>'+esc(title)+'</h3><span class="type-pill">'+typeof doc+'</span></div>'+renderValue("value",doc)+'</div>';
  const hasContent=findText(doc), hasMedia=Object.keys(doc).some(isImageKey);
  let html="";
  if (hasContent || hasMedia) html+=renderPost(doc,title);
  const filtered=Object.fromEntries(Object.entries(doc).filter(([k])=>!(hasContent&&/^(text|message|content|caption|description|body|post_text)$/i.test(k)) && !(hasMedia&&isImageKey(k))));
  if (Object.keys(filtered).length) html+='<section class="data-card"><div class="data-card-head"><h3>'+(hasContent||hasMedia?"More details":esc(title))+'</h3><span class="type-pill">Object · '+Object.keys(doc).length+' fields</span></div><div class="kv-list">'+Object.entries(filtered).map(([k,v])=>'<div class="kv-key">'+esc(k)+'</div>'+renderValue(k,v)).join("")+'</div></section>';
  return html || '<div class="data-card">'+renderValue("data",doc)+'</div>';
}
function renderSidebar() {
  const query=$("#file-search").value.toLowerCase();
  $("#file-list").innerHTML=state.files.map((f,i)=>({f,i})).filter(x=>x.f.name.toLowerCase().includes(query)).map(({f,i})=>'<button class="file-item '+(i===state.active?"active":"")+'" data-index="'+i+'"><span class="file-glyph">Y</span><span class="file-name">'+esc(f.name)+'</span><span class="file-count">'+(f.documentsCount||0)+'</span></button>').join("");
  $("#file-list").querySelectorAll(".file-item").forEach(btn=>btn.addEventListener("click",()=>{state.active=Number(btn.dataset.index);renderSidebar();renderCurrent();}));
}
function renderCurrent() {
  const file=state.files[state.active]; if(!file)return;
  $("#current-file-name").textContent=file.name;
  const area=$("#document-area");
  if(file.error){area.innerHTML='<div class="error-card">'+esc(file.error)+'</div>';return;}
  if(state.mode==="raw"){area.innerHTML='<pre class="raw-view">'+esc(file.raw||"")+'</pre>';return;}
  const docs=file.documents||[];
  area.innerHTML=docs.length?docs.map((d,i)=>renderDocument(d,file.name,i)).join(""):'<div class="empty-state"><div class="empty-symbol">∅</div><h2>No content found.</h2><p>This YAML file contains no documents.</p></div>';
}
function setMode(mode){state.mode=mode;document.querySelectorAll(".view-button").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));renderCurrent();}
async function uploadFiles(files) {
  if(!files || !files.length)return;
  const form=new FormData(); Array.from(files).forEach(f=>form.append("files",f));
  const button=$("#browse-button"); if(button){button.disabled=true;button.textContent="Reading files…";}
  try{
    const response=await fetch("/api/upload",{method:"POST",body:form}), result=await response.json();
    if(!response.ok)throw new Error(result.detail||"Upload failed.");
    state={files:result.files,assets:result.assets,session:result.session,active:0,mode:"visual"};
    intro.classList.add("hidden");workspace.classList.remove("hidden");
    $("#archive-summary").textContent=result.summary.files+" YAML files · "+result.summary.documents+" documents · "+result.summary.images+" images";
    document.querySelectorAll(".view-button").forEach(b=>b.classList.toggle("active",b.dataset.mode==="visual"));
    renderSidebar();renderCurrent();
    toast("Loaded "+result.summary.files+" YAML file"+(result.summary.files===1?"":"s")+".");
  }catch(err){toast(err.message||"Something went wrong.");}
  finally{if(button){button.disabled=false;button.innerHTML='Choose files <span>↗</span>';}}
}
$("#browse-button").addEventListener("click",()=>input.click());
input.addEventListener("change",()=>{uploadFiles(input.files);input.value="";});
$("#new-upload").addEventListener("click",()=>input.click());
$("#file-search").addEventListener("input",renderSidebar);
document.querySelectorAll(".view-button").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
["dragenter","dragover"].forEach(event=>dropzone.addEventListener(event,e=>{e.preventDefault();dropzone.classList.add("dragover");}));
["dragleave","drop"].forEach(event=>dropzone.addEventListener(event,e=>{e.preventDefault();dropzone.classList.remove("dragover");}));
dropzone.addEventListener("drop",e=>uploadFiles(e.dataTransfer.files));
