(() => {
"use strict";
const cfg=window.RIEHLE_HUB_CONFIG||{};
const client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey);
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const state={user:null,family:null,member:null,role:null,families:[],module:null};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const slug=v=>String(v||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,".").replace(/^\.|\.$/g,"");
function toast(msg,bad=false){const el=$("#toast");if(!el)return;el.textContent=msg;el.classList.remove("hidden","error");if(bad)el.classList.add("error");setTimeout(()=>el.classList.add("hidden"),4500)}
function themeInit(){const saved=localStorage.getItem("riehle-theme-v2")||"pnw";document.body.dataset.theme=saved==="tacoma"?"tacoma":"pnw";const sel=$("#theme-select");if(sel){sel.value=document.body.dataset.theme;sel.addEventListener("change",()=>setTheme(sel.value))}}
function setTheme(value){const v=value==="tacoma"?"tacoma":"pnw";document.body.dataset.theme=v;localStorage.setItem("riehle-theme-v2",v);const s=$("#theme-select");if(s)s.value=v}
function memberEmail(name){const x=slug(name);if(x.length<2||x.length>40)throw new Error("Enter the family login name shown in your invitation.");return x+"@members.riehle.invalid"}
function showError(el,msg){if(el){el.textContent=msg;el.classList.add("error")}}
async function boot(){
themeInit();
if($("#auth-form"))initAuth();
const {data:{user}}=await client.auth.getUser();state.user=user;
if(!user){if(document.body.dataset.protected==="true")location.href=(location.pathname.includes("/pages/")?"../index.html":"./index.html");return}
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
if(document.body.dataset.module)loadModulePage(document.body.dataset.module);
if($("#sign-out"))$("#sign-out").addEventListener("click",async()=>{await client.auth.signOut();location.href=(location.pathname.includes("/pages/")?"../index.html":"./index.html")});
if($("#create-family-form"))$("#create-family-form").addEventListener("submit",createFamily);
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
async function createInvite(e){e.preventDefault();if(!["owner","admin"].includes(state.role)){toast("Only family administrators can invite members.",true);return}try{const {data,error}=await client.rpc("create_family_invitation",{p_family_id:state.family.id,p_email:$("#invite-email").value.trim(),p_role:$("#invite-role").value});if(error)throw error;const url=location.origin+location.pathname.replace(/hub\.html$/,"index.html")+"#invite="+data;$("#invite-result").innerHTML='<p class="success">Invitation created. Send this private link to the relative:</p><input readonly value="'+esc(url)+'"><button class="button small" id="copy-invite">Copy invitation link</button>';$("#copy-invite").addEventListener("click",()=>navigator.clipboard.writeText(url));toast("Invitation created.")}catch(err){toast(err.message,true)}}
async function saveFamilyName(){if(!["owner","admin"].includes(state.role)){toast("Administrator access required.",true);return}const name=$("#family-name-edit").value.trim();if(!name)return;const {error}=await client.from("families").update({name}).eq("id",state.family.id);if(error)toast(error.message,true);else{toast("Family name updated.");$("#family-name").textContent=name}}
function renderFamilySwitcher(){const s=$("#family-switcher");s.innerHTML=state.families.map(x=>'<option value="'+esc(x.family.id)+'">'+esc(x.family.name)+'</option>').join("");s.value=state.family.id;s.addEventListener("change",()=>{localStorage.setItem("riehle-family-v2",s.value);location.reload()})}
async function loadDashboard(){
const queries=["family_members","family_events","family_goals","family_announcements","family_memories","family_chores"];
const results=await Promise.all(queries.map(t=>client.from(t).select("*",{count:"exact",head:true}).eq("family_id",state.family.id)));
const ids=["stat-members","stat-events","stat-goals","stat-news","stat-memories","stat-chores"];
results.forEach((r,i)=>{const el=$("#"+ids[i]);if(el)el.textContent=r.count??"—"});
const {data:news}=await client.from("family_announcements").select("id,title,body,priority,created_at").eq("family_id",state.family.id).order("created_at",{ascending:false}).limit(5);
const box=$("#recent-news");if(box)box.innerHTML=(news||[]).map(x=>'<article class="record"><div><strong>'+esc(x.title)+'</strong><p>'+esc(x.body)+'</p><span class="record-meta">'+esc(x.priority)+' · '+new Date(x.created_at).toLocaleDateString()+'</span></div></article>').join("")||'<div class="empty">No family announcements yet.</div>';
}
async function loadModulePage(moduleId){
const def=window.RIEHLE_MODULES?.[moduleId];if(!def)return;
state.module=def;
$("#page-title").textContent=def.title;$("#page-desc").textContent=def.description;
const area=$("#module-area");area.innerHTML="";
for(const feature of def.features){area.appendChild(await renderFeature(feature))}
}
function fieldHtml(f){const type=f.type||"text",req=f.required?"required":"",full=f.full?" full":"";let input="";
if(type==="textarea")input='<textarea name="'+f.name+'" '+req+' placeholder="'+esc(f.placeholder||"")+'"></textarea>';
else if(type==="select")input='<select name="'+f.name+'" '+req+'><option value="">Choose…</option>'+(f.options||[]).map(o=>'<option value="'+esc(o.value)+'">'+esc(o.label)+'</option>').join("")+'</select>';
else input='<input name="'+f.name+'" type="'+type+'" '+req+' '+(f.step?'step="'+f.step+'"':'')+' placeholder="'+esc(f.placeholder||"")+'">';
return '<div class="field'+full+'"><label>'+esc(f.label)+(f.required?' *':'')+'</label>'+input+'</div>'}
async function renderFeature(feature){
const card=document.createElement("section");card.className="card";
card.innerHTML='<div class="eyebrow">'+esc(feature.kicker||"FAMILY COLLECTION")+'</div><h2>'+esc(feature.title)+'</h2><p>'+esc(feature.description||"Add and manage family records.")+'</p>';
if(feature.readOnly){card.innerHTML+='<div class="notice">This collection is displayed using your existing family permissions.</div>';const readList=document.createElement("div");readList.className="record-list";readList.innerHTML='<div class="empty">Loading records…</div>';card.append(readList);const {data,error}=await client.from(feature.table).select("*").eq("family_id",state.family.id).limit(60);if(error){readList.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return card}readList.innerHTML=(data||[]).map(row=>{const heading=row.display_name||row.title||row.full_name||row.name||row.summary||row.activity_type||"Family record";const detail=[row.role,row.status,row.summary,row.description,row.body,row.activity_type].filter(Boolean).join(" · ");return '<article class="record"><div><strong>'+esc(heading)+'</strong><p>'+esc(detail)+'</p></div></article>'}).join("")||'<div class="empty">No records to display.</div>';return card}
const form=document.createElement("form");form.className="form-grid";
form.innerHTML=(feature.fields||[]).map(fieldHtml).join("")+'<div class="field full"><button class="button primary" type="submit">Save '+esc(feature.singular||"record")+'</button></div>';
const status=document.createElement("p");status.className="table-note";
const list=document.createElement("div");list.className="record-list";list.innerHTML='<div class="empty">Loading records…</div>';
card.append(form,status,list);
const refresh=async()=>{
const {data,error}=await client.from(feature.table).select("*").eq("family_id",state.family.id).order(feature.orderBy||"created_at",{ascending:false}).limit(50);
if(error){list.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';return}
const rows=data||[];list.innerHTML=rows.map(row=>{
const title=row[feature.titleField||"title"]||row.name||row.item_name||row.full_name||row.gift_idea||row.activity_type||"Family record";
const detail=(feature.summaryFields||["description","body","notes","story","details","destination","category","status"]).map(k=>row[k]).filter(Boolean).slice(0,2).join(" · ");
return '<article class="record"><div><strong>'+esc(title)+'</strong><p>'+esc(detail)+'</p><span class="record-meta">'+(row.created_at?new Date(row.created_at).toLocaleDateString():"Family record")+'</span></div><div class="record-actions">'+(feature.allowDelete!==false?'<button class="button small danger" type="button" data-delete="'+esc(row.id)+'">Delete</button>':"")+'</div></article>'
}).join("")||'<div class="empty">Nothing here yet. Add the first family record above.</div>';
list.querySelectorAll("[data-delete]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Delete this record? This cannot be undone."))return;const {error}=await client.from(feature.table).delete().eq("id",btn.dataset.delete).eq("family_id",state.family.id);if(error)toast(error.message,true);else{toast("Record deleted.");refresh()}}))
};
form.addEventListener("submit",async e=>{
e.preventDefault();const fd=new FormData(form);const values=Object.fromEntries(fd.entries());(feature.fields||[]).forEach(field=>{if(field.type==="checkbox")values[field.name]=fd.has(field.name);if(field.type==="datetime-local"&&values[field.name])values[field.name]=new Date(values[field.name]).toISOString();if(field.type==="number"&&values[field.name]!=="")values[field.name]=Number(values[field.name]);});const payload={family_id:state.family.id,...values};
const auto=feature.auto||{};Object.entries(auto).forEach(([k,v])=>{payload[k]=v==="USER_ID"?state.user.id:v==="MEMBER_ID"?state.member.id:v==="NOW"?new Date().toISOString():v});
if(feature.userField&&!payload[feature.userField])payload[feature.userField]=state.user.id;
if(feature.createdBy!==false&&!payload.created_by&&feature.table!=="family_members")payload.created_by=state.user.id;
if(feature.table==="family_member_profiles"){payload.user_id=state.user.id;delete payload.created_by}
for(const [k,v] of Object.entries(payload))if(v==="")delete payload[k];
const {error}=await client.from(feature.table).insert(payload);
if(error){status.textContent=error.message;status.className="table-note error";return}
form.reset();status.textContent="Saved successfully.";status.className="table-note success";toast(feature.singular?feature.singular+" saved.":"Saved.");refresh()
});
await refresh();return card
}
document.addEventListener("DOMContentLoaded",()=>boot().catch(e=>toast(e.message||"Unable to start the family hub.",true)));
window.RiehleV2={client,state,setTheme,toast};
})();