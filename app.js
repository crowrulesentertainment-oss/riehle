(() => {
  "use strict";
  const cfg = window.RIEHLE_HUB_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const views = ["loading-view","auth-view","setup-view","dashboard-view"];
  let client = null, user = null, families = [], activeFamily = null, isSignup = false, toastTimer, invitationFamilyId = null;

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
  function authMode(signup) {
    isSignup = signup;
    $("auth-title").textContent = signup ? "Create your account" : "Welcome home";
    $("auth-subtitle").textContent = signup ? "Create a secure account to join your family space." : "Sign in to continue to your family space.";
    $("auth-submit").textContent = signup ? "Create account" : "Sign in";
    $("display-name-wrap").classList.toggle("hidden", !signup);
    $("switch-prompt").textContent = signup ? "Already have an account?" : "New to the Hub?";
    $("auth-switch").textContent = signup ? "Sign in" : "Create an account";
    $("auth-password").autocomplete = signup ? "new-password" : "current-password";
    $("auth-message").textContent = "";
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
    $("account-email").textContent = user.email || "Signed-in account";
    await handleInvitation();
    await loadFamilies();
    if (!families.length) { show("setup-view"); return; }
    activeFamily = families.find(f => f.id === invitationFamilyId) || families[0];
    renderFamilySwitcher();
    await loadDashboard();
    $("meal-date").value=localToday();
    await loadPhase2();
    show("dashboard-view");
  }
  async function handleInvitation() {
    const hash = new URLSearchParams(location.hash.replace(/^#/,""));
    const token = hash.get("invite");
    if (!token) return;
    history.replaceState(null, "", location.pathname + location.search);
    const { data, error } = await client.rpc("accept_family_invitation",{p_token:token});
    if (error) throw error;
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
    };
  }
  async function loadDashboard() {
    if (!activeFamily) return;
    $("family-heading").textContent = activeFamily.name;
    $("member-greeting").textContent = `Welcome, ${activeFamily.memberName}. Here’s what’s happening in your family space.`;
    const [members, announcements, invitations] = await Promise.all([
      client.from("family_members").select("display_name,role,status,joined_at").eq("family_id",activeFamily.id).eq("status","active").order("joined_at"),
      client.from("family_announcements").select("id,title,body,priority,created_at,created_by").eq("family_id",activeFamily.id).order("created_at",{ascending:false}).limit(8),
      ["owner","admin"].includes(activeFamily.role) ? client.from("family_invitations").select("id,email,role,expires_at,accepted_at,revoked_at,created_at").eq("family_id",activeFamily.id).order("created_at",{ascending:false}).limit(10) : Promise.resolve({data:[],error:null})
    ]);
    for (const result of [members,announcements,invitations]) if (result.error) throw result.error;
    $("member-count").textContent = members.data.length;
    $("announcement-count").textContent = announcements.data.length;
    $("pending-invites").textContent = invitations.data.filter(x=>!x.accepted_at&&!x.revoked_at&&new Date(x.expires_at)>new Date()).length;
    $("member-list").innerHTML = members.data.map(m=>`<div class="member-row"><div class="avatar">${escapeHtml(initials(m.display_name))}</div><div class="member-info"><strong>${escapeHtml(m.display_name)}</strong><small>Joined ${niceDate(m.joined_at)}</small></div><span class="role-tag">${escapeHtml(m.role)}</span></div>`).join("") || '<p class="muted">No members yet.</p>';
    $("announcement-list").innerHTML = announcements.data.map(a=>`<div class="announcement-item"><span class="priority ${a.priority==="urgent"?"urgent":""}">${escapeHtml(a.priority)}</span><h3>${escapeHtml(a.title)}</h3><p>${escapeHtml(a.body)}</p><span class="meta">${niceDate(a.created_at)}</span></div>`).join("") || '<p class="muted">No announcements yet. Share the first family update.</p>';
    $("invitation-list").innerHTML = invitations.data.map(i=>`<div class="invite-row"><div class="member-info"><strong>${escapeHtml(i.email)}</strong><small>${i.accepted_at?"Accepted":i.revoked_at?"Revoked":new Date(i.expires_at)<new Date()?"Expired":"Awaiting response"} · ${escapeHtml(i.role)}</small></div></div>`).join("");
    const canAdmin = ["owner","admin"].includes(activeFamily.role);
    $("invitation-form").closest("details").classList.toggle("hidden",!canAdmin);
    $("announcement-form").classList.toggle("hidden",!["owner","admin","adult"].includes(activeFamily.role));
  }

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

  $("auth-switch").addEventListener("click",()=>authMode(!isSignup));
  $("auth-form").addEventListener("submit",async e=>{
    e.preventDefault(); const email=$("auth-email").value.trim(), password=$("auth-password").value;
    $("auth-submit").disabled=true; $("auth-message").textContent="Please wait…";
    try {
      if(isSignup) {
        const full_name=$("display-name").value.trim();
        const {data,error}=await client.auth.signUp({email,password,options:{data:{full_name}}});
        if(error) throw error;
        if(!data.session) $("auth-message").textContent="Account created. Check your email for the confirmation link, then return here to sign in.";
        else await openApp();
      } else {
        const {error}=await client.auth.signInWithPassword({email,password}); if(error) throw error; await openApp();
      }
    } catch(err) { $("auth-message").textContent=err.message; $("auth-message").classList.add("error"); }
    finally {$("auth-submit").disabled=false;}
  });
  $("family-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try {
      const {data,error}=await client.rpc("create_family",{p_name:$("family-name").value.trim(),p_display_name:$("family-display-name").value.trim(),p_timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||"America/Los_Angeles"});
      if(error) throw error;
      await loadFamilies(); activeFamily=families.find(f=>f.id===data)||families[0]; renderFamilySwitcher(); await loadDashboard(); $("meal-date").value=localToday(); await loadPhase2(); show("dashboard-view"); message("Your family space is ready.");
    } catch(err){fail(err);}
  });
  $("announcement-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try {
      const {error}=await client.from("family_announcements").insert({family_id:activeFamily.id,title:$("announcement-title").value.trim(),body:$("announcement-body").value.trim(),priority:$("announcement-priority").value,created_by:user.id});
      if(error) throw error; e.target.reset(); await loadDashboard(); message("Family announcement posted.");
    } catch(err){fail(err);}
  });
  $("invitation-form").addEventListener("submit",async e=>{
    e.preventDefault();
    try {
      const {data,error}=await client.rpc("create_family_invitation",{p_family_id:activeFamily.id,p_email:$("invite-email").value.trim(),p_role:$("invite-role").value});
      if(error) throw error;
      const inviteUrl=new URL(location.href); inviteUrl.hash=new URLSearchParams({invite:data}).toString();
      const box=$("invitation-result"); box.classList.remove("hidden"); box.innerHTML=`<strong>Invitation created.</strong><br>Send this private link to ${escapeHtml($("invite-email").value.trim())}. It expires in seven days.<br><input readonly value="${escapeHtml(inviteUrl.href)}" aria-label="Invitation link"><button type="button" class="button button-primary" id="copy-invite">Copy invitation link</button>`;
      $("copy-invite").onclick=async()=>{await navigator.clipboard.writeText(inviteUrl.href);message("Invitation link copied.");};
      $("invite-email").value=""; await loadDashboard();
    } catch(err){fail(err);}
  });
  $("sign-out").addEventListener("click",async()=>{await client.auth.signOut();families=[];activeFamily=null;show("auth-view");$("sign-out").classList.add("hidden");});
  async function start() {
    initTheme();
    if(!window.supabase || !cfg.supabaseUrl || !cfg.supabasePublishableKey){setConnection("Configuration needed");show("auth-view");$("auth-message").textContent="Supabase client configuration is missing.";return;}
    client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey);
    client.auth.onAuthStateChange((_event,session)=>{if(!session){user=null;}});
    try {await openApp();setConnection("Connected",true);}
    catch(err){setConnection("Connection issue");show("auth-view");$("auth-message").textContent=err.message;console.error(err);}
  }
  start();
})();