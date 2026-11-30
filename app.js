(() => {
  "use strict";
  const cfg = window.RIEHLE_HUB_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const views = ["loading-view","auth-view","setup-view","dashboard-view"];
  let client = null, user = null, families = [], activeFamily = null, isSignup = false, loginMode = "manager", toastTimer, invitationFamilyId = null, deferredInstallPrompt = null, notificationPrefs = null, notificationTimer = null, pendingNameInvitation = null;

  const show = (id) => views.forEach(v => $(v).classList.toggle("hidden", v !== id));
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
    await loadPhase5();
    await loadPhase6();
    await loadPhase7();
    await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19();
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
      await loadPhase5();
      await loadPhase6();
      await loadPhase7();
      await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19();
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
    $("chore-list").innerHTML=openChores.map(c=>{
      const assigned=members.data.find(m=>m.user_id===c.assigned_to);
      const isAssigned=c.assigned_to===user.id;
      const canComplete=!c.assigned_to||isAssigned||canManage;
      return '<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(c.title)+'</strong><small>'+escapeHtml(c.category)+' · '+escapeHtml(c.recurrence.replace("_"," "))+(assigned?' · '+escapeHtml(assigned.display_name):' · Family task')+(c.due_date?' · Due '+escapeHtml(c.due_date):'')+'</small>'+(c.description?'<p>'+escapeHtml(c.description)+'</p>':'')+'</div>'+(canComplete?'<button type="button" class="button button-quiet small-button" data-complete-chore="'+escapeHtml(c.id)+'">Complete</button>':'<span class="meta">Assigned</span>')+'</div>';
    }).join("")||'<p class="muted">No chores yet. Add the first household task.</p>';
    $("chore-history").innerHTML=completions.data.slice(0,8).map(c=>'<div class="history-item"><span>✓</span><div><strong>'+escapeHtml(c.family_chores?.title||"Chore completed")+'</strong><small>'+escapeHtml(members.data.find(m=>m.user_id===c.completed_by)?.display_name||"Family member")+' · '+escapeHtml(c.completion_date)+'</small></div></div>').join("")||'<p class="muted">Completed chores will appear here.</p>';
    $("meal-list").innerHTML=meals.data.map(m=>'<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(m.title)+'</strong><small>'+escapeHtml(m.plan_date)+' · '+escapeHtml(m.meal_type)+'</small>'+(m.notes?'<p>'+escapeHtml(m.notes)+'</p>':'')+'</div><button type="button" class="text-button small-button" data-delete-meal="'+escapeHtml(m.id)+'">Remove</button></div>').join("")||'<p class="muted">No upcoming meals planned. Add one above.</p>';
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
    $("event-list").innerHTML=events.data.map(ev=>{
      const dateLabel=new Intl.DateTimeFormat(undefined,{weekday:"short",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(ev.starts_at));
      const canDelete=ev.created_by===user.id||["owner","admin","adult"].includes(activeFamily.role);
      return '<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(ev.title)+'</strong><small>'+escapeHtml(ev.event_type)+' · '+escapeHtml(dateLabel)+(ev.location?' · '+escapeHtml(ev.location):'')+'</small>'+(ev.description?'<p>'+escapeHtml(ev.description)+'</p>':'')+'</div>'+(canDelete?'<button type="button" class="text-button small-button" data-delete-event="'+escapeHtml(ev.id)+'">Remove</button>':'')+'</div>';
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
    const [members,rewards,memories,homeTasks,trips,pets,maintenance,assets,utilities]=await Promise.all([
      client.from("family_members").select("user_id,display_name,role").eq("family_id",fid).eq("status","active").order("display_name"),
      client.from("family_achievements").select("id,member_id,title,description,points,achievement_type,awarded_at,awarded_by").eq("family_id",fid).order("awarded_at",{ascending:false}).limit(50),
      client.from("family_memories").select("id,title,story,memory_date,photo_path,created_by,created_at").eq("family_id",fid).order("memory_date",{ascending:false}).limit(40),
      client.from("family_home_tasks").select("id,title,details,category,assigned_to,due_date,status,created_by").eq("family_id",fid).neq("status","completed").order("due_date",{ascending:true}).limit(50),
      client.from("family_trips").select("id,title,destination,starts_on,ends_on,estimated_budget,status,notes,created_by").eq("family_id",fid).order("starts_on",{ascending:true}).limit(30),
      client.from("family_pets").select("id,name,species,breed,birthday,veterinarian,vet_phone,care_notes,created_by").eq("family_id",fid).order("name"),
      client.from("family_home_maintenance").select("id,title,area,interval_months,last_completed,next_due,assigned_to,notes").eq("family_id",fid).order("next_due"),
      client.from("family_home_assets").select("id,item_name,category,brand,model_number,serial_number,purchase_date,purchase_price,warranty_expires,retailer,location,notes").eq("family_id",fid).order("item_name"),
      client.from("family_home_utilities").select("id,utility_name,provider,account_reference,monthly_estimate,due_day,website,notes").eq("family_id",fid).order("utility_name")
    ]);
    for(const r of [members,rewards,memories,homeTasks,trips,pets,maintenance,assets,utilities])if(r.error)throw r.error;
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
      let imageUrl="";
      if(x.photo_path){const {data,error}=await client.storage.from("family-memories").createSignedUrl(x.photo_path,3600);if(!error)imageUrl=data.signedUrl;}
      return '<article class="memory-card">'+(imageUrl?'<img src="'+escapeHtml(imageUrl)+'" alt="'+escapeHtml(x.title)+'" loading="lazy">':'')+'<div class="memory-card-copy"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.memory_date||niceDate(x.created_at))+'</small>'+(x.story?'<p>'+escapeHtml(x.story)+'</p>':'')+(x.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-delete-memory="'+escapeHtml(x.id)+'" data-photo-path="'+escapeHtml(x.photo_path||"")+'">Delete memory</button>':'')+'</div></article>';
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
    $("care-pet").innerHTML=pets.data.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.name)+'</option>').join("");
    $("pet-care-form").classList.toggle("hidden",!pets.data.length);
    $("pet-list").innerHTML=pets.data.map(p=>'<div class="pet-card"><div class="pet-card-head"><div><strong>'+escapeHtml(p.name)+'</strong><small>'+escapeHtml(p.species)+(p.breed?' · '+escapeHtml(p.breed):'')+(p.birthday?' · Born '+escapeHtml(p.birthday):'')+'</small></div>'+(p.created_by===user.id||canManage?'<button type="button" class="text-button small-button" data-delete-pet="'+escapeHtml(p.id)+'">Remove</button>':'')+'</div>'+(p.veterinarian?'<p><strong>Veterinarian:</strong> '+escapeHtml(p.veterinarian)+(p.vet_phone?' · '+escapeHtml(p.vet_phone):'')+'</p>':'')+(p.care_notes?'<p>'+escapeHtml(p.care_notes)+'</p>':'')+'</div>').join("")||'<p class="muted">Add a pet profile to keep care details in one place.</p>';
    if(pets.data.length){
      const {data:logs,error}=await client.from("family_pet_care_logs").select("id,pet_id,care_type,scheduled_for,completed_at,notes,created_by").eq("family_id",fid).order("scheduled_for",{ascending:false}).limit(30);
      if(error)throw error;
      $("pet-care-list").innerHTML=logs.map(l=>'<div class="household-item"><div class="household-item-main"><strong>'+escapeHtml(pets.data.find(p=>p.id===l.pet_id)?.name||"Pet")+' · '+escapeHtml(l.care_type)+'</strong><small>'+escapeHtml(l.scheduled_for||"Date not set")+(l.completed_at?' · Recorded complete':' · Scheduled')+'</small>'+(l.notes?'<p>'+escapeHtml(l.notes)+'</p>':'')+'</div>'+(!l.completed_at&&(l.created_by===user.id||canManage)?'<button type="button" class="text-button small-button" data-care-complete="'+escapeHtml(l.id)+'">Mark done</button>':'')+'</div>').join("")||'<p class="muted">No pet care records yet.</p>';
    }else $("pet-care-list").innerHTML="";
  }
  $("reward-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const points=Number($("reward-points").value);if(!Number.isInteger(points)||points<0||points>10000)throw new Error("Points must be a whole number from 0 to 10,000.");
      const {error}=await client.from("family_achievements").insert({family_id:activeFamily.id,member_id:$("reward-member").value,title:$("reward-title").value.trim(),description:$("reward-description").value.trim(),points,achievement_type:$("reward-type").value,awarded_by:user.id});
      if(error)throw error;e.target.reset();$("reward-points").value=10;await loadPhase4();message("Family achievement awarded.");
    }catch(err){fail(err);}
  });
  $("memory-form").addEventListener("submit",async e=>{
    e.preventDefault();let photoPath=null;
    try{
      const file=$("memory-photo").files[0];
      if(file){
        if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type))throw new Error("Choose a JPG, PNG, WebP or GIF image.");
        if(file.size>8*1024*1024)throw new Error("Photo must be 8 MB or smaller.");
        const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
        photoPath=activeFamily.id+"/"+user.id+"/"+crypto.randomUUID()+"-"+safeName;
        const {error:uploadError}=await client.storage.from("family-memories").upload(photoPath,file,{contentType:file.type,upsert:false});
        if(uploadError)throw uploadError;
      }
      const {error}=await client.from("family_memories").insert({family_id:activeFamily.id,title:$("memory-title").value.trim(),story:$("memory-story").value.trim(),memory_date:$("memory-date").value||null,photo_path:photoPath,created_by:user.id});
      if(error){if(photoPath)await client.storage.from("family-memories").remove([photoPath]);throw error;}
      e.target.reset();await loadPhase4();message("Memory saved to your private family album.");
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
      const {error}=await client.from("family_pets").insert({family_id:activeFamily.id,name:$("pet-name").value.trim(),species:$("pet-species").value,breed:$("pet-breed").value.trim(),birthday:$("pet-birthday").value||null,veterinarian:$("pet-vet").value.trim(),vet_phone:$("pet-vet-phone").value.trim(),care_notes:$("pet-notes").value.trim(),created_by:user.id});
      if(error)throw error;e.target.reset();await loadPhase4();message("Pet profile added.");
    }catch(err){fail(err);}
  });
  $("pet-care-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const {error}=await client.from("family_pet_care_logs").insert({family_id:activeFamily.id,pet_id:$("care-pet").value,care_type:$("care-type").value.trim(),scheduled_for:$("care-date").value||null,notes:$("care-notes").value.trim(),created_by:user.id});
      if(error)throw error;e.target.reset();$("care-date").value=localToday(); $("wellness-date").value=localToday();await loadPhase4();message("Pet care record saved.");
    }catch(err){fail(err);}
  });
  document.addEventListener("click",async e=>{
    const reward=e.target.closest("[data-delete-reward]"),memory=e.target.closest("[data-delete-memory]"),home=e.target.closest("[data-home-complete]"),trip=e.target.closest("[data-delete-trip]"),pet=e.target.closest("[data-delete-pet]"),care=e.target.closest("[data-care-complete]"),maintDone=e.target.closest("[data-phase17-maint-done]"),maintDelete=e.target.closest("[data-phase17-maint-delete]"),assetDelete=e.target.closest("[data-phase17-asset-delete]"),utilityDelete=e.target.closest("[data-phase17-utility-delete]");
    try{
      if(reward){const {error}=await client.from("family_achievements").delete().eq("id",reward.dataset.deleteReward).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();message("Achievement removed.");}
      if(memory){const path=memory.dataset.photoPath;if(path){const {error}=await client.storage.from("family-memories").remove([path]);if(error)throw error;}const {error}=await client.from("family_memories").delete().eq("id",memory.dataset.deleteMemory).eq("family_id",activeFamily.id);if(error)throw error;await loadPhase4();message("Memory deleted.");}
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


async function loadPhase20(){
 if(!activeFamily||!user)return;const fid=activeFamily.id,adult=["owner","admin","adult"].includes(activeFamily.role);
 const [trips,entries,checks]=await Promise.all([client.from("family_trips").select("*").eq("family_id",fid).order("start_date",{ascending:true}),client.from("family_trip_entries").select("*").eq("family_id",fid).order("entry_at",{ascending:true}),client.from("family_trip_checklist").select("*").eq("family_id",fid).order("created_at",{ascending:true})]);
 for(const x of [trips,entries,checks])if(x.error)throw x.error;
 document.querySelectorAll(".phase20-manager-form").forEach(x=>x.classList.toggle("hidden",!adult));
 const opts=trips.data.map(x=>'<option value="'+escapeHtml(x.id)+'">'+escapeHtml(x.trip_name)+' — '+escapeHtml(x.destination)+'</option>').join("")||'<option value="">Create a trip first</option>';
 ["phase20-entry-trip","phase20-check-trip","phase20-memory-trip"].forEach(id=>$(id).innerHTML=opts);
 $("phase20-trip-list").innerHTML=trips.data.map(x=>'<article class="phase20-item"><div><strong>'+escapeHtml(x.trip_name)+'</strong><small>'+escapeHtml(x.destination)+' · '+escapeHtml(x.trip_type)+(x.start_date?' · '+escapeHtml(x.start_date):'')+(x.end_date?' to '+escapeHtml(x.end_date):'')+'</small><small>'+escapeHtml(String(x.traveler_count||1))+' travelers'+(x.budget!==null?' · Budget 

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
  async function loadPhase8(){
    if(!activeFamily||!user)return;
    if(phase8Channel){client.removeChannel(phase8Channel);phase8Channel=null;}
    const fid=activeFamily.id;
    const [messages,notes,polls,votes,contacts,documents,members]=await Promise.all([
      client.from("family_messages").select("id,sender_id,body,created_at").eq("family_id",fid).order("created_at",{ascending:true}).limit(100),
      client.from("family_shared_notes").select("id,title,body,created_by,created_at,updated_at").eq("family_id",fid).order("updated_at",{ascending:false}).limit(40),
      client.from("family_polls").select("id,question,options,created_by,closes_at,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(30),
      client.from("family_poll_votes").select("id,poll_id,user_id,option_text").eq("family_id",fid),
      client.from("family_emergency_contacts").select("id,contact_name,relationship,phone,email,notes,is_primary,created_by").eq("family_id",fid).order("is_primary",{ascending:false}).order("contact_name"),
      client.from("family_documents").select("id,title,description,file_name,mime_type,size_bytes,uploaded_by,created_at,storage_path").eq("family_id",fid).order("created_at",{ascending:false}).limit(50),
      client.from("family_members").select("user_id,display_name,role,status").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const result of [messages,notes,polls,votes,contacts,documents,members])if(result.error)throw result.error;
    familyMembersCache.splice(0,familyMembersCache.length,...members.data);
    $("family-chat-list").innerHTML=messages.data.map(m=>'<div class="chat-bubble '+(m.sender_id===user.id?"mine":"")+'"><strong>'+escapeHtml(phase8Name(m.sender_id))+'</strong><p>'+escapeHtml(m.body)+'</p><small>'+escapeHtml(phase8Time(m.created_at))+'</small></div>').join("")||'<p class="phase8-muted">No messages yet. Start the family conversation.</p>';
    const chat=$("family-chat-list");chat.scrollTop=chat.scrollHeight;
    $("family-notes-list").innerHTML=notes.data.map(n=>'<article class="note-card"><strong>'+escapeHtml(n.title)+'</strong><p>'+escapeHtml(n.body)+'</p><div class="note-meta">By '+escapeHtml(phase8Name(n.created_by))+' · '+escapeHtml(phase8Time(n.updated_at))+'</div><div class="phase8-actions">'+(n.created_by===user.id||phase8Admin()?'<button class="text-button" type="button" data-note-edit="'+escapeHtml(n.id)+'">Edit</button><button class="text-button" type="button" data-note-delete="'+escapeHtml(n.id)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No shared notes yet.</p>';
    $("family-polls-list").innerHTML=polls.data.map(p=>{const pv=votes.data.filter(v=>v.poll_id===p.id),mine=pv.find(v=>v.user_id===user.id),closed=p.closes_at&&new Date(p.closes_at)<=new Date(),total=pv.length;return '<article class="poll-card"><strong>'+escapeHtml(p.question)+'</strong><div class="note-meta">'+total+' vote(s) · '+(closed?"Closed":p.closes_at?"Closes "+escapeHtml(phase8Time(p.closes_at)):"No closing date")+'</div>'+p.options.map(opt=>{const count=pv.filter(v=>v.option_text===opt).length,pct=total?Math.round(count/total*100):0;return '<div class="poll-option"><label><input type="radio" name="poll-'+escapeHtml(p.id)+'" value="'+escapeHtml(opt)+'" '+(mine?.option_text===opt?"checked":"")+' '+(closed?"disabled":"")+'>'+escapeHtml(opt)+'</label><span>'+count+'</span></div><div class="poll-meter"><span style="width:'+pct+'%"></span></div>';}).join("")+'<div class="phase8-actions">'+(!closed?'<button type="button" class="text-button" data-poll-vote="'+escapeHtml(p.id)+'">Submit vote</button>':'')+(mine&&!closed?'<button type="button" class="text-button" data-poll-remove="'+escapeHtml(p.id)+'">Remove my vote</button>':'')+(p.created_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-poll-delete="'+escapeHtml(p.id)+'">Delete poll</button>':'')+'</div></article>';}).join("")||'<p class="phase8-muted">No family polls yet. Start one to make a decision together.</p>';
    $("emergency-contact-form").classList.toggle("hidden",!phase8Adults());
    $("emergency-contacts-list").innerHTML=contacts.data.map(c=>'<article class="contact-card"><strong>'+escapeHtml(c.contact_name)+(c.is_primary?' · Primary':'')+'</strong><small>'+escapeHtml(c.relationship)+'</small>'+(c.phone?'<small>Phone: <a href="tel:'+escapeHtml(c.phone)+'">'+escapeHtml(c.phone)+'</a></small>':'')+(c.email?'<small>Email: <a href="mailto:'+escapeHtml(c.email)+'">'+escapeHtml(c.email)+'</a></small>':'')+(c.notes?'<small>'+escapeHtml(c.notes)+'</small>':'')+(phase8Adults()?'<div class="phase8-actions"><button type="button" class="text-button" data-contact-delete="'+escapeHtml(c.id)+'">Remove</button></div>':'')+'</article>').join("")||'<p class="phase8-muted">No emergency contacts have been added.</p>';
    $("family-documents-list").innerHTML=documents.data.map(d=>'<article class="document-card"><strong>'+escapeHtml(d.title)+'</strong><small>'+escapeHtml(d.file_name)+' · '+(d.size_bytes/1024/1024).toFixed(2)+' MB · '+escapeHtml(phase8Time(d.created_at))+'</small>'+(d.description?'<small>'+escapeHtml(d.description)+'</small>':'')+'<div class="phase8-actions"><button type="button" class="text-button" data-document-open="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Open securely</button>'+(d.uploaded_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-document-delete="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No documents uploaded yet.</p>';
    $("phase8-member-directory").innerHTML=members.data.map(m=>'<div class="phase8-member"><div class="avatar">'+escapeHtml(initials(m.display_name))+'</div><div><strong>'+escapeHtml(m.display_name)+'</strong><small>'+escapeHtml(m.role)+'</small></div></div>').join("")||'<p class="phase8-muted">No active family members.</p>';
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
      await loadFamilies(); activeFamily=families.find(f=>f.id===data)||families[0]; renderFamilySwitcher(); await loadDashboard(); $("meal-date").value=localToday(); await loadPhase2(); $("journal-date").value=localToday(); await loadPhase3(); $("care-date").value=localToday(); $("wellness-date").value=localToday(); await loadPhase4(); await loadPhase5(); await loadPhase6(); await loadPhase7(); await loadPhase16(); await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); show("dashboard-view"); message("Your family space is ready.");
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
      e.target.reset(); await loadDashboard(); await loadPhase5(); await loadPhase7(); await loadPhase16(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); message("Family announcement posted.");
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
+Number(x.budget).toFixed(2):'')+'</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(adult?'<button type="button" class="text-button" data-phase20-trip-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>').join("")||'<p class="muted">No family trips planned yet.</p>';
 $("phase20-entry-list").innerHTML=entries.data.filter(x=>x.entry_type!=="memory").map(x=>{const t=trips.data.find(z=>z.id===x.trip_id);const map=x.location?'<a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(x.location)+'">Open map</a>':'';return '<article class="phase20-item"><div><strong>'+escapeHtml(x.entry_title)+'</strong><small>'+escapeHtml(t?.trip_name||"Trip")+' · '+escapeHtml(x.entry_type)+(x.entry_at?' · '+escapeHtml(new Date(x.entry_at).toLocaleString()):'')+'</small>'+(x.location?'<small>'+escapeHtml(x.location)+' · '+map+'</small>':'')+(x.confirmation_ref?'<small>Reference: '+escapeHtml(x.confirmation_ref)+'</small>':'')+(x.estimated_cost!==null?'<small>Estimated cost: 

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
  async function loadPhase8(){
    if(!activeFamily||!user)return;
    if(phase8Channel){client.removeChannel(phase8Channel);phase8Channel=null;}
    const fid=activeFamily.id;
    const [messages,notes,polls,votes,contacts,documents,members]=await Promise.all([
      client.from("family_messages").select("id,sender_id,body,created_at").eq("family_id",fid).order("created_at",{ascending:true}).limit(100),
      client.from("family_shared_notes").select("id,title,body,created_by,created_at,updated_at").eq("family_id",fid).order("updated_at",{ascending:false}).limit(40),
      client.from("family_polls").select("id,question,options,created_by,closes_at,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(30),
      client.from("family_poll_votes").select("id,poll_id,user_id,option_text").eq("family_id",fid),
      client.from("family_emergency_contacts").select("id,contact_name,relationship,phone,email,notes,is_primary,created_by").eq("family_id",fid).order("is_primary",{ascending:false}).order("contact_name"),
      client.from("family_documents").select("id,title,description,file_name,mime_type,size_bytes,uploaded_by,created_at,storage_path").eq("family_id",fid).order("created_at",{ascending:false}).limit(50),
      client.from("family_members").select("user_id,display_name,role,status").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const result of [messages,notes,polls,votes,contacts,documents,members])if(result.error)throw result.error;
    familyMembersCache.splice(0,familyMembersCache.length,...members.data);
    $("family-chat-list").innerHTML=messages.data.map(m=>'<div class="chat-bubble '+(m.sender_id===user.id?"mine":"")+'"><strong>'+escapeHtml(phase8Name(m.sender_id))+'</strong><p>'+escapeHtml(m.body)+'</p><small>'+escapeHtml(phase8Time(m.created_at))+'</small></div>').join("")||'<p class="phase8-muted">No messages yet. Start the family conversation.</p>';
    const chat=$("family-chat-list");chat.scrollTop=chat.scrollHeight;
    $("family-notes-list").innerHTML=notes.data.map(n=>'<article class="note-card"><strong>'+escapeHtml(n.title)+'</strong><p>'+escapeHtml(n.body)+'</p><div class="note-meta">By '+escapeHtml(phase8Name(n.created_by))+' · '+escapeHtml(phase8Time(n.updated_at))+'</div><div class="phase8-actions">'+(n.created_by===user.id||phase8Admin()?'<button class="text-button" type="button" data-note-edit="'+escapeHtml(n.id)+'">Edit</button><button class="text-button" type="button" data-note-delete="'+escapeHtml(n.id)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No shared notes yet.</p>';
    $("family-polls-list").innerHTML=polls.data.map(p=>{const pv=votes.data.filter(v=>v.poll_id===p.id),mine=pv.find(v=>v.user_id===user.id),closed=p.closes_at&&new Date(p.closes_at)<=new Date(),total=pv.length;return '<article class="poll-card"><strong>'+escapeHtml(p.question)+'</strong><div class="note-meta">'+total+' vote(s) · '+(closed?"Closed":p.closes_at?"Closes "+escapeHtml(phase8Time(p.closes_at)):"No closing date")+'</div>'+p.options.map(opt=>{const count=pv.filter(v=>v.option_text===opt).length,pct=total?Math.round(count/total*100):0;return '<div class="poll-option"><label><input type="radio" name="poll-'+escapeHtml(p.id)+'" value="'+escapeHtml(opt)+'" '+(mine?.option_text===opt?"checked":"")+' '+(closed?"disabled":"")+'>'+escapeHtml(opt)+'</label><span>'+count+'</span></div><div class="poll-meter"><span style="width:'+pct+'%"></span></div>';}).join("")+'<div class="phase8-actions">'+(!closed?'<button type="button" class="text-button" data-poll-vote="'+escapeHtml(p.id)+'">Submit vote</button>':'')+(mine&&!closed?'<button type="button" class="text-button" data-poll-remove="'+escapeHtml(p.id)+'">Remove my vote</button>':'')+(p.created_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-poll-delete="'+escapeHtml(p.id)+'">Delete poll</button>':'')+'</div></article>';}).join("")||'<p class="phase8-muted">No family polls yet. Start one to make a decision together.</p>';
    $("emergency-contact-form").classList.toggle("hidden",!phase8Adults());
    $("emergency-contacts-list").innerHTML=contacts.data.map(c=>'<article class="contact-card"><strong>'+escapeHtml(c.contact_name)+(c.is_primary?' · Primary':'')+'</strong><small>'+escapeHtml(c.relationship)+'</small>'+(c.phone?'<small>Phone: <a href="tel:'+escapeHtml(c.phone)+'">'+escapeHtml(c.phone)+'</a></small>':'')+(c.email?'<small>Email: <a href="mailto:'+escapeHtml(c.email)+'">'+escapeHtml(c.email)+'</a></small>':'')+(c.notes?'<small>'+escapeHtml(c.notes)+'</small>':'')+(phase8Adults()?'<div class="phase8-actions"><button type="button" class="text-button" data-contact-delete="'+escapeHtml(c.id)+'">Remove</button></div>':'')+'</article>').join("")||'<p class="phase8-muted">No emergency contacts have been added.</p>';
    $("family-documents-list").innerHTML=documents.data.map(d=>'<article class="document-card"><strong>'+escapeHtml(d.title)+'</strong><small>'+escapeHtml(d.file_name)+' · '+(d.size_bytes/1024/1024).toFixed(2)+' MB · '+escapeHtml(phase8Time(d.created_at))+'</small>'+(d.description?'<small>'+escapeHtml(d.description)+'</small>':'')+'<div class="phase8-actions"><button type="button" class="text-button" data-document-open="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Open securely</button>'+(d.uploaded_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-document-delete="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No documents uploaded yet.</p>';
    $("phase8-member-directory").innerHTML=members.data.map(m=>'<div class="phase8-member"><div class="avatar">'+escapeHtml(initials(m.display_name))+'</div><div><strong>'+escapeHtml(m.display_name)+'</strong><small>'+escapeHtml(m.role)+'</small></div></div>').join("")||'<p class="phase8-muted">No active family members.</p>';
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
      await loadFamilies(); activeFamily=families.find(f=>f.id===data)||families[0]; renderFamilySwitcher(); await loadDashboard(); $("meal-date").value=localToday(); await loadPhase2(); $("journal-date").value=localToday(); await loadPhase3(); $("care-date").value=localToday(); $("wellness-date").value=localToday(); await loadPhase4(); await loadPhase5(); await loadPhase6(); await loadPhase7(); await loadPhase16(); await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); show("dashboard-view"); message("Your family space is ready.");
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
      e.target.reset(); await loadDashboard(); await loadPhase5(); await loadPhase7(); await loadPhase16(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); message("Family announcement posted.");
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
+Number(x.estimated_cost).toFixed(2)+'</small>':'')+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(adult?'<button type="button" class="text-button" data-phase20-entry-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>';}).join("")||'<p class="muted">Add hotels, reservations, transportation and activities to build the itinerary.</p>';
 $("phase20-check-list").innerHTML=checks.data.map(x=>{const t=trips.data.find(z=>z.id===x.trip_id);return '<article class="phase20-item"><div><strong>'+escapeHtml(x.item_title)+'</strong><small>'+escapeHtml(t?.trip_name||"Trip")+' · '+escapeHtml(x.category)+(x.assigned_to?' · '+escapeHtml(x.assigned_to):'')+'</small></div>'+(adult?'<button type="button" class="text-button" data-phase20-check-toggle="'+escapeHtml(x.id)+'" data-done="'+String(!!x.is_done)+'">'+(x.is_done?'Done ✓':'Mark packed')+'</button>':'<span class="muted">'+(x.is_done?'Done ✓':'Not done')+'</span>')+(adult?'<button type="button" class="text-button" data-phase20-check-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>';}).join("")||'<p class="muted">Packing and preparation items will appear here.</p>';
 $("phase20-budget-summary").innerHTML=trips.data.length?trips.data.map(t=>{const cost=entries.data.filter(x=>x.trip_id===t.id&&x.estimated_cost!==null).reduce((n,x)=>n+Number(x.estimated_cost),0);return '<div class="phase20-budget-row"><strong>'+escapeHtml(t.trip_name)+'</strong><span>'+(t.budget!==null?'Budget 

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
  async function loadPhase8(){
    if(!activeFamily||!user)return;
    if(phase8Channel){client.removeChannel(phase8Channel);phase8Channel=null;}
    const fid=activeFamily.id;
    const [messages,notes,polls,votes,contacts,documents,members]=await Promise.all([
      client.from("family_messages").select("id,sender_id,body,created_at").eq("family_id",fid).order("created_at",{ascending:true}).limit(100),
      client.from("family_shared_notes").select("id,title,body,created_by,created_at,updated_at").eq("family_id",fid).order("updated_at",{ascending:false}).limit(40),
      client.from("family_polls").select("id,question,options,created_by,closes_at,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(30),
      client.from("family_poll_votes").select("id,poll_id,user_id,option_text").eq("family_id",fid),
      client.from("family_emergency_contacts").select("id,contact_name,relationship,phone,email,notes,is_primary,created_by").eq("family_id",fid).order("is_primary",{ascending:false}).order("contact_name"),
      client.from("family_documents").select("id,title,description,file_name,mime_type,size_bytes,uploaded_by,created_at,storage_path").eq("family_id",fid).order("created_at",{ascending:false}).limit(50),
      client.from("family_members").select("user_id,display_name,role,status").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const result of [messages,notes,polls,votes,contacts,documents,members])if(result.error)throw result.error;
    familyMembersCache.splice(0,familyMembersCache.length,...members.data);
    $("family-chat-list").innerHTML=messages.data.map(m=>'<div class="chat-bubble '+(m.sender_id===user.id?"mine":"")+'"><strong>'+escapeHtml(phase8Name(m.sender_id))+'</strong><p>'+escapeHtml(m.body)+'</p><small>'+escapeHtml(phase8Time(m.created_at))+'</small></div>').join("")||'<p class="phase8-muted">No messages yet. Start the family conversation.</p>';
    const chat=$("family-chat-list");chat.scrollTop=chat.scrollHeight;
    $("family-notes-list").innerHTML=notes.data.map(n=>'<article class="note-card"><strong>'+escapeHtml(n.title)+'</strong><p>'+escapeHtml(n.body)+'</p><div class="note-meta">By '+escapeHtml(phase8Name(n.created_by))+' · '+escapeHtml(phase8Time(n.updated_at))+'</div><div class="phase8-actions">'+(n.created_by===user.id||phase8Admin()?'<button class="text-button" type="button" data-note-edit="'+escapeHtml(n.id)+'">Edit</button><button class="text-button" type="button" data-note-delete="'+escapeHtml(n.id)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No shared notes yet.</p>';
    $("family-polls-list").innerHTML=polls.data.map(p=>{const pv=votes.data.filter(v=>v.poll_id===p.id),mine=pv.find(v=>v.user_id===user.id),closed=p.closes_at&&new Date(p.closes_at)<=new Date(),total=pv.length;return '<article class="poll-card"><strong>'+escapeHtml(p.question)+'</strong><div class="note-meta">'+total+' vote(s) · '+(closed?"Closed":p.closes_at?"Closes "+escapeHtml(phase8Time(p.closes_at)):"No closing date")+'</div>'+p.options.map(opt=>{const count=pv.filter(v=>v.option_text===opt).length,pct=total?Math.round(count/total*100):0;return '<div class="poll-option"><label><input type="radio" name="poll-'+escapeHtml(p.id)+'" value="'+escapeHtml(opt)+'" '+(mine?.option_text===opt?"checked":"")+' '+(closed?"disabled":"")+'>'+escapeHtml(opt)+'</label><span>'+count+'</span></div><div class="poll-meter"><span style="width:'+pct+'%"></span></div>';}).join("")+'<div class="phase8-actions">'+(!closed?'<button type="button" class="text-button" data-poll-vote="'+escapeHtml(p.id)+'">Submit vote</button>':'')+(mine&&!closed?'<button type="button" class="text-button" data-poll-remove="'+escapeHtml(p.id)+'">Remove my vote</button>':'')+(p.created_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-poll-delete="'+escapeHtml(p.id)+'">Delete poll</button>':'')+'</div></article>';}).join("")||'<p class="phase8-muted">No family polls yet. Start one to make a decision together.</p>';
    $("emergency-contact-form").classList.toggle("hidden",!phase8Adults());
    $("emergency-contacts-list").innerHTML=contacts.data.map(c=>'<article class="contact-card"><strong>'+escapeHtml(c.contact_name)+(c.is_primary?' · Primary':'')+'</strong><small>'+escapeHtml(c.relationship)+'</small>'+(c.phone?'<small>Phone: <a href="tel:'+escapeHtml(c.phone)+'">'+escapeHtml(c.phone)+'</a></small>':'')+(c.email?'<small>Email: <a href="mailto:'+escapeHtml(c.email)+'">'+escapeHtml(c.email)+'</a></small>':'')+(c.notes?'<small>'+escapeHtml(c.notes)+'</small>':'')+(phase8Adults()?'<div class="phase8-actions"><button type="button" class="text-button" data-contact-delete="'+escapeHtml(c.id)+'">Remove</button></div>':'')+'</article>').join("")||'<p class="phase8-muted">No emergency contacts have been added.</p>';
    $("family-documents-list").innerHTML=documents.data.map(d=>'<article class="document-card"><strong>'+escapeHtml(d.title)+'</strong><small>'+escapeHtml(d.file_name)+' · '+(d.size_bytes/1024/1024).toFixed(2)+' MB · '+escapeHtml(phase8Time(d.created_at))+'</small>'+(d.description?'<small>'+escapeHtml(d.description)+'</small>':'')+'<div class="phase8-actions"><button type="button" class="text-button" data-document-open="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Open securely</button>'+(d.uploaded_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-document-delete="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No documents uploaded yet.</p>';
    $("phase8-member-directory").innerHTML=members.data.map(m=>'<div class="phase8-member"><div class="avatar">'+escapeHtml(initials(m.display_name))+'</div><div><strong>'+escapeHtml(m.display_name)+'</strong><small>'+escapeHtml(m.role)+'</small></div></div>').join("")||'<p class="phase8-muted">No active family members.</p>';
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
      await loadFamilies(); activeFamily=families.find(f=>f.id===data)||families[0]; renderFamilySwitcher(); await loadDashboard(); $("meal-date").value=localToday(); await loadPhase2(); $("journal-date").value=localToday(); await loadPhase3(); $("care-date").value=localToday(); $("wellness-date").value=localToday(); await loadPhase4(); await loadPhase5(); await loadPhase6(); await loadPhase7(); await loadPhase16(); await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); show("dashboard-view"); message("Your family space is ready.");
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
      e.target.reset(); await loadDashboard(); await loadPhase5(); await loadPhase7(); await loadPhase16(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); message("Family announcement posted.");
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
+Number(t.budget).toFixed(2)+' · ':'')+'Planned items 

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
  async function loadPhase8(){
    if(!activeFamily||!user)return;
    if(phase8Channel){client.removeChannel(phase8Channel);phase8Channel=null;}
    const fid=activeFamily.id;
    const [messages,notes,polls,votes,contacts,documents,members]=await Promise.all([
      client.from("family_messages").select("id,sender_id,body,created_at").eq("family_id",fid).order("created_at",{ascending:true}).limit(100),
      client.from("family_shared_notes").select("id,title,body,created_by,created_at,updated_at").eq("family_id",fid).order("updated_at",{ascending:false}).limit(40),
      client.from("family_polls").select("id,question,options,created_by,closes_at,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(30),
      client.from("family_poll_votes").select("id,poll_id,user_id,option_text").eq("family_id",fid),
      client.from("family_emergency_contacts").select("id,contact_name,relationship,phone,email,notes,is_primary,created_by").eq("family_id",fid).order("is_primary",{ascending:false}).order("contact_name"),
      client.from("family_documents").select("id,title,description,file_name,mime_type,size_bytes,uploaded_by,created_at,storage_path").eq("family_id",fid).order("created_at",{ascending:false}).limit(50),
      client.from("family_members").select("user_id,display_name,role,status").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const result of [messages,notes,polls,votes,contacts,documents,members])if(result.error)throw result.error;
    familyMembersCache.splice(0,familyMembersCache.length,...members.data);
    $("family-chat-list").innerHTML=messages.data.map(m=>'<div class="chat-bubble '+(m.sender_id===user.id?"mine":"")+'"><strong>'+escapeHtml(phase8Name(m.sender_id))+'</strong><p>'+escapeHtml(m.body)+'</p><small>'+escapeHtml(phase8Time(m.created_at))+'</small></div>').join("")||'<p class="phase8-muted">No messages yet. Start the family conversation.</p>';
    const chat=$("family-chat-list");chat.scrollTop=chat.scrollHeight;
    $("family-notes-list").innerHTML=notes.data.map(n=>'<article class="note-card"><strong>'+escapeHtml(n.title)+'</strong><p>'+escapeHtml(n.body)+'</p><div class="note-meta">By '+escapeHtml(phase8Name(n.created_by))+' · '+escapeHtml(phase8Time(n.updated_at))+'</div><div class="phase8-actions">'+(n.created_by===user.id||phase8Admin()?'<button class="text-button" type="button" data-note-edit="'+escapeHtml(n.id)+'">Edit</button><button class="text-button" type="button" data-note-delete="'+escapeHtml(n.id)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No shared notes yet.</p>';
    $("family-polls-list").innerHTML=polls.data.map(p=>{const pv=votes.data.filter(v=>v.poll_id===p.id),mine=pv.find(v=>v.user_id===user.id),closed=p.closes_at&&new Date(p.closes_at)<=new Date(),total=pv.length;return '<article class="poll-card"><strong>'+escapeHtml(p.question)+'</strong><div class="note-meta">'+total+' vote(s) · '+(closed?"Closed":p.closes_at?"Closes "+escapeHtml(phase8Time(p.closes_at)):"No closing date")+'</div>'+p.options.map(opt=>{const count=pv.filter(v=>v.option_text===opt).length,pct=total?Math.round(count/total*100):0;return '<div class="poll-option"><label><input type="radio" name="poll-'+escapeHtml(p.id)+'" value="'+escapeHtml(opt)+'" '+(mine?.option_text===opt?"checked":"")+' '+(closed?"disabled":"")+'>'+escapeHtml(opt)+'</label><span>'+count+'</span></div><div class="poll-meter"><span style="width:'+pct+'%"></span></div>';}).join("")+'<div class="phase8-actions">'+(!closed?'<button type="button" class="text-button" data-poll-vote="'+escapeHtml(p.id)+'">Submit vote</button>':'')+(mine&&!closed?'<button type="button" class="text-button" data-poll-remove="'+escapeHtml(p.id)+'">Remove my vote</button>':'')+(p.created_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-poll-delete="'+escapeHtml(p.id)+'">Delete poll</button>':'')+'</div></article>';}).join("")||'<p class="phase8-muted">No family polls yet. Start one to make a decision together.</p>';
    $("emergency-contact-form").classList.toggle("hidden",!phase8Adults());
    $("emergency-contacts-list").innerHTML=contacts.data.map(c=>'<article class="contact-card"><strong>'+escapeHtml(c.contact_name)+(c.is_primary?' · Primary':'')+'</strong><small>'+escapeHtml(c.relationship)+'</small>'+(c.phone?'<small>Phone: <a href="tel:'+escapeHtml(c.phone)+'">'+escapeHtml(c.phone)+'</a></small>':'')+(c.email?'<small>Email: <a href="mailto:'+escapeHtml(c.email)+'">'+escapeHtml(c.email)+'</a></small>':'')+(c.notes?'<small>'+escapeHtml(c.notes)+'</small>':'')+(phase8Adults()?'<div class="phase8-actions"><button type="button" class="text-button" data-contact-delete="'+escapeHtml(c.id)+'">Remove</button></div>':'')+'</article>').join("")||'<p class="phase8-muted">No emergency contacts have been added.</p>';
    $("family-documents-list").innerHTML=documents.data.map(d=>'<article class="document-card"><strong>'+escapeHtml(d.title)+'</strong><small>'+escapeHtml(d.file_name)+' · '+(d.size_bytes/1024/1024).toFixed(2)+' MB · '+escapeHtml(phase8Time(d.created_at))+'</small>'+(d.description?'<small>'+escapeHtml(d.description)+'</small>':'')+'<div class="phase8-actions"><button type="button" class="text-button" data-document-open="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Open securely</button>'+(d.uploaded_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-document-delete="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No documents uploaded yet.</p>';
    $("phase8-member-directory").innerHTML=members.data.map(m=>'<div class="phase8-member"><div class="avatar">'+escapeHtml(initials(m.display_name))+'</div><div><strong>'+escapeHtml(m.display_name)+'</strong><small>'+escapeHtml(m.role)+'</small></div></div>').join("")||'<p class="phase8-muted">No active family members.</p>';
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
      await loadFamilies(); activeFamily=families.find(f=>f.id===data)||families[0]; renderFamilySwitcher(); await loadDashboard(); $("meal-date").value=localToday(); await loadPhase2(); $("journal-date").value=localToday(); await loadPhase3(); $("care-date").value=localToday(); $("wellness-date").value=localToday(); await loadPhase4(); await loadPhase5(); await loadPhase6(); await loadPhase7(); await loadPhase16(); await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); show("dashboard-view"); message("Your family space is ready.");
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
      e.target.reset(); await loadDashboard(); await loadPhase5(); await loadPhase7(); await loadPhase16(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); message("Family announcement posted.");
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
+cost.toFixed(2)+(t.budget!==null?' · Remaining 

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
  async function loadPhase8(){
    if(!activeFamily||!user)return;
    if(phase8Channel){client.removeChannel(phase8Channel);phase8Channel=null;}
    const fid=activeFamily.id;
    const [messages,notes,polls,votes,contacts,documents,members]=await Promise.all([
      client.from("family_messages").select("id,sender_id,body,created_at").eq("family_id",fid).order("created_at",{ascending:true}).limit(100),
      client.from("family_shared_notes").select("id,title,body,created_by,created_at,updated_at").eq("family_id",fid).order("updated_at",{ascending:false}).limit(40),
      client.from("family_polls").select("id,question,options,created_by,closes_at,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(30),
      client.from("family_poll_votes").select("id,poll_id,user_id,option_text").eq("family_id",fid),
      client.from("family_emergency_contacts").select("id,contact_name,relationship,phone,email,notes,is_primary,created_by").eq("family_id",fid).order("is_primary",{ascending:false}).order("contact_name"),
      client.from("family_documents").select("id,title,description,file_name,mime_type,size_bytes,uploaded_by,created_at,storage_path").eq("family_id",fid).order("created_at",{ascending:false}).limit(50),
      client.from("family_members").select("user_id,display_name,role,status").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const result of [messages,notes,polls,votes,contacts,documents,members])if(result.error)throw result.error;
    familyMembersCache.splice(0,familyMembersCache.length,...members.data);
    $("family-chat-list").innerHTML=messages.data.map(m=>'<div class="chat-bubble '+(m.sender_id===user.id?"mine":"")+'"><strong>'+escapeHtml(phase8Name(m.sender_id))+'</strong><p>'+escapeHtml(m.body)+'</p><small>'+escapeHtml(phase8Time(m.created_at))+'</small></div>').join("")||'<p class="phase8-muted">No messages yet. Start the family conversation.</p>';
    const chat=$("family-chat-list");chat.scrollTop=chat.scrollHeight;
    $("family-notes-list").innerHTML=notes.data.map(n=>'<article class="note-card"><strong>'+escapeHtml(n.title)+'</strong><p>'+escapeHtml(n.body)+'</p><div class="note-meta">By '+escapeHtml(phase8Name(n.created_by))+' · '+escapeHtml(phase8Time(n.updated_at))+'</div><div class="phase8-actions">'+(n.created_by===user.id||phase8Admin()?'<button class="text-button" type="button" data-note-edit="'+escapeHtml(n.id)+'">Edit</button><button class="text-button" type="button" data-note-delete="'+escapeHtml(n.id)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No shared notes yet.</p>';
    $("family-polls-list").innerHTML=polls.data.map(p=>{const pv=votes.data.filter(v=>v.poll_id===p.id),mine=pv.find(v=>v.user_id===user.id),closed=p.closes_at&&new Date(p.closes_at)<=new Date(),total=pv.length;return '<article class="poll-card"><strong>'+escapeHtml(p.question)+'</strong><div class="note-meta">'+total+' vote(s) · '+(closed?"Closed":p.closes_at?"Closes "+escapeHtml(phase8Time(p.closes_at)):"No closing date")+'</div>'+p.options.map(opt=>{const count=pv.filter(v=>v.option_text===opt).length,pct=total?Math.round(count/total*100):0;return '<div class="poll-option"><label><input type="radio" name="poll-'+escapeHtml(p.id)+'" value="'+escapeHtml(opt)+'" '+(mine?.option_text===opt?"checked":"")+' '+(closed?"disabled":"")+'>'+escapeHtml(opt)+'</label><span>'+count+'</span></div><div class="poll-meter"><span style="width:'+pct+'%"></span></div>';}).join("")+'<div class="phase8-actions">'+(!closed?'<button type="button" class="text-button" data-poll-vote="'+escapeHtml(p.id)+'">Submit vote</button>':'')+(mine&&!closed?'<button type="button" class="text-button" data-poll-remove="'+escapeHtml(p.id)+'">Remove my vote</button>':'')+(p.created_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-poll-delete="'+escapeHtml(p.id)+'">Delete poll</button>':'')+'</div></article>';}).join("")||'<p class="phase8-muted">No family polls yet. Start one to make a decision together.</p>';
    $("emergency-contact-form").classList.toggle("hidden",!phase8Adults());
    $("emergency-contacts-list").innerHTML=contacts.data.map(c=>'<article class="contact-card"><strong>'+escapeHtml(c.contact_name)+(c.is_primary?' · Primary':'')+'</strong><small>'+escapeHtml(c.relationship)+'</small>'+(c.phone?'<small>Phone: <a href="tel:'+escapeHtml(c.phone)+'">'+escapeHtml(c.phone)+'</a></small>':'')+(c.email?'<small>Email: <a href="mailto:'+escapeHtml(c.email)+'">'+escapeHtml(c.email)+'</a></small>':'')+(c.notes?'<small>'+escapeHtml(c.notes)+'</small>':'')+(phase8Adults()?'<div class="phase8-actions"><button type="button" class="text-button" data-contact-delete="'+escapeHtml(c.id)+'">Remove</button></div>':'')+'</article>').join("")||'<p class="phase8-muted">No emergency contacts have been added.</p>';
    $("family-documents-list").innerHTML=documents.data.map(d=>'<article class="document-card"><strong>'+escapeHtml(d.title)+'</strong><small>'+escapeHtml(d.file_name)+' · '+(d.size_bytes/1024/1024).toFixed(2)+' MB · '+escapeHtml(phase8Time(d.created_at))+'</small>'+(d.description?'<small>'+escapeHtml(d.description)+'</small>':'')+'<div class="phase8-actions"><button type="button" class="text-button" data-document-open="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Open securely</button>'+(d.uploaded_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-document-delete="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No documents uploaded yet.</p>';
    $("phase8-member-directory").innerHTML=members.data.map(m=>'<div class="phase8-member"><div class="avatar">'+escapeHtml(initials(m.display_name))+'</div><div><strong>'+escapeHtml(m.display_name)+'</strong><small>'+escapeHtml(m.role)+'</small></div></div>').join("")||'<p class="phase8-muted">No active family members.</p>';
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
      await loadFamilies(); activeFamily=families.find(f=>f.id===data)||families[0]; renderFamilySwitcher(); await loadDashboard(); $("meal-date").value=localToday(); await loadPhase2(); $("journal-date").value=localToday(); await loadPhase3(); $("care-date").value=localToday(); $("wellness-date").value=localToday(); await loadPhase4(); await loadPhase5(); await loadPhase6(); await loadPhase7(); await loadPhase16(); await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); show("dashboard-view"); message("Your family space is ready.");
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
      e.target.reset(); await loadDashboard(); await loadPhase5(); await loadPhase7(); await loadPhase16(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); message("Family announcement posted.");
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
+(Number(t.budget)-cost).toFixed(2):'')+'</span></div>';}).join(""):'Create a trip to see its budget.';
 const memories=entries.data.filter(x=>x.entry_type==="memory");$("phase20-memory-list").innerHTML=memories.map(x=>{const t=trips.data.find(z=>z.id===x.trip_id);return '<article class="phase20-item"><div><strong>'+escapeHtml(x.entry_title)+'</strong><small>'+escapeHtml(t?.trip_name||"Trip")+'</small>'+(x.notes?'<p>'+escapeHtml(x.notes)+'</p>':'')+'</div>'+(adult?'<button type="button" class="text-button" data-phase20-entry-delete="'+escapeHtml(x.id)+'">Remove</button>':'')+'</article>';}).join("")||'<p class="muted">Save favorite moments and links to shared photo albums here.</p>';
}
$("phase20-trip-form").addEventListener("submit",async e=>{e.preventDefault();try{const b=$("phase20-budget").value;const {error}=await client.from("family_trips").insert({family_id:activeFamily.id,trip_name:$("phase20-title").value.trim(),destination:$("phase20-destination").value.trim(),trip_type:$("phase20-type").value,start_date:$("phase20-start").value||null,end_date:$("phase20-end").value||null,budget:b===""?null:Number(b),traveler_count:Number($("phase20-travelers").value||1),notes:$("phase20-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase20();message("Family trip created.");}catch(err){fail(err);}});
$("phase20-entry-form").addEventListener("submit",async e=>{e.preventDefault();try{const c=$("phase20-entry-cost").value,d=$("phase20-entry-date").value;const {error}=await client.from("family_trip_entries").insert({family_id:activeFamily.id,trip_id:$("phase20-entry-trip").value,entry_type:$("phase20-entry-type").value,entry_title:$("phase20-entry-title").value.trim(),entry_at:d?new Date(d).toISOString():null,location:$("phase20-entry-location").value.trim(),confirmation_ref:$("phase20-entry-ref").value.trim(),estimated_cost:c===""?null:Number(c),notes:$("phase20-entry-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase20();message("Itinerary item added.");}catch(err){fail(err);}});
$("phase20-check-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_trip_checklist").insert({family_id:activeFamily.id,trip_id:$("phase20-check-trip").value,item_title:$("phase20-check-title").value.trim(),category:$("phase20-check-category").value,assigned_to:$("phase20-check-assignee").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase20();}catch(err){fail(err);}});
$("phase20-memory-form").addEventListener("submit",async e=>{e.preventDefault();try{const {error}=await client.from("family_trip_entries").insert({family_id:activeFamily.id,trip_id:$("phase20-memory-trip").value,entry_type:"memory",entry_title:$("phase20-memory-title").value.trim(),notes:$("phase20-memory-notes").value.trim(),created_by:user.id});if(error)throw error;e.target.reset();await loadPhase20();message("Trip memory saved.");}catch(err){fail(err);}});
document.addEventListener("click",async e=>{const t=e.target.closest("[data-phase20-trip-delete]"),a=e.target.closest("[data-phase20-entry-delete]"),d=e.target.closest("[data-phase20-check-delete]"),c=e.target.closest("[data-phase20-check-toggle]");try{if(t){if(!confirm("Delete this trip and its itinerary and checklist?"))return;const {error}=await client.from("family_trips").delete().eq("id",t.dataset.phase20TripDelete).eq("family_id",activeFamily.id);if(error)throw error;}else if(a){const {error}=await client.from("family_trip_entries").delete().eq("id",a.dataset.phase20EntryDelete).eq("family_id",activeFamily.id);if(error)throw error;}else if(d){const {error}=await client.from("family_trip_checklist").delete().eq("id",d.dataset.phase20CheckDelete).eq("family_id",activeFamily.id);if(error)throw error;}else if(c){const {error}=await client.from("family_trip_checklist").update({is_done:c.dataset.done!=="true"}).eq("id",c.dataset.phase20CheckToggle).eq("family_id",activeFamily.id);if(error)throw error;}else return;await loadPhase20();}catch(err){fail(err);}});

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
  async function loadPhase8(){
    if(!activeFamily||!user)return;
    if(phase8Channel){client.removeChannel(phase8Channel);phase8Channel=null;}
    const fid=activeFamily.id;
    const [messages,notes,polls,votes,contacts,documents,members]=await Promise.all([
      client.from("family_messages").select("id,sender_id,body,created_at").eq("family_id",fid).order("created_at",{ascending:true}).limit(100),
      client.from("family_shared_notes").select("id,title,body,created_by,created_at,updated_at").eq("family_id",fid).order("updated_at",{ascending:false}).limit(40),
      client.from("family_polls").select("id,question,options,created_by,closes_at,created_at").eq("family_id",fid).order("created_at",{ascending:false}).limit(30),
      client.from("family_poll_votes").select("id,poll_id,user_id,option_text").eq("family_id",fid),
      client.from("family_emergency_contacts").select("id,contact_name,relationship,phone,email,notes,is_primary,created_by").eq("family_id",fid).order("is_primary",{ascending:false}).order("contact_name"),
      client.from("family_documents").select("id,title,description,file_name,mime_type,size_bytes,uploaded_by,created_at,storage_path").eq("family_id",fid).order("created_at",{ascending:false}).limit(50),
      client.from("family_members").select("user_id,display_name,role,status").eq("family_id",fid).eq("status","active").order("display_name")
    ]);
    for(const result of [messages,notes,polls,votes,contacts,documents,members])if(result.error)throw result.error;
    familyMembersCache.splice(0,familyMembersCache.length,...members.data);
    $("family-chat-list").innerHTML=messages.data.map(m=>'<div class="chat-bubble '+(m.sender_id===user.id?"mine":"")+'"><strong>'+escapeHtml(phase8Name(m.sender_id))+'</strong><p>'+escapeHtml(m.body)+'</p><small>'+escapeHtml(phase8Time(m.created_at))+'</small></div>').join("")||'<p class="phase8-muted">No messages yet. Start the family conversation.</p>';
    const chat=$("family-chat-list");chat.scrollTop=chat.scrollHeight;
    $("family-notes-list").innerHTML=notes.data.map(n=>'<article class="note-card"><strong>'+escapeHtml(n.title)+'</strong><p>'+escapeHtml(n.body)+'</p><div class="note-meta">By '+escapeHtml(phase8Name(n.created_by))+' · '+escapeHtml(phase8Time(n.updated_at))+'</div><div class="phase8-actions">'+(n.created_by===user.id||phase8Admin()?'<button class="text-button" type="button" data-note-edit="'+escapeHtml(n.id)+'">Edit</button><button class="text-button" type="button" data-note-delete="'+escapeHtml(n.id)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No shared notes yet.</p>';
    $("family-polls-list").innerHTML=polls.data.map(p=>{const pv=votes.data.filter(v=>v.poll_id===p.id),mine=pv.find(v=>v.user_id===user.id),closed=p.closes_at&&new Date(p.closes_at)<=new Date(),total=pv.length;return '<article class="poll-card"><strong>'+escapeHtml(p.question)+'</strong><div class="note-meta">'+total+' vote(s) · '+(closed?"Closed":p.closes_at?"Closes "+escapeHtml(phase8Time(p.closes_at)):"No closing date")+'</div>'+p.options.map(opt=>{const count=pv.filter(v=>v.option_text===opt).length,pct=total?Math.round(count/total*100):0;return '<div class="poll-option"><label><input type="radio" name="poll-'+escapeHtml(p.id)+'" value="'+escapeHtml(opt)+'" '+(mine?.option_text===opt?"checked":"")+' '+(closed?"disabled":"")+'>'+escapeHtml(opt)+'</label><span>'+count+'</span></div><div class="poll-meter"><span style="width:'+pct+'%"></span></div>';}).join("")+'<div class="phase8-actions">'+(!closed?'<button type="button" class="text-button" data-poll-vote="'+escapeHtml(p.id)+'">Submit vote</button>':'')+(mine&&!closed?'<button type="button" class="text-button" data-poll-remove="'+escapeHtml(p.id)+'">Remove my vote</button>':'')+(p.created_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-poll-delete="'+escapeHtml(p.id)+'">Delete poll</button>':'')+'</div></article>';}).join("")||'<p class="phase8-muted">No family polls yet. Start one to make a decision together.</p>';
    $("emergency-contact-form").classList.toggle("hidden",!phase8Adults());
    $("emergency-contacts-list").innerHTML=contacts.data.map(c=>'<article class="contact-card"><strong>'+escapeHtml(c.contact_name)+(c.is_primary?' · Primary':'')+'</strong><small>'+escapeHtml(c.relationship)+'</small>'+(c.phone?'<small>Phone: <a href="tel:'+escapeHtml(c.phone)+'">'+escapeHtml(c.phone)+'</a></small>':'')+(c.email?'<small>Email: <a href="mailto:'+escapeHtml(c.email)+'">'+escapeHtml(c.email)+'</a></small>':'')+(c.notes?'<small>'+escapeHtml(c.notes)+'</small>':'')+(phase8Adults()?'<div class="phase8-actions"><button type="button" class="text-button" data-contact-delete="'+escapeHtml(c.id)+'">Remove</button></div>':'')+'</article>').join("")||'<p class="phase8-muted">No emergency contacts have been added.</p>';
    $("family-documents-list").innerHTML=documents.data.map(d=>'<article class="document-card"><strong>'+escapeHtml(d.title)+'</strong><small>'+escapeHtml(d.file_name)+' · '+(d.size_bytes/1024/1024).toFixed(2)+' MB · '+escapeHtml(phase8Time(d.created_at))+'</small>'+(d.description?'<small>'+escapeHtml(d.description)+'</small>':'')+'<div class="phase8-actions"><button type="button" class="text-button" data-document-open="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Open securely</button>'+(d.uploaded_by===user.id||phase8Admin()?'<button type="button" class="text-button" data-document-delete="'+escapeHtml(d.id)+'" data-document-path="'+escapeHtml(d.storage_path)+'">Delete</button>':'')+'</div></article>').join("")||'<p class="phase8-muted">No documents uploaded yet.</p>';
    $("phase8-member-directory").innerHTML=members.data.map(m=>'<div class="phase8-member"><div class="avatar">'+escapeHtml(initials(m.display_name))+'</div><div><strong>'+escapeHtml(m.display_name)+'</strong><small>'+escapeHtml(m.role)+'</small></div></div>').join("")||'<p class="phase8-muted">No active family members.</p>';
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
      await loadFamilies(); activeFamily=families.find(f=>f.id===data)||families[0]; renderFamilySwitcher(); await loadDashboard(); $("meal-date").value=localToday(); await loadPhase2(); $("journal-date").value=localToday(); await loadPhase3(); $("care-date").value=localToday(); $("wellness-date").value=localToday(); await loadPhase4(); await loadPhase5(); await loadPhase6(); await loadPhase7(); await loadPhase16(); await loadPhase8(); await loadPhase9(); await loadPhase10(); await loadPhase11(); await loadPhase12(); await loadPhase13(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); show("dashboard-view"); message("Your family space is ready.");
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
      e.target.reset(); await loadDashboard(); await loadPhase5(); await loadPhase7(); await loadPhase16(); await loadPhase14(); await loadPhase15(); await loadPhase18(); await loadPhase19(); message("Family announcement posted.");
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
