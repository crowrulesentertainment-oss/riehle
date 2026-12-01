(() => {
  "use strict";
  const cfg = window.RIEHLE_HUB_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const views = ["loading-view","auth-view","setup-view","dashboard-view"];
  let client = null, user = null, families = [], activeFamily = null, isSignup = false, loginMode = "manager", toastTimer, invitationFamilyId = null, deferredInstallPrompt = null, notificationPrefs = null, notificationTimer = null, pendingNameInvitation = null;

  const show = (id) => { views.forEach(v => $(v).classList.toggle("hidden", v !== id)); $("site-navigation")?.classList.toggle("hidden", id !== "dashboard-view"); };
  const message = (text, error = false) => {
    const el = $("global-message"); el.textContent = text; el.classList.remove("hidden");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add("hidden"), 4200);
  };
  const setConnection = (text, online = false) => {
    $("connection-status").textContent = text;
    $("connection-status").classList.toggle("online", online);
  };
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0,2).map(x => x[0]).join("").toUpperCase();
  const niceDate = (value) => new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",year:"numeric"}).format(new Date(value));
  const fail = (error) => { console.error(error); message(error?.message || "Something went wrong. Please try again.", true); };

  function initTheme() {
    const saved = localStorage.getItem("riehle-hub-theme");
    if (saved === "dark") document.body.classList.add("dark");
    $("theme-toggle").addEventListener("click", () => {
      document.body.classList.toggle("dark");
      localStorage.setItem("riehle-hub-theme", document.body.classList.contains("dark") ? "dark" : "light");
    });
  }
  function authMode(){
    isSignup=false;
    $("auth-title").textContent=loginMode==="manager"?"Manager sign in":"Family member sign in";
    $("auth-subtitle").textContent=loginMode==="manager"?"The main family manager uses their email address and password.":"Use the family name shown on your invitation and your password.";
    $("manager-login-fields").classList.toggle("hidden",loginMode!=="manager");
    $("member-login-fields").classList.toggle("hidden",loginMode!=="member");
    $("auth-email").required=loginMode==="manager";$("auth-member-name").required=loginMode==="member";
    $("auth-submit").textContent=loginMode==="manager"?"Manager sign in":"Family member sign in";
    $("auth-mode-toggle").textContent=loginMode==="manager"?"Sign in with your name":"Manager email sign in";
    $("auth-message").textContent="";
  }
  const memberLoginEmail=name=>{
    const login=String(name||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,".").replace(/^\.+|\.+$/g,"");
    if(login.length<2||login.length>40)throw new Error("Enter the family name assigned in your invitation.");
    return login+"@members.riehle.invalid";
  };
  async function prepareNameInvitation(){
    const hash=new URLSearchParams(location.hash.replace(/^#/,"")),token=hash.get("invite");if(!token)return;
    const {data,error}=await client.functions.invoke("family-member-setup",{body:{action:"preview",invite_token:token}});if(error)throw error;
    if(data?.error||!data?.ok)throw new Error(data?.error||"This family invitation is invalid, expired, revoked or already used.");
    pendingNameInvitation={token,login_name:data.login_name,display_name:data.display_name,family_name:data.family_name};
    $("invite-display-name").textContent=pendingNameInvitation.display_name;
    $("invite-family-name").textContent="You have been invited to join "+pendingNameInvitation.family_name+".";
    $("invite-login-name").textContent=pendingNameInvitation.display_name;
    $("auth-form").classList.add("hidden");$("auth-mode-switch").classList.add("hidden");
    $("invited-account-setup").classList.remove("hidden");
    $("auth-title").textContent="Your family invitation";$("auth-subtitle").textContent="Create your private family login to get started.";
  }
  async function loadFamilies() {
    const { data, error } = await client.from("family_members")
      .select("family_id,display_name,role,families(id,name,timezone)")
      .eq("user_id", user.id).eq("status","active");
    if (error) throw error;
    families = (data || []).map(row => ({...row.families, memberName:row.display_name, role:row.role})).filter(f => f?.id);
    return families;
  }
  async function openApp() {
    user = (await client.auth.getUser()).data.user;
    if (!user) { $("sign-out").classList.add("hidden"); show("auth-view"); return; }
    $("sign-out").classList.remove("hidden");
    $("account-email").textContent = user.email?.endsWith("@members.riehle.invalid") ? "Family member login" : (user.email || "Signed-in account");
    await handleInvitation();
    await loadFamilies();
    if (!families.length) { show("setup-view"); return; }
    activeFamily = families.find(f => f.id === invitationFamilyId) || families[0];
    renderFamilySwitcher();
    await loadDashboard();
    $("meal-date").value=localToday();
    await loadPhase2();
    $("journal-date").value=localToday();
    await loadPhase3();
    $("care-date").value=localToday(); $("wellness-date").value=localToday();
    await loadPhase4();
    await loadPhase3D(); await loadPhase3K(); await phase3mRefresh();
    await loadPhase5();
    await loadPhase6();
    await loadPhase7();
    await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); await loadPhase20(); await loadPhase21(); await loadPhase22(); await loadPhase23(); await loadPhase25(); await loadPhase26(); await loadPhase27(); await loadPhase28();
    show("dashboard-view");
  }
  async function handleInvitation() {
    const hash=new URLSearchParams(location.hash.replace(/^#/,""));
    const token=hash.get("invite");
    if(!token)return;
    const {data,error}=await client.rpc("accept_family_invitation",{p_token:token});
    if(error)throw error;
    invitationFamilyId=data;
    history.replaceState(null,"",location.pathname+location.search);
    message("Your invitation was accepted. Welcome to the family!");
  }
  function renderFamilySwitcher() {
    const wrap = $("family-switcher-wrap"), select = $("family-switcher");
    wrap.classList.toggle("hidden", families.length < 2);
    select.innerHTML = families.map(f => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}</option>`).join("");
    select.value = activeFamily?.id || "";
    select.onchange = async () => {
      activeFamily = families.find(f => f.id === select.value);
      await loadDashboard();
      $("meal-date").value=localToday();
      await loadPhase2();
      $("journal-date").value=localToday();
      await loadPhase3();
      $("care-date").value=localToday(); $("wellness-date").value=localToday();
      await loadPhase4();
      await loadPhase3D(); await loadPhase3K();
      await loadPhase5();
      await loadPhase6();
      await loadPhase7();
      await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); await loadPhase20(); await loadPhase21(); await loadPhase22(); await loadPhase23(); await loadPhase25(); await loadPhase26(); await loadPhase27(); await loadPhase28();
    };
  }
  async function loadDashboard() {
    if (!activeFamily) return;
    $("family-heading").textContent = activeFamily.name;
    $("member-greeting").textContent = `Welcome, ${activeFamily.memberName}. Here’s what’s happening in your family space.`;
    const [members, announcements, invitations] = await Promise.all([
      client.from("family_members").select("display_name,role,status,joined_at").eq("family_id",activeFamily.id).eq("status","active").order("joined_at"),
      client.from("family_announcements").select("id,title,body,priority,created_at,created_by").eq("family_id",activeFamily.id).order("created_at",{ascending:false}).limit(8),
      activeFamily.role==="owner" ? client.from("family_invitations").select("id,display_name,login_name,role,expires_at,accepted_at,revoked_at,created_at").eq("family_id",activeFamily.id).order("created_at",{ascending:false}).limit(10) : Promise.resolve({data:[],error:null})
    ]);
    for (const result of [members,announcements,invitations]) if (result.error) throw result.error;
    $("member-count").textContent = members.data.length;
    $("announcement-count").textContent = announcements.data.length;
    $("pending-invites").textContent = invitations.data.filter(x=>!x.accepted_at&&!x.revoked_at&&new Date(x.expires_at)>new Date()).length;
    $("member-list").innerHTML = members.data.map(m=>`<div class="member-row"><div class="avatar">${escapeHtml(initials(m.display_name))}</div><div class="member-info"><strong>${escapeHtml(m.display_name)}</strong><small>Joined ${niceDate(m.joined_at)}</small></div><span class="role-tag">${escapeHtml(m.role)}</span></div>`).join("") || '<p class="muted">No members yet.</p>';
    $("announcement-list").innerHTML = announcements.data.map(a=>`<div class="announcement-item"><span class="priority ${a.priority==="urgent"?"urgent":""}">${escapeHtml(a.priority)}</span><h3>${escapeHtml(a.title)}</h3><p>${escapeHtml(a.body)}</p><span class="meta">${niceDate(a.created_at)}</span></div>`).join("") || '<p class="muted">No announcements yet. Share the first family update.</p>';
    $("invitation-list").innerHTML = invitations.data.map(i=>`<div class="invite-row"><div class="member-info"><strong>${escapeHtml(i.display_name||i.login_name||"Family invitation")}</strong><small>${i.accepted_at?"Accepted":i.revoked_at?"Revoked":new Date(i.expires_at)<new Date()?"Expired":"Awaiting response"} · ${escapeHtml(i.role)}</small></div></div>`).join("");
    const canAdmin=activeFamily.role==="owner";
    $("family-invitations").classList.toggle("hidden",!canAdmin);
    $("announcement-form").classList.toggle("hidden",!["owner","admin","adult"].includes(activeFamily.role));
  }



  let phase13Notified = new Set();
  function phase13PermissionLabel(){
    const status=$("notification-permission-status");
    if(!("Notification" in window)){status.textContent="This browser does not support notifications.";return;}
    status.textContent="Browser permission: "+Notification.permission+".";
  }
  async function loadPhase13(){
    if(!activeFamily||!user)return;
    const {data,error}=await client.from("family_member_notification_preferences").select("*").eq("family_id",activeFamily.id).eq("user_id",user.id).maybeSingle();
    if(error)throw error;
    notificationPrefs=data||{browser_notifications:false,reminders_enabled:true,calendar_alerts:true,chore_due_alerts:true,care_task_alerts:true,announcements:true,lead_minutes:15,quiet_hours_start:null,quiet_hours_end:null};
    const p=notificationPrefs;
    $("notify-reminders").checked=p.reminders_enabled!==false;
    $("notify-calendar").checked=p.calendar_alerts!==false;
    $("notify-chores").checked=p.chore_due_alerts!==false;
    $("notify-care").checked=p.care_task_alerts!==false;
    $("notify-announcements").checked=p.announcements!==false;
    $("notify-lead").value=String(p.lead_minutes??15);
    $("notify-quiet-start").value=p.quiet_hours_start?.slice(0,5)||"";
    $("notify-quiet-end").value=p.quiet_hours_end?.slice(0,5)||"";
    phase13PermissionLabel();
    if(notificationTimer)clearInterval(notificationTimer);
    notificationTimer=setInterval(()=>phase13CheckAlerts().catch(console.error),60000);
    phase13CheckAlerts().catch(console.error);
  }
  function phase13QuietNow(){
    const start=notificationPrefs?.quiet_hours_start,end=notificationPrefs?.quiet_hours_end;
    if(!start||!end)return false;
    const now=new Date(),minutes=now.getHours()*60+now.getMinutes();
    const toMin=s=>{const [h,m]=s.split(":").map(Number);return h*60+m;};
    const a=toMin(start),b=toMin(end);
    return a<=b?minutes>=a&&minutes<b:minutes>=a||minutes<b;
  }
  async function phase13Notify(title,body,key){
    if(!notificationPrefs?.browser_notifications||!("Notification" in window)||Notification.permission!=="granted"||phase13QuietNow()||phase13Notified.has(key))return;
    phase13Notified.add(key);
    try{if("serviceWorker" in navigator){const reg=await navigator.serviceWorker.ready;await reg.showNotification(title,{body,icon:"icons/family-hub-192.png",badge:"icons/family-hub-192.png",tag:key,data:{url:"./"}});}else new Notification(title,{body});}catch(e){console.warn("Notification unavailable",e);}
  }
  async function phase13CheckAlerts(){
    if(!activeFamily||!user||!notificationPrefs?.browser_notifications||!document.hidden&&document.visibilityState==="prerender")return;
    const lead=(notificationPrefs.lead_minutes||0)*60000,now=Date.now(),until=new Date(now+Math.max(lead,60000)).toISOString(),since=new Date(now-60000).toISOString();
    const tasks=[];
    if(notificationPrefs.reminders_enabled!==false){
      const q=await client.from("family_smart_reminders").select("id,title,remind_at,recipient_user_id").eq("family_id",activeFamily.id).is("completed_at",null).gte("remind_at",since).lte("remind_at",until).or("recipient_user_id.is.null,recipient_user_id.eq."+user.id).limit(30);
      if(q.error)throw q.error;q.data.forEach(x=>tasks.push({id:"reminder-"+x.id,title:"Family reminder",body:x.title}));
    }
    if(notificationPrefs.calendar_alerts!==false){
      const q=await client.from("family_events").select("id,title,starts_at").eq("family_id",activeFamily.id).gte("starts_at",since).lte("starts_at",until).limit(30);
      if(q.error)throw q.error;q.data.forEach(x=>tasks.push({id:"event-"+x.id,title:"Family calendar",body:x.title}));
    }
    for(const item of tasks)await phase13Notify(item.title,item.body,item.id);
  }
  $("notification-preferences-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try{
      const start=$("notify-quiet-start").value||null,end=$("notify-quiet-end").value||null;
      if(Boolean(start)!==Boolean(end))throw new Error("Set both quiet-hours times, or leave both blank.");
      const payload={family_id:activeFamily.id,user_id:user.id, browser_notifications:notificationPrefs?.browser_notifications===true,reminders_enabled:$("notify-reminders").checked,calendar_alerts:$("notify-calendar").checked,chore_due_alerts:$("notify-chores").checked,care_task_alerts:$("notify-care").checked,announcements:$("notify-announcements").checked,lead_minutes:Number($("notify-lead").value),quiet_hours_start:start,quiet_hours_end:end,updated_at:new Date().toISOString()};
      const {error}=await client.from("family_member_notification_preferences").upsert(payload,{onConflict:"family_id,user_id"});if(error)throw error;
      notificationPrefs=payload;message("Notification preferences saved.");
    }catch(err){fail(err);}
  });
  $("enable-browser-notifications").addEventListener("click",async()=>{
    try{
      if(!("Notification" in window))throw new Error("This browser does not support notifications.");
      const permission=await Notification.requestPermission();
      if(permission!=="granted")throw new Error("Browser notifications were not enabled. Check your browser's site permissions.");
      const payload={family_id:activeFamily.id,user_id:user.id,browser_notifications:true,reminders_enabled:notificationPrefs?.reminders_enabled!==false,calendar_alerts:notificationPrefs?.calendar_alerts!==false,chore_due_alerts:notificationPrefs?.chore_due_alerts!==false,care_task_alerts:notificationPrefs?.care_task_alerts!==false,announcements:notificationPrefs?.announcements!==false,lead_minutes:notificationPrefs?.lead_minutes??15,quiet_hours_start:notificationPrefs?.quiet_hours_start||null,quiet_hours_end:notificationPrefs?.quiet_hours_end||null,updated_at:new Date().toISOString()};
      const {error}=await client.from("family_member_notification_preferences").upsert(payload,{onConflict:"family_id,user_id"});if(error)throw error;notificationPrefs=payload;phase13PermissionLabel();message("Browser notifications enabled for this family space.");phase13CheckAlerts();
    }catch(err){fail(err);}
  });
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstallPrompt=e;$("install-app").disabled=false;});
  $("install-app").addEventListener("click",async()=>{
    if(!deferredInstallPrompt)return;
    deferredInstallPrompt.prompt();await deferredInstallPrompt.userChoice;deferredInstallPrompt=null;$("install-app").disabled=true;
  });
  window.addEventListener("appinstalled",()=>{message("Family Hub installed.");$("install-app").disabled=true;});
  if("serviceWorker" in navigator && /^https?:$/.test(location.protocol))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.error));
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")phase13CheckAlerts().catch(console.error);});

  const phase12DefaultWidgets={tasks:true,goals:true,agenda:true,reminders:true,notifications:true,activity:true};
  const phase12DefaultShortcuts=["#chores-section","#calendar-section","#goals-section","#meals-section"];
  let phase12Preferences=null;
  const phase12Targets={tasks:"my-chore-count",goals:"my-goal-count",agenda:"my-agenda",reminders:"my-reminders",notifications:"my-notifications",activity:"family-activity-feed"};
  function applyPhase12Preferences(){
    const p=phase12Preferences||{};
    document.body.classList.remove("theme-sage","theme-rose","theme-midnight","density-compact");
    if(p.theme&&p.theme!=="classic")document.body.classList.add("theme-"+p.theme);
    if(p.dashboard_density==="compact")document.body.classList.add("density-compact");
    Object.entries(phase12Targets).forEach(([key,id])=>{
      const el=$(id); if(!el)return;
      const target=key==="tasks"||key==="goals"?el.closest(".personal-stat"):el.closest(".household-panel");
      if(target)target.classList.toggle("hidden",p.widgets?.[key]===false);
    });
    const shortcuts=Array.isArray(p.shortcuts)?p.shortcuts:phase12DefaultShortcuts;
    $("personal-shortcuts").innerHTML=shortcuts.map(href=>{
      const link=document.querySelector('.module-link[href="'+href+'"], a[href="'+href+'"]');
      return link?'<a class="button button-quiet" href="'+href+'">'+escapeHtml(link.querySelector("h3")?.textContent||link.textContent.trim())+'</a>':"";
    }).join("");
  }
  async function loadPhase12(){
    if(!activeFamily||!user)return;
    const {data,error}=await client.from("family_member_preferences").select("display_name,avatar_url,theme,dashboard_density,widgets,shortcuts").eq("family_id",activeFamily.id).eq("user_id",user.id).maybeSingle();
    if(error)throw error;
    phase12Preferences=data||{display_name:activeFamily.memberName,avatar_url:"",theme:"classic",dashboard_density:"comfortable",widgets:phase12DefaultWidgets,shortcuts:phase12DefaultShortcuts};
    const p=phase12Preferences;
    $("pref-display-name").value=p.display_name||activeFamily.memberName||"";
    $("pref-avatar-url").value=p.avatar_url||"";
    $("pref-theme").value=p.theme||"classic";
    $("pref-density").value=p.dashboard_density||"comfortable";
    document.querySelectorAll("[data-pref-widget]").forEach(el=>el.checked=(p.widgets||phase12DefaultWidgets)[el.dataset.prefWidget]!==false);
    document.querySelectorAll("[data-pref-shortcut]").forEach(el=>el.checked=(p.shortcuts||phase12DefaultShortcuts).includes(el.dataset.prefShortcut));
    applyPhase12Preferences();
    const avatar=$("profile-avatar-preview");
    if(avatar)avatar.src=p.avatar_url||"";
  }
  $("personalization-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try{
      const widgets={};document.querySelectorAll("[data-pref-widget]").forEach(el=>widgets[el.dataset.prefWidget]=el.checked);
      const shortcuts=[...document.querySelectorAll("[data-pref-shortcut]:checked")].map(el=>el.dataset.prefShortcut);
      if(shortcuts.length>6)throw new Error("Choose no more than six shortcuts.");
      const payload={family_id:activeFamily.id,user_id:user.id,display_name:$("pref-display-name").value.trim()||activeFamily.memberName,avatar_url:$("pref-avatar-url").value.trim(),theme:$("pref-theme").value,dashboard_density:$("pref-density").value,widgets,shortcuts,updated_at:new Date().toISOString()};
      const {error}=await client.from("family_member_preferences").upsert(payload,{onConflict:"family_id,user_id"});
      if(error)throw error;
      phase12Preferences=payload;applyPhase12Preferences();
      $("member-greeting").textContent="Welcome, "+payload.display_name+". Here’s what’s happening in your family space.";
      message("Your personal family space has been updated.");
    }catch(err){fail(err);}
  });

  const localToday = () => { const d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
  const familyMembersCache = [];
  async function loadPhase2() {
    if (!activeFamily) return;
    const fid=activeFamily.id;
    const [members,chores,completions,meals,groceries]=await Promise.all([
      client.from("family_members").select("user_id,display_name,role,status").eq("family_id",fid).eq("status","active").order("display_name"),
      client.from("family_chores").select("id,title,description,category,assigned_to,recurrence,due_date,points,created_by").eq("family_id",fid).eq("is_active",true).order("due_date",{ascending:true}),
      client.from("family_chore_completions").select("id,chore_id,completion_date,completed_by,note,created_at,family_chores(title)").eq("family_id",fid).order("created_at",{ascending:false}),
      client.from("family_meal_plans").select("id,plan_date,meal_type,title,notes,recipe_url").eq("family_id",fid).gte("plan_date",localToday()).order("plan_date").order("meal_type").limit(30),
      client.from("family_grocery_items").select("id,item_name,quantity,category,list_name,is_checked,created_at").eq("family_id",fid).order("is_checked").order("category").order("item_name")
    ]);
    for (const r of [members,chores,completions,meals,groceries]) if(r.error) throw r.error;
    familyMembersCache.splice(0,familyMembersCache.length,...members.data);
    $("chore-assignee").innerHTML='<option value="">Anyone in the family</option>'+members.data.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    const canManage=["owner","admin","adult"].includes(activeFamily.role);
    $("chore-form").classList.toggle("hidden",!canManage);
    $("meal-form").classList.remove("hidden");
    $("grocery-form").classList.remove("hidden");
    const latestCompletion=new Map();
    completions.data.forEach(c=>{if(!latestCompletion.has(c.chore_id))latestCompletion.set(c.chore_id,c.completion_date);});
    const todayDate=new Date(localToday()+"T00:00:00Z");
    const openChores=chores.data.filter(c=>{
      const last=latestCompletion.get(c.id);
      if(!last)return true;
      if(c.recurrence==="one_time")return false;
      if(c.recurrence==="daily")return last!==localToday();
      const lastDate=new Date(last+"T00:00:00Z");
      if(c.recurrence==="weekly")return Math.floor((todayDate-lastDate)/86400000)>=7;
      if(c.recurrence==="monthly")return last.slice(0,7)!==localToday().slice(0,7);
      return true;
    });
    $("chore-open-count").textContent=openChores.length+" open";
    const weekStart=new Date();weekStart.setHours(0,0,0,0);weekStart.setDate(weekStart.getDate()-((weekStart.getDay()+6)%7));
    const weekKey=weekStart.getFullYear()+"-"+String(weekStart.getMonth()+1).padStart(2,"0")+"-"+String(weekStart.getDate()).padStart(2,"0");
    const completedThisWeek=completions.data.filter(c=>c.completion_date>=weekKey).length;
    let householdSummary=$("phase2-household-summary");
    if(!householdSummary){householdSummary=document.createElement("div");householdSummary.id="phase2-household-summary";householdSummary.className="phase2-household-summary";$("chores-section").insertBefore(householdSummary,$("chore-form"));}
    const myOpen=openChores.filter(c=>c.assigned_to===user.id).length;
    householdSummary.innerHTML='<article><span>OPEN TASKS</span><strong>'+openChores.length+'</strong><small>'+myOpen+' assigned to you</small></article><article><span>COMPLETED THIS WEEK</span><strong>'+completedThisWeek+'</strong><small>Shared household progress</small></article><article><span>MEALS PLANNED</span><strong>'+meals.data.length+'</strong><small>Upcoming meal entries</small></article><article><span>SHOPPING TO BUY</span><strong>'+groceries.data.filter(g=>!g.is_checked).length+'</strong><small>Items remaining</small></article>';
    $("chore-list").innerHTML=openChores.map(c=>{
      const assigned=members.data.find(m=>m.user_id===c.assigned_to);
      const isAssigned=c.assigned_to===user.id;
      const canComplete=!c.assigned_to||isAssigned||canManage;
      return '<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(c.title)+'</strong><small>'+escapeHtml(c.category)+' · '+escapeHtml(c.recurrence.replace("_"," "))+(assigned?' · '+escapeHtml(assigned.display_name):' · Family task')+(c.due_date?' · Due '+escapeHtml(c.due_date):'')+'</small>'+(c.description?'<p>'+escapeHtml(c.description)+'</p>':'')+'</div>'+(canComplete?'<button type="button" class="button button-quiet small-button" data-complete-chore="'+escapeHtml(c.id)+'">Complete</button>':'<span class="meta">Assigned</span>')+'</div>';
    }).join("")||'<p class="muted">No chores yet. Add the first household task.</p>';
    $("chore-history").innerHTML=completions.data.slice(0,8).map(c=>'<div class="history-item"><span>✓</span><div><strong>'+escapeHtml(c.family_chores?.title||"Chore completed")+'</strong><small>'+escapeHtml(members.data.find(m=>m.user_id===c.completed_by)?.display_name||"Family member")+' · '+escapeHtml(c.completion_date)+'</small></div></div>').join("")||'<p class="muted">Completed chores will appear here.</p>';
    const mealsByDate=new Map();meals.data.forEach(m=>{if(!mealsByDate.has(m.plan_date))mealsByDate.set(m.plan_date,[]);mealsByDate.get(m.plan_date).push(m);});
    $("meal-list").innerHTML=[...mealsByDate.entries()].map(([day,items])=>'<section class="phase2-meal-day"><div class="phase2-meal-date"><strong>'+escapeHtml(new Date(day+"T12:00:00").toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"}))+'</strong><span>'+items.length+' planned</span></div>'+items.map(m=>'<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(m.title)+'</strong><small>'+escapeHtml(m.meal_type)+' · '+escapeHtml(m.plan_date)+'</small>'+(m.notes?'<p>'+escapeHtml(m.notes)+'</p>':'')+(m.recipe_url?'<a href="'+escapeHtml(m.recipe_url)+'" target="_blank" rel="noopener">Open recipe ↗</a>':'')+'</div><button type="button" class="text-button small-button" data-delete-meal="'+escapeHtml(m.id)+'">Remove</button></div>').join("")+'</section>').join("")||'<p class="muted">No upcoming meals planned. Add one above.</p>';
    const unchecked=groceries.data.filter(g=>!g.is_checked), checked=groceries.data.filter(g=>g.is_checked);
    $("grocery-count").textContent=unchecked.length+" to buy · "+checked.length+" checked";
    $("grocery-list").innerHTML=unchecked.map(g=>'<div class="grocery-item"><label class="grocery-check"><input type="checkbox" data-check-grocery="'+escapeHtml(g.id)+'"><span><strong>'+escapeHtml(g.item_name)+'</strong><small>'+escapeHtml(g.quantity)+' · '+escapeHtml(g.category)+' · '+escapeHtml(g.list_name)+'</small></span></label><button type="button" class="text-button small-button" data-delete-grocery="'+escapeHtml(g.id)+'">×</button></div>').join("")+(checked.length?'<details class="checked-items"><summary>Already in the cart ('+checked.length+')</summary>'+checked.map(g=>'<div class="grocery-item checked"><label class="grocery-check"><input type="checkbox" checked data-uncheck-grocery="'+escapeHtml(g.id)+'"><span><strong>'+escapeHtml(g.item_name)+'</strong><small>'+escapeHtml(g.quantity)+' · '+escapeHtml(g.category)+'</small></span></label><button type="button" class="text-button small-button" data-delete-grocery="'+escapeHtml(g.id)+'">×</button></div>').join("")+'</details>':'')||'<p class="muted">Your shopping list is empty.</p>';
  }
  $("chore-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try {
      const payload={family_id:activeFamily.id,title:$("chore-title").value.trim(),description:$("chore-description").value.trim(),category:$("chore-category").value,assigned_to:$("chore-assignee").value||null,recurrence:$("chore-recurrence").value,due_date:$("chore-due").value||null,created_by:user.id};
      const {error}=await client.from("family_chores").insert(payload); if(error) throw error;
      e.target.reset(); $("chore-due").value=""; await loadPhase2(); message("Chore added to the family list.");
    } catch(err){fail(err);}
  });
  $("meal-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try {
      const notes=$("meal-notes").value.trim();
      const urlMatch=notes.match(/^https?:\/\//i);
      const payload={family_id:activeFamily.id,plan_date:$("meal-date").value,meal_type:$("meal-type").value,title:$("meal-title").value.trim(),notes:urlMatch?"":notes,recipe_url:urlMatch?notes:null,created_by:user.id};
      const {error}=await client.from("family_meal_plans").insert(payload); if(error) throw error;
      e.target.reset(); $("meal-date").value=localToday(); $("meal-type").value="dinner"; await loadPhase2(); message("Meal added to the family plan.");
    } catch(err){fail(err);}
  });
  $("grocery-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try {
      const {error}=await client.from("family_grocery_items").insert({family_id:activeFamily.id,item_name:$("grocery-name").value.trim(),quantity:$("grocery-quantity").value.trim()||"1",category:$("grocery-category").value,list_name:$("grocery-list-name").value.trim()||"Family shopping",added_by:user.id});
      if(error) throw error; const listName=$("grocery-list-name").value; e.target.reset(); $("grocery-quantity").value="1"; $("grocery-list-name").value=listName||"Family shopping"; await loadPhase2(); message("Item added to the shared shopping list.");
    } catch(err){fail(err);}
  });
  document.addEventListener("click",async e=>{
    const complete=e.target.closest("[data-complete-chore]");
    const deleteMeal=e.target.closest("[data-delete-meal]");
    const deleteGrocery=e.target.closest("[data-delete-grocery]");
    if(complete){
      try{const {error}=await client.from("family_chore_completions").insert({family_id:activeFamily.id,chore_id:complete.dataset.completeChore,completed_by:user.id,completion_date:localToday()});if(error)throw error;await loadPhase2();message("Chore marked complete. Great work!");}catch(err){fail(err);}
    }
    if(deleteMeal){
      try{const {error}=await client.from("family_meal_plans").delete().eq("id",deleteMeal.dataset.deleteMeal).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase2();message("Meal removed.");}catch(err){fail(err);}
    }
    if(deleteGrocery){
      try{const {error}=await client.from("family_grocery_items").delete().eq("id",deleteGrocery.dataset.deleteGrocery).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase2();message("Shopping item removed.");}catch(err){fail(err);}
    }
  });
  document.addEventListener("change",async e=>{
    const checked=e.target.closest("[data-check-grocery]");
    const unchecked=e.target.closest("[data-uncheck-grocery]");
    const id=checked?.dataset.checkGrocery||unchecked?.dataset.uncheckGrocery;
    if(!id)return;
    try{const isChecked=!!checked;const {error}=await client.from("family_grocery_items").update({is_checked:isChecked,checked_by:isChecked?user.id:null,checked_at:isChecked?new Date().toISOString():null}).eq("id",id).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase2();}catch(err){fail(err);}
  });


  let phase3CalendarView="month", phase3CalendarDate=new Date();
  const phase3DateKey=d=>{const x=new Date(d);return x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0");};
  const phase3StartOfWeek=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()-((x.getDay()+6)%7));return x;};
  const phase3Countdown=iso=>{const now=new Date(),target=new Date(iso);const a=new Date(now.getFullYear(),now.getMonth(),now.getDate()),b=new Date(target.getFullYear(),target.getMonth(),target.getDate());const days=Math.round((b-a)/86400000);return days<0?"Past event":days===0?"Today":days===1?"Tomorrow":"In "+days+" days";};
  function phase3RenderCalendar(events){
    const section=$("calendar-section");if(!section)return;
    let shell=$("phase3-calendar-view");
    if(!shell){shell=document.createElement("div");shell.id="phase3-calendar-view";shell.className="phase3-calendar-shell";const list=$("event-list");list.parentNode.insertBefore(shell,list);}
    const date=new Date(phase3CalendarDate),year=date.getFullYear(),month=date.getMonth();
    const rangeStart=phase3CalendarView==="month"?new Date(year,month,1):phase3CalendarView==="week"?phase3StartOfWeek(date):new Date(year,month,date.getDate());
    const rangeEnd=phase3CalendarView==="month"?new Date(year,month+1,0):phase3CalendarView==="week"?new Date(rangeStart.getFullYear(),rangeStart.getMonth(),rangeStart.getDate()+6):new Date(year,month,date.getDate());
    const days=[];for(let d=new Date(rangeStart);d<=rangeEnd;d.setDate(d.getDate()+1))days.push(new Date(d));
    if(phase3CalendarView==="month"){const start=phase3StartOfWeek(rangeStart);days.length=0;for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);days.push(d);}}
    const eventsByDay=new Map();events.forEach(ev=>{const key=phase3DateKey(ev.starts_at);if(!eventsByDay.has(key))eventsByDay.set(key,[]);eventsByDay.get(key).push(ev);});
    const heading=phase3CalendarView==="month"?date.toLocaleDateString(undefined,{month:"long",year:"numeric"}):phase3CalendarView==="week"?(rangeStart.toLocaleDateString(undefined,{month:"short",day:"numeric"})+" – "+rangeEnd.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})):date.toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric",year:"numeric"});
    const chips=d=>(eventsByDay.get(phase3DateKey(d))||[]).slice(0,3).map(ev=>'<span class="phase3-event-chip type-'+escapeHtml(ev.event_type||"family")+'">'+escapeHtml(ev.title)+'</span>').join("");
    let grid="";
    if(phase3CalendarView==="month")grid='<div class="phase3-calendar-grid phase3-month-grid">'+["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d=>'<div class="phase3-weekday">'+d+'</div>').join("")+days.map(d=>'<button type="button" class="phase3-calendar-day '+(d.getMonth()!==month?"outside":"")+' '+(phase3DateKey(d)===phase3DateKey(new Date())?"today":"")+'" data-calendar-date="'+phase3DateKey(d)+'"><span class="phase3-day-number">'+d.getDate()+'</span>'+chips(d)+'</button>').join("")+'</div>';
    else if(phase3CalendarView==="week")grid='<div class="phase3-calendar-grid phase3-week-grid">'+days.map(d=>'<button type="button" class="phase3-calendar-day '+(phase3DateKey(d)===phase3DateKey(new Date())?"today":"")+'" data-calendar-date="'+phase3DateKey(d)+'"><span class="phase3-day-number">'+d.toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"})+'</span>'+chips(d)+'</button>').join("")+'</div>';
    else grid='<div class="phase3-day-agenda">'+((eventsByDay.get(phase3DateKey(date))||[]).map(ev=>'<article class="phase3-day-event type-'+escapeHtml(ev.event_type||"family")+'"><strong>'+escapeHtml(ev.title)+'</strong><span>'+escapeHtml(new Date(ev.starts_at).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}))+' · '+escapeHtml(ev.event_type)+' · '+escapeHtml(phase3Countdown(ev.starts_at))+'</span></article>').join("")||'<p class="muted">Nothing scheduled for this day.</p>')+'</div>';
    shell.innerHTML='<div class="phase3-calendar-toolbar"><div class="phase3-calendar-heading"><strong>'+escapeHtml(heading)+'</strong><span>'+events.length+' scheduled</span></div><div class="phase3-calendar-actions"><button type="button" data-calendar-shift="-1">‹</button><button type="button" data-calendar-today>Today</button><button type="button" data-calendar-shift="1">›</button></div><div class="phase3-calendar-views">'+["month","week","day"].map(v=>'<button type="button" data-calendar-view="'+v+'" class="'+(phase3CalendarView===v?"active":"")+'">'+v[0].toUpperCase()+v.slice(1)+'</button>').join("")+'</div></div>'+grid;
    shell.querySelectorAll("[data-calendar-view]").forEach(b=>b.addEventListener("click",()=>{phase3CalendarView=b.dataset.calendarView;phase3RenderCalendar(events);}));
    shell.querySelectorAll("[data-calendar-date]").forEach(b=>b.addEventListener("click",()=>{phase3CalendarDate=new Date(b.dataset.calendarDate+"T12:00:00");phase3CalendarView="day";phase3RenderCalendar(events);}));
    shell.querySelectorAll("[data-calendar-shift]").forEach(b=>b.addEventListener("click",()=>{const step=Number(b.dataset.calendarShift);if(phase3CalendarView==="month")phase3CalendarDate.setMonth(phase3CalendarDate.getMonth()+step);else phase3CalendarDate.setDate(phase3CalendarDate.getDate()+step*(phase3CalendarView==="week"?7:1));phase3RenderCalendar(events);}));
    shell.querySelector("[data-calendar-today]")?.addEventListener("click",()=>{phase3CalendarDate=new Date();phase3RenderCalendar(events);});
  }
  let phase3ProfileCache=[],phase3RelationshipCache=[];
  function phase3RenderMemberProfiles(members,memberDates=[]){
    const root=$("phase8-member-directory");if(!root)return;
    root.innerHTML=members.map(m=>{const p=phase3ProfileCache.find(x=>x.user_id===m.user_id)||{};return '<button type="button" class="phase8-member phase3-member-card" data-member-profile="'+escapeHtml(m.user_id)+'">'+(p.photo_url?'<img class="phase3-member-photo" src="'+escapeHtml(p.photo_url)+'" alt="">':'<span class="avatar">'+escapeHtml(initials(m.display_name))+'</span>')+'<span class="phase3-member-copy"><strong>'+escapeHtml(m.display_name)+'</strong><small>'+escapeHtml(m.role)+'</small></span><span class="phase3-profile-open">View profile ↗</span></button>';}).join("")||'<p class="phase8-muted">No active family members.</p>';
    let dialog=$("phase3-member-dialog");if(!dialog){dialog=document.createElement("dialog");dialog.id="phase3-member-dialog";dialog.className="phase3-member-dialog";document.body.appendChild(dialog);}
    let tree=document.getElementById("phase3-family-tree");if(!tree){tree=document.createElement("section");tree.id="phase3-family-tree";tree.className="phase3-family-tree";root.insertAdjacentElement("afterend",tree);}
    tree.innerHTML='<div class="eyebrow">FAMILY CONNECTIONS</div><h3>Our family tree</h3><div class="phase3-tree-grid">'+members.map(m=>{const links=phase3RelationshipCache.filter(r=>r.person_user_id===m.user_id||r.related_user_id===m.user_id).map(r=>{const other=members.find(x=>x.user_id===(r.person_user_id===m.user_id?r.related_user_id:r.person_user_id));return other?other.display_name+" · "+r.relationship_type.replaceAll("_"," "):"";}).filter(Boolean);return '<article class="phase3-tree-person"><strong>'+escapeHtml(m.display_name)+'</strong><small>'+escapeHtml(links.join(" · ")||"Connections not added")+"</small></article>";}).join("")+'</div>';
    root.querySelectorAll("[data-member-profile]").forEach(card=>card.addEventListener("click",()=>{
      const m=members.find(x=>x.user_id===card.dataset.memberProfile);if(!m)return;phase3SelectedMember=m.user_id;
      const birthday=memberDates.filter(x=>x.member_id===m.user_id&&x.event_type==="birthday").sort((a,b)=>a.event_date.localeCompare(b.event_date))[0]||(m.birthday?{event_date:m.birthday,repeats_yearly:true}:null);
      let birthdayLabel="";
      if(birthday){const today=new Date(),birth=new Date(birthday.event_date+"T12:00:00");if(birthday.repeats_yearly){const next=new Date(today.getFullYear(),birth.getMonth(),birth.getDate());if(next<new Date(today.getFullYear(),today.getMonth(),today.getDate()))next.setFullYear(next.getFullYear()+1);birthdayLabel=next.toLocaleDateString(undefined,{month:"long",day:"numeric"})+" · yearly · "+phase3Countdown(next.toISOString());}else birthdayLabel=birth.toLocaleDateString(undefined,{month:"long",day:"numeric",year:"numeric"});}
      const profile=phase3ProfileCache.find(x=>x.user_id===m.user_id)||{},rels=phase3RelationshipCache.filter(x=>x.person_user_id===m.user_id||x.related_user_id===m.user_id).map(x=>{const other=members.find(y=>y.user_id===(x.person_user_id===m.user_id?x.related_user_id:x.person_user_id));return other?other.display_name+" · "+x.relationship_type.replaceAll("_"," "):"";}).filter(Boolean);
      dialog.innerHTML='<button type="button" class="phase3-dialog-close" aria-label="Close profile">×</button>'+(profile.photo_url?'<img class="phase3-profile-avatar-photo" src="'+escapeHtml(profile.photo_url)+'" alt="">':'<div class="phase3-profile-avatar">'+escapeHtml(initials(m.display_name))+'</div>')+'<div class="eyebrow">FAMILY MEMBER</div><h2>'+escapeHtml(m.display_name)+'</h2><p class="phase3-profile-role">'+escapeHtml(m.role)+'</p><div class="phase3-profile-details"><span>Membership</span><strong>'+escapeHtml(m.status||"Active")+'</strong>'+(m.joined_at?'<span>Joined</span><strong>'+escapeHtml(new Date(m.joined_at).toLocaleDateString())+'</strong>':'')+(birthdayLabel?'<span>Birthday</span><strong>'+escapeHtml(birthdayLabel)+'</strong>':'')+'</div><p>'+escapeHtml(profile.biography||"No biography added yet.")+'</p><div class="phase3-relationships"><strong>Family connections</strong><p>'+escapeHtml(rels.join(" · ")||"No relationships recorded yet.")+'</p></div>'+(m.user_id===user.id||phase8Admin()?'<form id="phase3-profile-edit" class="phase3-profile-edit"><label>Biography<textarea id="phase3-bio" maxlength="2000">'+escapeHtml(profile.biography||"")+'</textarea></label><label>Profile photograph<input id="phase3-photo" type="file" accept="image/jpeg,image/png,image/webp"></label><button class="button button-primary" type="submit">Save profile</button></form>':'')+'<form id="phase3-relationship-add" class="phase3-profile-edit"><strong>Add a family connection</strong><select id="phase3-related-person" required><option value="">Choose relative</option>'+members.filter(x=>x.user_id!==m.user_id).map(x=>'<option value="'+escapeHtml(x.user_id)+'">'+escapeHtml(x.display_name)+'</option>').join("")+'</select><select id="phase3-relationship-type"><option value="parent">Parent</option><option value="child">Child</option><option value="spouse">Spouse</option><option value="partner">Partner</option><option value="sibling">Sibling</option><option value="grandparent">Grandparent</option><option value="grandchild">Grandchild</option><option value="aunt_uncle">Aunt / Uncle</option><option value="niece_nephew">Niece / Nephew</option><option value="cousin">Cousin</option><option value="other">Other</option></select><button class="button button-quiet" type="submit">Add connection</button></form>';
      dialog.querySelector(".phase3-dialog-close").addEventListener("click",()=>dialog.close());dialog.showModal();
    }));
  }
  async function loadPhase3(){
    if(!activeFamily)return;
    const fid=activeFamily.id;
    const [events,goals,journals,members]=await Promise.all([
      client.from("family_events").select("id,title,description,event_type,starts_at,location,created_by").eq("family_id",fid).gte("starts_at",new Date(Date.now()-86400000).toISOString()).order("starts_at").limit(40),
      client.from("family_goals").select("id,title,description,goal_type,assigned_to,target_date,status,progress,created_by").eq("family_id",fid).neq("status","completed").order("target_date",{ascending:true}).limit(60),
      client.from("family_journals").select("id,title,body,entry_date,visibility,author_id").eq("family_id",fid).or("author_id.eq."+user.id+",visibility.eq.family").order("entry_date",{ascending:false}).limit(30),
      client.from("family_members").select("user_id,display_name").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const r of [events,goals,journals,members])if(r.error)throw r.error;
    const memberName=id=>members.data.find(m=>m.user_id===id)?.display_name||"Family member";
    $("goal-assignee").innerHTML='<option value="">Everyone / unassigned</option>'+members.data.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    $("event-count").textContent=events.data.length+" upcoming";
    phase3RenderCalendar(events.data);
    $("event-list").innerHTML=events.data.map(ev=>{
      const dateLabel=new Intl.DateTimeFormat(undefined,{weekday:"short",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(ev.starts_at));
      const countdown=phase3Countdown(ev.starts_at);
      const canDelete=ev.created_by===user.id||["owner","admin","adult"].includes(activeFamily.role);
      return '<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(ev.title)+'</strong><small>'+escapeHtml(ev.event_type)+' · '+escapeHtml(dateLabel)+' · '+escapeHtml(countdown)+(ev.location?' · '+escapeHtml(ev.location):'')+'</small>'+(ev.description?'<p>'+escapeHtml(ev.description)+'</p>':'')+'</div>'+(canDelete?'<button type="button" class="text-button small-button" data-delete-event="'+escapeHtml(ev.id)+'">Remove</button>':'')+'</div>';
    }).join("")||'<p class="muted">No upcoming events. Add a birthday, holiday or family plan.</p>';
    $("goal-count").textContent=goals.data.length+" active";
    $("goal-list").innerHTML=goals.data.map(g=>{
      const assigned=g.assigned_to?memberName(g.assigned_to):"Everyone";
      const canEdit=g.created_by===user.id||g.assigned_to===user.id||["owner","admin","adult"].includes(activeFamily.role);
      return '<div class="goal-item"><div class="goal-top"><div><strong>'+escapeHtml(g.title)+'</strong><small>'+escapeHtml(g.goal_type)+' · '+escapeHtml(assigned)+(g.target_date?' · Target '+escapeHtml(g.target_date):'')+'</small></div><span class="goal-percent">'+g.progress+'%</span></div><div class="goal-track"><span style="width:'+g.progress+'%"></span></div>'+(g.description?'<p>'+escapeHtml(g.description)+'</p>':'')+(canEdit?'<div class="goal-actions"><input aria-label="Goal progress percentage" type="range" min="0" max="100" step="5" value="'+g.progress+'" data-goal-progress="'+escapeHtml(g.id)+'"><button type="button" class="text-button small-button" data-goal-complete="'+escapeHtml(g.id)+'">Complete</button></div>':'')+'</div>';
    }).join("")||'<p class="muted">No active goals. Start with one small family resolution.</p>';
    $("journal-count").textContent=journals.data.length+" entries";
    $("journal-list").innerHTML=journals.data.map(entry=>'<div class="journal-entry"><div class="journal-entry-head"><strong>'+escapeHtml(entry.title||"Journal entry")+'</strong><span class="journal-privacy">'+(entry.visibility==="private"?"Private":"Family shared")+'</span></div><small>'+escapeHtml(memberName(entry.author_id))+' · '+escapeHtml(entry.entry_date)+'</small><p>'+escapeHtml(entry.body)+'</p>'+(entry.author_id===user.id?'<button type="button" class="text-button small-button" data-delete-journal="'+escapeHtml(entry.id)+'">Delete my entry</button>':'')+'</div>').join("")||'<p class="muted">Your journal is ready whenever you are.</p>';
  }
  $("event-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const starts=new Date($("event-start").value);if(Number.isNaN(starts.getTime()))throw new Error("Please choose a valid event date and time.");
      const {error}=await client.from("family_events").insert({family_id:activeFamily.id,title:$("event-title").value.trim(),event_type:$("event-type").value,starts_at:starts.toISOString(),location:$("event-location").value.trim(),description:$("event-description").value.trim(),created_by:user.id});
      if(error)throw error;e.target.reset();await loadPhase3();message("Family event added to the calendar.");
    }catch(err){fail(err);}
  });
  $("goal-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const {error}=await client.from("family_goals").insert({family_id:activeFamily.id,title:$("goal-title").value.trim(),description:$("goal-description").value.trim(),goal_type:$("goal-type").value,assigned_to:$("goal-assignee").value||null,target_date:$("goal-date").value||null,created_by:user.id});
      if(error)throw error;e.target.reset();await loadPhase3();message("New family goal created.");
    }catch(err){fail(err);}
  });
  $("journal-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const {error}=await client.from("family_journals").insert({family_id:activeFamily.id,author_id:user.id,title:$("journal-title").value.trim(),body:$("journal-body").value.trim(),entry_date:$("journal-date").value||localToday(),visibility:$("journal-visibility").value});
      if(error)throw error;e.target.reset();$("journal-date").value=localToday();await loadPhase3();message("Journal entry saved.");
    }catch(err){fail(err);}
  });
  document.addEventListener("click",async e=>{
    const de=e.target.closest("[data-delete-event]"),cg=e.target.closest("[data-goal-complete]"),dj=e.target.closest("[data-delete-journal]");
    if(de){try{const {error}=await client.from("family_events").delete().eq("id",de.dataset.deleteEvent).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase3();message("Event removed.");}catch(err){fail(err);}}
    if(cg){try{const {error}=await client.from("family_goals").update({status:"completed",progress:100}).eq("id",cg.dataset.goalComplete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase3();message("Goal completed. Congratulations!");}catch(err){fail(err);}}
    if(dj){try{const {error}=await client.from("family_journals").delete().eq("id",dj.dataset.deleteJournal).eq("family_id",activeFamily.id).eq("author_id",user.id);if(error)throw error;await loadPhase3();message("Journal entry deleted.");}catch(err){fail(err);}}
  });
  document.addEventListener("change",async e=>{
    const slider=e.target.closest("[data-goal-progress]");if(!slider)return;
    try{const {error}=await client.from("family_goals").update({progress:Number(slider.value)}).eq("id",slider.dataset.goalProgress).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase3();message("Goal progress updated.");}catch(err){fail(err);}
  });


  async function loadPhase4(){
    if(!activeFamily)return;
    const fid=activeFamily.id;
    const [members,rewards,memories,historyPeople,homeTasks,trips,pets,maintenance,assets,utilities,petHealth,petSchedules,petSupplies,petExpenses]=await Promise.all([
      client.from("family_members").select("user_id,display_name,role").eq("family_id",fid).eq("status","active").order("display_name"),
      client.from("family_achievements").select("id,member_id,title,description,points,achievement_type,awarded_at,awarded_by").eq("family_id",fid).order("awarded_at",{ascending:false}).limit(50),
      client.from("family_memories").select("id,title,story,memory_date,photo_path,media_mime_type,story_type,person_id,recording_path,recording_mime_type,created_by,created_at").eq("family_id",fid).order("memory_date",{ascending:false}).limit(60),
      client.from("family_history_people").select("id,full_name,display_name").eq("family_id",fid).order("full_name"),

      client.from("family_home_tasks").select("id,title,details,category,assigned_to,due_date,status,created_by").eq("family_id",fid).neq("status","completed").order("due_date",{ascending:true}).limit(50),
      client.from("family_trips").select("id,title,destination,starts_on,ends_on,estimated_budget,status,notes,created_by").eq("family_id",fid).order("starts_on",{ascending:true}).limit(30),
      client.from("family_pets").select("id,name,species,breed,birthday,veterinarian,vet_phone,care_notes,photo_url,sex,weight,microchip_id,emergency_instructions,created_by").eq("family_id",fid).order("name"),
      client.from("family_home_maintenance").select("id,title,area,interval_months,last_completed,next_due,assigned_to,notes").eq("family_id",fid).order("next_due"),
      client.from("family_home_assets").select("id,item_name,category,brand,model_number,serial_number,purchase_date,purchase_price,warranty_expires,retailer,location,notes").eq("family_id",fid).order("item_name"),
      client.from("family_home_utilities").select("id,utility_name,provider,account_reference,monthly_estimate,due_day,website,notes").eq("family_id",fid).order("utility_name"),
      client.from("family_pet_health_records").select("*").eq("family_id",fid).order("next_due"),
      client.from("family_pet_schedules").select("*").eq("family_id",fid).order("next_due"),
      client.from("family_pet_supplies").select("*").eq("family_id",fid).order("created_at",{ascending:false}),
      client.from("family_pet_expenses").select("*").eq("family_id",fid).order("expense_date",{ascending:false})
    ]);
    for(const r of [members,rewards,memories,historyPeople,homeTasks,trips,pets,maintenance,assets,utilities,petHealth,petSchedules,petSupplies,petExpenses])if(r.error)throw r.error;
    if($("memory-person"))$("memory-person").innerHTML='<option value="">Family-wide story</option>'+historyPeople.data.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.display_name||p.full_name)+'</option>').join("");
    const memberName=id=>members.data.find(m=>m.user_id===id)?.display_name||"Family member";
    const canManage=["owner","admin","adult"].includes(activeFamily.role);
    $("reward-member").innerHTML=members.data.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    $("home-task-assignee").innerHTML='<option value="">Unassigned</option>'+members.data.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    $("phase17-maint-assignee").innerHTML='<option value="">Unassigned</option>'+members.data.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    document.querySelectorAll(".phase17-manager-form").forEach(f=>f.classList.toggle("hidden",!canManage));
    $("reward-form").classList.toggle("hidden",!canManage);
    $("reward-count").textContent=rewards.data.length+" recognitions";
    const totals=new Map();rewards.data.forEach(x=>totals.set(x.member_id,(totals.get(x.member_id)||0)+x.points));
    $("reward-list").innerHTML=members.data.map(m=>'<div class="score-row"><div class="avatar">'+escapeHtml(initials(m.display_name))+'</div><div class="member-info"><strong>'+escapeHtml(m.display_name)+'</strong><small>'+rewards.data.filter(x=>x.member_id===m.user_id).length+' achievements</small></div><span class="score-points">★ '+(totals.get(m.user_id)||0)+' pts</span></div>').join("")+
      rewards.data.map(x=>'<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(memberName(x.member_id))+' · '+escapeHtml(x.achievement_type)+' · '+x.points+' points · '+escapeHtml(niceDate(x.awarded_at))+'</small>'+(x.description?'<p>'+escapeHtml(x.description)+'</p>':'')+'</div>'+(canManage?'<button type="button" class="text-button small-button" data-delete-reward="'+escapeHtml(x.id)+'">Remove</button>':'')+'</div>').join("")||'<p class="muted">Achievements will appear here as your family celebrates wins.</p>';
    $("memory-count").textContent=memories.data.length+" memories";
    const memoryCards=await Promise.all(memories.data.map(async x=>{
      let mediaUrl="",recordingUrl="";
      if(x.photo_path){const {data,error}=await client.storage.from("family-memories").createSignedUrl(x.photo_path,3600);if(!error)mediaUrl=data.signedUrl;}
      if(x.recording_path){const {data,error}=await client.storage.from("family-memories").createSignedUrl(x.recording_path,3600);if(!error)recordingUrl=data.signedUrl;}
      const person=historyPeople.data.find(p=>p.id===x.person_id),kind=({memory:"Family memory",childhood:"Childhood story",tradition:"Family tradition",interview:"Recorded interview",milestone:"Life milestone",remembrance:"In remembrance"})[x.story_type]||"Family memory";
      const media=mediaUrl?(x.media_mime_type?.startsWith("video/")?'<video controls preload="metadata" src="'+escapeHtml(mediaUrl)+'"></video>':'<img src="'+escapeHtml(mediaUrl)+'" alt="'+escapeHtml(x.title)+'" loading="lazy">'):"";
      return '<article class="memory-card phase3g-memory-card">'+media+'<div class="memory-card-copy"><span class="phase3g-kind">'+escapeHtml(kind)+'</span><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.memory_date||niceDate(x.created_at))+(person?' · '+escapeHtml(person.display_name||person.full_name):' · Family-wide')+'</small>'+(x.story?'<p>'+escapeHtml(x.story)+'</p>':'')+(recordingUrl?'<audio controls preload="none" src="'+escapeHtml(recordingUrl)+'"></audio><small>Audio recording</small>':'')+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-delete-memory="'+escapeHtml(x.id)+'" data-photo-path="'+escapeHtml(x.photo_path||"")+'" data-recording-path="'+escapeHtml(x.recording_path||"")+'">Delete memory</button>':'')+'</div></article>';
    }));
    $("memory-list").innerHTML=memoryCards.join("")||'<p class="muted">Your family album is ready for its first memory.</p>';
    $("home-task-count").textContent=homeTasks.data.length+" open";
    $("home-task-list").innerHTML=homeTasks.data.map(x=>{
      const canEdit=x.created_by===user.id||x.assigned_to===user.id||canManage;
      return '<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.category)+' · '+escapeHtml(x.assigned_to?memberName(x.assigned_to):"Unassigned")+(x.due_date?' · Due '+escapeHtml(x.due_date):'')+'</small>'+(x.details?'<p>'+escapeHtml(x.details)+'</p>':'')+'</div>'+(canEdit?'<button type="button" class="text-button small-button" data-home-complete="'+escapeHtml(x.id)+'">Complete</button>':'')+'</div>';
    }).join("")||'<p class="muted">No open home tasks. Your household is up to date.</p>';

    const fmtDate=v=>v?escapeHtml(v):"Not recorded";
    $("phase17-maintenance-list").innerHTML=maintenance.data.map(x=>'<article class="phase17-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.area)+' · Every '+x.interval_months+' month(s) · Next due '+fmtDate(x.next_due)+'</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(canManage?'<button type="button" class="text-button small-button" data-phase17-maint-done="'+escapeHtml(x.id)+'">Mark done</button><button type="button" class="text-button small-button" data-phase17-maint-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No recurring maintenance yet.</p>';
    $("phase17-asset-list").innerHTML=assets.data.map(x=>'<article class="phase17-item"><div><strong>'+escapeHtml(x.item_name)+'</strong><small>'+escapeHtml(x.category)+(x.brand?' · '+escapeHtml(x.brand):'')+(x.model_number?' · Model '+escapeHtml(x.model_number):'')+(x.location?' · '+escapeHtml(x.location):'')+'</small><small>Serial: '+escapeHtml(x.serial_number||"Not recorded")+' · Purchased: '+fmtDate(x.purchase_date)+' · Warranty: '+fmtDate(x.warranty_expires)+(x.purchase_price!==null?' · '+money(x.purchase_price):'')+'</small>'+(x.retailer?'<small>Retailer: '+escapeHtml(x.retailer)+'</small>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(canManage?'<button type="button" class="text-button small-button" data-phase17-asset-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">Add appliances, equipment and household inventory.</p>';
    $("phase17-utility-list").innerHTML=utilities.data.map(x=>'<article class="phase17-item"><div><strong>'+escapeHtml(x.utility_name)+'</strong><small>'+escapeHtml(x.provider||"Provider not listed")+(x.monthly_estimate!==null?' · Estimated '+money(x.monthly_estimate)+'/month':'')+(x.due_day?' · Usually due day '+x.due_day:'')+'</small>'+(x.account_reference?'<small>Reference: '+escapeHtml(x.account_reference)+'</small>':'')+(x.website&&(x.website.startsWith("https://")||x.website.startsWith("http://"))?'<small><a href="'+escapeHtml(x.website)+'" target="_blank" rel="noopener noreferrer">Provider website</a></small>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(canManage?'<button type="button" class="text-button small-button" data-phase17-utility-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">Add utility providers and their usual monthly details.</p>';
    $("trip-count").textContent=trips.data.length+" plans";
    $("trip-list").innerHTML=trips.data.map(x=>'<div class="trip-card"><div class="goal-top"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.destination||"Destination to be decided")+'</small></div><span class="trip-status">'+escapeHtml(x.status)+'</span></div><small>'+(x.starts_on?escapeHtml(x.starts_on):"Dates TBD")+(x.ends_on?" — "+escapeHtml(x.ends_on):"")+(x.estimated_budget!==null?" · Budget $"+Number(x.estimated_budget).toFixed(2):"")+'</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-delete-trip="'+escapeHtml(x.id)+'">Delete plan</button>':'')+'</div>').join("")||'<p class="muted">No trips planned yet. Save an idea for your next family adventure.</p>';
    $("pet-count").textContent=pets.data.length+" pets";
    const petOptions=pets.data.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.name)+'</option>').join("");
    ["phase24-health-pet","phase24-schedule-pet","phase24-supply-pet","phase24-expense-pet"].forEach(id=>{const el=$(id);if(el)el.innerHTML=petOptions;});
    const healthLabels={vet_appointment:"Vet appointment",vaccination:"Vaccination",medication:"Medication",other:"Other"};
    $("phase24-health-list").innerHTML=petHealth.data.map(x=>'<article class="phase24-item"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(pets.data.find(p=>p.id===x.pet_id)?.name||"Pet")+' · '+escapeHtml(healthLabels[x.record_type])+' · '+escapeHtml(x.record_date||"Date not set")+(x.next_due?' · Next due '+escapeHtml(x.next_due):'')+'</small>'+(x.provider?'<small>'+escapeHtml(x.provider)+'</small>':'')+(x.dosage_instructions?'<p>'+escapeHtml(x.dosage_instructions)+'</p>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</article>').join("")||'<p class="muted">No health records yet.</p>';
    $("phase24-schedule-list").innerHTML=petSchedules.data.map(x=>'<article class="phase24-item"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(pets.data.find(p=>p.id===x.pet_id)?.name||"Pet")+' · '+escapeHtml(x.task_type)+' · '+escapeHtml(x.frequency)+' · Due '+escapeHtml(x.next_due||"Not set")+'</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</article>').join("")||'<p class="muted">No recurring care schedules yet.</p>';
    $("phase24-supply-list").innerHTML=petSupplies.data.map(x=>'<article class="phase24-item"><strong>'+escapeHtml(x.item_name)+'</strong><small>'+(x.pet_id?escapeHtml(pets.data.find(p=>p.id===x.pet_id)?.name||"Pet"):"Shared supplies")+(x.quantity?' · Qty '+escapeHtml(x.quantity):'')+(x.reorder_at?' · Reorder at '+escapeHtml(x.reorder_at):'')+(x.estimated_cost!==null?' · '+money(x.estimated_cost):'')+'</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</article>').join("")||'<p class="muted">No supplies listed yet.</p>';
    $("phase24-expense-list").innerHTML=petExpenses.data.map(x=>'<article class="phase24-item"><strong>'+escapeHtml(x.category)+' · '+money(x.amount)+'</strong><small>'+escapeHtml(pets.data.find(p=>p.id===x.pet_id)?.name||"Pet")+' · '+escapeHtml(x.expense_date)+'</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</article>').join("")||'<p class="muted">No pet expenses recorded.</p>';
    $("phase24-photo").value="";
    $("care-pet").innerHTML=pets.data.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.name)+'</option>').join("");
    $("pet-care-form").classList.toggle("hidden",!pets.data.length);
    $("pet-list").innerHTML=pets.data.map(p=>'<div class="pet-card">'+(p.photo_url&&(p.photo_url.startsWith("https://")||p.photo_url.startsWith("http://"))?'<img class="phase24-pet-photo" src="'+escapeHtml(p.photo_url)+'" alt="'+escapeHtml(p.name)+'" loading="lazy">':'')+'<div class="pet-card-head"><div><strong>'+escapeHtml(p.name)+'</strong><small>'+escapeHtml(p.species)+(p.breed?' · '+escapeHtml(p.breed):'')+(p.birthday?' · Born '+escapeHtml(p.birthday):'')+(p.sex?' · '+escapeHtml(p.sex):'')+(p.weight?' · '+escapeHtml(p.weight):'')+'</small></div>'+(p.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-delete-pet="'+escapeHtml(p.id)+'">Remove</button>':'')+'</div>'+(p.veterinarian?'<p><strong>Veterinarian:</strong> '+escapeHtml(p.veterinarian)+(p.vet_phone?' · '+escapeHtml(p.vet_phone):'')+'</p>':'')+(p.care_notes?'<p>'+escapeHtml(p.care_notes)+'</p>':'')+(p.microchip_id?'<p><strong>Microchip:</strong> '+escapeHtml(p.microchip_id)+'</p>':'')+(p.emergency_instructions?'<p><strong>Emergency instructions:</strong> '+escapeHtml(p.emergency_instructions)+'</p>':'')+'</div>')|'<p class="muted">Add a pet profile to keep care details in one place.</p>';
    if(pets.data.length){
      const {data:logs,error}=await client.from("family_pet_care_logs").select("id,pet_id,care_type,scheduled_for,completed_at,notes,created_by").eq("family_id",fid).order("scheduled_for",{ascending:false}).limit(30);
      if(error)throw error;
      $("pet-care-list").innerHTML=logs.map(l=>'<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(pets.data.find(p=>p.id===l.pet_id)?.name||"Pet")+' · '+escapeHtml(l.care_type)+'</strong><small>'+escapeHtml(l.scheduled_for||"Date not set")+(l.completed_at?' · Recorded complete':' · Scheduled')+'</small>'+(l.notes?'<p>'+escapeHtml(l.notes)+'</p>':'')+'</div>'+(!l.completed_at&&(l.created_by===user.id||canManage)?'<button type="button" class="text-button small-button" data-care-complete="'+escapeHtml(l.id)+'">Mark done</button>':'')+'</div>').join("")||'<p class="muted">No pet care records yet.</p>';
    }else $("pet-care-list").innerHTML="";
  }

  $("phase24-health-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_pet_health_records").insert({family_id:activeFamily.id,pet_id:$("phase24-health-pet").value,record_type:$("phase24-health-type").value,title:$("phase24-health-title").value.trim(),record_date:$("phase24-health-date").value||null,next_due:$("phase24-health-next").value||null,provider:$("phase24-health-provider").value.trim(),dosage_instructions:$("phase24-health-dose").value.trim(),notes:$("phase24-health-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase4();message("Pet health record saved.");}catch(err){fail(err);}});
  $("phase24-schedule-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_pet_schedules").insert({family_id:activeFamily.id,pet_id:$("phase24-schedule-pet").value,task_type:$("phase24-schedule-type").value,title:$("phase24-schedule-title").value.trim(),frequency:$("phase24-frequency").value.trim(),next_due:$("phase24-schedule-date").value||null,notes:$("phase24-schedule-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();$("phase24-frequency").value="Daily";await loadPhase4();message("Pet care schedule saved.");}catch(err){fail(err);}});
  $("phase24-supply-form").addEventListener("submit",async e=>{e.preventDefault();try{const cost=$("phase24-supply-cost").value;const {error}=await client.from("family_pet_supplies").insert({family_id:activeFamily.id,pet_id:$("phase24-supply-pet").value||null,item_name:$("phase24-supply-name").value.trim(),quantity:$("phase24-supply-qty").value.trim(),reorder_at:$("phase24-supply-reorder").value.trim(),estimated_cost:cost===""?null:Number(cost),notes:$("phase24-supply-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase4();message("Pet supply saved.");}catch(err){fail(err);}});
  $("phase24-expense-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_pet_expenses").insert({family_id:activeFamily.id,pet_id:$("phase24-expense-pet").value,category:$("phase24-expense-category").value,amount:Number($("phase24-expense-amount").value),expense_date:$("phase24-expense-date").value||localToday(),notes:$("phase24-expense-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();$("phase24-expense-date").value=localToday();await loadPhase4();message("Pet expense recorded.");}catch(err){fail(err);}});

  $("reward-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const points=Number($("reward-points").value);if(!Number.isInteger(points)||points<0||points>10000)throw new Error("Points must be a whole number from 0 to 10,000.");
      const {error}=await client.from("family_achievements").insert({family_id:activeFamily.id,member_id:$("reward-member").value,title:$("reward-title").value.trim(),description:$("reward-description").value.trim(),points,achievement_type:$("reward-type").value,awarded_by:user.id});
      if(error)throw error;e.target.reset();$("reward-points").value=10;await loadPhase4();message("Family achievement awarded.");
    }catch(err){fail(err);}
  });
  $("memory-form").addEventListener("submit",async e=>{
    e.preventDefault();let photoPath=null,recordingPath=null;
    try{
      const media=$("memory-photo").files[0],audio=$("memory-recording").files[0],allowedMedia=["image/jpeg","image/png","image/webp","image/gif","video/mp4","video/webm","video/quicktime"],allowedAudio=["audio/mpeg","audio/mp4","audio/wav","audio/ogg","audio/webm","audio/x-m4a"];
      const upload=async file=>{const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_"),path=activeFamily.id+"/"+user.id+"/"+crypto.randomUUID()+"-"+safeName;const {error}=await client.storage.from("family-memories").upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;return path;};
      if(media){if(!allowedMedia.includes(media.type))throw new Error("Choose a supported photo or video file.");if(media.size>100*1024*1024)throw new Error("Photo or video must be 100 MB or smaller.");photoPath=await upload(media);}
      if(audio){if(!allowedAudio.includes(audio.type))throw new Error("Choose a supported MP3, M4A, WAV, OGG or WebM audio file.");if(audio.size>100*1024*1024)throw new Error("Audio recording must be 100 MB or smaller.");recordingPath=await upload(audio);}
      const payload={family_id:activeFamily.id,title:$("memory-title").value.trim(),story:$("memory-story").value.trim(),memory_date:$("memory-date").value||null,photo_path:photoPath,media_mime_type:media?.type||null,story_type:$("memory-type").value,person_id:$("memory-person").value||null,recording_path:recordingPath,recording_mime_type:audio?.type||null,created_by:user.id};
      const {error}=await client.from("family_memories").insert(payload);
      if(error){const paths=[photoPath,recordingPath].filter(Boolean);if(paths.length)await client.storage.from("family-memories").remove(paths);throw error;}
      e.target.reset();await loadPhase4();message("Family story saved to the private collection.");
    }catch(err){fail(err);}
  });
  $("home-task-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const {error}=await client.from("family_home_tasks").insert({family_id:activeFamily.id,title:$("home-task-title").value.trim(),details:$("home-task-details").value.trim(),category:$("home-task-category").value,assigned_to:$("home-task-assignee").value||null,due_date:$("home-task-due").value||null,created_by:user.id});
      if(error)throw error;e.target.reset();await loadPhase4();message("Home task added.");
    }catch(err){fail(err);}
  });

  $("phase17-maintenance-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!["owner","admin","adult"].includes(activeFamily.role))throw new Error("Adult family access is required.");const {error}=await client.from("family_home_maintenance").insert({family_id:activeFamily.id,title:$("phase17-maint-title").value.trim(),area:$("phase17-maint-area").value,interval_months:Number($("phase17-maint-interval").value),last_completed:$("phase17-maint-last").value||null,next_due:$("phase17-maint-next").value,assigned_to:$("phase17-maint-assignee").value||null,notes:$("phase17-maint-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();$("phase17-maint-interval").value=3;await loadPhase4();message("Maintenance schedule added.");}catch(err){fail(err);}});
  $("phase17-asset-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!["owner","admin","adult"].includes(activeFamily.role))throw new Error("Adult family access is required.");const price=$("phase17-asset-price").value;const {error}=await client.from("family_home_assets").insert({family_id:activeFamily.id,item_name:$("phase17-asset-name").value.trim(),category:$("phase17-asset-category").value,location:$("phase17-asset-location").value.trim(),brand:$("phase17-asset-brand").value.trim(),model_number:$("phase17-asset-model").value.trim(),serial_number:$("phase17-asset-serial").value.trim(),retailer:$("phase17-asset-retailer").value.trim(),purchase_date:$("phase17-asset-purchase").value||null,warranty_expires:$("phase17-asset-warranty").value||null,purchase_price:price===""?null:Number(price),notes:$("phase17-asset-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase4();message("Inventory item saved.");}catch(err){fail(err);}});
  $("phase17-utility-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!["owner","admin","adult"].includes(activeFamily.role))throw new Error("Adult family access is required.");const cost=$("phase17-utility-cost").value,day=$("phase17-utility-day").value;const {error}=await client.from("family_home_utilities").insert({family_id:activeFamily.id,utility_name:$("phase17-utility-name").value.trim(),provider:$("phase17-utility-provider").value.trim(),monthly_estimate:cost===""?null:Number(cost),due_day:day===""?null:Number(day),website:$("phase17-utility-site").value.trim(),account_reference:$("phase17-utility-account").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase4();message("Utility saved.");}catch(err){fail(err);}});
  $("trip-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const start=$("trip-start").value||null,end=$("trip-end").value||null;
      if(start&&end&&end<start)throw new Error("Trip end date must be on or after the start date.");
      const budget=$("trip-budget").value;
      const {error}=await client.from("family_trips").insert({family_id:activeFamily.id,title:$("trip-title").value.trim(),destination:$("trip-destination").value.trim(),starts_on:start,ends_on:end,estimated_budget:budget===""?null:Number(budget),status:$("trip-status").value,notes:$("trip-notes").value.trim(),created_by:user.id});
      if(error)throw error;e.target.reset();await loadPhase4();message("Trip plan saved.");
    }catch(err){fail(err);}
  });
  $("pet-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const {error}=await client.from("family_pets").insert({family_id:activeFamily.id,name:$("pet-name").value.trim(),species:$("pet-species").value,breed:$("pet-breed").value.trim(),birthday:$("pet-birthday").value||null,veterinarian:$("pet-vet").value.trim(),vet_phone:$("pet-vet-phone").value.trim(),care_notes:$("pet-notes").value.trim(),photo_url:$("phase24-photo").value.trim(),sex:$("phase24-sex").value.trim(),weight:$("phase24-weight").value.trim(),microchip_id:$("phase24-chip").value.trim(),emergency_instructions:$("phase24-emergency").value.trim(),created_by:user.id});
      if(error)throw error;e.target.reset();await loadPhase4();message("Pet profile added.");
    }catch(err){fail(err);}
  });
  $("pet-care-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const {error}=await client.from("family_pet_care_logs").insert({family_id:activeFamily.id,pet_id:$("care-pet").value,care_type:$("care-type").value.trim(),scheduled_for:$("care-date").value||null,notes:$("care-notes").value.trim(),created_by:user.id});
      if(error)throw error;e.target.reset();$("care-date").value=localToday(); $("wellness-date").value=localToday();await loadPhase4();message("Pet care record saved.");
    }catch(err){fail(err);}
  });

  
  
  $("phase27-skill-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_member_skills").insert({family_id:activeFamily.id,member_id:$("phase27-skill-member").value,skill_name:$("phase27-skill-name").value.trim(),category:$("phase27-skill-category").value.trim()||"Other",proficiency:$("phase27-skill-level").value,willing_to_teach:$("phase27-skill-teach").checked,description:$("phase27-skill-description").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase27();message("Family skill added.");}catch(err){fail(err);}});
  $("phase27-resource-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_knowledge_resources").insert({family_id:activeFamily.id,title:$("phase27-resource-title").value.trim(),category:$("phase27-resource-category").value.trim()||"General",resource_type:$("phase27-resource-type").value,description:$("phase27-resource-description").value.trim(),content:$("phase27-resource-content").value.trim(),resource_url:$("phase27-resource-url").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase27();message("Family knowledge saved.");}catch(err){fail(err);}});
  $("phase27-session-form").addEventListener("submit",async e=>{e.preventDefault();try{const date=$("phase27-session-date").value;const {error}=await client.from("family_skill_sessions").insert({family_id:activeFamily.id,title:$("phase27-session-title").value.trim(),details:$("phase27-session-details").value.trim(),session_type:$("phase27-session-type").value,teacher_member_id:$("phase27-session-teacher").value||null,learner_member_id:$("phase27-session-learner").value||null,skill_id:$("phase27-session-skill").value||null,scheduled_for:date?new Date(date).toISOString():null,location:$("phase27-session-location").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase27();message("Family learning session scheduled.");}catch(err){fail(err);}});
  document.addEventListener("click",async e=>{const skill=e.target.closest("[data-phase27-skill-delete]"),resource=e.target.closest("[data-phase27-resource-delete]"),sessionDone=e.target.closest("[data-phase27-session-done]"),sessionDelete=e.target.closest("[data-phase27-session-delete]");try{
   if(skill){const {error}=await client.from("family_member_skills").delete().eq("id",skill.dataset.phase27SkillDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase27();message("Skill removed.");}
   if(resource){const {error}=await client.from("family_knowledge_resources").delete().eq("id",resource.dataset.phase27ResourceDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase27();message("Knowledge resource removed.");}
   if(sessionDone){const {error}=await client.from("family_skill_sessions").update({status:"completed"}).eq("id",sessionDone.dataset.phase27SessionDone).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase27();message("Learning session marked complete.");}
   if(sessionDelete){const {error}=await client.from("family_skill_sessions").delete().eq("id",sessionDelete.dataset.phase27SessionDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase27();message("Learning session removed.");}
  }catch(err){fail(err);}});

$("phase28-person-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_ancestors").insert({family_id:activeFamily.id,full_name:$("phase28-person-name").value.trim(),birth_date:$("phase28-person-birth").value||null,death_date:$("phase28-person-death").value||null,birth_place:$("phase28-person-birth-place").value.trim(),death_place:$("phase28-person-death-place").value.trim(),generation_label:$("phase28-person-generation").value.trim(),biography:$("phase28-person-bio").value.trim(),photo_url:$("phase28-person-photo").value.trim(),is_living:$("phase28-person-living").checked,created_by:user.id});if(error)throw error;e.target.reset();await loadPhase28();message("Family history profile saved.");}catch(err){fail(err);}});
$("phase28-rel-form").addEventListener("submit",async e=>{e.preventDefault();try{const person=$("phase28-rel-person").value,related=$("phase28-rel-related").value;if(!person||!related||person===related)throw new Error("Choose two different people.");const {error}=await client.from("family_ancestor_relationships").insert({family_id:activeFamily.id,person_id:person,related_person_id:related,relationship_type:$("phase28-rel-type").value,notes:$("phase28-rel-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase28();message("Family relationship saved.");}catch(err){fail(err);}});
$("phase28-record-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_history_records").insert({family_id:activeFamily.id,ancestor_id:$("phase28-record-person").value||null,record_type:$("phase28-record-type").value,title:$("phase28-record-title").value.trim(),record_date:$("phase28-record-date").value||null,source_name:$("phase28-record-source").value.trim(),source_url:$("phase28-record-url").value.trim(),storage_url:$("phase28-record-file-url").value.trim(),notes:$("phase28-record-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase28();message("Historical record saved.");}catch(err){fail(err);}});
$("phase28-story-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_oral_histories").insert({family_id:activeFamily.id,storyteller_name:$("phase28-storyteller").value.trim(),title:$("phase28-story-title").value.trim(),recorded_on:$("phase28-story-date").value||null,story_text:$("phase28-story-text").value.trim(),audio_url:$("phase28-story-audio").value.trim(),related_ancestor_id:$("phase28-story-person").value||null,created_by:user.id});if(error)throw error;e.target.reset();await loadPhase28();message("Family oral history saved.");}catch(err){fail(err);}});
document.addEventListener("click",async e=>{const person=e.target.closest("[data-phase28-person-delete]"),rel=e.target.closest("[data-phase28-rel-delete]"),record=e.target.closest("[data-phase28-record-delete]"),story=e.target.closest("[data-phase28-story-delete]");try{let result;if(person)result=await client.from("family_ancestors").delete().eq("id",person.dataset.phase28PersonDelete).eq("family_id",activeFamily.id);else if(rel)result=await client.from("family_ancestor_relationships").delete().eq("id",rel.dataset.phase28RelDelete).eq("family_id",activeFamily.id);else if(record)result=await client.from("family_history_records").delete().eq("id",record.dataset.phase28RecordDelete).eq("family_id",activeFamily.id);else if(story)result=await client.from("family_oral_histories").delete().eq("id",story.dataset.phase28StoryDelete).eq("family_id",activeFamily.id);if(result){if(result.error)throw result.error;await loadPhase28();message("Family history entry removed.");}}catch(err){fail(err);}});

$("phase26-project-form").addEventListener("submit",async e=>{e.preventDefault();try{const amount=$("phase26-target-amount").value,hours=$("phase26-target-hours").value;const {error}=await client.from("family_community_projects").insert({family_id:activeFamily.id,project_type:$("phase26-type").value,title:$("phase26-title").value.trim(),details:$("phase26-details").value.trim(),organization:$("phase26-org").value.trim(),location:$("phase26-location").value.trim(),starts_on:$("phase26-start").value||null,ends_on:$("phase26-end").value||null,status:$("phase26-status").value,target_amount:amount===""?null:Number(amount),target_hours:hours===""?null:Number(hours),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase26();message("Community project saved.");}catch(err){fail(err);}});
  $("phase26-log-form").addEventListener("submit",async e=>{e.preventDefault();try{const hours=$("phase26-log-hours").value,amount=$("phase26-log-amount").value;const {error}=await client.from("family_community_logs").insert({family_id:activeFamily.id,project_id:$("phase26-log-project").value||null,activity_type:$("phase26-log-type").value,title:$("phase26-log-title").value.trim(),details:$("phase26-log-details").value.trim(),activity_date:$("phase26-log-date").value, hours:hours===""?null:Number(hours),amount:amount===""?null:Number(amount),organization:$("phase26-log-org").value.trim(),member_id:$("phase26-log-member").value||null,created_by:user.id});if(error)throw error;e.target.reset();$("phase26-log-date").value=localToday();await loadPhase26();message("Family contribution recorded.");}catch(err){fail(err);}});
  $("phase26-project-filter").addEventListener("change",()=>loadPhase26().catch(fail));
  document.addEventListener("click",async e=>{const projectDone=e.target.closest("[data-phase26-project-complete]"),projectDelete=e.target.closest("[data-phase26-project-delete]"),logDelete=e.target.closest("[data-phase26-log-delete]");try{
   if(projectDone){const {error}=await client.from("family_community_projects").update({status:"completed"}).eq("id",projectDone.dataset.phase26ProjectComplete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase26();message("Project marked complete.");}
   if(projectDelete){const {error}=await client.from("family_community_projects").delete().eq("id",projectDelete.dataset.phase26ProjectDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase26();message("Project removed.");}
   if(logDelete){const {error}=await client.from("family_community_logs").delete().eq("id",logDelete.dataset.phase26LogDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase26();message("Contribution removed.");}
  }catch(err){fail(err);}});
$("phase25-activity-form").addEventListener("submit",async e=>{e.preventDefault();try{const cost=$("phase25-cost").value;const {error}=await client.from("family_recreation_activities").insert({family_id:activeFamily.id,category:$("phase25-category").value,title:$("phase25-title").value.trim(),details:$("phase25-details").value.trim(),status:$("phase25-status").value,planned_for:$("phase25-date").value||null,location:$("phase25-location").value.trim(),estimated_cost:cost===""?null:Number(cost),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase25();message("Family activity saved.");}catch(err){fail(err);}});
  $("phase25-challenge-form").addEventListener("submit",async e=>{e.preventDefault();try{const goal=Number($("phase25-challenge-goal").value);const {error}=await client.from("family_recreation_challenges").insert({family_id:activeFamily.id,title:$("phase25-challenge-title").value.trim(),details:$("phase25-challenge-details").value.trim(),starts_on:$("phase25-challenge-start").value||null,ends_on:$("phase25-challenge-end").value||null,goal,created_by:user.id});if(error)throw error;e.target.reset();$("phase25-challenge-goal").value=5;await loadPhase25();message("Family challenge created.");}catch(err){fail(err);}});
  $("phase25-filter").addEventListener("change",()=>loadPhase25().catch(fail));
  document.addEventListener("click",async e=>{const complete=e.target.closest("[data-phase25-complete]"),remove=e.target.closest("[data-phase25-delete]"),progress=e.target.closest("[data-phase25-progress]"),finish=e.target.closest("[data-phase25-challenge-done]"),challengeDelete=e.target.closest("[data-phase25-challenge-delete]");try{
   if(complete){const {error}=await client.from("family_recreation_activities").update({status:"completed"}).eq("id",complete.dataset.phase25Complete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase25();message("Activity marked complete.");}
   if(remove){const {error}=await client.from("family_recreation_activities").delete().eq("id",remove.dataset.phase25Delete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase25();message("Activity removed.");}
   if(progress){const {data,error}=await client.from("family_recreation_challenges").select("progress,goal").eq("id",progress.dataset.phase25Progress).eq("family_id",activeFamily.id).single();if(error)throw error;const {error:updateError}=await client.from("family_recreation_challenges").update({progress:Math.min(data.goal,data.progress+1),status:data.progress+1>=data.goal?"completed":"active"}).eq("id",progress.dataset.phase25Progress).eq("family_id",activeFamily.id);if(updateError)throw updateError;await loadPhase25();message("Challenge progress updated.");}
   if(finish){const {data,error}=await client.from("family_recreation_challenges").select("goal").eq("id",finish.dataset.phase25ChallengeDone).eq("family_id",activeFamily.id).single();if(error)throw error;const {error:updateError}=await client.from("family_recreation_challenges").update({status:"completed",progress:data.goal}).eq("id",finish.dataset.phase25ChallengeDone).eq("family_id",activeFamily.id);if(updateError)throw updateError;await loadPhase25();message("Family challenge completed.");}
   if(challengeDelete){const {error}=await client.from("family_recreation_challenges").delete().eq("id",challengeDelete.dataset.phase25ChallengeDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase25();message("Challenge removed.");}
  }catch(err){fail(err);}});
  document.addEventListener("click",async e=>{
    const reward=e.target.closest("[data-delete-reward]"),memory=e.target.closest("[data-delete-memory]"),home=e.target.closest("[data-home-complete]"),trip=e.target.closest("[data-delete-trip]"),pet=e.target.closest("[data-delete-pet]"),care=e.target.closest("[data-care-complete]"),maintDone=e.target.closest("[data-phase17-maint-done]"),maintDelete=e.target.closest("[data-phase17-maint-delete]"),assetDelete=e.target.closest("[data-phase17-asset-delete]"),utilityDelete=e.target.closest("[data-phase17-utility-delete]");
    try{
      if(reward){const {error}=await client.from("family_achievements").delete().eq("id",reward.dataset.deleteReward).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();message("Achievement removed.");}
      if(memory){const paths=[memory.dataset.photoPath,memory.dataset.recordingPath].filter(Boolean);if(paths.length){const {error}=await client.storage.from("family-memories").remove(paths);if(error)throw error;}const {error}=await client.from("family_memories").delete().eq("id",memory.dataset.deleteMemory).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();message("Family story deleted.");}
      if(home){const {error}=await client.from("family_home_tasks").update({status:"completed"}).eq("id",home.dataset.homeComplete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();message("Home task completed.");}
      if(maintDone){const {data,error}=await client.from("family_home_maintenance").select("id,next_due,interval_months").eq("id",maintDone.dataset.phase17MaintDone).eq("family_id",activeFamily.id).single();if(error)throw error;const base=new Date((data.next_due||localToday())+"T12:00:00");const day=base.getDate(),targetMonth=base.getMonth()+Number(data.interval_months);base.setDate(1);base.setMonth(targetMonth);const lastDay=new Date(base.getFullYear(),base.getMonth()+1,0).getDate();base.setDate(Math.min(day,lastDay));const next=base.getFullYear()+"-"+String(base.getMonth()+1).padStart(2,"0")+"-"+String(base.getDate()).padStart(2,"0");const {error:updateError}=await client.from("family_home_maintenance").update({last_completed:localToday(),next_due:next}).eq("id",data.id).eq("family_id",activeFamily.id);if(updateError)throw updateError;await loadPhase4();message("Maintenance completed; next date scheduled.");}
      if(maintDelete){const {error}=await client.from("family_home_maintenance").delete().eq("id",maintDelete.dataset.phase17MaintDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();}
      if(assetDelete){const {error}=await client.from("family_home_assets").delete().eq("id",assetDelete.dataset.phase17AssetDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();}
      if(utilityDelete){const {error}=await client.from("family_home_utilities").delete().eq("id",utilityDelete.dataset.phase17UtilityDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();}

      if(trip){const {error}=await client.from("family_trips").delete().eq("id",trip.dataset.deleteTrip).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();message("Trip plan removed.");}
      if(pet){const {error}=await client.from("family_pets").delete().eq("id",pet.dataset.deletePet).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();message("Pet profile removed.");}
      if(care){const {error}=await client.from("family_pet_care_logs").update({completed_at:new Date().toISOString()}).eq("id",care.dataset.careComplete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();message("Pet care marked complete.");}
    }catch(err){fail(err);}
  });



  function hdate(y,m,d){return new Date(y,m-1,d,12);}
  function hnth(y,m,w,n){const d=new Date(y,m-1,1,12);d.setDate(1+(w-d.getDay()+7)%7+(n-1)*7);return d;}
  function hlast(y,m,w){const d=new Date(y,m,0,12);d.setDate(d.getDate()-(d.getDay()-w+7)%7);return d;}
  function heaster(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),mo=Math.floor((h+l-7*m+114)/31),day=(h+l-7*m+114)%31+1;return hdate(y,mo,day);}
  function holidays(){
    const today=new Date(),out=[];
    for(let y=today.getFullYear();y<=today.getFullYear()+1;y++){const easter=heaster(y),gf=new Date(easter);gf.setDate(gf.getDate()-2);const list=[["New Year's Day",hdate(y,1,1)],["Martin Luther King Jr. Day",hnth(y,1,1,3)],["Valentine's Day",hdate(y,2,14)],["Presidents' Day",hnth(y,2,1,3)],["St. Patrick's Day",hdate(y,3,17)],["Good Friday",gf],["Easter",easter],["Mother's Day",hnth(y,5,0,2)],["Memorial Day",hlast(y,5,1)],["Juneteenth",hdate(y,6,19)],["Father's Day",hnth(y,6,0,3)],["Independence Day",hdate(y,7,4)],["Labor Day",hnth(y,9,1,1)],["Halloween",hdate(y,10,31)],["Veterans Day",hdate(y,11,11)],["Thanksgiving",hnth(y,11,4,4)],["Christmas Eve",hdate(y,12,24)],["Christmas",hdate(y,12,25)],["New Year's Eve",hdate(y,12,31)]];list.forEach(([title,date])=>out.push({title,date}));}
    return out.filter(x=>x.date>=new Date(today.getFullYear(),today.getMonth(),today.getDate())).sort((a,b)=>a.date-b.date).slice(0,18);
  }
  async function loadPhase6(){
    if(!activeFamily||!user)return;const fid=activeFamily.id;
    const [dates,wishes,traditions,members]=await Promise.all([
      client.from("family_special_dates").select("id,title,occasion_type,occasion_date,member_id,repeats_annually,notes,created_by").eq("family_id",fid).order("occasion_date"),
      client.from("family_wishlists").select("id,member_id,title,details,item_url,occasion,status,created_by,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(80),
      client.from("family_traditions").select("id,title,description,season,tradition_date,repeats_annually,created_by").eq("family_id",fid).order("tradition_date"),
      client.from("family_members").select("user_id,display_name").eq("family_id",fid).eq("status","active").order("display_name")]);
    for(const r of [dates,wishes,traditions,members])if(r.error)throw r.error;
    const mn=id=>members.data.find(m=>m.user_id===id)?.display_name||"Family";
    $("special-date-member").innerHTML='<option value="">Family-wide</option>'+members.data.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    const norm=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate(),12),days=d=>Math.ceil((norm(d)-norm(new Date()))/86400000),label=d=>new Intl.DateTimeFormat(undefined,{month:"long",day:"numeric",year:"numeric"}).format(d);
    const hol=holidays();$("holiday-count").textContent=hol.length+" upcoming";
    $("holiday-list").innerHTML=hol.map(x=>'<div class="holiday-item"><div class="holiday-item-main"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(label(x.date))+'</small></div><span class="countdown">'+(days(x.date)===0?"Today":days(x.date)===1?"Tomorrow":days(x.date)+" days")+'</span></div>').join("")||'<p class="muted">Nothing coming up.</p>';
    const upcoming=raw=>{let d=new Date(raw+"T12:00:00");d.setFullYear(new Date().getFullYear());if(norm(d)<norm(new Date()))d.setFullYear(d.getFullYear()+1);return d;};
    const ds=dates.data.map(x=>({...x,next:upcoming(x.occasion_date)})).sort((a,b)=>a.next-b.next);$("special-date-count").textContent=ds.length+" dates";
    $("special-date-list").innerHTML=ds.map(x=>'<div class="holiday-item special-date-card"><div class="holiday-item-main"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.occasion_type)+' · '+escapeHtml(x.member_id?mn(x.member_id):"Family-wide")+' · '+escapeHtml(label(x.next))+(x.notes?' · '+escapeHtml(x.notes):'')+'</small></div><span class="countdown">'+days(x.next)+' days</span>'+(x.created_by===user.id||["owner","admin","adult"].includes(activeFamily.role)?'<button type="button" class="text-button small-button" data-sd-delete="'+escapeHtml(x.id)+'">×</button>':'')+'</div>').join("")||'<p class="muted">Add birthdays, anniversaries or milestones.</p>';
    $("wishlist-count").textContent=wishes.data.length+" ideas";
    $("wishlist-list").innerHTML=wishes.data.map(x=>'<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(mn(x.member_id))+(x.occasion?' · '+escapeHtml(x.occasion):'')+' · '+escapeHtml(x.status)+'</small>'+(x.details?'<p>'+escapeHtml(x.details)+'</p>':'')+(x.item_url?'<a class="wish-link" href="'+escapeHtml(x.item_url)+'" target="_blank" rel="noopener">Open gift idea</a>':'')+'</div>'+(x.member_id===user.id||["owner","admin","adult"].includes(activeFamily.role)?'<div class="personal-actions">'+(x.status!=="received"?'<button class="text-button small-button" data-wish-received="'+escapeHtml(x.id)+'">Received</button>':'')+'<button class="text-button small-button" data-wish-delete="'+escapeHtml(x.id)+'">×</button></div>':'')+'</div>').join("")||'<p class="muted">No gift ideas saved.</p>';
    $("tradition-count").textContent=traditions.data.length+" traditions";
    $("tradition-list").innerHTML=traditions.data.map(x=>'<article class="tradition-card"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.season)+(x.tradition_date?' · '+escapeHtml(x.tradition_date):'')+(x.repeats_annually?' · Annual':'')+'</small>'+(x.description?'<p>'+escapeHtml(x.description)+'</p>':'')+(x.created_by===user.id||["owner","admin","adult"].includes(activeFamily.role)?'<button type="button" class="text-button small-button" data-tradition-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">Add traditions to keep family memories alive.</p>';
  }
  $("special-date-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_special_dates").insert({family_id:activeFamily.id,title:$("special-date-title").value.trim(),occasion_type:$("special-date-type").value,occasion_date:$("special-date").value,member_id:$("special-date-member").value||null,repeats_annually:$("special-date-repeat").checked,notes:$("special-date-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();$("special-date-repeat").checked=true;await loadPhase6();message("Special date saved.");}catch(err){fail(err);}});
  $("wishlist-form").addEventListener("submit",async e=>{e.preventDefault();try{const url=$("wishlist-url").value.trim();if(url&&!/^https:\/\//i.test(url))throw new Error("Links must start with https://.");const {error}=await client.from("family_wishlists").insert({family_id:activeFamily.id,member_id:user.id,title:$("wishlist-title").value.trim(),details:$("wishlist-details").value.trim(),item_url:url,occasion:$("wishlist-occasion").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase6();message("Wish list item added.");}catch(err){fail(err);}});
  $("tradition-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_traditions").insert({family_id:activeFamily.id,title:$("tradition-title").value.trim(),description:$("tradition-description").value.trim(),season:$("tradition-season").value.trim()||"Anytime",tradition_date:$("tradition-date").value||null,repeats_annually:$("tradition-repeat").checked,created_by:user.id});if(error)throw error;e.target.reset();$("tradition-repeat").checked=true;await loadPhase6();message("Tradition saved.");}catch(err){fail(err);}});
  document.addEventListener("click",async e=>{const sd=e.target.closest("[data-sd-delete]"),wd=e.target.closest("[data-wish-delete]"),wr=e.target.closest("[data-wish-received]"),td=e.target.closest("[data-tradition-delete]");try{if(sd){const {error}=await client.from("family_special_dates").delete().eq("id",sd.dataset.sdDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase6();message("Date removed.");}if(wd){const {error}=await client.from("family_wishlists").delete().eq("id",wd.dataset.wishDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase6();message("Wish removed.");}if(wr){const {error}=await client.from("family_wishlists").update({status:"received"}).eq("id",wr.dataset.wishReceived).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase6();message("Marked received.");}if(td){const {error}=await client.from("family_traditions").delete().eq("id",td.dataset.traditionDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase6();message("Tradition removed.");}}catch(err){fail(err);}});


  const money=value=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(value)||0);
  const financeAdult=()=>!!activeFamily&&["owner","admin","adult"].includes(activeFamily.role);
  async function loadPhase7(){
    const section=$("family-finance");if(!section)return;
    section.classList.toggle("finance-hidden",!financeAdult());
    if(!financeAdult())return;
    const fid=activeFamily.id,month=$("budget-month").value||localToday().slice(0,7),monthStart=month+"-01",monthEnd=new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).toISOString().slice(0,10);
    const [budgets,entries,bills,savings]=await Promise.all([
      client.from("family_monthly_budgets").select("id,month_start,category,planned_amount").eq("family_id",fid).eq("month_start",monthStart).order("category"),
      client.from("family_budget_entries").select("id,entry_type,category,amount,entry_date,description,created_by").eq("family_id",fid).gte("entry_date",monthStart).lte("entry_date",monthEnd).order("entry_date",{ascending:false}).limit(100),
      client.from("family_bills").select("id,title,amount,due_date,recurrence,status,paid_at,notes").eq("family_id",fid).order("due_date").limit(100),
      client.from("family_savings_goals").select("id,title,target_amount,current_amount,target_date,notes").eq("family_id",fid).order("target_date")]);
    for(const result of [budgets,entries,bills,savings])if(result.error)throw result.error;
    const planned=budgets.data.reduce((s,x)=>s+Number(x.planned_amount),0),spent=entries.data.filter(x=>x.entry_type==="expense").reduce((s,x)=>s+Number(x.amount),0),income=entries.data.filter(x=>x.entry_type==="income").reduce((s,x)=>s+Number(x.amount),0);
    $("finance-planned").textContent=money(planned);$("finance-spent").textContent=money(spent);$("finance-income").textContent=money(income);$("finance-remaining").textContent=money(planned-spent);
    $("budget-count").textContent=budgets.data.length+" categories";
    $("budget-list").innerHTML=budgets.data.map(x=>{const actual=entries.data.filter(e=>e.entry_type==="expense"&&e.category.toLowerCase()===x.category.toLowerCase()).reduce((s,e)=>s+Number(e.amount),0),pct=Number(x.planned_amount)>0?Math.min(100,actual/Number(x.planned_amount)*100):0;return '<div class="finance-row"><div class="finance-row-main"><strong>'+escapeHtml(x.category)+'</strong><small>'+money(actual)+' spent of '+money(x.planned_amount)+'</small><div class="finance-progress"><span style="width:'+pct+'%"></span></div></div><div class="finance-actions"><span class="finance-amount">'+money(x.planned_amount-actual)+'</span><button type="button" class="text-button small-button" data-budget-delete="'+escapeHtml(x.id)+'">×</button></div></div>';}).join("")||'<p class="muted">Add monthly categories to build your household budget.</p>';
    $("entry-count").textContent=entries.data.length+" this month";
    $("budget-entry-list").innerHTML=entries.data.map(x=>'<div class="finance-row"><div class="finance-row-main"><strong>'+escapeHtml(x.category)+'</strong><small>'+escapeHtml(x.entry_date)+(x.description?' · '+escapeHtml(x.description):'')+'</small></div><div class="finance-actions"><span class="finance-amount '+(x.entry_type==="income"?"finance-positive":"finance-negative")+'">'+(x.entry_type==="income"?"+":"−")+money(x.amount)+'</span><button type="button" class="text-button small-button" data-entry-delete="'+escapeHtml(x.id)+'">×</button></div></div>').join("")||'<p class="muted">No transactions recorded for this month.</p>';
    const today=localToday();
    $("bill-count").textContent=bills.data.filter(x=>x.status==="unpaid").length+" unpaid";
    $("bill-list").innerHTML=bills.data.map(x=>'<div class="finance-row"><div class="finance-row-main"><strong>'+escapeHtml(x.title)+'</strong><small>'+money(x.amount)+' · Due '+escapeHtml(x.due_date)+' · '+escapeHtml(x.recurrence.replace("_"," "))+'</small></div><div class="finance-actions"><span class="finance-status '+(x.status==="paid"?"paid":x.due_date<today?"overdue":"")+'">'+(x.status==="paid"?"Paid":x.due_date<today?"Overdue":"Unpaid")+'</span>'+(x.status==="unpaid"?'<button type="button" class="text-button small-button" data-bill-paid="'+escapeHtml(x.id)+'">Mark paid</button>':'<button type="button" class="text-button small-button" data-bill-unpaid="'+escapeHtml(x.id)+'">Undo</button>')+'<button type="button" class="text-button small-button" data-bill-delete="'+escapeHtml(x.id)+'">×</button></div></div>').join("")||'<p class="muted">No bills added yet.</p>';
    $("savings-count").textContent=savings.data.length+" goals";
    $("savings-list").innerHTML=savings.data.map(x=>{const pct=Math.min(100,Number(x.current_amount)/Number(x.target_amount)*100);return '<div class="finance-row"><div class="finance-row-main"><strong>'+escapeHtml(x.title)+'</strong><small>'+money(x.current_amount)+' saved of '+money(x.target_amount)+(x.target_date?' · Target '+escapeHtml(x.target_date):'')+'</small><div class="finance-progress"><span style="width:'+pct+'%"></span></div>'+(x.notes?'<small>'+escapeHtml(x.notes)+'</small>':'')+'</div><div class="finance-actions"><span class="finance-amount">'+Math.round(pct)+'%</span><button type="button" class="text-button small-button" data-savings-add="'+escapeHtml(x.id)+'">Add funds</button><button type="button" class="text-button small-button" data-savings-delete="'+escapeHtml(x.id)+'">×</button></div></div>';}).join("")||'<p class="muted">Create a shared savings goal for something your family is looking forward to.</p>';
  }
  $("budget-month").value=localToday().slice(0,7);$("entry-date").value=localToday();
  $("budget-month").addEventListener("change",()=>loadPhase7().catch(fail));
  $("budget-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!financeAdult())throw new Error("Adult family access is required.");const month=$("budget-month").value+"-01",category=$("budget-category").value.trim(),amount=Number($("budget-amount").value);const {error}=await client.from("family_monthly_budgets").upsert({family_id:activeFamily.id,month_start:month,category,planned_amount:amount,created_by:user.id},{onConflict:"family_id,month_start,category"});if(error)throw error;e.target.reset();$("budget-month").value=month.slice(0,7);await loadPhase7();message("Budget category saved.");}catch(err){fail(err);}});
  $("budget-entry-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!financeAdult())throw new Error("Adult family access is required.");const {error}=await client.from("family_budget_entries").insert({family_id:activeFamily.id,entry_type:$("entry-type").value,category:$("entry-category").value.trim(),amount:Number($("entry-amount").value),entry_date:$("entry-date").value,description:$("entry-description").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();$("entry-date").value=localToday();await loadPhase7();message("Transaction recorded.");}catch(err){fail(err);}});
  $("bill-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!financeAdult())throw new Error("Adult family access is required.");const {error}=await client.from("family_bills").insert({family_id:activeFamily.id,title:$("bill-title").value.trim(),amount:Number($("bill-amount").value),due_date:$("bill-due").value,recurrence:$("bill-recurrence").value,notes:$("bill-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase7();message("Bill added.");}catch(err){fail(err);}});
  $("savings-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!financeAdult())throw new Error("Adult family access is required.");const {error}=await client.from("family_savings_goals").insert({family_id:activeFamily.id,title:$("savings-title").value.trim(),target_amount:Number($("savings-target").value),current_amount:Number($("savings-current").value||0),target_date:$("savings-date").value||null,notes:$("savings-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();$("savings-current").value="0";await loadPhase7();message("Savings goal created.");}catch(err){fail(err);}});
  document.addEventListener("click",async e=>{const bd=e.target.closest("[data-budget-delete]"),ed=e.target.closest("[data-entry-delete]"),bp=e.target.closest("[data-bill-paid]"),bu=e.target.closest("[data-bill-unpaid]"),bx=e.target.closest("[data-bill-delete]"),sa=e.target.closest("[data-savings-add]"),sx=e.target.closest("[data-savings-delete]");try{if(bd){const {error}=await client.from("family_monthly_budgets").delete().eq("id",bd.dataset.budgetDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase7();message("Budget category removed.");}if(ed){const {error}=await client.from("family_budget_entries").delete().eq("id",ed.dataset.entryDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase7();message("Transaction removed.");}if(bp||bu){const id=(bp||bu).dataset.billPaid||(bp||bu).dataset.billUnpaid,{error}=await client.from("family_bills").update({status:bp?"paid":"unpaid",paid_at:bp?new Date().toISOString():null}).eq("id",id).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase7();message(bp?"Bill marked paid.":"Payment status reset.");}if(bx){const {error}=await client.from("family_bills").delete().eq("id",bx.dataset.billDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase7();message("Bill removed.");}if(sa){const amount=Number(prompt("How much would you like to add to this savings goal?"));if(!Number.isFinite(amount)||amount<=0)return;const {data,error}=await client.from("family_savings_goals").select("current_amount").eq("id",sa.dataset.savingsAdd).eq("family_id",activeFamily.id).single();if(error)throw error;const updated=await client.from("family_savings_goals").update({current_amount:Number(data.current_amount)+amount}).eq("id",sa.dataset.savingsAdd).eq("family_id",activeFamily.id);if(updated.error)throw updated.error;await loadPhase7();message("Savings progress updated.");}if(sx){const {error}=await client.from("family_savings_goals").delete().eq("id",sx.dataset.savingsDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase7();message("Savings goal removed.");}}catch(err){fail(err);}});






async function loadPhase25(){
 if(!activeFamily||!user)return;
 const fid=activeFamily.id;
 const [activities,challenges]=await Promise.all([
  client.from("family_recreation_activities").select("id,category,title,details,status,planned_for,location,estimated_cost,created_by,created_at").eq("family_id",fid).order("planned_for",{ascending:true}).order("created_at",{ascending:false}),
  client.from("family_recreation_challenges").select("id,title,details,starts_on,ends_on,goal,progress,status,created_by,created_at").eq("family_id",fid).order("created_at",{ascending:false})
 ]);
 if(activities.error)throw activities.error;if(challenges.error)throw challenges.error;
 const canManage=["owner","admin","adult"].includes(activeFamily.role);
 const labels={movie_night:"Movie night",game_night:"Game night",hobby:"Hobby",sports:"Sports",outdoor:"Outdoor",local_outing:"Local outing",other:"Other"};
 const filter=$("phase25-filter").value;
 const rows=activities.data.filter(x=>filter==="all"||x.status===filter);
 $("phase25-activity-list").innerHTML=rows.map(x=>'<article class="phase25-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(labels[x.category]||x.category)+' · '+escapeHtml(x.status)+(x.planned_for?' · '+escapeHtml(x.planned_for):' · Date not set')+(x.location?' · '+escapeHtml(x.location):'')+(x.estimated_cost!==null?' · '+money(x.estimated_cost):'')+'</small>'+(x.details?'<p>'+escapeHtml(x.details)+'</p>':'')+'</div><div class="phase25-item-actions">'+(x.status!=="completed"?'<button type="button" class="text-button small-button" data-phase25-complete="'+escapeHtml(x.id)+'">Mark complete</button>':'<span class="phase25-done">Completed ✓</span>')+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase25-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</div></article>').join("")||'<p class="muted">No activities in this view yet. Add your first family plan.</p>';
 $("phase25-challenge-list").innerHTML=challenges.data.map(x=>'<article class="phase25-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.status)+(x.starts_on?' · Starts '+escapeHtml(x.starts_on):'')+(x.ends_on?' · Ends '+escapeHtml(x.ends_on):'')+'</small>'+(x.details?'<p>'+escapeHtml(x.details)+'</p>':'')+'<div class="phase25-progress"><span style="width:'+Math.min(100,Math.round(x.progress/x.goal*100))+'%"></span></div><small>'+x.progress+' of '+x.goal+' completed</small></div><div class="phase25-item-actions">'+(x.status==="active"&&x.progress<x.goal?'<button type="button" class="text-button small-button" data-phase25-progress="'+escapeHtml(x.id)+'">Add progress</button>':'')+(x.status!=="completed"?'<button type="button" class="text-button small-button" data-phase25-challenge-done="'+escapeHtml(x.id)+'">Finish</button>':'<span class="phase25-done">Achieved ✓</span>')+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase25-challenge-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</div></article>').join("")||'<p class="muted">Create a friendly family challenge to get started.</p>';
}

async function loadPhase26(){
 if(!activeFamily||!user)return;
 const fid=activeFamily.id;
 const [projects,logs,members]=await Promise.all([
  client.from("family_community_projects").select("id,project_type,title,details,organization,location,starts_on,ends_on,status,target_amount,target_hours,created_by,created_at").eq("family_id",fid).order("starts_on",{ascending:true}).order("created_at",{ascending:false}),
  client.from("family_community_logs").select("id,project_id,activity_type,title,details,activity_date,hours,amount,organization,member_id,created_by,created_at").eq("family_id",fid).order("activity_date",{ascending:false}).limit(100),
  client.from("family_members").select("id,display_name").eq("family_id",fid).eq("status","active")
 ]);
 if(projects.error)throw projects.error;if(logs.error)throw logs.error;if(members.error)throw members.error;
 const p=projects.data,l=logs.data,m=members.data;
 const canManage=["owner","admin","adult"].includes(activeFamily.role);
 const types={volunteer:"Volunteer opportunity",community_service:"Community service",fundraiser:"Fundraiser",family_help:"Helping relatives",giving_goal:"Family giving goal",opportunity:"Opportunity"};
 const logTypes={volunteer_hours:"Volunteer hours",donation:"Donation",fundraising:"Fundraising",helping_relative:"Helping a relative",act_of_kindness:"Act of kindness",community_service:"Community service"};
 const filter=$("phase26-project-filter").value;
 $("phase26-project-list").innerHTML=p.filter(x=>filter==="all"||x.status===filter).map(x=>'<article class="phase26-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(types[x.project_type]||x.project_type)+' · '+escapeHtml(x.status)+(x.starts_on?' · '+escapeHtml(x.starts_on):'')+(x.ends_on?' – '+escapeHtml(x.ends_on):'')+(x.organization?' · '+escapeHtml(x.organization):'')+(x.location?' · '+escapeHtml(x.location):'')+'</small>'+(x.details?'<p>'+escapeHtml(x.details)+'</p>':'')+'<small>'+(x.target_amount!==null?'Giving target: '+money(x.target_amount)+' · ':'')+(x.target_hours!==null?'Volunteer goal: '+x.target_hours+' hours':'')+'</small></div><div class="phase26-actions">'+(x.status!=="completed"?'<button type="button" class="text-button small-button" data-phase26-project-complete="'+escapeHtml(x.id)+'">Mark complete</button>':'<span class="phase25-done">Completed ✓</span>')+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase26-project-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</div></article>').join("")||'<p class="muted">No projects yet. Add an idea or opportunity to get started.</p>';
 $("phase26-log-project").innerHTML='<option value="">No linked project</option>'+p.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.title)+'</option>').join("");
 $("phase26-log-member").innerHTML='<option value="">Family-wide / not specified</option>'+m.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.display_name)+'</option>').join("");
 const hours=l.reduce((n,x)=>n+Number(x.hours||0),0),donations=l.filter(x=>x.activity_type==="donation").reduce((n,x)=>n+Number(x.amount||0),0),acts=l.length;
 $("phase26-total-hours").textContent=hours.toFixed(2).replace(/\.00$/,"");
 $("phase26-total-giving").textContent=money(donations);
 $("phase26-total-acts").textContent=String(acts);
 $("phase26-log-list").innerHTML=l.map(x=>'<article class="phase26-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(logTypes[x.activity_type]||x.activity_type)+' · '+escapeHtml(x.activity_date)+(x.organization?' · '+escapeHtml(x.organization):'')+(x.hours!==null?' · '+x.hours+' hours':'')+(x.amount!==null?' · '+money(x.amount):'')+(x.member_id?' · '+escapeHtml(m.find(y=>y.id===x.member_id)?.display_name||"Family member"):'')+'</small>'+(x.details?'<p>'+escapeHtml(x.details)+'</p>':'')+'</div>'+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase26-log-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No contributions recorded yet. Every small act counts.</p>';
}

async function loadPhase27(){
 if(!activeFamily||!user)return;
 const fid=activeFamily.id;
 const [skills,resources,sessions,members]=await Promise.all([
  client.from("family_member_skills").select("id,member_id,skill_name,category,proficiency,willing_to_teach,description,created_by,created_at").eq("family_id",fid).order("category").order("skill_name"),
  client.from("family_knowledge_resources").select("id,title,category,resource_type,description,content,resource_url,created_by,created_at").eq("family_id",fid).order("created_at",{ascending:false}),
  client.from("family_skill_sessions").select("id,title,details,session_type,teacher_member_id,learner_member_id,skill_id,scheduled_for,location,status,created_by,created_at").eq("family_id",fid).order("scheduled_for",{ascending:true}),
  client.from("family_members").select("id,display_name").eq("family_id",fid).eq("status","active")
 ]);
 if(skills.error)throw skills.error;if(resources.error)throw resources.error;if(sessions.error)throw sessions.error;if(members.error)throw members.error;
 const s=skills.data,r=resources.data,t=sessions.data,m=members.data;
 const canManage=["owner","admin","adult"].includes(activeFamily.role);
 const memberName=id=>m.find(x=>x.id===id)?.display_name||"Family member";
 const levels={learning:"Learning",beginner:"Beginner",intermediate:"Intermediate",advanced:"Advanced",expert:"Expert"};
 const resourceTypes={guide:"Guide",how_to:"How-to",document:"Document",video:"Video",link:"Website link",recipe:"Recipe",tip:"Helpful tip",other:"Other"};
 const sessionTypes={workshop:"Workshop",mentoring:"Mentoring",skill_share:"Skill sharing",family_learning:"Family learning"};
 const safeResourceUrl=value=>{try{const url=new URL(value);return ["http:","https:"].includes(url.protocol)?url.href:"";}catch{return "";}};
 const fillMembers=(id,placeholder)=>$(id).innerHTML='<option value="">'+placeholder+'</option>'+m.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.display_name)+'</option>').join("");
 fillMembers("phase27-skill-member","Choose a family member");
 fillMembers("phase27-session-teacher","Choose a teacher / mentor");
 fillMembers("phase27-session-learner","Choose a learner");
 $("phase27-session-skill").innerHTML='<option value="">Not linked to a listed skill</option>'+s.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(memberName(x.member_id)+" — "+x.skill_name)+'</option>').join("");
 $("phase27-skill-list").innerHTML=s.map(x=>'<article class="phase27-item"><div><strong>'+escapeHtml(x.skill_name)+'</strong><small>'+escapeHtml(memberName(x.member_id))+' · '+escapeHtml(x.category||"Other")+' · '+escapeHtml(levels[x.proficiency]||x.proficiency)+(x.willing_to_teach?' · Willing to teach':'')+'</small>'+(x.description?'<p>'+escapeHtml(x.description)+'</p>':'')+'</div>'+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase27-skill-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No skills listed yet. Add a talent or something you are learning.</p>';
 $("phase27-resource-list").innerHTML=r.map(x=>'<article class="phase27-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.category||"General")+' · '+escapeHtml(resourceTypes[x.resource_type]||x.resource_type)+'</small>'+(x.description?'<p>'+escapeHtml(x.description)+'</p>':'')+(x.content?'<details><summary>Read notes / instructions</summary><p class="phase27-content">'+escapeHtml(x.content)+'</p></details>':'')+(safeResourceUrl(x.resource_url)?'<p><a href="'+escapeHtml(safeResourceUrl(x.resource_url))+'" target="_blank" rel="noopener noreferrer">Open related resource ↗</a></p>':'')+'</div>'+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase27-resource-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">The family knowledge library is empty. Save a guide, recipe, tip or how-to.</p>';
 $("phase27-session-list").innerHTML=t.map(x=>'<article class="phase27-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(sessionTypes[x.session_type]||x.session_type)+' · '+escapeHtml(x.status)+(x.scheduled_for?' · '+escapeHtml(new Date(x.scheduled_for).toLocaleString()):'')+(x.teacher_member_id?' · Mentor: '+escapeHtml(memberName(x.teacher_member_id)):'')+(x.learner_member_id?' · Learner: '+escapeHtml(memberName(x.learner_member_id)):'')+(x.location?' · '+escapeHtml(x.location):'')+'</small>'+(x.details?'<p>'+escapeHtml(x.details)+'</p>':'')+'</div><div class="phase27-actions">'+(x.status!=="completed"&&x.status!=="cancelled"?'<button type="button" class="text-button small-button" data-phase27-session-done="'+escapeHtml(x.id)+'">Mark complete</button>':'')+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase27-session-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</div></article>').join("")||'<p class="muted">No learning sessions scheduled yet.</p>';
}


async function loadPhase28(){
 if(!activeFamily||!user)return;
 const fid=activeFamily.id;
 const [people,rels,records,stories,members]=await Promise.all([
  client.from("family_ancestors").select("*").eq("family_id",fid).order("full_name"),
  client.from("family_ancestor_relationships").select("*").eq("family_id",fid).order("created_at",{ascending:false}),
  client.from("family_history_records").select("*").eq("family_id",fid).order("record_date",{ascending:false}),
  client.from("family_oral_histories").select("*").eq("family_id",fid).order("recorded_on",{ascending:false}),
  client.from("family_members").select("id,display_name").eq("family_id",fid).eq("status","active")
 ]);
 for(const q of [people,rels,records,stories,members])if(q.error)throw q.error;
 const p=people.data, rel=rels.data, rec=records.data, st=stories.data;
 const canManage=["owner","admin","adult"].includes(activeFamily.role);
 const byId=id=>p.find(x=>x.id===id);
 const personName=id=>byId(id)?.full_name||"Family member";
 const options='<option value="">Not linked to a person</option>'+p.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.full_name)+'</option>').join("");
 $("phase28-record-person").innerHTML=options;
 $("phase28-story-person").innerHTML=options;
 $("phase28-rel-person").innerHTML='<option value="">Choose a person</option>'+p.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.full_name)+'</option>').join("");
 $("phase28-rel-related").innerHTML='<option value="">Choose related person</option>'+p.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.full_name)+'</option>').join("");
 $("phase28-people-list").innerHTML=p.map(x=>'<article class="phase28-item"><div><strong>'+escapeHtml(x.full_name)+'</strong><small>'+escapeHtml(x.generation_label||"Family ancestor")+(x.birth_date?' · Born '+escapeHtml(x.birth_date):'')+(x.death_date?' · Died '+escapeHtml(x.death_date):'')+'</small>'+(x.birth_place?'<small>Birthplace: '+escapeHtml(x.birth_place)+'</small>':'')+(x.biography?'<p>'+escapeHtml(x.biography)+'</p>':'')+'</div>'+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase28-person-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No family ancestors have been added yet.</p>';
 const relTypes={parent:"Parent",child:"Child",spouse:"Spouse / partner",sibling:"Sibling",grandparent:"Grandparent",grandchild:"Grandchild",aunt_uncle:"Aunt / uncle",niece_nephew:"Niece / nephew",cousin:"Cousin",other:"Other"};
 $("phase28-relationships-list").innerHTML=rel.map(x=>'<article class="phase28-item"><div><strong>'+escapeHtml(personName(x.person_id))+' · '+escapeHtml(relTypes[x.relationship_type]||x.relationship_type)+' · '+escapeHtml(personName(x.related_person_id))+'</strong>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase28-rel-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">Add relationships to connect family generations.</p>';
 const recordTypes={photo:"Historical photo",document:"Document",certificate:"Certificate",census:"Census",newspaper:"Newspaper",military:"Military record",immigration:"Immigration record",letter:"Letter",other:"Other"};
 $("phase28-records-list").innerHTML=rec.map(x=>'<article class="phase28-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(recordTypes[x.record_type]||x.record_type)+(x.record_date?' · '+escapeHtml(x.record_date):'')+' · '+escapeHtml(x.ancestor_id?personName(x.ancestor_id):"Family archive")+'</small>'+(x.source_name?'<small>Source: '+escapeHtml(x.source_name)+'</small>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+(safeHistoryUrl(x.source_url)?'<p><a href="'+escapeHtml(safeHistoryUrl(x.source_url))+'" target="_blank" rel="noopener noreferrer">Open source ↗</a></p>':'')+(safeHistoryUrl(x.storage_url)?'<p><a href="'+escapeHtml(safeHistoryUrl(x.storage_url))+'" target="_blank" rel="noopener noreferrer">View attached item ↗</a></p>':'')+'</div>'+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase28-record-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No historical records have been saved.</p>';
 $("phase28-stories-list").innerHTML=st.map(x=>'<article class="phase28-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>Storyteller: '+escapeHtml(x.storyteller_name)+(x.recorded_on?' · '+escapeHtml(x.recorded_on):'')+(x.related_ancestor_id?' · About '+escapeHtml(personName(x.related_ancestor_id)):'')+'</small>'+(x.story_text?'<details><summary>Read family story</summary><p class="phase28-story">'+escapeHtml(x.story_text)+'</p></details>':'')+(safeHistoryUrl(x.audio_url)?'<p><a href="'+escapeHtml(safeHistoryUrl(x.audio_url))+'" target="_blank" rel="noopener noreferrer">Listen to recording ↗</a></p>':'')+'</div>'+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-phase28-story-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">Preserve a relative’s memories and stories for future generations.</p>';
 $("phase28-people-count").textContent=p.length+" people";
 $("phase28-record-count").textContent=rec.length+" records";
 $("phase28-story-count").textContent=st.length+" stories";
}
function safeHistoryUrl(value){try{const u=new URL(value);return ["http:","https:"].includes(u.protocol)?u.href:"";}catch{return "";}}

async function loadPhase19(){
 if(!activeFamily||!user)return;
 const fid=activeFamily.id,adult=["owner","admin","adult"].includes(activeFamily.role);
 const [v,m,l,members]=await Promise.all([
 client.from("family_vehicles").select("*").eq("family_id",fid).order("vehicle_name"),
 client.from("family_vehicle_maintenance").select("*").eq("family_id",fid).order("due_date"),
 client.from("family_vehicle_logs").select("*").eq("family_id",fid).order("log_date",{ascending:false}).limit(60),
 client.from("family_members").select("user_id,display_name").eq("family_id",fid).eq("status","active").order("display_name")]);
 for(const x of [v,m,l,members])if(x.error)throw x.error;
 document.querySelectorAll(".phase19-manager-form").forEach(x=>x.classList.toggle("hidden",!adult));
 const people=Object.fromEntries(members.data.map(x=>[x.user_id,x.display_name]));
 const opts=v.data.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.vehicle_name)+'</option>').join("");
 $("phase19-maint-vehicle").innerHTML=opts||'<option value="">Add a vehicle first</option>';
 $("phase19-log-vehicle").innerHTML=opts||'<option value="">Add a vehicle first</option>';
 const drivers=members.data.map(x=>'<option value="'+escapeHtml(x.user_id)+'">'+escapeHtml(x.display_name)+'</option>').join("");
 $("phase19-driver").innerHTML='<option value="">Not assigned</option>'+drivers;$("phase19-drivers").innerHTML=drivers;
 const today=localToday(),soon=d=>d&&d>=today&&d<=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
 $("phase19-vehicle-list").innerHTML=v.data.map(x=>{
 const flags=[x.registration_expires?'<span class="phase19-date '+(x.registration_expires<today?'overdue':soon(x.registration_expires)?'soon':'')+'">Registration '+escapeHtml(x.registration_expires)+'</span>':'',x.insurance_expires?'<span class="phase19-date '+(x.insurance_expires<today?'overdue':soon(x.insurance_expires)?'soon':'')+'">Insurance '+escapeHtml(x.insurance_expires)+'</span>':''].join("");
 return '<article class="phase19-item"><div><strong>'+escapeHtml(x.vehicle_name)+'</strong><small>'+escapeHtml([x.model_year,x.make,x.model].filter(Boolean).join(" ")||"Vehicle details not entered")+(x.license_plate?' · Plate '+escapeHtml(x.license_plate):'')+(x.odometer!==null?' · '+escapeHtml(String(x.odometer))+' miles':'')+'</small><small>'+escapeHtml(x.fuel_type||"Fuel type not set")+(x.primary_driver?' · Driver: '+escapeHtml(people[x.primary_driver]||"Family member"):'')+'</small><div class="phase19-dates">'+flags+'</div>'+(x.insurance_provider?'<small>Insured by '+escapeHtml(x.insurance_provider)+'</small>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(adult?'<button type="button" class="text-button" data-phase19-vehicle-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>';
 }).join("")||'<p class="muted">No family vehicles added yet.</p>';
 $("phase19-maint-list").innerHTML=m.data.map(x=>{const car=v.data.find(z=>z.id===x.vehicle_id);return '<article class="phase19-item"><div><strong>'+escapeHtml(x.task_title)+'</strong><small>'+escapeHtml(car?.vehicle_name||"Vehicle")+' · '+escapeHtml(x.category)+(x.due_date?' · Due '+escapeHtml(x.due_date):'')+(x.due_odometer?' · At '+escapeHtml(String(x.due_odometer))+' miles':'')+'</small>'+(x.provider?'<small>Provider: '+escapeHtml(x.provider)+'</small>':'')+(x.cost!==null?'<small>Cost: '+Number(x.cost).toFixed(2)+' USD</small>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(adult?'<button type="button" class="text-button" data-phase19-maint-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>';}).join("")||'<p class="muted">No maintenance reminders yet.</p>';
 $("phase19-log-list").innerHTML=l.data.map(x=>{const car=v.data.find(z=>z.id===x.vehicle_id);return '<article class="phase19-item"><div><strong>'+escapeHtml(x.description)+'</strong><small>'+escapeHtml(car?.vehicle_name||"Vehicle")+' · '+escapeHtml(x.log_type)+' · '+escapeHtml(x.log_date)+(x.odometer!==null?' · '+escapeHtml(String(x.odometer))+' miles':'')+'</small>'+(x.amount!==null?'<small>'+Number(x.amount).toFixed(2)+' USD'+(x.quantity!==null?' · Qty '+escapeHtml(String(x.quantity)):'')+'</small>':'')+(x.vendor?'<small>'+escapeHtml(x.vendor)+'</small>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(adult?'<button type="button" class="text-button" data-phase19-log-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>';}).join("")||'<p class="muted">Fuel, repair and expense entries will appear here.</p>';
 const alerts=v.data.flatMap(x=>[{name:x.vehicle_name,type:"Registration",date:x.registration_expires},{name:x.vehicle_name,type:"Insurance",date:x.insurance_expires}]).filter(x=>x.date).sort((a,b)=>a.date.localeCompare(b.date));
 $("phase19-readiness-summary").innerHTML=alerts.length?alerts.map(x=>'<div class="phase19-readiness-row"><strong>'+escapeHtml(x.name)+' · '+escapeHtml(x.type)+'</strong><span class="'+(x.date<today?'overdue':soon(x.date)?'soon':'')+'">'+escapeHtml(x.date)+(x.date<today?' · Expired':soon(x.date)?' · Due soon':'')+'</span></div>').join(""):'No registration or insurance dates recorded yet.';
}
$("phase19-vehicle-form").addEventListener("submit",async e=>{e.preventDefault();try{const yr=$("phase19-year").value,odo=$("phase19-odometer").value;const {error}=await client.from("family_vehicles").insert({family_id:activeFamily.id,vehicle_name:$("phase19-name").value.trim(),model_year:yr?Number(yr):null,make:$("phase19-make").value.trim(),model:$("phase19-model").value.trim(),color:$("phase19-color").value.trim(),license_plate:$("phase19-plate").value.trim(),vin:$("phase19-vin").value.trim(),odometer:odo===""?null:Number(odo),fuel_type:$("phase19-fuel").value,registration_expires:$("phase19-registration").value||null,insurance_expires:$("phase19-insurance-date").value||null,insurance_provider:$("phase19-insurance-provider").value.trim(),insurance_policy_ref:$("phase19-policy").value.trim(),primary_driver:$("phase19-driver").value||null,authorized_drivers:Array.from($("phase19-drivers").selectedOptions).map(x=>x.value),notes:$("phase19-vehicle-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase19();message("Family vehicle saved.");}catch(err){fail(err);}});
$("phase19-maint-form").addEventListener("submit",async e=>{e.preventDefault();try{const d=$("phase19-maint-date").value,mi=$("phase19-maint-mileage").value,c=$("phase19-maint-cost").value;const {error}=await client.from("family_vehicle_maintenance").insert({family_id:activeFamily.id,vehicle_id:$("phase19-maint-vehicle").value,task_title:$("phase19-maint-title").value.trim(),category:$("phase19-maint-category").value,due_date:d||null,due_odometer:mi===""?null:Number(mi),cost:c===""?null:Number(c),provider:$("phase19-maint-provider").value.trim(),notes:$("phase19-maint-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase19();message("Maintenance reminder saved.");}catch(err){fail(err);}});
$("phase19-log-date").value=localToday();
$("phase19-log-form").addEventListener("submit",async e=>{e.preventDefault();try{const o=$("phase19-log-odometer").value,a=$("phase19-log-amount").value,q=$("phase19-log-quantity").value;const {error}=await client.from("family_vehicle_logs").insert({family_id:activeFamily.id,vehicle_id:$("phase19-log-vehicle").value,log_type:$("phase19-log-type").value,log_date:$("phase19-log-date").value,description:$("phase19-log-description").value.trim(),odometer:o===""?null:Number(o),amount:a===""?null:Number(a),quantity:q===""?null:Number(q),vendor:$("phase19-log-vendor").value.trim(),notes:$("phase19-log-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();$("phase19-log-date").value=localToday();await loadPhase19();message("Vehicle log saved.");}catch(err){fail(err);}});
document.addEventListener("click",async e=>{const v=e.target.closest("[data-phase19-vehicle-delete]"),m=e.target.closest("[data-phase19-maint-delete]"),l=e.target.closest("[data-phase19-log-delete]");try{if(v){if(!confirm("Remove this vehicle and its maintenance and log history?"))return;const {error}=await client.from("family_vehicles").delete().eq("id",v.dataset.phase19VehicleDelete).eq("family_id",activeFamily.id);if(error)throw error;}else if(m){const {error}=await client.from("family_vehicle_maintenance").delete().eq("id",m.dataset.phase19MaintDelete).eq("family_id",activeFamily.id);if(error)throw error;}else if(l){const {error}=await client.from("family_vehicle_logs").delete().eq("id",l.dataset.phase19LogDelete).eq("family_id",activeFamily.id);if(error)throw error;}else return;await loadPhase19();}catch(err){fail(err);}});

  var loadPhase20 = async function(){
    if(!activeFamily||!user)return;
    var fid=activeFamily.id,adult=["owner","admin","adult"].includes(activeFamily.role);
    var r=await Promise.all([client.from("family_trips").select("*").eq("family_id",fid),client.from("family_trip_entries").select("*").eq("family_id",fid),client.from("family_trip_checklist").select("*").eq("family_id",fid)]);
    for(var k=0;k<r.length;k++){if(r[k].error)throw r[k].error;}
    var trips=r[0].data,entries=r[1].data,checks=r[2].data;
    document.querySelectorAll(".phase20-manager-form").forEach(function(el){el.classList.toggle("hidden",!adult);});
    var opts=trips.map(function(t){return '<option value="'+escapeHtml(t.id)+'">'+escapeHtml(t.trip_name)+' - '+escapeHtml(t.destination)+'</option>';}).join("")||'<option value="">Create a trip first</option>';
    ["phase20-entry-trip","phase20-check-trip","phase20-memory-trip"].forEach(function(id){$(id).innerHTML=opts;});
    $("phase20-trip-list").innerHTML=trips.map(function(t){return '<div class="phase20-item"><strong>'+escapeHtml(t.trip_name)+'</strong><small>'+escapeHtml(t.destination)+' | '+escapeHtml(t.trip_type)+' | '+escapeHtml(t.start_date||"Dates TBD")+'</small>'+(adult?'<button class="text-button" data-phase20-trip-delete="'+t.id+'">Remove</button>':'')+'</div>';}).join("")||'<p>No trips planned yet.</p>';
    $("phase20-entry-list").innerHTML=entries.filter(function(x){return x.entry_type!=="memory";}).map(function(x){return '<div class="phase20-item"><strong>'+escapeHtml(x.entry_title)+'</strong><small>'+escapeHtml(x.entry_type)+' | '+escapeHtml(x.entry_at||"Date TBD")+'</small>'+(x.location?'<a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(x.location)+'">Map</a>':'')+(adult?'<button class="text-button" data-phase20-entry-delete="'+x.id+'">Remove</button>':'')+'</div>';}).join("")||'<p>No itinerary items yet.</p>';
    $("phase20-check-list").innerHTML=checks.map(function(x){return '<div class="phase20-item"><strong>'+escapeHtml(x.item_title)+'</strong><small>'+escapeHtml(x.category)+'</small>'+(adult?'<button class="text-button" data-phase20-check-toggle="'+x.id+'" data-done="'+x.is_done+'">'+(x.is_done?"Done":"Mark packed")+'</button><button class="text-button" data-phase20-check-delete="'+x.id+'">Remove</button>':'')+'</div>';}).join("")||'<p>No checklist items yet.</p>';
    $("phase20-budget-summary").textContent=trips.map(function(t){var cost=entries.filter(function(x){return x.trip_id===t.id&&x.estimated_cost!==null;}).reduce(function(n,x){return n+Number(x.estimated_cost);},0);return t.trip_name+": estimated $"+cost.toFixed(2)+(t.budget===null?"":" / $"+Number(t.budget).toFixed(2));}).join(" | ")||"Create a trip to see its budget.";
    $("phase20-memory-list").innerHTML=entries.filter(function(x){return x.entry_type==="memory";}).map(function(x){return '<div class="phase20-item"><strong>'+escapeHtml(x.entry_title)+'</strong><p>'+escapeHtml(x.notes||"")+'</p></div>';}).join("")||'<p>No trip memories saved yet.</p>';
  };
  document.addEventListener("submit",async function(e){
    var f=e.target;if(!f.id||f.id.indexOf("phase20-")!==0)return;e.preventDefault();
    try{var result=null,b=$("phase20-budget").value,cost,date;
      if(f.id==="phase20-trip-form"){result=await client.from("family_trips").insert({family_id:activeFamily.id,trip_name:$("phase20-title").value.trim(),destination:$("phase20-destination").value.trim(),trip_type:$("phase20-type").value,start_date:$("phase20-start").value||null,end_date:$("phase20-end").value||null,budget:b===""?null:Number(b),traveler_count:Number($("phase20-travelers").value||1),notes:$("phase20-notes").value.trim(),created_by:user.id});}
      else if(f.id==="phase20-entry-form"){cost=$("phase20-entry-cost").value;date=$("phase20-entry-date").value;result=await client.from("family_trip_entries").insert({family_id:activeFamily.id,trip_id:$("phase20-entry-trip").value,entry_type:$("phase20-entry-type").value,entry_title:$("phase20-entry-title").value.trim(),entry_at:date?new Date(date).toISOString():null,location:$("phase20-entry-location").value.trim(),confirmation_ref:$("phase20-entry-ref").value.trim(),estimated_cost:cost===""?null:Number(cost),notes:$("phase20-entry-notes").value.trim(),created_by:user.id});}
      else if(f.id==="phase20-check-form"){result=await client.from("family_trip_checklist").insert({family_id:activeFamily.id,trip_id:$("phase20-check-trip").value,item_title:$("phase20-check-title").value.trim(),category:$("phase20-check-category").value,assigned_to:$("phase20-check-assignee").value.trim(),created_by:user.id});}
      else if(f.id==="phase20-memory-form"){result=await client.from("family_trip_entries").insert({family_id:activeFamily.id,trip_id:$("phase20-memory-trip").value,entry_type:"memory",entry_title:$("phase20-memory-title").value.trim(),notes:$("phase20-memory-notes").value.trim(),created_by:user.id});}
      if(result&&result.error)throw result.error;f.reset();await loadPhase20();
    }catch(err){fail(err);}
  });
  document.addEventListener("click",async function(e){
    var t=e.target.closest("[data-phase20-trip-delete]"),a=e.target.closest("[data-phase20-entry-delete]"),d=e.target.closest("[data-phase20-check-delete]"),c=e.target.closest("[data-phase20-check-toggle]"),r;
    try{if(t){if(!confirm("Delete this trip and its itinerary?"))return;r=await client.from("family_trips").delete().eq("id",t.dataset.phase20TripDelete).eq("family_id",activeFamily.id);}
    else if(a)r=await client.from("family_trip_entries").delete().eq("id",a.dataset.phase20EntryDelete).eq("family_id",activeFamily.id);
    else if(d)r=await client.from("family_trip_checklist").delete().eq("id",d.dataset.phase20CheckDelete).eq("family_id",activeFamily.id);
    else if(c)r=await client.from("family_trip_checklist").update({is_done:c.dataset.done!=="true"}).eq("id",c.dataset.phase20CheckToggle).eq("family_id",activeFamily.id);
    else return;if(r.error)throw r.error;await loadPhase20();}catch(err){fail(err);}
  });

  async function loadPhase23(){
    if(!activeFamily||!user)return;
    const fid=activeFamily.id;
    const results=await Promise.all([client.from("family_celebrations").select("*").eq("family_id",fid).order("occasion_date"),client.from("family_gift_plans").select("*").eq("family_id",fid).order("created_at",{ascending:false}),client.from("family_members").select("user_id,display_name,birthday").eq("family_id",fid).eq("status","active")]);
    for(const r of results){if(r.error)throw r.error;}
    const occasions=results[0].data||[],gifts=results[1].data||[],members=results[2].data||[];
    const memberName=id=>{const m=members.find(x=>x.user_id===id);return m?m.display_name:"Family member";};
    const opts=members.map(m=>"<option value=\""+m.user_id+"\">"+escapeHtml(m.display_name)+"</option>").join("");
    $("phase23-member").innerHTML="<option value=\"\">Whole family</option>"+opts;
    $("phase23-recipient").innerHTML="<option value=\"\">Not assigned</option>"+opts;
    $("phase23-gift-occasion").innerHTML="<option value=\"\">No linked occasion</option>"+occasions.map(o=>"<option value=\""+o.id+"\">"+escapeHtml(o.title)+"</option>").join("");
    const labels={birthday:"Birthday",anniversary:"Anniversary",holiday:"Holiday",reunion:"Family reunion",annual_event:"Annual celebration",tradition:"Tradition",recipe:"Recipe",special_occasion:"Special occasion"};
    const today=new Date();today.setHours(0,0,0,0);
    const dates=occasions.map(o=>{if(!o.occasion_date)return null;let d=new Date(o.occasion_date+"T12:00:00");if(o.recurrence==="yearly"){d.setFullYear(today.getFullYear());if(d<today)d.setFullYear(today.getFullYear()+1);}return {o:o,d:d};}).filter(x=>x&&x.d>=today).sort((a,b)=>a.d-b.d);
    const birthdays=members.filter(m=>m.birthday).map(m=>{const b=new Date(m.birthday+"T12:00:00");let d=new Date(today.getFullYear(),b.getMonth(),b.getDate(),12);if(d<today)d.setFullYear(today.getFullYear()+1);return {title:m.display_name+" birthday",date:d,type:"Birthday"};});
    const calendar=dates.map(x=>({title:x.o.title,date:x.d,type:labels[x.o.occasion_type]||x.o.occasion_type})).concat(birthdays).sort((a,b)=>a.date-b.date);
    $("phase23-calendar").innerHTML=calendar.map(x=>"<article class=\"phase23-list-item\"><strong>"+escapeHtml(x.title)+"</strong><small>"+escapeHtml(x.type)+" · "+x.date.toLocaleDateString()+"</small></article>").join("")||"<p class=\"muted\">No upcoming celebrations yet.</p>";
    const recipes=occasions.filter(x=>["recipe","tradition","holiday"].includes(x.occasion_type));
    $("phase23-recipe-list").innerHTML=recipes.map(x=>"<article class=\"phase23-list-item\"><strong>"+escapeHtml(x.title)+"</strong><small>"+escapeHtml(labels[x.occasion_type])+"</small>"+(x.details?"<p>"+escapeHtml(x.details)+"</p>":"")+(x.ingredients||x.instructions?"<details><summary>Recipe details</summary><p>"+escapeHtml(x.ingredients||"")+"</p><p>"+escapeHtml(x.instructions||"")+"</p></details>":"")+"</article>").join("")||"<p class=\"muted\">No recipes or traditions yet.</p>";
    $("phase23-stories").innerHTML=occasions.filter(x=>x.details).slice(0,8).map(x=>"<article class=\"phase23-list-item\"><strong>"+escapeHtml(x.title)+"</strong><p>"+escapeHtml(x.details)+"</p></article>").join("")||"<p class=\"muted\">Family stories will appear here.</p>";
    const status={idea:"Idea",considering:"Considering",purchased:"Purchased",wrapped:"Wrapped",given:"Given"};
    $("phase23-gift-list").innerHTML=gifts.map(g=>"<article class=\"phase23-list-item\"><strong>"+escapeHtml(g.gift_idea)+"</strong><small>"+(g.recipient_user_id?"For "+escapeHtml(memberName(g.recipient_user_id)):"Recipient not assigned")+" · "+escapeHtml(status[g.status]||g.status)+(g.budget!==null?" · $"+Number(g.budget).toFixed(2):"")+"</small><p>"+escapeHtml(g.notes||"")+"</p><label>Status <select data-phase23-status=\""+g.id+"\">"+Object.keys(status).map(k=>"<option value=\""+k+"\" "+(g.status===k?"selected":"")+">"+status[k]+"</option>").join("")+"</select></label></article>").join("")||"<p class=\"muted\">No gift ideas yet.</p>";
    $("phase23-count").textContent=occasions.length+birthdays.length;$("phase23-upcoming").textContent=calendar.length;$("phase23-recipes").textContent=recipes.filter(x=>x.occasion_type==="recipe").length;$("phase23-gifts").textContent=gifts.length;
  }
  $("phase23-type").addEventListener("change",()=>{$("phase23-recipe-fields").classList.toggle("hidden",$("phase23-type").value!=="recipe");});
  $("phase23-form").addEventListener("submit",async e=>{e.preventDefault();try{const t=$("phase23-type").value;const {error}=await client.from("family_celebrations").insert({family_id:activeFamily.id,occasion_type:t,title:$("phase23-title").value.trim(),occasion_date:$("phase23-date").value||null,recurrence:$("phase23-repeat").value,member_user_id:$("phase23-member").value||null,location:$("phase23-location").value.trim(),details:$("phase23-details").value.trim(),ingredients:t==="recipe"?$("phase23-ingredients").value.trim():"",instructions:t==="recipe"?$("phase23-instructions").value.trim():"",created_by:user.id});if(error)throw error;e.target.reset();$("phase23-recipe-fields").classList.add("hidden");await loadPhase23();message("Celebration saved.");}catch(err){fail(err);}});
  $("phase23-gift-form").addEventListener("submit",async e=>{e.preventDefault();try{const b=$("phase23-budget").value;const {error}=await client.from("family_gift_plans").insert({family_id:activeFamily.id,occasion_id:$("phase23-gift-occasion").value||null,recipient_user_id:$("phase23-recipient").value||null,gift_idea:$("phase23-gift-idea").value.trim(),budget:b===""?null:Number(b),status:$("phase23-gift-status").value,notes:$("phase23-gift-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase23();message("Gift idea saved.");}catch(err){fail(err);}});
  document.addEventListener("change",async e=>{const t=e.target.closest("[data-phase23-status]");if(!t)return;try{const {error}=await client.from("family_gift_plans").update({status:t.value}).eq("id",t.dataset.phase23Status).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase23();}catch(err){fail(err);}});
  async function loadPhase22(){
    if(!activeFamily||!user)return;
    const fid=activeFamily.id,adult=["owner","admin","adult"].includes(activeFamily.role);
    const [plans,steps,members]=await Promise.all([
      client.from("family_future_plans").select("*").eq("family_id",fid).order("created_at",{ascending:false}),
      client.from("family_future_project_steps").select("*").eq("family_id",fid).order("due_date",{ascending:true}),
      client.from("family_members").select("user_id,display_name,role").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const r of [plans,steps,members])if(r.error)throw r.error;
    const people=members.data,visiblePeople=adult?people:people.filter(m=>m.user_id===user.id);
    const memberOpts=visiblePeople.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    $("phase22-assignee").innerHTML='<option value="">Shared family plan</option>'+memberOpts;
    $("phase22-step-assignee").innerHTML='<option value="">Unassigned</option>'+memberOpts;
    const name=id=>people.find(m=>m.user_id===id)?.display_name||"Family member";
    const labels={dream:"Family dream",bucket_list:"Bucket list",vision:"Vision board",project:"Family project",milestone:"Personal milestone"};
    const statusLabels={planned:"Planned",in_progress:"In progress",completed:"Completed",paused:"Paused"};
    const planById=id=>plans.data.find(p=>p.id===id);
    const stepMarkup=step=>'<article class="phase22-step '+(step.is_completed?'is-done':'')+'"><label class="phase22-step-check"><input type="checkbox" data-phase22-step-toggle="'+step.id+'" '+(step.is_completed?'checked':'')+'><span>'+escapeHtml(step.title)+'</span></label><small>'+(step.assigned_to?escapeHtml(name(step.assigned_to)):"Unassigned")+(step.due_date?' · Due '+escapeHtml(step.due_date):'')+'</small>'+(adult||step.created_by===user.id?'<button class="text-button" data-phase22-step-delete="'+step.id+'">Remove</button>':'')+'</article>';
    const selectedType=$("phase22-filter").value,selectedStatus=$("phase22-status-filter").value;
    const filtered=plans.data.filter(p=>(selectedType==="all"||p.plan_type===selectedType)&&(selectedStatus==="all"||p.status===selectedStatus));
    $("phase22-plan-list").innerHTML=filtered.map(p=>{
      const psteps=steps.data.filter(s=>s.plan_id===p.id),done=psteps.filter(s=>s.is_completed).length;
      return '<article class="phase22-plan-card">'+(p.image_url?'<img class="phase22-inspiration" src="'+escapeHtml(p.image_url)+'" alt="Inspiration for '+escapeHtml(p.title)+'" loading="lazy" referrerpolicy="no-referrer">':'')+'<div class="phase22-plan-head"><div><span class="phase22-type">'+escapeHtml(labels[p.plan_type]||p.plan_type)+'</span><h4>'+escapeHtml(p.title)+'</h4></div><span class="phase22-status">'+escapeHtml(statusLabels[p.status]||p.status)+'</span></div>'+(p.description?'<p>'+escapeHtml(p.description)+'</p>':'')+'<small>'+escapeHtml(p.category)+' · '+escapeHtml(p.assigned_to?name(p.assigned_to):"Shared family plan")+(p.target_date?' · Target '+escapeHtml(p.target_date):'')+'</small><div class="phase22-progress"><span style="width:'+p.progress+'%"></span></div><div class="phase22-progress-row"><small>'+p.progress+'% progress</small><small>'+done+'/'+psteps.length+' steps complete</small></div><div class="phase22-actions">'+(adult||p.created_by===user.id||p.assigned_to===user.id?'<button class="text-button" data-phase22-progress="'+p.id+'" data-progress="'+p.progress+'">+10% progress</button>':'')+(adult||p.created_by===user.id?'<button class="text-button" data-phase22-status="'+p.id+'">Change status</button><button class="text-button" data-phase22-delete="'+p.id+'">Remove</button>':'')+'</div>'+(psteps.length?'<div class="phase22-nested-steps"><strong>Project steps</strong>'+psteps.map(stepMarkup).join("")+'</div>':'')+'</article>';
    }).join("")||'<p class="muted">No plans in this view yet. Add a dream or goal to get started.</p>';
    const available=plans.data.filter(p=>p.plan_type==="project"&&p.status!=="completed");
    $("phase22-step-plan").innerHTML=available.map(p=>'<option value="'+p.id+'">'+escapeHtml(p.title)+'</option>').join("")||'<option value="">Create a family project first</option>';
    const openSteps=steps.data.filter(s=>!s.is_completed);
    $("phase22-step-list").innerHTML=openSteps.map(step=>'<article class="phase22-step"><label class="phase22-step-check"><input type="checkbox" data-phase22-step-toggle="'+step.id+'"><span>'+escapeHtml(step.title)+'</span></label><small>'+escapeHtml(planById(step.plan_id)?.title||"Family project")+' · '+(step.assigned_to?escapeHtml(name(step.assigned_to)):"Unassigned")+(step.due_date?' · '+escapeHtml(step.due_date):'')+'</small>'+(adult||step.created_by===user.id?'<button class="text-button" data-phase22-step-delete="'+step.id+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No outstanding project steps.</p>';
    const milestones=plans.data.filter(p=>p.status==="completed"||p.plan_type==="milestone");
    $("phase22-milestone-list").innerHTML=milestones.map(p=>'<article class="phase22-milestone"><strong>✧ '+escapeHtml(p.title)+'</strong><small>'+escapeHtml(labels[p.plan_type]||p.plan_type)+' · '+escapeHtml(p.assigned_to?name(p.assigned_to):"Family")+(p.target_date?' · '+escapeHtml(p.target_date):'')+'</small></article>').join("")||'<p class="muted">Your family milestones will appear here.</p>';
    $("phase22-total").textContent=plans.data.length;
    $("phase22-active").textContent=plans.data.filter(p=>p.status==="in_progress").length;
    $("phase22-complete").textContent=plans.data.filter(p=>p.status==="completed").length;
    $("phase22-steps").textContent=openSteps.length;
  }
  $("phase22-plan-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_future_plans").insert({family_id:activeFamily.id,plan_type:$("phase22-type").value,title:$("phase22-title").value.trim(),description:$("phase22-description").value.trim(),category:$("phase22-category").value,assigned_to:$("phase22-assignee").value||null,target_date:$("phase22-date").value||null,progress:Math.max(0,Math.min(100,Number($("phase22-progress").value)||0)),image_url:$("phase22-image").value.trim()||null,status:Number($("phase22-progress").value)>=100?"completed":"planned",created_by:user.id});if(error)throw error;e.target.reset();$("phase22-progress").value=0;await loadPhase22(); await loadPhase23();message("Your family plan has been saved.");}catch(err){fail(err);}});
  $("phase22-step-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_future_project_steps").insert({family_id:activeFamily.id,plan_id:$("phase22-step-plan").value,title:$("phase22-step-title").value.trim(),assigned_to:$("phase22-step-assignee").value||null,due_date:$("phase22-step-date").value||null,created_by:user.id});if(error)throw error;e.target.reset();await loadPhase22(); await loadPhase23();message("Project step added.");}catch(err){fail(err);}});
  $("phase22-filter").addEventListener("change",loadPhase22);
  $("phase22-status-filter").addEventListener("change",loadPhase22);
  document.addEventListener("click",async e=>{const progress=e.target.closest("[data-phase22-progress]"),status=e.target.closest("[data-phase22-status]"),del=e.target.closest("[data-phase22-delete]"),stepDel=e.target.closest("[data-phase22-step-delete]");try{let r;if(progress){const n=Math.min(100,Number(progress.dataset.progress)+10);r=await client.from("family_future_plans").update({progress:n,status:n===100?"completed":"in_progress"}).eq("id",progress.dataset.phase22Progress).eq("family_id",activeFamily.id);}else if(status){const p=(await client.from("family_future_plans").select("status").eq("id",status.dataset.phase22Status).eq("family_id",activeFamily.id).single()).data;if(!p)return;const next={planned:"in_progress",in_progress:"paused",paused:"completed",completed:"planned"}[p.status];r=await client.from("family_future_plans").update({status:next,progress:next==="completed"?100:0}).eq("id",status.dataset.phase22Status).eq("family_id",activeFamily.id);}else if(del)r=await client.from("family_future_plans").delete().eq("id",del.dataset.phase22Delete).eq("family_id",activeFamily.id);else if(stepDel)r=await client.from("family_future_project_steps").delete().eq("id",stepDel.dataset.phase22StepDelete).eq("family_id",activeFamily.id);else return;if(r.error)throw r.error;await loadPhase22(); await loadPhase23();}catch(err){fail(err);}});
  document.addEventListener("change",async e=>{const t=e.target.closest("[data-phase22-step-toggle]");if(!t)return;try{const {error}=await client.from("family_future_project_steps").update({is_completed:t.checked}).eq("id",t.dataset.phase22StepToggle).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase22(); await loadPhase23();}catch(err){fail(err);}});

  async function loadPhase21(){
    if(!activeFamily||!user)return;
    const fid=activeFamily.id,adult=["owner","admin","adult"].includes(activeFamily.role);
    const [profiles,goals,items,members]=await Promise.all([
      client.from("family_education_profiles").select("*").eq("family_id",fid).order("created_at",{ascending:false}),
      client.from("family_learning_goals").select("*").eq("family_id",fid).order("created_at",{ascending:false}),
      client.from("family_learning_items").select("*").eq("family_id",fid).order("due_date",{ascending:true}),
      client.from("family_members").select("user_id,display_name,role").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const r of [profiles,goals,items,members])if(r.error)throw r.error;
    const people=members.data;
    const visiblePeople=adult?people:people.filter(m=>m.user_id===user.id); const opts=visiblePeople.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    ["phase21-profile-member","phase21-goal-member","phase21-item-member"].forEach(id=>$(id).innerHTML='<option value="">'+(id==="phase21-profile-member"?"Choose member":"Family / unassigned")+'</option>'+opts);
    document.querySelectorAll(".phase21-manager-form").forEach(f=>f.classList.toggle("hidden",!adult));
    const name=id=>people.find(m=>m.user_id===id)?.display_name||"Family member";
    $("phase21-profile-list").innerHTML=profiles.data.map(p=>'<article class="phase21-item"><div><strong>'+escapeHtml(name(p.member_user_id))+' · '+escapeHtml(p.institution)+'</strong><small>'+escapeHtml(p.education_type)+(p.level?' · '+escapeHtml(p.level):'')+(p.program?' · '+escapeHtml(p.program):'')+'</small>'+(p.instructor?'<small>Advisor: '+escapeHtml(p.instructor)+'</small>':'')+(p.notes?'<p>'+escapeHtml(p.notes)+'</p>':'')+'</div>'+(adult?'<button class="text-button" data-phase21-profile-delete="'+p.id+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No education profiles added yet.</p>';
    $("phase21-goal-list").innerHTML=goals.data.map(g=>'<article class="phase21-item"><div><strong>'+escapeHtml(g.goal_title)+'</strong><small>'+escapeHtml(g.category)+' · '+escapeHtml(g.assigned_user_id?name(g.assigned_user_id):"Family goal")+(g.target_date?' · Target '+escapeHtml(g.target_date):'')+'</small><div class="phase21-progress"><span style="width:'+g.progress+'%"></span></div><small>'+g.progress+'% · '+escapeHtml(g.status.replace("_"," "))+'</small>'+(g.notes?'<p>'+escapeHtml(g.notes)+'</p>':'')+'</div><div class="phase21-actions"><button class="text-button" data-phase21-goal-progress="'+g.id+'" data-progress="'+g.progress+'">+10%</button>'+(adult||g.created_by===user.id?'<button class="text-button" data-phase21-goal-delete="'+g.id+'">Remove</button>':'')+'</div></article>').join("")||'<p class="muted">No learning goals yet.</p>';
    const typeLabel={course:"Course",reading:"Reading",skill:"Skill",certificate:"Certificate",assignment:"Assignment",study_session:"Study session",family_activity:"Family activity"};
    $("phase21-item-list").innerHTML=items.data.filter(x=>x.item_type!=="certificate").map(x=>'<article class="phase21-item"><div><strong>'+escapeHtml(x.item_title)+'</strong><small>'+escapeHtml(typeLabel[x.item_type]||x.item_type)+' · '+escapeHtml(x.assigned_user_id?name(x.assigned_user_id):"Family learning")+(x.due_date?' · Due '+escapeHtml(x.due_date):'')+(x.scheduled_for?' · Study '+escapeHtml(new Date(x.scheduled_for).toLocaleString()):'')+'</small>'+(x.provider?'<small>'+escapeHtml(x.provider)+'</small>':'')+(x.resource_url?'<a href="'+escapeHtml(x.resource_url)+'" target="_blank" rel="noopener">Open resource</a>':'')+'<div class="phase21-progress"><span style="width:'+x.progress+'%"></span></div><small>'+x.progress+'% complete</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div><div class="phase21-actions"><button class="text-button" data-phase21-item-progress="'+x.id+'" data-progress="'+x.progress+'">+10%</button>'+(adult||x.created_by===user.id?'<button class="text-button" data-phase21-item-delete="'+x.id+'">Remove</button>':'')+'</div></article>').join("")||'<p class="muted">No courses, reading or study items yet.</p>';
    const certs=items.data.filter(x=>x.item_type==="certificate"||x.completed_at);
    $("phase21-certificate-list").innerHTML=certs.map(x=>'<article class="phase21-item"><div><strong>'+escapeHtml(x.item_title)+'</strong><small>'+escapeHtml(x.item_type==="certificate"?"Certificate / achievement":"Completed learning")+' · '+escapeHtml(x.assigned_user_id?name(x.assigned_user_id):"Family member")+(x.certificate_issuer?' · Issued by '+escapeHtml(x.certificate_issuer):'')+(x.certificate_date?' · '+escapeHtml(x.certificate_date):'')+'</small></div></article>').join("")||'<p class="muted">Completed courses and certificates will appear here.</p>';
    $("phase21-active-count").textContent=items.data.filter(x=>!x.completed_at&&x.progress<100).length;
    $("phase21-goal-count").textContent=goals.data.filter(x=>x.status!=="completed").length;
    $("phase21-complete-count").textContent=items.data.filter(x=>x.completed_at||x.progress===100).length;
  }
  $("phase21-profile-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_education_profiles").insert({family_id:activeFamily.id,member_user_id:$("phase21-profile-member").value,institution:$("phase21-institution").value.trim(),education_type:$("phase21-education-type").value,level:$("phase21-level").value.trim()||null,program:$("phase21-program").value.trim()||null,instructor:$("phase21-instructor").value.trim()||null,start_date:$("phase21-profile-start").value||null,end_date:$("phase21-profile-end").value||null,notes:$("phase21-profile-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase21();message("Education profile saved.");}catch(err){fail(err);}});
  $("phase21-goal-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_learning_goals").insert({family_id:activeFamily.id,goal_title:$("phase21-goal-title").value.trim(),category:$("phase21-goal-category").value,assigned_user_id:$("phase21-goal-member").value||null,target_date:$("phase21-goal-date").value||null,notes:$("phase21-goal-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase21();message("Learning goal added.");}catch(err){fail(err);}});
  $("phase21-item-form").addEventListener("submit",async e=>{e.preventDefault();try{const scheduled=$("phase21-scheduled").value;const {error}=await client.from("family_learning_items").insert({family_id:activeFamily.id,assigned_user_id:$("phase21-item-member").value||null,item_type:$("phase21-item-type").value,item_title:$("phase21-item-title").value.trim(),provider:$("phase21-provider").value.trim()||null,resource_url:$("phase21-url").value.trim()||null,scheduled_for:scheduled?new Date(scheduled).toISOString():null,due_date:$("phase21-due").value||null,certificate_issuer:$("phase21-certificate-issuer").value.trim()||null,certificate_date:$("phase21-certificate-date").value||null,notes:$("phase21-item-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase21();message("Learning item added.");}catch(err){fail(err);}});
  document.addEventListener("click",async e=>{const p=e.target.closest("[data-phase21-profile-delete]"),g=e.target.closest("[data-phase21-goal-delete]"),gp=e.target.closest("[data-phase21-goal-progress]"),it=e.target.closest("[data-phase21-item-delete]"),ip=e.target.closest("[data-phase21-item-progress]");try{let r;if(p)r=await client.from("family_education_profiles").delete().eq("id",p.dataset.phase21ProfileDelete).eq("family_id",activeFamily.id);else if(g)r=await client.from("family_learning_goals").delete().eq("id",g.dataset.phase21GoalDelete).eq("family_id",activeFamily.id);else if(gp){const n=Math.min(100,Number(gp.dataset.progress)+10);r=await client.from("family_learning_goals").update({progress:n,status:n===100?"completed":"in_progress"}).eq("id",gp.dataset.phase21GoalProgress).eq("family_id",activeFamily.id);}else if(it)r=await client.from("family_learning_items").delete().eq("id",it.dataset.phase21ItemDelete).eq("family_id",activeFamily.id);else if(ip){const n=Math.min(100,Number(ip.dataset.progress)+10);r=await client.from("family_learning_items").update({progress:n,completed_at:n===100?new Date().toISOString():null}).eq("id",ip.dataset.phase21ItemProgress).eq("family_id",activeFamily.id);}else return;if(r.error)throw r.error;await loadPhase21();}catch(err){fail(err);}});

  async function loadPhase16(){

    const section=$("family-finance");if(!section||!activeFamily||!user)return;
    if(!financeAdult())return;
    const fid=activeFamily.id;
    const [expenses,shares,milestones,members]=await Promise.all([
      client.from("family_shared_expenses").select("id,title,amount,category,expense_date,paid_by_user_id,notes").eq("family_id",fid).order("expense_date",{ascending:false}).limit(100),
      client.from("family_expense_shares").select("id,expense_id,member_id,share_amount,settled").eq("family_id",fid),
      client.from("family_financial_milestones").select("id,title,milestone_date,amount,milestone_type,notes").eq("family_id",fid).order("milestone_date",{ascending:false}).limit(100),
      client.from("family_members").select("user_id,display_name,role").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const x of [expenses,shares,milestones,members])if(x.error)throw x.error;
    const adults=members.data.filter(m=>["owner","admin","adult"].includes(m.role));
    const people=Object.fromEntries(members.data.map(m=>[m.user_id,m.display_name]));
    const option=adults.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    $("phase16-expense-payer").innerHTML=option;
    $("phase16-expense-members").innerHTML=option;
    const grouped=Object.groupBy?Object.groupBy(shares.data,x=>x.expense_id):shares.data.reduce((o,x)=>((o[x.expense_id]??=[]).push(x),o),{});
    $("phase16-expense-count").textContent=expenses.data.length+" expenses";
    $("phase16-expense-list").innerHTML=expenses.data.map(x=>{
      const parts=grouped[x.id]||[],unsettled=parts.filter(p=>!p.settled).length;
      return '<article class="phase16-expense-row"><div class="phase16-expense-top"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.expense_date)+' · '+escapeHtml(x.category)+' · Paid by '+escapeHtml(people[x.paid_by_user_id]||"Family member")+'</small></div><b>'+money(x.amount)+'</b></div><div class="phase16-shares">'+parts.map(p=>'<span>'+escapeHtml(people[p.member_id]||"Member")+': '+money(p.share_amount)+' · '+(p.settled?'Settled':'Open')+(p.settled?'':' <button type="button" class="text-button small-button" data-phase16-settle="'+escapeHtml(p.id)+'">Mark settled</button>')+'</span>').join("")+'</div><small class="meta">'+unsettled+' unsettled share'+(unsettled===1?'':'s')+'</small><button type="button" class="text-button small-button" data-phase16-expense-delete="'+escapeHtml(x.id)+'">Remove expense</button></article>';
    }).join("")||'<p class="muted">Shared household expenses will appear here.</p>';
    $("phase16-milestone-count").textContent=milestones.data.length+" milestones";
    $("phase16-milestone-list").innerHTML=milestones.data.map(x=>'<article class="phase16-milestone-row"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.milestone_date)+' · '+escapeHtml(x.milestone_type.replaceAll("_"," "))+(x.amount!==null?' · '+money(x.amount):'')+'</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div><button type="button" class="text-button small-button" data-phase16-milestone-delete="'+escapeHtml(x.id)+'">Remove</button></article>').join("")||'<p class="muted">Your family&#39;s financial milestones will be recorded here.</p>';
  }
  $("phase16-expense-date").value=localToday();$("phase16-milestone-date").value=localToday();
  $("phase16-expense-form").addEventListener("submit",async e=>{
    e.preventDefault();let expenseId=null;
    try{
      if(!financeAdult())throw new Error("Adult family access is required.");
      const memberIds=[...$("phase16-expense-members").selectedOptions].map(o=>o.value);
      if(!memberIds.length)throw new Error("Select at least one adult to share the expense.");
      const amount=Math.round(Number($("phase16-expense-amount").value)*100),cents=Math.floor(amount/memberIds.length),remainder=amount-cents*memberIds.length;
      const {data,error}=await client.from("family_shared_expenses").insert({family_id:activeFamily.id,title:$("phase16-expense-title").value.trim(),amount:amount/100,category:$("phase16-expense-category").value.trim()||"Other",expense_date:$("phase16-expense-date").value,paid_by_user_id:$("phase16-expense-payer").value,notes:$("phase16-expense-notes").value.trim(),created_by:user.id}).select("id").single();
      if(error)throw error;expenseId=data.id;
      const rows=memberIds.map((member_id,i)=>({family_id:activeFamily.id,expense_id:expenseId,member_id,share_amount:(cents+(i===0?remainder:0))/100,settled:false}));
      const sharesResult=await client.from("family_expense_shares").insert(rows);
      if(sharesResult.error)throw sharesResult.error;
      e.target.reset();$("phase16-expense-date").value=localToday();$("phase16-expense-category").value="Household";await loadPhase16();message("Shared expense saved and split.");
    }catch(err){if(expenseId)await client.from("family_shared_expenses").delete().eq("id",expenseId).eq("family_id",activeFamily.id);fail(err);}
  });
  $("phase16-milestone-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      if(!financeAdult())throw new Error("Adult family access is required.");
      const amount=$("phase16-milestone-amount").value;
      const {error}=await client.from("family_financial_milestones").insert({family_id:activeFamily.id,title:$("phase16-milestone-title").value.trim(),milestone_date:$("phase16-milestone-date").value,milestone_type:$("phase16-milestone-type").value,amount:amount===""?null:Number(amount),notes:$("phase16-milestone-notes").value.trim(),created_by:user.id});
      if(error)throw error;e.target.reset();$("phase16-milestone-date").value=localToday();await loadPhase16();message("Financial milestone saved.");
    }catch(err){fail(err);}
  });
  document.addEventListener("click",async e=>{
    const settle=e.target.closest("[data-phase16-settle]"),expense=e.target.closest("[data-phase16-expense-delete]"),milestone=e.target.closest("[data-phase16-milestone-delete]");
    try{
      if(settle){const {error}=await client.from("family_expense_shares").update({settled:true}).eq("id",settle.dataset.phase16Settle).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase16();message("Share marked settled.");}
      if(expense){const {error}=await client.from("family_shared_expenses").delete().eq("id",expense.dataset.phase16ExpenseDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase16();message("Shared expense removed.");}
      if(milestone){const {error}=await client.from("family_financial_milestones").delete().eq("id",milestone.dataset.phase16MilestoneDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase16();message("Financial milestone removed.");}
    }catch(err){fail(err);}
  });


async function loadPhase18(){if(!activeFamily||!user)return;const fid=activeFamily.id,adult=["owner","admin","adult"].includes(activeFamily.role);const [p,s,c,m]=await Promise.all([client.from("family_emergency_plans").select("*").eq("family_id",fid).order("created_at",{ascending:false}),client.from("family_emergency_supplies").select("*").eq("family_id",fid).order("expires_on"),client.from("family_safety_checklist").select("*").eq("family_id",fid).order("is_complete").order("due_date"),client.from("family_members").select("user_id,display_name").eq("family_id",fid).eq("status","active").order("display_name")]);for(const x of [p,s,c,m])if(x.error)throw x.error;const names=Object.fromEntries(m.data.map(x=>[x.user_id,x.display_name]));document.querySelectorAll(".phase18-manager-form").forEach(x=>x.classList.toggle("hidden",!adult));$("phase18-check-assignee").innerHTML='<option value="">Unassigned</option>'+m.data.map(x=>'<option value="'+escapeHtml(x.user_id)+'">'+escapeHtml(x.display_name)+'</option>').join("");$("phase18-plan-list").innerHTML=p.data.map(x=>'<article class="phase18-item"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.emergency_type)+' · Meeting: '+escapeHtml(x.meeting_location||"Not set")+'</small>'+(x.primary_route?'<p>Main route: '+escapeHtml(x.primary_route)+'</p>':'')+(x.alternate_route?'<p>Alternate: '+escapeHtml(x.alternate_route)+'</p>':'')+(x.out_of_area_contact?'<small>Contact: '+escapeHtml(x.out_of_area_contact)+'</small>':'')+(x.instructions?'<p>'+escapeHtml(x.instructions)+'</p>':'')+'</div>'+(adult?'<button class="text-button" data-phase18-plan-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No emergency plan saved yet.</p>';$("phase18-supply-list").innerHTML=s.data.map(x=>'<article class="phase18-item"><div><strong>'+escapeHtml(x.item_name)+'</strong><small>'+escapeHtml(x.category)+' · '+escapeHtml(String(x.quantity))+' '+escapeHtml(x.unit||"")+(x.storage_location?' · '+escapeHtml(x.storage_location):'')+'</small>'+(x.expires_on?'<small>Replace by: '+escapeHtml(x.expires_on)+'</small>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(adult?'<button class="text-button" data-phase18-supply-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No emergency supplies recorded.</p>';$("phase18-check-list").innerHTML=c.data.map(x=>'<article class="phase18-item '+(x.is_complete?'is-complete':'')+'"><div><strong>'+escapeHtml(x.task_title)+'</strong><small>'+escapeHtml(x.category)+(x.due_date?' · Due '+escapeHtml(x.due_date):'')+(x.assigned_to?' · '+escapeHtml(names[x.assigned_to]||"Family member"):'')+'</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div><div class="phase18-actions">'+(adult?'<button class="text-button" data-phase18-check-toggle="'+escapeHtml(x.id)+'" data-complete="'+(!x.is_complete)+'">'+(x.is_complete?'Reopen':'Complete')+'</button><button class="text-button" data-phase18-check-delete="'+escapeHtml(x.id)+'">Remove</button>':'<span class="meta">'+(x.is_complete?'Complete':'Open')+'</span>')+'</div></article>').join("")||'<p class="muted">No safety tasks yet.</p>';}
$("phase18-plan-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!["owner","admin","adult"].includes(activeFamily.role))throw new Error("Adult access required.");const {error}=await client.from("family_emergency_plans").insert({family_id:activeFamily.id,title:$("phase18-plan-title").value.trim(),emergency_type:$("phase18-plan-type").value,meeting_location:$("phase18-plan-meeting").value.trim(),primary_route:$("phase18-plan-route").value.trim(),alternate_route:$("phase18-plan-alt").value.trim(),out_of_area_contact:$("phase18-plan-contact").value.trim(),instructions:$("phase18-plan-instructions").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase18(); await loadPhase19();message("Emergency plan saved.");}catch(err){fail(err);}});
$("phase18-supply-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!["owner","admin","adult"].includes(activeFamily.role))throw new Error("Adult access required.");const q=$("phase18-supply-qty").value;const {error}=await client.from("family_emergency_supplies").insert({family_id:activeFamily.id,item_name:$("phase18-supply-name").value.trim(),category:$("phase18-supply-category").value,quantity:q===""?1:Number(q),unit:$("phase18-supply-unit").value.trim(),storage_location:$("phase18-supply-location").value.trim(),expires_on:$("phase18-supply-expiry").value||null,notes:$("phase18-supply-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();$("phase18-supply-qty").value=1;await loadPhase18(); await loadPhase19();message("Emergency supply saved.");}catch(err){fail(err);}});
$("phase18-check-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!["owner","admin","adult"].includes(activeFamily.role))throw new Error("Adult access required.");const {error}=await client.from("family_safety_checklist").insert({family_id:activeFamily.id,task_title:$("phase18-check-title").value.trim(),category:$("phase18-check-category").value,due_date:$("phase18-check-date").value||null,assigned_to:$("phase18-check-assignee").value||null,notes:$("phase18-check-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase18(); await loadPhase19();message("Safety task added.");}catch(err){fail(err);}});
document.addEventListener("click",async e=>{const p=e.target.closest("[data-phase18-plan-delete]"),s=e.target.closest("[data-phase18-supply-delete]"),t=e.target.closest("[data-phase18-check-toggle]"),d=e.target.closest("[data-phase18-check-delete]");try{if(p){const {error}=await client.from("family_emergency_plans").delete().eq("id",p.dataset.phase18PlanDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase18(); await loadPhase19();}else if(s){const {error}=await client.from("family_emergency_supplies").delete().eq("id",s.dataset.phase18SupplyDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase18(); await loadPhase19();}else if(t){const done=t.dataset.complete==="true";const {error}=await client.from("family_safety_checklist").update({is_complete:done,completed_at:done?new Date().toISOString():null}).eq("id",t.dataset.phase18CheckToggle).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase18(); await loadPhase19();}else if(d){const {error}=await client.from("family_safety_checklist").delete().eq("id",d.dataset.phase18CheckDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase18(); await loadPhase19();}}catch(err){fail(err);}});

  async function loadPhase15(){
    if(!activeFamily||!user)return;
    const fid=activeFamily.id;
    const [albums,media,timeline,stories,members]=await Promise.all([
      client.from("family_memory_albums").select("id,title,description,created_by,created_at").eq("family_id",fid).order("created_at",{ascending:false}),
      client.from("family_archive_media").select("id,album_id,media_type,file_path,file_name,mime_type,file_size,caption,taken_on,created_by,created_at").eq("family_id",fid).order("taken_on",{ascending:false}).order("created_at",{ascending:false}).limit(100),
      client.from("family_timeline_events").select("id,title,description,event_type,event_date,member_id,repeats_yearly,created_by").eq("family_id",fid).order("event_date",{ascending:false}).limit(100),
      client.from("family_stories").select("id,title,story,storyteller_name,story_date,created_by,created_at").eq("family_id",fid).order("story_date",{ascending:false}).order("created_at",{ascending:false}).limit(100),
      client.from("family_members").select("user_id,display_name").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const x of [albums,media,timeline,stories,members])if(x.error)throw x.error;
    const people=Object.fromEntries(members.data.map(x=>[x.user_id,x.display_name]));
    $("legacy-media-album").innerHTML='<option value="">Unsorted family archive</option>'+albums.data.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.title)+'</option>').join("");
    $("legacy-timeline-member").innerHTML='<option value="">Whole family</option>'+members.data.map(x=>'<option value="'+escapeHtml(x.user_id)+'">'+escapeHtml(x.display_name)+'</option>').join("");
    $("legacy-album-list").innerHTML=albums.data.map(x=>'<article class="legacy-album-card"><strong>'+escapeHtml(x.title)+'</strong>'+(x.description?'<p>'+escapeHtml(x.description)+'</p>':'')+'<small>'+media.data.filter(m=>m.album_id===x.id).length+' saved items</small></article>').join("")||'<p class="muted">Create your first album to organize the family archive.</p>';
    $("legacy-media-count").textContent=media.data.length+" saved items";
    $("legacy-media-list").innerHTML=await Promise.all(media.data.map(async x=>{
      let url="";try{const signed=await client.storage.from("family-memories").createSignedUrl(x.file_path,3600);if(!signed.error)url=signed.data.signedUrl;}catch{}
      const preview=!url?'<div class="legacy-media-placeholder">Preview unavailable</div>':x.media_type==="video"?'<video controls preload="metadata" src="'+escapeHtml(url)+'"></video>':'<a href="'+escapeHtml(url)+'" target="_blank" rel="noopener"><img loading="lazy" src="'+escapeHtml(url)+'" alt="'+escapeHtml(x.caption||x.file_name||"Family photo")+'"></a>';
      return '<article class="legacy-media-card">'+preview+'<div><strong>'+escapeHtml(x.caption||x.file_name||"Family memory")+'</strong><small>'+escapeHtml(x.taken_on||niceDate(x.created_at))+' · '+escapeHtml(x.media_type)+' · '+escapeHtml(albums.data.find(a=>a.id===x.album_id)?.title||"Unsorted")+'</small>'+(x.created_by===user.id||["owner","admin","adult"].includes(activeFamily.role)?'<button type="button" class="text-button small-button" data-legacy-media-delete="'+escapeHtml(x.id)+'" data-legacy-path="'+escapeHtml(x.file_path)+'">Remove</button>':'')+'</div></article>';
    })).then(x=>x.join(""))||'<p class="muted">Add the first photograph or family video.</p>';
    $("legacy-timeline-list").innerHTML=timeline.data.map(x=>'<article class="legacy-timeline-item"><div class="legacy-timeline-date">'+escapeHtml(x.event_date)+'</div><div><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.event_type.replace("_"," "))+(x.member_id?" · "+escapeHtml(people[x.member_id]||"Family member"):" · Whole family")+(x.repeats_yearly?" · Every year":"")+'</small>'+(x.description?'<p>'+escapeHtml(x.description)+'</p>':'')+((x.created_by===user.id||["owner","admin","adult"].includes(activeFamily.role))?'<button type="button" class="text-button small-button" data-legacy-timeline-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</div></article>').join("")||'<p class="muted">Add the dates and milestones your family wants to remember.</p>';
    $("legacy-story-list").innerHTML=stories.data.map(x=>'<article class="legacy-story-card"><strong>'+escapeHtml(x.title)+'</strong><small>'+(x.storyteller_name?escapeHtml(x.storyteller_name)+" · ":"")+escapeHtml(x.story_date||niceDate(x.created_at))+'</small><p>'+escapeHtml(x.story)+'</p>'+(x.created_by===user.id||["owner","admin","adult"].includes(activeFamily.role)?'<button type="button" class="text-button small-button" data-legacy-story-delete="'+escapeHtml(x.id)+'">Remove story</button>':'')+'</article>').join("")||'<p class="muted">Invite relatives to preserve the stories only they can tell.</p>';
  }
  $("legacy-album-form").addEventListener("submit",async e=>{
    e.preventDefault();try{const {error}=await client.from("family_memory_albums").insert({family_id:activeFamily.id,title:$("legacy-album-title").value.trim(),description:$("legacy-album-description").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase15();message("Family album created.");}catch(err){fail(err);}
  });
  $("legacy-media-form").addEventListener("submit",async e=>{
    e.preventDefault();let path=null;
    try{
      const file=$("legacy-media-file").files[0];if(!file)throw new Error("Choose a photo or video.");
      const photoTypes=["image/jpeg","image/png","image/webp","image/gif"],videoTypes=["video/mp4","video/webm","video/quicktime"];
      if(!photoTypes.includes(file.type)&&!videoTypes.includes(file.type))throw new Error("Choose a JPG, PNG, WebP, GIF, MP4, WebM or MOV file.");
      if(file.size>100*1024*1024)throw new Error("Each archive item must be 100 MB or smaller.");
      const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120),type=videoTypes.includes(file.type)?"video":"photo";
      path=activeFamily.id+"/"+user.id+"/legacy/"+crypto.randomUUID()+"-"+safe;
      const {error:uploadError}=await client.storage.from("family-memories").upload(path,file,{contentType:file.type,upsert:false});if(uploadError)throw uploadError;
      const {error}=await client.from("family_archive_media").insert({family_id:activeFamily.id,album_id:$("legacy-media-album").value||null,media_type:type,file_path:path,file_name:file.name,mime_type:file.type,file_size:file.size,caption:$("legacy-media-caption").value.trim(),taken_on:$("legacy-media-date").value||null,created_by:user.id});
      if(error){await client.storage.from("family-memories").remove([path]);path=null;throw error;}
      e.target.reset();await loadPhase15();message(type==="video"?"Family video added to the archive.":"Photo added to the family archive.");
    }catch(err){if(path)await client.storage.from("family-memories").remove([path]);fail(err);}
  });
  $("legacy-timeline-form").addEventListener("submit",async e=>{
    e.preventDefault();try{const {error}=await client.from("family_timeline_events").insert({family_id:activeFamily.id,title:$("legacy-timeline-title").value.trim(),description:$("legacy-timeline-description").value.trim(),event_date:$("legacy-timeline-date").value,event_type:$("legacy-timeline-type").value,member_id:$("legacy-timeline-member").value||null,repeats_yearly:$("legacy-timeline-repeat").checked,created_by:user.id});if(error)throw error;e.target.reset();await loadPhase15();message("Family milestone added.");}catch(err){fail(err);}
  });
  $("legacy-story-form").addEventListener("submit",async e=>{
    e.preventDefault();try{const {error}=await client.from("family_stories").insert({family_id:activeFamily.id,title:$("legacy-story-title").value.trim(),story:$("legacy-story-body").value.trim(),storyteller_name:$("legacy-storyteller").value.trim(),story_date:$("legacy-story-date").value||null,created_by:user.id});if(error)throw error;e.target.reset();await loadPhase15();message("Family story preserved.");}catch(err){fail(err);}
  });
  document.addEventListener("click",async e=>{
    const media=e.target.closest("[data-legacy-media-delete]"),timeline=e.target.closest("[data-legacy-timeline-delete]"),story=e.target.closest("[data-legacy-story-delete]");
    try{
      if(media){const {error}=await client.from("family_archive_media").delete().eq("id",media.dataset.legacyMediaDelete).eq("family_id",activeFamily.id);if(error)throw error;const removed=await client.storage.from("family-memories").remove([media.dataset.legacyPath]);if(removed.error)console.warn(removed.error);await loadPhase15();message("Archive item removed.");}
      else if(timeline){const {error}=await client.from("family_timeline_events").delete().eq("id",timeline.dataset.legacyTimelineDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase15();message("Timeline entry removed.");}
      else if(story){const {error}=await client.from("family_stories").delete().eq("id",story.dataset.legacyStoryDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase15();message("Family story removed.");}
    }catch(err){fail(err);}
  });

  let phase14Recording=null,phase14Recorder=null,phase14Chunks=[],phase14DirectChannel=null;
  async function phase14Upload(file,kind){
    if(!file)throw new Error("Choose a file first.");
    const max=kind==="photo"?8*1024*1024:15*1024*1024;
    if(file.size>max)throw new Error(kind==="photo"?"Photos must be 8 MB or smaller.":"Voice messages must be 15 MB or smaller.");
    const allowed=kind==="photo"?["image/jpeg","image/png","image/webp","image/gif"]:["audio/webm","audio/ogg","audio/mp4","audio/mpeg","audio/wav"];
    if(!allowed.includes(file.type))throw new Error("That file type is not supported.");
    const ext=(file.name.split(".").pop()||(kind==="photo"?"jpg":"webm")).replace(/[^a-z0-9]/gi,"").slice(0,8);
    const path=activeFamily.id+"/"+user.id+"/"+kind+"/"+crypto.randomUUID()+"."+ext;
    const {error}=await client.storage.from("family-communication").upload(path,file,{contentType:file.type,upsert:false});
    if(error)throw error;return path;
  }
  async function phase14Signed(path){
    if(!path)return "";
    const {data,error}=await client.storage.from("family-communication").createSignedUrl(path,1800);
    if(error)throw error;return data.signedUrl;
  }
  async function loadPhase14(){
    if(!activeFamily||!user)return;
    const fid=activeFamily.id;
    const [members,dm,photos,events,announcements,messages]=await Promise.all([
      client.from("family_members").select("user_id,display_name,birthday,role").eq("family_id",fid).eq("status","active").order("display_name"),
      client.from("family_direct_messages").select("id,sender_id,recipient_id,body,message_type,attachment_path,created_at,read_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(80),
      client.from("family_messages").select("id,sender_id,body,message_type,attachment_path,created_at").eq("family_id",fid).in("message_type",["photo","voice"]).order("created_at",{ascending:false}).limit(30),
      client.from("family_events").select("id,title,starts_at").eq("family_id",fid).order("starts_at",{ascending:true}).limit(10),
      client.from("family_announcements").select("id,title,body,created_at,created_by").eq("family_id",fid).order("created_at",{ascending:false}).limit(10),
      client.from("family_messages").select("id,sender_id,body,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(15)
    ]);
    for(const x of [members,dm,photos,events,announcements,messages])if(x.error)throw x.error;
    familyMembersCache.splice(0,familyMembersCache.length,...members.data);
    $("direct-recipient").innerHTML='<option value="">Choose a relative</option>'+members.data.filter(m=>m.user_id!==user.id).map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    const people=Object.fromEntries(members.data.map(m=>[m.user_id,m.display_name]));
    const privateItems=dm.data.map(x=>({id:x.id,sort:x.created_at,html:'<article class="phase14-dm-card"><div class="phase14-dm-head"><strong>'+escapeHtml(x.sender_id===user.id?"You":people[x.sender_id]||"Family member")+' → '+escapeHtml(x.recipient_id===user.id?"You":people[x.recipient_id]||"Family member")+'</strong><small>'+escapeHtml(phase8Time(x.created_at))+'</small></div>'+(x.body?'<p>'+escapeHtml(x.body)+'</p>':'')+(x.attachment_path?'<div class="phase14-media-link" data-phase14-path="'+escapeHtml(x.attachment_path)+'" data-phase14-type="'+escapeHtml(x.message_type)+'">Loading attachment…</div>':'')+(x.recipient_id===user.id&&!x.read_at?'<button type="button" class="text-button" data-dm-read="'+escapeHtml(x.id)+'">Mark read</button>':'')+'</article>'}));
    $("direct-message-list").innerHTML=privateItems.map(x=>x.html).join("")||'<p class="muted">No private messages yet. Start a conversation with a relative.</p>';
    for(const el of $("direct-message-list").querySelectorAll("[data-phase14-path]")){
      try{const url=await phase14Signed(el.dataset.phase14Path);el.innerHTML=el.dataset.phase14Type==="photo"?'<a href="'+url+'" target="_blank" rel="noopener"><img class="phase14-inline-photo" src="'+url+'" alt="Private message photo"></a>':'<audio controls preload="none" src="'+url+'"></audio>';}catch{el.textContent="Attachment unavailable.";}
    }
    const photoItems=photos.data.filter(x=>x.message_type==="photo");
    $("family-photo-list").innerHTML=await Promise.all(photoItems.map(async x=>{let url="";try{url=await phase14Signed(x.attachment_path);}catch{}return '<article class="phase14-photo-card">'+(url?'<a href="'+url+'" target="_blank" rel="noopener"><img src="'+url+'" alt="Family photo" loading="lazy"></a>':'<div class="phase14-photo-placeholder">Photo unavailable</div>')+(x.body?'<p>'+escapeHtml(x.body)+'</p>':'')+'<small>'+escapeHtml(people[x.sender_id]||"Family member")+' · '+escapeHtml(phase8Time(x.created_at))+'</small></article>';})).then(x=>x.join(""))||'<p class="muted">Share the first family photo or memory.</p>';
    const now=new Date(),birthdayRows=members.data.filter(m=>m.birthday).map(m=>{const b=new Date(m.birthday+"T12:00:00"),next=new Date(now.getFullYear(),b.getMonth(),b.getDate());if(next<new Date(now.getFullYear(),now.getMonth(),now.getDate()))next.setFullYear(next.getFullYear()+1);return {name:m.display_name,userId:m.user_id,date:next,raw:m.birthday};}).sort((a,b)=>a.date-b.date);
    for(const birthday of birthdayRows){const days=Math.ceil((new Date(birthday.date.getFullYear(),birthday.date.getMonth(),birthday.date.getDate())-new Date(now.getFullYear(),now.getMonth(),now.getDate()))/86400000);if(days<=1)await phase13Notify("Family birthday "+(days===0?"today":"tomorrow"),birthday.name+" has a birthday "+(days===0?"today":"tomorrow")+".","birthday-"+birthday.userId+"-"+birthday.date.getFullYear());}
    $("family-birthdays").innerHTML=birthdayRows.map(x=>'<div class="phase14-birthday-row"><span class="soft-icon">🎂</span><div><strong>'+escapeHtml(x.name)+'</strong><small>'+escapeHtml(new Intl.DateTimeFormat(undefined,{month:"long",day:"numeric"}).format(x.date))+'</small></div><span class="meta">'+Math.ceil((x.date-now)/86400000)+' days</span></div>').join("")||'<p class="muted">Add birthdays to family member profiles to see celebrations here.</p>';
    const stream=[
      ...announcements.data.map(x=>({date:x.created_at,title:"Family announcement",body:x.title,by:people[x.created_by]||"Family member"})),
      ...events.data.map(x=>({date:x.starts_at,title:"Upcoming family event",body:x.title,by:"Family calendar"})),
      ...messages.data.map(x=>({date:x.created_at,title:"Family conversation",body:x.body,by:people[x.sender_id]||"Family member"}))
    ].sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,18);
    $("phase14-activity-stream").innerHTML=stream.map(x=>'<article class="phase14-stream-item"><span class="phase14-stream-dot"></span><div><strong>'+escapeHtml(x.title)+'</strong><p>'+escapeHtml(x.body)+'</p><small>'+escapeHtml(x.by)+' · '+escapeHtml(phase8Time(x.date))+'</small></div></article>').join("")||'<p class="muted">Family moments and updates will appear here.</p>';
    $("phase14-birthday-form").classList.toggle("hidden",!phase8Admin());
    $("phase14-birthday-member").innerHTML='<option value="">Choose a family member</option>'+members.data.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    $("phase14-birthday-list").innerHTML=members.data.map(m=>'<div class="phase14-birthday-edit"><span>'+escapeHtml(m.display_name)+'</span><span>'+(m.birthday?escapeHtml(m.birthday):"Not set")+'</span></div>').join("");
    if(phase14DirectChannel){client.removeChannel(phase14DirectChannel);phase14DirectChannel=null;}
    phase14DirectChannel=client.channel("phase14-dm-"+fid).on("postgres_changes",{event:"INSERT",schema:"public",table:"family_direct_messages",filter:"family_id=eq."+fid},payload=>{const x=payload.new;if(x.recipient_id===user.id||x.sender_id===user.id){message("New private family message.");loadPhase14().catch(fail);}}).subscribe();
  }
  $("direct-message-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try{
      const recipient=$("direct-recipient").value,body=$("direct-message-body").value.trim(),photo=$("direct-photo").files[0],audio=$("direct-voice-file").files[0];
      if(!recipient)throw new Error("Choose a family member.");
      if(!body&&!photo&&!audio)throw new Error("Write a message or attach a photo or voice recording.");
      if(photo&&audio)throw new Error("Send one attachment at a time.");
      let path=null,type="text";
      if(photo){path=await phase14Upload(photo,"photo");type="photo";}
      if(audio){path=await phase14Upload(audio,"voice");type="voice";}
      const {error}=await client.from("family_direct_messages").insert({family_id:activeFamily.id,sender_id:user.id,recipient_id:recipient,body,message_type:type,attachment_path:path});
      if(error){if(path)await client.storage.from("family-communication").remove([path]);throw error;}
      e.target.reset();await loadPhase14();message("Private message sent.");
    }catch(err){fail(err);}
  });
  $("family-photo-form").addEventListener("submit",async e=>{
    e.preventDefault();let path=null;
    try{const file=$("family-photo-file").files[0];path=await phase14Upload(file,"photo");const body=$("family-photo-caption").value.trim();const {error}=await client.from("family_messages").insert({family_id:activeFamily.id,sender_id:user.id,body,message_type:"photo",attachment_path:path});if(error)throw error;e.target.reset();await loadPhase14();await loadPhase8MessagesOnly(activeFamily.id);message("Family photo shared.");}
    catch(err){if(path)await client.storage.from("family-communication").remove([path]);fail(err);}
  });
  $("record-voice").addEventListener("click",async()=>{
    try{
      if(phase14Recorder?.state==="recording"){phase14Recorder.stop();$("record-voice").textContent="Record voice message";$("voice-record-status").textContent="Preparing recording…";return;}
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error("Voice recording is not supported in this browser.");
      phase14Recording=await navigator.mediaDevices.getUserMedia({audio:true});phase14Chunks=[];
      phase14Recorder=new MediaRecorder(phase14Recording);phase14Recorder.ondataavailable=e=>{if(e.data.size)phase14Chunks.push(e.data);};
      phase14Recorder.onstop=async()=>{
        phase14Recording.getTracks().forEach(t=>t.stop());
        try{const blob=new Blob(phase14Chunks,{type:phase14Recorder.mimeType||"audio/webm"});const file=new File([blob],"voice-message.webm",{type:blob.type});const recipient=$("direct-recipient").value;if(!recipient)throw new Error("Choose a family member before recording.");const path=await phase14Upload(file,"voice");const {error}=await client.from("family_direct_messages").insert({family_id:activeFamily.id,sender_id:user.id,recipient_id:recipient,body:"",message_type:"voice",attachment_path:path});if(error){await client.storage.from("family-communication").remove([path]);throw error;}await loadPhase14();message("Voice message sent.");}catch(err){fail(err);}finally{$("voice-record-status").textContent="Recording is optional";}
      };
      phase14Recorder.start();$("record-voice").textContent="Stop & send recording";$("voice-record-status").textContent="Recording…";
    }catch(err){fail(err);}
  });
  $("phase14-birthday-form").addEventListener("submit",async e=>{
    e.preventDefault();try{if(!phase8Admin())throw new Error("Family administrator access is required.");const id=$("phase14-birthday-member").value;if(!id)throw new Error("Choose a family member.");const {error}=await client.from("family_members").update({birthday:$("phase14-birthday-date").value||null}).eq("family_id",activeFamily.id).eq("user_id",id);if(error)throw error;await loadPhase14();message("Family birthday updated.");}catch(err){fail(err);}
  });
  document.addEventListener("click",async e=>{const b=e.target.closest("[data-dm-read]");if(!b)return;try{const {error}=await client.from("family_direct_messages").update({read_at:new Date().toISOString()}).eq("id",b.dataset.dmRead).eq("recipient_id",user.id);if(error)throw error;await loadPhase14();}catch(err){fail(err);}});

  let phase8Channel=null;
  const phase8Adults=()=>!!activeFamily&&["owner","admin","adult"].includes(activeFamily.role);
  const phase8Admin=()=>!!activeFamily&&["owner","admin"].includes(activeFamily.role);
  const phase8Name=id=>familyMembersCache.find(m=>m.user_id===id)?.display_name||(id===user?.id?"You":"Family member");
  const phase8Time=value=>new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(value));
  document.addEventListener("submit",async e=>{
    if(e.target.id==="phase3-profile-edit"){
      e.preventDefault();let path=null;
      try{const target=phase3SelectedMember||user.id,file=$("phase3-photo").files[0];
        if(file){if(file.size>5*1024*1024)throw new Error("Profile photos must be 5 MB or smaller.");const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";path=activeFamily.id+"/"+target+"/"+crypto.randomUUID()+"."+ext;const up=await client.storage.from("family-profiles").upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;}
        const current=phase3ProfileCache.find(x=>x.user_id===target),payload={family_id:activeFamily.id,user_id:target,biography:$("phase3-bio").value.trim(),photo_path:path||current?.photo_path||"",updated_by:user.id,updated_at:new Date().toISOString()};
        const {error}=await client.from("family_member_profiles").upsert(payload,{onConflict:"family_id,user_id"});if(error)throw error;
        await loadPhase8();message("Family profile saved.");
      }catch(err){if(path)await client.storage.from("family-profiles").remove([path]);fail(err);}
    }
    if(e.target.id==="phase3-relationship-add"){
      e.preventDefault();try{const dialog=e.target.closest("dialog"),person=dialog.querySelector("[data-member-profile]")?.dataset.memberProfile||phase3SelectedMember;if(!person)throw new Error("Close and reopen the member profile, then try again.");const {error}=await client.from("family_member_relationships").insert({family_id:activeFamily.id,person_user_id:person,related_user_id:$("phase3-related-person").value,relationship_type:$("phase3-relationship-type").value,created_by:user.id});if(error)throw error;await loadPhase8();message("Family connection added.");}catch(err){fail(err);}
    }
  });
  let phase3SelectedMember=null;
  async function loadPhase8(){
    if(!activeFamily||!user)return;
    if(phase8Channel){client.removeChannel(phase8Channel);phase8Channel=null;}
    const fid=activeFamily.id;
    const [messages,notes,polls,votes,contacts,documents,members,profiles,relationships]=await Promise.all([
      client.from("family_messages").select("id,sender_id,body,created_at").eq("family_id",fid).order("created_at",{ascending:true}).limit(100),
      client.from("family_shared_notes").select("id,title,body,created_by,created_at,updated_at").eq("family_id",fid).order("updated_at",{ascending:false}).limit(40),
      client.from("family_polls").select("id,question,options,created_by,closes_at,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(30),
      client.from("family_poll_votes").select("id,poll_id,user_id,option_text").eq("family_id",fid),
      client.from("family_emergency_contacts").select("id,contact_name,relationship,phone,email,notes,is_primary,created_by").eq("family_id",fid).order("is_primary",{ascending:false}).order("contact_name"),
      client.from("family_documents").select("id,title,description,file_name,mime_type,size_bytes,uploaded_by,created_at,storage_path").eq("family_id",fid).order("created_at",{ascending:false}).limit(50),
      client.from("family_members").select("user_id,display_name,role,status,joined_at,birthday").eq("family_id",fid).eq("status","active").order("display_name"),
      client.from("family_member_profiles").select("user_id,biography,photo_path").eq("family_id",fid),
      client.from("family_member_relationships").select("id,person_user_id,related_user_id,relationship_type,notes,created_by").eq("family_id",fid)
    ]);
    for(const result of [messages,notes,polls,votes,contacts,documents,members,profiles,relationships])if(result.error)throw result.error;
    familyMembersCache.splice(0,familyMembersCache.length,...members.data);
    phase3ProfileCache=await Promise.all(profiles.data.map(async p=>{let photo_url="";if(p.photo_path){const {data}=await client.storage.from("family-profiles").createSignedUrl(p.photo_path,3600);photo_url=data?.signedUrl||"";}return {...p,photo_url};}));
    phase3RelationshipCache=relationships.data;
    phase3RenderMemberProfiles(members.data,[]);
    $("family-chat-list").innerHTML=messages.data.map(m=>'<div class="chat-bubble '+(m.sender_id===user.id?"mine":"")+'"><strong>'+escapeHtml(phase8Name(m.sender_id))+'</strong><p>'+escapeHtml(m.body)+'</p><small>'+escapeHtml(phase8Time(m.created_at))+'</small></div>').join("")||'<p class="phase8-muted">No messages yet. Start the family conversation.</p>';
    const chat=$("family-chat-list");chat.scrollTop=chat.scrollHeight;
    $("family-notes-list").innerHTML=notes.data.map(n=>'<article class="note-card"><strong>'+escapeHtml(n.title)+'</strong><p>'+escapeHtml(n.body)+'</p><div class="note-meta">By '+escapeHtml(phase8Name(n.created_by))+' · '+escapeHtml(phase8Time(n.updated_at))+'</div><div class="phase8-actions">'+(n.created_by===user.id||phase8Admin()?'<button class="text-button" type="button" data-note-edit="'+escapeHtml(n.id)+'">Edit</button><button class="text-button" type="button" data-note-delete="'+escapeHtml(n.id)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No shared notes yet.</p>';
    $("family-polls-list").innerHTML=polls.data.map(p=>{const pv=votes.data.filter(v=>v.poll_id===p.id),mine=pv.find(v=>v.user_id===user.id),closed=p.closes_at&&new Date(p.closes_at)<=new Date(),total=pv.length;return '<article class="poll-card"><strong>'+escapeHtml(p.question)+'</strong><div class="note-meta">'+total+' vote(s) · '+(closed?"Closed":p.closes_at?"Closes "+escapeHtml(phase8Time(p.closes_at)):"No closing date")+'</div>'+p.options.map(opt=>{const count=pv.filter(v=>v.option_text===opt).length,pct=total?Math.round(count/total*100):0;return '<div class="poll-option"><label><input type="radio" name="poll-'+escapeHtml(p.id)+'" value="'+escapeHtml(opt)+'" '+(mine?.option_text===opt?"checked":"")+' '+(closed?"disabled":"")+'>'+escapeHtml(opt)+'</label><span>'+count+'</span></div><div class="poll-meter"><span style="width:'+pct+'%"></span></div>';}).join("")+'<div class="phase8-actions">'+(!closed?'<button type="button" class="text-button" data-poll-vote="'+escapeHtml(p.id)+'">Submit vote</button>':'')+(mine&&!closed?'<button type="button" class="text-button" data-poll-remove="'+escapeHtml(p.id)+'">Remove my vote</button>':'')+(p.created_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-poll-delete="'+escapeHtml(p.id)+'">Delete poll</button>':'')+'</div></article>';}).join("")||'<p class="phase8-muted">No family polls yet. Start one to make a decision together.</p>';
    $("emergency-contact-form").classList.toggle("hidden",!phase8Adults());
    $("emergency-contacts-list").innerHTML=contacts.data.map(c=>'<article class="contact-card"><strong>'+escapeHtml(c.contact_name)+(c.is_primary?' · Primary':'')+'</strong><small>'+escapeHtml(c.relationship)+'</small>'+(c.phone?'<small>Phone: <a href="tel:'+escapeHtml(c.phone)+'">'+escapeHtml(c.phone)+'</a></small>':'')+(c.email?'<small>Email: <a href="mailto:'+escapeHtml(c.email)+'">'+escapeHtml(c.email)+'</a></small>':'')+(c.notes?'<small>'+escapeHtml(c.notes)+'</small>':'')+(phase8Adults()?'<div class="phase8-actions"><button type="button" class="text-button" data-contact-delete="'+escapeHtml(c.id)+'">Remove</button></div>':'')+'</article>').join("")||'<p class="phase8-muted">No emergency contacts have been added.</p>';
    $("family-documents-list").innerHTML=documents.data.map(d=>'<article class="document-card"><strong>'+escapeHtml(d.title)+'</strong><small>'+escapeHtml(d.file_name)+' · '+(d.size_bytes/1024/1024).toFixed(2)+' MB · '+escapeHtml(phase8Time(d.created_at))+'</small>'+(d.description?'<small>'+escapeHtml(d.description)+'</small>':'')+'<div class="phase8-actions"><button type="button" class="text-button" data-document-open="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Open securely</button>'+(d.uploaded_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-document-delete="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No documents uploaded yet.</p>';
    const {data:memberDates,error:memberDatesError}=await client.from("family_timeline_events").select("title,event_type,event_date,member_id,repeats_yearly").eq("family_id",fid).eq("event_type","birthday").not("member_id","is",null).order("event_date");
    if(memberDatesError)throw memberDatesError;
    phase3RenderMemberProfiles(members.data,memberDates||[]);
    phase8Channel=client.channel("family-messages-"+fid).on("postgres_changes",{event:"INSERT",schema:"public",table:"family_messages",filter:"family_id=eq."+fid},payload=>{const msg=payload.new;if(msg.sender_id!==user.id)message("New family message from "+phase8Name(msg.sender_id));loadPhase8MessagesOnly(fid).catch(fail);loadPhase14().catch(fail);}).subscribe();
  }
  async function loadPhase8MessagesOnly(fid){
    if(!activeFamily||activeFamily.id!==fid)return;
    const {data,error}=await client.from("family_messages").select("id,sender_id,body,created_at").eq("family_id",fid).order("created_at",{ascending:true}).limit(100);
    if(error)throw error;
    $("family-chat-list").innerHTML=data.map(m=>'<div class="chat-bubble '+(m.sender_id===user.id?"mine":"")+'"><strong>'+escapeHtml(phase8Name(m.sender_id))+'</strong><p>'+escapeHtml(m.body)+'</p><small>'+escapeHtml(phase8Time(m.created_at))+'</small></div>').join("")||'<p class="phase8-muted">No messages yet. Start the family conversation.</p>';
    $("family-chat-list").scrollTop=$("family-chat-list").scrollHeight;
  }
  $("family-chat-form").addEventListener("submit",async e=>{e.preventDefault();try{const body=$("family-chat-message").value.trim();if(!body)return;const {error}=await client.from("family_messages").insert({family_id:activeFamily.id,sender_id:user.id,body});if(error)throw error;$("family-chat-message").value="";await loadPhase8MessagesOnly(activeFamily.id);}catch(err){fail(err);}});
  $("family-note-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_shared_notes").insert({family_id:activeFamily.id,title:$("family-note-title").value.trim(),body:$("family-note-body").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase8(); await loadPhase9();message("Family note saved.");}catch(err){fail(err);}});
  $("family-poll-form").addEventListener("submit",async e=>{e.preventDefault();try{const options=$("family-poll-options").value.split("\n").map(x=>x.trim()).filter(Boolean);if(options.length<2||options.length>8)throw new Error("Enter between two and eight choices, one per line.");const raw=$("family-poll-close").value;const {error}=await client.from("family_polls").insert({family_id:activeFamily.id,question:$("family-poll-question").value.trim(),options,closes_at:raw?new Date(raw).toISOString():null,created_by:user.id});if(error)throw error;e.target.reset();await loadPhase8(); await loadPhase9();message("Family poll created.");}catch(err){fail(err);}});
  $("emergency-contact-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!phase8Adults())throw new Error("Adult family access is required.");const {error}=await client.from("family_emergency_contacts").insert({family_id:activeFamily.id,contact_name:$("emergency-name").value.trim(),relationship:$("emergency-relationship").value.trim(),phone:$("emergency-phone").value.trim(),email:$("emergency-email").value.trim(),notes:$("emergency-notes").value.trim(),is_primary:$("emergency-primary").checked,created_by:user.id});if(error)throw error;e.target.reset();await loadPhase8(); await loadPhase9();message("Emergency contact saved.");}catch(err){fail(err);}});
  $("family-document-form").addEventListener("submit",async e=>{e.preventDefault();try{const file=$("family-document-file").files[0];if(!file)throw new Error("Choose a document to upload.");if(file.size>10*1024*1024)throw new Error("Files must be 10 MB or smaller.");const allowed=["application/pdf","image/png","image/jpeg","text/plain","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document"];if(!allowed.includes(file.type))throw new Error("Choose a PDF, PNG, JPG, TXT, DOC or DOCX file.");const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120);const path=activeFamily.id+"/documents/"+user.id+"/"+crypto.randomUUID()+"-"+safeName;const upload=await client.storage.from("family-memories").upload(path,file,{contentType:file.type,upsert:false});if(upload.error)throw upload.error;const {error}=await client.from("family_documents").insert({family_id:activeFamily.id,title:$("family-document-title").value.trim(),description:$("family-document-description").value.trim(),storage_path:path,file_name:file.name,mime_type:file.type,size_bytes:file.size,uploaded_by:user.id});if(error){await client.storage.from("family-memories").remove([path]);throw error;}e.target.reset();await loadPhase8(); await loadPhase9();message("Private family document uploaded.");}catch(err){fail(err);}});
  document.addEventListener("click",async e=>{const ne=e.target.closest("[data-note-edit]"),nd=e.target.closest("[data-note-delete]"),pv=e.target.closest("[data-poll-vote]"),pr=e.target.closest("[data-poll-remove]"),pd=e.target.closest("[data-poll-delete]"),cd=e.target.closest("[data-contact-delete]"),doOpen=e.target.closest("[data-document-open]"),dd=e.target.closest("[data-document-delete]");try{
    if(ne){const {data,error}=await client.from("family_shared_notes").select("id,title,body").eq("id",ne.dataset.noteEdit).eq("family_id",activeFamily.id).single();if(error)throw error;const title=prompt("Edit note title",data.title);if(title===null)return;const body=prompt("Edit note",data.body);if(body===null)return;const res=await client.from("family_shared_notes").update({title:title.trim(),body:body.trim(),updated_at:new Date().toISOString()}).eq("id",data.id).eq("family_id",activeFamily.id);if(res.error)throw res.error;await loadPhase8(); await loadPhase9();message("Family note updated.");}
    if(nd){if(!confirm("Delete this family note?"))return;const {error}=await client.from("family_shared_notes").delete().eq("id",nd.dataset.noteDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase8(); await loadPhase9();}
    if(pv){const pollId=pv.dataset.pollVote,selected=document.querySelector('input[name="poll-'+CSS.escape(pollId)+'"]:checked');if(!selected)throw new Error("Choose an answer before voting.");const {error}=await client.from("family_poll_votes").upsert({family_id:activeFamily.id,poll_id:pollId,user_id:user.id,option_text:selected.value},{onConflict:"poll_id,user_id"});if(error)throw error;await loadPhase8(); await loadPhase9();message("Your vote was saved.");}
    if(pr){const {error}=await client.from("family_poll_votes").delete().eq("poll_id",pr.dataset.pollRemove).eq("family_id",activeFamily.id).eq("user_id",user.id);if(error)throw error;await loadPhase8(); await loadPhase9();}
    if(pd){if(!confirm("Delete this poll and its votes?"))return;const {error}=await client.from("family_polls").delete().eq("id",pd.dataset.pollDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase8(); await loadPhase9();}
    if(cd){if(!phase8Adults())throw new Error("Adult family access is required.");if(!confirm("Remove this emergency contact?"))return;const {error}=await client.from("family_emergency_contacts").delete().eq("id",cd.dataset.contactDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase8(); await loadPhase9();}
    if(doOpen){const {data,error}=await client.storage.from("family-memories").createSignedUrl(doOpen.dataset.documentPath,90);if(error)throw error;window.open(data.signedUrl,"_blank","noopener");}
    if(dd){if(!confirm("Permanently delete this family document?"))return;const {error}=await client.from("family_documents").delete().eq("id",dd.dataset.documentDelete).eq("family_id",activeFamily.id);if(error)throw error;const removed=await client.storage.from("family-memories").remove([dd.dataset.documentPath]);if(removed.error)throw removed.error;await loadPhase8(); await loadPhase9();message("Document deleted.");}
  }catch(err){fail(err);}});


  async function loadPhase9(){
    if(!activeFamily||!user)return;const fid=activeFamily.id;
    const [a,m,w,c]=await Promise.all([
      client.from("family_health_appointments").select("id,title,provider_name,appointment_type,starts_at,follow_up_at,notes").eq("family_id",fid).eq("owner_user_id",user.id).order("starts_at",{ascending:false}).limit(30),
      client.from("family_medications").select("id,name,instructions,prescribing_provider,start_date,end_date,refill_date").eq("family_id",fid).eq("owner_user_id",user.id).order("created_at",{ascending:false}).limit(50),
      client.from("family_wellness_logs").select("id,log_date,activity_minutes,water_glasses,sleep_hours,notes").eq("family_id",fid).eq("owner_user_id",user.id).order("log_date",{ascending:false}).limit(14),
      client.from("family_care_tasks").select("id,title,details,assigned_to,due_at,status").eq("family_id",fid).neq("status","cancelled").order("due_at",{ascending:true}).limit(50)
    ]);for(const x of [a,m,w,c])if(x.error)throw x.error;
    const dt=v=>v?new Date(v).toLocaleString():"Not set";
    $("health-appointment-list").innerHTML=a.data.map(x=>'<article class="health-record"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.appointment_type)+' · '+escapeHtml(dt(x.starts_at))+' · '+escapeHtml(x.provider_name||"")+'</small>'+(x.follow_up_at?'<small>Follow-up: '+escapeHtml(x.follow_up_at)+'</small>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'<button class="text-button small-button" data-h9a="'+escapeHtml(x.id)+'">Delete</button></article>').join("")||'<p class="muted">No appointments recorded.</p>';
    $("health-medication-list").innerHTML=m.data.map(x=>'<article class="health-record"><strong>'+escapeHtml(x.name)+'</strong><small>Provider: '+escapeHtml(x.prescribing_provider||"—")+' · Refill: '+escapeHtml(x.refill_date||"—")+'</small>'+(x.instructions?'<p>'+escapeHtml(x.instructions)+'</p>':'')+'<button class="text-button small-button" data-h9m="'+escapeHtml(x.id)+'">Delete</button></article>').join("")||'<p class="muted">No medication records.</p>';
    $("wellness-log-list").innerHTML=w.data.map(x=>'<article class="health-record"><strong>'+escapeHtml(x.log_date)+'</strong><small>Activity '+x.activity_minutes+' min · Water '+x.water_glasses+' glasses · Sleep '+(x.sleep_hours??"—")+' hours</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'<button class="text-button small-button" data-h9w="'+escapeHtml(x.id)+'">Delete</button></article>').join("")||'<p class="muted">No wellness logs.</p>';
    $("care-task-list").innerHTML=c.data.map(x=>'<article class="health-record"><strong>'+escapeHtml(x.title)+'</strong><small>'+(x.status==="completed"?"Completed":x.assigned_to===user.id?"Assigned to you":x.assigned_to?"Assigned to a family member":"Unassigned")+(x.due_at?' · '+escapeHtml(dt(x.due_at)):'')+'</small>'+(x.details?'<p>'+escapeHtml(x.details)+'</p>':'')+(x.status!=="completed"&&x.assigned_to===user.id?'<button class="text-button small-button" data-h9c="'+escapeHtml(x.id)+'">Complete</button>':'')+(phase8Adults()&&x.status!=="completed"?'<button class="text-button small-button" data-h9c="'+escapeHtml(x.id)+'">Complete</button>':'')+(phase8Adults()?'<button class="text-button small-button" data-h9x="'+escapeHtml(x.id)+'">Delete</button>':'')+'</article>').join("")||'<p class="muted">No family care tasks.</p>';
    $("care-task-assignee").innerHTML='<option value="">Anyone available</option>'+familyMembersCache.map(x=>'<option value="'+escapeHtml(x.user_id)+'">'+escapeHtml(x.display_name)+'</option>').join("");
  }
  $("health-appointment-form").addEventListener("submit",async e=>{e.preventDefault();try{const raw=$("health-appointment-start").value;const {error}=await client.from("family_health_appointments").insert({family_id:activeFamily.id,owner_user_id:user.id,title:$("health-appointment-title").value.trim(),provider_name:$("health-provider").value.trim(),appointment_type:$("health-appointment-type").value,starts_at:new Date(raw).toISOString(),follow_up_at:$("health-follow-up").value||null,notes:$("health-appointment-notes").value.trim()});if(error)throw error;e.target.reset();await loadPhase9();message("Private appointment saved.");}catch(err){fail(err);}});
  $("health-medication-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_medications").insert({family_id:activeFamily.id,owner_user_id:user.id,name:$("health-med-name").value.trim(),instructions:$("health-med-instructions").value.trim(),prescribing_provider:$("health-med-provider").value.trim(),start_date:$("health-med-start").value||null,end_date:$("health-med-end").value||null,refill_date:$("health-med-refill").value||null});if(error)throw error;e.target.reset();await loadPhase9();message("Private medication record saved.");}catch(err){fail(err);}});
  $("wellness-log-form").addEventListener("submit",async e=>{e.preventDefault();try{const sleep=$("wellness-sleep").value;const {error}=await client.from("family_wellness_logs").insert({family_id:activeFamily.id,owner_user_id:user.id,log_date:$("wellness-date").value,activity_minutes:Number($("wellness-activity").value||0),water_glasses:Number($("wellness-water").value||0),sleep_hours:sleep===""?null:Number(sleep),notes:$("wellness-notes").value.trim()});if(error)throw error;await loadPhase9();message("Wellness log saved.");}catch(err){fail(err);}});
  $("care-task-form").addEventListener("submit",async e=>{e.preventDefault();try{if(!phase8Adults())throw new Error("Adult family access is required to create shared care tasks.");const raw=$("care-task-due").value;const {error}=await client.from("family_care_tasks").insert({family_id:activeFamily.id,title:$("care-task-title").value.trim(),details:$("care-task-details").value.trim(),assigned_to:$("care-task-assignee").value||null,due_at:raw?new Date(raw).toISOString():null,created_by:user.id});if(error)throw error;e.target.reset();await loadPhase9();message("Family care task added.");}catch(err){fail(err);}});
  document.addEventListener("click",async e=>{const a=e.target.closest("[data-h9a]"),m=e.target.closest("[data-h9m]"),w=e.target.closest("[data-h9w]"),c=e.target.closest("[data-h9c]"),x=e.target.closest("[data-h9x]");try{if(a){const {error}=await client.from("family_health_appointments").delete().eq("id",a.dataset.h9a).eq("owner_user_id",user.id);if(error)throw error;await loadPhase9();}if(m){const {error}=await client.from("family_medications").delete().eq("id",m.dataset.h9m).eq("owner_user_id",user.id);if(error)throw error;await loadPhase9();}if(w){const {error}=await client.from("family_wellness_logs").delete().eq("id",w.dataset.h9w).eq("owner_user_id",user.id);if(error)throw error;await loadPhase9();}if(c){const {error}=await client.from("family_care_tasks").update({status:"completed",completed_at:new Date().toISOString()}).eq("id",c.dataset.h9c);if(error)throw error;await loadPhase9();message("Care task completed.");}if(x){if(!confirm("Delete this care task?"))return;const {error}=await client.from("family_care_tasks").delete().eq("id",x.dataset.h9x);if(error)throw error;await loadPhase9();}}catch(err){fail(err);}});



  async function loadPhase11(){
    if(!activeFamily||!user)return;
    const fid=activeFamily.id,days=Number($("family-report-range").value||30);
    const since=new Date(Date.now()-days*86400000),cutoff=since.toISOString().slice(0,10),stamp=since.toISOString();
    const [completions,chores,goals,awards,events,members]=await Promise.all([
      client.from("family_chore_completions").select("id,chore_id,completion_date,completed_by,created_at,family_chores(title)").eq("family_id",fid).gte("completion_date",cutoff).order("completion_date",{ascending:false}).limit(500),
      client.from("family_chores").select("id,title,assigned_to,due_date,recurrence").eq("family_id",fid).eq("is_active",true).limit(300),
      client.from("family_goals").select("id,title,status,progress,target_date,assigned_to").eq("family_id",fid).limit(300),
      client.from("family_achievements").select("id,member_id,title,description,points,achievement_type,awarded_at").eq("family_id",fid).gte("awarded_at",stamp).order("awarded_at",{ascending:false}).limit(300),
      client.from("family_events").select("id,title,starts_at,event_type").eq("family_id",fid).gte("starts_at",stamp).lte("starts_at",new Date().toISOString()).order("starts_at",{ascending:true}).limit(300),
      client.from("family_members").select("user_id,display_name").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const x of [completions,chores,goals,awards,events,members])if(x.error)throw x.error;
    const activeGoals=goals.data.filter(g=>!["completed","cancelled"].includes(String(g.status||"").toLowerCase()));
    const avg=activeGoals.length?Math.round(activeGoals.reduce((n,g)=>n+Math.max(0,Math.min(100,Number(g.progress)||0)),0)/activeGoals.length):0;
    $("report-chores-done").textContent=completions.data.length;
    $("report-open-chores").textContent=chores.data.length;
    $("report-goals-active").textContent=activeGoals.length;
    $("report-achievements").textContent=awards.data.length;
    $("report-achievement-points").textContent=awards.data.reduce((n,a)=>n+(Number(a.points)||0),0);
    $("report-family-events").textContent=events.data.length;
    $("report-goal-average").textContent=activeGoals.length?avg+"% average":"No active goals";
    $("report-goal-bar").style.width=avg+"%";
    $("report-goal-caption").textContent=activeGoals.length?activeGoals.length+" active goal"+(activeGoals.length===1?"":"s")+" across your family. Every step forward counts.":"Add a family or personal goal to start tracking progress.";
    const names=new Map(members.data.map(m=>[m.user_id,m.display_name]));
    const people=new Map(members.data.map(m=>[m.user_id,{name:m.display_name,chores:0,awards:0,points:0}]));
    completions.data.forEach(c=>{if(c.completed_by&&people.has(c.completed_by))people.get(c.completed_by).chores++;});
    awards.data.forEach(a=>{if(people.has(a.member_id)){const p=people.get(a.member_id);p.awards++;p.points+=Number(a.points)||0;}});
    $("family-contribution-list").innerHTML=[...people.values()].map(p=>'<article class="contribution-row"><div><strong>'+escapeHtml(p.name)+'</strong><small>'+p.chores+' chore'+(p.chores===1?"":"s")+' completed · '+p.awards+' achievement'+(p.awards===1?"":"s")+'</small></div><span class="score-points">★ '+p.points+' pts</span></article>').join("")||'<p class="muted">Family contributions will appear here.</p>';
    const highlights=[
      ...awards.data.map(a=>({date:new Date(a.awarded_at),title:a.title,detail:(names.get(a.member_id)||"A family member")+" · "+(Number(a.points)||0)+" points",type:"Achievement"})),
      ...completions.data.slice(0,20).map(c=>({date:new Date(c.created_at||c.completion_date),title:c.family_chores?.title||"Household task completed",detail:names.get(c.completed_by)||"Family member",type:"Chore"}))
    ].sort((a,b)=>b.date-a.date).slice(0,12);
    $("family-highlights-list").innerHTML=highlights.map(x=>'<article class="health-record"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.type)+' · '+escapeHtml(x.detail)+' · '+escapeHtml(x.date.toLocaleDateString(undefined,{month:"short",day:"numeric"}))+'</small></article>').join("")||'<p class="muted">Your family&#39;s next highlight is waiting to happen.</p>';
  }
  $("family-report-range").addEventListener("change",()=>loadPhase11().catch(fail));

  async function loadPhase10(){
    if(!activeFamily||!user)return;
    const fid=activeFamily.id;
    const [reminders,events,chores,care,members]=await Promise.all([
      client.from("family_smart_reminders").select("id,title,details,recipient_user_id,remind_at,completed_at,created_by").eq("family_id",fid).is("completed_at",null).order("remind_at",{ascending:true}).limit(60),
      client.from("family_events").select("id,title,starts_at").eq("family_id",fid).gte("starts_at",new Date(Date.now()-86400000).toISOString()).order("starts_at").limit(40),
      client.from("family_chores").select("id,title,due_date,recurrence,assigned_to").eq("family_id",fid).eq("is_active",true).not("due_date","is",null).order("due_date").limit(60),
      client.from("family_care_tasks").select("id,title,due_at,status,assigned_to").eq("family_id",fid).neq("status","completed").not("due_at","is",null).order("due_at").limit(60),
      client.from("family_members").select("user_id,display_name").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const r of [reminders,events,chores,care,members])if(r.error)throw r.error;
    const canManage=phase8Adults();
    $("family-smart-reminder-form").classList.toggle("hidden",!canManage);
    $("smart-reminder-recipient").innerHTML='<option value="">Everyone in the family</option>'+members.data.map(m=>'<option value="'+escapeHtml(m.user_id)+'">'+escapeHtml(m.display_name)+'</option>').join("");
    const dateLabel=v=>new Date(v).toLocaleString(undefined,{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
    $("smart-reminder-count").textContent=reminders.data.length+" open";
    $("smart-reminder-list").innerHTML=reminders.data.map(r=>'<article class="health-record"><strong>'+escapeHtml(r.title)+'</strong><small>'+escapeHtml(dateLabel(r.remind_at))+' · '+escapeHtml(r.recipient_user_id?(members.data.find(m=>m.user_id===r.recipient_user_id)?.display_name||"Assigned member"):"Everyone")+'</small>'+(r.details?'<p>'+escapeHtml(r.details)+'</p>':'')+'<div class="phase8-actions"><button type="button" class="text-button small-button" data-smart-done="'+escapeHtml(r.id)+'">Mark done</button>'+(canManage?'<button type="button" class="text-button small-button" data-smart-delete="'+escapeHtml(r.id)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="muted">No open family reminders.</p>';
    const now=new Date(),todayEnd=new Date(now);todayEnd.setHours(23,59,59,999);
    const weekEnd=new Date(now.getTime()+7*86400000);
    const items=[];
    reminders.data.forEach(x=>items.push({kind:"Reminder",title:x.title,at:new Date(x.remind_at),id:x.id}));
    events.data.forEach(x=>items.push({kind:"Family event",title:x.title,at:new Date(x.starts_at),id:x.id}));
    chores.data.forEach(x=>items.push({kind:"Chore · "+(x.recurrence||"task"),title:x.title,at:new Date(x.due_date+"T23:59:00"),id:x.id}));
    care.data.forEach(x=>items.push({kind:"Care task",title:x.title,at:new Date(x.due_at),id:x.id}));
    const relevant=items.filter(x=>x.at<=weekEnd).sort((a,b)=>a.at-b.at);
    const overdue=relevant.filter(x=>x.at<now),today=relevant.filter(x=>x.at>=now&&x.at<=todayEnd),upcoming=relevant.filter(x=>x.at>todayEnd);
    $("digest-today-count").textContent=today.length;
    $("digest-overdue-count").textContent=overdue.length;
    $("digest-week-count").textContent=relevant.length;
    $("family-digest-list").innerHTML=relevant.slice(0,24).map(x=>'<article class="digest-row"><span class="digest-kind">'+escapeHtml(x.kind)+'</span><div><strong>'+escapeHtml(x.title)+'</strong><small class="'+(x.at<now?'digest-overdue':'')+'">'+(x.at<now?'Overdue · ':'')+escapeHtml(dateLabel(x.at))+'</small></div></article>').join("")||'<p class="muted">Your family schedule is clear for the next seven days.</p>';
  }
  $("family-smart-reminder-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      if(!phase8Adults())throw new Error("Adult family access is required to create shared reminders.");
      const raw=$("smart-reminder-date").value,when=new Date(raw);
      if(!raw||Number.isNaN(when.getTime()))throw new Error("Choose a valid reminder date and time.");
      const {error}=await client.from("family_smart_reminders").insert({family_id:activeFamily.id,title:$("smart-reminder-title").value.trim(),details:$("smart-reminder-details").value.trim(),recipient_user_id:$("smart-reminder-recipient").value||null,remind_at:when.toISOString(),created_by:user.id});
      if(error)throw error;e.target.reset();await loadPhase10();message("Family reminder saved.");
    }catch(err){fail(err);}
  });
  document.addEventListener("click",async e=>{
    const done=e.target.closest("[data-smart-done]"),del=e.target.closest("[data-smart-delete]");
    try{
      if(done){const {error}=await client.from("family_smart_reminders").update({completed_at:new Date().toISOString()}).eq("id",done.dataset.smartDone).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase10();message("Reminder completed.");}
      if(del){if(!confirm("Delete this family reminder?"))return;const {error}=await client.from("family_smart_reminders").delete().eq("id",del.dataset.smartDelete).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase10();message("Reminder deleted.");}
    }catch(err){fail(err);}
  });




  // Phase 3K — preservation tools
  const phase3kItems=[["second-copy","Keep a second backup on a separate device"],["offsite-copy","Keep an encrypted off-site backup"],["annual-export","Download a fresh archive every year"],["restore-test","Test restoring a backup safely"],["media-review","Check that important photos and documents open"],["metadata","Preserve names, dates, places and source citations"],["formats","Keep original files in widely supported formats"],["permissions","Review access and sharing consent"]];
  async function loadPhase3K(){
    if(!activeFamily||!user||!$("heritage-preservation"))return;
    const fid=activeFamily.id,[ed,ver,cor,chk]=await Promise.all([
      client.from("family_history_editions").select("id,edition_year,title,notes,created_at").eq("family_id",fid).order("edition_year",{ascending:false}),
      client.from("family_history_versions").select("id,table_name,record_id,action,changed_by,changed_at").eq("family_id",fid).order("changed_at",{ascending:false}).limit(40),
      client.from("family_history_corrections").select("id,target_table,target_record_id,correction_note,status,review_note,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(40),
      client.from("family_history_checklist").select("item_key,completed").eq("family_id",fid)
    ]);for(const x of [ed,ver,cor,chk])if(x.error)throw x.error;
    $("phase3k-edition-year").value=new Date().getFullYear();
    $("phase3k-editions").innerHTML=(ed.data||[]).map(x=>'<div class="phase3k-item"><strong>'+escapeHtml(x.title)+' · '+x.edition_year+'</strong><small>'+escapeHtml(x.notes||"Annual snapshot")+' · '+niceDate(x.created_at)+'</small></div>').join("")||'<p class="muted">No annual editions yet.</p>';
    $("phase3k-versions").innerHTML=(ver.data||[]).map(x=>'<div class="phase3k-item"><strong>'+escapeHtml(x.action)+' · '+escapeHtml(x.table_name)+'</strong><small>'+escapeHtml(x.record_id)+' · '+niceDate(x.changed_at)+(x.changed_by?' · Contributor '+escapeHtml(x.changed_by.slice(0,8)):'')+'</small></div>').join("")||'<p class="muted">No recorded changes yet.</p>';
    const targets=[["family_history_people",phase3dPeople,"full_name"],["family_history_events",phase3dEvents,"title"],["family_history_records",phase3dRecords,"title"]];
    $("phase3k-correction-target").innerHTML='<option value="">Choose a history record</option>'+targets.flatMap(([t,rows,k])=>rows.map(x=>'<option value="'+t+'|'+escapeHtml(x.id)+'">'+escapeHtml(t.replace("family_history_","")+' · '+(x[k]||x.id))+'</option>')).join("");
    $("phase3k-corrections").innerHTML=(cor.data||[]).map(x=>'<div class="phase3k-item"><strong>'+escapeHtml(x.status.toUpperCase())+' · '+escapeHtml(x.target_table)+'</strong><small>'+escapeHtml(x.correction_note)+' · '+niceDate(x.created_at)+'</small>'+(x.review_note?'<small>'+escapeHtml(x.review_note)+'</small>':"")+(phase3dCanManage()&&x.status==="proposed"?'<div data-id="'+escapeHtml(x.id)+'"><button type="button" data-phase3k-review="accepted">Accept</button> <button type="button" data-phase3k-review="rejected">Reject</button></div>':"")+'</div>').join("")||'<p class="muted">No correction suggestions yet.</p>';
    const done=new Set((chk.data||[]).filter(x=>x.completed).map(x=>x.item_key));
    $("phase3k-checklist").innerHTML=phase3kItems.map(([k,v])=>'<label><input type="checkbox" data-phase3k-check="'+k+'" '+(done.has(k)?"checked":"")+'> <span>'+v+'</span></label>').join("");
  }
  function phase3kData(){return {format:"riehle-family-history-backup",version:1,exported_at:new Date().toISOString(),family:{id:activeFamily.id,name:activeFamily.name},tables:{family_history_people:phase3dPeople,family_history_relationships:phase3dRelationships,family_history_events:phase3dEvents,family_history_records:phase3dRecords,family_memories:phase3gStories}};}
  async function phase3kBackup(){
    if(!user||!activeFamily)throw new Error("Sign in to your family account first.");if(!window.JSZip)throw new Error("ZIP library did not load; refresh and retry.");
    const b=$("phase3k-backup"),s=$("phase3k-backup-status");b.disabled=true;b.textContent="Building archive…";
    try{const zip=new JSZip(),data=phase3kData(),media=[];zip.file("manifest.json",JSON.stringify({format:data.format,version:1,family:data.family,exported_at:data.exported_at}));zip.file("data/family-history.json",JSON.stringify(data,null,2));
      const jobs=[...phase3dPeople.filter(x=>x.photo_path).map(x=>({bucket:"family-profiles",path:x.photo_path,kind:"portrait",id:x.id})),...phase3dRecords.filter(x=>x.storage_url).map(x=>({bucket:"family-history-archive",path:x.storage_url,kind:"record",id:x.id})),...phase3gStories.filter(x=>x.photo_path).map(x=>({bucket:"family-memories",path:x.photo_path,kind:"memory-photo",id:x.id})),...phase3gStories.filter(x=>x.recording_path).map(x=>({bucket:"family-memories",path:x.recording_path,kind:"memory-recording",id:x.id}))];let count=0;
      for(const x of jobs){const {data:blob,error}=await client.storage.from(x.bucket).download(x.path);if(error){media.push({...x,error:error.message});continue;}const ext=(x.path.split(".").pop()||"bin").replace(/[^a-z0-9]/gi,"").slice(0,8)||"bin",name="media/"+x.kind+"-"+x.id+"."+ext;zip.file(name,blob);media.push({...x,archive_path:name});s.textContent="Packaging media "+(++count)+" of "+jobs.length;}
      zip.file("media-index.json",JSON.stringify(media,null,2));zip.file("README.txt","Private Riehle Family Hub archive. Keep this file secure. Restoration merges records and does not delete entries absent from the backup.");
      const blob=await zip.generateAsync({type:"blob",compression:"DEFLATE"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="riehle-family-archive-"+new Date().toISOString().slice(0,10)+".zip";link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);s.textContent="Downloaded. "+count+" of "+jobs.length+" media files included.";message("Family archive downloaded.");
    }finally{b.disabled=false;b.textContent="Download complete family ZIP";}
  }
  async function phase3kRestore(file){
    if(!file)return;if(!phase3dCanManage())throw new Error("Only family adults, admins or owners can restore backups.");if(!window.JSZip)throw new Error("ZIP library did not load.");
    if(!confirm("Restore this ZIP into "+activeFamily.name+"? Existing entries not in the backup will not be deleted."))return;
    const zip=await JSZip.loadAsync(file),mf=zip.file("manifest.json"),df=zip.file("data/family-history.json");if(!mf||!df)throw new Error("Archive manifest or data is missing.");
    const m=JSON.parse(await mf.async("string")),d=JSON.parse(await df.async("string"));if(m.format!=="riehle-family-history-backup"||d.format!==m.format||d.family?.id!==activeFamily.id)throw new Error("This archive does not belong to the active family.");
    const media=JSON.parse(await (zip.file("media-index.json")?.async("string")||Promise.resolve("[]"))),paths={};
    for(const x of media.filter(v=>v.archive_path&&zip.file(v.archive_path))){if(!["family-profiles","family-history-archive","family-memories"].includes(x.bucket))continue;const blob=await zip.file(x.archive_path).async("blob"),ext=(x.path.split(".").pop()||"bin").replace(/[^a-z0-9]/gi,"").slice(0,8)||"bin",file=crypto.randomUUID()+"."+ext,path=(bucket==="family-history-archive"?activeFamily.id+"/":activeFamily.id+"/"+user.id+"/")+"restored-"+file;const {error}=await client.storage.from(x.bucket).upload(path,blob,{upsert:false,contentType:blob.type||"application/octet-stream"});if(error)throw error;paths[x.kind+":"+x.id]=path;}
    const t=d.tables||{},merge=async(name,rows)=>{if(rows?.length){const {error}=await client.from(name).upsert(rows.map(x=>({...x,family_id:activeFamily.id})),{onConflict:"id"});if(error)throw error;}};
    await merge("family_history_people",(t.family_history_people||[]).map(x=>({...x,photo_path:paths["portrait:"+x.id]||x.photo_path})));
    await merge("family_history_relationships",t.family_history_relationships||[]);await merge("family_history_events",t.family_history_events||[]);
    await merge("family_history_records",(t.family_history_records||[]).map(x=>({...x,storage_url:paths["record:"+x.id]||x.storage_url})));
    // Story rows are deliberately not bulk-restored: this avoids overwriting required attribution fields not included in the history view.
    await loadPhase3D();await loadPhase3K();message("Archive restored. Existing records absent from the ZIP were left untouched.");
  }
  $("phase3k-backup")?.addEventListener("click",()=>phase3kBackup().catch(fail));
  $("phase3k-restore-file")?.addEventListener("change",e=>phase3kRestore(e.target.files?.[0]).catch(fail).finally(()=>e.target.value=""));
  $("phase3k-create-edition")?.addEventListener("click",async()=>{try{if(!phase3dCanManage())throw new Error("Only family adults, admins or owners can publish an edition.");const y=Number($("phase3k-edition-year").value),title=$("phase3k-edition-title").value.trim();if(!Number.isInteger(y)||y<1900||y>2200||!title)throw new Error("Enter a valid year and title.");const {error}=await client.from("family_history_editions").insert({family_id:activeFamily.id,edition_year:y,title,notes:$("phase3k-edition-notes").value.trim(),snapshot:phase3kData(),created_by:user.id});if(error)throw error;await loadPhase3K();message("Annual edition saved.");}catch(e){fail(e);}});
  $("phase3k-correction-form")?.addEventListener("submit",async e=>{e.preventDefault();try{const [target_table,target_record_id]=($("phase3k-correction-target").value||"").split("|"),correction_note=$("phase3k-correction-note").value.trim();if(!target_table||!target_record_id||!correction_note)throw new Error("Choose a record and describe the correction.");const {error}=await client.from("family_history_corrections").insert({family_id:activeFamily.id,target_table,target_record_id,correction_note,proposed_values:{},created_by:user.id});if(error)throw error;$("phase3k-correction-note").value="";await loadPhase3K();message("Correction submitted for review.");}catch(e){fail(e);}});
  $("phase3k-corrections")?.addEventListener("click",async e=>{const b=e.target.closest("[data-phase3k-review]");if(!b)return;try{const id=b.closest("[data-id]")?.dataset.id;if(!id||!phase3dCanManage())throw new Error("Not authorized to review this suggestion.");const note=prompt("Optional review note:")||null;const {error}=await client.from("family_history_corrections").update({status:b.dataset.phase3kReview,review_note:note,reviewed_by:user.id,reviewed_at:new Date().toISOString()}).eq("id",id).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase3K();message("Correction review saved.");}catch(e){fail(e);}});
  $("phase3k-checklist")?.addEventListener("change",async e=>{const b=e.target.closest("[data-phase3k-check]");if(!b)return;try{const {error}=await client.from("family_history_checklist").upsert({family_id:activeFamily.id,item_key:b.dataset.phase3kCheck,completed:b.checked,completed_by:user.id,updated_at:new Date().toISOString()},{onConflict:"family_id,item_key"});if(error)throw error;}catch(e){b.checked=!b.checked;fail(e);}});



  // Phase 3M — Oral History Studio
  let phase3mInterviews=[],phase3mRecorder=null,phase3mStream=null,phase3mChunks=[],phase3mBlob=null,phase3mRecognition=null,phase3mStartedAt=0;
  function phase3mRender(){const root=$("phase3m-interviews");if(!root)return;root.innerHTML=phase3mInterviews.map(x=>'<div class="phase3m-item"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.narrator_name||"Narrator not named")+' · '+escapeHtml(x.memory_date||"Undated")+' · '+escapeHtml(x.consent_scope||"family")+' access</small>'+(x._audioUrl?'<audio controls preload="none" src="'+escapeHtml(x._audioUrl)+'"></audio>':"")+(x.transcript?'<details><summary>Read transcript</summary><p>'+escapeHtml(x.transcript)+'</p></details>':"")+'<small>Transcript: '+escapeHtml(x.transcript_status||"not_started")+'</small>'+((x.created_by===user.id||phase3dCanManage())?'<button type="button" data-phase3m-edit="'+escapeHtml(x.id)+'">Edit transcript</button>':"")+'<button type="button" data-phase3m-exhibit="'+escapeHtml(x.id)+'">Add to exhibit selections</button></div>').join("")||'<p class="muted">No oral histories recorded yet.</p>'; }
  async function phase3mRefresh(){if(!$("phase3m-interviews")||!activeFamily||!user)return;const {data,error}=await client.from("family_memories").select("id,title,story,memory_date,story_type,person_id,recording_path,recording_mime_type,narrator_name,interviewer_name,consent_scope,consent_confirmed,transcript,transcript_status,duration_seconds,created_by,created_at").eq("family_id",activeFamily.id).eq("story_type","interview").order("memory_date",{ascending:false});if(error)throw error;phase3mInterviews=await Promise.all((data||[]).map(async x=>{if(x.recording_path){const {data:d}=await client.storage.from("family-memories").createSignedUrl(x.recording_path,3600);x._audioUrl=d?.signedUrl||"";}return x;}));phase3gStories=[...phase3gStories.filter(x=>x.story_type!=="interview"),...phase3mInterviews];phase3mRender();}
  async function phase3mStop(){if(phase3mRecorder&&phase3mRecorder.state!=="inactive")phase3mRecorder.stop();if(phase3mStream){phase3mStream.getTracks().forEach(t=>t.stop());phase3mStream=null;}}
  $("phase3m-record-start")?.addEventListener("click",async()=>{try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error("Audio recording is unavailable in this browser. Try Chrome or Edge over HTTPS.");phase3mStream=await navigator.mediaDevices.getUserMedia({audio:true});phase3mChunks=[];const opts={};if(MediaRecorder.isTypeSupported("audio/webm;codecs=opus"))opts.mimeType="audio/webm;codecs=opus";else if(MediaRecorder.isTypeSupported("audio/mp4"))opts.mimeType="audio/mp4";phase3mRecorder=new MediaRecorder(phase3mStream,opts);phase3mRecorder.ondataavailable=e=>{if(e.data?.size)phase3mChunks.push(e.data);};phase3mRecorder.onstop=()=>{phase3mBlob=new Blob(phase3mChunks,{type:phase3mRecorder.mimeType||"audio/webm"});$("phase3m-preview").src=URL.createObjectURL(phase3mBlob);$("phase3m-preview").hidden=false;$("phase3m-record-indicator").textContent="Recording ready to save";$("phase3m-record-status").textContent="Recorded "+Math.round((Date.now()-phase3mStartedAt)/1000)+" seconds · "+Math.ceil(phase3mBlob.size/1024/1024)+" MB";$("phase3m-record-start").disabled=false;$("phase3m-record-stop").disabled=true;};phase3mStartedAt=Date.now();phase3mRecorder.start(1000);$("phase3m-record-indicator").textContent="● Recording";$("phase3m-record-start").disabled=true;$("phase3m-record-stop").disabled=false;}catch(e){fail(e);}});
  $("phase3m-record-stop")?.addEventListener("click",()=>phase3mStop().catch(fail));
  $("phase3m-transcribe")?.addEventListener("click",()=>{try{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)throw new Error("Speech recognition is not available in this browser. Type or paste the transcript instead.");if(phase3mRecognition)return;if(!confirm("Speech recognition may process audio through your browser’s speech service. Check your browser privacy settings before continuing. Start speech-to-text?"))return;phase3mRecognition=new SR();phase3mRecognition.continuous=true;phase3mRecognition.interimResults=true;phase3mRecognition.lang=navigator.language||"en-US";phase3mRecognition.onresult=e=>{let finalText="",interim="";for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)finalText+=t+" ";else interim+=t;}if(finalText)$("phase3m-transcript").value=($("phase3m-transcript").value+" "+finalText).trim();$("phase3m-record-status").textContent=interim?"Hearing: "+interim:"Speech recognition active";};phase3mRecognition.onerror=e=>{$("phase3m-record-status").textContent="Speech recognition: "+e.error;};phase3mRecognition.onend=()=>{phase3mRecognition=null;$("phase3m-transcribe").disabled=false;$("phase3m-transcribe-stop").disabled=true;};phase3mRecognition.start();$("phase3m-transcribe").disabled=true;$("phase3m-transcribe-stop").disabled=false;}catch(e){fail(e);}});
  $("phase3m-transcribe-stop")?.addEventListener("click",()=>{phase3mRecognition?.stop();phase3mRecognition=null;$("phase3m-transcribe").disabled=false;$("phase3m-transcribe-stop").disabled=true;});
  $("phase3m-form")?.addEventListener("submit",async e=>{e.preventDefault();let path=null;try{if(!user||!activeFamily)throw new Error("Sign in to your family account first.");if(!phase3mBlob)throw new Error("Record an interview before saving it.");if(phase3mBlob.size>95*1024*1024)throw new Error("This recording exceeds the 95 MB limit.");if(!$("phase3m-consent-confirm").checked)throw new Error("Confirm that the speaker has given permission.");if(phase3mRecorder?.state==="recording")throw new Error("Stop the recording before saving.");const title=$("phase3m-title").value.trim(),scope=$("phase3m-consent").value;if(!title)throw new Error("Enter an interview title.");const ext=phase3mBlob.type.includes("mp4")?"m4a":"webm",mime=phase3mBlob.type||"audio/webm";path=activeFamily.id+"/"+user.id+"/oral-history/"+crypto.randomUUID()+"."+ext;$("phase3m-save").disabled=true;$("phase3m-save").textContent="Saving recording…";const up=await client.storage.from("family-memories").upload(path,phase3mBlob,{contentType:mime,upsert:false});if(up.error)throw up.error;const transcript=$("phase3m-transcript").value.trim(),row={family_id:activeFamily.id,title,story:transcript,memory_date:$("phase3m-date").value||null,story_type:"interview",person_id:$("phase3m-person").value||null,recording_path:path,recording_mime_type:mime,narrator_name:$("phase3m-narrator").value.trim()||null,interviewer_name:$("phase3m-interviewer").value.trim()||null,consent_scope:scope,consent_confirmed:true,transcript,transcript_status:$("phase3m-transcript-status").value,duration_seconds:Math.round((Date.now()-phase3mStartedAt)/1000),created_by:user.id};const ins=await client.from("family_memories").insert(row);if(ins.error)throw ins.error;$("phase3m-form").reset();$("phase3m-preview").hidden=true;$("phase3m-preview").removeAttribute("src");phase3mBlob=null;phase3mChunks=[];$("phase3m-record-indicator").textContent="Ready to record";$("phase3m-record-status").textContent="Recording saved to private family archive.";await phase3mRefresh();$("phase3m-status").textContent="Interview saved. It remains private to family members.";message("Oral history saved.");}catch(err){if(path)await client.storage.from("family-memories").remove([path]);fail(err);}finally{$("phase3m-save").disabled=false;$("phase3m-save").textContent="Save interview to family archive";}});
  $("phase3m-interviews")?.addEventListener("click",async e=>{const edit=e.target.closest("[data-phase3m-edit]");if(edit){const x=phase3mInterviews.find(v=>v.id===edit.dataset.phase3mEdit);if(!x)return;const transcript=prompt("Edit transcript:",x.transcript||"");if(transcript===null)return;try{const {error}=await client.from("family_memories").update({transcript,story:transcript,transcript_status:"draft",updated_at:new Date().toISOString()}).eq("id",x.id).eq("family_id",activeFamily.id);if(error)throw error;await phase3mRefresh();message("Transcript updated and marked as a draft.");}catch(err){fail(err);}return;}const b=e.target.closest("[data-phase3m-exhibit]");if(!b)return;const x=phase3mInterviews.find(v=>v.id===b.dataset.phase3mExhibit);if(!x)return;if(!phase3lSelected.some(v=>v.key==="interview:"+x.id)){phase3lSelected.push({key:"interview:"+x.id,type:"Oral history",id:x.id,title:x.title,subtitle:[x.narrator_name,x.memory_date].filter(Boolean).join(" · "),body:x.transcript||x.story||"",date:x.memory_date||null,audio_path:x.recording_path,audio_mime_type:x.recording_mime_type,consent_scope:x.consent_scope,consent_confirmed:x.consent_confirmed});phase3lRenderSelected();}location.hash="legacy-museum";message("Interview added to exhibit selections. Review consent before publishing.");});

  // Phase 3L — curated digital museum. Only intentionally selected snapshots are published.
  let phase3lSelected=[];
  const phase3lEsc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function phase3lSources(){
    const out=[];
    phase3dPeople.forEach(x=>out.push({key:"person:"+x.id,type:"Person",id:x.id,title:x.display_name||x.full_name,subtitle:[x.birth_date,x.death_date].filter(Boolean).join(" – "),body:x.biography||"",date:x.birth_date||null}));
    phase3dEvents.forEach(x=>out.push({key:"event:"+x.id,type:"Milestone",id:x.id,title:x.title,subtitle:[x.event_date,x.location_name].filter(Boolean).join(" · "),body:x.description||"",date:x.event_date||null}));
    phase3dRecords.forEach(x=>out.push({key:"record:"+x.id,type:"Historical source",id:x.id,title:x.title,subtitle:[x.record_type,x.record_date,x.source_name].filter(Boolean).join(" · "),body:[x.citation_text,x.notes].filter(Boolean).join("\n\n"),date:x.record_date||null,source_url:x.source_url||null}));
    phase3gStories.filter(x=>x.story_type!=="interview").forEach(x=>out.push({key:"story:"+x.id,type:"Family story",id:x.id,title:x.title,subtitle:[x.memory_date,x.story_type].filter(Boolean).join(" · "),body:x.story||"",date:x.memory_date||null}));
    return out;
  }
  function phase3lRenderSelected(){
    $("phase3l-selected").innerHTML=phase3lSelected.map((x,i)=>'<div class="phase3l-item"><strong>'+phase3lEsc(x.type)+' · '+phase3lEsc(x.title)+'</strong><small>'+phase3lEsc(x.subtitle||"")+'</small><button type="button" data-phase3l-remove="'+i+'">Remove</button></div>').join("")||'<p class="muted">No items selected yet.</p>';
  }
  async function loadPhase3L(){
    if(!activeFamily||!user||!$("legacy-museum"))return;
    const {data,error}=await client.from("family_legacy_exhibits").select("id,slug,title,description,access_level,status,items,created_at,updated_at,published_at").eq("family_id",activeFamily.id).order("updated_at",{ascending:false});
    if(error)throw error;
    $("phase3l-exhibits").innerHTML=(data||[]).map(x=>'<div class="phase3l-item"><strong>'+phase3lEsc(x.title)+'</strong><small>'+phase3lEsc(x.access_level)+' · '+phase3lEsc(x.status)+' · '+(x.items?.length||0)+' selected items</small><div class="phase3l-actions">'+(x.status==="published"?'<button type="button" data-phase3l-unpublish="'+x.id+'">Unpublish</button>':'<button type="button" data-phase3l-publish="'+x.id+'">Publish</button>')+' <button type="button" data-phase3l-delete="'+x.id+'">Delete</button> <a href="museum.html?slug='+encodeURIComponent(x.slug)+'" target="_blank" rel="noopener">Preview ↗</a></div></div>').join("")||'<p class="muted">No exhibits yet. Create your first collection.</p>';
    const opts=phase3lSources();$("phase3l-source").innerHTML='<option value="">Select a source…</option>'+opts.map(x=>'<option value="'+phase3lEsc(x.key)+'">'+phase3lEsc(x.type+' · '+x.title)+'</option>').join("");
  }
  $("phase3l-add-source")?.addEventListener("click",()=>{const key=$("phase3l-source").value,x=phase3lSources().find(v=>v.key===key);if(!x)return;if(phase3lSelected.some(v=>v.key===key)){message("That item is already selected.");return;}phase3lSelected.push(x);phase3lRenderSelected();});
  $("phase3l-selected")?.addEventListener("click",e=>{const b=e.target.closest("[data-phase3l-remove]");if(!b)return;phase3lSelected.splice(Number(b.dataset.phase3lRemove),1);phase3lRenderSelected();});
  $("phase3l-form")?.addEventListener("submit",async e=>{
    e.preventDefault();try{
      if(!phase3dCanManage())throw new Error("Only family owners, admins or adults can create exhibits.");
      const title=$("phase3l-title").value.trim(),description=$("phase3l-description").value.trim(),access_level=$("phase3l-access").value,file=$("phase3l-cover").files[0];
      if(!title)throw new Error("Enter an exhibit title.");if(phase3lSelected.length===0)throw new Error("Select at least one family history item.");
      if(access_level==="public"&&!confirm("Public exhibits can be viewed, copied and indexed by anyone. Confirm that every selected item and any cover image is approved for public sharing."))return;
      const payload={family_id:activeFamily.id,title,description,access_level,status:"draft",items:phase3lSelected.map(({key,type,id,title,subtitle,body,date,source_url,audio_path,audio_mime_type,consent_scope,consent_confirmed})=>({key,type,source_id:id,title,subtitle,body,date,source_url,audio_path,audio_mime_type,consent_scope,consent_confirmed})),created_by:user.id,updated_by:user.id};
      const {data,error}=await client.from("family_legacy_exhibits").insert(payload).select("id,slug").single();if(error)throw error;
      if(file){if(file.size>15*1024*1024)throw new Error("Cover image must be 15 MB or smaller.");const path=activeFamily.id+"/"+data.id+"/cover-"+crypto.randomUUID()+"."+file.name.split(".").pop().toLowerCase();const up=await client.storage.from("family-exhibits").upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;const upd=await client.from("family_legacy_exhibits").update({cover_path:path,updated_by:user.id,updated_at:new Date().toISOString()}).eq("id",data.id);if(upd.error)throw upd.error;}
      $("phase3l-form").reset();phase3lSelected=[];phase3lRenderSelected();await loadPhase3L();$("phase3l-status").textContent="Draft saved. Review its contents before publishing.";message("Museum exhibit saved as a private draft.");
    }catch(err){fail(err);}
  });
  $("phase3l-exhibits")?.addEventListener("click",async e=>{
    const b=e.target.closest("button");if(!b)return;try{if(!phase3dCanManage())throw new Error("Only family owners, admins or adults can manage exhibits.");const id=b.dataset.phase3lPublish||b.dataset.phase3lUnpublish||b.dataset.phase3lDelete;if(!id)return;
      if(b.dataset.phase3lDelete){if(!confirm("Delete this exhibit? Its uploaded cover image will also be removed."))return;const {data,error}=await client.from("family_legacy_exhibits").select("cover_path,items").eq("id",id).single();if(error)throw error;const mediaPaths=[data.cover_path,...(data.items||[]).map(x=>x.audio_public_path)].filter(Boolean);if(mediaPaths.length)await client.storage.from("family-exhibits").remove(mediaPaths);const del=await client.from("family_legacy_exhibits").delete().eq("id",id);if(del.error)throw del.error;}
      else if(b.dataset.phase3lPublish){const {data,error}=await client.from("family_legacy_exhibits").select("access_level,items").eq("id",id).single();if(error)throw error;if(!data.items?.length)throw new Error("An exhibit needs at least one selected item.");if(data.access_level==="public"&&!confirm("Publish this exhibit publicly? Anyone may view, copy or index its contents."))return;let items=data.items||[];if(data.access_level==="public"){for(let i=0;i<items.length;i++){const it=items[i];if(it.key?.startsWith("interview:")){if(it.consent_scope!=="public"||it.consent_confirmed!==true)throw new Error("This speaker has not given explicit public-sharing consent.");if(it.audio_path&&!it.audio_public_path){const dl=await client.storage.from("family-memories").download(it.audio_path);if(dl.error)throw dl.error;const p=activeFamily.id+"/"+id+"/oral-history-"+it.source_id+"."+((it.audio_mime_type||"audio/webm").includes("mp4")?"m4a":"webm");const up=await client.storage.from("family-exhibits").upload(p,dl.data,{contentType:it.audio_mime_type||"audio/webm",upsert:false});if(up.error)throw up.error;it.audio_public_path=p;}}}const {error:itemsError}=await client.from("family_legacy_exhibits").update({items}).eq("id",id);if(itemsError)throw itemsError;}const upd=await client.from("family_legacy_exhibits").update({status:"published",published_at:new Date().toISOString(),updated_at:new Date().toISOString(),updated_by:user.id}).eq("id",id);if(upd.error)throw upd.error;}
      else {const upd=await client.from("family_legacy_exhibits").update({status:"draft",published_at:null,updated_at:new Date().toISOString(),updated_by:user.id}).eq("id",id);if(upd.error)throw upd.error;}
      await loadPhase3L();message("Exhibit updated.");
    }catch(err){fail(err);}
  });

  function phase3jEscape(value){return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));}
  async function phase3jBuildBook(){
    if(!activeFamily||!user)throw new Error("Sign in to your family account before building the book.");
    const btn=$("phase3j-build-book");if(btn){btn.disabled=true;btn.textContent="Preparing your family history…";}
    let previewWindow=null;
    try{
      previewWindow=window.open("","_blank");
      if(!previewWindow)throw new Error("Your browser blocked the book preview. Allow pop-ups for this site and try again.");
      previewWindow.document.write("<!doctype html><title>Preparing family history book…</title><p style='font:16px Arial;padding:30px'>Preparing your private family history book…</p>");
      const title=$("phase3j-book-title")?.value.trim()||"Family History";
      const dedication=$("phase3j-dedication")?.value.trim()||"";
      const includeStories=$("phase3j-include-stories")?.checked!==false;
      const includeSources=$("phase3j-include-sources")?.checked!==false;
      const includeLocations=$("phase3j-include-locations")?.checked!==false;
      const people=phase3dPeople.slice(),events=phase3dEvents.slice(),records=phase3dRecords.slice(),stories=includeStories?phase3gStories.slice():[];
      const portraitUrls={};
      await Promise.all(people.filter(p=>p.photo_path).map(async p=>{const {data}=await client.storage.from("family-profiles").createSignedUrl(p.photo_path,600);if(data?.signedUrl)portraitUrls[p.id]=data.signedUrl;}));
      const recordUrls={};
      await Promise.all(records.filter(r=>r.storage_url).map(async r=>{const {data}=await client.storage.from("family-history-archive").createSignedUrl(r.storage_url,600);if(data?.signedUrl)recordUrls[r.id]=data.signedUrl;}));
      const levels=phase3dGenerationMap(),groups=new Map();people.forEach(p=>{const n=levels.get(p.id)||0;if(!groups.has(n))groups.set(n,[]);groups.get(n).push(p);});
      const personById=id=>people.find(p=>p.id===id);
      const statusLabel=s=>({verified:"Verified",supported:"Supported",disputed:"Disputed",unverified:"Unverified"}[s]||"Unverified");
      const relationshipRows=phase3dRelationships.map(rel=>{const p=personById(rel.person_id),other=personById(rel.related_person_id);return p&&other?'<li>'+phase3jEscape(phase3dLabel(p))+' — '+phase3jEscape(rel.relationship_type)+' — '+phase3jEscape(phase3dLabel(other))+'</li>':"";}).filter(Boolean).join("");
      const peopleHtml=[...groups.entries()].sort((a,b)=>a[0]-b[0]).map(([n,list])=>'<section class="chapter"><h2>Generation '+(Number(n)+1)+'</h2><div class="tree-grid">'+list.map(p=>'<article class="person">'+(portraitUrls[p.id]?'<img class="portrait" src="'+phase3jEscape(portraitUrls[p.id])+'" alt="Portrait">':'')+'<h3>'+phase3jEscape(phase3dLabel(p))+'</h3><p class="dates">'+phase3jEscape(phase3dYears(p)||"Dates not recorded")+'</p>'+(p.biography?'<p>'+phase3jEscape(p.biography)+'</p>':'<p class="muted">No biography has been added.</p>')+(p.notes?'<p>'+phase3jEscape(p.notes)+'</p>':'')+'<p class="muted">'+phase3dRelationships.filter(r=>r.person_id===p.id||r.related_person_id===p.id).map(r=>{const other=personById(r.person_id===p.id?r.related_person_id:r.person_id);return other?phase3jEscape(r.relationship_type+": "+phase3dLabel(other)):"";}).filter(Boolean).join(" · ")+'</p></article>').join("")+'</div></section>').join("");
      const timeline=[...events].sort((a,b)=>(a.event_date||"").localeCompare(b.event_date||""));
      const timelineHtml=timeline.length?'<ol class="timeline">'+timeline.map(ev=>'<li><time>'+phase3jEscape(ev.event_date||"Date unknown")+'</time><strong>'+phase3jEscape(ev.title)+'</strong><span class="status">'+phase3jEscape(statusLabel(ev.evidence_status))+'</span>'+(personById(ev.person_id)?'<p>'+phase3jEscape(phase3dLabel(personById(ev.person_id)))+'</p>':'')+(ev.description?'<p>'+phase3jEscape(ev.description)+'</p>':'')+'</li>').join("")+'</ol>':'<p>No timeline events have been recorded yet.</p>';
      const storyHtml=stories.length?'<div class="story-grid">'+stories.map(st=>'<article class="story"><h3>'+phase3jEscape(st.title||"Family memory")+'</h3><p class="dates">'+phase3jEscape(st.memory_date||"Date not recorded")+' · '+phase3jEscape(st.story_type||"Memory")+(personById(st.person_id)?" · "+phase3jEscape(phase3dLabel(personById(st.person_id))):"")+'</p><p>'+phase3jEscape(st.story||"")+'</p></article>').join("")+'</div>':'<p>No family stories have been added yet.</p>';
      const sourceHtml=records.length?'<table><thead><tr><th>Record</th><th>Type / date</th><th>Evidence</th><th>Citation</th></tr></thead><tbody>'+records.map(r=>'<tr><td>'+phase3jEscape(r.title)+(personById(r.history_person_id)?'<br><small>'+phase3jEscape(phase3dLabel(personById(r.history_person_id)))+'</small>':'')+(recordUrls[r.id]?'<br><a href="'+phase3jEscape(recordUrls[r.id])+'">Open private archive file</a>':'')+(/\\.(jpe?g|png|webp)$/i.test(r.source_name||"")&&recordUrls[r.id]?'<br><img class="archive-thumb" src="'+phase3jEscape(recordUrls[r.id])+'" alt="Historical photograph">':'')+'</td><td>'+phase3jEscape(r.record_type)+'<br>'+phase3jEscape(r.record_date||"Undated")+'</td><td>'+phase3jEscape(statusLabel(r.evidence_status))+' · '+phase3jEscape(r.confidence_level||"possible")+'</td><td>'+phase3jEscape(r.citation_text||r.source_name||"Citation not supplied")+(r.source_url?'<br><a href="'+phase3jEscape(r.source_url)+'">'+phase3jEscape(r.source_url)+'</a>':"")+(r.research_notes?'<br><small>'+phase3jEscape(r.research_notes)+'</small>':"")+'</td></tr>').join("")+'</tbody></table>':'<p>No historical source records have been cataloged yet.</p>';
      const geoEvents=events.filter(ev=>ev.latitude!==null&&ev.longitude!==null&&Number.isFinite(Number(ev.latitude))&&Number.isFinite(Number(ev.longitude))).sort((a,b)=>(a.event_date||"").localeCompare(b.event_date||""));
      const geoLats=geoEvents.map(e=>Number(e.latitude)),geoLons=geoEvents.map(e=>Number(e.longitude)),latMin=Math.min(...geoLats),latMax=Math.max(...geoLats),lonMin=Math.min(...geoLons),lonMax=Math.max(...geoLons);
      const mapX=lon=>50+(Number(lon)-lonMin)/Math.max(.0001,lonMax-lonMin)*700,mapY=lat=>330-(Number(lat)-latMin)/Math.max(.0001,latMax-latMin)*280;
      const locationMapSvg=geoEvents.length?'<svg class="ancestral-map" viewBox="0 0 800 380" role="img" aria-label="Schematic plot of recorded ancestral locations"><rect x="0" y="0" width="800" height="380" rx="12" fill="#f4f0e8"/>'+[1,2,3,4,5,6,7].map(n=>'<line x1="'+(n*100)+'" y1="20" x2="'+(n*100)+'" y2="360" stroke="#d9d0c1" stroke-width="1"/>').join("")+[1,2,3].map(n=>'<line x1="20" y1="'+(n*90)+'" x2="780" y2="'+(n*90)+'" stroke="#d9d0c1" stroke-width="1"/>').join("")+(geoEvents.length>1?'<polyline points="'+geoEvents.map(e=>mapX(e.longitude)+','+mapY(e.latitude)).join(" ")+'" fill="none" stroke="#9b7940" stroke-width="3" stroke-dasharray="7 5"/>':"")+geoEvents.map((e,i)=>'<circle cx="'+mapX(e.longitude)+'" cy="'+mapY(e.latitude)+'" r="8" fill="#8d2f2f" stroke="#fff" stroke-width="3"/><text x="'+(mapX(e.longitude)+12)+'" y="'+(mapY(e.latitude)-10)+'" font-size="13" fill="#28231e">'+(i+1)+'. '+phase3jEscape(e.location_name||e.title).slice(0,34)+'</text>').join("")+'</svg><p class="chapter-note">Schematic plotted from family-entered coordinates; connecting line shows chronological order of recorded locations, not a verified travel route.</p>':'';
      const locationHtml=geoEvents.map(ev=>'<li><strong>'+phase3jEscape(ev.location_name||ev.title)+'</strong> — '+phase3jEscape(ev.event_date)+' · '+phase3jEscape(ev.location_details||ev.description||"")+' <a href="https://www.openstreetmap.org/?mlat='+encodeURIComponent(ev.latitude)+'&mlon='+encodeURIComponent(ev.longitude)+'#map=10/'+encodeURIComponent(ev.latitude)+'/'+encodeURIComponent(ev.longitude)+'">View map</a></li>').join("");
      const w=previewWindow;
      const crest=new URL("assets/riehle-family-crest.jpg",window.location.href).href;
      const doc='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+phase3jEscape(title)+'</title><style>@page{size:auto;margin:18mm}*{box-sizing:border-box}body{font:11pt/1.55 Georgia,serif;color:#252321;max-width:900px;margin:0 auto;padding:24px}h1,h2,h3{font-family:Georgia,serif;line-height:1.2}h1{font-size:36pt}h2{font-size:23pt;border-bottom:1px solid #b99b60;padding-bottom:8px}h3{font-size:15pt;margin-bottom:4px}.cover{min-height:85vh;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;page-break-after:always}.crest{width:150px;height:150px;object-fit:contain;margin-bottom:28px}.eyebrow{text-transform:uppercase;letter-spacing:.2em;color:#9b7940;font:10pt Arial}.dedication{font-style:italic;margin-top:40px}.chapter{page-break-before:always}.tree-grid,.story-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.person,.story{border:1px solid #ddd5c7;padding:14px;break-inside:avoid}.portrait{width:100px;height:100px;object-fit:cover;border-radius:50%;float:right}.ancestral-map{width:100%;height:auto;max-height:420px;border:1px solid #d9d2c6;margin:14px 0}.archive-thumb{display:block;max-width:170px;max-height:120px;object-fit:contain;margin-top:8px}.relationships{columns:2;column-gap:28px}.relationships li{break-inside:avoid;margin-bottom:7px}.dates,.muted,small{color:#716b62}.timeline{padding-left:22px}.timeline li{margin:0 0 18px;padding-left:5px;break-inside:avoid}.timeline time{display:block;color:#8a6a35;font-weight:bold}.status{display:inline-block;margin-left:8px;font:8pt Arial;text-transform:uppercase;border:1px solid #b99b60;border-radius:12px;padding:2px 7px}table{border-collapse:collapse;width:100%;font-size:9pt}th,td{text-align:left;vertical-align:top;border:1px solid #d9d2c6;padding:7px}th{background:#f1ede5}a{color:#76582d;overflow-wrap:anywhere}.chapter-note{color:#716b62}@media print{body{padding:0}.cover{min-height:95vh}.chapter{break-before:page}a{color:#444;text-decoration:none}}@media(max-width:620px){.tree-grid,.story-grid{grid-template-columns:1fr}}</style></head><body><header class="cover"><img class="crest" src="'+phase3jEscape(crest)+'" alt="Riehle family crest"><p class="eyebrow">A family legacy · Generations remembered</p><h1>'+phase3jEscape(title)+'</h1><p>People · Places · Stories · History</p>'+(dedication?'<p class="dedication">'+phase3jEscape(dedication)+'</p>':'')+'<p class="chapter-note">Prepared from the private Riehle Family Hub</p></header><section class="chapter"><h2>Contents</h2><ol><li>Our family through generations</li><li>Family timeline and milestones</li>'+(includeStories?'<li>Stories and traditions</li>':'')+(includeSources?'<li>Historical sources and citations</li>':'')+(includeLocations?'<li>Ancestral places and journeys</li>':'')+'</ol><p class="chapter-note">This book reflects information entered by family contributors. Evidence labels are retained so readers can distinguish documented facts from unverified or disputed accounts.</p></section><section class="chapter"><h2>Our family through generations</h2>'+peopleHtml+'<h2>Recorded family relationships</h2>'+(relationshipRows?'<ul class="relationships">'+relationshipRows+'</ul>':'<p>No family relationships have been recorded yet.</p>')+'</section><section class="chapter"><h2>Family timeline and milestones</h2>'+timelineHtml+'</section>'+(includeStories?'<section class="chapter"><h2>Stories and traditions</h2>'+storyHtml+'</section>':'')+(includeSources?'<section class="chapter"><h2>Historical sources and citations</h2>'+sourceHtml+'</section>':'')+(includeLocations?'<section class="chapter"><h2>Ancestral places and journeys</h2>'+(locationMapSvg?locationMapSvg:'<p>No geocoded locations have been added. Add event coordinates in the Family Hub to build this section.</p>')+(locationHtml?'<ul>'+locationHtml+'</ul>':'')+'<p class="chapter-note">Map references open OpenStreetMap. Location pins are based on coordinates entered by family members.</p></section>':'')+'<footer class="chapter"><h2>Preserving our story</h2><p>This family history book is a snapshot of the information preserved by the family at the time it was created. New discoveries, corrections and stories can be added to future editions.</p></footer></body></html>';
      w.document.open();w.document.write(doc);w.document.close();w.focus();setTimeout(()=>w.print(),900);
    }finally{if(btn){btn.disabled=false;btn.textContent="Preview & print family history book";}}
  }
  $("phase3j-build-book")?.addEventListener("click",()=>phase3jBuildBook().catch(fail));

  let phase3dPeople=[],phase3dRelationships=[],phase3dEvents=[],phase3dRecords=[],phase3fMembers=[],phase3fPhotoUrls={},phase3gStories=[],phase3iMap=null,phase3iMarkers=null;
  const phase3dCanManage=()=>["owner","admin","adult"].includes(activeFamily?.role);
  const phase3dLabel=p=>p?.display_name||p?.full_name||"Unknown relative";
  const phase3dYears=p=>(p.birth_date?p.birth_date.slice(0,4):"")+(p.death_date?" – "+p.death_date.slice(0,4):p.is_living?" – Present":"");
  function phase3dGenerationMap(){
    const ids=new Set(phase3dPeople.map(p=>p.id)),parents=[];
    phase3dRelationships.forEach(r=>{if(!ids.has(r.person_id)||!ids.has(r.related_person_id))return;
      if(r.relationship_type==="parent")parents.push([r.person_id,r.related_person_id]);
      if(r.relationship_type==="child")parents.push([r.related_person_id,r.person_id]);
    });
    const level=new Map(phase3dPeople.map(p=>[p.id,0]));
    for(let pass=0;pass<phase3dPeople.length;pass++){let changed=false;parents.forEach(([a,b])=>{if(level.get(b)<level.get(a)+1){level.set(b,level.get(a)+1);changed=true;}});if(!changed)break;}
    const min=Math.min(0,...level.values());level.forEach((v,k)=>level.set(k,v-min));
    return level;
  }
  async function loadPhase3D(){
    if(!activeFamily||!user||!$("phase3d-tree"))return;
    const fid=activeFamily.id;
    const [people,rels,events,records,members,stories]=await Promise.all([
      client.from("family_history_people").select("id,full_name,display_name,birth_date,death_date,is_living,biography,photo_path,notes,linked_member_user_id,created_by").eq("family_id",fid).order("full_name"),
      client.from("family_history_relationships").select("id,person_id,related_person_id,relationship_type,notes,created_by").eq("family_id",fid),
      client.from("family_history_events").select("id,person_id,title,event_type,event_date,description,location_name,location_details,latitude,longitude,evidence_status,confidence_level,created_by").eq("family_id",fid).order("event_date",{ascending:false}),
      client.from("family_history_records").select("id,ancestor_id,history_person_id,event_id,title,record_type,record_date,source_name,source_url,storage_url,notes,citation_text,research_notes,evidence_status,confidence_level,created_by").eq("family_id",fid).order("created_at",{ascending:false}),
      client.from("family_members").select("user_id,display_name,role,status").eq("family_id",fid).eq("status","active").order("display_name"),
      client.from("family_memories").select("id,title,story,memory_date,story_type,person_id,recording_path,recording_mime_type,narrator_name,interviewer_name,consent_scope,consent_confirmed,transcript,transcript_status,duration_seconds,created_by,created_at").eq("family_id",fid).order("memory_date",{ascending:false}).limit(100)
    ]);
    for(const x of [people,rels,events,records,members,stories])if(x.error)throw x.error;
    phase3dPeople=people.data||[];if($("phase3m-person"))$("phase3m-person").innerHTML='<option value="">Family-wide / not listed</option>'+phase3dPeople.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(phase3dLabel(p))+'</option>').join("");phase3dRelationships=rels.data||[];phase3dEvents=events.data||[];phase3dRecords=records.data||[];phase3fMembers=members.data||[];phase3gStories=stories.data||[];
    phase3fPhotoUrls={};await Promise.all(phase3dPeople.filter(p=>p.photo_path).map(async p=>{const {data}=await client.storage.from("family-profiles").createSignedUrl(p.photo_path,300);if(data?.signedUrl)phase3fPhotoUrls[p.id]=data.signedUrl;}));
    const options=phase3dPeople.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(phase3dLabel(p))+'</option>').join("");
    for(const id of ["phase3d-person-a","phase3d-person-b"])if($(id))$(id).innerHTML=options;
    for(const id of ["phase3d-event-person","phase3d-record-person"])if($(id))$(id).innerHTML='<option value="">'+(id==="phase3d-event-person"?"Family-wide event":"Not linked to one person")+'</option>'+options;
    if($("phase3i-record-event"))$("phase3i-record-event").innerHTML='<option value="">Not linked to an event</option>'+phase3dEvents.map(ev=>'<option value="'+escapeHtml(ev.id)+'">'+escapeHtml(ev.event_date+" · "+ev.title)+'</option>').join("");
    $("phase3d-people-count").textContent=phase3dPeople.length+" people";
    const canManage=phase3dCanManage();
    for(const id of ["phase3d-person-form","phase3d-relationship-form","phase3d-event-form","phase3d-record-form"])if($(id))$(id).classList.toggle("hidden",!canManage);
    renderPhase3D();
  }
  function renderPhase3D(){
    const q=($("phase3d-search")?.value||"").trim().toLowerCase(),genFilter=$("phase3d-generation-filter")?.value||"all";
    const levels=phase3dGenerationMap(),matches=phase3dPeople.filter(p=>(p.full_name+" "+p.display_name+" "+p.biography+" "+p.notes).toLowerCase().includes(q));
    const visible=matches.filter(p=>genFilter==="all"||String(levels.get(p.id)||0)===genFilter);
    const generations=[...new Set([...levels.values()])].sort((a,b)=>a-b);
    if($("phase3d-generation-filter"))$("phase3d-generation-filter").innerHTML='<option value="all">All generations</option>'+generations.map(n=>'<option value="'+n+'">'+(n===0?"Founding generation":"Generation "+(n+1))+'</option>').join("");
    if($("phase3d-generation-filter"))$("phase3d-generation-filter").value=genFilter;
    const groups=new Map();visible.forEach(p=>{const n=levels.get(p.id)||0;if(!groups.has(n))groups.set(n,[]);groups.get(n).push(p);});
    $("phase3d-tree").innerHTML=groups.size?[...groups.entries()].sort((a,b)=>a[0]-b[0]).map(([n,items])=>'<section class="phase3e-generation"><div class="phase3e-generation-label">'+(n===0?"FOUNDING GENERATION":"GENERATION "+(n+1))+' <span>'+items.length+' '+(items.length===1?"relative":"relatives")+'</span></div><div class="phase3e-generation-grid">'+items.map(p=>{
      const links=phase3dRelationships.filter(r=>r.person_id===p.id||r.related_person_id===p.id).map(r=>{const other=phase3dPeople.find(x=>x.id===(r.person_id===p.id?r.related_person_id:r.person_id));let type=r.relationship_type;if(r.person_id!==p.id)type=type==="parent"?"child":type==="child"?"parent":type;return other?'<span>'+escapeHtml(type)+': '+escapeHtml(phase3dLabel(other))+'</span>':"";}).join("");
      const actions=phase3dCanManage()?'<div class="phase3e-card-actions"><button type="button" data-phase3e-edit="'+escapeHtml(p.id)+'">Edit profile</button></div>':"";
      const portrait=phase3fPhotoUrls[p.id]?'<img class="phase3f-portrait" src="'+escapeHtml(phase3fPhotoUrls[p.id])+'" alt="Portrait of '+escapeHtml(phase3dLabel(p))+'">':'<div class="phase3e-avatar">'+escapeHtml(initials(phase3dLabel(p)))+'</div>';
      const linked=phase3fMembers.find(m=>m.user_id===p.linked_member_user_id),milestones=phase3dEvents.filter(e=>e.person_id===p.id).map(e=>'<li><b>'+escapeHtml(e.title)+'</b> · '+escapeHtml(e.event_date)+'</li>').join(''),archive=phase3dRecords.filter(r=>r.history_person_id===p.id).map(r=>'<li>'+escapeHtml(r.title)+' · '+escapeHtml(r.record_date||"Undated")+'</li>').join(''),stories=phase3gStories.filter(st=>st.person_id===p.id).map(st=>'<li><b>'+escapeHtml(st.title)+'</b> · '+escapeHtml(st.story_type||"memory")+(st.memory_date?' · '+escapeHtml(st.memory_date):'')+(st.story?'<p>'+escapeHtml(st.story)+'</p>':'')+'</li>').join('');
      const tools=phase3dCanManage()?'<div class="phase3f-tools"><label>Connect to active member<select data-phase3f-link="'+escapeHtml(p.id)+'"><option value="">Not linked</option>'+phase3fMembers.map(m=>'<option value="'+escapeHtml(m.user_id)+'" '+(m.user_id===p.linked_member_user_id?'selected':'')+'>'+escapeHtml(m.display_name||"Family member")+'</option>').join('')+'</select></label><label>Upload private portrait<input type="file" accept="image/jpeg,image/png,image/webp" data-phase3f-photo="'+escapeHtml(p.id)+'"></label></div>':'';
      return '<article class="phase3e-person-card phase3f-person-card"><div class="phase3e-person-top">'+portrait+'<div><strong>'+escapeHtml(phase3dLabel(p))+'</strong><small>'+escapeHtml(phase3dYears(p)||"Dates not recorded")+'</small>'+(linked?'<small>Connected member: '+escapeHtml(linked.display_name||"Active family member")+'</small>':'')+'</div></div>'+(p.biography?'<p>'+escapeHtml(p.biography)+'</p>':'')+'<details class="phase3f-legacy-details"><summary>Explore legacy profile</summary>'+(p.notes?'<p>'+escapeHtml(p.notes)+'</p>':'<p class="muted">No additional story notes yet.</p>')+'<h4>Family milestones</h4><ul>'+(milestones||'<li>No milestones linked yet.</li>')+'</ul><h4>Family stories & traditions</h4><ul>'+(stories||'<li>No stories connected yet. Add one in Stories & Memories.</li>')+'</ul><h4>Preserved records</h4><ul>'+(archive||'<li>No archive items linked yet.</li>')+'</ul></details><div class="phase3d-links">'+(links||'<span>No relationships recorded</span>')+'</div>'+actions+tools+'</article>';
    }).join("")+'</div></section>').join(""):'<p class="muted">No relatives match this view. Add a person or choose another generation.</p>';
    const timelineItems=[];
    phase3dPeople.forEach(p=>{if(p.birth_date)timelineItems.push({date:p.birth_date,title:"Born: "+phase3dLabel(p),type:"birth",status:"unverified",description:p.biography||"Birth date from the family profile",person:p});if(p.death_date)timelineItems.push({date:p.death_date,title:"Remembering: "+phase3dLabel(p),type:"memorial",status:"unverified",description:"Passing date from the family profile",person:p});});
    phase3dEvents.forEach(ev=>timelineItems.push({date:ev.event_date,title:ev.title,type:ev.event_type,status:ev.evidence_status||"unverified",description:ev.description,person:phase3dPeople.find(p=>p.id===ev.person_id),event:ev}));
    timelineItems.sort((a,b)=>a.date.localeCompare(b.date));
    const shownTimeline=timelineItems.filter(t=>(t.title+" "+t.type+" "+(t.description||"")+" "+(t.person?phase3dLabel(t.person):"")).toLowerCase().includes(q));
    $("phase3d-timeline").innerHTML=shownTimeline.map(t=>{const sources=t.event?phase3dRecords.filter(r=>r.event_id===t.event.id):[];return '<article class="phase3d-list-item phase3i-timeline-item"><div class="phase3i-timeline-meta"><small>'+escapeHtml(t.date)+' · '+escapeHtml(t.type)+'</small><span class="phase3h-status phase3h-'+escapeHtml(t.status)+'">'+escapeHtml(({verified:"VERIFIED",supported:"SUPPORTED",disputed:"DISPUTED",unverified:"UNVERIFIED"})[t.status]||"UNVERIFIED")+'</span></div><strong>'+escapeHtml(t.title)+'</strong>'+(t.description?'<p>'+escapeHtml(t.description)+'</p>':'')+(t.person?'<small>'+escapeHtml(phase3dLabel(t.person))+'</small>':'')+(sources.length?'<div class="phase3i-source-links"><b>Linked sources</b>'+sources.map(r=>'<span>'+escapeHtml(r.title)+' · '+escapeHtml(r.record_type)+'</span>').join("")+'</div>':'')+'</article>';}).join("")||'<p class="muted">No timeline entries match this view yet. Add life dates or historical events to begin.</p>';
    const mapped=phase3dEvents.filter(ev=>Number.isFinite(Number(ev.latitude))&&Number.isFinite(Number(ev.longitude))&&ev.latitude!==null&&ev.longitude!==null);
    const map=$("phase3i-map"),mapEmpty=$("phase3i-map-empty");
    if(map&&mapped.length&&window.L){map.classList.remove("hidden");if(mapEmpty)mapEmpty.classList.add("hidden");if(!phase3iMap){phase3iMap=window.L.map(map,{scrollWheelZoom:false});window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',maxZoom:19}).addTo(phase3iMap);phase3iMarkers=window.L.featureGroup().addTo(phase3iMap);}phase3iMarkers.clearLayers();mapped.forEach(ev=>{const marker=window.L.marker([Number(ev.latitude),Number(ev.longitude)]).addTo(phase3iMarkers),popup=document.createElement("div"),strong=document.createElement("strong"),small=document.createElement("small");strong.textContent=ev.location_name||ev.title;small.textContent=ev.event_date+" · "+ev.event_type;popup.append(strong,document.createElement("br"),small);marker.bindPopup(popup);});phase3iMap.fitBounds(phase3iMarkers.getBounds().pad(.18),{maxZoom:8});setTimeout(()=>phase3iMap.invalidateSize(),100);}
    else if(map){map.classList.add("hidden");if(mapEmpty){mapEmpty.classList.remove("hidden");mapEmpty.textContent=mapped.length?"Interactive map library unavailable. Use the location links below.":"No mapped family locations yet. Add a place and coordinates to a timeline event to see it here.";}}
    const locations=$("phase3i-location-list");if(locations)locations.innerHTML=mapped.map(ev=>'<article class="phase3i-location"><strong>'+escapeHtml(ev.location_name||ev.title)+'</strong><small>'+escapeHtml(ev.event_date)+' · '+escapeHtml(ev.event_type)+'</small><p>'+escapeHtml(ev.location_details||ev.description||"")+'</p><a href="https://www.openstreetmap.org/?mlat='+encodeURIComponent(ev.latitude)+'&mlon='+encodeURIComponent(ev.longitude)+'#map=10/'+encodeURIComponent(ev.latitude)+'/'+encodeURIComponent(ev.longitude)+'" target="_blank" rel="noopener">Open location ↗</a></article>').join("")||'<p class="muted">Add latitude and longitude to an event to place it on the family map.</p>';
    const rq=($("phase3h-research-search")?.value||"").toLowerCase(),statusFilter=$("phase3h-status-filter")?.value||"all";
    $("phase3d-records").innerHTML=phase3dRecords.filter(r=>(r.title+" "+r.notes+" "+r.source_name+" "+r.record_type+" "+(r.citation_text||"")+" "+(r.research_notes||"")).toLowerCase().includes(q)&&(!rq||(r.title+" "+r.notes+" "+r.source_name+" "+r.record_type+" "+(r.citation_text||"")+" "+(r.research_notes||"")).toLowerCase().includes(rq))&&(statusFilter==="all"||r.evidence_status===statusFilter)).map(r=>{const badge=({verified:"VERIFIED",supported:"SUPPORTED",disputed:"DISPUTED",unverified:"UNVERIFIED"})[r.evidence_status]||"UNVERIFIED";return '<article class="phase3d-list-item phase3h-record"><div class="phase3h-record-top"><span class="phase3h-status phase3h-'+escapeHtml(r.evidence_status||"unverified")+'">'+badge+'</span><small>'+escapeHtml(r.record_type)+' · '+escapeHtml(r.record_date||"Date not set")+' · '+escapeHtml(({possible:"Possible",probable:"Probable",high:"High confidence"})[r.confidence_level]||"Possible")+'</small></div><strong>'+escapeHtml(r.title)+'</strong><p>'+escapeHtml(r.notes||r.source_name||"")+'</p>'+(r.citation_text?'<p class="phase3h-citation"><b>Source citation:</b> '+escapeHtml(r.citation_text)+'</p>':'')+(r.research_notes?'<p><b>Research notes:</b> '+escapeHtml(r.research_notes)+'</p>':'')+(r.source_url?'<a href="'+escapeHtml(r.source_url)+'" target="_blank" rel="noopener">Open source ↗</a>':"")+(r.storage_url?'<button class="text-button small-button" type="button" data-phase3e-record="'+escapeHtml(r.id)+'">Open private file</button>':"")+'</article>';}).join("")||'<p class="muted">No records match this research filter.</p>';
    const relWrap=$("phase3d-relationship-list");
    if(relWrap)relWrap.innerHTML=phase3dRelationships.map(r=>{const a=phase3dPeople.find(p=>p.id===r.person_id),b=phase3dPeople.find(p=>p.id===r.related_person_id);return a&&b?'<div class="phase3e-relationship-row"><span>'+escapeHtml(phase3dLabel(a))+' <b>'+escapeHtml(r.relationship_type)+'</b> '+escapeHtml(phase3dLabel(b))+'</span>'+(phase3dCanManage()?'<button type="button" data-phase3e-delete-rel="'+escapeHtml(r.id)+'">Remove</button>':"")+'</div>':"";}).join("")||'<p class="muted">Relationships will appear here as you connect relatives.</p>';
  }
  if($("phase3d-search")){
    $("phase3d-search").addEventListener("input",renderPhase3D);
    $("phase3d-generation-filter")?.addEventListener("change",renderPhase3D);
    $("phase3h-research-search")?.addEventListener("input",renderPhase3D);
    $("phase3h-status-filter")?.addEventListener("change",renderPhase3D);
    $("phase3d-person-form").addEventListener("submit",async e=>{e.preventDefault();try{
      const name=$("phase3d-person-name").value.trim(),born=$("phase3d-person-born").value||null,died=$("phase3d-person-died").value||null;
      if(born&&died&&died<born)throw new Error("The passing date cannot be earlier than the birth date.");
      const {error}=await client.from("family_history_people").insert({family_id:activeFamily.id,full_name:name,display_name:name,birth_date:born,death_date:died,is_living:!died,biography:$("phase3d-person-bio").value.trim(),photo_path:"",notes:"",created_by:user.id});
      if(error)throw error;e.target.reset();await loadPhase3D();message("Relative added to the family tree.");
    }catch(err){fail(err);}});
    $("phase3d-relationship-form").addEventListener("submit",async e=>{e.preventDefault();try{
      const a=$("phase3d-person-a").value,b=$("phase3d-person-b").value,type=$("phase3d-relationship-type").value;
      if(!a||!b||a===b)throw new Error("Choose two different relatives.");
      const duplicate=phase3dRelationships.some(r=>{const same=r.person_id===a&&r.related_person_id===b&&r.relationship_type===type;const inverse=r.person_id===b&&r.related_person_id===a&&((type==="parent"&&r.relationship_type==="child")||(type==="child"&&r.relationship_type==="parent")||(["spouse","sibling"].includes(type)&&r.relationship_type===type));return same||inverse;});
      if(duplicate)throw new Error("That relationship is already recorded.");
      const {error}=await client.from("family_history_relationships").insert({family_id:activeFamily.id,person_id:a,related_person_id:b,relationship_type:type,notes:"",created_by:user.id});
      if(error)throw error;await loadPhase3D();message("Family relationship saved.");
    }catch(err){fail(err);}});
    $("phase3d-event-form").addEventListener("submit",async e=>{e.preventDefault();try{const latText=$("phase3i-latitude").value.trim(),lonText=$("phase3i-longitude").value.trim();if(!!latText!==!!lonText)throw new Error("Enter both latitude and longitude, or leave both blank.");if(latText&&(!Number.isFinite(Number(latText))||Number(latText)<-90||Number(latText)>90||!Number.isFinite(Number(lonText))||Number(lonText)<-180||Number(lonText)>180))throw new Error("Enter valid coordinates: latitude −90 to 90 and longitude −180 to 180.");const {error}=await client.from("family_history_events").insert({family_id:activeFamily.id,person_id:$("phase3d-event-person").value||null,title:$("phase3d-event-title").value.trim(),event_type:$("phase3d-event-type").value,event_date:$("phase3d-event-date").value,description:$("phase3d-event-description").value.trim(),location_name:$("phase3i-location-name").value.trim()||null,location_details:$("phase3i-location-details").value.trim()||null,latitude:$("phase3i-latitude").value.trim()?Number($("phase3i-latitude").value):null,longitude:$("phase3i-longitude").value.trim()?Number($("phase3i-longitude").value):null,evidence_status:$("phase3i-evidence-status").value,confidence_level:$("phase3i-confidence").value,created_by:user.id});if(error)throw error;e.target.reset();await loadPhase3D();message("Family timeline updated.");}catch(err){fail(err);}});
    $("phase3d-record-form").addEventListener("submit",async e=>{e.preventDefault();try{
      const file=$("phase3d-record-file").files[0];if(!file)throw new Error("Choose a photograph or document first.");if(file.size>15*1024*1024)throw new Error("Files must be 15 MB or smaller.");if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type))throw new Error("Use a JPG, PNG, WebP or PDF file.");
      const path=activeFamily.id+"/"+crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_"),upload=await client.storage.from("family-history-archive").upload(path,file,{contentType:file.type,upsert:false});if(upload.error)throw upload.error;
      const {error}=await client.from("family_history_records").insert({family_id:activeFamily.id,history_person_id:$("phase3d-record-person").value||null,event_id:$("phase3i-record-event").value||null,title:$("phase3d-record-title").value.trim(),record_type:$("phase3d-record-type").value,record_date:$("phase3d-record-date").value||null,source_name:file.name,source_url:$("phase3h-source-url").value.trim()||null,storage_url:path,notes:$("phase3d-record-description").value.trim(),citation_text:$("phase3h-citation").value.trim()||null,research_notes:$("phase3h-notes").value.trim()||null,evidence_status:$("phase3h-status").value,confidence_level:$("phase3h-confidence").value,created_by:user.id});
      if(error){await client.storage.from("family-history-archive").remove([path]);throw error;}e.target.reset();await loadPhase3D();message("Research record saved to the private archive.");
    }catch(err){fail(err);}});
    document.addEventListener("click",async e=>{
      const edit=e.target.closest("[data-phase3e-edit]");if(edit){const p=phase3dPeople.find(x=>x.id===edit.dataset.phase3eEdit);if(!p)return;
        const name=prompt("Relative's full name",p.full_name);if(name===null)return;if(!name.trim())return message("Name cannot be blank.",true);
        const bio=prompt("Biography",p.biography||"");if(bio===null)return;
        const born=prompt("Birth date (YYYY-MM-DD)",p.birth_date||"");if(born===null)return;
        const died=prompt("Passing date (YYYY-MM-DD; leave blank if living)",p.death_date||"");if(died===null)return;
        if(born&&died&&died<born)return message("The passing date cannot be earlier than the birth date.",true);
        try{const {error}=await client.from("family_history_people").update({full_name:name.trim(),display_name:name.trim(),biography:bio,birth_date:born||null,death_date:died||null,is_living:!died,updated_at:new Date().toISOString()}).eq("id",p.id).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase3D();message("Family profile updated.");}catch(err){fail(err);}return;
      }
      const del=e.target.closest("[data-phase3e-delete-rel]");if(del){const rel=phase3dRelationships.find(x=>x.id===del.dataset.phase3eDeleteRel);if(!rel||!confirm("Remove this relationship? The two people and their history will remain."))return;try{const {error}=await client.from("family_history_relationships").delete().eq("id",rel.id).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase3D();message("Relationship removed.");}catch(err){fail(err);}return;}
      const fileBtn=e.target.closest("[data-phase3e-record]");if(fileBtn){const rec=phase3dRecords.find(x=>x.id===fileBtn.dataset.phase3eRecord);if(!rec)return;try{const {data,error}=await client.storage.from("family-history-archive").createSignedUrl(rec.storage_url,90);if(error)throw error;window.open(data.signedUrl,"_blank","noopener");}catch(err){fail(err);}}

    });
    document.addEventListener("change",async e=>{const link=e.target.closest("[data-phase3f-link]");if(link){const p=phase3dPeople.find(x=>x.id===link.dataset.phase3fLink);if(!p)return;try{const {error}=await client.from("family_history_people").update({linked_member_user_id:link.value||null,updated_at:new Date().toISOString()}).eq("id",p.id).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase3D();message("Family member connection updated.");}catch(err){fail(err);}return;}const photo=e.target.closest("[data-phase3f-photo]");if(!photo||!photo.files?.[0])return;const p=phase3dPeople.find(x=>x.id===photo.dataset.phase3fPhoto),file=photo.files[0];if(!p)return;try{if(file.size>5*1024*1024)throw new Error("Portraits must be 5 MB or smaller.");if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("Use a JPG, PNG or WebP portrait.");const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg",path=activeFamily.id+"/"+user.id+"/legacy-"+p.id+"-"+crypto.randomUUID()+"."+ext,up=await client.storage.from("family-profiles").upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;const {error}=await client.from("family_history_people").update({photo_path:path,updated_at:new Date().toISOString()}).eq("id",p.id).eq("family_id",activeFamily.id);if(error){await client.storage.from("family-profiles").remove([path]);throw error;}await loadPhase3D();message("Private portrait saved.");}catch(err){fail(err);}photo.value="";});
  }

  async function loadPhase5(){
    if(!activeFamily||!user)return;
    const fid=activeFamily.id,today=localToday(),now=new Date().toISOString();
    const [chores,completions,homeTasks,goals,events,meals,reminders,notifications,activity,members]=await Promise.all([
      client.from("family_chores").select("id,title,category,due_date,recurrence").eq("family_id",fid).eq("assigned_to",user.id).eq("is_active",true).order("due_date",{ascending:true}).limit(20),
      client.from("family_chore_completions").select("chore_id,completion_date").eq("family_id",fid).order("created_at",{ascending:false}).limit(300),
      client.from("family_home_tasks").select("id,title,category,due_date,status").eq("family_id",fid).eq("assigned_to",user.id).neq("status","completed").order("due_date",{ascending:true}).limit(20),
      client.from("family_goals").select("id,title,target_date,progress,goal_type").eq("family_id",fid).eq("assigned_to",user.id).neq("status","completed").order("target_date",{ascending:true}).limit(20),
      client.from("family_events").select("id,title,event_type,starts_at,location").eq("family_id",fid).gte("starts_at",now).order("starts_at").limit(8),
      client.from("family_meal_plans").select("id,title,meal_type,plan_date").eq("family_id",fid).eq("plan_date",today).order("meal_type"),
      client.from("family_reminders").select("id,title,details,remind_at,completed_at").eq("family_id",fid).eq("user_id",user.id).order("remind_at",{ascending:true}).limit(30),
      client.from("family_notifications").select("id,title,body,notification_type,read_at,created_at").eq("family_id",fid).eq("user_id",user.id).order("created_at",{ascending:false}).limit(10),
      client.from("family_activity_log").select("id,actor_user_id,activity_type,summary,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(10),
      client.from("family_members").select("user_id,display_name").eq("family_id",fid).eq("status","active")
    ]);
    for(const result of [chores,completions,homeTasks,goals,events,meals,reminders,notifications,activity,members])if(result.error)throw result.error;
    const latestCompletion=new Map();completions.data.forEach(x=>{if(!latestCompletion.has(x.chore_id))latestCompletion.set(x.chore_id,x.completion_date);});
    const todayDate=new Date(today+"T00:00:00Z");
    const openChores=chores.data.filter(c=>{const last=latestCompletion.get(c.id);if(!last)return true;if(c.recurrence==="one_time")return false;if(c.recurrence==="daily")return last!==today;const lastDate=new Date(last+"T00:00:00Z");if(c.recurrence==="weekly")return Math.floor((todayDate-lastDate)/86400000)>=7;if(c.recurrence==="monthly")return last.slice(0,7)!==today.slice(0,7);return true;});
    const openReminders=reminders.data.filter(x=>!x.completed_at);
    const unread=notifications.data.filter(x=>!x.read_at);
    $("my-chore-count").textContent=openChores.length+homeTasks.data.length;
    $("my-goal-count").textContent=goals.data.length;
    $("my-event-count").textContent=events.data.length;
    $("my-unread-count").textContent=unread.length;
    const dateLabel=value=>new Intl.DateTimeFormat(undefined,{weekday:"short",month:"short",day:"numeric"}).format(new Date(value+"T12:00:00"));
    const timeLabel=value=>new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit",month:"short",day:"numeric"}).format(new Date(value));
    const agenda=[];
    meals.data.forEach(m=>agenda.push({sort:m.meal_type==="breakfast"?1:m.meal_type==="lunch"?2:m.meal_type==="dinner"?3:4,title:m.title,meta:"Today's "+m.meal_type,kind:"Meal"}));
    openChores.filter(c=>!c.due_date||c.due_date<=today).forEach(c=>agenda.push({sort:5,title:c.title,meta:"Chore"+(c.due_date?" · Due "+dateLabel(c.due_date):" · No due date"),kind:"Chore"}));
    homeTasks.data.filter(t=>!t.due_date||t.due_date<=today).forEach(t=>agenda.push({sort:5,title:t.title,meta:"Home task · "+t.category+(t.due_date?" · Due "+dateLabel(t.due_date):""),kind:"Home"}));
    goals.data.filter(g=>g.target_date===today).forEach(g=>agenda.push({sort:6,title:g.title,meta:"Goal due today · "+g.progress+"% complete",kind:"Goal"}));
    events.data.filter(ev=>ev.starts_at.slice(0,10)===today).forEach(ev=>agenda.push({sort:7,title:ev.title,meta:timeLabel(ev.starts_at)+" · "+ev.event_type,kind:"Event"}));
    openReminders.filter(r=>r.remind_at&&r.remind_at.slice(0,10)===today).forEach(r=>agenda.push({sort:8,title:r.title,meta:"Reminder · "+timeLabel(r.remind_at),kind:"Reminder"}));
    $("my-agenda").innerHTML=agenda.sort((x,y)=>x.sort-y.sort).map(x=>'<div class="personal-row"><div class="personal-row-main"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.meta)+'</small></div><span class="personal-kind">'+escapeHtml(x.kind)+'</span></div>').join("")||'<p class="muted">A clear day so far. Add a meal, task or reminder whenever you need one.</p>';
    $("my-reminders").innerHTML=openReminders.map(r=>'<div class="personal-row"><div class="personal-row-main"><strong>'+escapeHtml(r.title)+'</strong><small>'+(r.remind_at?escapeHtml(timeLabel(r.remind_at)):"No time set")+'</small>'+(r.details?'<p>'+escapeHtml(r.details)+'</p>':'')+'</div><div class="personal-actions"><button type="button" class="text-button small-button" data-reminder-done="'+escapeHtml(r.id)+'">Done</button><button type="button" class="text-button small-button" data-reminder-delete="'+escapeHtml(r.id)+'">×</button></div></div>').join("")||'<p class="muted">No reminders yet. Add a personal reminder above.</p>';
    $("my-notifications").innerHTML=notifications.data.map(n=>'<div class="personal-row '+(!n.read_at?'unread':'')+'"><div class="personal-row-main"><strong>'+escapeHtml(n.title)+'</strong><small>'+escapeHtml(n.notification_type)+' · '+escapeHtml(timeLabel(n.created_at))+'</small>'+(n.body?'<p>'+escapeHtml(n.body)+'</p>':'')+'</div>'+(!n.read_at?'<button type="button" class="text-button small-button" data-notification-read="'+escapeHtml(n.id)+'">Mark read</button>':'<span class="personal-kind">Read</span>')+'</div>').join("")||'<p class="muted">No notifications yet. Family updates will appear here.</p>';
    const memberName=id=>members.data.find(m=>m.user_id===id)?.display_name||"A family member";
    $("family-activity-feed").innerHTML=activity.data.map(x=>'<div class="personal-row"><div class="personal-row-main"><strong>'+escapeHtml(x.summary)+'</strong><small>'+escapeHtml(x.actor_user_id===user.id?"You":memberName(x.actor_user_id))+' · '+escapeHtml(timeLabel(x.created_at))+'</small></div></div>').join("")||'<p class="muted">Family activity will appear here as everyone uses the Hub.</p>';
  }
  $("personal-reminder-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try{
      const raw=$("personal-reminder-date").value;
      const remindAt=raw?new Date(raw).toISOString():null;
      const {error}=await client.from("family_reminders").insert({family_id:activeFamily.id,user_id:user.id,title:$("personal-reminder-title").value.trim(),details:$("personal-reminder-details").value.trim(),remind_at:remindAt});
      if(error)throw error;e.target.reset();await loadPhase5();message("Personal reminder saved.");
    }catch(err){fail(err);}
  });
  document.addEventListener("click",async e=>{
    const done=e.target.closest("[data-reminder-done]"),remove=e.target.closest("[data-reminder-delete]"),read=e.target.closest("[data-notification-read]");
    try{
      if(done){const {error}=await client.from("family_reminders").update({completed_at:new Date().toISOString()}).eq("id",done.dataset.reminderDone).eq("family_id",activeFamily.id).eq("user_id",user.id);if(error)throw error;await loadPhase5();message("Reminder completed.");}
      if(remove){const {error}=await client.from("family_reminders").delete().eq("id",remove.dataset.reminderDelete).eq("family_id",activeFamily.id).eq("user_id",user.id);if(error)throw error;await loadPhase5();message("Reminder removed.");}
      if(read){const {error}=await client.from("family_notifications").update({read_at:new Date().toISOString()}).eq("id",read.dataset.notificationRead).eq("family_id",activeFamily.id).eq("user_id",user.id);if(error)throw error;await loadPhase5();}
    }catch(err){fail(err);}
  });

  $("auth-mode-toggle").addEventListener("click",()=>{loginMode=loginMode==="manager"?"member":"manager";authMode();});
  $("auth-form").addEventListener("submit",async e=>{
    e.preventDefault();const password=$("auth-password").value;$("auth-submit").disabled=true;$("auth-message").textContent="Please wait…";
    try{const email=loginMode==="manager"?$("auth-email").value.trim().toLowerCase():memberLoginEmail($("auth-member-name").value);if(loginMode==="manager"&&email.endsWith("@members.riehle.invalid"))throw new Error("Invited relatives must use the family name sign-in option.");const {error}=await client.auth.signInWithPassword({email,password});if(error)throw new Error("The name/email or password was not recognized.");await openApp();}
    catch(err){$("auth-message").textContent=err.message;$("auth-message").classList.add("error");}finally{$("auth-submit").disabled=false;}
  });
  $("invite-account-form").addEventListener("submit",async e=>{
    e.preventDefault();const password=$("invite-account-password").value,confirm=$("invite-account-password-confirm").value;$("invite-account-message").textContent="Creating your private account…";
    try{
      if(!pendingNameInvitation)throw new Error("Open the personal invitation link first.");
      if(password.length<10)throw new Error("Choose a password with at least 10 characters.");
      if(password!==confirm)throw new Error("The passwords do not match.");
      const {data,error}=await client.functions.invoke("family-member-setup",{body:{invite_token:pendingNameInvitation.token,password}});
      if(error)throw error;if(data?.error)throw new Error(data.error);
      const {error:loginError}=await client.auth.signInWithPassword({email:memberLoginEmail(pendingNameInvitation.login_name),password});if(loginError)throw loginError;
      await openApp();
    }catch(err){$("invite-account-message").textContent=err.message||"Could not create your family login.";$("invite-account-message").classList.add("error");}
  });
  $("family-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try {
      const {data,error}=await client.rpc("create_family",{p_name:$("family-name").value.trim(),p_display_name:$("family-display-name").value.trim(),p_timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||"America/Los_Angeles"});
      if(error) throw error;
      await loadFamilies(); activeFamily=families.find(f=>f.id===data)||families[0]; renderFamilySwitcher(); await loadDashboard(); $("meal-date").value=localToday(); await loadPhase2(); $("journal-date").value=localToday(); await loadPhase3(); $("care-date").value=localToday(); $("wellness-date").value=localToday(); await loadPhase4(); await loadPhase3D(); await loadPhase3K(); await phase3mRefresh(); await loadPhase3L(); await loadPhase5(); await loadPhase6(); await loadPhase7(); await loadPhase16(); await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); await loadPhase20(); await loadPhase21(); await loadPhase22(); await loadPhase23(); await loadPhase28(); show("dashboard-view"); message("Your family space is ready.");
    } catch(err){fail(err);}
  });
  $("announcement-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try {
      const announcementTitle=$("announcement-title").value.trim(),announcementBody=$("announcement-body").value.trim();
      const {error}=await client.from("family_announcements").insert({family_id:activeFamily.id,title:announcementTitle,body:announcementBody,priority:$("announcement-priority").value,created_by:user.id});
      if(error) throw error;
      if(["owner","admin"].includes(activeFamily.role)){
        const recipients=await client.from("family_members").select("user_id").eq("family_id",activeFamily.id).eq("status","active").neq("user_id",user.id);
        if(recipients.error)throw recipients.error;
        if(recipients.data.length){
          const notices=await client.from("family_notifications").insert(recipients.data.map(member=>({family_id:activeFamily.id,user_id:member.user_id,title:announcementTitle,body:announcementBody||"A new family announcement was posted.",notification_type:"announcement"})));
          if(notices.error)throw notices.error;
        }
      }
      e.target.reset(); await loadDashboard(); await loadPhase5(); await loadPhase7(); await loadPhase16(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); await loadPhase21(); message("Family announcement posted.");
    } catch(err){fail(err);}
  });
  $("invitation-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try{
      if(activeFamily.role!=="owner")throw new Error("Only the main family manager can invite relatives.");
      const displayName=$("invite-name").value.trim();
      const {data,error}=await client.rpc("create_family_name_invitation",{p_family_id:activeFamily.id,p_display_name:displayName,p_role:$("invite-role").value});if(error)throw error;
      const inviteUrl=new URL(location.href);inviteUrl.hash=new URLSearchParams({invite:data}).toString();
      const box=$("invitation-result");box.classList.remove("hidden");
      box.innerHTML="<strong>Private family invitation created.</strong><br>Send this link to "+escapeHtml(displayName)+". Their login name is <strong>"+escapeHtml(displayName)+"</strong>. The link expires in seven days.<br><input readonly value=\""+escapeHtml(inviteUrl.href)+"\" aria-label=\"Invitation link\"><button type=\"button\" class=\"button button-primary\" id=\"copy-invite\">Copy invitation link</button>";
      $("copy-invite").onclick=async()=>{await navigator.clipboard.writeText(inviteUrl.href);message("Invitation link copied.");};
      $("invite-name").value="";await loadDashboard();
    }catch(err){fail(err);}
  });
  $("sign-out").addEventListener("click",async()=>{await client.auth.signOut();families=[];activeFamily=null;show("auth-view");$("sign-out").classList.add("hidden");});
  async function start() {
    initTheme();
    if(!window.supabase || !cfg.supabaseUrl || !cfg.supabasePublishableKey){setConnection("Configuration needed");show("auth-view");$("auth-message").textContent="Supabase client configuration is missing.";return;}
    client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey);
    client.auth.onAuthStateChange((_event,session)=>{if(!session){user=null;}});
    try {authMode();await prepareNameInvitation();await openApp();setConnection("Connected",true);}
    catch(err){setConnection("Connection issue");show("auth-view");$("auth-message").textContent=err.message;console.error(err);}
  }
  start();
})();
