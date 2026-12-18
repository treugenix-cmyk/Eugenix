/* Cache the public app shell, never account data or API calls. */
const cacheName="lingua-coach-shell-v1";
const shellPath="/";
self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  const page=await fetch(shellPath,{cache:"reload"});
  if (!page.ok || page.redirected) throw new Error("App shell unavailable");
  const html=await page.clone().text();
  const paths=[...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(match=>match[1]))];
  await cache.addAll(paths);
  await cache.put(shellPath,page);
})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for (const name of await caches.keys()) {
    if (name.startsWith("lingua-coach-shell-") && name!==cacheName) await caches.delete(name);
  }
  await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url);
  if (event.request.method!=="GET" || url.origin!==self.location.origin) return;
  if (event.request.mode==="navigate" && url.pathname===shellPath) {
    event.respondWith(fetch(event.request).catch(async()=>await caches.match(shellPath) ?? Response.error()));
    return;
  }
  if (!url.pathname.startsWith("/_next/static/") && !url.pathname.startsWith("/hanzi/") && url.pathname!=="/voice-capture.js") return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const saved=await cache.match(event.request);
    if (saved) return saved;
    const response=await fetch(event.request);
    if (response.ok && !response.redirected) await cache.put(event.request,response.clone());
    return response;
  })());
});
