'use strict'
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const {chromium,webkit}=require('playwright-core')
const web=path.resolve(process.argv[2]||path.join(__dirname,'../../Web'))
const origin='https://neko.example'
const stable='ABCD2WX9Q4',legacy='D36BAD23'.repeat(4)
const out=process.env.NEKO_TEST_OUTPUT
async function test(browser,engine){
  const phone=engine==='webkit'
  const context=await browser.newContext({viewport:{width:1330,height:835},locale:'es-CO',serviceWorkers:'block',reducedMotion:'reduce',
    ...(phone?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'}:{})})
  const external=[],errors=[]
  await context.addInitScript(()=>{
    localStorage.setItem('neko.analytics.v1',JSON.stringify({allow:true,until:Date.now()+60000}))
    window.__open=value=>{window.customURL=value}
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.copied=value}}})
  })
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin){external.push(url.origin);return route.abort()}
    if(url.pathname==='/config.js')return route.fulfill({contentType:'text/javascript',body:
      "window.NEKO_SITE={website:location.origin,measurementId:'G-12345ABCDE'}"})
    const file=path.join(web,url.pathname==='/'?'index.html':url.pathname)
    if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404})
    // Never ask the OS to open a registered app from a browser test.
    if(url.pathname==='/neko.js')return route.fulfill({contentType:'text/javascript',
      body:fs.readFileSync(file,'utf8').replace('location.assign(','window.__open(')})
    return route.fulfill({path:file})
  })
  const page=await context.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(5000)
  const locator=id=>page.locator('#friend-'+id)
  const run=async(code,lang)=>{
    await page.goto(origin+'/?lang='+lang+'#friend/'+code)
    await page.locator('#friend').waitFor()
    assert.equal(new URL(page.url()).hash,'')
    // The public build canonicalizes ?lang before the legacy handoff.
    // Desktop Linux and explicit language choices in the offline archive stay on the web.
    const direct=await page.evaluate(()=>!!document.documentElement.dataset.siteLang&&/Macintosh|iPhone|iPad|iPod/.test(navigator.userAgent))
    const id=await locator('code').textContent()
    if(direct&&id)await page.waitForFunction(()=>!!window.customURL)
    assert.equal(await page.evaluate(()=>window.customURL),direct&&id?'neko-pocket://friend/'+id:undefined)
    assert.equal(await page.evaluate(()=>window.dataLayer),undefined)
    assert(await page.evaluate(()=>[...document.links].every(a=>!a.href.includes('/friend/'))))
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  const screenshot=async name=>{
    if(!out)return
    fs.mkdirSync(out,{recursive:true})
    await page.evaluate(()=>document.fonts.ready)
    await page.screenshot({path:path.join(out,engine+'-'+name+'.png')})
  }
  await run(stable,'es')
  assert.equal(await locator('open').innerText(),'Abrir Neko')
  await screenshot('desktop')
  await page.locator('[data-lang=en]').click()
  assert.equal(await locator('open').innerText(),'Open Neko')
  assert.equal(new URL(page.url()).hash,'')
  await locator('open').click()
  assert.equal(await page.evaluate(()=>window.customURL),'neko-pocket://friend/'+stable)
  await locator('copy').click()
  assert.equal(await page.evaluate(()=>window.copied),stable)
  assert.equal(await locator('get').getAttribute('href'),phone?'#iphone':'#descargas')
  await locator('get').click()
  if(phone)assert(await page.locator('#phone-setup').evaluate(el=>el.open))
  assert(!page.url().includes(stable))
  await locator('close').click()
  assert(await page.locator('#friend').isHidden())
  assert.equal(await locator('code').textContent(),'')
  assert(await page.locator('.hero .copy').isVisible())
  await page.goto(origin+'/#friend/'+stable)
  await locator('open').waitFor()
  if(phone)await page.waitForFunction(()=>window.customURL?.startsWith('neko-pocket://friend/'))
  await page.reload()
  await locator('open').waitFor()
  assert.equal(await locator('code').textContent(),stable)
  assert.equal(await page.evaluate(()=>window.customURL),undefined)
  assert.equal(await page.evaluate(()=>window.dataLayer),undefined)
  await locator('close').click()
  assert.equal(await page.evaluate(()=>history.state?.friend),undefined)
  assert(await page.locator('#friend').isHidden())
  await page.setViewportSize({width:390,height:844})
  await run(stable.toLowerCase(),'es')
  await screenshot('mobile')
  await page.setViewportSize({width:320,height:640})
  await run(legacy,'en')
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error('denied')}})
  await locator('copy').click()
  assert.equal(await page.evaluate(()=>getSelection().toString()),legacy)
  await screenshot('legacy')
  for(const invalid of ['bad','',stable+'/more',stable+'%2F','neko1-please-do-not-store','0000000000','ABCD-9119','A'.repeat(33)]){
    await run(invalid,'es')
    assert(await locator('open').isHidden())
    assert(await locator('copy').isHidden())
    assert.equal(await locator('code').textContent(),'')
  }
  await page.evaluate(value=>{location.hash='#friend/'+value},stable)
  await locator('open').waitFor()
  assert.equal(new URL(page.url()).hash,'')
  assert(!JSON.stringify(await context.storageState()).includes(stable))
  assert.deepEqual(external,[])
  assert.deepEqual(errors,[])
  await context.close()
  console.log(engine,'PASS friend handoff, ES/EN, invalid input, no third-party requests and clipboard fallback')
}
async function main(){
  for(const engine of (process.env.ENGINES||'chrome,webkit').split(',')){
    const browser=engine==='chrome'?await chromium.launch({channel:process.env.CHROMIUM_CHANNEL,executablePath:process.env.CHROMIUM_EXECUTABLE}):
      await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE})
    try{await test(browser,engine)}finally{await browser.close()}
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
