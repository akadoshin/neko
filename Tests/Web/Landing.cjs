'use strict'
// Exercise the source archive or the localized public build without external traffic.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const web=path.resolve(process.argv[2]||path.join(__dirname,'../../Web'))
const origin='https://neko.example'
const published=fs.existsSync(path.join(web,'en/index.html'))
const sizes=[[320,568],[390,844],[768,1024],[1280,800]]
const phone='Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'

// Rotated art, train tracks and decorative ink can intentionally overlap. Group only
// adjacent controls and content that must remain independently readable.
async function layout(page){
  const errors=await page.evaluate(()=>{
    const bad=[]
    if(document.documentElement.scrollWidth>innerWidth+1)bad.push('Horizontal page overflow')
    const label=el=>el.id||el.dataset.sticker||el.textContent.trim().slice(0,25)
    for(const group of [
      '#header .logo,#header .language,#header .cup-link,#header .menu,#links a',
      '#quick,#choose,.watch,#shift,.continue,.hero .meta,.hero .mac-guide-link',
      '.strip a','.tabs button','.devices button,.zoom','.caption,.preview,.gallery .stepper',
      '#mika-title,#mk-intro,.mk-picker button,.mk-portrait,.mk-prompt,.mk-reply',
      '.concert a,.sticker-stage','.break-art,.break-scene,.break-choices button,.sleep-note','.pocket-tour img,.pocket-tour h2,.pocket-tour a','#mac,#iphone','#mac a','.source-info a','#give,#share,#community-link'
    ]){
      const items=[]
      for(const el of document.querySelectorAll(group)){
        const rect=el.getBoundingClientRect()
        if(!rect.width||!rect.height||getComputedStyle(el).visibility==='hidden')continue
        if(rect.left<-1||rect.right>innerWidth+1)bad.push(label(el)+' outside screen')
        for(const [prev,box] of items){
          if(Math.min(rect.right,box.right)-Math.max(rect.left,box.left)>2&&
             Math.min(rect.bottom,box.bottom)-Math.max(rect.top,box.top)>2)
            bad.push(label(prev)+' overlaps '+label(el))
        }
        items.push([el,rect])
      }
    }
    return bad
  })
  assert.deepEqual(errors,[])
}

// A menu item hidden under the sticky header still reports as visible to Playwright.
async function reachable(panel){
  for(const link of await panel.locator('a').all()){
    await link.scrollIntoViewIfNeeded()
    assert(await link.evaluate(a=>{
      const r=a.getBoundingClientRect()
      return a.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
    }),'Obscured menu link '+await link.innerText())
  }
}

async function mika(page,lang,width){
  await page.locator('.strip a[href="#mika"]').click()
  await page.waitForFunction(()=>location.hash==='#mika')
  assert.equal(await page.locator('#mika-title span').textContent(),lang==='es'?'Pregúntale a':'Ask')
  const topics=page.locator('.mk-picker button')
  const scene=page.locator('.mk-scene[aria-hidden=false]')
  const roles=['identify','recommend','compare','recap']
  assert.equal(await topics.count(),roles.length)
  const height=await page.locator('#mika').evaluate(el=>el.offsetHeight)
  for(const [i,role] of roles.entries()){
    await topics.nth(i).press('Enter')
    assert.equal(await page.locator('.mk-picker [aria-pressed=true]').count(),1)
    assert.equal(await topics.nth(i).getAttribute('aria-pressed'),'true')
    assert.equal(await scene.getAttribute('id'),'mk-'+role)
    assert.equal(await page.locator('.mk-scene:visible').count(),1)
    assert.equal(await page.locator('#mika').evaluate(el=>el.offsetHeight),height)
    assert(await scene.evaluate((el,english)=>{
      const strings=el.querySelectorAll('.mk-prompt,.mk-reply p,.mk-reply a')
      const parts=Array.from(el.querySelectorAll('.mk-portrait use'))
      return strings.length===3&&Array.from(strings).every(p=>(p.textContent.trim()===p.dataset.en)===english)
        &&parts.length>3&&parts.every(part=>part.getBBox().width>0)
    },lang==='en'),'Missing translation or empty illustration for '+role)
    assert.equal(await scene.locator('a').getAttribute('data-show'),role==='recap'?'7':'2')
    await layout(page)
  }
  await scene.locator('a').click()
  await page.waitForFunction(()=>location.hash==='#galeria'&&document.querySelector('.preview').dataset.scene==='7')
  await page.locator('.preview img').evaluate(img=>img.decode())
  if(width===390){
    await page.emulateMedia({reducedMotion:'no-preference'})
    await topics.first().tap()
    await page.waitForFunction(()=>document.querySelector('#mika .nv-lens').getAnimations().some(a=>a.animationName==='mikaLoupe'))
    await page.emulateMedia({reducedMotion:'reduce'})
    assert.equal(await scene.evaluate(el=>el.getAnimations({subtree:true}).length),0)
    await scene.locator('a').click()
    assert.equal(await page.locator('.preview').getAttribute('data-scene'),'2')
    await page.locator('.preview img').evaluate(img=>img.decode())
  }
}

async function test(browser,engine,width,height,lang){
  const mobile=width<=390
  const context=await browser.newContext({viewport:{width,height},locale:'es-CO',serviceWorkers:'block',
    reducedMotion:'reduce',...(mobile?{userAgent:phone,hasTouch:true}:{})})
  const errors=[]
  await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin){errors.push(url.hostname);return route.abort()}
    if(url.protocol==='blob:')return route.continue()
    if(url.pathname==='/apoyo.json')return route.fulfill({json:{}})
    const file=path.join(web,url.pathname,url.pathname.endsWith('/')?'index.html':'')
    if(!fs.existsSync(file)){errors.push(url.pathname);return route.fulfill({status:404})}
    return route.fulfill({path:file})
  })
  const page=await context.newPage()
  page.setDefaultTimeout(5500)
  page.on('pageerror',e=>errors.push(e.message))
  const el=selector=>page.locator(selector)
  const pressed=selector=>el(selector).getAttribute('aria-pressed')
  const focused=selector=>el(selector).evaluate(e=>e===document.activeElement)
  const quiet=async()=>{
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).scrollBehavior),'auto')
    assert.deepEqual(await page.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').map(a=>a.animationName||'script')),[])
  }
  try{
    await page.goto(origin+(published?(lang==='es'?'/':'/en/'):'/?lang='+lang))
    await page.evaluate(()=>document.fonts.ready)
    assert.equal(await pressed('[data-lang='+lang+']'),'true')
    assert.equal(await el('#quick').getAttribute('href')==='#iphone',mobile)
    await layout(page)
    const title=await el('#lema').innerText()
    await el('#shift').press('Enter')
    await el('.art .night.ready').waitFor({state:'attached'})
    assert.equal(await pressed('#shift'),'true')
    await quiet()
    const other=lang==='es'?'en':'es'
    await el('[data-lang='+other+']').press('Enter')
    assert.notEqual(await el('#lema').innerText(),title)
    assert.equal(await pressed('#shift'),'true')
    await el('[data-lang='+lang+']').press('Enter')
    assert.equal(await el('#lema').innerText(),title)
    await el('#shift').click()
    assert.equal(await pressed('#shift'),'false')
    if(width===320)await page.setViewportSize({width:height,height:width})
    await el('#choose').evaluate(button=>button.scrollIntoView({block:'center'}))
    await el('#choose').press('Enter')
    await el('#options').waitFor()
    assert.equal(await el('#choose').getAttribute('aria-expanded'),'true')
    assert(await el('#options [href="#iphone"]').isVisible())
    assert(await focused('#options a:first-child'))
    assert(await el('#options').evaluate(menu=>{
      const r=menu.getBoundingClientRect()
      return r.top>=document.querySelector('#header').getBoundingClientRect().bottom-1 &&
        r.bottom<=innerHeight+1 && r.left>=-1 && r.right<=innerWidth+1 &&
        (menu.scrollHeight<=menu.clientHeight+1||['auto','scroll'].includes(getComputedStyle(menu).overflowY))
    }),'Download options clipped or unreachable')
    await reachable(el('#options'))
    await page.keyboard.press('Escape')
    assert(await el('#options').isHidden())
    assert(await focused('#choose'))
    if(width===320)await page.setViewportSize({width,height})
    const menu=el('.menu')
    if(await menu.isVisible()){
      await menu.press('Enter')
      await el('#links').waitFor()
      assert(await page.evaluate(()=>document.activeElement.closest('#links')!==null),'Mobile links skipped on keyboard open')
      await reachable(el('#links'))
      await page.keyboard.press('Escape')
      assert(await focused('.menu'))
      assert(await el('#links').isHidden())
      await menu.click()
    }
    await el('#links [href="#funciones"]').click()
    await page.waitForFunction(()=>location.hash==='#funciones'&&document.querySelector('#links [href="#funciones"]').hasAttribute('aria-current'))
    if(await menu.isVisible())assert(await el('#links').isHidden())
    await mika(page,lang,width)
    await quiet()
    await el('a[href="#juntos"]').first().click()
    await page.waitForFunction(()=>location.hash==='#juntos')
    const stickers=el('[data-sticker]'),bubble=el('#burst .shout img'),particles=el('#burst .pop')
    assert(await stickers.count()>=2)
    assert(await bubble.isHidden())
    for(const button of await stickers.all()){
      assert(await button.getAttribute('aria-label'))
      await button.click()
      assert.equal(await button.getAttribute('aria-pressed'),'true')
      assert.equal(await el('[data-sticker][aria-pressed=true]').count(),1)
      assert(await bubble.isVisible())
      await bubble.evaluate(img=>img.decode())
      assert.equal(await bubble.evaluate(img=>img.src),await button.locator('img').evaluate(img=>img.src))
      assert.equal(await particles.count(),0)
      await quiet()
    }
    await layout(page)
    if(width===390&&lang==='en'){
      // Enabling motion should add transient effects without losing the persistent choice.
      await page.emulateMedia({reducedMotion:'no-preference'})
      await stickers.first().click()
      await particles.first().waitFor({state:'attached'})
      assert(await el('#burst').evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.playState==='running')))
      await particles.first().waitFor({state:'detached'})
      assert(await bubble.isVisible())
      await stickers.last().click()
      await particles.first().waitFor({state:'attached'})
      await page.emulateMedia({reducedMotion:'reduce'})
      await particles.first().waitFor({state:'detached'})
      await quiet()
      assert(await bubble.isVisible())
    }
    const options=el('.break-choices button')
    assert.equal(await options.first().innerText(),lang==='es'?'Pausar y avisar':'Pause and notify')
    for(const [action,state] of [[0,'paused'],[1,'waiting'],[0,'start'],[1,'playing'],[0,'returned'],[0,'start'],[0,'paused'],[0,'resumed']]){
      await options.nth(action).click()
      assert.equal(await el('.intermission').getAttribute('data-step'),state)
      assert.equal(await el('.break-art img:visible').count(),1)
      assert.equal(await options.last().isVisible(),['paused','start'].includes(state))
      await layout(page)
    }
    await el('#bolsillo a').click()
    assert.equal(await el('.preview').getAttribute('data-scene'),'5')
    assert.equal(await el('#caption-title').innerText(),lang==='es'?'Bolsillo de Neko':'Neko Pocket')
    for(const view of ['tv','mac','phone']){
      const option=page.locator('.handoff-options [data-scene="'+view+'"]')
      await option.click()
      assert.equal(await option.getAttribute('aria-pressed'),'true')
      assert.equal(await page.locator('.handoff-art').getAttribute('data-device'),view)
      assert.equal(await page.locator('.handoff-options [aria-pressed=true]').count(),1)
      assert(await page.locator('#scene-'+view).isVisible())
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    }
    assert.deepEqual(errors,[])
    console.log(engine,width,lang,'PASS layout, language, scenes, menus, Mika, anchors and reduced-motion reactions')
  }catch(error){
    error.message=engine+' '+width+' '+lang+': '+error.message
    throw error
  }finally{await context.close()}
}
async function main(){
  for(const engine of (process.env.ENGINES||'chrome,webkit').split(',')){
    const browser=engine==='chrome'?await chromium.launch({channel:process.env.CHROMIUM_CHANNEL,executablePath:process.env.CHROMIUM_EXECUTABLE}):
      await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE})
    try{
      for(const [width,height] of sizes)for(const lang of ['es','en'])await test(browser,engine,width,height,lang)
    }finally{await browser.close()}
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
