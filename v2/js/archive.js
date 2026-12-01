(() => {
"use strict";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let api=null, media=[], people=[], albums=[], exhibits=[], timeline=[], selected=new Set();
const $=s=>document.querySelector(s);
const kindLabel=k=>({photo:"Photograph",video:"Video",audio:"Audio",document:"Document"}[k]||"Family media");
const dateLabel=v=>v?new Date(v+"T12:00:00").toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"}):"Date not recorded";
function signed(path){return api.getFamilyMediaUrl(path)}
function mediaKind(row){const m=row.mime_type||"";if(m.startsWith("video/"))return "video";if(m.startsWith("audio/"))return "audio";if(row.media_type==="document"||m==="application/pdf")return "document";return "photo"}
async function load(){
const [m,p,a,e,t]=await Promise.all([
api.client.from("family_archive_media").select("*").eq("family_id",api.state.family.id).order("taken_on",{ascending:false,nullsFirst:false}).limit(500),
api.client.from("family_history_people").select("id,full_name,display_name,birth_date,death_date,biography,photo_path").eq("family_id",api.state.family.id).order("full_name"),
api.client.from("family_memory_albums").select("id,title,description").eq("family_id",api.state.family.id).order("title"),
api.client.from("family_legacy_exhibits").select("*").eq("family_id",api.state.family.id).order("created_at",{ascending:false}),
api.client.from("family_timeline_events").select("*").eq("family_id",api.state.family.id).order("event_date",{ascending:true}).limit(500)
]);
for(const [name,r] of [["archive media",m],["family members",p],["albums",a],["museum exhibits",e],["timeline",t]])if(r.error)throw new Error("Unable to load "+name+": "+r.error.message);
media=m.data||[];people=p.data||[];albums=a.data||[];exhibits=e.data||[];timeline=t.data||[];
const personMap=new Map(people.map(x=>[x.id,x.display_name||x.full_name]));
$("#archive-person").innerHTML='<option value="">Everyone in the family</option>'+people.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.display_name||x.full_name)+'</option>').join("");
$("#exhibit-person").innerHTML='<option value="">Family-wide exhibit</option>'+people.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.display_name||x.full_name)+'</option>').join("");
$("#archive-album").innerHTML='<option value="">All albums</option>'+albums.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.title)+'</option>').join("");
const count={photo:0,video:0,audio:0,person:people.length};media.forEach(x=>count[mediaKind(x)]++);
$("#archive-stats").innerHTML=[[""+count.photo,"Photographs"],[""+count.video,"Videos"],[""+count.audio,"Audio recordings"],[""+count.person,"Family history profiles"]].map(x=>'<div class="stat"><strong>'+x[0]+'</strong><span>'+x[1]+'</span></div>').join("");
render();renderTimeline();renderExhibits();
}
function filtered(){const q=$("#archive-search").value.trim().toLowerCase(),person=$("#archive-person").value,album=$("#archive-album").value,type=$("#archive-kind").value;return media.filter(x=>(!q||[x.file_name,x.caption,x.mime_type].some(v=>String(v||"").toLowerCase().includes(q)))&&(!person||x.history_person_id===person)&&(!album||x.album_id===album)&&(!type||mediaKind(x)===type))}
async function render(){
const rows=filtered();$("#archive-result-count").textContent=rows.length+" of "+media.length+" archive items";const gallery=$("#archive-gallery");
if(!rows.length){gallery.innerHTML='<div class="empty archive-empty">No items match these filters. Add photographs, recordings and documents in Memories & Media.</div>';renderPicks(rows);return}
const selectedPerson=people.find(p=>p.id===$("#archive-person").value);gallery.innerHTML=(selectedPerson?'<section class="card archive-person-profile"><div class="eyebrow">INDIVIDUAL FAMILY ARCHIVE</div><h2>'+esc(selectedPerson.display_name||selectedPerson.full_name)+'</h2><div class="record-meta">'+(selectedPerson.birth_date?dateLabel(selectedPerson.birth_date):'Birth date not recorded')+(selectedPerson.death_date?' — '+dateLabel(selectedPerson.death_date):'')+'</div><p>'+esc(selectedPerson.biography||'Photographs, recordings and memories connected to this family member.')+'</p></section>':'')+'<div class="archive-masonry">'+rows.map(x=>{const k=mediaKind(x),person=people.find(p=>p.id===x.history_person_id),album=albums.find(a=>a.id===x.album_id);return '<article class="archive-item" data-item="'+esc(x.id)+'"><div class="archive-media" data-media-id="'+esc(x.id)+'"><div class="archive-placeholder">'+(k==="video"?"▶":k==="audio"?"♫":k==="document"?"▤":"▧")+'</div></div><div class="archive-item-copy"><span class="record-meta">'+kindLabel(k).toUpperCase()+'</span><h3>'+esc(x.caption||x.file_name||"Untitled memory")+'</h3><p>'+esc([person?.display_name||person?.full_name,album?.title,dateLabel(x.taken_on)].filter(Boolean).join(" · "))+'</p><button class="button small" type="button" data-person="'+esc(x.history_person_id||"")+'">Open person's archive</button></div></article>'}).join("")+'</div>';
await Promise.all(rows.map(async x=>{const k=mediaKind(x);try{const url=await signed(x.file_path);const el=gallery.querySelector('[data-media-id="'+CSS.escape(x.id)+'"]');if(!el)return;el.innerHTML=k==="video"?'<video controls preload="metadata" src="'+esc(url)+'"></video>':k==="audio"?'<audio controls preload="none" src="'+esc(url)+'"></audio>':k==="document"?'<a class="archive-document" target="_blank" rel="noopener" href="'+esc(url)+'">Open document ↗</a>':'<a class="archive-lightbox" href="'+esc(url)+'" target="_blank" rel="noopener"><img loading="lazy" src="'+esc(url)+'" alt="'+esc(x.caption||x.file_name||"Family photograph")+'"></a>'}catch{} }));
gallery.querySelectorAll("[data-person]").forEach(b=>b.addEventListener("click",()=>{if(!b.dataset.person){api.toast("This item is not linked to a family-history person yet.",true);return}$("#archive-person").value=b.dataset.person;$("#archive-search").value="";$("#archive-album").value="";$("#archive-kind").value="";render();$("#archive-person").scrollIntoView({behavior:"smooth",block:"center"})}));
renderPicks(rows);
}
function renderPicks(rows){const box=$("#exhibit-picks");box.innerHTML=rows.slice(0,100).map(x=>'<label class="archive-pick"><input type="checkbox" value="'+esc(x.id)+'" '+(selected.has(x.id)?"checked":"")+'> <span>'+esc(x.caption||x.file_name||"Untitled item")+'</span></label>').join("")||'<p class="table-note">No matching items to select.</p>';box.querySelectorAll("input").forEach(c=>c.addEventListener("change",()=>{c.checked?selected.add(c.value):selected.delete(c.value)}))}
function renderTimeline(){const box=$("#archive-timeline");if(!timeline.length){box.innerHTML='<div class="empty">Family milestones will appear here as they are added to the timeline.</div>';return}box.innerHTML='<div class="timeline-line">'+timeline.map(x=>'<article class="timeline-entry"><div class="timeline-date">'+dateLabel(x.event_date)+'</div><div class="timeline-card"><span class="record-meta">'+esc(x.event_type||"FAMILY MILESTONE")+'</span><h3>'+esc(x.title)+'</h3><p>'+esc(x.description||"")+'</p></div></article>').join("")+'</div>'}
function renderExhibits(){
const box=$("#archive-exhibits");
if(!exhibits.length){box.innerHTML='<div class="empty">No museum exhibits yet. Curate the first family story using the form.</div>';return}
const canShare=["owner","admin","adult"].includes(String(api.state.role||"").toLowerCase());
box.innerHTML=exhibits.map(x=>{
 const person=people.find(p=>p.id===x.history_person_id);
 const ids=Array.isArray(x.items?.media_ids)?x.items.media_ids:[];
 const shareButton=canShare&&x.status==="published"?'<button class="button small" type="button" data-share-exhibit="'+esc(x.id)+'">Create guest link</button>':"";
 return '<article class="card exhibit-card"><div class="eyebrow">FAMILY MUSEUM · '+esc((x.access_level||"private").toUpperCase())+'</div><h3>'+esc(x.title)+'</h3><p>'+esc(x.description||"")+'</p><div class="record-meta">'+ids.length+' selected items'+(person?" · Featuring "+esc(person.display_name||person.full_name):"")+'</div><div class="exhibit-actions"><button class="button small" type="button" data-open-exhibit="'+esc(x.id)+'">Explore exhibit</button>'+shareButton+'</div></article>';
}).join("");
box.querySelectorAll("[data-open-exhibit]").forEach(b=>b.addEventListener("click",()=>openExhibit(b.dataset.openExhibit)));
box.querySelectorAll("[data-share-exhibit]").forEach(b=>b.addEventListener("click",()=>createGuestShare(b.dataset.shareExhibit)));
}
async function openExhibit(id){const x=exhibits.find(v=>v.id===id);if(!x)return;const ids=Array.isArray(x.items?.media_ids)?x.items.media_ids:[];const chosen=media.filter(m=>ids.includes(m.id));if(!chosen.length){api.toast("This exhibit has no linked archive items yet.",true);return}const area=$("#archive-gallery");$("#archive-search").value="";$("#archive-person").value="";$("#archive-album").value="";$("#archive-kind").value="";area.innerHTML='<section class="card exhibit-open"><button id="close-exhibit" class="button small">← Back to full archive</button><div class="eyebrow">CURATED FAMILY EXHIBIT</div><h2>'+esc(x.title)+'</h2><p>'+esc(x.description||"")+'</p><div id="exhibit-media" class="archive-masonry"></div></section>';$("#close-exhibit").onclick=render;const wrap=$("#exhibit-media");for(const item of chosen){const k=mediaKind(item);const card=document.createElement("article");card.className="archive-item";card.innerHTML='<div class="archive-media"><div class="archive-placeholder">Loading…</div></div><div class="archive-item-copy"><span class="record-meta">'+kindLabel(k).toUpperCase()+'</span><h3>'+esc(item.caption||item.file_name||"Family memory")+'</h3><p>'+dateLabel(item.taken_on)+'</p></div>';wrap.append(card);try{const url=await signed(item.file_path);card.querySelector(".archive-media").innerHTML=k==="video"?'<video controls src="'+esc(url)+'"></video>':k==="audio"?'<audio controls src="'+esc(url)+'"></audio>':k==="document"?'<a class="archive-document" target="_blank" rel="noopener" href="'+esc(url)+'">Open document ↗</a>':'<img src="'+esc(url)+'" alt="'+esc(item.caption||"Family photograph")+'">'}catch{card.querySelector(".archive-media").textContent="Media currently unavailable"}}}

async function createGuestShare(exhibitId){
const daysRaw=prompt("Guest link expiry in days (1–365):","30");if(daysRaw===null)return;
const days=Math.min(365,Math.max(1,Number(daysRaw)||30));
const viewsRaw=prompt("Maximum views? Leave blank for unlimited views:","");
if(viewsRaw===null)return;
const allowDownload=confirm("Allow guests to download the approved exhibit files?");
try{
const result=await api.mediaRequest("create-share",{exhibit_id:exhibitId,expires_days:days,max_views:viewsRaw.trim()?Number(viewsRaw):null,allow_download:allowDownload});
const url=new URL("archive-share.html",location.href);url.hash="token="+encodeURIComponent(result.token);
await navigator.clipboard.writeText(url.href);
api.toast("Guest link created and copied. It expires "+dateLabel(result.share.expires_at.slice(0,10))+".");
}catch(err){api.toast(err.message||"Unable to create guest link.",true)}
}
async function createExhibit(ev){ev.preventDefault();const title=$("#exhibit-title").value.trim(),description=$("#exhibit-description").value.trim(),person=$("#exhibit-person").value,access=$("#exhibit-access").value,ids=[...selected];if(!ids.length){api.toast("Select at least one item from the archive.",true);return}const slug=title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,100)+"-"+Math.random().toString(36).slice(2,7);const payload={family_id:api.state.family.id,title,slug,description,history_person_id:person||null,access_level:access,status:"published",items:{media_ids:ids},created_by:api.state.user.id,updated_by:api.state.user.id};const btn=$("#archive-exhibit-form button[type=submit]");btn.disabled=true;$("#exhibit-status").textContent="Saving exhibit…";try{const {data,error}=await api.client.from("family_legacy_exhibits").insert(payload).select("*").single();if(error)throw error;exhibits.unshift(data);selected.clear();$("#archive-exhibit-form").reset();renderPicks(filtered());renderExhibits();$("#exhibit-status").textContent="Exhibit saved. Its archive items remain private.";api.toast("Family museum exhibit created.")}catch(err){$("#exhibit-status").textContent=err.message;api.toast(err.message,true)}finally{btn.disabled=false}}
function init(context){api=context;if(!["owner","admin","adult"].includes(String(api.state.role||"").toLowerCase())){$(".archive-curator")?.classList.add("hidden");}load().catch(err=>{const box=$("#archive-gallery");if(box)box.innerHTML='<div class="notice error">'+esc(err.message)+'</div>';api.toast(err.message,true)});["#archive-search","#archive-person","#archive-album","#archive-kind"].forEach(sel=>$(sel).addEventListener(sel==="#archive-search"?"input":"change",render));$("#archive-reset").addEventListener("click",()=>{$("#archive-search").value="";$("#archive-person").value="";$("#archive-album").value="";$("#archive-kind").value="";render()});$("#archive-exhibit-form").addEventListener("submit",createExhibit)}
window.RiehleArchive={init};
})();