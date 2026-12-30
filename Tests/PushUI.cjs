// Uses a disposable browser profile and the production site proxy on loopback.
// The push provider and device subscription are isolated from live accounts.
const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const fs=require('node:fs'),path=require('node:path')
const {chromium,webkit}=require(process.env.NEKO_PLAYWRIGHT||'playwright')

async function run(){
  const {alertAsset,alertRequest}=await import('../Deploy/alerts.mjs')
  const root=path.resolve(__dirname,'../Web')
  const tokens=[],errors=[]
  let active=false,subscribes=0,origin
  const env={
    ASSETS:{fetch:async request=>{
      let file=new URL(request.url).pathname
      if(file==='/alerts/')file+='index.html'
      const target=path.resolve(root,'.'+file)
      if(!target.startsWith(root+'/')||!fs.existsSync(target))return new Response(null,{status:404})
      const type={'.js':'application/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'}
      return new Response(fs.readFileSync(target),{headers:{'Content-Type':type[path.extname(target)]||'application/octet-stream'}})
    }},
    NEKO_API:{fetch:async(_url,{method,body})=>{
      if(method==='GET')return Response.json({ok:true,publicKey:Buffer.alloc(65,4).toString('base64url')})
      const data=JSON.parse(body)
      if(data.op==='subscribe'){
        subscribes++
        if(data.code!=='ABCDEFG23456')return Response.json({error:'expired'},{status:410})
        if(data.subscription.endpoint!=='https://service.invalid/push')throw Error('Subscription missing')
        active=true
        tokens.push('T'.repeat(43))
        return Response.json({ok:true,token:tokens.at(-1),expiresAt:Date.now()+86400000})
      }
      if(!tokens.includes(data.token))throw Error('Wrong token')
      if(data.op==='unsubscribe')active=false
      if(data.op==='test'&&!active)return Response.json({error:'expired'},{status:410})
      return Response.json({ok:true,active})
    }}
  }
  const server=createServer(async(req,res)=>{
    try{
      const chunks=[]
      for await(const chunk of req)chunks.push(chunk)
      const request=new Request(origin+req.url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined})
      const reply=req.url==='/v1/push'?await alertRequest(request,env):await alertAsset(request,env)
      res.writeHead(reply.status,Object.fromEntries(reply.headers))
      res.end(Buffer.from(await reply.arrayBuffer()))
    }catch(error){errors.push(error);res.writeHead(500);res.end()}
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  origin='http://127.0.0.1:'+server.address().port
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.NEKO_CHROME})
    const capture=async(page,name)=>{
      if(process.env.NEKO_CAPTURE)await page.screenshot({path:path.join(process.env.NEKO_CAPTURE,name+'.png'),fullPage:true,caret:'initial'})
    }
    const open=async(extra={})=>{
      const p=await browser.newPage({locale:'es-CO',viewport:{width:1120,height:720},reducedMotion:'reduce',...extra})
      p.setDefaultTimeout(5000)
      p.on('pageerror',e=>errors.push(e.message))
      p.on('console',msg=>{if(msg.type()==='error'&&/content security/i.test(msg.text()))errors.push(msg.text())})
      return p
    }
    const phone=await open({viewport:{width:375,height:730},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'})
    await phone.goto(origin+'/alerts/')
    await phone.waitForSelector('#install')
    assert(!await phone.isVisible('#enable'))
    await capture(phone,'install')
    await phone.close()

    const p=await open()
    await p.addInitScript(()=>{
      globalThis.requests=0
      Object.defineProperty(Notification,'permission',{get:()=>localStorage.testPermission||'default'})
      const subscription={endpoint:'https://service.invalid/push',unsubscribe:async()=>{delete localStorage.testActive;return true}}
      PushManager.prototype.getSubscription=async()=>localStorage.testActive?subscription:null
      PushManager.prototype.subscribe=async options=>{
        requests++
        if(!navigator.userActivation.isActive||!options.userVisibleOnly||options.applicationServerKey.length!==65)throw Error('No user action')
        localStorage.testActive='yes'
        localStorage.testPermission='granted'
        return subscription
      }
    })
    await p.goto(origin+'/alerts/')
    await p.waitForSelector('#pair')
    assert.equal(await p.evaluate(()=>requests),0)
    await capture(p,'pair')
    for(const [width,height] of [[320,568],[390,844],[568,320],[768,1024],[1280,800]]){
      await p.setViewportSize({width,height})
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow '+width)
      if(width===390)await capture(p,'phone')
    }
    await p.fill('#code','abc')
    await p.click('#enable')
    await p.waitForSelector('[aria-invalid=true]')
    assert.equal(subscribes,0)
    await p.fill('#code','AAAA AAAA AAAA')
    await p.click('#enable')
    await p.waitForSelector('[aria-invalid=true]')
    assert.equal(subscribes,1)
    const link=async()=>{
      await p.fill('#code','abcd-efg2 3456')
      await p.click('#enable')
      await p.waitForSelector('#linked')
      assert(active)
      assert(await p.locator('#expiry').innerText())
      assert(!p.url().includes(tokens.at(-1)))
    }
    await link()
    await p.click('#test')
    await p.getByText('Prueba enviada.',{exact:false}).waitFor()
    await capture(p,'paired')
    await p.reload()
    await p.waitForSelector('#linked')
    await p.click('#language')
    await p.getByText('Send a test alert').waitFor()
    await p.waitForFunction(async()=>await (await caches.match("/alerts/language"))?.text()==="en")
    const worker=p.context().serviceWorkers()[0]
    assert.equal(worker.url(),origin+'/alerts/sw.js')
    // Dispatch to the installed listener and inspect its delivery calls,
    // keeping tests out of the machine's Notification Center.
    const messages=await worker.evaluate(async()=>{
      const shown=[]
      self.registration.showNotification=async(title,options)=>shown.push({title,options})
      for(const type of ['invite','test']){
        let done
        const event=new PushEvent('push',{data:JSON.stringify({type,name:'Private Identity'})})
        event.waitUntil=promise=>{done=promise}
        dispatchEvent(event)
        await done
      }
      return shown
    })
    assert.equal(messages.length,2)
    assert(!JSON.stringify(messages).includes('Private Identity'))
    assert.match(messages[0].options.body,/invited/)
    assert.match(messages[1].options.body,/working/)
    const destinations=await worker.evaluate(async()=>{
      const urls=[]
      self.clients.openWindow=async url=>urls.push(url)
      for(const existing of [false,true]){
        self.clients.matchAll=async()=>existing?[{url:self.registration.scope,
          navigate:async url=>({focus:()=>urls.push(url)})}]:[]
        let done
        const event=new Event('notificationclick')
        event.notification={data:{test:false},close(){}}
        event.waitUntil=promise=>{done=promise}
        dispatchEvent(event)
        await done
      }
      return urls
    })
    assert.deepEqual(destinations,[origin+'/alerts/?open=1',origin+'/alerts/?open=1'])
    active=false
    await p.click('#test')
    await p.waitForSelector('#pair')
    await p.getByText('This device is unlinked.',{exact:false}).waitFor()
    await link()
    await p.click('#disable')
    await p.waitForSelector('#pair')
    assert(!active)
    assert.equal(await p.evaluate(()=>localStorage.getItem('neko.alerts.device')),null)
    await p.goto(origin+'/alerts/?open=1')
    await p.waitForSelector('#open')
    assert.equal(await p.locator('#open a').getAttribute('href'),'neko-pocket://activity')
    await capture(p,'invitation')
    await p.evaluate(()=>localStorage.testPermission='denied')
    await p.click('#manage')
    await p.waitForSelector('#retry')
    assert(!await p.isVisible('#enable'))
    if(process.env.NEKO_WEBKIT){
      await browser.close()
      browser=await webkit.launch({executablePath:process.env.NEKO_WEBKIT})
      const device=await open({viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',isMobile:true,hasTouch:true})
      await device.goto(origin+'/alerts/')
      await device.waitForSelector('#install')
      // Playwright injects an inline style to capture WebKit, which violates the page CSP.
      await device.tap('#language')
      await device.getByText('Add Neko Duo to your Home Screen').waitFor()
      await device.goto(origin+'/alerts/?open=1')
      await device.waitForSelector('#open')
      assert.equal(await device.locator('#open a').getAttribute('href'),'neko-pocket://activity')
      assert(await device.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    }
    assert.deepEqual(errors,[])
    console.log('Passed setup, iPhone instructions, consent, code validation, enrollment, test and invite notifications, language, revocation, unsubscribe, deep link, permissions and responsive layouts')
  }finally{
    await browser?.close()
    server.close()
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
