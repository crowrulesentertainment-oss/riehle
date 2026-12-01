(() => {
"use strict";
const cfg=window.RIEHLE_HUB_CONFIG||{};
const client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey);
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const state={user:null,family:null,member:null,role:null,families:[],module:null};
const MEDIA_BUCKET="riehle-family-media",MEDIA_MAX_BYTES=50000000000;
let tusLoader=null;
async function mediaRequest(action,payload={}){
const {data:{session}}=await client.auth.getSession();
if(!session?.access_token)throw new Error("Your family session has expired. Please sign in again.");
const response=await fetch(cfg.mediaUrl+"/functions/v1/riehle-family-media",{method:"POST",headers:{apikey:cfg.mediaPublishableKey,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({action,...payload})});
let result={};try{result=await response.json()}catch{}
if(!response.ok||result.error)throw new Error(result.error||"Family media service request failed.");
return result;
}
async function getFamilyMediaUrl(path){
if(!path)return "";
if(/^https?:\/\//i.test(path))return path;
const result=await mediaRequest("download",{path});
if(!result?.signedUrl)throw new Error("CrowRules Storage did not return a playable media link.");
return result.signedUrl;
}
async function deleteFamilyMedia(path){
if(!path)return;
await mediaRequest("delete",{path});
}
async function ensureTus(){
if(window.tus?.Upload)return window.tus;
if(!tusLoader){tusLoader=new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/tus-js-client@4/dist/tus.min.js";script.onload=()=>window.tus?.Upload?resolve(window.tus):reject(new Error("Resumable upload library did not load."));script.onerror=()=>reject(new Error("Unable to load the resumable upload library."));document.head.appendChild(script)})}
return tusLoader;
}
async function uploadFamilyMedia(file){
if(file.size>MEDIA_MAX_BYTES)throw new Error("Files must be 50 GB or smaller.");
const tusLib=await ensureTus();
const ticket=await mediaRequest("create-upload",{family_id:state.family.id,filename:file.name,content_type:file.type||"application/octet-stream"});
const endpoint=cfg.mediaUrl.replace(".supabase.co",".storage.supabase.co")+"/storage/v1/upload/resumable/sign";
if(!ticket?.token||!ticket?.path)throw new Error("The secure upload ticket was incomplete. Please retry.");const signedToken=String(ticket.token).trim();const tokenParts=signedToken.split(".");if(tokenParts.length!==3||tokenParts.some(part=>!part))throw new Error("CrowRules Storage returned an invalid signed upload token. Diagnostic details: "+JSON.stringify(ticket.diagnostics||{}));console.info("[Riehle upload] signed ticket diagnostics",ticket.diagnostics||{tokenSegments:tokenParts.length,tokenLength:signedToken.length});
return await new Promise((resolve,reject)=>{
const upload=new tusLib.Upload(file,{endpoint,retryDelays:[0,3000,5000,10000,20000],headers:{apikey:cfg.mediaPublishableKey,"x-signature":signedToken},onBeforeRequest:req=>{req.setHeader("apikey",cfg.mediaPublishableKey);req.setHeader("x-signature",signedToken);const sent=req.getHeader("x-signature");console.info("[Riehle upload] TUS request diagnostics",{method:req.getMethod?.(),signaturePresent:!!sent,signatureLength:sent?.length||0,signatureSegments:typeof sent==="string"?sent.split(".").length:0,apikeyPresent:!!req.getHeader("apikey")});},metadata:{bucketName:MEDIA_BUCKET,objectName:ticket.path,contentType:file.type||"application/octet-stream",cacheControl:"3600"},uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,chunkSize:6*1024*1024,onError:error=>reject(error),onProgress:(sent,total)=>{const status=$("#record-status");if(status)status.textContent="Uploading to CrowRules Supabase… "+Math.floor(sent/total*100)+"%";},onSuccess:()=>resolve(ticket.path)});
upload.findPreviousUploads().then(previous=>{if(previous.length)upload.resumeFromPreviousUpload(previous[0]);upload.start()}).catch(reject);
});
}
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const slug=v=>String(v||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,".").replace(/^\.|\.$/g,"");
function toast(msg,bad=false){const el=$("#toast");if(!el)return;el.textContent=msg;el.classList.remove("hidden","error");if(bad)el.classList.add("error");setTimeout(()=>el.classList.add("hidden"),4500)}
function themeInit(){const saved=localStorage.getItem("riehle-theme-v2")||"pnw";document.body.dataset.theme=saved==="tacoma"?"tacoma":"pnw";const sel=$("#theme-select");if(sel){sel.value=document.body.dataset.theme;sel.addEventListener("change",()=>setTheme(sel.value))}}

function renderGlobalNavigation(){
const items=[
["home","⌂","Home",""],["directory","♧","Family","family.html"],["calendar","▦","Calendar","calendar.html"],["household","⌂","Household","household.html"],["goals","✧","Goals","goals.html"],["memories","♡","Memories","memories.html"],["archive","▣","Archive","archive.html"],["heritage","⌘","Heritage","heritage.html"],["oral","◉","Oral History","oral-history.html"],["museum","▣","Museum","museum.html"],["communication","✉","Connect","communication.html"],["finances","＄","Finances","finances.html"],["travel","⌖","Travel","travel.html"],["pets","♡","Pets","pets.html"],["education","✎","Education","education.html"],["emergency","✚","Emergency","emergency.html"],["health","＋","Care","health.html"],["vehicles","▤","Vehicles","vehicles.html"],["community","❖","Community","community.html"],["search","⌕","Search","search.html"],["admin","⚙","Admin","admin.html"]
];
const inPages=/\/v2\/pages\//.test(location.pathname);
const pageUrl=file=>inPages?"./"+file:"./pages/"+file;
const homeUrl=inPages?"../hub.html":"./hub.html";
const active=document.body.dataset.module||"home";
const desktop=$(".site-nav-inner");
if(desktop)desktop.innerHTML=items.map(([id,icon,label,file])=>'<a href="'+(file?pageUrl(file):homeUrl)+'" data-nav-module="'+id+'"'+(id===active?' aria-current="page" class="active"':'')+'>'+icon+' '+label+'</a>').join("");
const mobile=$(".mobile-nav");
if(mobile)mobile.innerHTML=items.map(([id,icon,label,file])=>'<a href="'+(file?pageUrl(file):homeUrl)+'" data-nav-module="'+id+'"'+(id===active?' aria-current="page" class="active"':'')+'><span>'+icon+'</span>'+label+'</a>').join("");
}

function withLoadTimeout(promise,label,ms=15000){
let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+" is taking too long. Check your connection and family access, then reload.")),ms)})]).finally(()=>clearTimeout(timer));
}
function showLoadError(target,error,label="This section"){
if(!target)return;
target.innerHTML='<div class="notice error"><strong>'+esc(label+' could not finish loading.')+'</strong><p>'+esc(error?.message||"Unexpected loading error.")+'</p><button class="button small" type="button" data-retry-load>Try again</button></div>';
target.querySelector("[data-retry-load]")?.addEventListener("click",()=>location.reload());
}
function setTheme(value){const v=value==="tacoma"?"tacoma":"pnw";document.body.dataset.theme=v;localStorage.setItem("riehle-theme-v2",v);const s=$("#theme-select");if(s)s.value=v}
function memberEmail(name){const x=slug(name);if(x.length<2||x.length>40)throw new Error("Enter the family login name shown in your invitation.");return x+"@members.riehle.invalid"}
function showError(el,msg){if(el){el.textContent=msg;el.classList.add("error")}}
async function boot(){
themeInit();
renderGlobalNavigation();
if($("#auth-form"))initAuth();
if($("#create-family-form"))$("#create-family-form").addEventListener("submit",createFamily);
const authResult=await withLoadTimeout(client.auth.getUser(),"Family sign-in check",15000);const user=authResult.data.user;state.user=user;
if(!user){if(document.body.dataset.protected==="true")location.href=(location.pathname.includes("/pages/")?"../login.html":"./login.html");return}
const {data,error}=await withLoadTimeout(client.from("family_members").select("id,family_id,user_id,display_name,role,status,families(id,name,timezone)").eq("user_id",user.id).eq("status","active"),"Loading your family membership",15000);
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
if($("#dashboard-root"))loadDashboard().catch(e=>{showLoadError($("#recent-news"),e,"Family dashboard");showLoadError($("#recent-activity"),e,"Family activity")});
if(document.body.dataset.module){if(document.body.dataset.module==="archive"&&window.RiehleArchive)window.RiehleArchive.init({client,state,getFamilyMediaUrl,mediaRequest,toast,esc});else loadModulePage(document.body.dataset.module).catch(e=>showLoadError($("#module-area"),e,"Family page"));if(document.body.dataset.module==="heritage"){loadFamilyTree().catch(e=>showLoadError($("#family-tree-list"),e,"Family tree"));loadFamilyMap().catch(e=>showLoadError($("#family-map"),e,"Family map"))}if(document.body.dataset.module==="calendar")loadFamilyCalendar().catch(e=>showLoadError($("#family-calendar-grid"),e,"Family calendar"))}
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
function localDate(d=new Date()){const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10)}
function weekStart(value){const d=new Date(value+"T12:00:00");const day=(d.getDay()+6)%7;d.setDate(d.getDate()-day);return localDate(d)}
function dateBounds(date){const start=new Date(date+"T00:00:00");const end=new Date(start);end.setDate(end.getDate()+1);return [start.toISOString(),end.toISOString()]}
async function loadPlanningCenter(){
const root=$("#planning-center");if(!root||!state.family||!state.user)return;
root.querySelectorAll("[data-default-today]").forEach(el=>{if(!el.value)el.value=localDate()});
const today=localDate(),weeklyDate=root.querySelector('[data-plan-form="weekly"] [name="date"]')?.value||today,week=weekStart(weeklyDate),weekEnd=new Date(week+"T12:00:00");weekEnd.setDate(weekEnd.getDate()+7);const endDate=localDate(weekEnd);
const [taskResult,journalResult,mealResult]=await Promise.all([
client.from("family_reminders").select("*").eq("family_id",state.family.id).eq("user_id",state.user.id).order("remind_at").limit(500),
client.from("family_journals").select("id,title,body,entry_date,created_at,updated_at").eq("family_id",state.family.id).eq("author_id",state.user.id).eq("visibility","private").order("entry_date",{ascending:false}).limit(12),
client.from("family_meal_plans").select("*").eq("family_id",state.family.id).gte("plan_date",week).lt("plan_date",endDate).order("plan_date").order("meal_type")
]);
for(const r of [taskResult,journalResult,mealResult])if(r.error)throw r.error;
const tasks=(taskResult.data||[]).filter(t=>t.remind_at),journals=journalResult.data||[],meals=mealResult.data||[];
const taskHtml=(items)=>items.length?items.map(t=>'<article class="planning-item '+(t.completed_at?"is-done":"")+'"><label class="planning-check"><input type="checkbox" data-task-done="'+esc(t.id)+'" '+(t.completed_at?"checked":"")+'><span><strong>'+esc(t.title)+'</strong><small>'+new Date(t.remind_at).toLocaleString([], {weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})+'</small>'+(t.details?'<small>'+esc(t.details)+'</small>':"")+'</span></label><button class="button small danger" type="button" data-task-delete="'+esc(t.id)+'" aria-label="Delete task">×</button></article>').join(""):'<div class="empty">Nothing planned here yet. Add a task above.</div>';
const dailyDate=root.querySelector('[data-plan-form="daily"] [name="date"]')?.value||today;
const [dayStart,dayEnd]=dateBounds(dailyDate);
root.querySelector('[data-plan-list="daily"]').innerHTML='<div class="planning-list-head">'+new Date(dailyDate+"T12:00:00").toLocaleDateString([], {weekday:"long",month:"long",day:"numeric"})+'</div>'+taskHtml(tasks.filter(t=>t.remind_at>=dayStart&&t.remind_at<dayEnd));
root.querySelector('[data-plan-list="weekly"]').innerHTML='<div class="planning-list-head">'+new Date(week+"T12:00:00").toLocaleDateString([], {month:"short",day:"numeric"})+' – '+new Date(endDate+"T12:00:00").toLocaleDateString([], {month:"short",day:"numeric"})+'</div>'+taskHtml(tasks);
root.querySelector('[data-journal-list]').innerHTML=journals.length?journals.map(j=>'<article class="planning-item journal-item"><div><strong>'+esc(j.title||"Journal entry")+'</strong><small>'+new Date(j.entry_date+"T12:00:00").toLocaleDateString()+'</small><p>'+esc(j.body).replace(/\n/g,"<br>")+'</p></div><div class="record-actions"><button class="button small" type="button" data-journal-edit="'+esc(j.id)+'">Edit</button><button class="button small danger" type="button" data-journal-delete="'+esc(j.id)+'">Delete</button></div></article>').join(""):'<div class="empty">Your private journal is ready for your first entry.</div>';
const mealGroups=["Breakfast","Lunch","Dinner","Snack"];
root.querySelector('[data-meal-list]').innerHTML=meals.length?mealGroups.map(type=>{const rows=meals.filter(m=>m.meal_type.toLowerCase()===type.toLowerCase());return rows.length?'<div class="planning-list-head">'+type+'</div>'+rows.map(m=>'<article class="planning-item"><div><strong>'+esc(m.title)+'</strong><small>'+new Date(m.plan_date+"T12:00:00").toLocaleDateString([], {weekday:"short",month:"short",day:"numeric"})+'</small>'+(m.notes?'<small>'+esc(m.notes)+'</small>':"")+(m.recipe_url?'<small><a href="'+esc(m.recipe_url)+'" target="_blank" rel="noopener">Recipe</a></small>':"")+'</div><button class="button small danger" type="button" data-meal-delete="'+esc(m.id)+'">×</button></article>').join(""):""}).join(""):'<div class="empty">No meals planned for this week yet.</div>';
}
async function loadDashboard(){
const queries=["family_members","family_events","family_goals","family_announcements","family_memories","family_chores"];
const results=await Promise.all(queries.map(t=>client.from(t).select("*",{count:"exact",head:true}).eq("family_id",state.family.id)));
const ids=["stat-members","stat-events","stat-goals","stat-news","stat-memories","stat-chores"];
results.forEach((r,i)=>{const el=$("#"+ids[i]);if(el)el.textContent=r.count??"—"});
const {data:activity}=await client.from("family_activity_log").select("activity_type,summary,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(8);const activityBox=$("#recent-activity");if(activityBox)activityBox.innerHTML=(activity||[]).map(x=>'<article class="record"><div><strong>'+esc(x.summary)+'</strong><p>'+esc(x.activity_type)+' · '+new Date(x.created_at).toLocaleString()+'</p></div></article>').join("")||'<div class="empty">Family activity will appear here.</div>';
const {data:news}=await client.from("family_announcements").select("id,title,body,priority,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(5);
const box=$("#recent-news");if(box)box.innerHTML=(news||[]).map(x=>'<article class="record"><div><strong>'+esc(x.title)+'</strong><p>'+esc(x.body)+'</p><span class="record-meta">'+esc(x.priority)+' · '+new Date(x.created_at).toLocaleDateString()+'</span></div></article>').join("")||'<div class="empty">No family announcements yet.</div>';
await loadPlanningCenter();
}
async function loadModulePage(moduleId){
if(moduleId==="search"){loadUniversalSearch();return}
const def=window.RIEHLE_MODULES?.[moduleId],area=$("#module-area");if(!area)return;
if(!def){showLoadError(area,new Error("This page is not registered in the family modules."),"Page");return}
if(def.adminOnly&&!["owner","admin"].includes(state.role)){area.innerHTML='<section class="card"><div class="eyebrow">RESTRICTED FAMILY AREA</div><h2>Administrator access required</h2><p>This section is available only to the family owner and administrators.</p></section>';return}
if(def.adultOnly&&!["owner","admin","adult"].includes(state.role)){area.innerHTML='<section class="card"><div class="eyebrow">ADULT FAMILY AREA</div><h2>Adult member access required</h2><p>This section is available only to adult family members and administrators.</p></section>';return}
state.module=def;const pageTitle=$("#page-title"),pageDesc=$("#page-desc");if(pageTitle)pageTitle.textContent=def.title;if(pageDesc)pageDesc.textContent=def.description;if(moduleId==="admin"){await loadAdminConsole(area);return;}
area.innerHTML='<section class="card"><div class="empty">Loading '+esc(def.title)+'…</div></section>';
const cards=await Promise.all((def.features||[]).map(async feature=>{
try{return await withLoadTimeout(renderFeature(feature),"Loading "+(feature.title||feature.table),18000)}
catch(error){const card=document.createElement("section");card.className="card";card.innerHTML='<h2>'+esc(feature.title||feature.table)+'</h2>';showLoadError(card,error,feature.title||feature.table);return card}
}));
area.replaceChildren(...cards);
}
async function loadAdminConsole(area){
if(!["owner","admin"].includes(state.role)){area.innerHTML='<section class="card"><h2>Administrator access required</h2><p>This private area is limited to family owners and administrators.</p></section>';return}
area.innerHTML='<section class="card admin-console"><div class="eyebrow">FAMILY CONTROL CENTER</div><h2>Family administration</h2><p>Manage people, access, invitations, settings, announcements and family records. Changes continue to respect your signed-in role and database permissions.</p><div class="toolbar admin-tabs"><button class="button small primary" data-admin-tab="overview">Overview</button><button class="button small" data-admin-tab="members">Members & roles</button><button class="button small" data-admin-tab="invites">Invitations</button><button class="button small" data-admin-tab="settings">Family settings</button><button class="button small" data-admin-tab="announcements">Announcements</button><button class="button small" data-admin-tab="activity">Activity log</button><button class="button small" data-admin-tab="content">All family sections</button></div><div id="admin-panel"><div class="empty">Loading administration…</div></div></section>';
const panel=$("#admin-panel"),tabs=$$(".admin-tabs [data-admin-tab]");
const canOwn=state.role==="owner";
async function loadTab(name){
tabs.forEach(b=>b.classList.toggle("primary",b.dataset.adminTab===name));
panel.innerHTML='<div class="empty">Loading '+esc(name)+'…</div>';
try{
if(name==="overview"){
const tables=["family_members","family_invitations","family_announcements","family_memories","family_events","family_documents","family_history_people","family_legacy_exhibits"];
const counts=await Promise.all(tables.map(t=>client.from(t).select("id",{count:"exact",head:true}).eq("family_id",state.family.id)));
const labels=["Members","Invitations","Announcements","Memories","Calendar events","Documents","Family history people","Museum exhibits"];
panel.innerHTML='<div class="grid stats-grid">'+counts.map((r,i)=>'<article class="card"><span class="eyebrow">'+labels[i]+'</span><h2>'+(r.error?"—":r.count??0)+'</h2></article>').join("")+'</div><div class="notice">Signed in as '+esc(state.member.display_name)+' · '+esc(state.role)+' · '+esc(state.family.name)+'</div><p>Use the controls above to manage family access and content. Counts are scoped to the active family.</p>';
}else if(name==="members"){
const {data,error}=await client.from("family_members").select("id,user_id,display_name,role,status,birthday,joined_at").eq("family_id",state.family.id).order("joined_at");
if(error)throw error;
const {data:profiles,error:profileError}=await client.from("family_member_profiles").select("user_id,biography,photo_path").eq("family_id",state.family.id);
if(profileError)throw profileError;
const profileByUser=Object.fromEntries((profiles||[]).map(p=>[p.user_id,p]));
const canManage=["owner","admin"].includes(state.role);
const memberCards=(data||[]).map(m=>{
const profile=profileByUser[m.user_id],self=m.user_id===state.user.id,isOwner=m.role==="owner";
const canChangeAccess=canOwn&&!self&&!isOwner;
const nameField=canManage?'<label class="member-edit-field">Display name<input class="theme-select" data-member-name="'+esc(m.id)+'" maxlength="100" required value="'+esc(m.display_name||"")+'"></label>':'';
const birthdayField=canManage?'<label class="member-edit-field">Birthday<input class="theme-select" type="date" data-member-birthday="'+esc(m.id)+'" value="'+esc(m.birthday||"")+'"></label>':'';
const roleField=canChangeAccess?'<label class="member-edit-field">Family role<select class="theme-select" data-member-role="'+esc(m.id)+'">'+(canOwn?'<option value="admin" '+(m.role==="admin"?"selected":"")+'>Administrator</option>':"")+'<option value="adult" '+(m.role==="adult"?"selected":"")+'>Adult</option><option value="member" '+(m.role==="member"?"selected":"")+'>Member</option><option value="relative" '+(m.role==="relative"?"selected":"")+'>Relative</option></select></label>':'';
const statusField=canChangeAccess?'<label class="member-edit-field">Membership status<select class="theme-select" data-member-status="'+esc(m.id)+'"><option value="active" '+(m.status==="active"?"selected":"")+'>Active</option><option value="suspended" '+(m.status==="suspended"?"selected":"")+'>Suspended</option></select></label>':'';
const biographyField=canManage?'<label class="member-edit-field member-edit-wide">Profile biography<textarea data-member-bio="'+esc(m.id)+'" rows="3" maxlength="2000">'+esc(profile?.biography||"")+'</textarea></label>':"";
const save=canManage?'<button class="button small primary" type="button" data-member-save="'+esc(m.id)+'">Save member</button>':"";
const photo=profile?.photo_path?'<span class="record-meta">Profile photo on file</span>':'';
return '<article class="record member-admin-card"><div class="member-admin-heading"><strong>'+esc(m.display_name||"Unnamed member")+'</strong><p>'+esc(m.role)+' · '+esc(m.status)+' · Joined '+(m.joined_at?new Date(m.joined_at).toLocaleDateString():"—")+'</p><span class="record-meta">'+esc(self?"Your account":isOwner?"Family owner":"Family account")+' · '+photo+'</span></div>'+(canManage?'<div class="member-admin-editor">'+nameField+birthdayField+roleField+statusField+biographyField+'<div class="member-admin-actions">'+save+'</div></div>':'')+'</article>';
}).join("");
panel.innerHTML='<div class="toolbar"><strong>'+(data||[]).length+' family member records</strong><span class="table-note">'+(canManage?"Member editing enabled · Existing family security policies remain active":"Read-only member directory")+'</span></div><div class="record-list">'+(memberCards||'<div class="empty">No members found.</div>')+'</div>';
panel.querySelectorAll("[data-member-save]").forEach(btn=>btn.addEventListener("click",async()=>{
const id=btn.dataset.memberSave,m=(data||[]).find(x=>String(x.id)===String(id));if(!m)return;
const profile=profileByUser[m.user_id],self=m.user_id===state.user.id,isOwner=m.role==="owner",canChangeAccess=canOwn&&!self&&!isOwner;
const display_name=panel.querySelector('[data-member-name="'+id+'"]')?.value.trim()||m.display_name;
const birthday=panel.querySelector('[data-member-birthday="'+id+'"]')?.value||null;
if(!display_name){toast("Member name cannot be blank.",true);return}
btn.disabled=true;btn.textContent="Saving…";
try{
const updates={display_name,birthday};
if(canChangeAccess){updates.role=panel.querySelector('[data-member-role="'+id+'"]')?.value||m.role;updates.status=panel.querySelector('[data-member-status="'+id+'"]')?.value||m.status}
const {error:memberError}=await client.from("family_members").update(updates).eq("id",id).eq("family_id",state.family.id);
if(memberError)throw memberError;
if(panel.querySelector('[data-member-bio="'+id+'"]')){
const biography=panel.querySelector('[data-member-bio="'+id+'"]').value;
const {error:bioError}=await client.from("family_member_profiles").upsert({family_id:state.family.id,user_id:m.user_id,biography,photo_path:profile?.photo_path||"",updated_by:state.user.id,updated_at:new Date().toISOString()},{onConflict:"family_id,user_id"});
if(bioError)throw bioError;
}
toast("Family member record saved.");await loadTab("members");
}catch(e){toast(e.message||"Unable to save this member.",true);btn.disabled=false;btn.textContent="Save member"}
}));
}else if(name==="invites"){
const {data,error}=await client.from("family_invitations").select("id,display_name,login_name,role,expires_at,accepted_at,revoked_at,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(100);
if(error)throw error;
const inviteCards=data.map(x=>{
const status=x.accepted_at?"Accepted":x.revoked_at?"Revoked":new Date(x.expires_at)<new Date()?"Expired":"Pending";
const revokeButton=!x.accepted_at&&!x.revoked_at&&canOwn?'<button class="button small danger" data-revoke-invite="'+esc(x.id)+'">Revoke</button>':"";
return '<article class="record"><div><strong>'+esc(x.display_name||x.login_name||"Family invitation")+'</strong><p>'+esc(x.role)+' · '+status+'</p><span class="record-meta">Created '+new Date(x.created_at).toLocaleDateString()+' · Expires '+new Date(x.expires_at).toLocaleDateString()+'</span></div><div class="record-actions">'+revokeButton+'</div></article>';
}).join("");
panel.innerHTML='<div class="card"><h3>Invite a family member</h3><p>Create a secure, single-use invitation link. The relative chooses their password when accepting.</p><form id="admin-invite-form" class="form-grid"><div class="field"><label>Family member name</label><input id="admin-invite-name" required maxlength="100" placeholder="Full name"></div><div class="field"><label>Initial role</label><select id="admin-invite-role"><option value="relative">Relative</option><option value="member">Member</option><option value="adult">Adult</option></select></div><div class="field full"><button class="button primary" type="submit" '+(canOwn?"":"disabled")+'>Create invitation link</button><p class="table-note">Only the family owner can issue invitations.</p></div></form><div id="admin-invite-result"></div></div><h3>Invitation history</h3><div class="record-list">'+(inviteCards||'<div class="empty">No invitations yet.</div>')+'</div>';
const form=$("#admin-invite-form");form?.addEventListener("submit",async e=>{e.preventDefault();if(!canOwn)return;const result=$("#admin-invite-result");try{const {data,error}=await client.rpc("create_family_name_invitation",{p_family_id:state.family.id,p_display_name:$("#admin-invite-name").value.trim(),p_role:$("#admin-invite-role").value});if(error)throw error;const url=new URL("../login.html",location.href).href+"#invite="+data;result.innerHTML='<div class="notice"><strong>Invitation created</strong><p>Share this private link with the family member. It is single-use and expires automatically.</p><input id="admin-invite-link" readonly value="'+esc(url)+'"><button class="button small" id="admin-copy-invite" type="button">Copy invitation link</button></div>';$("#admin-copy-invite").addEventListener("click",()=>navigator.clipboard.writeText(url));toast("Invitation created.")}catch(e){toast(e.message,true)}});
panel.querySelectorAll("[data-revoke-invite]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Revoke this invitation? Its link will stop working."))return;const {error}=await client.from("family_invitations").update({revoked_at:new Date().toISOString()}).eq("id",btn.dataset.revokeInvite).eq("family_id",state.family.id);if(error)toast(error.message,true);else{toast("Invitation revoked.");loadTab("invites")}}));
}else if(name==="settings"){
const {data,error}=await client.from("family_settings").select("preferences").eq("family_id",state.family.id).maybeSingle();if(error)throw error;
panel.innerHTML='<div class="card"><h3>Family identity</h3><form id="admin-settings-form" class="form-grid"><div class="field"><label>Family name</label><input id="admin-family-name" maxlength="120" required value="'+esc(state.family.name)+'"></div><div class="field"><label>Time zone</label><input id="admin-family-timezone" value="'+esc(state.family.timezone||"America/Los_Angeles")+'" placeholder="America/Los_Angeles"></div><div class="field full"><label>Family preferences (JSON)</label><textarea id="admin-family-prefs" rows="6">'+esc(JSON.stringify(data?.preferences||{},null,2))+'</textarea></div><div class="field full"><button class="button primary" type="submit">Save family settings</button></div></form><p class="table-note">Settings update the active family only. Existing member access policies remain unchanged.</p></div>';
$("#admin-settings-form").addEventListener("submit",async e=>{e.preventDefault();try{let preferences=JSON.parse($("#admin-family-prefs").value||"{}");if(!preferences||Array.isArray(preferences)||typeof preferences!=="object")throw new Error("Preferences must be a JSON object.");const name=$("#admin-family-name").value.trim(),timezone=$("#admin-family-timezone").value.trim();const [fam,set]=await Promise.all([client.from("families").update({name,timezone}).eq("id",state.family.id),client.from("family_settings").upsert({family_id:state.family.id,preferences,updated_by:state.user.id},{onConflict:"family_id"})]);if(fam.error)throw fam.error;if(set.error)throw set.error;state.family.name=name;state.family.timezone=timezone;if($("#family-name"))$("#family-name").textContent=name;toast("Family settings saved.")}catch(e){toast(e.message,true)}});
}else if(name==="announcements"){
const {data,error}=await client.from("family_announcements").select("id,title,body,priority,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(100);if(error)throw error;
panel.innerHTML='<div class="card"><h3 id="admin-announcement-heading">Create announcement</h3><form id="admin-announcement-form" class="form-grid"><div class="field"><label>Title</label><input id="admin-announcement-title" required></div><div class="field"><label>Priority</label><select id="admin-announcement-priority"><option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option></select></div><div class="field full"><label>Message</label><textarea id="admin-announcement-body" rows="4"></textarea></div><div class="field full"><button class="button primary">Publish announcement</button><button class="button" type="button" id="admin-announcement-cancel" hidden>Cancel edit</button></div></form></div><div class="record-list">'+data.map(x=>'<article class="record"><div><strong>'+esc(x.title)+'</strong><p>'+esc(x.body)+'</p><span class="record-meta">'+esc(x.priority)+' · '+new Date(x.created_at).toLocaleDateString()+'</span></div><div class="record-actions"><button class="button small" data-ann-edit="'+esc(x.id)+'">Edit</button><button class="button small danger" data-ann-delete="'+esc(x.id)+'">Delete</button></div></article>').join("")||'<div class="empty">No announcements yet.</div>';
let editing=null;const af=$("#admin-announcement-form");af.addEventListener("submit",async e=>{e.preventDefault();const payload={title:$("#admin-announcement-title").value.trim(),priority:$("#admin-announcement-priority").value,body:$("#admin-announcement-body").value,created_by:state.user.id,family_id:state.family.id};try{const result=editing?await client.from("family_announcements").update(payload).eq("id",editing).eq("family_id",state.family.id):await client.from("family_announcements").insert(payload);if(result.error)throw result.error;toast(editing?"Announcement updated.":"Announcement published.");loadTab("announcements")}catch(e){toast(e.message,true)}});
$("#admin-announcement-cancel").addEventListener("click",()=>loadTab("announcements"));
panel.querySelectorAll("[data-ann-edit]").forEach(btn=>btn.addEventListener("click",()=>{const x=data.find(y=>y.id===btn.dataset.annEdit);if(!x)return;editing=x.id;$("#admin-announcement-heading").textContent="Edit announcement";$("#admin-announcement-title").value=x.title;$("#admin-announcement-body").value=x.body;$("#admin-announcement-priority").value=x.priority;af.querySelector("button[type=submit]").textContent="Save changes";$("#admin-announcement-cancel").hidden=false;af.scrollIntoView({behavior:"smooth",block:"center"})}));
panel.querySelectorAll("[data-ann-delete]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Delete this announcement?"))return;const {error}=await client.from("family_announcements").delete().eq("id",btn.dataset.annDelete).eq("family_id",state.family.id);if(error)toast(error.message,true);else{toast("Announcement deleted.");loadTab("announcements")}}));
}else if(name==="activity"){
const {data,error}=await client.from("family_activity_log").select("activity_type,summary,created_at,actor_user_id").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(150);if(error)throw error;
panel.innerHTML='<h3>Recent family activity</h3><div class="record-list">'+data.map(x=>'<article class="record"><div><strong>'+esc(x.summary)+'</strong><p>'+esc(x.activity_type)+' · '+new Date(x.created_at).toLocaleString()+'</p></div></article>').join("")||'<div class="empty">No activity has been recorded.</div>';
}else if(name==="content"){
const modules=window.RIEHLE_MODULES||{},groups=Object.entries(modules).filter(([k,v])=>k!=="admin"&&!v.adminOnly&&Array.isArray(v.features)&&v.features.length);
panel.innerHTML='<p>Manage records from the family hub’s other sections. Choose a section to load its existing forms and records. Additions and deletions use the same family-scoped database access rules.</p><div class="field"><label>Family section</label><select id="admin-content-module">'+groups.map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v.title||k)+'</option>').join("")+'</select></div><div id="admin-content-area"></div>';
const select=$("#admin-content-module"),contentArea=$("#admin-content-area");
const renderGroup=async key=>{contentArea.innerHTML='<div class="empty">Loading section records…</div>';const group=modules[key];const cards=await Promise.all(group.features.map(async feature=>{try{return await withLoadTimeout(renderFeature(feature),"Loading "+feature.title,18000)}catch(e){const card=document.createElement("section");card.className="card";showLoadError(card,e,feature.title);return card}}));contentArea.replaceChildren(...cards)};
select.addEventListener("change",()=>renderGroup(select.value));if(groups.length)await renderGroup(groups[0][0]);
}
}catch(e){showLoadError(panel,e,"Administration")}
}
tabs.forEach(b=>b.addEventListener("click",()=>loadTab(b.dataset.adminTab)));
await loadTab("overview");
}
async function loadUniversalSearch(){
const area=$("#module-area");if(!area)return;
area.innerHTML='<section class="card"><div class="eyebrow">SEARCH YOUR FAMILY ARCHIVE</div><h2>Find a person, place or memory</h2><form id="family-search-form" class="toolbar"><input class="search" id="family-search-query" placeholder="Search names, stories, events, records…" required><button class="button primary">Search family records</button></form><p class="table-note">Search respects the same family access permissions as the rest of the hub.</p><div id="family-search-results" class="record-list"><div class="empty">Enter a search term to begin.</div></div></section>';
$("#family-search-form").addEventListener("submit",async e=>{e.preventDefault();const q=$("#family-search-query").value.trim();if(q.length<2){toast("Enter at least two characters.",true);return}const results=$("#family-search-results");results.innerHTML='<div class="empty">Searching family records…</div>';const targets=[["family_members","display_name","Family directory","./family.html"],["family_events","title","Calendar","./calendar.html"],["family_special_dates","title","Calendar","./calendar.html"],["family_announcements","title","Communication","./communication.html"],["family_memories","title","Memories","./memories.html"],["family_history_people","full_name","Heritage","./heritage.html"],["family_stories","title","Oral history","./oral-history.html"],["family_oral_histories","title","Oral history","./oral-history.html"],["family_legacy_exhibits","title","Museum","./museum.html"],["family_pets","name","Pets","./pets.html"],["family_trips","title","Travel","./travel.html"],["family_knowledge_resources","title","Knowledge","./education.html"],["family_goals","title","Goals","./goals.html"],["family_chores","title","Household","./household.html"],["family_documents","title","Documents","./communication.html"]];const found=await Promise.all(targets.map(async t=>{const {data,error}=await client.from(t[0]).select("*").eq("family_id",state.family.id).ilike(t[1],"%"+q+"%").limit(5);return error?[]:(data||[]).map(row=>({title:row[t[1]]||"Family record",detail:row.description||row.body||row.story||row.notes||row.location||"",category:t[2],href:t[3]}))}));const rows=found.flat();results.innerHTML=rows.map(x=>'<article class="record"><div><strong>'+esc(x.title)+'</strong><p>'+esc(x.detail)+'</p><span class="record-meta">'+esc(x.category)+'</span></div><a class="button small" href="'+x.href+'">Open section</a></article>').join("")||'<div class="empty">No matching family records were found.</div>'});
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
const [people,links,profiles,members]=await Promise.all([
client.from("family_history_people").select("*").eq("family_id",state.family.id).order("birth_date",{ascending:true}),
client.from("family_history_relationships").select("*").eq("family_id",state.family.id),
client.from("family_member_profiles").select("user_id,biography,photo_path").eq("family_id",state.family.id),
client.from("family_members").select("user_id,display_name,role,status").eq("family_id",state.family.id)
]);
const failure=[people,links,profiles,members].find(x=>x.error);if(failure)throw failure.error;
const all=people.data||[],rels=links.data||[],profileByUser=Object.fromEntries((profiles.data||[]).map(x=>[x.user_id,x])),memberByUser=Object.fromEntries((members.data||[]).map(x=>[x.user_id,x]));
const canEdit=["owner","admin","adult"].includes(state.role);
const inverse={parent:"child",child:"parent",spouse:"spouse",sibling:"sibling"};
const name=p=>p.display_name||p.full_name||"Unnamed relative";
const relLabel=(r,forward)=>forward?r.relationship_type:(inverse[r.relationship_type]||r.relationship_type);
const getGeneration=()=>{
 const parents=new Map();rels.forEach(r=>{let parent=null,child=null;if(r.relationship_type==="parent"){parent=r.person_id;child=r.related_person_id}else if(r.relationship_type==="child"){child=r.person_id;parent=r.related_person_id}else return;if(!parents.has(child))parents.set(child,[]);parents.get(child).push(parent)});
 const levels=new Map(),visiting=new Set();
 const level=id=>{if(levels.has(id))return levels.get(id);if(visiting.has(id))return 0;visiting.add(id);const ps=parents.get(id)||[];const n=ps.length?Math.max(...ps.map(level))+1:0;visiting.delete(id);levels.set(id,n);return n};
 all.forEach(p=>level(p.id));const min=Math.min(0,...levels.values());return new Map([...levels].map(([id,n])=>[id,n-min]));
};
const generations=getGeneration();
const photoMap={};
await Promise.all(all.map(async p=>{const profile=p.linked_member_user_id?profileByUser[p.linked_member_user_id]:null;const path=p.photo_path||profile?.photo_path||"";if(path){try{photoMap[p.id]=/^https?:\/\//i.test(path)?path:await getFamilyMediaUrl(path)}catch(e){console.warn("Family tree photo unavailable",e.message)}}}));
const render=filter=>{
 const q=(filter||"").trim().toLowerCase();
 const shown=all.filter(p=>!q||[name(p),p.biography,p.notes,p.birth_date,p.death_date].join(" ").toLowerCase().includes(q));
 if(!all.length){box.querySelector("[data-tree-canvas]")?.remove();box.querySelector("[data-tree-tools]")?.remove();box.insertAdjacentHTML("beforeend",'<div class="empty" data-tree-empty>Your family tree is ready to begin. Add a relative below, then connect family relationships to build the generations.</div>');}
 else box.querySelector("[data-tree-empty]")?.remove();
 const stats='<div class="tree-stats"><div><strong>'+all.length+'</strong><span>People</span></div><div><strong>'+rels.length+'</strong><span>Connections</span></div><div><strong>'+new Set(generations.values()).size+'</strong><span>Generations</span></div><div><strong>'+all.filter(p=>p.is_living).length+'</strong><span>Living</span></div></div>';
 const levels=[...new Set(shown.map(p=>generations.get(p.id)||0))].sort((a,b)=>a-b);
 const spouseMap=new Map();
 rels.filter(r=>r.relationship_type==="spouse").forEach(r=>{spouseMap.set(String(r.person_id),String(r.related_person_id));spouseMap.set(String(r.related_person_id),String(r.person_id))});
 const renderPerson=p=>{const member=p.linked_member_user_id?memberByUser[p.linked_member_user_id]:null,photo=photoMap[p.id],dates=[p.birth_date?"Born "+p.birth_date:"",p.death_date?"Died "+p.death_date:(p.is_living?"Living":"")].filter(Boolean).join(" · ");const relatives=rels.filter(r=>r.person_id===p.id||r.related_person_id===p.id).map(r=>{const forward=r.person_id===p.id,other=all.find(x=>String(x.id)===String(forward?r.related_person_id:r.person_id));return other?{label:relLabel(r,forward),name:name(other)}:null}).filter(Boolean);return '<article class="tree-node"><div class="tree-node-accent"></div><div class="tree-node-top">'+(photo?'<img src="'+esc(photo)+'" alt="Portrait of '+esc(name(p))+'">':'<span class="tree-avatar">'+esc(name(p).split(/\\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase())+'</span>')+'<div class="tree-node-identity"><strong>'+esc(name(p))+'</strong><small>'+(member?'<span class="tree-member-indicator">●</span> Current member · '+esc(member.role):"Family history")+'</small><small>'+esc(dates||"Dates not yet recorded")+'</small></div></div><div class="tree-node-relations">'+(relatives.length?relatives.slice(0,5).map(x=>'<span><b>'+esc(x.label)+'</b> '+esc(x.name)+'</span>').join(""):'<span class="tree-no-links">Add relationships to connect this branch</span>')+'</div><div class="tree-node-actions"><button class="button small" type="button" data-person-view="'+p.id+'">View profile</button>'+(canEdit?'<button class="button small" type="button" data-person-rename="'+p.id+'">Rename</button><button class="button small" type="button" data-person-edit="'+p.id+'">Edit</button>':"")+'</div></article>'};
 const levels=[...new Set(shown.map(p=>generations.get(p.id)||0))].sort((a,b)=>a-b);
 const canvas='<div class="tree-canvas" data-tree-canvas><div class="tree-canvas-heading"><div><span class="eyebrow">GENERATION VIEW</span><h3>Your family, connected</h3><p>Spouses are shown together, while each person’s ancestry remains on its own branch.</p></div><span class="tree-total">'+shown.length+' '+(shown.length===1?"person":"people")+'</span></div>'+levels.map(level=>{const people=shown.filter(p=>(generations.get(p.id)||0)===level),used=new Set(),units=people.map(p=>{const id=String(p.id);if(used.has(id))return "";const spouseId=spouseMap.get(id),spouse=spouseId?people.find(x=>String(x.id)===spouseId):null;if(spouse){used.add(id);used.add(String(spouse.id));return '<div class="tree-marriage-unit"><div class="tree-marriage-pair">'+renderPerson(p)+'<div class="tree-marriage-link"><span class="tree-marriage-symbol">♥</span><span class="tree-marriage-label">MARRIED</span></div>'+renderPerson(spouse)+'</div><div class="tree-marriage-caption">Separate family lines · joined by marriage</div></div>'}used.add(id);return renderPerson(p)}).filter(Boolean);return '<section class="tree-generation-band"><div class="tree-generation-label"><span>GENERATION '+(level+1)+'</span><span class="tree-generation-count">'+people.length+' '+(people.length===1?"person":"people")+'</span></div><div class="tree-generation-nodes">'+units.join("")+'</div></section>'}).join("")+'</div>';
 const target=box.querySelector("[data-tree-canvas]");
 if(target)target.outerHTML=canvas;else box.insertAdjacentHTML("beforeend",canvas);
 const statsTarget=box.querySelector("[data-tree-stats]");if(statsTarget)statsTarget.outerHTML=stats;else box.insertAdjacentHTML("afterbegin",stats);
 const count=box.querySelector("[data-tree-count]");if(count)count.textContent="Showing "+shown.length+" of "+all.length+" people";
};
box.innerHTML='<div class="tree-toolbar" data-tree-tools><div><div class="eyebrow">YOUR FAMILY LINEAGE</div><h3>Build your family tree</h3><p>Start with the people you know. Add earlier generations as you discover names, dates and stories.</p></div><div class="tree-toolbar-actions"><button class="button small" type="button" data-tree-export="gedcom">Export GEDCOM</button><button class="button small" type="button" data-tree-export="json">Export JSON</button>'+(canEdit?'<button class="button primary small" type="button" data-add-person>＋ Add a relative</button>':"")+'</div></div><div class="tree-search-row"><input type="search" data-tree-search placeholder="Search names, dates or notes…" aria-label="Search family tree"><span data-tree-count></span></div><div data-tree-stats></div><div data-tree-canvas></div><div class="tree-builder-grid">'+(canEdit?'<section class="tree-builder-card"><div class="eyebrow">ADD A PERSON</div><h3>Add a relative or ancestor</h3><form data-person-form><label>Full name<input name="full_name" maxlength="160" required placeholder="Full name"></label><div class="tree-form-row"><label>Birth date<input name="birth_date" type="date"></label><label>Death date<input name="death_date" type="date"></label></div><label><input type="checkbox" name="is_living" checked> Living person</label><label>Biography / family story<textarea name="biography" rows="3" placeholder="What do you know about this person?"></textarea></label><label>Research notes<textarea name="notes" rows="2" placeholder="Sources, maiden names, questions…"></textarea></label><button class="button primary" type="submit">Save person</button></form></section><section class="tree-builder-card"><div class="eyebrow">CONNECT YOUR FAMILY</div><h3>Record a relationship</h3><form data-relationship-form><label>Person<select name="person_id" required><option value="">Choose a person…</option>'+all.map(p=>'<option value="'+p.id+'">'+esc(name(p))+'</option>').join("")+'</select></label><label>Relationship<select name="relationship_type"><option value="parent">Is the parent of</option><option value="child">Is the child of</option><option value="spouse">Is the spouse of</option><option value="sibling">Is the sibling of</option></select></label><label>Related person<select name="related_person_id" required><option value="">Choose a relative…</option>'+all.map(p=>'<option value="'+p.id+'">'+esc(name(p))+'</option>').join("")+'</select></label><label>Notes<input name="notes" maxlength="1000" placeholder="Optional context"></label><button class="button primary" type="submit" '+(all.length<2?'disabled':'')+'>Save relationship</button><p class="record-meta">Relationships are stored with the family record and remain private to authorized family members.</p></form></section>':'<section class="tree-builder-card"><h3>Family tree editing is restricted</h3><p>Read access is available to family members. Owner, administrator and adult roles can add or edit genealogy records.</p></section>')+'</div><div class="tree-detail-panel" data-tree-detail hidden></div>';
 render("");
 const search=box.querySelector("[data-tree-search]");search.addEventListener("input",()=>{render(search.value);box.querySelector("[data-tree-search]").value=search.value});
 box.querySelector("[data-person-form]")?.addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.currentTarget),full=f.get("full_name").trim();if(!full)return;const {error}=await client.from("family_history_people").insert({family_id:state.family.id,full_name:full,display_name:full,birth_date:f.get("birth_date")||null,death_date:f.get("death_date")||null,is_living:f.get("is_living")==="on",biography:f.get("biography")||"",photo_path:"",notes:f.get("notes")||"",created_by:state.user.id});if(error){toast(error.message,true);return}toast("Relative added to your family tree.");await loadFamilyTree()});
 box.querySelector("[data-relationship-form]")?.addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.currentTarget),person_id=f.get("person_id"),related_person_id=f.get("related_person_id");if(person_id===related_person_id){toast("Choose two different people.",true);return}const {error}=await client.from("family_history_relationships").insert({family_id:state.family.id,person_id,related_person_id,relationship_type:f.get("relationship_type"),notes:f.get("notes")||"",created_by:state.user.id});if(error){toast(error.message,true);return}toast("Family relationship connected.");await loadFamilyTree()});
 box.addEventListener("click",async e=>{const target=e.target instanceof Element?e.target:null;const control=target?.closest("[data-person-view],[data-person-edit],[data-person-rename],[data-detail-close]");if(!control||!box.contains(control))return;if(control.hasAttribute("data-detail-close")){const detail=box.querySelector("[data-tree-detail]");if(detail)detail.hidden=true;return}const view=control.dataset.personView,edit=control.dataset.personEdit,rename=control.dataset.personRename,id=view||edit||rename;if(!id)return;const p=all.find(x=>String(x.id)===String(id));if(!p){toast("Could not find this family member in the loaded tree. Please refresh and try again.",true);return;}const panel=box.querySelector("[data-tree-detail]");panel.hidden=false;panel.innerHTML='<div class="tree-detail-head"><div><div class="eyebrow">'+(rename?"RENAME FAMILY MEMBER":edit?"EDIT FAMILY RECORD":"FAMILY RECORD")+'</div><h3>'+esc(name(p))+'</h3></div><button class="button small" type="button" data-detail-close>Close</button></div>'+(rename?'<form data-rename-person><label>Full name<input name="full_name" required maxlength="160" value="'+esc(p.full_name||p.display_name||"")+'" autocomplete="name"></label><p class="record-meta">This updates the name shown throughout your family tree and family history records.</p><button class="button primary" type="submit">Save name</button></form>':edit?'<form data-edit-person><label>Full name<input name="full_name" required maxlength="160" value="'+esc(p.full_name)+'"></label><div class="tree-form-row"><label>Birth date<input name="birth_date" type="date" value="'+esc(p.birth_date||"")+'"></label><label>Death date<input name="death_date" type="date" value="'+esc(p.death_date||"")+'"></label></div><label><input type="checkbox" name="is_living" '+(p.is_living?'checked':'')+'> Living person</label><label>Biography<textarea name="biography" rows="4">'+esc(p.biography||"")+'</textarea></label><label>Research notes<textarea name="notes" rows="3">'+esc(p.notes||"")+'</textarea></label><button class="button primary" type="submit">Save changes</button></form>':'<p><strong>Life dates:</strong> '+esc([p.birth_date||"Unknown birth",p.death_date|| (p.is_living?"Living":"Unknown death")].join(" – "))+'</p><p>'+esc(p.biography||"No biography added yet.")+'</p><p>'+esc(p.notes||"No research notes.")+'</p><h4>Connections</h4><ul>'+rels.filter(r=>r.person_id===id||r.related_person_id===id).map(r=>{const forward=r.person_id===id,o=all.find(x=>x.id===(forward?r.related_person_id:r.person_id));return o?'<li>'+esc(relLabel(r,forward))+' · '+esc(name(o))+'</li>':""}).join("")+'</ul>') ;

 panel.querySelector("[data-rename-person]")?.addEventListener("submit",async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget),full=f.get("full_name").trim();if(!full){toast("Enter a name before saving.",true);return}const {error}=await client.from("family_history_people").update({full_name:full,display_name:full,updated_at:new Date().toISOString()}).eq("id",id).eq("family_id",state.family.id);if(error){toast(error.message,true);return}toast("Name updated.");await loadFamilyTree()});
 panel.querySelector("[data-edit-person]")?.addEventListener("submit",async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget),updates={full_name:f.get("full_name").trim(),display_name:f.get("full_name").trim(),birth_date:f.get("birth_date")||null,death_date:f.get("death_date")||null,is_living:f.get("is_living")==="on",biography:f.get("biography")||"",notes:f.get("notes")||"",updated_at:new Date().toISOString()};const {error}=await client.from("family_history_people").update(updates).eq("id",id).eq("family_id",state.family.id);if(error){toast(error.message,true);return}toast("Family record updated.");await loadFamilyTree()});
 },true);
 box.querySelectorAll("[data-tree-export]").forEach(btn=>btn.addEventListener("click",()=>{const type=btn.dataset.treeExport;let content="",mime="application/json",filename="riehle-family-tree.json";if(type==="json")content=JSON.stringify({family:state.family.name,exported_at:new Date().toISOString(),people:all,relationships:rels},null,2);else{mime="text/plain";filename="riehle-family-tree.ged";const lines=["0 HEAD","1 SOUR Riehle Family Hub","1 GEDC","2 VERS 5.5.1","1 CHAR UTF-8"];all.forEach((p,i)=>{lines.push("0 @I"+(i+1)+"@ INDI","1 NAME "+name(p).replace(/\//g,""),"1 SEX U");if(p.birth_date)lines.push("1 BIRT","2 DATE "+p.birth_date.replace(/-/g," "));if(p.death_date)lines.push("1 DEAT","2 DATE "+p.death_date.replace(/-/g," "));if(p.biography)lines.push("1 NOTE "+p.biography.replace(/[\r\n]+/g," "));});lines.push("0 TRLR");content=lines.join("\n")}const url=URL.createObjectURL(new Blob([content],{type:mime})),a=document.createElement("a");a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url)}));
 render("");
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
if(feature.readOnly||(feature.writeRoles&&!feature.writeRoles.includes(state.role))){
card.innerHTML+='<div class="notice">This collection is read-only for your family role. Your existing family permissions remain in effect.</div>';
const readList=document.createElement("div");readList.className="record-list";readList.innerHTML='<div class="empty">Loading records…</div>';card.append(readList);
const {data,error}=await client.from(feature.table).select("*").eq("family_id",state.family.id).limit(60);
if(error){readList.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return card}
let profileMap={};
if(feature.table==="family_members"){
const {data:profiles}=await client.from("family_member_profiles").select("user_id,biography,photo_path").eq("family_id",state.family.id);
(profileMap&&profiles||[]).forEach(p=>profileMap[p.user_id]=p);
}
const profileUrlMap=Object.fromEntries(await Promise.all((data||[]).map(async row=>{const path=profileMap[row.user_id]?.photo_path||"";if(!path||/^https?:\/\//i.test(path))return [row.user_id,path];const url=await getFamilyMediaUrl(path);return [row.user_id,url]})));
readList.innerHTML=(data||[]).map(row=>{
const heading=row.display_name||row.title||row.full_name||row.name||row.summary||row.activity_type||"Family record";
const profile=profileMap[row.user_id]||{};
const detail=[row.role,row.status,profile.biography].filter(Boolean).join(" · ");
const photoUrl=profileUrlMap[row.user_id]||"";const photo=photoUrl?'<img src="'+esc(photoUrl)+'" alt="" style="width:48px;height:48px;object-fit:cover;border-radius:50%">':"";
const roleControl=feature.table==="family_members"&&state.role==="owner"&&row.user_id!==state.user.id?'<div class="record-actions"><select class="theme-select" data-role-select="'+esc(row.id)+'"><option value="admin" '+(row.role==="admin"?"selected":"")+'>Administrator</option><option value="adult" '+(row.role==="adult"?"selected":"")+'>Adult member</option><option value="member" '+(row.role==="member"?"selected":"")+'>Member</option><option value="relative" '+(row.role==="relative"?"selected":"")+'>Relative</option></select><button class="button small" type="button" data-save-role="'+esc(row.id)+'">Save role</button></div>':"";
return '<article class="record"><div>'+photo+'<strong>'+esc(heading)+'</strong><p>'+esc(detail)+'</p></div>'+roleControl+'</article>';
}).join("")||'<div class="empty">No records to display.</div>';
readList.querySelectorAll("[data-save-role]").forEach(btn=>btn.addEventListener("click",async()=>{
const sel=readList.querySelector('[data-role-select="'+btn.dataset.saveRole+'"]');
const {error}=await client.from("family_members").update({role:sel.value}).eq("id",btn.dataset.saveRole).eq("family_id",state.family.id);
if(error)toast(error.message,true);else{toast("Family member role updated.");location.reload()}
}));
return card
}
const form=document.createElement("form");form.className="form-grid";
form.innerHTML=(feature.fields||[]).map(fieldHtml).join("")+'<div class="field full"><button class="button primary" type="submit">Save '+esc(feature.singular||"record")+'</button></div>';
const relationFields=(feature.fields||[]).filter(f=>f.relation||f.relationTable);if(relationFields.length){const {data:members}=await client.from("family_members").select("id,user_id,display_name").eq("family_id",state.family.id).eq("status","active").order("display_name");for(const f of relationFields){const sel=form.querySelector('[name="'+f.name+'"]');if(!sel)continue;let opts=[];if(f.relation==="member")opts=(members||[]).map(x=>({value:x.id,label:x.display_name}));else if(f.relation==="user")opts=(members||[]).map(x=>({value:x.user_id,label:x.display_name}));else if(f.relationTable){const {data}=await client.from(f.relationTable).select("*").eq("family_id",state.family.id).limit(100);opts=(data||[]).map(x=>({value:x.id,label:x[f.labelField||"title"]||x.name||x.full_name||x.title||"Family record"}))}sel.innerHTML='<option value="">Choose…</option>'+opts.map(x=>'<option value="'+esc(x.value)+'">'+esc(x.label)+'</option>').join("")}}
(feature.fields||[]).filter(f=>f.type==="file"&&f.name==="audio_upload").forEach(f=>{const input=form.querySelector('[name="'+f.name+'"]'),wrap=input?.closest(".field");if(!input||!wrap)return;const btn=document.createElement("button");btn.type="button";btn.className="button small";btn.textContent="Record audio";wrap.append(btn);let recorder=null,stream=null,chunks=[];btn.addEventListener("click",async()=>{try{if(recorder&&recorder.state==="recording"){recorder.stop();btn.textContent="Preparing recording…";return}if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error("Audio recording is not supported in this browser.");stream=await navigator.mediaDevices.getUserMedia({audio:true});chunks=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const blob=new Blob(chunks,{type:recorder.mimeType||"audio/webm"});const file=new File([blob],"family-oral-history.webm",{type:blob.type});const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;btn.textContent="Recording ready — record again";status.textContent="Recording ready to upload with this family record."};recorder.start();btn.textContent="Stop recording"}catch(e){status.textContent=e.message;status.className="table-note error"}})});const status=document.createElement("p");status.className="table-note";
const list=document.createElement("div");list.className="record-list";list.innerHTML='<div class="empty">Loading records…</div>';
card.append(form,status);if(!feature.hideList)card.append(list);
const refresh=async()=>{
if(feature.hideList)return;
const {data,error}=await client.from(feature.table).select("*").eq("family_id",state.family.id).order(feature.orderBy||"created_at",{ascending:false}).limit(50);
if(error){list.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return}
const rows=data||[];const wantsPeople=(feature.fields||[]).some(f=>f.relationTable==="family_history_people");const wantsAlbums=(feature.fields||[]).some(f=>f.relationTable==="family_memory_albums");const [personRows,albumRows]=await Promise.all([wantsPeople?client.from("family_history_people").select("id,display_name,full_name").eq("family_id",state.family.id):Promise.resolve({data:[]}),wantsAlbums?client.from("family_memory_albums").select("id,title").eq("family_id",state.family.id):Promise.resolve({data:[]})]);const peopleById=Object.fromEntries((personRows.data||[]).map(x=>[x.id,x.display_name||x.full_name]));const albumsById=Object.fromEntries((albumRows.data||[]).map(x=>[x.id,x.title]));const cards=await Promise.all(rows.map(async row=>{const title=row[feature.titleField||"title"]||row.name||row.item_name||row.full_name||row.file_name||row.task_title||row.gift_idea||row.activity_type||"Family record";const detailParts=(feature.summaryFields||["description","body","notes","story","details","destination","category","status","caption"]).map(k=>row[k]).filter(Boolean).slice(0,2);const relatedPerson=peopleById[row.history_person_id||row.person_id];if(relatedPerson)detailParts.push("Person: "+relatedPerson);const relatedAlbum=albumsById[row.album_id];if(relatedAlbum)detailParts.push("Album: "+relatedAlbum);const detail=detailParts.join(" · ");let media="";const addMedia=async(bucket,path,kind)=>{if(!path)return "";let url=path;try{url=await getFamilyMediaUrl(path)}catch{return '<span class="record-meta">Media link unavailable</span>'}if(kind==="audio")return '<audio controls preload="none" src="'+esc(url)+'"></audio>';if(kind==="video")return '<video controls preload="metadata" src="'+esc(url)+'" style="max-width:100%;max-height:240px;border-radius:10px"></video>';return '<img loading="lazy" src="'+esc(url)+'" alt="'+esc(title)+'" style="max-width:220px;max-height:180px;object-fit:cover;border-radius:10px">'};if(feature.table==="family_archive_media")media=await addMedia("family-family-archive",row.file_path,(row.mime_type||"").startsWith("video/")?"video":(row.mime_type||"").startsWith("audio/")?"audio":"image");if(feature.table==="family_memories"){media=await addMedia("family-family-archive",row.photo_path,(row.media_mime_type||"").startsWith("video/")?"video":"image");media+=await addMedia("family-family-archive",row.recording_path,"audio")}if(feature.table==="family_oral_histories")media=await addMedia("family-family-archive",row.audio_url,"audio");if(feature.table==="family_messages"||feature.table==="family_direct_messages")media=await addMedia("family-communication",row.attachment_path,row.message_type==="voice"?"audio":"image");if(feature.table==="family_documents"&&row.storage_path){const signedUrl=await getFamilyMediaUrl(row.storage_path);if(signedUrl)media='<a class="button small" target="_blank" rel="noopener" href="'+esc(signedUrl)+'">Open secure document · '+esc(row.file_name||"file")+'</a>'}return '<article class="record"><div><strong>'+esc(title)+'</strong><p>'+esc(detail)+'</p>'+media+'<span class="record-meta">'+(row.created_at?new Date(row.created_at).toLocaleDateString():"Family record")+'</span></div><div class="record-actions">'+(feature.allowDelete!==false?'<button class="button small" type="button" data-edit="'+esc(row.id)+'">Edit</button><button class="button small danger" type="button" data-delete="'+esc(row.id)+'" data-path1="'+esc(row.file_path||row.storage_path||row.photo_path||row.audio_url||row.attachment_path||row.recording_path||"")+'" data-path2="'+esc(row.recording_path||"")+'" data-bucket="'+(feature.table==="family_messages"||feature.table==="family_direct_messages"?"family-communication":(feature.table==="family_archive_media"||feature.table==="family_documents"||feature.table==="family_oral_histories"||feature.table==="family_memories"?"family-family-archive":"family-memories"))+'">Delete</button>':"")+'</div></article>'}));list.innerHTML=cards.join("")||'<div class="empty">Nothing here yet. Add the first family record above.</div>';
list.querySelectorAll("[data-delete]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Delete this record? This cannot be undone."))return;const {error}=await client.from(feature.table).delete().eq("id",btn.dataset.delete).eq("family_id",state.family.id);if(error)toast(error.message,true);else{const paths=[btn.dataset.path1,btn.dataset.path2].filter(Boolean);for(const path of [...new Set(paths)])await deleteFamilyMedia(path);toast("Record deleted.");refresh()}}));
list.querySelectorAll("[data-edit]").forEach(btn=>btn.addEventListener("click",()=>{const row=rows.find(x=>String(x.id)===btn.dataset.edit);if(!row)return;form.dataset.editingId=row.id;for(const field of feature.fields||[]){const input=form.elements.namedItem(field.name);if(!input||field.type==="file")continue;if(field.type==="checkbox")input.checked=!!row[field.name];else if(input.tagName==="SELECT"||input.tagName==="INPUT"||input.tagName==="TEXTAREA")input.value=row[field.name]??""}const submit=form.querySelector('[type="submit"]');if(submit)submit.textContent="Save changes";status.textContent="Editing selected record. Save to apply changes, or reset the form to cancel.";form.scrollIntoView({behavior:"smooth",block:"center"})}))
};
form.addEventListener("submit",async e=>{
e.preventDefault();const fd=new FormData(form),payload={family_id:state.family.id},uploaded=[];
try{
for(const field of feature.fields||[]){
if(field.type==="file"){const file=fd.get(field.name);if(!file||!file.size)continue;if(field.maxBytes&&file.size>field.maxBytes)throw new Error("The selected file is too large.");const path=await uploadFamilyMedia(file);uploaded.push({path});payload[field.storageField||field.name]=path;if(field.fileNameField)payload[field.fileNameField]=file.name;if(field.mimeField)payload[field.mimeField]=file.type;if(field.sizeField)payload[field.sizeField]=file.size;continue}
if(field.type==="checkbox"){payload[field.name]=fd.has(field.name);continue}
let value=fd.get(field.name);if(value===null||value==="")continue;if(field.type==="datetime-local")value=new Date(value).toISOString();if(field.type==="number")value=Number(value);payload[field.name]=value;
}
const editingId=form.dataset.editingId||null;const auto=feature.auto||{};if(!editingId)Object.entries(auto).forEach(([k,v])=>{payload[k]=v==="USER_ID"?state.user.id:v==="MEMBER_ID"?state.member.id:v==="NOW"?new Date().toISOString():v});
if(feature.userField&&!payload[feature.userField])payload[feature.userField]=state.user.id;
if(!editingId&&feature.createdBy!==false&&!payload.created_by&&feature.table!=="family_members")payload.created_by=state.user.id;
if(feature.table==="family_member_profiles"){payload.user_id=state.user.id;delete payload.created_by}
if(feature.table==="family_history_people"){
if(!payload.display_name)payload.display_name=payload.full_name;
if(payload.death_date)payload.is_living=false;
if(payload.is_living===undefined)payload.is_living=true;
const {data:existingPeople,error:duplicateError}=await client.from("family_history_people").select("id,full_name,birth_date,linked_member_user_id").eq("family_id",state.family.id).limit(500);
if(duplicateError)throw duplicateError;
const normalized=s=>String(s||"").trim().toLocaleLowerCase().replace(/\\s+/g," ");
const duplicate=(existingPeople||[]).find(p=>normalized(p.full_name)===normalized(payload.full_name)&&String(p.birth_date||"")===String(payload.birth_date||"")&&(!payload.linked_member_user_id||p.linked_member_user_id!==payload.linked_member_user_id));
if(duplicate&&!confirm("A person with this same name and birth date is already in the family tree. Are you sure this is a different person and you want to add another record?"))throw new Error("Save cancelled to avoid creating a possible duplicate person.");
}
let result;
if(editingId)result=await client.from(feature.table).update(payload).eq("id",editingId).eq("family_id",state.family.id);
else if(feature.table==="family_member_profiles")result=await client.from(feature.table).upsert(payload,{onConflict:"family_id,user_id"});
else if(feature.upsertConflict)result=await client.from(feature.table).upsert(payload,{onConflict:feature.upsertConflict});
else result=await client.from(feature.table).insert(payload);
if(result.error)throw result.error;
form.reset();delete form.dataset.editingId;const saveButton=form.querySelector('[type="submit"]');if(saveButton)saveButton.textContent="Save "+(feature.singular||"record");status.textContent=editingId?"Changes saved successfully.":"Saved successfully.";status.className="table-note success";toast(editingId?"Family record updated.":"Family record saved.");refresh();
}catch(error){for(const file of uploaded)try{await deleteFamilyMedia(file.path)}catch{}status.textContent=error.message||"Unable to save this record.";status.className="table-note error"}
});
await refresh();return card
}

document.addEventListener("submit",async e=>{
const root=$("#planning-center");if(!root||!root.contains(e.target))return;
const form=e.target;
try{
if(form.matches("[data-plan-form]")){e.preventDefault();const fd=new FormData(form),date=fd.get("date"),time=fd.get("time")||"09:00";const remindAt=new Date(date+"T"+time+":00");if(Number.isNaN(remindAt.getTime()))throw new Error("Choose a valid task date and time.");const {error}=await client.from("family_reminders").insert({family_id:state.family.id,user_id:state.user.id,title:String(fd.get("title")).trim(),details:fd.get("details")||"",remind_at:remindAt.toISOString()});if(error)throw error;form.elements.title.value="";form.elements.details.value="";toast("Planner task saved.");await loadPlanningCenter()}
else if(form.matches("[data-journal-form]")){e.preventDefault();const fd=new FormData(form),payload={family_id:state.family.id,author_id:state.user.id,title:String(fd.get("title")||"").trim(),body:String(fd.get("body")||"").trim(),entry_date:fd.get("entry_date"),visibility:"private"};if(!payload.body)throw new Error("Write something before saving your journal entry.");const editingId=form.dataset.editingId;if(editingId){const {error}=await client.from("family_journals").update({...payload,updated_at:new Date().toISOString()}).eq("id",editingId).eq("author_id",state.user.id);if(error)throw error;delete form.dataset.editingId}else{const {error}=await client.from("family_journals").insert(payload);if(error)throw error;}form.reset();form.querySelector("[data-default-today]").value=localDate();toast("Private journal entry saved.");await loadPlanningCenter()}
else if(form.matches("[data-meal-form]")){e.preventDefault();const fd=new FormData(form),payload={family_id:state.family.id,created_by:state.user.id,title:String(fd.get("title")).trim(),plan_date:fd.get("plan_date"),meal_type:fd.get("meal_type"),recipe_url:fd.get("recipe_url")||null,notes:fd.get("notes")||""};const {error}=await client.from("family_meal_plans").insert(payload);if(error)throw error;form.reset();form.querySelector('[name="plan_date"]').value=localDate();toast("Meal added to the family plan.");await loadPlanningCenter()}
}catch(error){toast(error.message||"Unable to save this item.",true)}
});
document.addEventListener("change",async e=>{
const root=$("#planning-center");if(!root||!root.contains(e.target))return;
try{
if(e.target.matches('[data-plan-form="daily"] [name="date"]')||e.target.matches('[data-plan-form="weekly"] [name="date"]'))await loadPlanningCenter();
if(e.target.matches("[data-task-done]")){const id=e.target.dataset.taskDone,completed_at=e.target.checked?new Date().toISOString():null;const {error}=await client.from("family_reminders").update({completed_at,updated_at:new Date().toISOString()}).eq("id",id).eq("user_id",state.user.id);if(error)throw error;await loadPlanningCenter()}
}catch(error){toast(error.message,true);await loadPlanningCenter()}
});
document.addEventListener("click",async e=>{
const root=$("#planning-center");if(!root||!root.contains(e.target))return;
const task=e.target.closest("[data-task-delete]"),journalDel=e.target.closest("[data-journal-delete]"),meal=e.target.closest("[data-meal-delete]"),journalEdit=e.target.closest("[data-journal-edit]");
try{
if(task){const {error}=await client.from("family_reminders").delete().eq("id",task.dataset.taskDelete).eq("user_id",state.user.id);if(error)throw error;toast("Planner task deleted.");await loadPlanningCenter()}
if(journalDel){if(!confirm("Delete this private journal entry?"))return;const {error}=await client.from("family_journals").delete().eq("id",journalDel.dataset.journalDelete).eq("author_id",state.user.id);if(error)throw error;toast("Journal entry deleted.");await loadPlanningCenter()}
if(meal){if(!confirm("Remove this meal from the family plan?"))return;const {error}=await client.from("family_meal_plans").delete().eq("id",meal.dataset.mealDelete).eq("created_by",state.user.id);if(error)throw error;toast("Meal removed.");await loadPlanningCenter()}
if(journalEdit){const {data,error}=await client.from("family_journals").select("id,title,body,entry_date").eq("id",journalEdit.dataset.journalEdit).eq("author_id",state.user.id).eq("visibility","private").single();if(error)throw error;const form=root.querySelector("[data-journal-form]");form.elements.title.value=data.title||"";form.elements.entry_date.value=data.entry_date;form.elements.body.value=data.body;form.dataset.editingId=data.id;let btn=form.querySelector('[type="submit"]');btn.textContent="Update private entry";form.scrollIntoView({behavior:"smooth",block:"center"});}
}catch(error){toast(error.message||"Unable to complete this action.",true)}
});
document.addEventListener("DOMContentLoaded",()=>boot().catch(e=>{toast(e.message||"Unable to start the family hub.",true);const main=document.querySelector("main");if(main){let box=document.getElementById("startup-error");if(!box){box=document.createElement("section");box.id="startup-error";box.className="notice error";main.prepend(box)}box.innerHTML="<strong>Family site could not finish loading.</strong><p>"+esc(e.message||"Unexpected startup error.")+"</p><button class=\"button small\" type=\"button\" onclick=\"location.reload()\">Reload page</button>"}}));
window.RiehleV2={client,state,setTheme,toast};
})();