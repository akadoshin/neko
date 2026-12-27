'use strict'
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const {chromium,webkit}=require('playwright-core')
const root=new URL(process.argv[2])
const fixture=path.resolve(process.argv[3])
const run=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'neko-guide-'))
const version = /^Neko-(\d+\.\d+\.\d+)-Mac\.(zip|dmg)$/.exec(path.basename(fixture))?.[1]
assert(version,'Expected a versioned Mac release DMG or ZIP')
const zip=fixture.replace(/\.dmg$/,'.zip')
const dmg=fixture.replace(/\.zip$/,'.dmg')
const checksumList = fs.readFileSync(path.join(path.dirname(zip),'SHA256SUMS.txt'),'utf8')
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
for(const file of [zip,dmg])assert(checksumList.includes(sha256(file)+'  '+path.basename(file)),'Fixture must match release checksum')
assert(['localhost','127.0.0.1'].includes(root.hostname)||root.origin==='https://neko.akadoshingames.co','Unexpected test origin')
function tamper(file){
  const altered=path.join(run,path.basename(file))
  const bytes=fs.readFileSync(file)
  bytes[Math.floor(bytes.length/2)]^=1
  fs.writeFileSync(altered,bytes,{flag:'wx'})
  assert.notEqual(sha256(file),sha256(altered))
  return altered
}
const alteredZip=tamper(zip),alteredDmg=tamper(dmg)

async function test(b,engine,lang,sources){
  const ctx=await b.newContext({viewport:{width:1280,height:840}, locale:lang==='en'?'es-CO':'en-US',
    reducedMotion:lang==='en'?'reduce':'no-preference', serviceWorkers:'block',acceptDownloads:false})
  const p=await ctx.newPage()
  const tag=engine+'-'+lang
  const shot=label=>p.screenshot({path:path.join(run,tag+'-'+label+'.png'),animations:'disabled'})
  const requests=[],errors=[]
  let checking=false,screenName=''
  await ctx.route('**/*',route=>{
    const r=route.request()
    const url=new URL(r.url())
    const mediaProbe=r.method()==='HEAD'&&r.resourceType()==='media'
    if(checking || (r.method()!=='GET'&&!mediaProbe) || url.origin!==root.origin){
      requests.push([r.method(),url.origin,url.pathname,checking?'during verification':'outside verification'])
      return route.abort()
    }
    return route.continue()
  })
  p.on('pageerror',e=>errors.push(e.message))
  p.on('websocket',()=>errors.push('Unexpected web socket'))
  p.setDefaultTimeout(4200)
  const guide=p.locator('dialog#mac-guide')
  const button=step=>guide.locator('[data-go="'+step+'"]:visible').last()
  const screen=step=>guide.locator('[data-screen="'+step+'"]:visible').first()
  const picture=guide.locator('img#mg-shot')
  const video=guide.locator('video#mg-video')
  const toggle=guide.locator('#mg-video-toggle')
  const switchLanguage=()=>guide.locator('#mg-language').click()
  const other=lang==='en'?'es':'en'
  const steps=['install','move','launch','alert','settings','privacy','allow','confirm']
  const checkLanguage=async code=>{
    assert.equal(await p.locator('html').getAttribute('lang'),code==='en'?'en':'es-CO')
  }
  const checkPicture=async (step,code)=>{
    await picture.waitFor({state:'visible'})
    const src=await picture.evaluate(async img=>{await img.decode();return img.currentSrc})
    assert(src,step+' must have a decoded image')
    const key=code+'/'+step+(src.includes('-zip-')?'/zip':'')
    if(sources.has(key))assert.equal(src,sources.get(key),key+' changed its image')
    else{
      assert(![...sources.values()].includes(src),'Unexpected duplicate image for '+key+': '+src)
      sources.set(key,src)
    }
  }
  const checkStopped=async ()=>{
    await video.waitFor({state:'hidden'})
    assert(await video.evaluate(v=>v.paused),'Video is still playing in the background')
  }
  const wait=async (step,code=lang)=>{
    screenName=step
    await guide.waitFor({state:'visible'})
    await screen(step).waitFor({state:'visible'})
    assert.equal(await guide.evaluate(e=>e.open),true)
    await checkLanguage(code)
    await checkStopped()
    if(step==='verify'||steps.includes(step))await checkPicture(step,code)
    await p.evaluate(()=>document.fonts.ready)
    await p.waitForTimeout(180)
  }
  const enter=async hash=>{
    const u=new URL(root)
    u.searchParams.set('lang',lang)
    u.hash=hash
    await p.goto(u.href,{waitUntil:'networkidle',timeout:30000})
    await guide.waitFor({state:'visible'})
  }
  const advance=async step=>{
    await button(step).click()
    await wait(step)
  }
  const measure=async label=>{
    for(const [width,height] of [[1280,840],[390,844],[320,568]]){
      await p.setViewportSize({width,height})
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      const faults=await guide.evaluate(dialog=>{
        const faults=[]
        const marker=n=>n.tagName+'.'+n.className+' '+(n.dataset.screen||n.id||'')
        const rect=dialog.getBoundingClientRect()
        if(rect.left < -1 || rect.right > innerWidth + 1 || rect.top < -1 || rect.bottom > innerHeight + 1)
          faults.push('dialog outside viewport '+JSON.stringify(rect))
        for(const e of [document.documentElement,dialog,...dialog.querySelectorAll('[data-screen],button,a,summary,code,p,li,h2,h3,img,video')]){
          if(!e.clientWidth||e.clientWidth<5||!e.getClientRects().length)continue
          const style=getComputedStyle(e)
          if(e.scrollWidth>e.clientWidth+2 && !['hidden','auto','scroll','clip'].includes(style.overflowX))
            faults.push([marker(e),e.clientWidth,e.scrollWidth])
          if(e.matches('button,a,summary,img,video')){
            const r=e.getBoundingClientRect()
            if(r.left < -2 || r.right>innerWidth+2)faults.push([marker(e),'control outside screen',r.left,r.right])
          }
        }
        if(dialog.scrollWidth>dialog.clientWidth+2)faults.push('horizontal scrolling in dialog')
        if(document.documentElement.scrollWidth>innerWidth+2)faults.push('horizontal scrolling in document')
        return faults
      })
      assert.deepEqual(faults,[],tag+' '+label+' '+width+'px: '+JSON.stringify(faults))
      if(engine==='webkit'&&lang==='es'&&(width!==390||['alert','video'].includes(label)))
        await shot(label+'-'+width)
    }
    await p.setViewportSize({width:1280,height:840})
    console.log(tag,label,'1280/390/320 OK')
  }
  const verify=async (file,status)=>{
    // Let the landing page settle after responsive image changes.
    await p.waitForTimeout(300)
    checking=true
    try{
      await p.locator('input#zip-file').setInputFiles(file)
      await p.locator('#zip-status[data-state="'+status+'"]').waitFor({state:'visible',timeout:12000})
      const line=await p.locator('#zip-status').innerText()
      assert(line.trim(),'Empty verification status')
      if(status==='match')assert(line.includes(path.basename(file)))
      await p.waitForTimeout(250)
      assert.deepEqual(requests,[],'A network request was blocked: '+JSON.stringify(requests))
      console.log(tag,status,line.trim().slice(0,110))
    }finally{checking=false}
    await measure(status)
  }
  const checkFAQ=async ()=>{
    assert.match(await guide.innerText(),lang==='en'?/Open Anyway/i:/Abrir (?:igualmente|de todos modos)/i)
    const apple=new URL(await guide.locator('#mg-apple').getAttribute('href'))
    assert.equal(apple.origin,'https://support.apple.com')
    const faq=screen('allow').locator('details')
    await faq.locator('summary').click()
    assert.match(await faq.innerText(),lang==='en'?/hour/i:/hora/i)
    await measure('allow-faq')
    await faq.locator('summary').click()
  }
  const checkDanger=async ()=>{
    await advance('danger')
    assert.match(await screen('danger').innerText(),lang==='en'?/don.t open/i:/no abras/i)
    assert.equal(await guide.locator('[data-go]:visible:enabled:not([data-go=verify])').count(),0,
      'The damage screen must not lead to an override')
  }
  const readVideo=async (code,previous)=>{
    screenName='video/'+code
    await video.waitFor({state:'visible'})
    await checkLanguage(code)
    await p.waitForFunction(old=>{
      const v=document.querySelector('#mg-video')
      return v.error||(v.currentSrc&&v.currentSrc!==old&&v.readyState>=1&&!v.seeking)
    },previous,{timeout:15000})
    const info=await video.evaluate(v=>{
      v.pause()
      return {src:v.currentSrc,controls:v.controls,duration:v.duration,time:v.currentTime,error:v.error?.message}
    })
    assert(!info.error,'Video failed to load: '+JSON.stringify(info))
    assert(info.controls,'Native playback controls must be available')
    assert(Number.isFinite(info.duration)&&info.duration>0,'Expected a non-empty tutorial')
    return info
  }
  const playVideo=async ()=>{
    const start=await video.evaluate(async v=>{
      v.muted=true
      const time=v.currentTime
      await v.play()
      return time
    })
    await p.waitForFunction(time=>{
      const v=document.querySelector('#mg-video')
      return !v.paused&&v.videoWidth>0&&v.readyState>=2&&v.currentTime>time
    },start,{timeout:10000})
  }
  const checkVideo=async ()=>{
    await enter('video-mac')
    const start=await readVideo(lang)
    const timeline=await p.evaluate(()=>window.nekoMacSteps.map(({id,seconds})=>({id,seconds})))
    assert.deepEqual(timeline.map(s=>s.id),['verify',...steps])
    const offsets=new Map()
    let duration=0
    for(const {id,seconds} of timeline){
      offsets.set(id,duration)
      duration+=seconds
    }
    assert(start.time<1,'The video link must start from the beginning')
    assert(Math.abs(start.duration-duration)<1,'Video duration must match the walkthrough')
    await measure('video')
    const chapter=async step=>{
      await guide.locator('[data-chapter="'+step+'"]:visible').click()
      const {time}=await readVideo(lang)
      assert(Math.abs(time-offsets.get(step))<1,step+' opened at '+time+'s, expected '+offsets.get(step)+'s')
    }
    await chapter('alert')
    await chapter('install')
    await switchLanguage()
    const translated=await readVideo(other,start.src)
    assert(Math.abs(translated.duration-duration)<1,'Translated video duration must match the walkthrough')
    await playVideo()
    await switchLanguage()
    assert.equal((await readVideo(lang,translated.src)).src,start.src)
    await playVideo()
    await guide.locator('.dismiss').click()
    await guide.waitFor({state:'hidden'})
    await checkStopped()
    await enter('aviso-mac')
    await wait('alert')
    await toggle.click()
    const resumed=await readVideo(lang)
    assert(Math.abs(resumed.time-offsets.get('alert'))<1,'The warning step must open its own chapter')
    await playVideo()
    await toggle.click()
    await wait('alert')
    await advance('settings')
    await checkStopped()
    console.log(tag,'PASS • localized video, chapter seeking and playback cleanup')
  }
  try{
    await enter('aviso-mac')
    await wait('alert')
    assert.match(await guide.innerText(),lang==='en'?/\bDone\b/i:/\bListo\b/i)
    const zoom=p.locator('#mg-zoom')
    await guide.locator('#mg-enlarge').click()
    await zoom.waitFor({state:'visible'})
    assert.equal(await zoom.locator('img').evaluate(el=>el.src),await picture.evaluate(el=>el.src))
    await p.keyboard.press('Escape')
    await zoom.waitFor({state:'hidden'})
    await wait('alert')
    await switchLanguage()
    await wait('alert',other)
    await switchLanguage()
    await wait('alert')
    await checkDanger()
    await measure('danger')
    await guide.locator('.dismiss').click()
    await guide.waitFor({state:'hidden'})
    await p.waitForFunction(()=>location.hash==='')

    // A fresh navigation clears in-memory state. Reopen on this document to test the safety lock.
    await p.locator('#mac .mac-guide-link[href="#instalar-mac"]').click()
    await wait('verify')
    const label=(lang==='en'?'Version ':'Versión ')+version
    assert.deepEqual(await p.locator('[data-version]').allTextContents(),[label,label])
    assert.equal(await p.locator('#zip-status').getAttribute('data-state'),'danger')
    assert(await toggle.isDisabled(),'Reopening the guide should not clear a reported harmful copy')
    for(const [key,file] of [['dmg',dmg],['mac',zip]]){
      const targets=await p.locator('a[data-file='+key+']').evaluateAll(links=>links.map(link=>link.href))
      assert(targets.length>=3&&targets.every(url=>new URL(url).pathname.endsWith('/'+path.basename(file))))
    }
    assert.equal(await p.locator('#quick').getAttribute('data-file'),'dmg')
    assert.equal(await p.locator('#mac .button').getAttribute('data-file'),'dmg')
    assert.equal(await p.locator('#descargas #iphone a[data-file=phone]').count(),1)
    await measure('verify')
    await verify(dmg,'match')
    for(const step of steps){
      await advance(step)
      await measure(step)
      if(step==='install')assert.match(await screen(step).innerText(),/\.dmg/i)
      if(step==='launch')assert.match(await screen(step).innerText(),/eject|expulsa/i)
      if(step==='move'){
        const instructions=await screen(step).innerText()
        assert.match(instructions,/10\.9\.3/)
        assert.match(instructions,/Sparkle/)
        assert.match(instructions,lang==='en'?/Neko → Check for Updates…/:/Neko → Buscar actualizaciones…/)
      }
      if(step==='privacy')assert.match(await guide.innerText(),lang==='en'?/Privacy (?:&|and) Security/i:/Privacidad y seguridad/i)
      if(step==='allow')await checkFAQ()
    }
    await advance('done')
    await measure('done')
    await screen('done').locator('[data-end]').click()
    await guide.waitFor({state:'hidden'})

    await enter('instalar-mac')
    await wait('verify')
    for(const next of ['install','move','launch'])await advance(next)
    await checkDanger()
    await p.keyboard.press('Escape')
    await guide.waitFor({state:'hidden'})

    await enter('instalar-mac')
    await wait('verify')
    for(const file of [alteredDmg,alteredZip]){
      await verify(file,'mismatch')
      assert(await button('install').isDisabled(),'A mismatched file must not lead to install')
      assert(await toggle.isDisabled())
      assert.equal(await guide.locator('[data-go]:visible:enabled:not([data-go=verify])').count(),0)
      await switchLanguage()
      assert(await button('install').isDisabled())
      await switchLanguage()
    }
    await verify(zip,'match')
    assert.match(await picture.getAttribute('src'),/-zip-verify\.png$/)
    assert(await button('install').isEnabled(),'The published package should restore the installation path')
    await advance('install')
    assert.match(await screen('install').innerText(),/\.zip/i)
    await advance('move')
    assert.match(await screen('move').innerText(),/sidebar|barra lateral/i)
    assert.match(await picture.getAttribute('src'),/-zip-move\.png$/)
    await p.keyboard.press('Escape')
    await guide.waitFor({state:'hidden'})
    // Simulate an ordinary click while cancelling the file navigation during bubbling only.
    await p.evaluate(()=>document.addEventListener('click',e=>e.preventDefault(),{once:true}))
    await p.locator('#quick').click()
    await wait('verify')
    assert.equal(await p.locator('#zip-status').innerText(),path.basename(dmg))
    await guide.locator('.dismiss').click()
    await guide.waitFor({state:'hidden'})
    await p.waitForFunction(()=>document.activeElement?.id==='quick',null,{timeout:2500})
    await p.evaluate(()=>document.addEventListener('click',e=>e.preventDefault(),{once:true}))
    await p.locator('#mac [data-file=mac]').click()
    await wait('verify')
    assert.equal(await p.locator('#zip-status').innerText(),path.basename(zip))
    assert.match(await picture.getAttribute('src'),/-zip-verify\.png$/)
    await checkVideo()
    assert.deepEqual(requests,[],'Unexpected request: '+JSON.stringify(requests))
    assert.deepEqual(errors,[])
    console.log(tag,'PASS • no network while checking DMG or ZIP')
  }catch(e){
    await shot('error').catch(()=>{})
    console.error(tag,'during',screenName,errors,requests, String(await guide.innerText({timeout:500}).catch(()=>'(guide missing)')).slice(0,750))
    throw e
  }finally{await ctx.close()}
}

async function main(){
  console.log('Guide checks',root.href,'screenshots in',run)
  for(const engine of (process.env.ENGINES || 'chrome,webkit').split(',')){
    const b=engine==='chrome'?await chromium.launch({channel:process.env.CHROMIUM_CHANNEL}):await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE})
    try{
      const sources=new Map()
      for(const lang of (process.env.LANGS || 'es,en').split(','))await test(b,engine,lang,sources)
    }finally{await b.close()}
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>[alteredZip,alteredDmg].forEach(file=>fs.unlinkSync(file)))
