'use strict'
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))

async function notify(test){
  let language=navigator.language
  try{
    const stored=await (await caches.open('neko-alerts-ui')).match('/alerts/language')
    if(stored)language=await stored.text()
  }catch{}
  const en=!/^es/i.test(language)
  const body=test?(en?'Room alerts are working.':'Los avisos de sala funcionan.'):
    (en?'Someone invited you to watch together. Open Neko to review.':'Te invitaron a ver algo juntos. Abre Neko para revisar.')
  await self.registration.showNotification('Neko · '+(en?'Watch Together':'Ver juntos'),{
    body,icon:'/alerts/icon-192.png',lang:en?'en':'es',data:{test}
  })
}

self.addEventListener('push',event=>{
  let test=false
  try{test=event.data?.json()?.type==='test'}catch{}
  event.waitUntil(notify(test))
})
self.addEventListener('notificationclick',event=>{
  event.notification.close()
  event.waitUntil((async()=>{
    const url=new URL(event.notification.data?.test?'/alerts/':'/alerts/?open=1',self.location.origin)
    const windows=await clients.matchAll({type:'window'})
    for(const win of windows){
      if(new URL(win.url).pathname!=='/alerts/')continue
      try{
        const target=await win.navigate(url.href)
        if(target)return target.focus()
      }catch{}
    }
    return clients.openWindow(url.href)
  })())
})
