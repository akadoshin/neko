// Real browser delivery test. Uses a disposable profile and deletes the test
// household. No push endpoints or pairing codes are written to the test log.
const {chromium}=require(process.env.NEKO_PLAYWRIGHT||'playwright-core')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const online=process.argv.includes('--live')
const site=online?'https://neko.akadoshingames.co':process.env.NEKO_TEST_SITE||'http://127.0.0.1:8741'
if(online)process.env.NEKO_TEST_API='https://neko-api.akadoshingames.co'
else assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(site))

async function exercise(){
  const {identity,account,send,local,check}=await import('../../Deploy/tests/api.mjs')
  assert.equal(local,!online)
  const token=identity()
  function actor(name){
    const scope=identity(),device=randomUUID()
    let seq=0
    return async(op,fields={})=>check(await send('social',{method:'POST',
      headers:{Authorization:'Bearer '+token,'X-Neko-Profile':scope,'Content-Type':'application/json'},
      body:JSON.stringify({op,name,avatar:3,device,seq:++seq,...fields})}),200)
  }
  const owner=actor('Room test'),guest=actor('Guest test')
  let browser
  await check(await account(token,'POST'),200)
  try{
    await owner('state')
    const {me}=await guest('state')
    const {code}=await guest('pushPair')
    assert(typeof code==='string'&&code.length===12)
    browser=await chromium.launchPersistentContext('',{channel:'chrome',headless:true,
      ignoreDefaultArgs:['--disable-background-networking'],locale:'en-US'})
    await browser.grantPermissions(['notifications'],{origin:site})
    const page=await browser.newPage()
    page.setDefaultTimeout(25000)
    page.on('pageerror',error=>console.error('Page error',error.name))
    page.on('response',r=>{if(r.url()===site+'/v1/push')console.log(r.request().method(),'push API',r.status())})
    await page.goto(site+'/alerts/')
    await page.fill('#code',code)
    await page.click('#enable')
    await page.waitForSelector('#test:enabled')
    assert.equal((await guest('pushStatus')).count,1)
    const sw=browser.serviceWorkers().find(w=>w.url()===site+'/alerts/sw.js')
    assert(sw,'Room service worker is running')
    await sw.evaluate(()=>{
      self.received=[]
      self.displayed=[]
      self.addEventListener('push',event=>self.received.push(event.data?.json()?.type))
      const notify=registration.showNotification.bind(registration)
      registration.showNotification=async(title,options)=>{
        await notify(title,options)
        self.displayed.push({title,body:options.body,data:options.data})
      }
    })
    async function delivered(test){
      for(let i=0;i<120;i++){
        const found=await sw.evaluate(async test=>{
          const notices=await registration.getNotifications()
          if(!self.received?.includes(test?'test':'invite'))return false
          const item=[...notices,...self.displayed].find(n=>n.data?.test===test)
          if(!item)return false
          if([item.title,item.body].some(s=>s.includes('Room test')||s.includes('Guest test')))throw Error('Private name in notification')
          item.close?.()
          return true
        },test)
        if(found)return
        await new Promise(done=>setTimeout(done,250))
      }
      console.log('Push events',await sw.evaluate(()=>self.received))
      throw Error('Timed out waiting for notification, test='+test)
    }
    await page.click('#test')
    await delivered(true)
    console.log('Delivered a test notification through the push service')
    await page.close()
    const origin=new URL(site).origin
    assert(!browser.pages().some(p=>new URL(p.url()).origin===origin))
    const {state}=await owner('watch.start',{lobby:true,mode:'group',peers:[me.id],seconds:0,item:null,countdown:true})
    assert(state.lobby)
    await delivered(false)
    console.log('Delivered a private room notification with the Neko tab closed')
    await owner('watch.leave',{room:state.room,turn:state.turn})
    const again=await browser.newPage()
    await again.goto(site+'/alerts/?open=1')
    const link=again.locator('#open a')
    await link.waitFor()
    assert.equal(await link.getAttribute('href'),'neko-pocket://activity')
    await again.click('#manage')
    await again.click('#disable')
    await again.waitForSelector('#code:enabled')
    assert.equal((await guest('pushStatus')).count,0)
    console.log('Verified activity handoff URL and per-device revocation')
  }finally{
    try{await browser?.close()}finally{
      await check(await account(token,'DELETE',null,{'X-Neko-Household':'all'}),200)
      console.log('Removed disposable household')
    }
  }
}
exercise().catch(error=>{console.error(error);process.exitCode=1})
