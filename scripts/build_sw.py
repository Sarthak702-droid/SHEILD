"""Cache the built shell and every hashed local asset; never cache API/session responses."""
import json
from pathlib import Path
import hashlib
R=Path(__file__).resolve().parents[1]/'frontend/dist'
for required_dir in ('assets','fonts','icons'):
    if not (R/required_dir).is_dir():raise FileNotFoundError(f'Missing built directory for service worker precache: {R/required_dir}')
fixed_files=['/index.html','/icon.svg','/favicon.svg','/icons/icon-192.png','/icons/icon-512.png','/manifest.webmanifest']
for rel in fixed_files:
    if not (R/rel.lstrip('/')).is_file():raise FileNotFoundError(f'Missing built asset for service worker precache: {R/rel.lstrip("/")}')
assets=['/','/help','/privacy','/login']+fixed_files+['/assets/'+p.name for p in sorted((R/'assets').iterdir()) if p.is_file()]+['/fonts/'+p.name for p in sorted((R/'fonts').iterdir()) if p.suffix=='.woff2']
version='shield-shell-'+hashlib.sha256(b''.join(p.read_bytes() for p in sorted(R.rglob('*')) if p.is_file() and p.name!='sw.js')).hexdigest()[:12]
(R/'sw.js').write_text('const CACHE='+json.dumps(version)+'; const ASSETS='+json.dumps(assets)+''';
// No skipWaiting on install: activating early would purge the old shell under open tabs that
// still need its hashed chunks. The page asks this worker to take over (SKIP_WAITING).
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('shield-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('message',event=>{
 if(event.data?.type==='SKIP_WAITING'){self.skipWaiting();return;}
 if(event.data?.type==='CHECK_OFFLINE_SHELL'&&event.ports[0]){
  event.waitUntil(caches.open(CACHE).then(cache=>Promise.all(ASSETS.map(asset=>cache.match(asset)))).then(hits=>event.ports[0].postMessage({ready:hits.every(Boolean)})).catch(()=>event.ports[0].postMessage({ready:false})));
 }
});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(url.origin!==self.location.origin||req.method!=='GET'||url.pathname.startsWith('/api/'))return;
 if(req.mode==='navigate'){event.respondWith(fetch(req).catch(()=>caches.open(CACHE).then(cache=>cache.match('/index.html'))));return;}
 if(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/fonts/')||url.pathname.startsWith('/icons/')||['/icon.svg','/favicon.svg','/manifest.webmanifest'].includes(url.pathname))event.respondWith(caches.open(CACHE).then(cache=>cache.match(req)).then(hit=>hit||fetch(req)));
});
''')
print('Built versioned offline shell:',version)
