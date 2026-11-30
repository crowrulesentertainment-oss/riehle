(() => {
  "use strict";
  const page = document.body.dataset.familyPage || "home";
  const dashboard = document.getElementById("dashboard-view");
  const nav = document.getElementById("site-navigation");
  const pageGroups = {
    home: [".dashboard-hero","#personalization-section","#mobile-settings","#personal-dashboard","#family-switcher-wrap",".dashboard-grid",".section-heading",".module-grid",".content-columns"],
    directory: ["#phase8-tools",".phase8-grid"],
    calendar: ["#phase3-tools",".phase3-grid","#phase6-tools",".phase6-grid"],
    household: ["#phase2-tools",".phase2-grid","#phase7-tools","#family-finance"],
    goals: ["#phase3-tools",".phase3-grid","#phase4-tools",".phase4-grid","#phase11-tools","#family-progress",".phase11-grid"],
    memories: ["#phase3-tools",".phase3-grid","#phase4-tools",".phase4-grid","#phase11-tools","#family-progress",".phase11-grid"],
    news: [".phase14-stream-panel",".phase14-birthday-panel",".content-columns"],
    admin: ["#personalization-section","#mobile-settings","#phase10-tools",".phase10-grid","#family-invitations","details","#global-message"]
  };
  const allowed = new Set(pageGroups[page] || pageGroups.home);
  function applyPage() {
    if (!dashboard || dashboard.classList.contains("hidden")) return;
    [...dashboard.children].forEach(el => {
      const keep = allowed.has("#"+el.id) || allowed.has("."+[...el.classList].join(".")) ||
        [...allowed].some(sel => { try { return el.matches(sel); } catch { return false; } });
      const persistent = el.classList.contains("dashboard-hero") || el.id === "global-message" || el.id === "mobile-bottom-nav";
      el.classList.toggle("page-route-hidden", !(keep || persistent));
    });
    nav?.classList.remove("hidden");
    nav?.querySelectorAll("[data-page-link]").forEach(link => {
      const active = link.dataset.pageLink === page;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current","page"); else link.removeAttribute("aria-current");
    });
    document.title = "Riehle Family | " + ({home:"Home",directory:"Family Directory",calendar:"Family Calendar",household:"Household",goals:"Goals & Achievements",memories:"Family Memories",news:"Family News",admin:"Family Administration"}[page] || "Home");
  }
  const observer = new MutationObserver(applyPage);
  if (dashboard) observer.observe(dashboard,{attributes:true,attributeFilter:["class"],subtree:true,childList:true});
  applyPage();
  document.addEventListener("DOMContentLoaded",applyPage);
})();
