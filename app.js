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
    show("dashboard-view");
  }
  async function handleInvitation() {
    const hash = new URLSearchParams(location.hash.replace(/^#/,""));
    const token = hash.get("invite");
    if (!token) return;
    history.replaceState(null, "", location.pathname + location.search);
    const { data, error } = await client.rpc("accept_family_invitation",{p_token_hash:token});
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
      await loadFamilies(); activeFamily=families.find(f=>f.id===data)||families[0]; renderFamilySwitcher(); await loadDashboard(); show("dashboard-view"); message("Your family space is ready.");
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