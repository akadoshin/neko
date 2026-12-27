'use strict'
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const {chromium,webkit}=require('playwright-core')
const root=new URL(process.argv[2])
const zip=path.resolve(process.argv[3])
const run=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'neko-guide-'))
const name = path.basename(zip)
const checksumList = fs.readFileSync(path.join(path.dirname(zip),'SHA256SUMS.txt'),'utf8')
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
assert(checksumList.includes(sha256(zip)+'  '+name),'Fixture must match release checksum')
assert(['localhost','127.0.0.1'].includes(root.hostname)||root.origin==='https://neko.akadoshingames.co','Unexpected test origin')
const altered = path.join(run,name)
fs.copyFileSync(zip,altered,fs.constants.COPYFILE_EXCL)
const fd = fs.openSync(altered,'r+')
try{
  const byte=Buffer.alloc(1)
  fs.readSync(fd,byte,0,1,1024)
  byte[0]^=1
  fs.writeSync(fd,byte,0,1,1024)
}finally{fs.closeSync(fd)}
assert.notEqual(sha256(zip),sha256(altered))

async function test(b,engine,lang){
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
    if(checking || r.method()!=='GET' || url.origin!==root.origin){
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
  const wait=async step=>{
    screenName=step
    await guide.waitFor({state:'visible'})
    await screen(step).waitFor({state:'visible'})
    assert.equal(await guide.evaluate(e=>e.open),true)
    assert.equal(await p.locator('html').getAttribute('lang'),lang==='en'?'en':'es-CO')
    await p.evaluate(()=>document.fonts.ready)
    await p.waitForTimeout(180)
  }
  const enter=async (hash,step)=>{
    const u=new URL(root)
    u.searchParams.set('lang',lang)
    u.hash=hash
    await p.goto(u.href,{waitUntil:'networkidle',timeout:30000})
    await wait(step)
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
        for(const e of [document.documentElement,dialog,...dialog.querySelectorAll('[data-screen],button,a,summary,code,p,li,h2,h3')]){
          if(!e.clientWidth||e.clientWidth<5||!e.getClientRects().length)continue
          const style=getComputedStyle(e)
          if(e.scrollWidth>e.clientWidth+2 && !['hidden','auto','scroll','clip'].includes(style.overflowX))
            faults.push([marker(e),e.clientWidth,e.scrollWidth])
          if(e.matches('button,a,summary')){
            const r=e.getBoundingClientRect()
            if(r.left < -2 || r.right>innerWidth+2)faults.push([marker(e),'control outside screen',r.left,r.right])
          }
        }
        if(dialog.scrollWidth>dialog.clientWidth+2)faults.push('horizontal scrolling in dialog')
        if(document.documentElement.scrollWidth>innerWidth+2)faults.push('horizontal scrolling in document')
        return faults
      })
      assert.deepEqual(faults,[],tag+' '+label+' '+width+'px: '+JSON.stringify(faults))
      if(engine==='webkit'&&lang==='es'&&['alert','install','match','mismatch','danger'].includes(label)&&(width!==390||label==='alert'))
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
      await p.waitForTimeout(250)
      assert.deepEqual(requests,[],'A network request was blocked: '+JSON.stringify(requests))
      console.log(tag,status,line.trim().slice(0,110))
    }finally{checking=false}
    await measure(status)
  }
  try{
    await enter('aviso-mac','alert')
    await measure('alert')
    const text=(await guide.innerText()).replace(/\s+/g,' ')
    assert.match(text,lang==='en'?/Privacy (?:&|and) Security/i:/Privacidad y seguridad/i)
    assert.match(text,lang==='en'?/Open Anyway/i:/Abrir (?:igualmente|de todos modos)/i)
    const apple=new URL(await p.locator('#mg-apple').getAttribute('href'))
    assert.equal(apple.origin,'https://support.apple.com')
    const faq=screen('alert').locator('details')
    await faq.locator('summary').click()
    assert.match(await faq.innerText(),lang==='en'?/hour/i:/hora/i)
    await measure('alert-faq')
    await faq.locator('summary').click()
    await p.locator('#mg-language').click()
    assert.equal(await p.locator('html').getAttribute('lang'),lang==='en'?'es-CO':'en')
    assert(await screen('alert').isVisible())
    await p.locator('#mg-language').click()
    await wait('alert')
    await p.keyboard.press('Escape')
    await guide.waitFor({state:'hidden'})
    await p.goto('about:blank')
    await enter('instalar-mac','verify')
    await measure('verify')
    await verify(zip,'match')
    await advance('install')
    await measure('install')
    await advance('danger')
    await measure('danger')
    assert.match(await screen('danger').innerText(),lang==='en'?/don.t open/i:/no abras/i)
    assert.equal(await screen('danger').locator('[data-go=alert]').count(),0)
    assert(await button('alert').isDisabled(),'The damage screen must not lead to an override')
    await guide.locator('.dismiss').click()
    await guide.waitFor({state:'hidden'})
    await p.waitForFunction(()=>location.hash==='')
    await enter('instalar-mac','verify')
    await advance('install')
    await advance('alert')
    await advance('done')
    await measure('done')
    await screen('done').locator('[data-end]').click()
    await guide.waitFor({state:'hidden'})
    await p.goto('about:blank')
    await enter('instalar-mac','verify')
    await verify(zip,'match')
    await verify(altered,'mismatch')
    assert(await button('alert').isDisabled(),'A mismatched file must not lead to override instructions')
    assert(await button('install').isDisabled(),'A mismatched file must not lead to install')
    await verify(zip,'match')
    assert(await button('install').isEnabled(),'The published package should restore the installation path')
    await p.keyboard.press('Escape')
    await guide.waitFor({state:'hidden'})
    // Simulate an ordinary click while cancelling the file navigation during bubbling only.
    await p.evaluate(()=>document.addEventListener('click',e=>e.preventDefault(),{once:true}))
    await p.locator('#quick').click()
    await wait('verify')
    await guide.locator('.dismiss').click()
    await guide.waitFor({state:'hidden'})
    await p.waitForFunction(()=>document.activeElement?.id==='quick',null,{timeout:2500})
    assert.deepEqual(requests,[],'Unexpected request: '+JSON.stringify(requests))
    assert.deepEqual(errors,[])
    console.log(tag,'PASS • no network while checking either ZIP')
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
      for(const lang of (process.env.LANGS || 'es,en').split(','))await test(b,engine,lang)
    }finally{await b.close()}
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.unlinkSync(altered))
