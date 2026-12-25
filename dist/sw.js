const cacheName='puffzip-ui-v1';
const assets=['index.html','app.js','zip.js','style.css','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','icon.svg','PuffZip.zip'];
const urls=assets.map(a=>new URL(a,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const c=await caches.open(cacheName);
  await c.addAll(urls);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith('puffzip-ui-')&&key!==cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=req.url===self.registration.scope?urls[0]:req.url;
  if(!urls.includes(url))return;
  event.respondWith((async()=>{
    try {return await fetch(req)}
    catch(error) {return (await caches.open(cacheName)).match(url)}
  })());
});
