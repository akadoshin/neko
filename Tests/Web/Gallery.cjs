'use strict'
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright-core')
const root=new URL(process.argv[2])
const keys=['home','explore','mika','together','downloads','player','journal','saga','profiles','settings']
const devices=['mac','iphone']
const languages=['es','en']
const count=n=>String(n).padStart(2,'0')
const entry=new URL('?lang=es&view=profiles&device=mac#galeria',root)

async function test(browser,engine){
  const page=await browser.newPage({viewport:{width:1280,height:840},locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'})
  page.setDefaultTimeout(6000)
  const errors=[],sources=new Set()
  page.on('pageerror',e=>errors.push(e.message))
  const tabs=page.locator('.tabs button[data-show]')
  const device=d=>page.locator('.devices [data-device="'+d+'"]')
  const preview=page.locator('.preview'),viewer=page.locator('#viewer')
  const step=(scope,n)=>page.locator(scope+' [data-step="'+n+'"]').click()

  async function picture(locator,lang,d,i){
    await locator.waitFor({state:'visible'})
    const {src,alt,width,height}=await locator.evaluate(async img=>{
      await img.decode()
      return {src:img.currentSrc,alt:img.alt.trim(),width:img.naturalWidth,height:img.naturalHeight}
    })
    const file=lang+'/'+(d==='iphone'?'ios-':'')+keys[i]+'.webp'
    const url=new URL(src)
    assert.equal(url.origin,root.origin)
    const edition=keys[i]==='mika'?'10.17.0':['together','player'].includes(keys[i])?'10.22.1':['home','profiles'].includes(keys[i])?'10.16.0':'10.9.3'
    const directory='/assets/screens/'+edition+'/'
    assert.equal(url.pathname,directory+file)
    assert(alt,'Missing alt text for '+file)
    assert(width>0&&height>0,'Missing image dimensions for '+file)
    sources.add(url.pathname)
    return src
  }
  async function check(lang,d,i,open=false){
    assert.equal(await page.locator('html').getAttribute('lang'),lang==='es'?'es-CO':'en')
    assert.equal(await page.locator('[data-lang][aria-pressed=true]').getAttribute('data-lang'),lang)
    assert.equal(await page.locator('.devices [aria-pressed=true]').getAttribute('data-device'),d)
    assert.equal(await page.locator('.tabs [aria-pressed=true]').getAttribute('data-show'),String(i))
    const counter=count(i+1)+' / '+count(keys.length)
    assert.equal((await page.locator('#galeria .counter').textContent()).trim(),counter)
    const src=await picture(preview.locator('img:visible'),lang,d,i)
    if(open){
      assert.equal((await viewer.locator('.counter').textContent()).trim(),counter)
      assert.equal(await picture(viewer.locator('#large'),lang,d,i),src)
      assert(await viewer.evaluate(el=>el.contains(document.activeElement)),'Focus left the viewer')
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal document overflow')
  }

  await page.goto(entry.href,{waitUntil:'domcontentloaded',timeout:30000})
  await preview.scrollIntoViewIfNeeded()
  assert.equal(await preview.getAttribute('aria-haspopup'),'dialog')
  assert.deepEqual(await tabs.evaluateAll(nodes=>nodes.map(n=>n.dataset.show)),keys.map((_,i)=>String(i)))
  const profiles=keys.indexOf('profiles')
  await check('es','mac',profiles)
  await step('#galeria',1)
  await check('es','mac',profiles+1)
  await step('#galeria',-1)
  for(const lang of languages){
    if(lang==='en'){
      const caption=await page.locator('#caption-text').innerText()
      await page.locator('[data-lang=en]').click()
      await check(lang,'mac',profiles)
      assert.notEqual(await page.locator('#caption-text').innerText(),caption,'Caption did not change language')
      await page.setViewportSize({width:390,height:844})
    }
    for(const d of devices){
      await device(d).click()
      for(const [i,key] of keys.entries()){
        await tabs.nth(i).click()
        await check(lang,d,i)
        assert((await preview.getAttribute('aria-label'))?.trim(),'Missing preview name for '+key)
      }
    }
    await preview.press('Enter')
    await viewer.waitFor({state:'visible'})
    await check(lang,'iphone',keys.length-1,true)
    await page.keyboard.press('ArrowRight')
    await check(lang,'iphone',0,true)
    await viewer.locator('.device').press('Enter')
    await check(lang,'mac',0,true)
    const inspect=viewer.locator('#inspect')
    await inspect.click()
    assert.equal(await inspect.getAttribute('aria-pressed'),'true')
    assert(await viewer.locator('.frame').evaluate(el=>el.scrollWidth>el.clientWidth))
    await page.keyboard.press('ArrowRight')
    await check(lang,'mac',0,true)
    await inspect.click()
    assert.equal(await inspect.getAttribute('aria-pressed'),'false')
    await page.keyboard.press('ArrowLeft')
    await check(lang,'mac',keys.length-1,true)
    await step('#viewer',-1)
    await check(lang,'mac',profiles,true)
    await page.keyboard.press('Escape')
    await viewer.waitFor({state:'hidden'})
    await page.waitForFunction(()=>document.activeElement===document.querySelector('.preview'))
    await check(lang,'mac',profiles)
  }
  assert.equal(sources.size,keys.length*devices.length*languages.length)
  assert.deepEqual(errors,[])
  console.log(engine,'PASS',sources.size,'localized screenshots, deep link, controls, keyboard and focus')
}
async function main(){
  for(const engine of (process.env.ENGINES||'chrome,webkit').split(',')){
    const browser=engine==='chrome'?await chromium.launch({channel:process.env.CHROMIUM_CHANNEL}):await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE})
    try{await test(browser,engine)}finally{await browser.close()}
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
