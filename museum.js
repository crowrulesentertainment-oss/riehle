(()=>{
"use strict";
const root=document.getElementById("museum-content");
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl=v=>{try{const u=new URL(v);return ["https:","http:"].includes(u.protocol)?u.href:null;}catch{return null;}};
const date=v=>{if(!v)return "";const d=new Date(v+"T00:00:00");return Number.isNaN(d.valueOf())?esc(v):d.toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"});};
async function start(){
try{
if(!window.supabase||!window.RIEHLE_HUB_CONFIG)throw new Error("Museum configuration is unavailable.");
const cfg=window.RIEHLE_HUB_CONFIG,db=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey);
const slug=new URLSearchParams(location.search).get("slug");
let query=db.from("family_legacy_exhibits").select("id,slug,title,description,access_level,status,cover_path,items,published_at").eq("status","published");
if(slug)query=query.eq("slug",slug);else query=query.eq("access_level","public").order("published_at",{ascending:false});
const {data,error}=await query;if(error)throw error;
if(!data?.length){root.innerHTML='<div class="museum-state">No published exhibit is available here. Family-only exhibits require an authorized family session.</div><a class="museum-back" href="family.html">Return to the Family Hub</a>';return;}
const withCovers=await Promise.all(data.map(async e=>{let cover=null;if(e.cover_path){const {data:d}=await db.storage.from("family-exhibits").createSignedUrl(e.cover_path,3600);cover=d?.signedUrl||null;}return {...e,cover};}));
if(slug){const e=withCovers[0];root.innerHTML='<article class="museum-detail"><a class="museum-back" href="museum.html">← All public exhibits</a><div class="museum-tag">Family collection · '+esc(e.access_level==="public"?"Public exhibit":"Family exhibit")+'</div><h1>'+esc(e.title)+'</h1><p>'+esc(e.description)+'</p>'+(e.cover?'<img class="museum-detail-cover" src="'+esc(e.cover)+'" alt="Cover for '+esc(e.title)+'">':"")+(e.items||[]).map((it,i)=>'<section class="museum-item"><div class="museum-tag">'+esc(it.type||"Family history")+(it.date?" · "+date(it.date):"")+'</div><h2>'+esc(it.title)+'</h2>'+(it.subtitle?'<div>'+esc(it.subtitle)+'</div>':"")+(it.body?'<p>'+esc(it.body)+'</p>':"")+(it.audio_public_path?'<div data-audio-path="'+esc(it.audio_public_path)+'"></div>':"")+(safeUrl(it.source_url)?'<a href="'+esc(safeUrl(it.source_url))+'" target="_blank" rel="noopener noreferrer">View source ↗</a>':"")+'</section>').join("")+'</article>';root.querySelectorAll('[data-audio-path]').forEach(async el=>{const {data,error}=await db.storage.from('family-exhibits').createSignedUrl(el.dataset.audioPath,3600);if(!error&&data?.signedUrl)el.innerHTML='<audio controls preload="none" src="'+esc(data.signedUrl)+'"></audio><div class="museum-tag">Oral history recording</div>';});return;}
root.innerHTML='<div class="museum-grid">'+withCovers.map(e=>'<article class="museum-card" data-slug="'+esc(e.slug)+'">'+(e.cover?'<img src="'+esc(e.cover)+'" alt="Cover for '+esc(e.title)+'" loading="lazy">':'<div style="height:210px;display:grid;place-items:center;font-size:42px;color:#b99b60">✧</div>')+'<div class="museum-card-body"><div class="museum-tag">Family collection</div><h2>'+esc(e.title)+'</h2><p>'+esc(e.description||"Explore this family history collection.")+'</p><span class="museum-tag">Explore exhibit →</span></div></article>').join("")+'</div>';
root.querySelectorAll("[data-slug]").forEach(card=>card.addEventListener("click",()=>location.href="museum.html?slug="+encodeURIComponent(card.dataset.slug)));
}catch(err){console.error(err);root.innerHTML='<div class="museum-state museum-error">'+esc(err.message||"The museum could not be loaded.")+'</div>';}
}
start();
})();