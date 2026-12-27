'use strict'
// Browser integration for the public funding controls. No live checkout or analytics requests.
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright-core')
const fs=require('node:fs')
const path=require('node:path')
const web=path.resolve(process.argv[2]||'Web')
const origin='https://site.example'
const repository='https://github.com/example/neko'
const sponsor='https://github.com/sponsors/example'
const oneOff=sponsor+'?frequency=one-time'

async function check(browser,engine){
  const context=await browser.newContext({viewport:{width:1280,height:840},reducedMotion:'reduce',serviceWorkers:'block'})
  const errors=[]
  let data,manual='',probes=0
  await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin){
      errors.push('unexpected external request')
      return route.abort()
    }
    if(url.pathname==='/config.js')return route.fulfill({contentType:'text/javascript',
      body:'window.NEKO_SITE='+JSON.stringify({website:origin,repository,coffee:manual})})
    if(url.pathname==='/apoyo.json'){
      probes++
      return route.fulfill({json:{coffee:data}})
    }
    const file=path.join(web,url.pathname==='/'?'index.html':url.pathname)
    return fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404})
  })
  try{
    const page=await context.newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror',err=>errors.push(err.message))
    const give=page.locator('#give')
    const star=page.locator('#community-link')
    for(const [input,expected,custom] of [
      [null,null],['https://github.com/sponsors/other',null],[sponsor+'?redirect=other',null],
      [sponsor,sponsor],[oneOff,oneOff],[null,'https://checkout.example/link','https://checkout.example/link']
    ]){
      data=input
      manual=custom||''
      const before=probes
      await page.goto(origin+'/?lang=es&case='+before+'#apoya')
      await page.evaluate(()=>document.fonts.ready)
      const action=expected?give:star
      await action.waitFor()
      assert.equal(probes,before+(custom?0:1))
      assert.equal(await action.getAttribute('href'),expected||repository)
      assert.equal(await action.getAttribute('rel'),'noopener noreferrer')
      assert.equal(await action.getAttribute('target'),'_blank')
      assert(await (expected?star:give).isHidden())
      assert.equal(await page.locator('#support-host').isVisible(),!!expected)
      if(expected)assert.equal(await page.locator('#support-host bdi').textContent(),custom?'checkout.example':'GitHub Sponsors')
      for(const [lang,width] of [['es',1280],['en',390],['es',320]]){
        await page.setViewportSize({width,height:780})
        await page.locator('.language [data-lang="'+lang+'"]').click()
        assert.equal(await action.getAttribute('href'),expected||repository)
        const label=expected?(lang==='en'?'Buy me a coffee':'Invítame un café'):(lang==='en'?'Star on GitHub':'Dar una estrella')
        assert.equal((await action.innerText()).trim(),label)
        assert(await page.locator('.coffee-copy').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      }
    }
    assert.deepEqual(errors,[])
    console.log(engine,'PASS • bilingual contribution controls, blocked links, public sponsor and standalone checkout')
  }finally{await context.close()}
}

;(async()=>{
  for(const engine of ['chrome','webkit']){
    const browser=engine==='chrome'?await chromium.launch({channel:process.env.CHROMIUM_CHANNEL}):await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE})
    try{await check(browser,engine)}finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1})
