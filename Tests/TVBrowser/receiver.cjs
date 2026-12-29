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
    await p.waitForFunction(()=>document.querySelector('#badge.show')?.naturalWidth>0&&document.querySelector('video').paused)
    if(process.env.NEKO_CAPTURE)await p.screenshot({path:process.env.NEKO_CAPTURE+'/tv-party.png'})
    await p.waitForFunction(()=>document.querySelector('h1').textContent.endsWith('2')&&document.querySelector('video').currentTime>.5)
    assert.deepEqual(errors,[])
    await p.waitForFunction(()=>document.querySelector('video').currentTime>1.3)
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
