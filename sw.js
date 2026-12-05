const C='mesure-pdf-v8';
const F=['./','index.html','pdf.min.js','pdf.worker.min.js','manifest.webmanifest','icon-v2-192.png','icon-v2-512.png','icon-v2-maskable-512.png','favicon-v2.png','apple-touch-icon-v2.png','partage.js','firebase-app-compat.js','firebase-auth-compat.js','firebase-database-compat.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))));self.clients.claim()});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok&&new URL(e.request.url).origin===location.origin){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
