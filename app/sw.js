const cacheName='odak105-v19-__ODAK_VERSION__'
const staticAssets=['index.html','manifest.json','assets/live.js','assets/app.js','assets/fraunces.ttf','assets/icon192.png','assets/icon512.png','assets/icons.js','assets/logo_full.jpg','assets/logo_mark.png','assets/cafe_0.jpg','assets/cafe_1.jpg','assets/cafe_2.jpg','assets/cafe_3.jpg','assets/cafe_4.jpg','assets/cafe_5.jpg','assets/cafe_6.jpg','assets/cafe_7.jpg','assets/cafe_8.jpg','assets/cafe_9.jpg','assets/img_venue_cafe.jpg','assets/img_venue_entrance.jpg','assets/img_venue_exam.jpg','assets/img_venue_garden.jpg','assets/img_venue_ground.jpg','assets/img_venue_lockers.jpg','assets/img_venue_quiet.jpg','assets/img_venue_rooms.jpg','assets/img_venue_ai.jpg','assets/manrope.ttf','assets/qr.js','assets/store.js','assets/crmSync.js','assets/style.css']
self.oninstall=e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(staticAssets)).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('odak105-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onfetch=e=>{
 if(e.request.method!=='GET')return
 const path=new URL(e.request.url).pathname
 if(/^\/(api\/|local-api\/|ai-|health)/.test(path))return
 const isCode=e.request.mode==='navigate'||/\.(?:html|js|css|json)$/.test(path)
 if(isCode){
  e.respondWith(fetch(e.request).then(res=>{
   if(res.ok){const copy=res.clone();caches.open(cacheName).then(c=>c.put(e.request.mode==='navigate'?'index.html':e.request,copy))}
   return res
  }).catch(()=>caches.open(cacheName).then(c=>c.match(e.request.mode==='navigate'?'index.html':e.request))))
  return
 }
 e.respondWith(caches.open(cacheName).then(c=>c.match(e.request)).then(hit=>hit||fetch(e.request)))
}
