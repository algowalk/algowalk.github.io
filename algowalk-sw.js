// Cache only the public static offline notice and logo, never video, hand photos,
// submitted data, clinical results, third-party replies or general page content.
const CACHE='algowalk-pwa-offline-v1';
const OFFLINE='/algowalk-offline.html';
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([OFFLINE,'/algowalk-icon-192.png'])));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('algowalk-pwa-offline-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const r=event.request;
  if(r.method!=='GET'||new URL(r.url).origin!==self.location.origin) return;
  if(r.mode==='navigate'){
    event.respondWith(fetch(r).catch(async()=>await caches.match(OFFLINE)||new Response('인터넷 연결이 필요합니다.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})));
  }else if(new URL(r.url).pathname==='/algowalk-icon-192.png'){
    event.respondWith(fetch(r).catch(async()=>await caches.match(r)||new Response('',{status:503})));
  }
});
