(() => {
"use strict";
const cfg=window.RIEHLE_HUB_CONFIG||{};
const client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey);
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const state={user:null,family:null,member:null,role:null,families:[],module:null};
const CROW_RULES_MEDIA_URL="https://cevylpnoexugwgygvtgu.supabase.co";
const CROW_RULES_MEDIA_KEY="sb_publishable_AdfM5y6RqvF3tbvEVzDZSg_JuGTQLD-";
const crowRulesMediaClient=window.supabase.createClient(CROW_RULES_MEDIA_URL,CROW_RULES_MEDIA_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
let tusClientLoading=null;
async function ensureTusClient(){
 if(window.tus?.Upload)return window.tus;
 if(!tusClientLoading){
  tusClientLoading=new Promise((resolve,reject)=>{
   const script=document.createElement("script");
   script.src="https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/dist/tus.min.js";
   script.async=true;
   script.onload=()=>window.tus?.Upload?resolve(window.tus):reject(new Error("The resumable upload library loaded but its upload interface was unavailable."));
   script.onerror=()=>{tusClientLoading=null;reject(new Error("Could not load the secure upload library. Check your connection or browser content blocker, then try again."))};
   document.head.appendChild(script);
  });
 }
 return tusClientLoading;
}
async function uploadCrowRulesFile(path,token,file,onProgress){
 const tusClient=await ensureTusClient();
 return await new Promise((resolve,reject)=>{
  const upload=new tusClient.Upload(file,{
   endpoint:"https://cevylpnoexugwgygvtgu.storage.supabase.co/storage/v1/upload/resumable",
   headers:{"x-signature":token,"apikey":CROW_RULES_MEDIA_KEY},
   chunkSize:6*1024*1024,
   retryDelays:[0,3000,5000,10000,20000],
   uploadDataDuringCreation:true,
   removeFingerprintOnSuccess:true,
   metadata:{bucketName:"riehle-family-media",objectName:path,contentType:file.type||"application/octet-stream",cacheControl:"3600"},
   onError:error=>reject(error),
   onProgress:(uploaded,total)=>{if(typeof onProgress==="function")onProgress(uploaded,total)},
   onSuccess:()=>resolve({path})
  });
  upload.start();
 });
}

async function familyMediaRequest(action,payload={}){
 const {data,error}=await client.auth.getSession();
 if(error)throw error;
 const accessToken=data.session?.access_token;
 if(!accessToken)throw new Error("Your family session has expired. Please sign in again.");
 const response=await fetch(CROW_RULES_MEDIA_URL+"/functions/v1/riehle-family-media",{
  method:"POST",
  headers:{"Content-Type":"application/json","apikey":CROW_RULES_MEDIA_KEY,"Authorization":"Bearer "+accessToken},
  body:JSON.stringify({action,family_id:state.family.id,...payload})
 });
 let result={};try{result=await response.json()}catch(_){}
 if(!response.ok||result.error)throw new Error(result.error||"The family media service could not complete this request.");
 return result;
}
function isCrowRulesMediaPath(path){return String(path||"").split("/")[2]?.startsWith("crmedia-")===true}
async function familyMediaUrl(path,legacyBucket){
 if(!path)return "";
 if(isCrowRulesMediaPath(path))return (await familyMediaRequest("download",{path})).signedUrl;
 const {data,error}=await client.storage.from(legacyBucket).createSignedUrl(path,3600);
 if(error)throw error;
 return data.signedUrl;
}
async function removeFamilyMediaPath(path,legacyBucket){
 if(!path)return;
 if(isCrowRulesMediaPath(path)){await familyMediaRequest("delete",{path});return}
 const {error}=await client.storage.from(legacyBucket).remove([path]);
 if(error)throw error;
}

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
function addCalendarDays(dateString,days){const [y,m,d]=dateString.split("-").map(Number);const date=new Date(Date.UTC(y,m-1,d+days));return date.toISOString().slice(0,10)}
async function loadHeroTodayPlan(){
 const title=$("#hero-welcome-title"),dateEl=$("#today-plan-date"),list=$("#today-plan-list"),count=$("#today-plan-count"),pointsEl=$("#hero-points-total");
 if(title)title.innerHTML='Welcome, '+esc(state.member?.display_name||"family")+'!<br><em>Today is yours.</em>';
 const today=familyDateString(),tomorrow=addCalendarDays(today,1);
 if(dateEl)dateEl.textContent=new Date(today+"T12:00:00").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",timeZone:state.family?.timezone||"America/Los_Angeles"});
 if(list)list.innerHTML='<div class="today-plan-loading">Gathering your family plans…</div>';
 try{
  const [choresResult,doneResult,remindersResult,pointsResult]=await Promise.all([
   client.from("family_chores").select("id,title,description,category,assigned_to,recurrence,due_date,times_per_day").eq("family_id",state.family.id).eq("is_active",true),
   client.from("family_chore_completions").select("id,chore_id,completed_by,completion_number").eq("family_id",state.family.id).eq("completion_date",today),
   client.from("family_reminders").select("id,title,details,remind_at").eq("user_id",state.user.id).gte("remind_at",today+"T00:00:00").lt("remind_at",tomorrow+"T00:00:00").order("remind_at",{ascending:true}),
   client.from("family_point_transactions").select("points").eq("family_id",state.family.id).eq("member_id",state.user.id)
  ]);
  if(choresResult.error)throw choresResult.error;
  if(doneResult.error)throw doneResult.error;
  if(remindersResult.error&& !/does not exist|schema cache/i.test(remindersResult.error.message))throw remindersResult.error;
  if(pointsResult.error)throw pointsResult.error;
  const pointsTotal=(pointsResult.data||[]).reduce((sum,row)=>sum+(Number(row.points)||0),0);
  if(pointsEl)pointsEl.textContent=pointsTotal.toLocaleString()+" points";
  const chores=(choresResult.data||[]).filter(ch=>(!ch.assigned_to||ch.assigned_to===state.user.id)&&choreOccursOn(ch,today));
  const completions=doneResult.data||[];
  const pendingChores=chores.filter(ch=>completions.filter(x=>x.chore_id===ch.id&&x.completed_by===state.user.id).length<Math.max(1,Number(ch.times_per_day||1)));
  const reminders=(remindersResult.data||[]).filter(row=>familyDateString(new Date(row.remind_at))===today);
  const items=[
   ...pendingChores.map(ch=>({title:ch.title,detail:ch.description||ch.category||"Household chore",kind:"Chore",href:"./pages/chores.html"})),
   ...reminders.map(row=>({title:row.title,detail:row.details||new Date(row.remind_at).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"}),kind:"Planner",href:"./pages/planner.html"}))
  ];
  if(list)list.innerHTML=items.map(item=>'<a class="today-plan-item" href="'+item.href+'"><span class="today-plan-check" aria-hidden="true">○</span><span class="today-plan-item-copy"><strong>'+esc(item.title)+'</strong><small>'+esc(item.detail)+'</small></span><span class="today-plan-kind">'+esc(item.kind)+'</span></a>').join("")||'<div class="today-plan-empty">You’re all caught up. No chores or planner reminders are scheduled for you today.</div>';
  if(count)count.textContent=items.length?items.length+" item"+(items.length===1?"":"s")+" on your list today":"Nothing scheduled — enjoy the breathing room";
 }catch(error){if(list)list.innerHTML='<div class="today-plan-empty">Your plan could not be loaded right now. Open your planner or chore list to check today’s details.</div>';if(count)count.textContent="Your family workspace is still available";console.warn("Today plan unavailable:",error)}
}
async function loadHeroFamilyLeaderboard(){
 const host=$("#hero-family-leaderboard-list");if(!host||!state.family?.id)return;
 try{
  const membersResult=await client.from("family_members").select("user_id,display_name").eq("family_id",state.family.id).eq("status","active").order("display_name");
  if(membersResult.error)throw membersResult.error;
  const members=membersResult.data||[];
  if(!members.length){host.innerHTML='<div class="hero-leaderboard-empty">Your family scoreboard will appear when members are active.</div>';return}
  const totals=new Map(members.map(member=>[member.user_id,0]));
  let offset=0,batch=[];
  do{
   const result=await client.from("family_point_transactions").select("member_id,points").eq("family_id",state.family.id).range(offset,offset+499);
   if(result.error)throw result.error;
   batch=result.data||[];
   batch.forEach(row=>totals.set(row.member_id,(totals.get(row.member_id)||0)+(Number(row.points)||0)));
   offset+=batch.length;
  }while(batch.length===500);
  const ranked=members.slice().sort((left,right)=>(totals.get(right.user_id)||0)-(totals.get(left.user_id)||0)||left.display_name.localeCompare(right.display_name));
  const medal=index=>index===0?"♛":index===1?"②":index===2?"③":String(index+1).padStart(2,"0");
  host.innerHTML=ranked.map((member,index)=>{
   const points=totals.get(member.user_id)||0;
   return '<article class="hero-leaderboard-row'+(member.user_id===state.user?.id?' is-you':'')+'"><span class="hero-leaderboard-rank">'+medal(index)+'</span><strong>'+esc(member.display_name)+(member.user_id===state.user?.id?' <small>YOU</small>':'')+'</strong><b>'+points.toLocaleString()+' <small>PTS</small></b></article>';
  }).join("");
 }catch(error){
  host.innerHTML='<div class="hero-leaderboard-empty">The family leaderboard could not load right now. Your points page is still available.</div>';
  console.warn("Family leaderboard unavailable:",error);
 }
}
function initFamilyHeroCarousel(){
const root=$(".focus-welcome"),slides=$$("[data-hero-slide]"),dots=$$("[data-hero-go]"),count=$("#hero-slide-count"),pause=$("#hero-pause");
if(!root||!slides.length)return;
let index=0,timer=null,paused=false;
function show(next){index=(next+slides.length)%slides.length;root.classList.toggle("is-family-slide",index===2);root.classList.toggle("is-journal-slide",index===3);root.classList.toggle("is-today-slide",index===0);slides.forEach((slide,i)=>{const active=i===index;slide.classList.toggle("is-active",active);slide.setAttribute("aria-hidden",String(!active))});dots.forEach((dot,i)=>{const active=i===index;dot.classList.toggle("is-active",active);dot.setAttribute("aria-current",String(active))});if(count)count.textContent=String(index+1).padStart(2,"0")+" / "+String(slides.length).padStart(2,"0")}
function restart(){clearInterval(timer);if(!paused&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches)timer=setInterval(()=>show(index+1),10000)}
pause?.addEventListener("click",()=>{paused=!paused;if(pause){pause.textContent=paused?"Resume":"Pause";pause.setAttribute("aria-pressed",String(paused))}restart()});
$("#hero-prev")?.addEventListener("click",()=>{show(index-1);restart()});$("#hero-next")?.addEventListener("click",()=>{show(index+1);restart()});dots.forEach(dot=>dot.addEventListener("click",()=>{show(Number(dot.dataset.heroGo));restart()}));show(0);restart();
}
async function boot(){
themeInit();
initFamilyHeroCarousel();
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
state.member=chosen.member;state.family={...chosen.family,id:chosen.member.family_id};state.role=chosen.member.role;
installGlobalNavigation();
localStorage.setItem("riehle-family-v2",state.family.id);
if($("#member-name"))$("#member-name").textContent=state.member.display_name;
if($("#family-name"))$("#family-name").textContent=state.family.name;
loadHeroTodayPlan();
loadHeroFamilyLeaderboard();
if($("#family-switcher"))renderFamilySwitcher();

if(document.body.dataset.module){const moduleId=document.body.dataset.module;const specialModules=["chores","planner","journal","shoutouts","admin","points","rewards","search"];const registered=Object.prototype.hasOwnProperty.call(window.RIEHLE_MODULES||{},moduleId);if(!specialModules.includes(moduleId)&&!registered){location.replace(location.pathname.includes("/pages/")?"../hub.html":"./hub.html");return}if(moduleId==="admin"){if(!["owner","admin"].includes(String(state.role||"").toLowerCase())){location.replace(location.pathname.includes("/pages/")?"../hub.html":"./hub.html");return}await renderAdminPanel()}else{try{await loadModulePage(moduleId)}catch(moduleError){const area=$("#module-area");if(area)area.innerHTML='<section class="card"><h2>Unable to load this section</h2><p class="notice error">'+esc(moduleError?.message||"An unexpected error occurred while opening this section.")+'</p><button class="button small" type="button" id="retry-module-load">Try again</button></section>';$("#retry-module-load")?.addEventListener("click",()=>loadModulePage(moduleId).catch(err=>toast(err.message,true)));console.error("Family module initialization failed:",moduleError);}}}
mountGlobalFamilyReels();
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
function mountGlobalFamilyReels(){
 if($("#global-family-reels")||!state.family||!state.user)return;
 const main=$("main");if(!main)return;const hero=main.querySelector(".focus-welcome");if(!hero)return;
 const section=document.createElement("section");section.id="global-family-reels";section.className="global-family-reels shell";
 section.innerHTML='<div class="global-reels-heading"><div><div class="eyebrow">FAMILY CONNECTION · VIDEO MOMENTS</div><h2>Family Video Shoutouts</h2><p>Quick hellos, celebrations and messages from our family.</p></div><a class="button ghost small" href="' + (location.pathname.includes("/pages/")?"./shoutouts.html":"./pages/shoutouts.html") + '">All shoutouts →</a></div><div id="global-family-reel-player"><div class="empty">Loading family videos…</div></div>';
 hero.insertAdjacentElement("afterend",section);
 loadHomeShoutouts();
}
async function loadHomeShoutouts(){
 const host=$("#global-family-reel-player")||$("#home-shoutouts");if(!host||!state.family||!state.user)return;
 host.innerHTML='<div class="home-reel-loading">Loading family reels…</div>';
 try{
  const queryPromise=client.from("family_video_shoutouts").select("id,title,message,media_path,created_at,status,recipient_id").eq("family_id",state.family.id).eq("status","approved").or("recipient_id.is.null,recipient_id.eq."+state.user.id).order("created_at",{ascending:false}).limit(50);
  const queryResult=await Promise.race([queryPromise,new Promise((_,reject)=>setTimeout(()=>reject(new Error("The family video list is taking too long to respond. Please retry.")),15000))]);
  const {data:rows,error}=queryResult;if(error)throw error;
  const reels=await Promise.all((rows||[]).map(async row=>{try{return {...row,media_url:await Promise.race([familyMediaUrl(row.media_path,"family-shoutouts"),new Promise((_,reject)=>setTimeout(()=>reject(new Error("Video link timed out")),10000))])}}catch(mediaError){console.warn("Family reel media link unavailable:",mediaError);return {...row,media_url:"",media_error:true}}}));
  if(!reels.length){host.innerHTML='<div class="empty">No approved family videos yet. Record a hello or celebration and it will appear here after review.</div>';return}
  let activeIndex=0,touchStartY=0,wheelLocked=false,modal=null,modalPlayer=null,returnFocus=null;
  const markup=()=>{const row=reels[activeIndex],date=new Date(row.created_at).toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"});
   return '<div class="home-reel-player" tabindex="0" role="region" aria-label="Family video reels. Use the up and down arrow keys to change videos."><button class="home-reel-arrow" type="button" data-home-reel-step="-1" aria-label="Previous shoutout" '+(activeIndex===0?'disabled':'')+'>↑</button><article class="home-reel-card"><div class="home-reel-video-frame">'+(row.media_url?'<video class="home-reel-video" controls playsinline preload="metadata" aria-label="'+esc(row.title||"Family shoutout")+'" src="'+esc(row.media_url)+'"></video>':'<div class="home-reel-video-unavailable">This video link could not be loaded. Try refreshing the page.</div>')+'<span class="home-reel-overlay-label">RIEHLE FAMILY · REELS</span></div><div class="home-reel-copy"><div class="eyebrow">'+esc(date)+'</div><h3>'+esc(row.title||"Family shoutout")+'</h3>'+(row.message?'<p>'+esc(row.message)+'</p>':'')+'</div></article><button class="home-reel-arrow" type="button" data-home-reel-step="1" aria-label="Next shoutout" '+(activeIndex===reels.length-1?'disabled':'')+'>↓</button></div><div class="home-reel-controls"><button class="button ghost small" type="button" data-home-reel-step="-1" '+(activeIndex===0?'disabled':'')+'>← Previous</button><span class="home-reel-position" aria-live="polite">'+(activeIndex+1)+' / '+reels.length+'</span><button class="button primary small" type="button" data-home-reel-step="1" '+(activeIndex===reels.length-1?'disabled':'')+'>Next →</button></div><div class="home-reel-dots" aria-label="Choose a shoutout">'+reels.map((_,i)=>'<button type="button" data-home-reel-index="'+i+'" class="'+(i===activeIndex?'is-active':'')+'" aria-label="Show shoutout '+(i+1)+'" aria-current="'+(i===activeIndex?'true':'false')+'"></button>').join("")+'</div>';
  };
  const render=(playPopupVideo=false)=>{host.innerHTML=markup();if(modalPlayer){host.querySelector("video")?.pause();modalPlayer.innerHTML=markup();if(playPopupVideo){const nextVideo=modalPlayer.querySelector("video");if(nextVideo){nextVideo.autoplay=true;nextVideo.muted=false;nextVideo.addEventListener("ended",()=>{if(!modalPlayer)return;activeIndex=(activeIndex+1)%reels.length;render(true);},{once:true});const startPlayback=nextVideo.play();if(startPlayback&&typeof startPlayback.catch==="function")startPlayback.catch(error=>{console.warn("Unmuted popup autoplay was blocked; retrying muted:",error);nextVideo.muted=true;nextVideo.play().catch(fallbackError=>console.warn("Popup reel autoplay failed:",fallbackError));});}}}};
  const move=step=>{const next=Math.max(0,Math.min(reels.length-1,activeIndex+step));if(next!==activeIndex){activeIndex=next;render(true);}};
  const handleControls=event=>{const step=event.target.closest("[data-home-reel-step]"),dot=event.target.closest("[data-home-reel-index]");if(step)move(Number(step.dataset.homeReelStep));else if(dot){const n=Number(dot.dataset.homeReelIndex);if(Number.isInteger(n)&&n>=0&&n<reels.length){activeIndex=n;render(true);}}};
  host.addEventListener("click",handleControls);
  host.addEventListener("keydown",event=>{if(event.target.matches("button,video,input,textarea"))return;if(["ArrowDown","ArrowRight","ArrowUp","ArrowLeft"].includes(event.key)){event.preventDefault();move(event.key==="ArrowDown"||event.key==="ArrowRight"?1:-1);}});
  host.addEventListener("touchstart",event=>{touchStartY=event.changedTouches[0]?.clientY||0},{passive:true});host.addEventListener("touchend",event=>{const d=touchStartY-(event.changedTouches[0]?.clientY||0);if(Math.abs(d)>45)move(d>0?1:-1)},{passive:true});
  host.addEventListener("wheel",event=>{if(Math.abs(event.deltaY)<25||wheelLocked)return;event.preventDefault();wheelLocked=true;move(event.deltaY>0?1:-1);setTimeout(()=>{wheelLocked=false;},550)},{passive:false});
  const openButton=document.createElement("button");openButton.type="button";openButton.className="button primary small global-reels-open";openButton.textContent="⛶ Open reels player";openButton.setAttribute("aria-haspopup","dialog");$("#global-family-reels .global-reels-heading")?.append(openButton);
  const closeModal=()=>{if(!modal)return;modal.remove();modal=null;modalPlayer=null;document.body.classList.remove("reels-modal-open");render();returnFocus?.focus();returnFocus=null;};
  const openModal=()=>{if(modal)return;returnFocus=document.activeElement;modal=document.createElement("div");modal.className="family-reels-modal";modal.setAttribute("role","dialog");modal.setAttribute("aria-modal","true");modal.setAttribute("aria-label","Family video shoutouts");modal.innerHTML='<div class="family-reels-modal-backdrop" data-reels-dismiss></div><section class="family-reels-modal-panel"><header><div><div class="eyebrow">RIEHLE FAMILY · VIDEO MOMENTS</div><h2>Family Reels</h2></div><button type="button" class="family-reels-close" aria-label="Close reels player" data-reels-dismiss>×</button></header><div class="family-reels-modal-player"></div><p class="family-reels-modal-hint">Swipe or use the arrows to move between shoutouts. Press Esc to close.</p></section>';document.body.append(modal);document.body.classList.add("reels-modal-open");modalPlayer=modal.querySelector(".family-reels-modal-player");
   modal.addEventListener("click",event=>{if(event.target.closest("[data-reels-dismiss]"))closeModal();else handleControls(event);});
   modal.addEventListener("keydown",event=>{if(event.key==="Escape"){event.preventDefault();closeModal();}else if(!event.target.matches("button,video,input,textarea")&&["ArrowDown","ArrowRight","ArrowUp","ArrowLeft"].includes(event.key)){event.preventDefault();move(event.key==="ArrowDown"||event.key==="ArrowRight"?1:-1);}});
   let touchY=0;modal.addEventListener("touchstart",event=>{touchY=event.changedTouches[0]?.clientY||0},{passive:true});modal.addEventListener("touchend",event=>{const d=touchY-(event.changedTouches[0]?.clientY||0);if(Math.abs(d)>45)move(d>0?1:-1)},{passive:true});
   render(true);modal.querySelector(".family-reels-close")?.focus();};
  openButton.addEventListener("click",openModal);render();
 }catch(error){console.error("Family reels failed to load:",error);host.innerHTML='<div class="notice error">'+esc(error.message||"Family videos are temporarily unavailable.")+' <button type="button" class="button small" data-retry-family-reels>Try again</button></div>';host.querySelector("[data-retry-family-reels]")?.addEventListener("click",()=>loadHomeShoutouts());}
}
async function loadDashboard(){
const now=new Date().toISOString();
const specs=[
 {id:"stat-members",query:()=>client.from("family_members").select("id",{count:"exact",head:true}).eq("family_id",state.family.id).eq("status","active")},
 {id:"stat-events",query:()=>client.from("family_events").select("id",{count:"exact",head:true}).eq("family_id",state.family.id).gte("starts_at",now)},
 {id:"stat-goals",query:()=>client.from("family_goals").select("id",{count:"exact",head:true}).eq("family_id",state.family.id).eq("status","in_progress")},
 {id:"stat-memories",query:()=>client.from("family_memories").select("id",{count:"exact",head:true}).eq("family_id",state.family.id)}
];
const results=await Promise.all(specs.map(async spec=>({spec,result:await spec.query()})));
results.forEach(({spec,result})=>{
 const el=$("#"+spec.id);if(!el)return;
 if(result.error){el.textContent="!";el.title="Count unavailable: "+result.error.message;el.setAttribute("aria-label","Count unavailable")}
 else{el.textContent=String(result.count??0);el.title="Live count from family records";el.setAttribute("aria-label",String(result.count??0))}
});
const {data:activity}=await client.from("family_activity_log").select("activity_type,summary,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(8);const activityBox=$("#recent-activity");if(activityBox)activityBox.innerHTML=(activity||[]).map(x=>'<article class="record"><div><strong>'+esc(x.summary)+'</strong><p>'+esc(x.activity_type)+' · '+new Date(x.created_at).toLocaleString()+'</p></div></article>').join("")||'<div class="empty">Family activity will appear here.</div>';
const {data:news,error:newsError}=await client.from("family_announcements").select("id,title,body,priority,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(5);
const box=$("#recent-news");if(box)box.innerHTML=newsError?'<div class="notice error">Announcements unavailable: '+esc(newsError.message)+'</div>':(news||[]).map(x=>'<article class="record"><div><strong>'+esc(x.title)+'</strong><p>'+esc(x.body)+'</p><span class="record-meta">'+esc(x.priority)+' · '+new Date(x.created_at).toLocaleDateString()+'</span></div></article>').join("")||'<div class="empty">No family announcements yet.</div>';
}
async function loadModulePage(moduleId){
if(moduleId==="search"){loadUniversalSearch();return}
if(moduleId==="communication"&&window.RiehleCommunication){await window.RiehleCommunication.render({client,state,toast,renderFeature});return}
if(moduleId==="shoutouts"){await renderVideoShoutouts();return}
if(moduleId==="chores"){await renderMyChores();return}
if(moduleId==="points"){await renderPointsPage();return}
if(moduleId==="rewards"){await renderRewardsPage();return}
const def=window.RIEHLE_MODULES?.[moduleId];if(!def)return;
state.module=def;
if($("#page-title"))$("#page-title").textContent=def.title;if($("#page-desc"))$("#page-desc").textContent=def.description;
const area=$("#module-area");area.innerHTML="";
const currentRole=String(state.role||"").toLowerCase();if(def.allowedRoles&&!def.allowedRoles.includes(currentRole)){area.innerHTML='<section class="card admin-access-card"><div class="eyebrow">RESTRICTED FAMILY WORKSPACE</div><h2>Access restricted</h2><p>This workspace is limited to adults and family administrators. Your account remains signed in, and no records have been changed.</p><a class="button primary" href="./family.html">Return to family directory</a></section>';return}if(def.adminOnly&&!["owner","admin","family_owner","family_admin","super_admin"].includes(currentRole)){area.innerHTML='<section class="card admin-access-card"><div class="eyebrow">RESTRICTED FAMILY WORKSPACE</div><h2>Administrator access required</h2><p>This area is available to designated family owners and administrators. Your account remains signed in, and no records have been changed.</p><a class="button primary" href="./family.html">Return to family directory</a></section>';return}
for(const feature of def.features){area.appendChild(await renderFeature(feature))}
if(moduleId==="journal"){
 const prompts={
  dream:"MY DREAM\nWhat do I truly want for my life? What would I love to experience, create, learn, or become? Why does this dream matter to me?\n\n",
  position:"WHERE I AM TODAY\nWhich stage am I at: dreaming, exploring, planning, beginning, building momentum, facing a setback, or celebrating progress? What makes me say that?\n\n",
  progress:"MY PROGRESS SO FAR\nWhat have I already done, learned, or overcome? What small win deserves recognition? What am I proud of, even if I am not at the finish line?\n\n",
  next:"MY NEXT STEP\nWhat is one realistic action I can take next? When could I take it? What might get in the way, and what support would help?\n\n"
 };
 document.querySelectorAll("[data-journal-prompt]").forEach(button=>button.addEventListener("click",()=>{
  const field=area.querySelector('textarea[name="body"],textarea');
  if(!field){toast("Open a new journal entry first, then choose a reflection prompt.",true);return}
  const prompt=prompts[button.dataset.journalPrompt]||"";
  field.value=(field.value?field.value.trimEnd()+"\n\n":"")+prompt;
  field.focus();field.dispatchEvent(new Event("input",{bubbles:true}));
  field.scrollIntoView({behavior:"smooth",block:"center"});
 }));
}
if(moduleId==="calendar")await loadFamilyCalendar();
if(moduleId==="heritage"){await loadFamilyTree();await loadFamilyMap();}
if(moduleId==="household")await renderDailyChores();
if(moduleId==="meals")await renderWeeklyDinners();
}
async function loadUniversalSearch(){
const area=$("#module-area");if(!area)return;
area.innerHTML='<section class="card"><div class="eyebrow">SEARCH YOUR FAMILY ARCHIVE</div><h2>Find a person, place or memory</h2><form id="family-search-form" class="toolbar"><input class="search" id="family-search-query" placeholder="Search names, stories, events, records…" required><button class="button primary">Search family records</button></form><p class="table-note">Search respects the same family access permissions as the rest of the hub.</p><div id="family-search-results" class="record-list"><div class="empty">Enter a search term to begin.</div></div></section>';
$("#family-search-form").addEventListener("submit",async e=>{e.preventDefault();const q=$("#family-search-query").value.trim();if(q.length<2){toast("Enter at least two characters.",true);return}const results=$("#family-search-results");results.innerHTML='<div class="empty">Searching family records…</div>';const targets=[["family_members","display_name","Family directory","./family.html"],["family_events","title","Calendar","./calendar.html"],["family_special_dates","title","Calendar","./calendar.html"],["family_announcements","title","Communication","./communication.html"],["family_memories","title","Memories","./memories.html"],["family_ancestors","full_name","Heritage","./heritage.html"],["family_history_people","full_name","Heritage","./heritage.html"],["family_stories","title","Oral history","./oral-history.html"],["family_oral_histories","title","Oral history","./oral-history.html"],["family_legacy_exhibits","title","Museum","./museum.html"],["family_pets","name","Pets","./pets.html"],["family_trips","title","Travel","./travel.html"],["family_knowledge_resources","title","Knowledge","./education.html"],["family_goals","title","Goals","./goals.html"],["family_chores","title","Household","./household.html"],["family_documents","title","Documents","./communication.html"]];const found=await Promise.all(targets.map(async t=>{const {data,error}=await client.from(t[0]).select("*").eq("family_id",state.family.id).ilike(t[1],"%"+q+"%").limit(5);return error?[]:(data||[]).map(row=>({title:row[t[1]]||"Family record",detail:row.description||row.body||row.story||row.notes||row.location||"",category:t[2],href:t[3]}))}));const rows=found.flat();results.innerHTML=rows.map(x=>'<article class="record"><div><strong>'+esc(x.title)+'</strong><p>'+esc(x.detail)+'</p><span class="record-meta">'+esc(x.category)+'</span></div><a class="button small" href="'+x.href+'">Open section</a></article>').join("")||'<div class="empty">No matching family records were found.</div>'});
}
function familyDateString(date=new Date()){
 const zone=state.family?.timezone||"America/Los_Angeles";
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
 const part=type=>parts.find(x=>x.type===type)?.value||"00";
 return part("year")+"-"+part("month")+"-"+part("day");
}
function choreOccursOn(chore,dateString){
 const recurrence=String(chore.recurrence||"one_time").toLowerCase();
 if(!chore.due_date)return true;
 const [yy,mm,dd]=String(chore.due_date).slice(0,10).split("-").map(Number);
 const [ty,tm,td]=String(dateString).slice(0,10).split("-").map(Number);
 if(!yy||!mm||!dd||!ty||!tm||!td)return false;
 const start=new Date(Date.UTC(yy,mm-1,dd));
 const target=new Date(Date.UTC(ty,tm-1,td));
 const days=Math.round((target-start)/86400000);
 if(days<0)return false;
 const monthOffset=(ty-yy)*12+(tm-mm);
 const targetMonthLastDay=new Date(Date.UTC(ty,tm,0)).getUTCDate();
 const scheduledMonthDay=Math.min(dd,targetMonthLastDay);
 switch(recurrence){
  case "one_time":return days===0;
  case "daily":return true;
  case "weekdays":return target.getUTCDay()>=1&&target.getUTCDay()<=5;
  case "weekends":return (target.getUTCDay()===0||target.getUTCDay()===6);
  case "weekly":return days%7===0;
  case "biweekly":return days%14===0;
  case "monthly":return td===1;
  case "bimonthly":return monthOffset>=0&&monthOffset%2===0&&td===scheduledMonthDay;
  case "quarterly":return monthOffset>=0&&monthOffset%3===0&&td===scheduledMonthDay;
  case "yearly":{
   const lastDay=new Date(Date.UTC(ty,mm,0)).getUTCDate();
   return tm===mm&&td===Math.min(dd,lastDay);
  }
  case "as_needed":return true;
  default:return days===0;
 }
}
function choreRecurrenceLabel(value){
 return ({one_time:"One time",daily:"Daily",weekdays:"Weekdays",weekends:"Weekends",weekly:"Weekly",biweekly:"Every 2 weeks",monthly:"Monthly",bimonthly:"Every 2 months",quarterly:"Every 3 months",yearly:"Yearly",as_needed:"As needed"})[String(value||"one_time").toLowerCase()]||"One time";
}
function choreCompletionMarkup(chore, completionRows, members, canRecordForOthers) {
 const visibleMembers=members.filter(m=>(!chore.assigned_to||m.user_id===chore.assigned_to)&&(canRecordForOthers||m.user_id===state.user.id));
 const target=Math.max(1,Number(chore.times_per_day||1));
 return visibleMembers.map(member=>{
  const rows=completionRows.filter(x=>x.chore_id===chore.id&&x.completed_by===member.user_id).sort((a,b)=>Number(a.completion_number)-Number(b.completion_number));
  const count=rows.length;
  const isMe=member.user_id===state.user.id;
  const actionLabel=isMe?"I did this ✓":"Mark done ✓";
  return '<div class="chore-person-progress"><span>'+esc(member.display_name)+' <strong>'+count+'/'+target+'</strong>'+(count>0?' <span class="chore-done-label">✓ '+(count>=target?'Done for today':count+' completed')+'</span>':'')+'</span><div class="record-actions"><button class="button small" type="button" data-chore-step="remove" data-chore-id="'+esc(chore.id)+'" data-member-id="'+esc(member.user_id)+'" '+(count===0?'disabled':'')+' aria-label="Undo last completion for '+esc(member.display_name)+'">Undo</button><button class="button small primary chore-done-action" type="button" data-chore-step="add" data-chore-id="'+esc(chore.id)+'" data-member-id="'+esc(member.user_id)+'" '+(count>=target?'disabled':'')+' aria-label="'+(isMe?'Mark this chore complete for yourself':'Mark this chore complete for '+esc(member.display_name))+'">'+(count>=target?'✓ Done':actionLabel)+'</button></div></div>';
 }).join("")||'<span class="record-meta">No eligible family members.</span>';
}
function bindChoreCompletionControls(root, chores, members, completionRows, date, canRecordForOthers, rerender) {
 root.querySelectorAll("[data-chore-step]").forEach(button=>button.addEventListener("click",async()=>{
  const choreId=button.dataset.choreId,userId=button.dataset.memberId,step=button.dataset.choreStep;
  const chore=chores.find(x=>x.id===choreId);if(!chore)return;
  if(!canRecordForOthers&&userId!==state.user.id)return;
  const rows=completionRows.filter(x=>x.chore_id===choreId&&x.completed_by===userId).sort((a,b)=>Number(a.completion_number)-Number(b.completion_number));
  const target=Math.max(1,Number(chore.times_per_day||1));
  if(step==="add"&&rows.length>=target)return;
  if(step==="remove"&&!rows.length)return;
  button.disabled=true;
  try{
   let result;
   if(step==="add")result=await client.from("family_chore_completions").insert({family_id:state.family.id,chore_id:choreId,completion_date:date,completed_by:userId,completion_number:rows.length+1,note:""});
   else result=await client.from("family_chore_completions").delete().eq("id",rows[rows.length-1].id).eq("family_id",state.family.id);
   if(result.error)throw result.error;
   toast(step==="add"?"Chore completion recorded.":"Last completion removed.");await rerender();
  }catch(error){toast(error.message||"Unable to update chore completion.",true);button.disabled=false}
 }));
}
async function renderDailyChores(){
 const area=$("#module-area");if(!area)return;
 const card=document.createElement("section");card.className="card";
 card.innerHTML='<div class="eyebrow">TODAY · HOUSEHOLD ROUTINE</div><h2>Daily chore checklist</h2><p>Finished a chore? Tap “I did this ✓” once. Your name and completion are saved to the family checklist.</p><div id="daily-chore-progress" class="table-note"></div><div id="daily-chore-list" class="record-list"><div class="empty">Loading today’s chores…</div></div>';
 area.prepend(card);
 const list=card.querySelector("#daily-chore-list"),progress=card.querySelector("#daily-chore-progress"),today=familyDateString();
 const [chores,members]=await Promise.all([client.from("family_chores").select("*").eq("family_id",state.family.id).eq("is_active",true).order("category").order("title"),client.from("family_members").select("user_id,display_name").eq("family_id",state.family.id).eq("status","active")]);
 if(chores.error||members.error){list.innerHTML='<div class="notice error">'+esc((chores.error||members.error).message)+'</div>';return}
 const memberRows=members.data||[],canRecordForOthers=["owner","admin","adult"].includes(String(state.role||"").toLowerCase());
 const render=async()=>{
  const [done]=await Promise.all([client.from("family_chore_completions").select("id,chore_id,completed_by,completion_number").eq("family_id",state.family.id).eq("completion_date",today)]);
  if(done.error){list.innerHTML='<div class="notice error">'+esc(done.error.message)+'</div>';return}
  const completionRows=done.data||[],rows=(chores.data||[]).filter(x=>choreOccursOn(x,today));
  const total=rows.reduce((sum,ch)=>sum+completionRows.filter(x=>x.chore_id===ch.id).length,0),target=rows.reduce((sum,ch)=>sum+Math.max(1,Number(ch.times_per_day||1))*(ch.assigned_to?1:memberRows.length),0);
  progress.textContent=total+" of "+target+" possible member completions recorded today";
  list.innerHTML=rows.map(ch=>'<article class="record daily-chore-row"><div><strong>'+esc(ch.title)+'</strong><p>'+esc(ch.category||"General")+' · '+esc(ch.assigned_to?(memberRows.find(m=>m.user_id===ch.assigned_to)?.display_name||"Assigned member"):"Anyone")+' · '+esc(choreRecurrenceLabel(ch.recurrence))+' · '+Math.max(1,Number(ch.times_per_day||1))+' time(s) per person/day</p></div><div class="chore-completion-people">'+choreCompletionMarkup(ch,completionRows,memberRows,canRecordForOthers)+'</div></article>').join("")||'<div class="empty">No chores scheduled for today yet.</div>';
  bindChoreCompletionControls(list,rows,memberRows,completionRows,today,canRecordForOthers,render);
 };
 window.__refreshDailyChores=render;await render();
}
async function renderMyChores(){
 const area=$("#module-area");if(!area)return;
 area.innerHTML='<section class="card chore-dashboard"><div class="eyebrow">YOUR HOUSEHOLD RESPONSIBILITIES</div><h2>My chores</h2><p>When you finish a chore, tap “I did this ✓”. Your completion is saved under your signed-in account.</p><div id="my-chore-summary" class="tree-overview"><div><strong>—</strong><span>Assigned to me</span></div><div><strong>—</strong><span>Completed today</span></div><div><strong>—</strong><span>Still to do</span></div></div><div class="toolbar chore-toolbar"><label for="my-chore-date">Showing date</label><input id="my-chore-date" type="date"><button class="button small" id="my-chore-today" type="button">Today</button></div><div id="my-chore-list" class="record-list"><div class="empty">Loading your chores…</div></div><p class="table-note">Your completed chores are recorded under your signed-in account. Adults and administrators can also record a completion for another member.</p></section>';
 const list=$("#my-chore-list"),dateInput=$("#my-chore-date"),summary=$("#my-chore-summary"),localDate=()=>familyDateString();dateInput.value=localDate();
 const [chores,members]=await Promise.all([client.from("family_chores").select("*").eq("family_id",state.family.id).eq("is_active",true).order("due_date").order("title"),client.from("family_members").select("user_id,display_name").eq("family_id",state.family.id).eq("status","active")]);
 if(chores.error||members.error){list.innerHTML='<div class="notice error">'+esc((chores.error||members.error).message)+'</div>';return}
 const memberRows=members.data||[],canRecordForOthers=["owner","admin","adult"].includes(String(state.role||"").toLowerCase());
 async function render(){
  const date=dateInput.value||localDate(),rows=(chores.data||[]).filter(c=>(!c.assigned_to||c.assigned_to===state.user.id)&&choreOccursOn(c,date));
  const {data:done,error}=await client.from("family_chore_completions").select("id,chore_id,completed_by,completion_number").eq("family_id",state.family.id).eq("completion_date",date);
  if(error){list.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return}
  const completionRows=done||[],mine=rows.filter(c=>c.assigned_to===state.user.id).length,doneCount=rows.reduce((sum,ch)=>sum+completionRows.filter(x=>x.chore_id===ch.id).length,0),remaining=rows.reduce((sum,ch)=>sum+Math.max(0,Math.max(1,Number(ch.times_per_day||1))-completionRows.filter(x=>x.chore_id===ch.id&&x.completed_by===state.user.id).length),0);
  summary.innerHTML='<div><strong>'+mine+'</strong><span>Assigned to me</span></div><div><strong>'+doneCount+'</strong><span>Completions today</span></div><div><strong>'+remaining+'</strong><span>My remaining completions</span></div>';
  list.innerHTML=rows.map(ch=>'<article class="record my-chore-record"><div><strong>'+esc(ch.title)+'</strong><p>'+esc(ch.description||ch.category||"Household task")+' · '+esc(ch.assigned_to?memberRows.find(m=>m.user_id===ch.assigned_to)?.display_name||"Assigned member":"Open to everyone")+' · '+esc(choreRecurrenceLabel(ch.recurrence))+(ch.due_date?" · Starts "+esc(ch.due_date):" · No start date")+' · '+Math.max(1,Number(ch.times_per_day||1))+' time(s) per person/day</p></div><div class="chore-completion-people">'+choreCompletionMarkup(ch,completionRows,memberRows,canRecordForOthers)+'</div></article>').join("")||'<div class="empty">No chores are assigned to you for this date.</div>';
  bindChoreCompletionControls(list,rows,memberRows,completionRows,date,canRecordForOthers,render);
 }
 dateInput.addEventListener("change",render);$("#my-chore-today").addEventListener("click",()=>{dateInput.value=localDate();render()});await render();
}
async function renderWeeklyDinners(){
const area=$("#module-area");if(!area)return;
const card=document.createElement("section");card.className="card";card.innerHTML='<div class="eyebrow">MONDAY – SUNDAY</div><div class="toolbar"><h2>Who’s cooking this week?</h2><div><button class="button small" id="dinner-prev" type="button">← Previous</button> <button class="button small" id="dinner-next" type="button">Next →</button></div></div><div id="dinner-week-label" class="table-note"></div><div id="dinner-week-grid" class="dinner-week-grid"><div class="empty">Loading dinners…</div></div>';
area.prepend(card);
let offset=0;
const render=async()=>{
const today=new Date();today.setHours(12,0,0,0);const monday=new Date(today);monday.setDate(today.getDate()-((today.getDay()+6)%7)+offset*7);
const dates=Array.from({length:7},(_,i)=>{const d=new Date(monday);d.setDate(monday.getDate()+i);return d});
const fmt=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const start=fmt(dates[0]),end=fmt(dates[6]);card.querySelector("#dinner-week-label").textContent=dates[0].toLocaleDateString(undefined,{month:"long",day:"numeric"})+" – "+dates[6].toLocaleDateString(undefined,{month:"long",day:"numeric",year:"numeric"});
const [meals,members]=await Promise.all([
client.from("family_meal_plans").select("*").eq("family_id",state.family.id).eq("meal_type","dinner").gte("plan_date",start).lte("plan_date",end).order("plan_date"),
client.from("family_members").select("user_id,display_name").eq("family_id",state.family.id).eq("status","active")
]);
const grid=card.querySelector("#dinner-week-grid");
if(meals.error||members.error){grid.innerHTML='<div class="notice error">'+esc((meals.error||members.error).message)+'</div>';return}
const names=new Map((members.data||[]).map(x=>[x.user_id,x.display_name]));
grid.innerHTML=dates.map(d=>{const key=fmt(d),entry=(meals.data||[]).find(x=>x.plan_date===key);return '<article class="dinner-day"><div class="dinner-day-name">'+d.toLocaleDateString(undefined,{weekday:"long"})+'</div><div class="dinner-date">'+d.toLocaleDateString(undefined,{month:"short",day:"numeric"})+'</div>'+(entry?'<strong>'+esc(entry.title)+'</strong><span class="dinner-cook">Cooking: '+esc(names.get(entry.cook_user_id)||"Not assigned")+'</span>'+(entry.notes?'<p>'+esc(entry.notes)+'</p>':''):'<div class="dinner-empty">No dinner planned</div>')+'</article>'}).join("");
};
card.querySelector("#dinner-prev").addEventListener("click",()=>{offset--;render()});card.querySelector("#dinner-next").addEventListener("click",()=>{offset++;render()});
window.__refreshDinnerWeek=render;await render();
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
const queryError=[events,special,celebrations,traditions].find(result=>result.error)?.error;if(queryError){grid.innerHTML='<div class="notice error">Calendar records could not be loaded: '+esc(queryError.message)+'</div>';return}
const items={};const add=(date,item)=>{if(!date||Number.isNaN(date.getTime()))return;const d=fmt(date);(items[d]??=[]).push(item)};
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
box.innerHTML='<div class="empty">Loading family tree…</div>';
let people=[],rels=[],source="family_history_people";
const memberLookup=await client.from("family_members").select("user_id,display_name").eq("family_id",state.family.id).eq("status","active");
if(memberLookup.error){box.innerHTML='<div class="notice error">'+esc(memberLookup.error.message)+'</div>';return}
const linkedNames=new Map((memberLookup.data||[]).map(member=>[member.user_id,member.display_name]));
let result=await Promise.all([
 client.from("family_history_people").select("*").eq("family_id",state.family.id).order("birth_date"),
 client.from("family_history_relationships").select("*").eq("family_id",state.family.id)
]);
if(result[0].error||result[1].error){box.innerHTML='<div class="notice error">'+esc((result[0].error||result[1].error).message)+'</div>';return}
people=await Promise.all((result[0].data||[]).map(async p=>{let photoUrl=p.photo_path||"";if(photoUrl&&!(photoUrl.startsWith("https://")||photoUrl.startsWith("http://"))){try{photoUrl=await familyMediaUrl(photoUrl,"family-memories")}catch(_){photoUrl=""}}return {...p,photo_url:photoUrl}}));
rels=result[1].data||[];
if(!people.length){
 source="family_ancestors";
 result=await Promise.all([
  client.from("family_ancestors").select("*").eq("family_id",state.family.id).order("birth_date"),
  client.from("family_ancestor_relationships").select("*").eq("family_id",state.family.id)
 ]);
 if(result[0].error||result[1].error){box.innerHTML='<div class="notice error">'+esc((result[0].error||result[1].error).message)+'</div>';return}
 people=result[0].data||[];rels=result[1].data||[];
}
if(!people.length){
 box.innerHTML='<div class="heritage-start"><h3>Your family tree starts with one person</h3><p>Use the <strong>Ancestor profiles</strong> form below to add yourself, a parent, grandparent or another known relative. Then add a relationship to connect each person.</p><ol><li><strong>Add people:</strong> enter a full name and any known birth details. You can leave unknown dates blank.</li><li><strong>Connect spouses:</strong> add a relationship with type <em>spouse</em> between the two people.</li><li><strong>Connect generations:</strong> add <em>parent</em> from parent to child (or <em>child</em> in the reverse direction).</li><li><strong>Build gradually:</strong> save what you know, then add photos, stories and sources over time.</li></ol><a class="button primary" href="#module-area">Go to ancestor profiles ↓</a><p class="table-note">The tree never invents relatives or assumes a relationship. Only the connections you record are displayed.</p></div>';
 return;
}
const byId=new Map(people.map(p=>[p.id,p]));
const parents=new Map(),children=new Map(),spouses=new Map(),partnerKinds=new Map(),relatedIds=new Set(),ancestryIds=new Set();
const formatFamilyDate=value=>{if(!value)return "";const parts=String(value).slice(0,10).split("-").map(Number);return parts.length===3?new Date(parts[0],parts[1]-1,parts[2]).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}):String(value)};
const relationshipDetails=new Map();
const addRelationship=(id,label,notes)=>{if(!id)return;relationshipDetails.set(id,[...(relationshipDetails.get(id)||[]),{label,notes:notes||""}])};
rels.forEach(r=>{
 const first=byId.get(r.person_id),second=byId.get(r.related_person_id);if(!first||!second)return;
 relatedIds.add(first.id);relatedIds.add(second.id);
 const a=first.full_name||first.display_name||"Unknown person",b=second.full_name||second.display_name||"Unknown person",note=String(r.notes||"").trim();
 if(r.relationship_type==="parent"){addRelationship(r.person_id,"Parent of "+b,note);addRelationship(r.related_person_id,"Child of "+a,note)}
 else if(r.relationship_type==="child"){addRelationship(r.person_id,"Child of "+b,note);addRelationship(r.related_person_id,"Parent of "+a,note)}
 else if(r.relationship_type==="step_child"){addRelationship(r.person_id,"Step-parent of "+b,note);addRelationship(r.related_person_id,"Step-child of "+a,note)}
 else if(r.relationship_type==="spouse"){addRelationship(r.person_id,"Spouse / partner of "+b,note);addRelationship(r.related_person_id,"Spouse / partner of "+a,note)}
 else if(r.relationship_type==="ex_spouse"){addRelationship(r.person_id,"Former spouse of "+b,note);addRelationship(r.related_person_id,"Former spouse of "+a,note)}
 else if(r.relationship_type==="sibling"){addRelationship(r.person_id,"Sibling of "+b,note);addRelationship(r.related_person_id,"Sibling of "+a,note)}
 else if(r.relationship_type==="mother_in_law"){addRelationship(r.person_id,"Mother-in-law of "+b,note);addRelationship(r.related_person_id,"Son/daughter-in-law of "+a,note)}
 else if(r.relationship_type==="father_in_law"){addRelationship(r.person_id,"Father-in-law of "+b,note);addRelationship(r.related_person_id,"Son/daughter-in-law of "+a,note)}
 else if(r.relationship_type==="son_in_law"){addRelationship(r.person_id,"Son-in-law of "+b,note);addRelationship(r.related_person_id,"Parent-in-law of "+a,note)}
 else if(r.relationship_type==="daughter_in_law"){addRelationship(r.person_id,"Daughter-in-law of "+b,note);addRelationship(r.related_person_id,"Parent-in-law of "+a,note)}
 else if(r.relationship_type==="brother_in_law"){addRelationship(r.person_id,"Brother-in-law of "+b,note);addRelationship(r.related_person_id,"Sibling-in-law of "+a,note)}
 else if(r.relationship_type==="sister_in_law"){addRelationship(r.person_id,"Sister-in-law of "+b,note);addRelationship(r.related_person_id,"Sibling-in-law of "+a,note)}
 else {addRelationship(r.person_id,(r.relationship_type||"Related")+" · "+b,note);addRelationship(r.related_person_id,(r.relationship_type||"Related")+" · "+a,note)}
});
rels.forEach(r=>{
 let parent=null,child=null;
 // Only explicitly recorded parent/child links establish ancestry.
 // Step-parent links remain visible in profiles but never alter biological generation placement.
 if(r.relationship_type==="parent"){parent=r.person_id;child=r.related_person_id}
 else if(r.relationship_type==="child"){parent=r.related_person_id;child=r.person_id}
 if(parent&&child&&byId.has(parent)&&byId.has(child)){
  ancestryIds.add(parent);ancestryIds.add(child);
  parents.set(child,[...(parents.get(child)||[]),parent]);
  children.set(parent,[...(children.get(parent)||[]),child]);
 }
 if(["spouse","ex_spouse"].includes(r.relationship_type)&&byId.has(r.person_id)&&byId.has(r.related_person_id)){
  const pair=[r.person_id,r.related_person_id].sort().join("|");
  partnerKinds.set(pair,r.relationship_type);
  spouses.set(r.person_id,[...(spouses.get(r.person_id)||[]),r.related_person_id]);
  spouses.set(r.related_person_id,[...(spouses.get(r.related_person_id)||[]),r.person_id]);
 }
});
// Detect cycles only in the parent/child ancestry graph. Step-parent, spouse and sibling links are not ancestry edges.
const cycleNodes=new Set(),visitState=new Map(),visitStack=[];
const visitFamily=id=>{
 const state=visitState.get(id)||0;
 if(state===1){const start=visitStack.indexOf(id);if(start>=0)visitStack.slice(start).forEach(node=>cycleNodes.add(node));cycleNodes.add(id);return}
 if(state===2)return;
 visitState.set(id,1);visitStack.push(id);
 (children.get(id)||[]).forEach(visitFamily);
 visitStack.pop();visitState.set(id,2);
};
ancestryIds.forEach(id=>visitFamily(id));
const levels=new Map(),levelState=new Map(),unplacedByCycle=new Set();
const levelFor=id=>{
 if(cycleNodes.has(id)){unplacedByCycle.add(id);return null}
 if(levelState.get(id)===1){unplacedByCycle.add(id);return null}
 if(levels.has(id))return levels.get(id);
 levelState.set(id,1);
 const parentIds=parents.get(id)||[];
 let level=0;
 for(const parentId of parentIds){const parentLevel=levelFor(parentId);if(parentLevel===null){unplacedByCycle.add(id);level=null;break}level=Math.max(level,parentLevel+1)}
 levelState.set(id,2);levels.set(id,level);return level;
};
ancestryIds.forEach(id=>levelFor(id));
const connectedCount=relatedIds.size;
const spousePairs=new Set();
rels.filter(r=>["spouse","ex_spouse"].includes(r.relationship_type)&&byId.has(r.person_id)&&byId.has(r.related_person_id)).forEach(r=>spousePairs.add([r.person_id,r.related_person_id].sort().join("|")));
// Assign non-ancestry partners and recorded siblings to a known display row where possible.
const displayLevels=new Map([...levels.entries()].filter(([,level])=>level!==null));
// Spouses and siblings belong on the same displayed generation, even when one person's
// own parents have not yet been added. Then carry that aligned generation down to children.
for(let pass=0;pass<people.length;pass++){
 let changed=false;
 rels.forEach(r=>{
  if(!["spouse","ex_spouse","sibling"].includes(r.relationship_type))return;
  const a=displayLevels.get(r.person_id),b=displayLevels.get(r.related_person_id);
  if(a!==undefined&&b!==undefined){
   const shared=Math.max(a,b);
   if(a!==shared){displayLevels.set(r.person_id,shared);changed=true}
   if(b!==shared){displayLevels.set(r.related_person_id,shared);changed=true}
  }else if(a!==undefined){displayLevels.set(r.related_person_id,a);changed=true}
  else if(b!==undefined){displayLevels.set(r.person_id,b);changed=true}
 });
 parents.forEach((parentIds,childId)=>{
  const childLevel=displayLevels.get(childId);
  parentIds.forEach(parentId=>{
   const parentLevel=displayLevels.get(parentId);
   if(parentLevel!==undefined&&childLevel!==undefined&&childLevel<parentLevel+1){displayLevels.set(childId,parentLevel+1);changed=true}
  });
 });
 if(!changed)break;
}
const rowGroups=new Map();
displayLevels.forEach((level,id)=>{if(!rowGroups.has(level))rowGroups.set(level,[]);rowGroups.get(level).push(id)});
const orderedLevels=[...rowGroups.keys()].sort((a,b)=>a-b);
const sortedPeople=ids=>ids.sort((a,b)=>{
 const pa=byId.get(a),pb=byId.get(b);
 return (pa.birth_date||"").localeCompare(pb.birth_date||"")||(pa.full_name||pa.display_name||"").localeCompare(pb.full_name||pb.display_name||"");
});
const profileCard=id=>{
 const person=byId.get(id);if(!person)return "";
 const name=person.full_name||person.display_name||"Unnamed profile";
 const dates=[person.birth_date?"Born "+formatFamilyDate(person.birth_date):"",person.death_date?"Died "+formatFamilyDate(person.death_date):""].filter(Boolean).join(" · ");
 const memberName=person.linked_member_user_id?linkedNames.get(person.linked_member_user_id):"";
 const relsForPerson=relationshipDetails.get(id)||[];
 return '<article class="tree-person-card" id="tree-person-'+esc(id)+'" data-person-id="'+esc(id)+'"><div class="tree-card-top">'+(person.photo_url?'<img src="'+esc(person.photo_url)+'" alt="">':'<span class="tree-avatar">♧</span>')+'<div class="tree-card-heading"><strong>'+esc(name)+'</strong><small>'+esc(dates||"Dates not recorded")+'</small></div></div><div class="tree-card-status">'+(person.is_living===false?"Deceased":person.is_living===true?"Living":"Life status not recorded")+'</div>'+(relsForPerson.length?'<ul class="tree-card-links">'+relsForPerson.map(item=>'<li>'+esc(item.label)+'</li>').join("")+'</ul>':'<p class="tree-card-no-links">No relationships recorded yet</p>')+(person.linked_member_user_id?'<small class="tree-card-account">'+esc(memberName?"Linked family account · "+memberName:"Linked family account")+'</small>':"")+'</article>';
};
const rowMarkup=(title,ids,kind="")=>{
 const ordered=sortedPeople(ids),remaining=new Set(ordered);
 const cards=ordered.map(id=>{
  if(!remaining.has(id))return "";
  const partner=(spouses.get(id)||[]).find(other=>remaining.has(other)&&partnerKinds.get([id,other].sort().join("|"))==="spouse");
  remaining.delete(id);
  if(partner){remaining.delete(partner);return '<div class="tree-couple-cluster"><div class="tree-couple-label">Married</div>'+profileCard(id)+profileCard(partner)+'</div>'}
  return profileCard(id);
 }).join("");
 return '<section class="tree-visual-row '+kind+'"><h3>'+esc(title)+'</h3><div class="tree-visual-row-people">'+cards+'</div></section>';
};
const rows=[];
orderedLevels.forEach(level=>{
 const ids=rowGroups.get(level).filter(id=>byId.has(id));
 if(ids.length)rows.push(rowMarkup("Generation "+(level+1),ids));
});
const cycleIds=people.filter(p=>cycleNodes.has(p.id)).map(p=>p.id);
const unplacedIds=people.filter(p=>relatedIds.has(p.id)&&!displayLevels.has(p.id)&&!cycleNodes.has(p.id)).map(p=>p.id);
const isolatedIds=people.filter(p=>!relatedIds.has(p.id)).map(p=>p.id);
if(cycleIds.length)rows.push(rowMarkup("Ancestry needs review",cycleIds,"tree-review-row"));
if(unplacedIds.length)rows.push(rowMarkup("Other recorded family connections",unplacedIds,"tree-unplaced-row"));
if(isolatedIds.length)rows.push(rowMarkup("Profiles not yet connected",isolatedIds,"tree-unplaced-row"));
const generationCount=orderedLevels.length;
const cycleCount=cycleNodes.size;
const unresolvedCount=unplacedByCycle.size;
box.innerHTML='<div class="tree-controls"><div><strong>Family tree</strong><span>A clean, connected view of the family. Each card shows the essentials; relationship details remain in the family records below.</span></div></div><div class="tree-search"><label for="family-tree-search">Find a family member</label><input id="family-tree-search" type="search" placeholder="Search names in this family tree" autocomplete="off"><span id="family-tree-search-count" aria-live="polite">Showing all '+people.length+' people</span></div><div class="tree-tools"><label>Focus on a relative<select id="family-tree-focus"><option value="">All family members</option>'+people.slice().sort((a,b)=>(a.full_name||a.display_name||"").localeCompare(b.full_name||b.display_name||"")).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.full_name||p.display_name||"Unnamed profile")+'</option>').join("")+'</select></label><label>Jump to generation<select id="family-tree-generation"><option value="">All generations</option>'+orderedLevels.map(level=>'<option value="'+level+'">Generation '+(level+1)+'</option>').join("")+'</select></label><div class="tree-tool-actions"><button type="button" class="button small" id="family-tree-reset">Reset view</button><button type="button" class="button small" id="family-tree-print">Print tree</button></div></div><div class="tree-overview"><div><strong>'+people.length+'</strong><span>People recorded</span></div><div><strong>'+generationCount+'</strong><span>Generations established</span></div><div><strong>'+spousePairs.size+'</strong><span>Spouse / former-spouse links</span></div><div><strong>'+connectedCount+'</strong><span>People with recorded links</span></div></div><div class="tree-help">Showing '+(source==="family_ancestors"?"ancestor profiles":"family history profiles")+'. Numbered generations follow recorded parent/child links only. Step-parent, spouse, former-spouse and sibling connections are drawn separately and do not create biological ancestry. Incomplete or circular ancestry stays visible in its own row. No relatives or relationships are inferred.</div>'+(cycleCount?'<div class="notice error"><strong>Family tree review needed.</strong> A circular parent/child path was detected among '+cycleCount+' profile(s). '+unresolvedCount+' profile(s) could not be assigned a reliable generation. Review those recorded links before adding ancestry.</div>':"")+'<div class="tree-visual-scroll"><div class="tree-visual-canvas"><svg class="tree-connection-lines" aria-hidden="true"></svg>'+rows.join("")+'</div></div><p class="tree-legend"><span class="tree-legend-parent"></span> Parent / child <span class="tree-legend-spouse"></span> Spouse <span class="tree-legend-other"></span> Other recorded relationship</p><div class="heritage-start compact"><strong>Keep building your family history.</strong> Add a person in Ancestor profiles and record their relationship in Family relationships. Parentage, step-parent relationships, and current or former partnerships are shown as different connection types.</div>';
const canvas=box.querySelector(".tree-visual-canvas"),svg=box.querySelector(".tree-connection-lines");
const drawTreeConnections=()=>{
 if(!canvas||!svg)return;
 const rect=canvas.getBoundingClientRect(),width=Math.max(canvas.scrollWidth,rect.width),height=Math.max(canvas.scrollHeight,rect.height);
 svg.setAttribute("width",width);svg.setAttribute("height",height);svg.setAttribute("viewBox","0 0 "+width+" "+height);svg.innerHTML="";
 const point=id=>{
  const el=canvas.querySelector('[data-person-id="'+CSS.escape(id)+'"]');
  if(!el||el.hidden)return null;
  const r=el.getBoundingClientRect();
  return {left:r.left-rect.left+canvas.scrollLeft,right:r.right-rect.left+canvas.scrollLeft,top:r.top-rect.top+canvas.scrollTop,bottom:r.bottom-rect.top+canvas.scrollTop,cx:(r.left+r.right)/2-rect.left+canvas.scrollLeft,cy:(r.top+r.bottom)/2-rect.top+canvas.scrollTop};
 };
 const addPath=(d,type)=>{
  const path=document.createElementNS("http://www.w3.org/2000/svg","path");
  path.setAttribute("d",d);path.setAttribute("class","tree-line tree-line-"+type);svg.appendChild(path);
 };
 rels.forEach(r=>{
  if(!byId.has(r.person_id)||!byId.has(r.related_person_id))return;
  const a=point(r.person_id),b=point(r.related_person_id);if(!a||!b)return;
  if(r.relationship_type==="parent"||r.relationship_type==="child"){
   const parent=r.relationship_type==="parent"?a:b,child=r.relationship_type==="parent"?b:a;
   const mid=(parent.bottom+child.top)/2;
   addPath("M "+parent.cx+" "+parent.bottom+" V "+mid+" H "+child.cx+" V "+child.top,"parent");
  }else if(["spouse","ex_spouse"].includes(r.relationship_type)){
   const left=a.cx<b.cx?a:b,right=a.cx<b.cx?b:a;
   addPath("M "+left.right+" "+((left.top+left.bottom)/2)+" H "+right.left,"spouse");
  }else if(r.relationship_type==="sibling"){
   const left=a.cx<b.cx?a:b,right=a.cx<b.cx?b:a;
   addPath("M "+left.right+" "+((left.top+left.bottom)/2)+" H "+right.left,"other");
  }else{
   addPath("M "+a.cx+" "+a.cy+" L "+b.cx+" "+b.cy,"other");
  }
 });
};
requestAnimationFrame(()=>requestAnimationFrame(drawTreeConnections));
if(typeof ResizeObserver!=="undefined"&&canvas){const observer=new ResizeObserver(drawTreeConnections);observer.observe(canvas);box.querySelectorAll(".tree-person-card img").forEach(img=>img.addEventListener("load",drawTreeConnections,{once:true}))}
const treeSearch=box.querySelector("#family-tree-search"),treeCount=box.querySelector("#family-tree-search-count");
treeSearch?.addEventListener("input",()=>{
 const query=treeSearch.value.trim().toLocaleLowerCase();let shown=0;
 box.querySelectorAll(".tree-person-card").forEach(card=>{const match=!query||card.textContent.toLocaleLowerCase().includes(query);card.hidden=!match;if(match)shown++});
 box.querySelectorAll(".tree-visual-row").forEach(row=>{row.hidden=!row.querySelector(".tree-person-card:not([hidden])")});
 if(treeCount)treeCount.textContent=query?"Showing "+shown+" matching "+(shown===1?"person":"people"):"Showing all "+people.length+" people";
 drawTreeConnections();
});
const focusSelect=box.querySelector("#family-tree-focus"),generationSelect=box.querySelector("#family-tree-generation");
const applyTreeFocus=()=>{
 const focusId=focusSelect?.value||"",linked=new Set();
 if(focusId){linked.add(focusId);rels.forEach(r=>{if(r.person_id===focusId)linked.add(r.related_person_id);if(r.related_person_id===focusId)linked.add(r.person_id)})}
 box.querySelectorAll(".tree-person-card").forEach(card=>{const id=card.dataset.personId;card.classList.toggle("is-focused",!!focusId&&id===focusId);card.classList.toggle("is-related-focus",!!focusId&&id!==focusId&&linked.has(id));card.classList.toggle("is-dimmed",!!focusId&&!linked.has(id))});
 drawTreeConnections();
 if(focusId)box.querySelector("#tree-person-"+CSS.escape(focusId))?.scrollIntoView({behavior:"smooth",block:"center",inline:"center"});
};
focusSelect?.addEventListener("change",applyTreeFocus);
generationSelect?.addEventListener("change",()=>{const value=generationSelect.value;if(value==="")return;const row=[...box.querySelectorAll(".tree-visual-row")].find(el=>el.querySelector("h3")?.textContent==="Generation "+(Number(value)+1));row?.scrollIntoView({behavior:"smooth",block:"center",inline:"center"})});
box.querySelector("#family-tree-reset")?.addEventListener("click",()=>{
 if(treeSearch)treeSearch.value="";if(focusSelect)focusSelect.value="";if(generationSelect)generationSelect.value="";
 box.querySelectorAll(".tree-person-card").forEach(card=>{card.hidden=false;card.classList.remove("is-focused","is-related-focus","is-dimmed")});
 box.querySelectorAll(".tree-visual-row").forEach(row=>row.hidden=false);
 if(treeCount)treeCount.textContent="Showing all "+people.length+" people";
 drawTreeConnections();box.querySelector(".tree-visual-scroll")?.scrollTo({left:0,top:0,behavior:"smooth"});
});
box.querySelector("#family-tree-print")?.addEventListener("click",()=>window.print());
}
async function loadFamilyMap(){
const mapEl=$("#family-map");if(!mapEl)return;if(!window.L){mapEl.innerHTML='<div class="empty">Map library unavailable. Historical place records can still be saved below.</div>';return}
if(mapEl._familyMap){mapEl._familyMap.remove();mapEl._familyMap=null}
const {data,error}=await client.from("family_history_events").select("title,event_date,location_name,latitude,longitude,description").eq("family_id",state.family.id).not("latitude","is",null).not("longitude","is",null).limit(100);
if(error){mapEl.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return}
const rows=(data||[]).filter(row=>{const lat=Number(row.latitude),lng=Number(row.longitude);return Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180});
if(!rows.length){mapEl.innerHTML='<div class="empty">Add a valid latitude (−90 to 90) and longitude (−180 to 180) to a historical event to place it on the private family map.</div>';return}
const points=rows.map(row=>[Number(row.latitude),Number(row.longitude)]);
mapEl.innerHTML="";const map=window.L.map(mapEl).setView(points[0],5);mapEl._familyMap=map;window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:"&copy; OpenStreetMap contributors"}).addTo(map);
rows.forEach(row=>window.L.marker([Number(row.latitude),Number(row.longitude)]).addTo(map).bindPopup("<strong>"+esc(row.title)+"</strong><br>"+esc(row.location_name||"")+"<br>"+esc(row.event_date||"")+"<br>"+esc(row.description||"")));
if(points.length>1)map.fitBounds(points,{padding:[25,25]});
}
function fieldHtml(f){const type=f.type||"text",req=f.required?"required":"",full=f.full?" full":"";let input="";
if(type==="textarea")input='<textarea name="'+f.name+'" '+req+' placeholder="'+esc(f.placeholder||"")+'"></textarea>';
else if(f.relation||f.relationTable)input='<select name="'+f.name+'" data-relation="'+esc(f.relation||"")+'" data-relation-table="'+esc(f.relationTable||"")+'" data-label-field="'+esc(f.labelField||"title")+'" '+req+'><option value="">'+esc(f.emptyLabel||"Choose…")+'</option></select>';else if(type==="select")input='<select name="'+f.name+'" '+req+'><option value="">Choose…</option>'+(f.options||[]).map(o=>'<option value="'+esc(o.value)+'">'+esc(o.label)+'</option>').join("")+'</select>';
else if(type==="file")input='<input name="'+f.name+'" type="file" '+(f.accept?'accept="'+esc(f.accept)+'"':"")+' '+req+' '+(f.imagePreview?'data-image-preview-input="true"':"")+'>'+(f.imagePreview?'<div class="heritage-photo-preview" data-image-preview><span class="tree-avatar">♧</span><small>Photo preview will appear here</small></div>':"");else input='<input name="'+f.name+'" type="'+type+'" '+(type==="checkbox"&&f.defaultChecked?"checked ":"")+req+' '+(f.step?'step="'+f.step+'"':'')+' placeholder="'+esc(f.placeholder||"")+'">';
return '<div class="field'+full+'"><label>'+esc(f.label)+(f.required?' *':'')+'</label>'+input+(f.hint?'<small class="field-hint">'+esc(f.hint)+'</small>':"")+'</div>'}
async function renderFeature(feature){
const card=document.createElement("section");card.className="card";
card.innerHTML='<div class="eyebrow">'+esc(feature.kicker||"FAMILY COLLECTION")+'</div><h2>'+esc(feature.title)+'</h2><p>'+esc(feature.description||"Add and manage family records.")+'</p>';
const currentRole=String(state.role||"").toLowerCase();if(feature.hideForRoles&&feature.allowedRoles&&!feature.allowedRoles.includes(currentRole)){card.innerHTML+='<div class="notice">This information is restricted to adults and family administrators.</div>';return card}const canManage=!feature.allowedRoles||feature.allowedRoles.includes(currentRole);if(feature.readOnly||!canManage){card.innerHTML+='<div class="notice">'+(feature.allowedRoles&&!canManage?"This collection is view-only for your role. Database permissions continue to protect every record.":"This collection is displayed using your existing family permissions.")+'</div>';const readList=document.createElement("div");readList.className="record-list";readList.innerHTML='<div class="empty">Loading records…</div>';card.append(readList);const {data,error}=await client.from(feature.table).select("*").eq("family_id",state.family.id).limit(60);if(error){readList.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return card}readList.innerHTML=(data||[]).map(row=>{const heading=row[feature.titleField||"title"]||row.display_name||row.full_name||row.name||row.item_name||row.item_title||row.entry_title||row.task_title||row.skill_name||row.institution||row.vehicle_name||row.utility_name||row.question||row.storyteller_name||row.activity_type||"Family record";const detail=(feature.summaryFields||["role","status","summary","description","details","body","story","notes","question","category","event_type","record_type","location","due_date","target_date","event_date","amount","progress"]).map(k=>row[k]).filter(v=>v!==null&&v!==undefined&&v!=="").slice(0,3).join(" · ");const stamp=row.created_at||row.event_date||row.due_date||row.target_date;return '<article class="record"><div><strong>'+esc(heading)+'</strong><p>'+esc(detail)+'</p><span class="record-meta">'+(stamp?new Date(stamp).toLocaleDateString():"Family record")+'</span></div></article>'}).join("")||'<div class="empty">No records to display.</div>';return card}
const form=document.createElement("form");form.className="form-grid";
form.innerHTML=(feature.fields||[]).map(fieldHtml).join("")+'<div class="field full form-actions"><button class="button primary" type="submit" data-save-label>Save '+esc(feature.singular||"record")+'</button><button class="button secondary" type="button" data-cancel-edit hidden>Cancel edit</button></div>';
 let editingRecord=null;const cancelEdit=form.querySelector("[data-cancel-edit]");
 const resetEditor=()=>{editingRecord=null;form.reset();form.querySelector("[data-save-label]").textContent="Save "+(feature.singular||"record");cancelEdit.hidden=true;status.textContent="";const preview=form.querySelector("[data-image-preview]");if(preview)preview.innerHTML='<span class="tree-avatar">♧</span><small>Photo preview will appear here</small>'};
 cancelEdit.addEventListener("click",resetEditor);
form.querySelectorAll('input[data-image-preview-input="true"]').forEach(input=>{const preview=input.closest(".field")?.querySelector("[data-image-preview]");if(!preview)return;input.addEventListener("change",()=>{const file=input.files?.[0];preview.replaceChildren();if(!file){const placeholder=document.createElement("span");placeholder.className="tree-avatar";placeholder.textContent="♧";const note=document.createElement("small");note.textContent="Photo preview will appear here";preview.append(placeholder,note);return}if(!file.type.startsWith("image/")){input.value="";preview.textContent="Please choose an image file.";return}const image=document.createElement("img");image.alt="Selected family member portrait preview";image.src=URL.createObjectURL(file);image.onload=()=>URL.revokeObjectURL(image.src);const note=document.createElement("small");note.textContent=file.name+" · "+Math.round(file.size/1024)+" KB";preview.append(image,note)})});
const relationFields=(feature.fields||[]).filter(f=>f.relation||f.relationTable);if(relationFields.length){const {data:members}=await client.from("family_members").select("id,user_id,display_name").eq("family_id",state.family.id).eq("status","active").order("display_name");for(const f of relationFields){const sel=form.querySelector('[name="'+f.name+'"]');if(!sel)continue;let opts=[];if(f.relation==="member")opts=(members||[]).map(x=>({value:x.id,label:x.display_name}));else if(f.relation==="user")opts=(members||[]).map(x=>({value:x.user_id,label:x.display_name}));else if(f.relationTable){const {data}=await client.from(f.relationTable).select("*").eq("family_id",state.family.id).limit(100);opts=(data||[]).map(x=>({value:x.id,label:x[f.labelField||"title"]||x.name||x.full_name||x.title||"Family record"}))}sel.innerHTML='<option value="">'+esc(f.emptyLabel||"Choose…")+'</option>'+opts.map(x=>'<option value="'+esc(x.value)+'">'+esc(x.label)+'</option>').join("")}}
(feature.fields||[]).filter(f=>f.type==="file"&&f.name==="audio_upload").forEach(f=>{const input=form.querySelector('[name="'+f.name+'"]'),wrap=input?.closest(".field");if(!input||!wrap)return;const btn=document.createElement("button");btn.type="button";btn.className="button small";btn.textContent="Record audio";wrap.append(btn);let recorder=null,stream=null,chunks=[];btn.addEventListener("click",async()=>{try{if(recorder&&recorder.state==="recording"){recorder.stop();btn.textContent="Preparing recording…";return}if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error("Audio recording is not supported in this browser.");stream=await navigator.mediaDevices.getUserMedia({audio:true});chunks=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const blob=new Blob(chunks,{type:recorder.mimeType||"audio/webm"});const file=new File([blob],"family-oral-history.webm",{type:blob.type});const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;btn.textContent="Recording ready — record again";status.textContent="Recording ready to upload with this family record."};recorder.start();btn.textContent="Stop recording"}catch(e){status.textContent=e.message;status.className="table-note error"}})});const status=document.createElement("p");status.className="table-note";
const list=document.createElement("div");list.className="record-list";list.innerHTML='<div class="empty">Loading records…</div>';
let journalTools=null;
if(feature.table==="family_journals"){
 journalTools=document.createElement("section");journalTools.className="journal-library-tools";
 journalTools.innerHTML='<div class="journal-library-top"><div><div class="eyebrow">YOUR PRIVATE ARCHIVE</div><h3>Journal library</h3><p id="journal-entry-count" class="table-note">Loading your entries…</p></div><button class="button small" id="journal-export" type="button">Export visible entries</button></div><div class="journal-library-filters"><label>Search your writing<input id="journal-search" type="search" placeholder="Find a word, title or memory…"></label><label>Show entries<select id="journal-visibility-filter"><option value="all">All entries</option><option value="private">Private only</option><option value="family">Shared with family</option></select></label></div>';
 card.append(form,status,journalTools,list);
}else card.append(form,status,list);
const refresh=async()=>{
const {data,error}=await client.from(feature.table).select("*").eq("family_id",state.family.id).order(feature.orderBy||"created_at",{ascending:feature.orderAscending===true}).limit(50);
if(error){list.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return}
const rows=data||[];let journalRows=rows;let relationshipPeople=new Map();if(feature.table==="family_history_relationships"){const {data:people,error:peopleError}=await client.from("family_history_people").select("id,full_name").eq("family_id",state.family.id);if(peopleError){list.innerHTML='<div class="notice error">'+esc(peopleError.message)+'</div>';return}relationshipPeople=new Map((people||[]).map(person=>[person.id,person.full_name]))}const cards=await Promise.all(rows.map(async row=>{const relationshipTypeLabels={parent:"Parent of",child:"Child of",step_child:"Step-parent of",spouse:"Current spouse / partner of",ex_spouse:"Former spouse of",sibling:"Sibling of"};const relationshipFirst=row.relationship_type==="child"?row.related_person_id:row.person_id;const relationshipSecond=row.relationship_type==="child"?row.person_id:row.related_person_id;const title=feature.table==="family_history_relationships"?(relationshipPeople.get(relationshipFirst)||"Unknown person")+" — "+(relationshipTypeLabels[row.relationship_type]||row.relationship_type||"Relationship")+" — "+(relationshipPeople.get(relationshipSecond)||"Unknown person"):row[feature.titleField||"title"]||row.name||row.item_name||row.full_name||row.file_name||row.task_title||row.gift_idea||row.activity_type||"Family record";const detail=feature.table==="family_history_relationships"?(row.notes||"No additional relationship notes."):(feature.summaryFields||["description","body","notes","story","details","destination","category","status","caption"]).map(k=>row[k]).filter(Boolean).slice(0,2).join(" · ")+(feature.table==="family_journals"?" · "+(row.visibility==="family"?"Shared with family":"Private entry"):"");let media="";const addMedia=async(bucket,path,kind)=>{if(!path)return "";let url=path;if(!/^https?:\/\//i.test(path)){try{url=await familyMediaUrl(path,bucket)}catch(_){return ""}}if(kind==="audio")return '<audio controls preload="none" src="'+esc(url)+'"></audio>';if(kind==="video")return '<video controls preload="metadata" src="'+esc(url)+'" style="max-width:100%;max-height:240px;border-radius:10px"></video>';return '<img loading="lazy" src="'+esc(url)+'" alt="'+esc(title)+'" style="max-width:220px;max-height:180px;object-fit:cover;border-radius:10px">'};if(feature.table==="family_history_people")media=await addMedia("family-memories",row.photo_path,"image");if(feature.table==="family_archive_media")media=await addMedia("family-memories",row.file_path,(row.mime_type||"").startsWith("video/")?"video":"image");if(feature.table==="family_memories"){media=await addMedia("family-memories",row.photo_path,(row.media_mime_type||"").startsWith("video/")?"video":"image");media+=await addMedia("family-memories",row.recording_path,"audio")}if(feature.table==="family_oral_histories")media=await addMedia("family-memories",row.audio_url,"audio");if(feature.table==="family_messages"||feature.table==="family_direct_messages")media=await addMedia("family-communication",row.attachment_path,row.message_type==="voice"?"audio":"image");if(feature.table==="family_documents"&&row.storage_path){try{const signedUrl=await familyMediaUrl(row.storage_path,"family-documents");media='<a class="button small" target="_blank" rel="noopener" href="'+esc(signedUrl)+'">Open secure document · '+esc(row.file_name||"file")+'</a>'}catch(_){}}const journalVisibility=feature.table==="family_journals"?(row.visibility==="family"?"Visible to family":"Private"):"";const extra=feature.table==="family_history_people"?'<button class="button small" type="button" data-action="edit-family-person">Edit profile</button>':feature.table==="family_history_relationships"?'<button class="button small" type="button" data-action="edit-family-relationship">Edit relationship</button>':feature.table==="family_journals"&&row.author_id===state.user.id?'<button class="button small" type="button" data-action="toggle-journal-visibility" data-visibility="'+esc(row.visibility||"private")+'">'+(row.visibility==="family"?"Make private":"Share with family")+"</button>":feature.table==="family_grocery_items"?'<button class="button small" type="button" data-action="toggle-grocery" data-checked="'+(row.is_checked?"true":"false")+'">'+(row.is_checked?"Undo purchased":"Mark purchased")+'</button>':feature.table==="family_chores"&&row.is_active!==false?'<button class="button small" type="button" data-action="complete-chore">Done today</button>':"";return '<article class="record" data-id="'+esc(row.id)+'" data-journal-search="'+esc(feature.table==="family_journals"?[title,row.body||"",row.entry_date||""].join(" ").toLowerCase():"") +'" data-journal-visibility="'+esc(row.visibility||"private")+'"><div><strong>'+esc(title)+'</strong><p>'+esc(detail)+'</p>'+media+'<span class="record-meta">'+(row.created_at?new Date(row.created_at).toLocaleDateString():"Family record")+'</span></div><div class="record-actions">'+extra+(feature.allowDelete!==false?'<button class="button small danger" type="button" data-delete="'+esc(row.id)+'" data-path1="'+esc(row.file_path||row.storage_path||row.photo_path||row.audio_url||row.attachment_path||row.recording_path||"")+'" data-path2="'+esc(row.recording_path||"")+'" data-bucket="'+(feature.table==="family_documents"?"family-documents":(feature.table==="family_messages"||feature.table==="family_direct_messages"?"family-communication":"family-memories"))+'">Delete</button>':"")+'</div></article>'}));list.innerHTML=cards.join("")||'<div class="empty">Nothing here yet. Add the first family record above.</div>';
if(feature.table==="family_journals"){
 const search=$("#journal-search"),visibility=$("#journal-visibility-filter"),count=$("#journal-entry-count"),exportButton=$("#journal-export");
 const applyFilters=()=>{
  const query=(search?.value||"").trim().toLowerCase(),kind=visibility?.value||"all";
  const entries=[...list.querySelectorAll("[data-id]")];let visible=0;
  entries.forEach(el=>{const matchText=!query||(el.dataset.journalSearch||"").includes(query),matchKind=kind==="all"||el.dataset.journalVisibility===kind;el.hidden=!(matchText&&matchKind);if(!el.hidden)visible++});
  if(count)count.textContent=visible+" of "+entries.length+" "+(entries.length===1?"entry":"entries")+" shown";
 };
 search?.addEventListener("input",applyFilters);visibility?.addEventListener("change",applyFilters);applyFilters();
 exportButton?.addEventListener("click",()=>{
  const selected=journalRows.filter(row=>{const q=(search?.value||"").trim().toLowerCase(),kind=visibility?.value||"all",text=[row.title||"",row.body||"",row.entry_date||""].join(" ").toLowerCase();return(!q||text.includes(q))&&(kind==="all"||(row.visibility||"private")===kind)});
  if(!selected.length){toast("There are no visible entries to export.",true);return}
  const content=selected.map(row=>"# "+(row.title||"Untitled entry")+"\nDate: "+(row.entry_date||"") +"\nPrivacy: "+((row.visibility||"private")==="family"?"Shared with family":"Private")+"\n\n"+(row.body||"")+"\n\n"+ "—".repeat(48)).join("\n\n");
  const blob=new Blob([content],{type:"text/plain;charset=utf-8"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="my-family-journal-"+new Date().toISOString().slice(0,10)+".txt";document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);toast("Journal export prepared.");
 });
}
list.querySelectorAll('[data-action="edit-family-person"],[data-action="edit-family-relationship"]').forEach(btn=>btn.addEventListener("click",()=>{const row=rows.find(item=>item.id===btn.closest(".record")?.dataset.id);if(!row)return;editingRecord=row;const editValues=feature.table==="family_history_relationships"&&row.relationship_type==="child"?{...row,person_id:row.related_person_id,related_person_id:row.person_id,relationship_type:"parent"}:row;for(const field of feature.fields||[]){const control=form.elements.namedItem(field.name);if(!control||field.type==="file")continue;if(field.type==="checkbox")control.checked=!!editValues[field.name];else if(field.type==="datetime-local"&&editValues[field.name])control.value=new Date(editValues[field.name]).toISOString().slice(0,16);else control.value=editValues[field.name]??""}const preview=form.querySelector("[data-image-preview]");if(preview){preview.innerHTML="";if(row.photo_path){familyMediaUrl(row.photo_path,"family-memories").then(url=>{if(!editingRecord||editingRecord.id!==row.id)return;const img=document.createElement("img");img.alt="Current family member portrait";img.src=url;const note=document.createElement("small");note.textContent="Current photo — choose a new image to replace it";preview.append(img,note)}).catch(()=>{preview.textContent="Current photo is saved. Choose a new image to replace it."})}else preview.innerHTML='<span class="tree-avatar">♧</span><small>No photo saved yet</small>'}form.querySelector("[data-save-label]").textContent="Save changes";cancelEdit.hidden=false;status.textContent=feature.table==="family_history_relationships"?"Editing relationship. Update either person, relationship type or notes, then save.":"Editing "+(row.full_name||"family member")+". Leave the photo field empty to keep the current photo.";form.scrollIntoView({behavior:"smooth",block:"start"})}));
 list.querySelectorAll("[data-delete]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Delete this record? This cannot be undone."))return;const {error}=await client.from(feature.table).delete().eq("id",btn.dataset.delete).eq("family_id",state.family.id);if(error)toast(error.message,true);else{const paths=[btn.dataset.path1,btn.dataset.path2].filter(Boolean);for(const path of [...new Set(paths)]){try{await removeFamilyMediaPath(path,btn.dataset.bucket)}catch(mediaError){console.warn("Family media cleanup failed:",mediaError)}}toast("Record deleted.");refresh()}}));
list.querySelectorAll('[data-action="toggle-journal-visibility"]').forEach(btn=>btn.addEventListener("click",async()=>{const id=btn.closest(".record").dataset.id;const next=btn.dataset.visibility==="family"?"private":"family";btn.disabled=true;const {error}=await client.from("family_journals").update({visibility:next,updated_at:new Date().toISOString()}).eq("id",id).eq("family_id",state.family.id).eq("author_id",state.user.id);if(error){btn.disabled=false;toast(error.message,true);return}toast(next==="family"?"Journal entry shared with your family.":"Journal entry is private again.");refresh()}));
list.querySelectorAll('[data-action="toggle-grocery"]').forEach(btn=>btn.addEventListener("click",async()=>{const checked=btn.dataset.checked==="true";const {error}=await client.from("family_grocery_items").update({is_checked:!checked,checked_by:checked?null:state.user.id,checked_at:checked?null:new Date().toISOString()}).eq("id",btn.closest(".record").dataset.id).eq("family_id",state.family.id);if(error){toast(error.message,true);return}toast(checked?"Item returned to the list.":"Item marked purchased.");refresh()}));
list.querySelectorAll('[data-action="complete-chore"]').forEach(btn=>btn.addEventListener("click",async()=>{const choreId=btn.closest(".record").dataset.id;const {error}=await client.from("family_chore_completions").insert({family_id:state.family.id,chore_id:choreId,completion_date:new Date().toISOString().slice(0,10),completed_by:state.user.id});if(error){toast(error.code==="23505"?"This chore is already marked complete today.":error.message,true);return}toast("Chore marked complete.");refresh()}));
};
form.addEventListener("submit",async e=>{
e.preventDefault();const fd=new FormData(form),payload={family_id:state.family.id},uploaded=[];
try{
for(const field of feature.fields||[]){
if(field.type==="file"){const file=fd.get(field.name);if(!file||!file.size)continue;if(field.maxBytes&&file.size>field.maxBytes)throw new Error("The selected file is too large.");const signed=await familyMediaRequest("create-upload",{family_id:state.family.id,filename:file.name,content_type:file.type||"application/octet-stream"});const path=signed.path;const maxBytes=Number(signed.maxBytes)||5*1024*1024*1024;if(file.size>maxBytes)throw new Error("The selected file exceeds the upload size limit returned by the media service.");uploaded.push({bucket:"riehle-family-media",path,central:true});await uploadCrowRulesFile(path,signed.token,file);payload[field.storageField||field.name]=path;if(field.fileNameField)payload[field.fileNameField]=file.name;if(field.mimeField)payload[field.mimeField]=file.type;if(field.sizeField)payload[field.sizeField]=file.size;continue}
if(field.type==="checkbox"){payload[field.name]=fd.has(field.name);continue}
let value=fd.get(field.name);if(value===null||value==="")continue;if(field.type==="datetime-local")value=new Date(value).toISOString();if(field.type==="number")value=Number(value);payload[field.name]=value;
}
const auto=feature.auto||{};Object.entries(auto).forEach(([k,v])=>{payload[k]=v==="USER_ID"?state.user.id:v==="MEMBER_ID"?state.member.id:v==="NOW"?new Date().toISOString():v});
if(feature.userField&&!payload[feature.userField])payload[feature.userField]=state.user.id;
if(feature.createdBy!==false&&!payload.created_by&&feature.table!=="family_members")payload.created_by=state.user.id;
if(feature.table==="family_member_profiles"){payload.user_id=state.user.id;delete payload.created_by}
if(feature.table==="family_history_relationships"){
if(payload.relationship_type==="child"){const originalPerson=payload.person_id;payload.person_id=payload.related_person_id;payload.related_person_id=originalPerson;payload.relationship_type="parent"}
if(payload.person_id===payload.related_person_id)throw new Error("A person cannot be linked to themselves.");
const existing=await client.from(feature.table).select("person_id,related_person_id,relationship_type").eq("family_id",payload.family_id);
if(existing.error)throw existing.error;
const canonical=(type,first,second)=>{if(type==="parent")return "parent|"+first+"|"+second;if(type==="child")return "parent|"+second+"|"+first;if(type==="step_child")return "step_child|"+first+"|"+second;return type+"|"+[first,second].sort().join("|")};
const key=canonical(payload.relationship_type,payload.person_id,payload.related_person_id);
const proposedEdge=payload.relationship_type==="parent"||payload.relationship_type==="step_child"?[payload.person_id,payload.related_person_id]:payload.relationship_type==="child"?[payload.related_person_id,payload.person_id]:null;
if(proposedEdge){const graph=new Map();(existing.data||[]).filter(row=>row.id!==editingRecord?.id).forEach(row=>{const edge=row.relationship_type==="parent"||row.relationship_type==="step_child"?[row.person_id,row.related_person_id]:row.relationship_type==="child"?[row.related_person_id,row.person_id]:null;if(edge)graph.set(edge[0],[...(graph.get(edge[0])||[]),edge[1]])});const [parentId,childId]=proposedEdge,stack=[childId],visited=new Set();while(stack.length){const current=stack.pop();if(current===parentId)throw new Error("That parent/child connection would create a circular family tree. Review the existing relationships before adding it.");if(visited.has(current))continue;visited.add(current);stack.push(...(graph.get(current)||[]))}}
if((existing.data||[]).some(row=>row.id!==editingRecord?.id&&canonical(row.relationship_type,row.person_id,row.related_person_id)===key)){status.textContent="That relationship is already recorded (including the reverse direction). Review the existing link instead of adding a duplicate.";status.className="table-note error";toast("This relationship already exists.",true);return}
}
if(feature.table==="family_history_people"){payload.biography=String(payload.biography??"").trim();payload.notes=String(payload.notes??"").trim();payload.display_name=String(payload.display_name??"").trim();payload.photo_path=String(payload.photo_path??"").trim();}
 if(feature.table==="family_history_relationships"){payload.notes=String(payload.notes??"").trim();}
if(feature.table==="family_history_events"){const hasLat=Object.prototype.hasOwnProperty.call(payload,"latitude"),hasLng=Object.prototype.hasOwnProperty.call(payload,"longitude");if(hasLat!==hasLng)throw new Error("Enter both latitude and longitude, or leave both blank.");if(hasLat){const lat=Number(payload.latitude),lng=Number(payload.longitude);if(!Number.isFinite(lat)||lat< -90||lat>90||!Number.isFinite(lng)||lng< -180||lng>180)throw new Error("Coordinates must be valid: latitude −90 to 90 and longitude −180 to 180.");payload.latitude=lat;payload.longitude=lng}}
let result;if(editingRecord){delete payload.created_by;for(const field of feature.fields||[]){if(field.type==="file")continue;if(field.type==="checkbox")payload[field.name]=fd.has(field.name);else if(!Object.prototype.hasOwnProperty.call(payload,field.name))payload[field.name]=null}result=await client.from(feature.table).update(payload).eq("id",editingRecord.id).eq("family_id",state.family.id)}else if(feature.table==="family_member_profiles")result=await client.from(feature.table).upsert(payload,{onConflict:"family_id,user_id"});else result=await client.from(feature.table).insert(payload);
if(result.error)throw result.error;
const wasEditing=!!editingRecord,previousPhoto=editingRecord?.photo_path,nextPhoto=payload.photo_path;resetEditor();if(wasEditing&&previousPhoto&&nextPhoto&&previousPhoto!==nextPhoto){try{await removeFamilyMediaPath(previousPhoto,"family-memories")}catch(mediaError){console.warn("Previous family portrait cleanup failed:",mediaError)}}status.textContent=wasEditing?"Changes saved successfully.":"Saved successfully.";status.className="table-note success";toast(wasEditing?"Family member updated.":"Family record saved.");refresh();if(feature.table==="family_history_people"||feature.table==="family_history_relationships")await loadFamilyTree();if(feature.table==="family_history_events")await loadFamilyMap();if(feature.table==="family_history_people"){const {data:treePeople}=await client.from("family_history_people").select("id,full_name").eq("family_id",state.family.id).order("full_name");document.querySelectorAll('select[data-relation-table="family_history_people"]').forEach(sel=>{const selected=sel.value;sel.innerHTML='<option value="">Choose…</option>'+(treePeople||[]).map(person=>'<option value="'+esc(person.id)+'">'+esc(person.full_name)+'</option>').join("");if((treePeople||[]).some(person=>person.id===selected))sel.value=selected})}if(feature.table==="family_chores")window.__refreshDailyChores?.();if(feature.table==="family_meal_plans")window.__refreshDinnerWeek?.();
}catch(error){for(const file of uploaded){try{if(file.central)await familyMediaRequest("delete",{path:file.path});else await client.storage.from(file.bucket).remove([file.path])}catch(_){}}status.textContent=error.code==="23505"&&feature.table==="family_history_relationships"?"That exact relationship is already recorded. Choose different people or a different relationship type.":(error.message||"Unable to save this record.");status.className="table-note error"}
});
await refresh();return card
}


async function renderVideoShoutouts(){
 const area=$("#module-area");if(!area)return;
 const {data:activeMembers,error:membersError}=await client.from("family_members").select("user_id,display_name").eq("family_id",state.family.id).eq("status","active").order("display_name");
 if(membersError)throw membersError;
 const memberNames=new Map((activeMembers||[]).map(m=>[m.user_id,m.display_name]));
 area.innerHTML='<section class="card shoutout-intro"><div class="eyebrow">FAMILY MOMENTS · RECORD OR UPLOAD</div><h2>Short Video Shoutouts</h2><p>Record a quick hello, birthday wish, congratulations, thank-you or little update. Use your camera or choose a video from your device.</p><div class="notice">Private family storage · MP4, WebM or MOV · Up to 2 minutes · Maximum 250 MB per video. Shoutouts are held for family review.</div></section><section class="card shoutout-recorder"><div class="eyebrow">RECORD A VIDEO</div><h2>Use your camera</h2><div class="shoutout-camera-stage"><video id="shoutout-camera-preview" autoplay muted playsinline></video><div id="shoutout-camera-placeholder" class="shoutout-camera-placeholder"><span>◎</span><strong>Camera ready when you are</strong><small>Allow camera and microphone access when your browser asks.</small></div></div><div class="shoutout-recorder-controls"><button class="button primary" id="shoutout-start-recording" type="button">Start recording</button><button class="button danger" id="shoutout-stop-recording" type="button" disabled>Stop recording</button><button class="button ghost" id="shoutout-switch-camera" type="button">Switch camera</button><span id="shoutout-recording-time" class="status">00:00 elapsed</span></div><p id="shoutout-camera-status" class="table-note" role="status">On a phone, this opens the front-facing camera first. On a computer, it uses your webcam.</p><div id="shoutout-recorded-preview" class="shoutout-preview"></div></section><section class="card"><div class="eyebrow">SHARE WITH YOUR FAMILY</div><h2>Prepare your shoutout</h2><form id="shoutout-form" class="form-grid"><div class="field"><label for="shoutout-title">Shoutout title *</label><input id="shoutout-title" name="title" maxlength="80" placeholder="Happy birthday!" required></div><div class="field full"><label for="shoutout-recipient">Who should receive this video?</label><select id="shoutout-recipient" name="recipient_id"><option value="">Everyone in the family</option></select><small class="table-note">Choose one person for a personal shoutout, or leave Everyone selected to share it with the whole family.</small></div><div class="field full"><label for="shoutout-message">A short message (optional)</label><textarea id="shoutout-message" name="message" maxlength="280" placeholder="Add a few words to go with your video…"></textarea></div><div class="field full"><label for="shoutout-video-file">Or choose an existing video</label><input id="shoutout-video-file" name="video" type="file" accept="video/mp4,video/webm,video/quicktime" capture="user"><small class="table-note">MP4, WebM or MOV · maximum 250 MB · up to 2 minutes</small><div id="shoutout-file-name" class="table-note">No file selected yet.</div></div><div class="field full"><button class="button primary" type="submit" id="shoutout-submit">Upload and share</button><p id="shoutout-status" class="table-note" role="status"></p></div></form></section><section class="card"><div class="toolbar"><div><div class="eyebrow">FROM THE FAMILY</div><h2>Family shoutouts</h2></div><button class="button small" id="shoutout-refresh" type="button">Refresh</button></div><div id="shoutout-feed" class="shoutout-grid"><div class="empty">Loading family shoutouts…</div></div></section>';
 const form=$("#shoutout-form"),fileInput=$("#shoutout-video-file"),preview=$("#shoutout-recorded-preview"),status=$("#shoutout-status"),feed=$("#shoutout-feed"),camera=$("#shoutout-camera-preview"),placeholder=$("#shoutout-camera-placeholder"),cameraStatus=$("#shoutout-camera-status"),startButton=$("#shoutout-start-recording"),stopButton=$("#shoutout-stop-recording"),switchButton=$("#shoutout-switch-camera"),timeLabel=$("#shoutout-recording-time"),recipientSelect=$("#shoutout-recipient");
 recipientSelect.innerHTML='<option value="">Everyone in the family</option>'+(activeMembers||[]).filter(m=>m.user_id!==state.user.id).map(m=>'<option value="'+esc(m.user_id)+'">'+esc(m.display_name)+'</option>').join("");
 const maxBytes=250*1024*1024,bucket="family-shoutouts";
 let selectedFile=null,recordedBlob=null,objectUrl=null,cameraStream=null,recorder=null,recordedChunks=[],recordingStarted=0,recordingTimer=null,cameraFacing="user",cameraBusy=false;
 const isAdmin=["owner","admin"].includes(String(state.role||"").toLowerCase());
 const clearRecordedPreview=()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;preview.innerHTML="";recordedBlob=null;selectedFile=null;fileInput.value="";$("#shoutout-file-name").textContent="No file selected yet."};
 const stopCamera=()=>{if(cameraStream){cameraStream.getTracks().forEach(track=>track.stop());cameraStream=null}camera.srcObject=null;placeholder.classList.remove("hidden")};
 const cleanup=()=>{if(recordingTimer)clearTimeout(recordingTimer);if(recorder&&recorder.state!=="inactive"){try{recorder.stop()}catch(_){}}stopCamera()};
 async function openCamera(){if(!navigator.mediaDevices?.getUserMedia)throw new Error("This browser cannot access a camera. Choose a video file below instead.");stopCamera();cameraStream=await navigator.mediaDevices.getUserMedia({audio:true,video:{facingMode:{ideal:cameraFacing},width:{ideal:1280},height:{ideal:720}}});camera.srcObject=cameraStream;placeholder.classList.add("hidden");await camera.play().catch(()=>{});cameraStatus.textContent="Camera and microphone connected. Recordings are limited to 2 minutes. Keep the browser tab open while recording."}
 const chooseMime=()=>{const options=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/mp4;codecs=avc1.42E01E,mp4a.40.2","video/mp4","video/webm"];return options.find(type=>window.MediaRecorder?.isTypeSupported?.(type))||""};
 const formatTime=seconds=>{const total=Math.max(0,seconds);return String(Math.floor(total/60)).padStart(2,"0")+":"+String(total%60).padStart(2,"0")};
 function finishRecording(){
  if(recordingTimer)clearTimeout(recordingTimer);recordingTimer=null;stopButton.disabled=true;startButton.disabled=false;switchButton.disabled=false;
  if(!recordedChunks.length){stopCamera();return}
  const type=(recorder?.mimeType||recordedChunks[0]?.type||"video/webm").split(";")[0].toLowerCase();recordedBlob=new Blob(recordedChunks,{type});recordedChunks=[];
  if(recordedBlob.size>maxBytes){recordedBlob=null;cameraStatus.textContent="That recording is larger than 250 MB. Record at a lower resolution or choose a smaller file.";cameraStatus.className="table-note error";stopCamera();return}
  const ext=type.includes("mp4")?"mp4":"webm";selectedFile=new File([recordedBlob],"family-shoutout-"+Date.now()+"."+ext,{type});
  if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(recordedBlob);const video=document.createElement("video");video.src=objectUrl;video.controls=true;video.playsInline=true;video.className="shoutout-preview-video";preview.innerHTML="";preview.append(video);
  $("#shoutout-file-name").textContent="Recorded video ready · "+(recordedBlob.size/1024/1024).toFixed(1)+" MB";cameraStatus.textContent="Recording ready. Add a title and share it with your family.";cameraStatus.className="table-note success";stopCamera();
 }
 async function stopRecording(){if(recordingTimer)clearTimeout(recordingTimer);recordingTimer=null;if(recorder&&recorder.state!=="inactive")recorder.stop()}
 startButton.addEventListener("click",async()=>{if(cameraBusy)return;cameraBusy=true;startButton.disabled=true;switchButton.disabled=true;cameraStatus.textContent="Requesting camera and microphone permission…";cameraStatus.className="table-note";try{if(!window.MediaRecorder)throw new Error("This browser does not support in-page video recording. Use the video chooser below.");await openCamera();const mimeType=chooseMime();recorder=new MediaRecorder(cameraStream,{...(mimeType?{mimeType}:{}),videoBitsPerSecond:2500000,audioBitsPerSecond:128000});recordedChunks=[];recorder.ondataavailable=event=>{if(event.data?.size)recordedChunks.push(event.data)};recorder.onerror=event=>{cameraStatus.textContent=event.error?.message||"The recording stopped unexpectedly.";cameraStatus.className="table-note error"};recorder.onstop=finishRecording;recordingStarted=Date.now();timeLabel.textContent="00:00 / 02:00";recorder.start(250);stopButton.disabled=false;switchButton.disabled=false;cameraStatus.textContent="Recording… the recording will stop automatically at the 2-minute limit.";const update=()=>{if(recorder?.state==="recording"){const elapsed=Math.floor((Date.now()-recordingStarted)/1000);timeLabel.textContent=formatTime(Math.min(elapsed,120))+" / 02:00";if(elapsed>=119){cameraStatus.textContent="Recording stopped at the 2-minute limit.";stopRecording();return}requestAnimationFrame(update)}};requestAnimationFrame(update)}catch(error){cameraStatus.textContent=error.message||"Unable to start the camera.";cameraStatus.className="table-note error";startButton.disabled=false;switchButton.disabled=false;stopCamera()}finally{cameraBusy=false}});
 stopButton.addEventListener("click",stopRecording);
 switchButton.addEventListener("click",async()=>{if(recorder&&recorder.state==="recording")return;cameraFacing=cameraFacing==="user"?"environment":"user";if(cameraStream){try{await openCamera()}catch(error){cameraStatus.textContent=error.message;cameraStatus.className="table-note error"}}else cameraStatus.textContent="Next camera start will use the "+(cameraFacing==="user"?"front":"rear")+" camera."});
 fileInput.addEventListener("change",()=>{const file=fileInput.files?.[0]||null;if(!file){if(!recordedBlob)$("#shoutout-file-name").textContent="No file selected yet.";return}if(!["video/mp4","video/webm","video/quicktime"].includes(file.type)){fileInput.value="";cameraStatus.textContent="Choose an MP4, WebM or MOV video.";cameraStatus.className="table-note error";return}if(file.size>maxBytes){fileInput.value="";cameraStatus.textContent="This video is larger than 250 MB.";cameraStatus.className="table-note error";return}if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(file);selectedFile=file;recordedBlob=null;const video=document.createElement("video");video.src=objectUrl;video.controls=true;video.playsInline=true;video.className="shoutout-preview-video";preview.innerHTML="";preview.append(video);$("#shoutout-file-name").textContent=file.name+" · "+(file.size/1024/1024).toFixed(1)+" MB"});
 const refresh=async()=>{
  feed.innerHTML='<div class="empty">Loading every family shoutout…</div>';
  try{
   // Read the complete family feed in pages rather than silently stopping at the first 60 records.
   let rows=[],offset=0,batch=[];
   do{
    const result=await client.from("family_video_shoutouts").select("id,family_id,sender_id,recipient_id,title,message,media_path,duration_seconds,file_size_bytes,mime_type,status,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).range(offset,offset+499);
    if(result.error)throw result.error;
    batch=result.data||[];rows=rows.concat(batch);offset+=batch.length;
   }while(batch.length===500);
   const cards=await Promise.all(rows.map(async row=>{let mediaUrl="";try{mediaUrl=await familyMediaUrl(row.media_path,bucket)}catch(e){console.warn("Could not sign shoutout video",row.id,e)}return {...row,media_url:mediaUrl}}));
   feed.innerHTML='<div class="shoutout-reel-count">'+cards.length+' '+(cards.length===1?'family reel':'family reels')+'</div>'+(cards.map(row=>{
    const canModerate=isAdmin&&row.status==="pending";
    const video=row.media_url?'<video controls playsinline muted loop preload="metadata" class="shoutout-video shoutout-reel-video" data-reel-video src="'+esc(row.media_url)+'" aria-label="'+esc(row.title||"Family shoutout")+'"></video>':'<div class="shoutout-reel-unavailable">Video preview unavailable.</div>';
    const label=row.status==="pending"?"Awaiting review":row.status==="rejected"?"Not approved":"Approved";
    const sender=memberNames.get(row.sender_id)||"Family member";
    return '<article class="shoutout-card shoutout-reel"><div class="shoutout-video-wrap shoutout-reel-frame">'+video+'<span class="shoutout-reel-tag">FAMILY REEL</span></div><div class="shoutout-copy shoutout-reel-copy"><div class="eyebrow">'+esc(sender)+' · '+new Date(row.created_at).toLocaleDateString()+'</div><h3>'+esc(row.title||"Family shoutout")+'</h3>'+(row.message?'<p>'+esc(row.message)+'</p>':'')+'<small class="table-note">'+(row.recipient_id?'For '+esc(memberNames.get(row.recipient_id)||"one family member"):'For everyone in the family')+' · '+esc(label)+'</small>'+(canModerate?'<div class="record-actions"><button class="button small" type="button" data-shoutout-review="'+esc(row.id)+'" data-status="approved">Approve</button><button class="button small danger" type="button" data-shoutout-review="'+esc(row.id)+'" data-status="rejected">Reject</button></div>':'')+((isAdmin||row.sender_id===state.user.id)?'<div class="record-actions"><button class="button small danger" type="button" data-shoutout-delete="'+esc(row.id)+'">Delete</button></div>':'')+'</div></article>';
   })).join("")+'';
   // Keep only the reel nearest the viewport playing; videos stay muted until a viewer unmutes them.
   const reelVideos=[...feed.querySelectorAll("[data-reel-video]")];
   if("IntersectionObserver" in window){
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
     const video=entry.target;
     if(entry.isIntersecting&&entry.intersectionRatio>=0.6){reelVideos.forEach(other=>{if(other!==video)other.pause()});video.play().catch(()=>{})}
     else video.pause();
    }),{threshold:[0,0.6,1]});
    reelVideos.forEach(video=>observer.observe(video));
   }
   feed.querySelectorAll("[data-shoutout-review]").forEach(btn=>btn.addEventListener("click",async()=>{btn.disabled=true;try{const {error}=await client.from("family_video_shoutouts").update({status:btn.dataset.status}).eq("id",btn.dataset.shoutoutReview).eq("family_id",state.family.id);if(error)throw error;toast(btn.dataset.status==="approved"?"Shoutout approved.":"Shoutout rejected.");await refresh()}catch(e){toast(e.message,true);btn.disabled=false}}));
   feed.querySelectorAll("[data-shoutout-delete]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Permanently delete this shoutout and its video?"))return;btn.disabled=true;try{const row=cards.find(x=>x.id===btn.dataset.shoutoutDelete);const {error}=await client.from("family_video_shoutouts").delete().eq("id",btn.dataset.shoutoutDelete).eq("family_id",state.family.id);if(error)throw error;try{await removeFamilyMediaPath(row.media_path,bucket)}catch(cleanupError){console.warn("Video object cleanup needs admin attention:",cleanupError)}toast("Shoutout deleted.");await refresh()}catch(e){toast(e.message,true);btn.disabled=false}}));
  }catch(error){feed.innerHTML='<div class="notice error">'+esc(error.message||"Unable to load shoutouts.")+'</div>'}
 };
 $("#shoutout-refresh").addEventListener("click",refresh);
 form.addEventListener("submit",async event=>{
  event.preventDefault();const title=$("#shoutout-title").value.trim(),message=$("#shoutout-message").value.trim(),recipientId=recipientSelect.value||null,file=fileInput.files?.[0]||selectedFile;
  if(!title||!file){status.textContent="Add a title and record or choose a video.";status.className="table-note error";return}
  if(title.length>80||message.length>280){status.textContent="Keep the title under 80 characters and message under 280.";status.className="table-note error";return}
  if(!["video/mp4","video/webm","video/quicktime"].includes(file.type)){status.textContent="Choose an MP4, WebM or MOV video.";status.className="table-note error";return}
  if(file.size>maxBytes){status.textContent="This video is larger than 250 MB.";status.className="table-note error";return}
  const submit=$("#shoutout-submit");submit.disabled=true;status.textContent="Checking your video…";status.className="table-note";
  let path=null,objectUploaded=false;
  try{
   const probe=document.createElement("video"),probeUrl=URL.createObjectURL(file);
   let duration;
   try{
    duration=await new Promise((resolve,reject)=>{
     let settled=false;
     const finish=(value)=>{if(settled)return;settled=true;clearTimeout(timer);probe.onloadedmetadata=null;probe.ondurationchange=null;probe.onerror=null;resolve(value)};
     const timer=setTimeout(()=>reject(new Error("The browser could not determine this video's length. Please try exporting it as MP4 or choose another video.")),12000);
     const readDuration=()=>{
      if(Number.isFinite(probe.duration)&&probe.duration>0){finish(probe.duration);return}
      try{if(probe.seekable?.length){const end=probe.seekable.end(probe.seekable.length-1);if(Number.isFinite(end)&&end>0){finish(end);return}}}catch(_){}
     };
     probe.preload="metadata";probe.onloadedmetadata=()=>{readDuration();if(!settled&&!Number.isFinite(probe.duration)){try{probe.currentTime=Number.MAX_SAFE_INTEGER}catch(_){}}};probe.ondurationchange=readDuration;probe.onerror=()=>{if(!settled){settled=true;clearTimeout(timer);reject(new Error("This video could not be read by the browser."))}};probe.src=probeUrl;probe.load();
    });
   }finally{URL.revokeObjectURL(probeUrl);probe.removeAttribute("src");probe.load()}
   // MediaRecorder can add a tiny container-timestamp overrun to an exact two-minute clip.
   if(!Number.isFinite(duration)||duration<=0)throw new Error("The browser could not determine this video’s duration. Please try another video format.");if(Math.ceil(duration)>120)throw new Error("Videos must be 2 minutes or shorter.");
   const {data:sessionData,error:sessionError}=await client.auth.getSession();if(sessionError)throw sessionError;const token=sessionData.session?.access_token;if(!token)throw new Error("Your family session expired. Please sign in again.");
   const ext=file.type==="video/mp4"?"mp4":file.type==="video/quicktime"?"mov":"webm";
   status.textContent="Preparing secure CrowRules storage…";
   const uploadTicket=await familyMediaRequest("create-upload",{family_id:state.family.id,filename:file.name||("family-shoutout."+ext),content_type:file.type});
   if(!uploadTicket?.path||!uploadTicket?.token)throw new Error("The secure CrowRules upload could not be prepared.");
   path=uploadTicket.path;
   status.textContent="Uploading to CrowRules Entertainment… 0%";
   await uploadCrowRulesFile(path,uploadTicket.token,file,(uploaded,total)=>{if(total)status.textContent="Uploading to CrowRules Entertainment… "+Math.round(uploaded/total*100)+"%"});
   objectUploaded=true;status.textContent="Saving shoutout details…";
   const {error:insertError}=await client.from("family_video_shoutouts").insert({family_id:state.family.id,sender_id:state.user.id,recipient_id:recipientId,title,message,media_path:path,duration_seconds:Math.max(1,Math.ceil(duration)),file_size_bytes:file.size,mime_type:file.type,status:"pending"});
   if(insertError)throw insertError;
   form.reset();clearRecordedPreview();timeLabel.textContent="00:00 / 02:00";cameraStatus.textContent="Your shoutout was uploaded and is awaiting family review.";cameraStatus.className="table-note success";status.textContent="Upload complete. Your shoutout is awaiting family review.";status.className="table-note success";toast("Video saved to the private family archive.");await refresh();
  }catch(error){if(objectUploaded&&path){try{await removeFamilyMediaPath(path,bucket)}catch(cleanupError){console.warn("Could not clean up incomplete shoutout object:",cleanupError)}}status.textContent=error.message||"Unable to upload this shoutout.";status.className="table-note error";toast(status.textContent,true)}
  finally{submit.disabled=false}
 });
 await refresh();window.addEventListener("pagehide",cleanup,{once:true});
}

async function renderPointsPage(){
 const area=$("#module-area");if(!area)return;
 const admin=["owner","admin","adult"].includes(String(state.role||"").toLowerCase());
 area.innerHTML='<section class="card points-overview"><div class="eyebrow">YOUR FAMILY CONTRIBUTIONS</div><h2>Your points balance</h2><div id="points-total" class="points-balance"><div class="empty">Loading your balance…</div></div><div id="points-stats" class="points-stats"></div></section><section class="card"><div class="points-section-heading"><div><div class="eyebrow">A LITTLE FRIENDLY MOTIVATION</div><h2>Family leaderboard</h2></div><span class="table-note">Based on recorded point balances</span></div><div id="points-members" class="points-leaderboard"></div></section><section class="card"><div class="eyebrow">RECOGNITION JOURNAL</div><h2>Recent point activity</h2><div id="points-history" class="record-list"></div></section>'+(admin?'<section class="card points-admin-card"><div class="eyebrow">FAMILY ADULTS & ADMINISTRATORS</div><h2>Award or adjust points</h2><p>Recognize helpful actions, kindness, effort and teamwork. Enter a positive amount to award points or a negative amount for a correction.</p><form id="points-award-form" class="form-grid"><div class="field"><label for="points-member-select">Family member</label><select name="member_id" id="points-member-select" required></select></div><div class="field"><label for="points-amount">Points (+ / −)</label><input id="points-amount" name="points" type="number" min="-10000" max="10000" step="1" required placeholder="e.g. 10"></div><div class="field full"><label for="points-reason">Why are these points being awarded or adjusted?</label><input id="points-reason" name="reason" maxlength="180" required placeholder="e.g. Helped with dinner without being asked"></div><div class="field full"><button class="button primary" type="submit">Save point entry</button></div></form><p id="points-award-status" class="table-note" role="status"></p></section>':'');
 try{
  const [membersResult]=await Promise.all([client.from("family_members").select("user_id,display_name").eq("family_id",state.family.id).eq("status","active").order("display_name")]);
  if(membersResult.error)throw membersResult.error;
  const members=membersResult.data||[],names=new Map(members.map(m=>[m.user_id,m.display_name]));
  let transactions=[],batch=[],offset=0;
  do{
   const result=await client.from("family_point_transactions").select("id,member_id,points,reason,transaction_type,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).range(offset,offset+499);
   if(result.error)throw result.error;
   batch=result.data||[];transactions=transactions.concat(batch);offset+=batch.length;
  }while(batch.length===500);
  const totals=new Map(members.map(m=>[m.user_id,0]));
  let earned=0,adjustments=0;
  transactions.forEach(t=>{const value=Number(t.points)||0;totals.set(t.member_id,(totals.get(t.member_id)||0)+value);if(value>0)earned+=value;else adjustments+=Math.abs(value)});
  const balance=Number(totals.get(state.user.id)||0);
  $("#points-total").innerHTML='<strong>'+balance.toLocaleString()+'</strong><span>POINTS AVAILABLE</span><small>'+esc(state.member?.display_name||"Your family account")+'</small>';
  $("#points-stats").innerHTML='<div><strong>'+transactions.length.toLocaleString()+'</strong><span>Recorded entries</span></div><div><strong>'+earned.toLocaleString()+'</strong><span>Points awarded</span></div><div><strong>'+adjustments.toLocaleString()+'</strong><span>Points adjusted</span></div>';
  const ranked=members.slice().sort((a,b)=>(totals.get(b.user_id)||0)-(totals.get(a.user_id)||0)||a.display_name.localeCompare(b.display_name));
  const max=Math.max(1,...ranked.map(m=>Math.max(0,totals.get(m.user_id)||0)));
  $("#points-members").innerHTML=ranked.map((m,index)=>{const value=totals.get(m.user_id)||0;const pct=Math.max(0,Math.min(100,value/max*100));const medal=index===0?"♛":index===1?"②":index===2?"③":String(index+1);return '<article class="points-rank'+(m.user_id===state.user.id?' is-you':'')+'"><span class="points-rank-number">'+medal+'</span><div class="points-rank-main"><div class="points-rank-top"><strong>'+esc(m.display_name)+(m.user_id===state.user.id?' · You':'')+'</strong><b>'+value.toLocaleString()+' pts</b></div><div class="points-progress"><span style="width:'+pct+'%"></span></div></div></article>'}).join("")||'<div class="empty">No active family members yet.</div>';
  const recent=transactions.slice(0,12);
  $("#points-history").innerHTML=recent.map(t=>'<article class="record points-activity"><div><strong>'+esc(names.get(t.member_id)||"Family member")+' · '+(Number(t.points)>0?'+':'')+Number(t.points||0).toLocaleString()+' pts</strong><p>'+esc(t.reason||"Point entry")+'</p></div><span class="record-meta">'+(t.created_at?new Date(t.created_at).toLocaleDateString():"")+'</span></article>').join("")||'<div class="empty">No point activity yet. When points are awarded, the history will appear here.</div>';
  if(admin){
   $("#points-member-select").innerHTML=members.map(m=>'<option value="'+esc(m.user_id)+'">'+esc(m.display_name)+'</option>').join("");
   $("#points-award-form").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,fd=new FormData(form),memberId=String(fd.get("member_id")||""),points=Number(fd.get("points")),reason=String(fd.get("reason")||"").trim(),button=form.querySelector('button[type="submit"],button:not([type])'),status=$("#points-award-status");
    if(!memberId||!Number.isInteger(points)||points===0||points>10000||points< -10000||!reason){status.textContent="Choose a member, enter a whole-number point amount, and provide a reason.";status.className="table-note error";return}
    button.disabled=true;status.textContent="Saving point entry…";status.className="table-note";
    const {error}=await client.from("family_point_transactions").insert({family_id:state.family.id,member_id:memberId,points,reason,transaction_type:points>0?"award":"adjustment",created_by:state.user.id});
    if(error){status.textContent=error.message;status.className="table-note error";button.disabled=false;return}
    toast(points>0?"Points awarded.":"Point adjustment saved.");await renderPointsPage();
   });
  }
 }catch(error){area.insertAdjacentHTML("beforeend",'<p class="notice error">'+esc(error.message||"Unable to load point activity.")+'</p>')}
}
async function renderRewardsPage(){
 const area=$("#module-area");if(!area)return;
 const admin=["owner","admin","adult"].includes(String(state.role||"").toLowerCase());
 const cartKey="riehle-reward-cart:"+state.family.id+":"+state.user.id;
 let cart={};try{cart=JSON.parse(localStorage.getItem(cartKey)||"{}")||{}}catch(_){cart={}}
 const saveCart=()=>localStorage.setItem(cartKey,JSON.stringify(cart));
 area.innerHTML='<section class="card rewards-summary"><div class="eyebrow">YOUR FAMILY REWARD JOURNEY</div><div class="rewards-summary-top"><div><h2 id="reward-balance">— points</h2><p>Find something to look forward to, add it to your cart, and check out when you’re ready. An adult will review your request.</p></div><div class="rewards-summary-mark" aria-hidden="true">✦</div></div><div class="rewards-summary-stats"><div><strong id="reward-available-count">—</strong><span>Available rewards</span></div><div><strong id="reward-request-count">—</strong><span>Your requests</span></div><div><strong id="reward-earned-total">—</strong><span>Points earned</span></div></div></section><section class="card"><div class="rewards-heading"><div><div class="eyebrow">PICK YOUR NEXT MILESTONE</div><h2>Reward shop</h2></div><label class="rewards-filter-label">Category <select id="reward-category-filter" aria-label="Filter rewards"><option value="all">All rewards</option></select></label></div><div id="reward-list" class="rewards-catalog"></div></section><section class="card rewards-cart-card"><div class="rewards-heading"><div><div class="eyebrow">SAVE YOUR PICKS</div><h2>My reward cart</h2></div><span id="reward-cart-count" class="reward-cart-count">0 items</span></div><div id="reward-cart-list"></div><div class="reward-cart-footer"><div><span>Cart total</span><strong id="reward-cart-total">0 points</strong></div><button id="reward-checkout" class="button primary" type="button" disabled>Check out · Send for review</button></div><p class="table-note">Checking out sends each reward as a separate request. Points are only deducted after an adult approves it.</p></section><section class="card"><div class="eyebrow">YOUR ACTIVITY</div><h2>My reward requests</h2><div id="reward-requests" class="rewards-request-list"></div></section><section class="card rewards-suggest-card"><div class="eyebrow">MAKE THE CATALOG BETTER</div><h2>Suggest a reward</h2><p>Have an idea for something the family could earn? Anyone in the family can suggest it. An adult can review it for the catalog.</p><form id="reward-suggest-form" class="form-grid"><div class="field"><label for="reward-suggest-title">What should we add?</label><input id="reward-suggest-title" name="title" required maxlength="120" placeholder="Example: Choose the family movie"></div><div class="field"><label for="reward-suggest-category">Category</label><select id="reward-suggest-category" name="category"><option value="treat">Treat</option><option value="activity">Activity</option><option value="privilege">Privilege</option><option value="family">Family experience</option><option value="other">Other</option></select></div><div class="field full"><label for="reward-suggest-description">Tell us more (optional)</label><textarea id="reward-suggest-description" name="description" rows="3" maxlength="500" placeholder="Describe your idea…"></textarea></div><div class="field full"><button class="button primary" type="submit">Submit reward idea</button><p id="reward-suggest-status" class="table-note" role="status"></p></div></form></section><section class="card"><div class="eyebrow">COMMUNITY IDEAS</div><h2>Family reward suggestions</h2><div id="reward-suggestions" class="rewards-request-list"></div></section>'+(admin?'<section class="card rewards-admin-card"><div class="eyebrow">ADULT REVIEW</div><h2>Checkout requests</h2><p class="table-note">Approve or decline each requested reward. Approving deducts its point cost.</p><div id="reward-admin-requests" class="rewards-request-list"></div></section><section class="card rewards-admin-card"><div class="eyebrow">FAMILY IDEAS</div><h2>Review reward suggestions</h2><div id="reward-admin-suggestions" class="rewards-request-list"></div></section><section class="card rewards-admin-card"><div class="eyebrow">GROW THE CATALOG</div><h2>Add a family reward</h2><form id="reward-create-form" class="form-grid"><div class="field"><label for="reward-new-title">Reward name</label><input id="reward-new-title" name="title" required maxlength="120"></div><div class="field"><label for="reward-new-cost">Point cost</label><input id="reward-new-cost" name="point_cost" type="number" min="1" max="100000" step="1" required></div><div class="field"><label for="reward-new-category">Category</label><select id="reward-new-category" name="category"><option value="treat">Treat</option><option value="activity">Activity</option><option value="privilege">Privilege</option><option value="family">Family experience</option><option value="other">Other</option></select></div><div class="field full"><label for="reward-new-description">Description</label><textarea id="reward-new-description" name="description" rows="3" maxlength="500"></textarea></div><div class="field full"><button class="button primary" type="submit">Add reward to catalog</button><p id="reward-create-status" class="table-note" role="status"></p></div></form></section>':'');
 const [tx,rewardResult,requestResult,memberResult,suggestionResult]=await Promise.all([
  client.from("family_point_transactions").select("member_id,points").eq("family_id",state.family.id),
  client.from("family_rewards").select("*").eq("family_id",state.family.id).order("point_cost"),
  client.from("family_reward_redemptions").select("*").eq("family_id",state.family.id).order("requested_at",{ascending:false}),
  client.from("family_members").select("user_id,display_name").eq("family_id",state.family.id),
  client.from("family_reward_suggestions").select("*").eq("family_id",state.family.id).order("created_at",{ascending:false})
 ]);
 const err=tx.error||rewardResult.error||requestResult.error||memberResult.error||suggestionResult.error;
 if(err){area.insertAdjacentHTML("beforeend",'<p class="notice error">'+esc(err.message)+'</p>');return}
 const transactions=tx.data||[],rewards=rewardResult.data||[],requests=requestResult.data||[],members=memberResult.data||[],suggestions=suggestionResult.data||[];
 const balance=transactions.filter(x=>x.member_id===state.user.id).reduce((n,x)=>n+Number(x.points||0),0);
 const earned=transactions.filter(x=>x.member_id===state.user.id&&Number(x.points)>0).reduce((n,x)=>n+Number(x.points),0);
 const mine=requests.filter(r=>r.member_id===state.user.id),active=rewards.filter(r=>r.is_active);
 const names=new Map(members.map(m=>[m.user_id,m.display_name]));
 $("#reward-balance").textContent=balance.toLocaleString()+" points";
 $("#reward-available-count").textContent=String(active.length);
 $("#reward-request-count").textContent=String(mine.length);
 $("#reward-earned-total").textContent=earned.toLocaleString();
 const categories=[...new Set(active.map(r=>String(r.category||"other").toLowerCase()))];
 $("#reward-category-filter").insertAdjacentHTML("beforeend",categories.map(c=>'<option value="'+esc(c)+'">'+esc(c.replace(/_/g," ").replace(/\b\w/g,x=>x.toUpperCase()))+'</option>').join(""));
 const label=c=>({treat:"Treat",activity:"Activity",privilege:"Privilege",family:"Family experience",other:"Something special"}[String(c||"other").toLowerCase()]||String(c||"Other"));
 const pendingIds=new Set(mine.filter(r=>r.status==="pending").map(r=>r.reward_id));
 const renderCart=()=>{
  const entries=Object.entries(cart).map(([id,qty])=>({reward:active.find(r=>r.id===id),qty:Number(qty)||0})).filter(x=>x.reward&&x.qty>0);
  const total=entries.reduce((n,x)=>n+Number(x.reward.point_cost)*x.qty,0),count=entries.reduce((n,x)=>n+x.qty,0);
  $("#reward-cart-count").textContent=count+" item"+(count===1?"":"s");
  $("#reward-cart-total").textContent=total.toLocaleString()+" points";
  $("#reward-cart-list").innerHTML=entries.map(({reward,qty})=>'<article class="reward-cart-row"><div><strong>'+esc(reward.title)+'</strong><span>'+Number(reward.point_cost).toLocaleString()+' points each</span></div><div class="reward-cart-controls"><button type="button" data-cart-minus="'+esc(reward.id)+'" aria-label="Remove one '+esc(reward.title)+'">−</button><b>'+qty+'</b><button type="button" data-cart-plus="'+esc(reward.id)+'" aria-label="Add one '+esc(reward.title)+'">+</button><button type="button" data-cart-remove="'+esc(reward.id)+'" aria-label="Remove '+esc(reward.title)+' from cart">Remove</button></div></article>').join("")||'<div class="empty">Your cart is empty. Add a reward from the shop above.</div>';
  $("#reward-checkout").disabled=!entries.length||total>balance;
  $("#reward-checkout").textContent=total>balance?"You need "+(total-balance).toLocaleString()+" more points":"Check out · Send for review";
  $("#reward-cart-list").querySelectorAll("[data-cart-minus]").forEach(b=>b.addEventListener("click",()=>{const id=b.dataset.cartMinus;cart[id]=Math.max(0,(Number(cart[id])||0)-1);if(!cart[id])delete cart[id];saveCart();renderCart()}));
  $("#reward-cart-list").querySelectorAll("[data-cart-plus]").forEach(b=>b.addEventListener("click",()=>{const id=b.dataset.cartPlus;cart[id]=(Number(cart[id])||0)+1;saveCart();renderCart()}));
  $("#reward-cart-list").querySelectorAll("[data-cart-remove]").forEach(b=>b.addEventListener("click",()=>{delete cart[b.dataset.cartRemove];saveCart();renderCart()}));
 };
 const renderCatalog=filter=>{
  const visible=active.filter(r=>filter==="all"||String(r.category||"other").toLowerCase()===filter);
  $("#reward-list").innerHTML=visible.map(r=>{
   const cost=Number(r.point_cost)||0,canAfford=balance>=cost,qty=Number(cart[r.id])||0,alreadyPending=pendingIds.has(r.id),pct=cost>0?Math.min(100,Math.round(balance/cost*100)):100;
   return '<article class="reward-tile"><div class="reward-tile-top"><span class="reward-category">'+esc(label(r.category))+'</span><span class="reward-cost">'+cost.toLocaleString()+' pts</span></div><h3>'+esc(r.title)+'</h3><p>'+esc(r.description||"A little something to look forward to.")+'</p><div class="reward-progress"><div><span>'+(canAfford?"You have enough points":(cost-balance).toLocaleString()+" more points to go")+'</span><b>'+pct+'%</b></div><span class="reward-progress-track"><i style="width:'+pct+'%"></i></span></div><button class="button small '+(qty?"primary":"")+'" data-cart-add="'+esc(r.id)+'" '+(!canAfford||alreadyPending?'disabled':'')+'>'+(alreadyPending?"Already requested":qty?"Add another · "+qty+" in cart":"Add to cart")+'</button></article>';
  }).join("")||'<div class="empty">No rewards in this category yet.</div>';
  $("#reward-list").querySelectorAll("[data-cart-add]").forEach(b=>b.addEventListener("click",()=>{const id=b.dataset.cartAdd;cart[id]=(Number(cart[id])||0)+1;saveCart();renderCart();renderCatalog($("#reward-category-filter").value)}));
 };
 renderCatalog("all");renderCart();
 $("#reward-category-filter").addEventListener("change",e=>renderCatalog(e.target.value));
 $("#reward-checkout").addEventListener("click",async()=>{
  const lines=Object.entries(cart).map(([id,qty])=>({reward:active.find(r=>r.id===id),qty:Number(qty)||0})).filter(x=>x.reward&&x.qty>0);
  const total=lines.reduce((n,x)=>n+Number(x.reward.point_cost)*x.qty,0);
  if(!lines.length||total>balance)return toast("Your cart is empty or exceeds your available points.",true);
  const payload=lines.flatMap(x=>Array.from({length:x.qty},()=>({family_id:state.family.id,reward_id:x.reward.id,member_id:state.user.id,points_cost:x.reward.point_cost,status:"pending"})));
  const button=$("#reward-checkout");button.disabled=true;button.textContent="Sending requests…";
  const {error}=await client.from("family_reward_redemptions").insert(payload);
  if(error){button.disabled=false;return toast(error.message,true)}
  cart={};saveCart();toast("Checkout complete. Your reward requests are waiting for adult review.");await renderRewardsPage();
 });
 $("#reward-requests").innerHTML=mine.map(r=>'<article class="rewards-request-row"><div><strong>'+esc(rewards.find(x=>x.id===r.reward_id)?.title||"Family reward")+'</strong><span>'+Number(r.points_cost||0).toLocaleString()+' points · '+(r.requested_at?new Date(r.requested_at).toLocaleDateString():"Date unavailable")+'</span></div><span class="reward-status status-'+esc(r.status)+'">'+esc(String(r.status||"pending").replace(/_/g," "))+'</span></article>').join("")||'<div class="empty">No requests yet. Add a reward to your cart and check out when you are ready.</div>';
 $("#reward-suggestions").innerHTML=suggestions.filter(s=>s.suggested_by===state.user.id||admin).map(s=>'<article class="rewards-request-row"><div><strong>'+esc(s.title)+'</strong><span>'+esc(label(s.category))+' · '+(s.created_at?new Date(s.created_at).toLocaleDateString():"")+(s.description?" · "+esc(s.description):"")+'</span></div><span class="reward-status status-'+esc(s.status)+'">'+esc(s.status)+'</span></article>').join("")||'<div class="empty">Your submitted ideas will appear here. Pending ideas are visible to adults for review.</div>';
 $("#reward-suggest-form").addEventListener("submit",async e=>{
  e.preventDefault();const fd=new FormData(e.currentTarget),status=$("#reward-suggest-status");
  const title=String(fd.get("title")||"").trim();if(title.length<2){status.textContent="Please enter a longer reward idea.";return}
  const {error}=await client.from("family_reward_suggestions").insert({family_id:state.family.id,suggested_by:state.user.id,title,description:String(fd.get("description")||"").trim(),category:fd.get("category"),status:"pending"});
  if(error){status.textContent=error.message;status.className="table-note error";return}
  toast("Your reward idea was submitted.");await renderRewardsPage();
 });
 if(admin){
  const pending=requests.filter(r=>r.status==="pending");
  $("#reward-admin-requests").innerHTML=pending.map(r=>'<article class="rewards-request-row"><div><strong>'+esc(names.get(r.member_id)||"Family member")+' · '+esc(rewards.find(x=>x.id===r.reward_id)?.title||"Reward")+'</strong><span>'+Number(r.points_cost||0).toLocaleString()+' points · '+(r.requested_at?new Date(r.requested_at).toLocaleDateString():"")+'</span></div><div class="record-actions"><button class="button small primary" data-approve="'+esc(r.id)+'">Approve</button><button class="button small" data-reject="'+esc(r.id)+'">Decline</button></div></article>').join("")||'<div class="empty">No checkout requests waiting for review.</div>';
  $("#reward-admin-requests").querySelectorAll("[data-approve],[data-reject]").forEach(b=>b.addEventListener("click",async()=>{
   const request=pending.find(x=>x.id===(b.dataset.approve||b.dataset.reject));if(!request)return;
   const approve=b.hasAttribute("data-approve");b.disabled=true;
   if(approve){
    const memberBalance=transactions.filter(x=>x.member_id===request.member_id).reduce((n,x)=>n+Number(x.points||0),0);
    if(memberBalance<Number(request.points_cost)){b.disabled=false;return toast("This member does not have enough points anymore.",true)}
    const {error}=await client.from("family_point_transactions").insert({family_id:state.family.id,member_id:request.member_id,points:-Number(request.points_cost),reason:"Reward redemption",transaction_type:"reward_redemption",created_by:state.user.id});
    if(error){b.disabled=false;return toast(error.message,true)}
   }
   const {error}=await client.from("family_reward_redemptions").update({status:approve?"approved":"rejected",reviewed_by:state.user.id,reviewed_at:new Date().toISOString()}).eq("id",request.id).eq("family_id",state.family.id).eq("status","pending");
   if(error)return toast("Request status update failed. Check the points ledger before retrying: "+error.message,true);
   toast(approve?"Reward approved and points deducted.":"Request declined.");await renderRewardsPage();
  }));
  const pendingSuggestions=suggestions.filter(s=>s.status==="pending");
  $("#reward-admin-suggestions").innerHTML=pendingSuggestions.map(s=>'<article class="rewards-request-row"><div><strong>'+esc(names.get(s.suggested_by)||"Family member")+' suggested '+esc(s.title)+'</strong><span>'+esc(label(s.category))+(s.description?" · "+esc(s.description):"")+'</span></div><div class="record-actions"><button class="button small primary" data-suggestion-approve="'+esc(s.id)+'">Approve &amp; add</button><button class="button small" data-suggestion-decline="'+esc(s.id)+'">Decline</button></div></article>').join("")||'<div class="empty">No new reward ideas to review.</div>';
  $("#reward-admin-suggestions").querySelectorAll("[data-suggestion-approve],[data-suggestion-decline]").forEach(b=>b.addEventListener("click",async()=>{
   const suggestion=pendingSuggestions.find(s=>s.id===(b.dataset.suggestionApprove||b.dataset.suggestionDecline));if(!suggestion)return;b.disabled=true;
   if(b.hasAttribute("data-suggestion-approve")){
    const costText=prompt("Set the point cost for "+suggestion.title+" (1–100,000):","100"),cost=Number(costText);
    if(costText===null){b.disabled=false;return}if(!Number.isInteger(cost)||cost<1||cost>100000){b.disabled=false;return toast("Enter a whole-number cost from 1 to 100,000.",true)}
    const {error}=await client.from("family_rewards").insert({family_id:state.family.id,title:suggestion.title,description:suggestion.description,point_cost:cost,category:suggestion.category,created_by:state.user.id});
    if(error){b.disabled=false;return toast(error.message,true)}
   }
   const {error}=await client.from("family_reward_suggestions").update({status:b.hasAttribute("data-suggestion-approve")?"approved":"declined",reviewed_by:state.user.id,reviewed_at:new Date().toISOString()}).eq("id",suggestion.id).eq("status","pending");
   if(error)return toast(error.message,true);toast("Suggestion reviewed.");await renderRewardsPage();
  }));
  $("#reward-create-form").addEventListener("submit",async e=>{
   e.preventDefault();const fd=new FormData(e.currentTarget),status=$("#reward-create-status"),title=String(fd.get("title")||"").trim(),cost=Number(fd.get("point_cost"));
   if(!title||!Number.isInteger(cost)||cost<1||cost>100000){status.textContent="Enter a reward name and whole-number cost from 1 to 100,000.";return}
   const {error}=await client.from("family_rewards").insert({family_id:state.family.id,title,description:String(fd.get("description")||"").trim(),point_cost:cost,category:fd.get("category"),created_by:state.user.id});
   if(error){status.textContent=error.message;status.className="table-note error";return}toast("Reward added.");await renderRewardsPage();
  });
 }
}
async function renderAdminPanel(){
 const area=$("#admin-area");if(!area)return;
 area.innerHTML='<nav class="admin-jump-nav" aria-label="Administration sections"><a href="#admin-overview">Overview</a><a href="#admin-directory">Members</a><a href="#admin-invitations">Invitations</a><a href="#admin-settings">Settings</a><a href="#admin-chores">Chores</a></nav><section class="card" id="admin-overview"><div class="eyebrow">PRIVATE FAMILY CONTROL</div><h2>Administration</h2><p>Manage family access, points, rewards and household activity. Database row-level security remains the authority for every change.</p><div class="focus-shortcuts"><a class="focus-shortcut" href="./points.html"><span><small>RECOGNITION</small><strong>Point Tracker</strong><em>Award points and review balances →</em></span></a><a class="focus-shortcut" href="./rewards.html"><span><small>FAMILY REWARDS</small><strong>Reward Catalog</strong><em>Manage rewards and review requests →</em></span></a></div><section class="card"><div class="eyebrow">REWARD MANAGEMENT</div><h2>Add a reward to the catalog</h2><p>Only family administrators can create or update catalog rewards.</p><form id="admin-reward-add-form" class="form-grid"><div class="field"><label>Reward name</label><input name="title" required maxlength="120"></div><div class="field"><label>Point cost</label><input name="point_cost" type="number" min="1" max="100000" required></div><div class="field"><label>Category</label><select name="category"><option value="treat">Treat</option><option value="activity">Activity</option><option value="privilege">Privilege</option><option value="family">Family experience</option><option value="other">Other</option></select></div><div class="field full"><label>Description</label><textarea name="description"></textarea></div><div class="field full"><button class="button primary" type="submit">Add reward</button></div></form><div id="admin-reward-status" class="table-note" role="status"></div></section><div class="focus-shortcuts"><article class="focus-shortcut"><span><small>FAMILY</small><strong id="admin-member-count">—</strong><em>Active members</em></span></article><article class="focus-shortcut"><span><small>HOUSEHOLD</small><strong id="admin-chore-count">—</strong><em>Active chores</em></span></article></div></section><section class="card admin-directory-card" id="admin-directory"><div class="eyebrow">ACCESS DIRECTORY</div><h2>Family members</h2><p>Find a person and review their family access. Changes are recorded through the protected family administration service.</p><div class="admin-directory-tools"><label class="admin-search-field"><span>Search members</span><input id="admin-member-search" type="search" placeholder="Search by name or role…" autocomplete="off"></label><label class="admin-filter-field"><span>Membership status</span><select id="admin-member-status"><option value="all">All members</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="pending">Pending</option></select></label></div><div id="admin-member-result-count" class="admin-result-count" aria-live="polite"></div><div id="admin-members" class="record-list"><div class="empty">Loading members…</div></div></section><section class="card" id="admin-invitations"><div class="eyebrow">INVITATIONS</div><h2>Invite a family member</h2><p>Only the family owner can create invitations.</p><form id="admin-invite-form" class="form-grid"><div class="field"><label>Display name *</label><input name="display_name" required maxlength="80"></div><div class="field"><label>Role</label><select name="role"><option value="adult">Adult</option><option value="relative">Family member</option></select></div><div class="field full"><button class="button primary" type="submit">Create invitation</button></div></form><div id="admin-invite-result" class="table-note" role="status"></div></section><section class="card" id="admin-settings"><div class="eyebrow">FAMILY SETTINGS</div><h2>Family name</h2><form id="admin-family-form" class="form-grid"><div class="field"><label>Display name</label><input name="name" required maxlength="100" value="'+esc(state.family.name)+'"></div><div class="field"><button class="button primary" type="submit">Save family name</button></div></form><p id="admin-family-status" class="table-note" role="status"></p></section>';
 const rewardForm=$("#admin-reward-add-form");rewardForm.addEventListener("submit",async e=>{e.preventDefault();const fd=new FormData(rewardForm);const status=$("#admin-reward-status");const {error}=await client.from("family_rewards").insert({family_id:state.family.id,title:String(fd.get("title")).trim(),description:String(fd.get("description")||"").trim(),point_cost:Number(fd.get("point_cost")),category:fd.get("category"),created_by:state.user.id});if(error){status.textContent=error.message;status.className="table-note error";return}rewardForm.reset();status.textContent="Reward added to the catalog.";status.className="table-note success";toast("Reward added.");});
 const [members,chores]=await Promise.all([client.from("family_members").select("id,user_id,display_name,role,status,joined_at").eq("family_id",state.family.id).order("display_name"),client.from("family_chores").select("id",{count:"exact",head:true}).eq("family_id",state.family.id).eq("is_active",true)]);
 if(members.error){$("#admin-members").innerHTML='<div class="notice error">'+esc(members.error.message)+'</div>';return}
  $("#admin-member-count").textContent=String((members.data||[]).filter(m=>m.status==="active").length);
  $("#admin-chore-count").textContent=String(chores.count||0);
  $("#admin-members").innerHTML=(members.data||[]).map(m=>'<article class="record admin-member-record" data-member-id="'+esc(m.user_id)+'"><div><strong>'+esc(m.display_name)+'</strong><p>'+esc(m.role)+' · '+esc(m.status)+'</p><span class="record-meta">'+(m.joined_at?new Date(m.joined_at).toLocaleDateString():"")+'</span></div><div class="record-actions"><button class="button small" type="button" data-member-edit="'+esc(m.user_id)+'">Edit name</button><button class="button small" type="button" data-member-password="'+esc(m.user_id)+'">Change password</button><button class="button small danger" type="button" data-member-delete="'+esc(m.user_id)+'">Remove</button></div></article>').join("")||'<div class="empty">No members found.</div>';
  const adminMembers=$("#admin-members");
  const memberSearch=$("#admin-member-search"),memberStatus=$("#admin-member-status"),memberResultCount=$("#admin-member-result-count");
  const filterAdminMembers=()=>{const query=String(memberSearch?.value||"").trim().toLowerCase(),status=String(memberStatus?.value||"all");const visible=(members.data||[]).filter(member=>{const matchesText=[member.display_name,member.role,member.status].some(value=>String(value||"").toLowerCase().includes(query));const matchesStatus=status==="all"||String(member.status||"").toLowerCase()===status;return matchesText&&matchesStatus});adminMembers.querySelectorAll("[data-member-id]").forEach(row=>{row.hidden=!visible.some(member=>member.user_id===row.dataset.memberId)});if(memberResultCount)memberResultCount.textContent=visible.length+" of "+(members.data||[]).length+" family members";};
  memberSearch?.addEventListener("input",filterAdminMembers);memberStatus?.addEventListener("change",filterAdminMembers);filterAdminMembers();
  adminMembers.querySelectorAll("[data-member-edit]").forEach(btn=>btn.addEventListener("click",async()=>{
   const member=(members.data||[]).find(m=>m.user_id===btn.dataset.memberEdit);if(!member)return;
   const name=prompt("Enter the new family member name:",member.display_name||"");if(name===null)return;
   const clean=name.trim();if(!clean||clean.length>80){toast("Enter a name between 1 and 80 characters.",true);return}
   btn.disabled=true;
   try{const {data,error}=await client.functions.invoke("family-admin-actions",{body:{action:"update_name",family_id:state.family.id,target_user_id:member.user_id,display_name:clean}});if(error||data?.error)throw new Error(data?.error||error.message);toast("Family member name updated.");await renderAdminPanel()}
   catch(err){toast(err.message,true);btn.disabled=false}
  }));
  adminMembers.querySelectorAll("[data-member-password]").forEach(btn=>btn.addEventListener("click",async()=>{
   const member=(members.data||[]).find(m=>m.user_id===btn.dataset.memberPassword);if(!member)return;
   const password=prompt("Set a new password for "+member.display_name+" (at least 10 characters):");if(password===null)return;
   if(password.length<10||password.length>128){toast("Password must be 10–128 characters.",true);return}
   const confirmPassword=prompt("Confirm the new password:");if(confirmPassword===null)return;
   if(password!==confirmPassword){toast("Passwords do not match.",true);return}
   btn.disabled=true;
   try{const {data,error}=await client.functions.invoke("family-admin-actions",{body:{action:"change_password",family_id:state.family.id,target_user_id:member.user_id,password}});if(error||data?.error)throw new Error(data?.error||error.message);toast("Password updated for "+member.display_name+".")}
   catch(err){toast(err.message,true);btn.disabled=false}
  }));
  adminMembers.querySelectorAll("[data-member-delete]").forEach(btn=>btn.addEventListener("click",async()=>{
   const member=(members.data||[]).find(m=>m.user_id===btn.dataset.memberDelete);if(!member)return;
   if(!confirm("Remove "+member.display_name+" from this family? Their Supabase login will remain, but they will lose access to this family space."))return;
   btn.disabled=true;
   try{const {data,error}=await client.functions.invoke("family-admin-actions",{body:{action:"remove_member",family_id:state.family.id,target_user_id:member.user_id}});if(error||data?.error)throw new Error(data?.error||error.message);toast(member.display_name+" was removed from the family.");await renderAdminPanel()}
   catch(err){toast(err.message,true);btn.disabled=false}
  }));
  const choresCard=document.createElement("section");
 choresCard.className="card";choresCard.id="admin-chores";
 choresCard.innerHTML='<div class="eyebrow">HOUSEHOLD OPERATIONS</div><h2>Chore management</h2><p>Create, assign, update, and archive household chores here. Family members use the Chore Checklist to complete their assigned tasks.</p><form id="admin-chore-form" class="form-grid"><input type="hidden" name="id"><div class="field"><label>Chore name *</label><input name="title" required maxlength="120" placeholder="e.g. Take out the rubbish"></div><div class="field"><label>Category *</label><select name="category" required><option value="general">General</option><option value="cleaning">Cleaning</option><option value="kitchen">Kitchen</option><option value="laundry">Laundry</option><option value="yard">Yard</option><option value="pets">Pets</option></select></div><div class="field full"><label>Details</label><textarea name="description" placeholder="What needs to be done?"></textarea></div><div class="field"><label>Assign to</label><select name="assigned_to"><option value="">Shared chore — anyone</option></select></div><div class="field"><label>Due date</label><input type="date" name="due_date"></div><div class="field"><label>Times per day (per person)</label><input type="number" name="times_per_day" min="1" max="100" value="1" required><small>Set 1 for once daily, or increase it for chores that should be repeated.</small></div><div class="field"><label>Repeat</label><select name="recurrence"><option value="one_time">One time</option><option value="daily">Daily</option><option value="weekdays">Weekdays (Mon–Fri)</option><option value="weekends">Weekends</option><option value="weekly">Weekly</option><option value="biweekly">Biweekly (every 2 weeks)</option><option value="monthly">Monthly</option><option value="bimonthly">Every 2 months</option><option value="quarterly">Quarterly (every 3 months)</option><option value="yearly">Yearly</option><option value="as_needed">As needed</option></select></div><div class="field"><label>Reward points</label><input type="number" name="points" min="0" max="100" value="1"></div><div class="field full"><div class="toolbar"><button class="button primary" id="admin-chore-save" type="submit">Add chore</button><button class="button small" id="admin-chore-cancel" type="button" hidden>Cancel edit</button></div><p id="admin-chore-status" class="table-note" role="status"></p></div></form><div class="admin-chore-tools"><label><span>Search chores</span><input id="admin-chore-search" type="search" placeholder="Find a chore…" autocomplete="off"></label><label><span>Show</span><select id="admin-chore-filter"><option value="active">Active chores</option><option value="all">All chores</option><option value="archived">Archived chores</option></select></label><span id="admin-chore-result-count" class="admin-result-count" aria-live="polite"></span></div><h3>Household chores</h3><div id="admin-chore-list" class="record-list"><div class="empty">Loading chores…</div></div>';
 area.append(choresCard);
 const choreForm=$("#admin-chore-form"),choreList=$("#admin-chore-list"),choreStatus=$("#admin-chore-status"),saveButton=$("#admin-chore-save"),cancelButton=$("#admin-chore-cancel");
 const {data:activeMembers,error:activeMembersError}=await client.from("family_members").select("user_id,display_name").eq("family_id",state.family.id).eq("status","active").order("display_name");
 if(activeMembersError){choreList.innerHTML='<div class="notice error">'+esc(activeMembersError.message)+'</div>';return}
 const choreMembers=activeMembers||[];
 choreForm.elements.assigned_to.innerHTML='<option value="">Shared chore — anyone</option>'+choreMembers.map(m=>'<option value="'+esc(m.user_id)+'">'+esc(m.display_name)+'</option>').join("");
 const resetChoreForm=()=>{choreForm.reset();choreForm.elements.id.value="";choreForm.elements.category.value="general";choreForm.elements.points.value="1";saveButton.textContent="Add chore";cancelButton.hidden=true;choreStatus.textContent=""};
 cancelButton.addEventListener("click",resetChoreForm);
 choreForm.addEventListener("submit",async e=>{
  e.preventDefault();
  const fd=new FormData(choreForm),id=String(fd.get("id")||"");
  const payload={title:String(fd.get("title")||"").trim(),category:String(fd.get("category")||"general"),description:String(fd.get("description")||"").trim(),assigned_to:String(fd.get("assigned_to")||"")||null,due_date:String(fd.get("due_date")||"")||null,recurrence:String(fd.get("recurrence")||"one_time"),times_per_day:Math.max(1,Math.min(100,Number(fd.get("times_per_day")||1))),points:Number(fd.get("points")||1)};
  if(!payload.title){choreStatus.textContent="A chore name is required.";choreStatus.className="table-note error";return}
  saveButton.disabled=true;
  try{
   let result;
   if(id)result=await client.from("family_chores").update(payload).eq("id",id).eq("family_id",state.family.id);
   else result=await client.from("family_chores").insert({...payload,family_id:state.family.id,is_active:true,created_by:state.user.id});
   if(result.error)throw result.error;
   toast(id?"Chore updated.":"Chore created.");choreStatus.textContent=id?"Chore updated successfully.":"Chore added successfully.";choreStatus.className="table-note success";resetChoreForm();await refreshAdminChores();
  }catch(err){choreStatus.textContent=err.message;choreStatus.className="table-note error";toast(err.message,true)}
  finally{saveButton.disabled=false}
 });
 async function refreshAdminChores(){
  const {data,error}=await client.from("family_chores").select("*").eq("family_id",state.family.id).order("is_active",{ascending:false}).order("title");
  if(error){choreList.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return}
  $("#admin-chore-count").textContent=String((data||[]).filter(x=>x.is_active!==false).length);
  choreList.innerHTML=(data||[]).map(ch=>'<article class="record" data-admin-chore="'+esc(ch.id)+'"><div><strong>'+esc(ch.title)+'</strong><p>'+esc(ch.description||ch.category||"Household task")+'</p><span class="record-meta">'+esc(ch.category||"general")+' · '+esc(ch.assigned_to?(choreMembers.find(m=>m.user_id===ch.assigned_to)?.display_name||"Assigned member"):"Shared")+' · '+esc(ch.recurrence||"one_time")+' · '+Number(ch.times_per_day||1)+' time(s)/day · '+Number(ch.points||0)+' points'+(ch.due_date?" · Due "+esc(ch.due_date):"")+' · '+(ch.is_active===false?"Archived":"Active")+'</span></div><div class="record-actions"><button class="button small" type="button" data-edit-chore="'+esc(ch.id)+'">Edit</button><button class="button small" type="button" data-toggle-chore="'+esc(ch.id)+'" data-active="'+(ch.is_active===false?"false":"true")+'">'+(ch.is_active===false?"Reactivate":"Archive")+'</button></div></article>').join("")||'<div class="empty">No household chores yet. Add the first one above.</div>';
  choreList.querySelectorAll("[data-edit-chore]").forEach(btn=>btn.addEventListener("click",()=>{
   const ch=(data||[]).find(x=>x.id===btn.dataset.editChore);if(!ch)return;
   choreForm.elements.id.value=ch.id;choreForm.elements.title.value=ch.title||"";choreForm.elements.category.value=ch.category||"general";choreForm.elements.description.value=ch.description||"";choreForm.elements.assigned_to.value=ch.assigned_to||"";choreForm.elements.due_date.value=ch.due_date||"";choreForm.elements.recurrence.value=ch.recurrence||"one_time";choreForm.elements.times_per_day.value=Number(ch.times_per_day||1);choreForm.elements.points.value=Number(ch.points||0);saveButton.textContent="Save changes";cancelButton.hidden=false;choreForm.scrollIntoView({behavior:"smooth",block:"center"});choreForm.elements.title.focus();
  }));
  choreList.querySelectorAll("[data-toggle-chore]").forEach(btn=>btn.addEventListener("click",async()=>{
   const active=btn.dataset.active==="true",id=btn.dataset.toggleChore;btn.disabled=true;
   const {error}=await client.from("family_chores").update({is_active:!active}).eq("id",id).eq("family_id",state.family.id);
   if(error){toast(error.message,true);btn.disabled=false;return}
   toast(active?"Chore archived.":"Chore reactivated.");await refreshAdminChores();
  }));
  const choreSearch=$("#admin-chore-search"),choreFilter=$("#admin-chore-filter"),choreResultCount=$("#admin-chore-result-count");
  const filterChoreRows=()=>{const q=String(choreSearch?.value||"").trim().toLowerCase(),mode=String(choreFilter?.value||"active");let count=0;choreList.querySelectorAll("[data-admin-chore]").forEach(row=>{const ch=(data||[]).find(x=>x.id===row.dataset.adminChore);const active=ch?.is_active!==false;const visible=(!q||[ch?.title,ch?.description,ch?.category,ch?.recurrence].some(v=>String(v||"").toLowerCase().includes(q)))&&(mode==="all"||(mode==="active"&&active)||(mode==="archived"&&!active));row.hidden=!visible;if(visible)count++;});if(choreResultCount)choreResultCount.textContent=count+" chores shown";};
  choreSearch?.addEventListener("input",filterChoreRows);choreFilter?.addEventListener("change",filterChoreRows);filterChoreRows();
 }
 await refreshAdminChores();

 const invite=$("#admin-invite-form");if(state.role==="owner"){invite.addEventListener("submit",async e=>{e.preventDefault();const fd=new FormData(invite);try{const {data,error}=await client.rpc("create_family_name_invitation",{p_family_id:state.family.id,p_display_name:String(fd.get("display_name")).trim(),p_role:String(fd.get("role"))});if(error)throw error;const url=new URL("../login.html",location.href).href+"#invite="+data;$("#admin-invite-result").innerHTML='<p class="success">Invitation created. Share this private link:</p><input readonly value="'+esc(url)+'"><button type="button" class="button small" id="admin-copy-invite">Copy invitation link</button>';$("#admin-copy-invite").addEventListener("click",()=>navigator.clipboard.writeText(url));invite.reset();toast("Invitation created.")}catch(err){$("#admin-invite-result").textContent=err.message;$("#admin-invite-result").className="table-note error"}})}else invite.innerHTML='<p class="notice">Invitation creation is reserved for the family owner.</p>';
 $("#admin-family-form").addEventListener("submit",async e=>{e.preventDefault();const name=String(new FormData(e.currentTarget).get("name")).trim();const {error}=await client.from("families").update({name}).eq("id",state.family.id);if(error){$("#admin-family-status").textContent=error.message;$("#admin-family-status").className="table-note error";return}state.family.name=name;$("#family-name").textContent=name;$("#admin-family-status").textContent="Family name updated.";toast("Family settings saved.")});
}
function installGlobalNavigation(){
 const inPages=location.pathname.includes("/pages/");
 const href=target=>target.startsWith("pages/")?(inPages?"./"+target.slice(6):"./"+target):(inPages?"../"+target:"./"+target);
 const primary=[["hub.html","⌂","Home"],["pages/chores.html","✓","Chore checklist"],["pages/planner.html","◷","Daily planner"],["pages/journal.html","✎","Personal journal"],["pages/profiles.html","◎","Family Profiles"],["pages/shoutouts.html","▶","Video shoutouts"],["pages/points.html","★","Points"],["pages/rewards.html","🎁","Rewards"],["pages/family-rules.html","⚖","Family Code"]];if(["owner","admin"].includes(String(state.role||"").toLowerCase()))primary.push(["pages/admin.html","⚙","Admin"]);
 const nav=$(".site-nav");if(nav){nav.innerHTML='<div class="shell site-nav-inner">'+primary.map(x=>'<a href="'+href(x[0])+'">'+x[1]+' '+x[2]+'</a>').join("")+'</div>';const current=location.pathname.split("/").pop();nav.querySelectorAll("a").forEach(a=>{if(a.getAttribute("href").split("/").pop()===current)a.setAttribute("aria-current","page")})}
 const mobile=$(".mobile-nav");if(mobile){const mobileItems=[["hub.html","⌂","Home"],["pages/chores.html","✓","Chores"],["pages/planner.html","◷","Planner"],["pages/journal.html","✎","Journal"],["pages/profiles.html","◎","Profiles"],["pages/shoutouts.html","▶","Shoutouts"],["pages/points.html","★","Points"],["pages/rewards.html","🎁","Rewards"],["pages/family-rules.html","⚖","Family Code"]];if(["owner","admin"].includes(String(state.role||"").toLowerCase()))mobileItems.push(["pages/admin.html","⚙","Admin"]);mobile.innerHTML=mobileItems.map(x=>'<a href="'+href(x[0])+'"><span>'+x[1]+'</span>'+x[2]+'</a>').join("")}
 const top=$(".top-actions");if(top&&!$("#live-clock")){const c=document.createElement("span");c.className="status";c.id="live-clock";c.textContent="--:--";top.insertBefore(c,top.firstChild)}
 if(!$('link[rel="manifest"]')){const l=document.createElement("link");l.rel="manifest";l.href=inPages?"../manifest.webmanifest":"./manifest.webmanifest";document.head.append(l)}
 if("serviceWorker" in navigator)navigator.serviceWorker.register(inPages?"../sw.js":"./sw.js").catch(()=>{});
}
function initAmbient(){
 const tz="America/Los_Angeles",time=()=>new Intl.DateTimeFormat("en-US",{timeZone:tz,hour:"numeric",minute:"2-digit",second:"2-digit"}).format(new Date()),date=()=>new Intl.DateTimeFormat("en-US",{timeZone:tz,weekday:"long",month:"long",day:"numeric",year:"numeric"}).format(new Date());
 const tick=()=>{const t=time();$$("#live-clock,#clock-large").forEach(x=>x.textContent=t);if($("#today-date"))$("#today-date").textContent=date()};tick();setInterval(tick,1000);
 const box=$("#weather-summary");if(!box)return;
 const codes={0:"Clear sky",1:"Mainly clear",2:"Partly cloudy",3:"Overcast",45:"Fog",48:"Rime fog",51:"Light drizzle",53:"Drizzle",55:"Heavy drizzle",61:"Light rain",63:"Rain",65:"Heavy rain",71:"Light snow",73:"Snow",75:"Heavy snow",80:"Rain showers",81:"Rain showers",82:"Heavy showers",95:"Thunderstorms",96:"Thunderstorms",99:"Severe thunderstorms"};
 const details=$("#weather-details"),forecast=$("#weather-forecast");
 const retry=document.createElement("button");retry.type="button";retry.className="button small";retry.textContent="Refresh forecast";retry.style.marginTop="10px";if(details)details.after(retry);
 const load=async()=>{
  box.textContent="Loading Tacoma weather…";if(details)details.textContent="Connecting to the live forecast service…";
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const url="https://api.open-meteo.com/v1/forecast?latitude=47.2529&longitude=-122.4443&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=America%2FLos_Angeles&forecast_days=5";
   const response=await fetch(url,{signal:controller.signal,cache:"no-store"});if(!response.ok)throw new Error("Weather service returned "+response.status);
   const data=await response.json();if(!data.current||!Number.isFinite(data.current.temperature_2m))throw new Error("The forecast response was incomplete");
   const c=data.current;box.textContent=Math.round(c.temperature_2m)+"°F · "+(codes[c.weather_code]||"Current conditions");
   if(details)details.textContent="Feels like "+Math.round(c.apparent_temperature)+"°F · Humidity "+Math.round(c.relative_humidity_2m)+"% · Wind "+Math.round(c.wind_speed_10m)+" mph · Tacoma, Washington";
   if(forecast&&data.daily?.time)forecast.innerHTML=data.daily.time.map((d,i)=>'<div class="forecast-day"><strong>'+new Date(d+"T12:00:00").toLocaleDateString("en-US",{weekday:"short",timeZone:tz})+'</strong><span>'+Math.round(data.daily.temperature_2m_max[i])+"° / "+Math.round(data.daily.temperature_2m_min[i])+'°</span><span>Rain '+(data.daily.precipitation_probability_max[i]??0)+'%</span></div>').join("");
   retry.textContent="Refresh forecast";retry.disabled=false;
  }catch(error){box.textContent="Weather temporarily unavailable";if(details)details.textContent=(error.name==="AbortError"?"The forecast request timed out. ":"The live forecast could not be loaded. ")+"Your Pacific Time clock is still working. Try again.";retry.textContent="Try weather again";retry.disabled=false}
  finally{clearTimeout(timeout)}
 };
 retry.addEventListener("click",load);load();
}
document.addEventListener("DOMContentLoaded",()=>boot().catch(e=>toast(e.message||"Unable to start the family hub.",true)));
window.RiehleV2={client,state,setTheme,toast,refreshDashboard:loadDashboard};
})();