const {chromium}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const assert=require('node:assert/strict')
;(async()=>{
  const url=process.argv[2]
  const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required'],executablePath:process.env.NEKO_CHROME})
  try{
    const p=await browser.newPage()
    p.setDefaultTimeout(15000)
    const errors=[]
    p.on('pageerror',err=>errors.push(err.message))
    p.on('console',x=>{if(x.type()==='error')console.error(x.text().slice(0,100))})
    p.on('request',r=>{if(!r.url().startsWith('data:')&&new URL(r.url()).hostname!=='127.0.0.1')errors.push('External resource')})
    const res=await p.goto(url)
    assert.match(res.headers()['content-security-policy'],/frame-ancestors 'none'/)
    await p.waitForFunction(()=>document.querySelector('video').currentTime>1)
    assert.ok(await p.evaluate(()=>document.querySelector('video').currentSrc.startsWith('blob:')))
    // Reproduce the Samsung's missing ended flag. The decoder, timestamps,
    // pause events and media source are still driven by real playback.
    await p.evaluate(()=>Object.defineProperty(document.querySelector('video'),'ended',{get:()=>false}))
    await p.waitForFunction(()=>document.querySelector('#badge.show')?.naturalWidth>0&&document.querySelector('video').paused)
    assert.equal(await p.locator('h1').textContent(),'Test show')
    assert.equal(await p.locator('#chapter').textContent(),'Episode 1')
    if(process.env.NEKO_CAPTURE)await p.screenshot({path:process.env.NEKO_CAPTURE+'/tv-party.png'})
    await p.click('[data-action="episodes"]')
    await p.waitForFunction(()=>document.querySelector('#options [data-action=next]')?.textContent.includes('2'))
    await p.keyboard.press('Escape')
    await p.keyboard.press('ArrowUp')
    await p.waitForFunction(()=>document.querySelectorAll('#options .sticker img').length===12&&
      [...document.querySelectorAll('#options .sticker img')].every(img=>img.naturalWidth>0))
    await p.keyboard.press('ArrowRight')
    assert.equal(await p.locator('.key.focus').getAttribute('data-action'),'react-1')
    const hidden=p.waitForResponse(r=>r.url().includes('/status/')&&r.url().includes('/react/1'))
    await p.keyboard.press('Enter')
    assert.equal(await p.locator('#drawer').isVisible(),false)
    const payload=await (await hidden).json()
    assert.equal(payload.title,'Neko')
    for(const key of ['title','label','next','previous'])assert.ok(!(key in payload.console))
    await p.waitForFunction(()=>document.querySelector('h1').textContent==='Neko'&&!document.querySelector('#chapter').textContent)
    await p.waitForFunction(()=>document.querySelector('h1').textContent.endsWith('2')&&document.querySelector('video').currentTime>.5)
    assert.deepEqual(errors,[])
    await p.waitForFunction(()=>document.querySelector('video').currentTime>1.3)
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
