// Cambia VERSION con cada publicación que modifique los archivos del proyecto.
const VERSION='spectra-5.1.1';
const ROOT=self.registration.scope;
const PREFIX='nimbus-lab:'+ROOT+'|';
const CACHE=PREFIX+VERSION;
const assets=['./index.html','./app.js','./camera.js','./renderer.js','./shaders.js',
  './air.js','./flight.js','./vortices.js','./paper.js','./atmosphere.js','./audio.js','./settings.js','./spectra.js','./space.js',
  './discharge.js','./lightning.js','./water.js','./optics.js','./folds.js','./studio.js','./studio.css','./viewport.js',
  './volume.js','./style.css','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
const urls=new Set(assets.map(path=>new URL(path,ROOT).href));
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(c=>c.addAll([...urls].map(url=>new Request(url,{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const k of await caches.keys()){
      if(k.startsWith(PREFIX) && k!==CACHE)await caches.delete(k);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const r=event.request;
  if(r.method!=='GET' || !r.url.startsWith(ROOT))return;
  const url=new URL(r.url);
  url.search='';url.hash='';
  const key=url.href===ROOT ? new URL('./index.html',ROOT).href : url.href;
  if(!urls.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const hit=await cache.match(key);
    if(hit)return hit;
    const response=await fetch(r);
    if(response.ok)await cache.put(key,response.clone()).catch(()=>{});
    return response;
  })());
});
