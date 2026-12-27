/* Riehle Family Hub — Phase 8 Communication Center.
   Uses existing family tables and signed-in Supabase client; RLS remains authoritative. */
(() => {
"use strict";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel=v=>v?new Date(v).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"";
async function render({client,state,toast,renderFeature}){
 const area=document.querySelector("#module-area");
 if(!area||!state?.user||!state?.family)return;
 const familyId=state.family.id,userId=state.user.id;
 const {data:members,error:memberError}=await client.from("family_members").select("user_id,display_name,role").eq("family_id",familyId).eq("status","active").order("display_name");
 if(memberError)throw memberError;
 const people=members||[],nameById=new Map(people.map(p=>[p.user_id,p.display_name]));
 area.innerHTML=[
 '<section class="card comm-intro"><div class="eyebrow">RIEHLE FAMILY · PHASE 8</div><h2>Stay close, wherever life takes you.</h2><p>Share everyday updates, talk privately, make family decisions together and keep important information in one secure place.</p><div class="comm-privacy"><span>●</span> Signed-in family access · Private conversations · Existing database permissions</div></section>',
 '<section class="comm-grid">',
 '<section class="card comm-card comm-wide"><div class="eyebrow">THE FAMILY TABLE</div><h2>Family message board</h2><p>Share a note with everyone in the family.</p><form id="comm-message-form" class="comm-form"><label class="sr-only" for="comm-message">Your family message</label><textarea id="comm-message" maxlength="4000" required placeholder="What is happening with you today?"></textarea><div class="comm-form-foot"><small>Up to 4,000 characters</small><button class="button primary" type="submit">Post message</button></div></form><div id="comm-message-feed" class="comm-feed"><div class="empty">Loading family messages…</div></div></section>',
 '<section class="card comm-card"><div class="eyebrow">ONE-TO-ONE</div><h2>Private messages</h2><p>Only you and the selected recipient can read this conversation.</p><label for="comm-recipient">Choose a family member</label><select id="comm-recipient"><option value="">Select a person…</option>'+people.filter(p=>p.user_id!==userId).map(p=>'<option value="'+esc(p.user_id)+'">'+esc(p.display_name)+'</option>').join("")+'</select><div id="comm-dm-thread" class="comm-dm-thread"><div class="empty">Choose a family member to open a conversation.</div></div><form id="comm-dm-form" class="comm-form hidden"><label class="sr-only" for="comm-dm-body">Private message</label><textarea id="comm-dm-body" maxlength="4000" required placeholder="Write a private message…"></textarea><button class="button primary" type="submit">Send privately</button></form></section>',
 '<section class="card comm-card comm-wide"><div class="eyebrow">FAMILY DECISIONS</div><h2>Family polls</h2><p>Ask a question, offer choices and let each family member vote once. Votes can be changed while the poll is open.</p><details class="comm-create-poll"><summary>＋ Create a family poll</summary><form id="comm-poll-form" class="comm-form"><label for="comm-poll-question">Question</label><input id="comm-poll-question" maxlength="240" required placeholder="What should we do this weekend?"><label for="comm-poll-options">Options <span class="table-note">(one per line, 2–8 choices)</span></label><textarea id="comm-poll-options" required placeholder="Movie night&#10;Game night&#10;Dinner out"></textarea><label for="comm-poll-closes">Optional closing time</label><input id="comm-poll-closes" type="datetime-local"><button class="button primary" type="submit">Create poll</button></form></details><div id="comm-poll-feed" class="comm-poll-feed"><div class="empty">Loading family polls…</div></div></section>',
 '<section class="card comm-card"><div class="eyebrow">YOUR PROFILE</div><h2>About me</h2><p>Share a short introduction with your family.</p><form id="comm-profile-form" class="comm-form"><label for="comm-bio">Family biography</label><textarea id="comm-bio" maxlength="2000" rows="5" placeholder="A little about me…"></textarea><small>Visible to signed-in members of your family.</small><button class="button primary" type="submit">Save my profile</button></form><p id="comm-profile-status" class="table-note" role="status"></p></section>',
 '</section><div id="comm-existing-features"></div>'
 ].join("");
 const messageFeed=area.querySelector("#comm-message-feed"),messageForm=area.querySelector("#comm-message-form");
 const dmSelect=area.querySelector("#comm-recipient"),dmThread=area.querySelector("#comm-dm-thread"),dmForm=area.querySelector("#comm-dm-form");
 const pollFeed=area.querySelector("#comm-poll-feed"),profileForm=area.querySelector("#comm-profile-form"),profileStatus=area.querySelector("#comm-profile-status");
 let activeRecipient="";
 const showError=(el,e)=>{el.innerHTML='<div class="notice error">'+esc(e?.message||e||"Something went wrong.")+'</div>'};
 async function loadMessages(){
  const {data,error}=await client.from("family_messages").select("id,sender_id,body,message_type,created_at").eq("family_id",familyId).order("created_at",{ascending:false}).limit(40);
  if(error){showError(messageFeed,error);return}
  messageFeed.innerHTML=(data||[]).map(m=>'<article class="comm-message"><div class="comm-message-head"><strong>'+esc(nameById.get(m.sender_id)||"Family member")+'</strong><time>'+esc(dateLabel(m.created_at))+'</time></div><p>'+esc(m.body)+'</p></article>').join("")||'<div class="empty">No messages yet. Start the conversation.</div>';
 }
 messageForm.addEventListener("submit",async e=>{
  e.preventDefault();const body=area.querySelector("#comm-message").value.trim();if(!body)return;
  const button=messageForm.querySelector("button");button.disabled=true;
  const {error}=await client.from("family_messages").insert({family_id:familyId,sender_id:userId,body,message_type:"text"});
  button.disabled=false;if(error){toast(error.message,true);return}
  messageForm.reset();toast("Your message was shared with the family.");await loadMessages();
 });
 async function loadThread(){
  if(!activeRecipient){dmThread.innerHTML='<div class="empty">Choose a family member to open a conversation.</div>';dmForm.classList.add("hidden");return}
  dmForm.classList.remove("hidden");dmThread.innerHTML='<div class="empty">Loading private conversation…</div>';
  const filter="and(sender_id.eq."+userId+",recipient_id.eq."+activeRecipient+"),and(sender_id.eq."+activeRecipient+",recipient_id.eq."+userId+")";
  const {data,error}=await client.from("family_direct_messages").select("id,sender_id,recipient_id,body,created_at,read_at").eq("family_id",familyId).or(filter).order("created_at",{ascending:true}).limit(100);
  if(error){showError(dmThread,error);return}
  const rows=data||[];
  dmThread.innerHTML=rows.map(m=>'<article class="comm-dm '+(m.sender_id===userId?"mine":"theirs")+'"><div class="comm-dm-meta">'+esc(m.sender_id===userId?"You":nameById.get(m.sender_id)||"Family member")+' · '+esc(dateLabel(m.created_at))+'</div><p>'+esc(m.body)+'</p>'+(m.sender_id===userId&&m.read_at?'<small>Read</small>':"")+'</article>').join("")||'<div class="empty">No messages in this conversation yet.</div>';
  dmThread.scrollTop=dmThread.scrollHeight;
  const unread=rows.filter(m=>m.recipient_id===userId&&!m.read_at).map(m=>m.id);
  if(unread.length)await client.from("family_direct_messages").update({read_at:new Date().toISOString()}).in("id",unread).eq("recipient_id",userId);
 }
 dmSelect.addEventListener("change",async()=>{activeRecipient=dmSelect.value;await loadThread()});
 dmForm.addEventListener("submit",async e=>{
  e.preventDefault();if(!activeRecipient)return;const body=area.querySelector("#comm-dm-body").value.trim();if(!body)return;
  const button=dmForm.querySelector("button");button.disabled=true;
  const {error}=await client.from("family_direct_messages").insert({family_id:familyId,sender_id:userId,recipient_id:activeRecipient,body,message_type:"text"});
  button.disabled=false;if(error){toast(error.message,true);return}
  dmForm.reset();await loadThread();toast("Private message sent.");
 });
 async function loadPolls(){
  const {data:polls,error}=await client.from("family_polls").select("id,question,options,created_by,closes_at,created_at").eq("family_id",familyId).order("created_at",{ascending:false}).limit(30);
  if(error){showError(pollFeed,error);return}
  if(!polls?.length){pollFeed.innerHTML='<div class="empty">No family polls yet. Create the first one.</div>';return}
  const ids=polls.map(p=>p.id);
  const [{data:votes,error:voteError},{data:myVotes,error:myVoteError}]=await Promise.all([
   client.from("family_poll_votes").select("poll_id,option_text,user_id").eq("family_id",familyId).in("poll_id",ids),
   client.from("family_poll_votes").select("id,poll_id,option_text").eq("family_id",familyId).eq("user_id",userId).in("poll_id",ids)
  ]);
  if(voteError||myVoteError){showError(pollFeed,voteError||myVoteError);return}
  const voteMap=new Map((myVotes||[]).map(v=>[v.poll_id,v])),counts=new Map();
  (votes||[]).forEach(v=>counts.set(v.poll_id+"|"+v.option_text,(counts.get(v.poll_id+"|"+v.option_text)||0)+1));
  pollFeed.innerHTML=polls.map(p=>{
   const closed=p.closes_at&&new Date(p.closes_at)<=new Date(),mine=voteMap.get(p.id),total=(votes||[]).filter(v=>v.poll_id===p.id).length;
   const options=Array.isArray(p.options)?p.options:[];
   return '<article class="comm-poll" data-poll-id="'+esc(p.id)+'"><div class="comm-poll-head"><strong>'+esc(p.question)+'</strong><small>'+esc(nameById.get(p.created_by)||"Family member")+' · '+(closed?"Closed":p.closes_at?"Closes "+esc(dateLabel(p.closes_at)):"Open")+'</small></div><div class="comm-poll-options">'+options.map(option=>{
    const count=counts.get(p.id+"|"+option)||0,pct=total?Math.round(count/total*100):0;
    return '<label class="comm-poll-option '+(mine?.option_text===option?"selected":"")+'"><span><input type="radio" name="vote-'+esc(p.id)+'" value="'+esc(option)+'" '+(mine?.option_text===option?"checked":"")+' '+(closed?"disabled":"")+'> '+esc(option)+'</span><span class="comm-poll-result">'+count+' · '+pct+'%</span><i style="width:'+pct+'%"></i></label>';
   }).join("")+'</div><div class="comm-poll-foot"><span>'+total+' '+(total===1?"vote":"votes")+'</span>'+(closed?'<span class="table-note">Voting closed</span>':'<button class="button small" type="button" data-vote="'+esc(p.id)+'">'+(mine?"Update my vote":"Cast my vote")+'</button>')+'</div></article>';
  }).join("");
  pollFeed.querySelectorAll("[data-vote]").forEach(btn=>btn.addEventListener("click",async()=>{
   const id=btn.dataset.vote,poll=polls.find(p=>p.id===id),choice=pollFeed.querySelector('input[name="vote-'+id+'"]:checked')?.value;
   if(!choice||!poll.options.includes(choice)){toast("Choose one of the listed options first.",true);return}
   btn.disabled=true;const prior=voteMap.get(id);
   const result=prior?await client.from("family_poll_votes").update({option_text:choice}).eq("id",prior.id).eq("user_id",userId):await client.from("family_poll_votes").insert({family_id:familyId,poll_id:id,user_id:userId,option_text:choice});
   if(result.error){btn.disabled=false;toast(result.error.message,true);return}
   toast("Your vote has been saved.");await loadPolls();
  }));
 }
 area.querySelector("#comm-poll-form").addEventListener("submit",async e=>{
  e.preventDefault();const question=area.querySelector("#comm-poll-question").value.trim();
  const options=[...new Set(area.querySelector("#comm-poll-options").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
  if(question.length<1||options.length<2||options.length>8){toast("Enter a question and between 2 and 8 distinct options.",true);return}
  const closes=area.querySelector("#comm-poll-closes").value,payload={family_id:familyId,question,options,created_by:userId};
  if(closes)payload.closes_at=new Date(closes).toISOString();
  const button=e.currentTarget.querySelector("button");button.disabled=true;
  const {error}=await client.from("family_polls").insert(payload);button.disabled=false;
  if(error){toast(error.message,true);return}
  e.currentTarget.reset();e.currentTarget.closest("details").open=false;toast("Family poll created.");await loadPolls();
 });
 async function loadProfile(){
  const {data,error}=await client.from("family_member_profiles").select("biography").eq("family_id",familyId).eq("user_id",userId).maybeSingle();
  if(error){profileStatus.textContent=error.message;return}
  area.querySelector("#comm-bio").value=data?.biography||"";
 }
 profileForm.addEventListener("submit",async e=>{
  e.preventDefault();const biography=area.querySelector("#comm-bio").value.trim();
  const {data:prior,error:readError}=await client.from("family_member_profiles").select("user_id").eq("family_id",familyId).eq("user_id",userId).maybeSingle();
  if(readError){profileStatus.textContent=readError.message;return}
  const payload={family_id:familyId,user_id:userId,biography,updated_by:userId,updated_at:new Date().toISOString()};
  const result=prior?await client.from("family_member_profiles").update(payload).eq("family_id",familyId).eq("user_id",userId):await client.from("family_member_profiles").insert(payload);
  if(result.error){profileStatus.textContent=result.error.message;profileStatus.className="table-note error";return}
  profileStatus.textContent="Your family profile has been saved.";profileStatus.className="table-note success";toast("Profile updated.");
 });
 await Promise.all([loadMessages(),loadPolls(),loadProfile()]);
 if(window.__RiehleCommunicationChannel)try{await client.removeChannel(window.__RiehleCommunicationChannel)}catch(_){}
 const channel=client.channel("riehle-family-communication-"+familyId)
  .on("postgres_changes",{event:"*",schema:"public",table:"family_messages",filter:"family_id=eq."+familyId},()=>loadMessages())
  .on("postgres_changes",{event:"*",schema:"public",table:"family_direct_messages",filter:"family_id=eq."+familyId},()=>{if(activeRecipient)loadThread()})
  .on("postgres_changes",{event:"*",schema:"public",table:"family_polls",filter:"family_id=eq."+familyId},()=>loadPolls())
  .on("postgres_changes",{event:"*",schema:"public",table:"family_poll_votes",filter:"family_id=eq."+familyId},()=>loadPolls())
  .subscribe();
 window.__RiehleCommunicationChannel=channel;
 const def=window.RIEHLE_MODULES?.communication,extras=(def?.features||[]).filter(f=>["family_shared_notes","family_documents"].includes(f.table));
 const extraArea=area.querySelector("#comm-existing-features");
 for(const feature of extras)extraArea.appendChild(await renderFeature(feature));
}
window.RiehleCommunication={render};
})();