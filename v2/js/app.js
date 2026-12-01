(() => {
"use strict";
const cfg=window.RIEHLE_HUB_CONFIG||{};
const client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey);
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const state={user:null,family:null,member:null,role:null,families:[],module:null};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const slug=v=>String(v||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,".").replace(/^\.|\.$/g,"");
function toast(msg,bad=false){const el=$("#toast");if(!el)return;el.textContent=msg;el.classList.remove("hidden","error");if(bad)el.classList.add("error");setTimeout(()=>el.classList.add("hidden"),4500)}
const THEMES=["pnw","tacoma","raven","christmas","halloween","thanksgiving","spring","summer","winter","auto"];
const themeOptions=[["auto","Automatic seasonal"],["pnw","Pacific Northwest Cinematic"],["tacoma","Futuristic Tacoma"],["raven","Cinematic Ravens"],["christmas","Christmas Wonderland"],["halloween","Halloween After Dark"],["thanksgiving","Thanksgiving Gathering"],["spring","Spring Awakening"],["summer","Summer Adventures"],["winter","Winter Wonderland"]];
function resolveTheme(v){if(v!=="auto")return v;const month=new Date().getMonth();return month===11||month<=1?"winter":month<=4?"spring":month<=7?"summer":"thanksgiving"}
function themeInit(){const saved=localStorage.getItem("riehle-theme-v2")||"pnw";const selected=THEMES.includes(saved)?saved:"pnw";document.body.dataset.theme=resolveTheme(selected);$$("[id=theme-select],#theme-select-side").forEach(sel=>{sel.innerHTML=themeOptions.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join("");sel.value=selected;sel.addEventListener("change",()=>setTheme(sel.value))})}
function setTheme(value){const v=THEMES.includes(value)?value:"pnw";document.body.dataset.theme=resolveTheme(v);localStorage.setItem("riehle-theme-v2",v);$$("[id=theme-select],#theme-select-side").forEach(s=>s.value=v)}
function memberEmail(name){const x=slug(name);if(x.length<2||x.length>40)throw new Error("Enter the family login name shown in your invitation.");return x+"@members.riehle.invalid"}
function showError(el,msg){if(el){el.textContent=msg;el.classList.add("error")}}
async function boot(){
themeInit();
installGlobalNavigation();
initAmbient();
if($("#auth-form"))initAuth();
if($("#create-family-form"))$("#create-family-form").addEventListener("submit",createFamily);
const {data:{user}}=await client.auth.getUser();state.user=user;
if(!user){if(document.body.dataset.protected==="true")location.href=(location.pathname.includes("/pages/")?"../login.html":"./login.html");return}
const {data,error}=await client.from("family_members").select("id,family_id,user_id,display_name,role,status,families(id,name,timezone)").eq("user_id",user.id).eq("status","active");
if(error){toast(error.message,true);return}
state.families=(data||[]).map(r=>({member:r,family:r.families})).filter(x=>x.family);
if(!state.families.length){if($("#no-family"))$("#no-family").classList.remove("hidden");return}
const saved=localStorage.getItem("riehle-family-v2");
const chosen=state.families.find(x=>x.family.id===saved)||state.families[0];
state.member=chosen.member;state.family=chosen.family;state.role=chosen.member.role;
localStorage.setItem("riehle-family-v2",state.family.id);
if($("#member-name"))$("#member-name").textContent=state.member.display_name;
if($("#family-name"))$("#family-name").textContent=state.family.name;
if($("#family-switcher"))renderFamilySwitcher();
if($("#dashboard-root"))loadDashboard();
if(document.body.dataset.module){loadModulePage(document.body.dataset.module);if(document.body.dataset.module==="heritage"){loadFamilyTree();loadFamilyMap()}if(document.body.dataset.module==="calendar")loadFamilyCalendar()}
if($("#sign-out"))$("#sign-out").addEventListener("click",async()=>{await client.auth.signOut();location.href=(location.pathname.includes("/pages/")?"../index.html":"./index.html")});
if($("#invite-form"))$("#invite-form").addEventListener("submit",createInvite);
if($("#save-family-name"))$("#save-family-name").addEventListener("click",saveFamilyName);
}
function initAuth(){
const mode=$("#login-mode"),form=$("#auth-form"),msg=$("#auth-message");
let currentMode="manager";
$$("[data-login-mode]").forEach(b=>b.addEventListener("click",()=>{currentMode=b.dataset.loginMode;$$("[data-login-mode]").forEach(x=>x.classList.toggle("active",x===b));$("#manager-fields").classList.toggle("hidden",currentMode!=="manager");$("#member-fields").classList.toggle("hidden",currentMode!=="member");$("#login-identity").required=currentMode==="manager";$("#member-identity").required=currentMode==="member"}));
form.addEventListener("submit",async e=>{e.preventDefault();msg.textContent="Signing in…";msg.classList.remove("error");try{const email=currentMode==="manager"?$("#login-identity").value.trim():memberEmail($("#member-identity").value);const {error}=await client.auth.signInWithPassword({email,password:$("#login-password").value});if(error)throw error;location.href="./hub.html"}catch(err){showError(msg,err.message)}});
const inviteToken=new URLSearchParams(location.hash.slice(1)).get("invite");
if(inviteToken){client.functions.invoke("family-member-setup",{body:{action:"preview",invite_token:inviteToken}}).then(({data,error})=>{if(error||!data?.ok)throw new Error(data?.error||error?.message||"Invalid invitation");$("#invite-setup").classList.remove("hidden");$("#invite-display").textContent=data.display_name;$("#invite-family").textContent=data.family_name;$("#invite-login").textContent=data.login_name;$("#invite-setup-form").addEventListener("submit",async e=>{e.preventDefault();const p=$("#invite-password").value;if(p!==$("#invite-confirm").value){showError($("#invite-message"),"Passwords do not match.");return}const r=await client.functions.invoke("family-member-setup",{body:{action:"setup",invite_token:inviteToken,password:p}});if(r.error||r.data?.error){showError($("#invite-message"),r.data?.error||r.error.message);return}$("#member-identity").value=data.login_name;$("#login-password").value=p;$("#invite-message").textContent="Family login created. Sign in with your family name and password.";history.replaceState(null,"",location.pathname)}).catch(err=>showError($("#auth-message"),err.message))}).catch(err=>showError(msg,err.message))}
}
async function createFamily(e){e.preventDefault();const name=$("#new-family-name").value.trim(),display=$("#new-display-name").value.trim();try{const {data,error}=await client.rpc("create_family",{p_name:name,p_display_name:display,p_timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||"America/Los_Angeles"});if(error)throw error;toast("Family space created.");location.reload()}catch(err){toast(err.message,true)}}
async function createInvite(e){e.preventDefault();if(state.role!=="owner"){toast("Only the family owner can invite members.",true);return}try{const {data,error}=await client.rpc("create_family_name_invitation",{p_family_id:state.family.id,p_display_name:$("#invite-display-name").value.trim(),p_role:$("#invite-role").value});if(error)throw error;const url=location.origin+location.pathname.replace(/hub\.html$/,"login.html")+"#invite="+data;$("#invite-result").innerHTML='<p class="success">Invitation created. Send this private link to the relative:</p><input readonly value="'+esc(url)+'"><button class="button small" id="copy-invite">Copy invitation link</button>';$("#copy-invite").addEventListener("click",()=>navigator.clipboard.writeText(url));toast("Invitation created.")}catch(err){toast(err.message,true)}}
async function saveFamilyName(){if(!["owner","admin"].includes(state.role)){toast("Administrator access required.",true);return}const name=$("#family-name-edit").value.trim();if(!name)return;const {error}=await client.from("families").update({name}).eq("id",state.family.id);if(error)toast(error.message,true);else{toast("Family name updated.");$("#family-name").textContent=name}}
function renderFamilySwitcher(){const s=$("#family-switcher");s.innerHTML=state.families.map(x=>'<option value="'+esc(x.family.id)+'">'+esc(x.family.name)+'</option>').join("");s.value=state.family.id;s.addEventListener("change",()=>{localStorage.setItem("riehle-family-v2",s.value);location.reload()})}
async function loadDashboard(){
const queries=["family_members","family_events","family_goals","family_announcements","family_memories","family_chores"];
const results=await Promise.all(queries.map(t=>client.from(t).select("*",{count:"exact",head:true}).eq("family_id",state.family.id)));
const ids=["stat-members","stat-events","stat-goals","stat-news","stat-memories","stat-chores"];
results.forEach((r,i)=>{const el=$("#"+ids[i]);if(el)el.textContent=r.count??"—"});
const {data:activity}=await client.from("family_activity_log").select("activity_type,summary,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(8);const activityBox=$("#recent-activity");if(activityBox)activityBox.innerHTML=(activity||[]).map(x=>'<article class="record"><div><strong>'+esc(x.summary)+'</strong><p>'+esc(x.activity_type)+' · '+new Date(x.created_at).toLocaleString()+'</p></div></article>').join("")||'<div class="empty">Family activity will appear here.</div>';
const {data:news}=await client.from("family_announcements").select("id,title,body,priority,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(5);
const box=$("#recent-news");if(box)box.innerHTML=(news||[]).map(x=>'<article class="record"><div><strong>'+esc(x.title)+'</strong><p>'+esc(x.body)+'</p><span class="record-meta">'+esc(x.priority)+' · '+new Date(x.created_at).toLocaleDateString()+'</span></div></article>').join("")||'<div class="empty">No family announcements yet.</div>';
}
async function loadModulePage(moduleId){
if(moduleId==="search"){loadUniversalSearch();return}
const def=window.RIEHLE_MODULES?.[moduleId];if(!def)return;
state.module=def;
if($("#page-title"))$("#page-title").textContent=def.title;if($("#page-desc"))$("#page-desc").textContent=def.description;
const area=$("#module-area");area.innerHTML="";
for(const feature of def.features){area.appendChild(await renderFeature(feature))}
}
async function loadUniversalSearch(){
const area=$("#module-area");if(!area)return;
area.innerHTML='<section class="card"><div class="eyebrow">SEARCH YOUR FAMILY ARCHIVE</div><h2>Find a person, place or memory</h2><form id="family-search-form" class="toolbar"><input class="search" id="family-search-query" placeholder="Search names, stories, events, records…" required><button class="button primary">Search family records</button></form><p class="table-note">Search respects the same family access permissions as the rest of the hub.</p><div id="family-search-results" class="record-list"><div class="empty">Enter a search term to begin.</div></div></section>';
$("#family-search-form").addEventListener("submit",async e=>{e.preventDefault();const q=$("#family-search-query").value.trim();if(q.length<2){toast("Enter at least two characters.",true);return}const results=$("#family-search-results");results.innerHTML='<div class="empty">Searching family records…</div>';const targets=[["family_members","display_name","Family directory","./family.html"],["family_events","title","Calendar","./calendar.html"],["family_special_dates","title","Calendar","./calendar.html"],["family_announcements","title","Communication","./communication.html"],["family_memories","title","Memories","./memories.html"],["family_ancestors","full_name","Heritage","./heritage.html"],["family_history_people","full_name","Heritage","./heritage.html"],["family_stories","title","Oral history","./oral-history.html"],["family_oral_histories","title","Oral history","./oral-history.html"],["family_legacy_exhibits","title","Museum","./museum.html"],["family_pets","name","Pets","./pets.html"],["family_trips","title","Travel","./travel.html"],["family_knowledge_resources","title","Knowledge","./education.html"],["family_goals","title","Goals","./goals.html"],["family_chores","title","Household","./household.html"],["family_documents","title","Documents","./communication.html"]];const found=await Promise.all(targets.map(async t=>{const {data,error}=await client.from(t[0]).select("*").eq("family_id",state.family.id).ilike(t[1],"%"+q+"%").limit(5);return error?[]:(data||[]).map(row=>({title:row[t[1]]||"Family record",detail:row.description||row.body||row.story||row.notes||row.location||"",category:t[2],href:t[3]}))}));const rows=found.flat();results.innerHTML=rows.map(x=>'<article class="record"><div><strong>'+esc(x.title)+'</strong><p>'+esc(x.detail)+'</p><span class="record-meta">'+esc(x.category)+'</span></div><a class="button small" href="'+x.href+'">Open section</a></article>').join("")||'<div class="empty">No matching family records were found.</div>'});
}
async function loadFamilyCalendar(){
const grid=$("#family-calendar-grid"),label=$("#calendar-month-label");if(!grid||!label)return;
let current=new Date();current.setDate(1);
const fmt=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const parseDate=s=>{if(!s)return null;const p=String(s).slice(0,10).split("-").map(Number);return new Date(p[0],p[1]-1,p[2])};
const render=async()=>{
const start=new Date(current.getFullYear(),current.getMonth(),1),end=new Date(current.getFullYear(),current.getMonth()+1,1),startIso=fmt(start),endIso=fmt(end);
label.textContent=current.toLocaleDateString(undefined,{month:"long",year:"numeric"});
const [events,special,celebrations,traditions]=await Promise.all([
client.from("family_events").select("title,starts_at,event_type,location").eq("family_id",state.family.id).gte("starts_at",start.toISOString()).lt("starts_at",end.toISOString()),
client.from("family_special_dates").select("title,occasion_date,occasion_type").eq("family_id",state.family.id).gte("occasion_date",startIso).lt("occasion_date",endIso),
client.from("family_celebrations").select("title,occasion_date,occasion_type").eq("family_id",state.family.id).gte("occasion_date",startIso).lt("occasion_date",endIso),
client.from("family_traditions").select("title,tradition_date,season").eq("family_id",state.family.id).gte("tradition_date",startIso).lt("tradition_date",endIso)
]);
const items={};const add=(date,item)=>{const d=fmt(date);(items[d]??=[]).push(item)};
(events.data||[]).forEach(x=>add(new Date(x.starts_at),{title:x.title,type:"event",detail:x.location||x.event_type||""}));
(special.data||[]).forEach(x=>add(parseDate(x.occasion_date),{title:x.title,type:"special",detail:x.occasion_type||""}));
(celebrations.data||[]).forEach(x=>add(parseDate(x.occasion_date),{title:x.title,type:"special",detail:x.occasion_type||""}));
(traditions.data||[]).forEach(x=>add(parseDate(x.tradition_date),{title:x.title,type:"tradition",detail:x.season||""}));
const offset=start.getDay(),days=new Date(current.getFullYear(),current.getMonth()+1,0).getDate(),cells=Math.ceil((offset+days)/7)*7,now=fmt(new Date());
grid.innerHTML=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(x=>'<div class="calendar-weekday">'+x+'</div>').join("");
for(let i=0;i<cells;i++){const date=new Date(current.getFullYear(),current.getMonth(),i-offset+1),key=fmt(date),outside=date.getMonth()!==current.getMonth(),entries=items[key]||[];grid.insertAdjacentHTML("beforeend",'<div class="calendar-cell '+(outside?"outside ":"")+(key===now?"today":"")+'"><div class="calendar-date">'+date.getDate()+'</div>'+entries.slice(0,4).map(x=>'<div class="calendar-item '+x.type+'" title="'+esc(x.detail)+'">'+esc(x.title)+'</div>').join("")+(entries.length>4?'<div class="calendar-item">+'+(entries.length-4)+' more</div>':"")+'</div>')}
};
$("#calendar-prev")?.addEventListener("click",()=>{current.setMonth(current.getMonth()-1);render()});
$("#calendar-next")?.addEventListener("click",()=>{current.setMonth(current.getMonth()+1);render()});
$("#calendar-today")?.addEventListener("click",()=>{current=new Date();current.setDate(1);render()});
await render();
}
async function loadFamilyTree(){
const box=$("#family-tree-list");if(!box)return;
const [people,links]=await Promise.all([client.from("family_ancestors").select("*").eq("family_id",state.family.id).order("birth_date"),client.from("family_ancestor_relationships").select("*").eq("family_id",state.family.id)]);
if(people.error||links.error){box.innerHTML='<div class="notice error">'+esc((people.error||links.error).message)+'</div>';return}
const all=people.data||[],rels=links.data||[];if(!all.length){box.innerHTML='<div class="empty">Add ancestor profiles below to begin building the family tree.</div>';return}
const groups={};all.forEach(p=>(groups[p.generation_label||"Generation not specified"]??=[]).push(p));
box.innerHTML=Object.entries(groups).map(([generation,items])=>'<details class="tree-generation" open><summary>'+esc(generation)+' · '+items.length+' people</summary>'+items.map(p=>{const related=rels.filter(r=>r.person_id===p.id||r.related_person_id===p.id).map(r=>{const other=all.find(x=>x.id===(r.person_id===p.id?r.related_person_id:r.person_id));return other?(r.relationship_type+": "+other.full_name):""}).filter(Boolean).join(" · ");return '<details class="tree-person"><summary>'+esc(p.full_name)+'</summary><p>'+esc([p.birth_date?"Born "+p.birth_date:"",p.death_date?"Died "+p.death_date:"",p.birth_place].filter(Boolean).join(" · "))+'</p><p>'+esc(related)+'</p><p>'+esc(p.biography||"")+'</p></details>'}).join("")+'</details>').join("");
}
async function loadFamilyMap(){
const mapEl=$("#family-map");if(!mapEl)return;if(!window.L){mapEl.innerHTML='<div class="empty">Map library unavailable. Historical place records can still be saved below.</div>';return}
const {data,error}=await client.from("family_history_events").select("title,event_date,location_name,latitude,longitude,description").eq("family_id",state.family.id).not("latitude","is",null).not("longitude","is",null).limit(100);
if(error){mapEl.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return}
const rows=data||[];if(!rows.length){mapEl.innerHTML='<div class="empty">Add latitude and longitude to a historical event to place it on the private family map.</div>';return}
const points=rows.map(x=>[Number(x.latitude),Number(x.longitude)]).filter(x=>Number.isFinite(x[0])&&Number.isFinite(x[1]));if(!points.length)return;
mapEl.innerHTML="";const map=window.L.map(mapEl).setView(points[0],5);window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:"&copy; OpenStreetMap contributors"}).addTo(map);
rows.forEach(x=>{if(x.latitude==null||x.longitude==null)return;window.L.marker([Number(x.latitude),Number(x.longitude)]).addTo(map).bindPopup("<strong>"+esc(x.title)+"</strong><br>"+esc(x.location_name||"")+"<br>"+esc(x.event_date||"")+"<br>"+esc(x.description||""))});
if(points.length>1)map.fitBounds(points,{padding:[25,25]});
}
function fieldHtml(f){const type=f.type||"text",req=f.required?"required":"",full=f.full?" full":"";let input="";
if(type==="textarea")input='<textarea name="'+f.name+'" '+req+' placeholder="'+esc(f.placeholder||"")+'"></textarea>';
else if(f.relation||f.relationTable)input='<select name="'+f.name+'" data-relation="'+esc(f.relation||"")+'" data-relation-table="'+esc(f.relationTable||"")+'" data-label-field="'+esc(f.labelField||"title")+'" '+req+'><option value="">Choose…</option></select>';else if(type==="select")input='<select name="'+f.name+'" '+req+'><option value="">Choose…</option>'+(f.options||[]).map(o=>'<option value="'+esc(o.value)+'">'+esc(o.label)+'</option>').join("")+'</select>';
else if(type==="file")input='<input name="'+f.name+'" type="file" '+(f.accept?'accept="'+esc(f.accept)+'"':"")+' '+req+'>';else input='<input name="'+f.name+'" type="'+type+'" '+req+' '+(f.step?'step="'+f.step+'"':'')+' placeholder="'+esc(f.placeholder||"")+'">';
return '<div class="field'+full+'"><label>'+esc(f.label)+(f.required?' *':'')+'</label>'+input+'</div>'}
async function renderFeature(feature){
const card=document.createElement("section");card.className="card";
card.innerHTML='<div class="eyebrow">'+esc(feature.kicker||"FAMILY COLLECTION")+'</div><h2>'+esc(feature.title)+'</h2><p>'+esc(feature.description||"Add and manage family records.")+'</p>';
if(feature.readOnly){card.innerHTML+='<div class="notice">This collection is displayed using your existing family permissions.</div>';const readList=document.createElement("div");readList.className="record-list";readList.innerHTML='<div class="empty">Loading records…</div>';card.append(readList);const {data,error}=await client.from(feature.table).select("*").eq("family_id",state.family.id).limit(60);if(error){readList.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return card}readList.innerHTML=(data||[]).map(row=>{const heading=row.display_name||row.title||row.full_name||row.name||row.summary||row.activity_type||"Family record";const detail=[row.role,row.status,row.summary,row.description,row.body,row.activity_type].filter(Boolean).join(" · ");return '<article class="record"><div><strong>'+esc(heading)+'</strong><p>'+esc(detail)+'</p></div></article>'}).join("")||'<div class="empty">No records to display.</div>';return card}
const form=document.createElement("form");form.className="form-grid";
form.innerHTML=(feature.fields||[]).map(fieldHtml).join("")+'<div class="field full"><button class="button primary" type="submit">Save '+esc(feature.singular||"record")+'</button></div>';
const relationFields=(feature.fields||[]).filter(f=>f.relation||f.relationTable);if(relationFields.length){const {data:members}=await client.from("family_members").select("id,user_id,display_name").eq("family_id",state.family.id).eq("status","active").order("display_name");for(const f of relationFields){const sel=form.querySelector('[name="'+f.name+'"]');if(!sel)continue;let opts=[];if(f.relation==="member")opts=(members||[]).map(x=>({value:x.id,label:x.display_name}));else if(f.relation==="user")opts=(members||[]).map(x=>({value:x.user_id,label:x.display_name}));else if(f.relationTable){const {data}=await client.from(f.relationTable).select("*").eq("family_id",state.family.id).limit(100);opts=(data||[]).map(x=>({value:x.id,label:x[f.labelField||"title"]||x.name||x.full_name||x.title||"Family record"}))}sel.innerHTML='<option value="">Choose…</option>'+opts.map(x=>'<option value="'+esc(x.value)+'">'+esc(x.label)+'</option>').join("")}}
(feature.fields||[]).filter(f=>f.type==="file"&&f.name==="audio_upload").forEach(f=>{const input=form.querySelector('[name="'+f.name+'"]'),wrap=input?.closest(".field");if(!input||!wrap)return;const btn=document.createElement("button");btn.type="button";btn.className="button small";btn.textContent="Record audio";wrap.append(btn);let recorder=null,stream=null,chunks=[];btn.addEventListener("click",async()=>{try{if(recorder&&recorder.state==="recording"){recorder.stop();btn.textContent="Preparing recording…";return}if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error("Audio recording is not supported in this browser.");stream=await navigator.mediaDevices.getUserMedia({audio:true});chunks=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const blob=new Blob(chunks,{type:recorder.mimeType||"audio/webm"});const file=new File([blob],"family-oral-history.webm",{type:blob.type});const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;btn.textContent="Recording ready — record again";status.textContent="Recording ready to upload with this family record."};recorder.start();btn.textContent="Stop recording"}catch(e){status.textContent=e.message;status.className="table-note error"}})});const status=document.createElement("p");status.className="table-note";
const list=document.createElement("div");list.className="record-list";list.innerHTML='<div class="empty">Loading records…</div>';
card.append(form,status,list);
const refresh=async()=>{
const {data,error}=await client.from(feature.table).select("*").eq("family_id",state.family.id).order(feature.orderBy||"created_at",{ascending:false}).limit(50);
if(error){list.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return}
const rows=data||[];const cards=await Promise.all(rows.map(async row=>{const title=row[feature.titleField||"title"]||row.name||row.item_name||row.full_name||row.file_name||row.task_title||row.gift_idea||row.activity_type||"Family record";const detail=(feature.summaryFields||["description","body","notes","story","details","destination","category","status","caption"]).map(k=>row[k]).filter(Boolean).slice(0,2).join(" · ");let media="";const addMedia=async(bucket,path,kind)=>{if(!path)return "";let url=path;if(!/^https?:\/\//i.test(path)){const signed=await client.storage.from(bucket).createSignedUrl(path,3600);if(signed.error)return "";url=signed.data.signedUrl}if(kind==="audio")return '<audio controls preload="none" src="'+esc(url)+'"></audio>';if(kind==="video")return '<video controls preload="metadata" src="'+esc(url)+'" style="max-width:100%;max-height:240px;border-radius:10px"></video>';return '<img loading="lazy" src="'+esc(url)+'" alt="'+esc(title)+'" style="max-width:220px;max-height:180px;object-fit:cover;border-radius:10px">'};if(feature.table==="family_archive_media")media=await addMedia("family-memories",row.file_path,(row.mime_type||"").startsWith("video/")?"video":"image");if(feature.table==="family_memories"){media=await addMedia("family-memories",row.photo_path,(row.media_mime_type||"").startsWith("video/")?"video":"image");media+=await addMedia("family-memories",row.recording_path,"audio")}if(feature.table==="family_oral_histories")media=await addMedia("family-memories",row.audio_url,"audio");if(feature.table==="family_messages"||feature.table==="family_direct_messages")media=await addMedia("family-communication",row.attachment_path,row.message_type==="voice"?"audio":"image");if(feature.table==="family_documents"&&row.storage_path){const signed=await client.storage.from("family-documents").createSignedUrl(row.storage_path,3600);if(!signed.error)media='<a class="button small" target="_blank" rel="noopener" href="'+esc(signed.data.signedUrl)+'">Open secure document · '+esc(row.file_name||"file")+'</a>'}const extra=feature.table==="family_grocery_items"?'<button class="button small" type="button" data-action="toggle-grocery" data-checked="'+(row.is_checked?"true":"false")+'">'+(row.is_checked?"Undo purchased":"Mark purchased")+'</button>':feature.table==="family_chores"&&row.is_active!==false?'<button class="button small" type="button" data-action="complete-chore">Done today</button>':"";return '<article class="record" data-id="'+esc(row.id)+'"><div><strong>'+esc(title)+'</strong><p>'+esc(detail)+'</p>'+media+'<span class="record-meta">'+(row.created_at?new Date(row.created_at).toLocaleDateString():"Family record")+'</span></div><div class="record-actions">'+extra+(feature.allowDelete!==false?'<button class="button small danger" type="button" data-delete="'+esc(row.id)+'" data-path1="'+esc(row.file_path||row.storage_path||row.photo_path||row.audio_url||row.attachment_path||row.recording_path||"")+'" data-path2="'+esc(row.recording_path||"")+'" data-bucket="'+(feature.table==="family_documents"?"family-documents":(feature.table==="family_messages"||feature.table==="family_direct_messages"?"family-communication":"family-memories"))+'">Delete</button>':"")+'</div></article>'}));list.innerHTML=cards.join("")||'<div class="empty">Nothing here yet. Add the first family record above.</div>';
list.querySelectorAll("[data-delete]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Delete this record? This cannot be undone."))return;const {error}=await client.from(feature.table).delete().eq("id",btn.dataset.delete).eq("family_id",state.family.id);if(error)toast(error.message,true);else{const paths=[btn.dataset.path1,btn.dataset.path2].filter(Boolean);if(paths.length)await client.storage.from(btn.dataset.bucket).remove([...new Set(paths)]);toast("Record deleted.");refresh()}}));
list.querySelectorAll('[data-action="toggle-grocery"]').forEach(btn=>btn.addEventListener("click",async()=>{const checked=btn.dataset.checked==="true";const {error}=await client.from("family_grocery_items").update({is_checked:!checked,checked_by:checked?null:state.user.id,checked_at:checked?null:new Date().toISOString()}).eq("id",btn.closest(".record").dataset.id).eq("family_id",state.family.id);if(error){toast(error.message,true);return}toast(checked?"Item returned to the list.":"Item marked purchased.");refresh()}));
list.querySelectorAll('[data-action="complete-chore"]').forEach(btn=>btn.addEventListener("click",async()=>{const choreId=btn.closest(".record").dataset.id;const {error}=await client.from("family_chore_completions").insert({family_id:state.family.id,chore_id:choreId,completion_date:new Date().toISOString().slice(0,10),completed_by:state.user.id});if(error){toast(error.code==="23505"?"This chore is already marked complete today.":error.message,true);return}toast("Chore marked complete.");refresh()}));
};
form.addEventListener("submit",async e=>{
e.preventDefault();const fd=new FormData(form),payload={family_id:state.family.id},uploaded=[];
try{
for(const field of feature.fields||[]){
if(field.type==="file"){const file=fd.get(field.name);if(!file||!file.size)continue;if(field.maxBytes&&file.size>field.maxBytes)throw new Error("The selected file is too large.");const bucket=field.bucket||"family-memories";const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");const path=state.family.id+"/"+state.user.id+"/"+crypto.randomUUID()+"-"+safe;const {error}=await client.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;uploaded.push({bucket,path});payload[field.storageField||field.name]=path;if(field.fileNameField)payload[field.fileNameField]=file.name;if(field.mimeField)payload[field.mimeField]=file.type;if(field.sizeField)payload[field.sizeField]=file.size;continue}
if(field.type==="checkbox"){payload[field.name]=fd.has(field.name);continue}
let value=fd.get(field.name);if(value===null||value==="")continue;if(field.type==="datetime-local")value=new Date(value).toISOString();if(field.type==="number")value=Number(value);payload[field.name]=value;
}
const auto=feature.auto||{};Object.entries(auto).forEach(([k,v])=>{payload[k]=v==="USER_ID"?state.user.id:v==="MEMBER_ID"?state.member.id:v==="NOW"?new Date().toISOString():v});
if(feature.userField&&!payload[feature.userField])payload[feature.userField]=state.user.id;
if(feature.createdBy!==false&&!payload.created_by&&feature.table!=="family_members")payload.created_by=state.user.id;
if(feature.table==="family_member_profiles"){payload.user_id=state.user.id;delete payload.created_by}
let result;if(feature.table==="family_member_profiles")result=await client.from(feature.table).upsert(payload,{onConflict:"family_id,user_id"});else result=await client.from(feature.table).insert(payload);
if(result.error)throw result.error;
form.reset();status.textContent="Saved successfully.";status.className="table-note success";toast("Family record saved.");refresh();
}catch(error){for(const file of uploaded)await client.storage.from(file.bucket).remove([file.path]);status.textContent=error.message||"Unable to save this record.";status.className="table-note error"}
});
await refresh();return card
}

function installGlobalNavigation(){
 const inPages=location.pathname.includes("/pages/"),base=inPages?"../":"./";
 const nav=$(".site-nav");if(nav)nav.innerHTML='<div class="shell site-nav-inner">'+[["hub.html","⌂","Home"],["pages/family.html","♧","Family"],["pages/calendar.html","▦","Calendar"],["pages/household.html","⌂","Chores"],["pages/planner.html","◷","Planner"],["pages/meals.html","♨","Meals"],["pages/groceries.html","🛒","Groceries"],["pages/journal.html","✎","Journal"],["pages/resolutions.html","✧","Goals"],["pages/education.html","▤","School"],["pages/crowrules.html","◈","CrowRules"],["pages/time-weather.html","☼","Weather"],["pages/heritage.html","⌘","Heritage"],["pages/memories.html","♡","Memories"],["pages/communication.html","✉","Connect"],["pages/admin.html","⚙","Admin"]].map(x=>'<a href="'+base+x[0]+'">'+x[1]+' '+x[2]+'</a>').join("")+'</div>';
 const mobile=$(".mobile-nav");if(mobile)mobile.innerHTML=[["hub.html","⌂","Home"],["pages/family.html","♧","Family"],["pages/calendar.html","▦","Calendar"],["pages/household.html","⌂","Chores"],["pages/planner.html","◷","Planner"],["pages/meals.html","♨","Meals"],["pages/groceries.html","🛒","Groceries"],["pages/journal.html","✎","Journal"],["pages/resolutions.html","✧","Goals"]].map(x=>'<a href="'+base+x[0]+'"><span>'+x[1]+'</span>'+x[2]+'</a>').join("");
 const top=$(".top-actions");if(top&&!$("#live-clock")){const c=document.createElement("span");c.className="status";c.id="live-clock";c.textContent="--:--";top.insertBefore(c,top.firstChild)}
 if(!$('link[rel="manifest"]')){const l=document.createElement("link");l.rel="manifest";l.href=inPages?"../manifest.webmanifest":"./manifest.webmanifest";document.head.append(l)}
 if("serviceWorker" in navigator)navigator.serviceWorker.register(inPages?"../sw.js":"./sw.js").catch(()=>{});
}
function initAmbient(){
 const tz="America/Los_Angeles",time=()=>new Intl.DateTimeFormat("en-US",{timeZone:tz,hour:"numeric",minute:"2-digit",second:"2-digit"}).format(new Date()),date=()=>new Intl.DateTimeFormat("en-US",{timeZone:tz,weekday:"long",month:"long",day:"numeric",year:"numeric"}).format(new Date());
 const tick=()=>{const t=time();$$("#live-clock,#clock-large").forEach(x=>x.textContent=t);if($("#today-date"))$("#today-date").textContent=date()};tick();setInterval(tick,1000);
 const box=$("#weather-summary");if(!box)return;
 const codes={0:"Clear sky",1:"Mainly clear",2:"Partly cloudy",3:"Overcast",45:"Fog",48:"Rime fog",51:"Light drizzle",53:"Drizzle",55:"Heavy drizzle",61:"Light rain",63:"Rain",65:"Heavy rain",71:"Light snow",73:"Snow",75:"Heavy snow",80:"Rain showers",81:"Rain showers",82:"Heavy showers",95:"Thunderstorms",96:"Thunderstorms",99:"Severe thunderstorms"};
 fetch("https://api.open-meteo.com/v1/forecast?latitude=47.2529&longitude=-122.4443&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=America%2FLos_Angeles&forecast_days=5").then(r=>{if(!r.ok)throw new Error("Weather unavailable");return r.json()}).then(data=>{const c=data.current||{};box.textContent=Math.round(c.temperature_2m)+"° · "+(codes[c.weather_code]||"Current conditions");if($("#weather-details"))$("#weather-details").textContent="Feels like "+Math.round(c.apparent_temperature)+"° · Humidity "+Math.round(c.relative_humidity_2m)+"% · Wind "+Math.round(c.wind_speed_10m)+" mph · Tacoma, Washington";if($("#weather-forecast")&&data.daily)$("#weather-forecast").innerHTML=data.daily.time.map((d,i)=>'<div class="forecast-day"><strong>'+new Date(d+"T12:00:00").toLocaleDateString("en-US",{weekday:"short",timeZone:tz})+'</strong><span>'+Math.round(data.daily.temperature_2m_max[i])+"° / "+Math.round(data.daily.temperature_2m_min[i])+"°</span><span>Rain "+(data.daily.precipitation_probability_max[i]??0)+"%</span></div>").join("")}).catch(()=>{box.textContent="Weather unavailable right now";if($("#weather-details"))$("#weather-details").textContent="The local clock is still available. Refresh to retry the forecast."});
}
document.addEventListener("DOMContentLoaded",()=>boot().catch(e=>toast(e.message||"Unable to start the family hub.",true)));
window.RiehleV2={client,state,setTheme,toast};
})();