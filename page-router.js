(() => {
  "use strict";
  const page = document.body.dataset.familyPage || "home";
  const dashboard = document.getElementById("dashboard-view");
  const nav = document.getElementById("site-navigation");
  const configs = {
    home: {title:"Welcome home",kicker:"THE RIEHLE FAMILY",desc:"A place to stay connected, make plans and celebrate the moments that matter.",keep:[".dashboard-hero","#personal-dashboard","#family-switcher-wrap",".dashboard-grid",".module-grid",".content-columns"],image:""},
    directory: {title:"The people who make us family",kicker:"OUR FAMILY • OUR STORY",desc:"Meet the people in our family circle and see the roles that bring our home together.",keep:["#phase8-tools",".phase8-grid"],sections:["family-directory-section"],image:"directory"},
    calendar: {title:"Make room for what matters",kicker:"DATES • MILESTONES • MOMENTS",desc:"Bring birthdays, appointments, celebrations and family plans into one shared calendar.",keep:["#phase3-tools",".phase3-grid","#phase6-tools",".phase6-grid"],sections:["calendar-section","holiday-calendar","special-dates"],image:"calendar"},
    household: {title:"A home we build together",kicker:"EVERYDAY LIFE • SHARED RESPONSIBILITIES",desc:"Coordinate chores, meal plans and shopping lists so everyone can help keep home running smoothly.",keep:["#phase2-tools",".phase2-grid"],sections:["chores-section","meals-section","groceries-section"],image:"household"},
    goals: {title:"Small steps. Shared victories.",kicker:"GROW TOGETHER",desc:"Track the things we want to accomplish as a family.",keep:["#phase3-tools",".phase3-grid","#phase4-tools",".phase4-grid","#phase11-tools","#family-progress",".phase11-grid"],image:"goals"},
    memories: {title:"Keep the moments close",kicker:"OUR FAMILY STORY",desc:"A home for shared memories, journals and milestones.",keep:["#phase3-tools",".phase3-grid","#phase4-tools",".phase4-grid","#phase11-tools","#family-progress",".phase11-grid"],image:"memories"},
    news: {title:"What's happening in our family",kicker:"FAMILY NEWS & UPDATES",desc:"Announcements, shared activity and moments worth celebrating.",keep:[".phase14-stream-panel",".phase14-birthday-panel",".content-columns"],image:"news"},
    admin: {title:"The family control room",kicker:"PRIVATE FAMILY ADMINISTRATION",desc:"Manage family settings, invitations and shared space controls.",keep:["#personalization-section","#mobile-settings","#phase10-tools",".phase10-grid","#family-invitations","details","#global-message"],image:"admin"}
  };
  const cfg = configs[page] || configs.home;
  function addHero() {
    if (!dashboard || dashboard.querySelector(".page-feature-hero")) return;
    const hero=document.createElement("section");
    hero.className="page-feature-hero page-feature-"+(cfg.image||"home");
    hero.innerHTML='<div class="page-feature-copy"><div class="eyebrow">'+cfg.kicker+'</div><h1>'+cfg.title+'</h1><p>'+cfg.desc+'</p><div class="page-feature-rule">RIEHLE FAMILY <span>✦</span> STRONGER TOGETHER</div></div><div class="page-feature-mark" aria-hidden="true">R</div>';
    const original=dashboard.querySelector(".dashboard-hero");
    if(original) original.insertAdjacentElement("afterend",hero);
  }
  function addSearch(id,placeholder,listId) {
    const section=document.getElementById(id),list=document.getElementById(listId);
    if(!section||!list||section.querySelector('[data-page-search="'+listId+'"]'))return;
    const wrap=document.createElement("div");
    wrap.className="page-list-tools";
    wrap.innerHTML='<label class="page-search-label" for="search-'+listId+'">FIND IN THIS LIST</label><input type="search" id="search-'+listId+'" data-page-search="'+listId+'" placeholder="'+placeholder+'" autocomplete="off">';
    list.parentNode.insertBefore(wrap,list);
    wrap.querySelector("input").addEventListener("input",e=>{
      const q=e.target.value.trim().toLocaleLowerCase();
      [...list.children].forEach(item=>{item.hidden=q&&!item.textContent.toLocaleLowerCase().includes(q);});
    });
  }
  function applyPage() {
    if (!dashboard || dashboard.classList.contains("hidden")) return;
    addHero();
    const allowed=new Set(cfg.keep);
    [...dashboard.children].forEach(el=>{
      const keep=[...allowed].some(sel=>{try{return el.matches(sel)}catch{return false}});
      const persistent=el.classList.contains("dashboard-hero")||el.classList.contains("page-feature-hero")||el.id==="global-message"||el.id==="mobile-bottom-nav";
      el.classList.toggle("page-route-hidden",!(keep||persistent));
    });
    if(cfg.sections){
      dashboard.querySelectorAll(".phase2-grid,.phase3-grid,.phase6-grid,.phase8-grid").forEach(grid=>{
        [...grid.children].forEach(child=>{
          if(child.tagName!=="SECTION")return;
          child.classList.toggle("page-route-hidden",!cfg.sections.includes(child.id));
        });
      });
    }
    if(page==="directory")addSearch("family-directory-section","Search family members…","phase8-member-directory");
    if(page==="calendar")addSearch("calendar-section","Search events, dates or places…","event-list");
    if(page==="household"){
      addSearch("chores-section","Search chores or assignments…","chore-list");
      addSearch("groceries-section","Search shopping list…","grocery-list");
      addSearch("meals-section","Search planned meals…","meal-list");
    }
    nav?.classList.remove("hidden");
    nav?.querySelectorAll("[data-page-link]").forEach(link=>{
      const active=link.dataset.pageLink===page;
      link.classList.toggle("active",active);
      if(active)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");
    });
    document.title="Riehle Family | "+({home:"Home",directory:"Family Directory",calendar:"Family Calendar",household:"Household Management",goals:"Goals & Achievements",memories:"Family Memories",news:"Family News",admin:"Family Administration"}[page]||"Home");
  }
  const observer=new MutationObserver(applyPage);
  if(dashboard)observer.observe(dashboard,{attributes:true,attributeFilter:["class"],childList:true,subtree:true});
  applyPage();
  document.addEventListener("DOMContentLoaded",applyPage);
})();
