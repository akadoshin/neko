'use strict'
// Intercept every request. This test never loads a remote tag or writes to an analytics property.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const web=path.resolve(process.argv[2]||path.join(__dirname,'../../Web'))
const origin='https://site.example', measurementId='G-12345ABCDE'
const id='ga-disable-'+measurementId
async function test(browser,engine){
  const context=await browser.newContext({viewport:{width:1280,height:800},locale:'en-US',serviceWorkers:'block',reducedMotion:'reduce'})
  let tagRequests=0,config={website:origin,measurementId,repository:'https://github.com/example/test'}
  const errors=[],external=[]
  await context.route('**/*',route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.origin===origin){
      if(url.pathname==='/config.js')return route.fulfill({contentType:'text/javascript',body:'window.NEKO_SITE='+JSON.stringify(config)})
      const file=path.join(web,url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname)
      if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file})
      return route.fulfill({status:404})
    }
    if(url.href==='https://www.googletagmanager.com/gtag/js?id='+measurementId){
      tagRequests++
      if(request.headers().referer)errors.push('Google tag received referrer')
      return route.fulfill({contentType:'text/javascript',body:''})
    }
    external.push(url.hostname)
    return route.abort()
  })
  context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)))
  const page=await context.newPage()
  page.setDefaultTimeout(4800)
  const actions=async()=>page.evaluate(()=>Array.from(window.dataLayer||[],a=>Array.from(a)))
  const events=async()=>(await actions()).filter(([type])=>type==='event')
  const prompt=page.locator('.metrics')
  const allow=page.locator('[data-analytics=allow]')
  const deny=page.locator('[data-analytics=deny]')
  const settings=page.locator('[data-privacy]')
  const waitForPage=p=>p.waitForFunction(()=>window.dataLayer?.some(a=>a[1]==='page_view'))
  const address=origin+'/?lang=es&via=yt-duo&user=private-query#private-fragment'
  await page.goto(address,{referer:'https://private-referrer.example/private'})
  assert.equal(await allow.innerText(),'Aceptar')
  await page.locator('[data-lang=en]').click()
  await page.waitForFunction(()=>document.querySelector('[data-analytics=allow]')?.innerText==='Accept')
  await page.locator('.tabs button').first().click()
  await deny.click()
  await page.reload()
  assert(await prompt.isHidden())
  assert.equal(tagRequests,0)
  assert.deepEqual(await actions(),[])
  await page.setViewportSize({width:320,height:568})
  await settings.click()
  assert(await prompt.isVisible())
  assert(await prompt.evaluate(el=>el.scrollWidth<=el.clientWidth))
  await allow.click()
  await waitForPage(page)
  assert.equal(tagRequests,1)
  const commands=await actions()
  assert.equal(commands[0][0],'consent')
  assert.equal(commands[0][2].analytics_storage,'denied')
  assert.equal(commands[0][2].ad_user_data,'denied')
  assert.equal(commands.find(a=>a[1]==='update')[2].analytics_storage,'granted')
  const params=commands.find(a=>a[0]==='config')[2]
  assert.equal(params.allow_google_signals,false)
  assert.equal(params.allow_ad_personalization_signals,false)
  assert.equal(params.send_page_view,false)
  assert.equal(params.cookie_domain,'none')
  assert.equal(params.cookie_prefix,'neko')
  assert(commands.findIndex(a=>a[0]==='config')<commands.findIndex(a=>a[0]==='js'),
    'A stream with automatic initialization must receive privacy settings before the js event')
  assert.equal(params.page_referrer,'')
  assert.equal(params.campaign_source,'youtube')
  assert.equal(params.campaign_medium,'social')
  assert.equal(params.campaign_name,'neko_launch')
  assert.equal(params.campaign_content,'duo')
  assert.deepEqual((await events()).map(a=>a[1]),['page_view'])
  await page.evaluate(()=>{
    document.addEventListener('click',e=>e.preventDefault(),{capture:true})
    for(const query of ['#quick','.tabs button','.preview','.mac-guide-link','#repo','.cup-link','#community-link']){
      document.querySelector(query).dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}))
    }
  })
  const log=await events()
  assert.deepEqual(log.map(a=>a[1]),['page_view','download_click','gallery_open','install_guide_open','repository_click','support_click'])
  assert.equal(log[1][2].download_type,'mac')
  for(const [,name,fields] of log){
    assert.equal(fields.campaign_source,'youtube',name)
    assert.equal(fields.campaign_content,'duo',name)
  }
  assert.equal(log[1][2].page_location,origin+'/en/')
  assert(!/private-|\.zip|\?|#|github/.test(JSON.stringify(await actions())))
  await page.evaluate(()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close()))
  const second=await context.newPage()
  await second.goto(origin+'/proyecto.html?lang=es')
  await waitForPage(second)
  assert.equal(await second.evaluate(()=>window.dataLayer.find(a=>a[1]==='page_view')[2].page_location),origin+'/proyecto')
  assert.equal(await second.evaluate(()=>window.dataLayer.find(a=>a[1]==='page_view')[2].campaign_name),undefined)
  await page.evaluate(()=>{document.cookie='neko_ga=1;path=/';document.cookie='neko_ga_12345ABCDE=2;path=/';document.cookie='other=3;path=/'})
  await settings.click()
  await deny.click()
  await second.waitForFunction(k=>window[k]===true,id)
  assert.equal(await page.evaluate(()=>document.cookie),'other=3')
  await page.locator('.tabs button').first().click()
  assert.deepEqual(await events(),log)
  await settings.click()
  await allow.click()
  assert.equal(tagRequests,2)
  assert.deepEqual(await events(),log)
  for(const [signal,value] of [['globalPrivacyControl',true],['doNotTrack','1']]){
    const guarded=await context.newPage()
    await guarded.addInitScript(([key,value])=>Object.defineProperty(navigator,key,{value}),[signal,value])
    await guarded.goto(address)
    await guarded.locator('[data-privacy]').click()
    assert(await guarded.locator('[data-analytics=allow]').isHidden())
    await guarded.close()
  }
  for(const invalid of [{measurementId:'invalid'},{website:'https://unrelated.example'}]){
    config={website:origin,measurementId,...invalid}
    await page.goto(address)
    assert(await settings.isHidden())
  }
  assert.equal(tagRequests,2)
  config={website:origin,measurementId}
  for(const [query,source,medium,topic] of [
    ['via=tt-mika','tiktok','social','mika'],['via=ig-sync','instagram','social','sync'],
    ['via=ig-profile','instagram','social','profile'],
    ['via=ig-profile&utm_source=ig&utm_medium=social&utm_content=link_in_bio&fbclid=private-click','instagram','social','profile'],
    ['utm_medium=social&utm_content=link_in_bio&via=ig-profile&utm_source=ig','instagram','social','profile'],
    ['via=ig-profile&utm_source=ig&utm_medium=social&utm_content=link_in_bio&utm_campaign=private-campaign'],
    ['via=ig-profile&utm_source=ig&utm_medium=social&utm_content=link_in_bio&utm_source=ig'],
    ['via=ig-profile&utm_source=ig&utm_medium=social&utm_content=private-bio'],
    ['via=yt-profile&utm_source=ig&utm_medium=social&utm_content=link_in_bio'],
    ['via=ig-profile&utm_source=ig&utm_content=link_in_bio'],
    ['via=dev-source','devto','referral','source'],['via=community-profile','community','referral','profile'],
    ['via=yt-duo&via=ig-sync'],['via=tt-mika&utm_source=private-data'],
    ['via=private-duo'],['via=ig-private'],['via=constructor-duo'],['via=gh-source%0A']
  ]){
    await page.goto(origin+'/?'+query)
    await waitForPage(page)
    const [[,,fields]]=await events()
    assert.equal(fields.campaign_source,source,query)
    assert.equal(fields.campaign_medium,medium,query)
    assert.equal(fields.campaign_content,topic,query)
    assert.equal(fields.campaign_name,source?'neko_launch':undefined,query)
    assert(!/private-|via=|utm_|link_in_bio|fbclid|[?#]/.test(JSON.stringify(await actions())))
  }
  const beforeFriend=tagRequests
  await page.goto(origin+'/?via=yt-duo#friend/PRIVATE123')
  assert.equal(tagRequests,beforeFriend)
  assert.deepEqual(await actions(),[])
  assert.deepEqual(external,[])
  assert.deepEqual(errors,[])
  await context.close()
  console.log(engine,'PASS • opt-in, safe events, revocation across tabs, GPC, DNT and host restriction')
}
async function main(){
  for(const engine of (process.env.ENGINES||'chrome,webkit').split(',')){
    const browser=engine==='chrome'?await chromium.launch({channel:process.env.CHROMIUM_CHANNEL}):await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE})
    try{await test(browser,engine)}finally{await browser.close()}
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
