'use strict'
const assert = require('node:assert/strict')
const {chromium,webkit,devices}=require('playwright-core')
const root=new URL(process.argv[2])
assert(['localhost','127.0.0.1'].includes(root.hostname)||root.origin==='https://neko.akadoshingames.co')
const source='https://neko.akadoshingames.co/updates/altstore.json'

async function test(browser,engine,phone,lang){
  const context=await browser.newContext({
    ...(phone?devices['iPhone 13']:{viewport:{width:1280,height:840}}),
    locale:lang==='en'?'es-CO':'en-US',reducedMotion:phone?'reduce':'no-preference',serviceWorkers:'block'
  })
  try {
    await context.route('**/*',r=>r.request().resourceType()!=='media'&&new URL(r.request().url()).origin===root.origin?r.continue():r.abort())
    const p=await context.newPage(),errors=[]
    p.on('pageerror',err=>{errors.push(err.message);console.error(err)})
    p.setDefaultTimeout(4500)
    const setup=p.locator('#phone-setup')
    const next=setup.locator('.setup-nav button').last(),back=setup.locator('.setup-nav button').first()
    const visit=async direct=>{
      const url=new URL(root)
      url.searchParams.set('lang',lang)
      if(direct)url.searchParams.set('setup','source')
      url.hash='iphone'
      await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:20000})
      await setup.locator('.setup-nav').waitFor()
      await p.evaluate(()=>document.fonts.ready)
    }
    const check=async(step,language=lang)=>{
      assert.equal(await setup.locator('[data-setup-step]:visible').count(),1)
      assert.equal(await setup.locator('output').textContent(),'0'+step+' / 03')
      assert.equal(await back.isDisabled(),step===1)
      assert.equal(await next.innerText(),step===3?(language==='en'?'Done':'Listo'):(language==='en'?'Next':'Siguiente'))
      const faults=await p.locator('#iphone').evaluate(el=>
        [el,...el.querySelectorAll('details,summary,section,button,p,code,h4,a,img')].filter(e=>{
          const rect=e.getBoundingClientRect()
          return rect.width && (rect.left < -1 || rect.right > innerWidth+1 || e.scrollWidth>e.clientWidth+2 && e.clientWidth>0)
        }).map(e=>[e.nodeName,e.className,e.scrollWidth,e.clientWidth]))
      assert.deepEqual(faults,[],language+' step '+step+' overflow')
      if(step!==2)return
      const qr=setup.locator('.setup-transfer img'),link=setup.locator('.setup-add')
      assert.equal(await qr.isVisible(),!phone)
      assert.equal(await link.isVisible(),phone)
      assert.equal(await setup.locator('code').textContent(),source)
      assert.equal(await link.getAttribute('href'),'altstore://source?url='+encodeURIComponent(source))
      if(!phone){
        await qr.scrollIntoViewIfNeeded()
        await qr.evaluate(img=>img.decode())
        assert((await qr.getAttribute('src')).endsWith('/setup-'+language+'.png'))
      }
    }
    await visit(false)
    await check(1)
    await setup.locator('.setup-skip').click()
    await check(2)
    await back.click()
    await check(1)
    await next.click()
    await check(2)
    await next.click()
    await check(3)
    await next.click()
    assert.equal(await setup.evaluate(el=>el.open),false)
    await setup.locator('summary').click()
    await check(1)
    if(phone)await p.setViewportSize({width:320,height:568})
    await visit(true)
    await check(2)
    const copy=setup.locator('.setup-address button')
    await copy.click()
    await setup.locator('.setup-address button',{hasText:lang==='en'?/Copied|Selected/:/Copiado|Seleccionado/}).waitFor()
    const other=lang==='en'?'es':'en'
    await p.locator('.language [data-lang="'+other+'"]').click()
    await check(2,other)
    await next.click()
    await check(3,other)
    await back.click()
    await back.click()
    await check(1,other)
    assert.deepEqual(errors,[])
    console.log(engine,phone?'iPhone':'desktop',lang,'PASS')
  } finally {await context.close()}
}

async function main(){
  for(const engine of (process.env.ENGINES||'chrome,webkit').split(',')){
    const browser=engine==='chrome'?await chromium.launch({channel:process.env.CHROMIUM_CHANNEL}):await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE})
    try{
      for(const lang of ['es','en'])for(const phone of [false,true])await test(browser,engine,phone,lang)
    }finally{await browser.close()}
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
