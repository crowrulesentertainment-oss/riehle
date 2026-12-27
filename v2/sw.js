const CACHE="riehle-family-v15-popup-autoplay-reliable-20261227";
const CORE=[
 "./index.html","./login.html","./hub.html","./config.js","./family-hub.svg","./styles.css","./family-focus.css",
 "./js/app.js","./js/modules.js","./js/communication.js","./communication.css","./manifest.webmanifest",
 "./pages/admin.html","./pages/calendar.html","./pages/chores.html",
 "./pages/communication.html","./pages/reminders.html","./pages/community.html","./pages/crowrules.html",
 "./pages/education.html","./pages/emergency.html","./pages/family-rules.html",
 "./pages/family.html","./pages/finances.html","./pages/goals.html",
 "./pages/groceries.html","./pages/health.html","./pages/heritage.html",
 "./pages/household.html","./pages/journal.html","./pages/meals.html",
 "./pages/memories.html","./pages/museum.html","./pages/oral-history.html",
 "./pages/pets.html","./pages/planner.html","./pages/points.html",
 "./pages/resolutions.html","./pages/rewards.html","./pages/search.html",
 "./pages/shoutouts.html","./pages/time-weather.html","./pages/travel.html",
 "./pages/vehicles.html"
];
const scopePath=new URL("./",self.registration.scope).pathname;
self.addEventListener("install",event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(key=>key.startsWith("riehle-family-")&&key!==CACHE).map(key=>caches.delete(key))
 )).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event=>{
 const request=event.request;
 if(request.method!=="GET")return;
 const url=new URL(request.url);
 if(url.origin!==self.location.origin||!url.pathname.startsWith(scopePath))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  const cached=await cache.match(request,{ignoreSearch:true});
  try{
   const response=await fetch(request);
   if(response.ok&&response.type!=="opaque")await cache.put(request,response.clone());
   return response;
  }catch(error){
   if(cached)return cached;
   if(request.mode==="navigate")return (await cache.match("./index.html"))||Response.error();
   return Response.error();
  }
 })());
});
