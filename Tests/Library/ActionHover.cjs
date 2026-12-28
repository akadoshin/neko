'use strict'
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {resolve}=require('node:path')
const {chromium,webkit}=require('playwright-core')

const read=file=>readFileSync(resolve(__dirname,'../..',file),'utf8')
const styles=['app','ink','latest','finish'].map(name=>read('Resources/'+name+'.css')).join('\n')
const scene=`<!DOCTYPE html><style>${styles}
  body{display:grid;place-items:center}
  .action{transition:none}
  .action::after{animation-play-state:paused!important;animation-delay:var(--sample,0s)!important}
</style>
<div class="status"><button class="action white">Explorar anime</button></div>`

async function test(browser){
  const page=await browser.newPage({viewport:{width:740,height:260}})
  page.setDefaultTimeout(4000)
  await page.setContent(scene)
  const button=page.locator('button')
  const light=()=>button.evaluate(b=>getComputedStyle(b,'::after').content)
  assert.equal(await light(),'none')
  const box=await button.boundingBox()
  // Compare both sides throughout the sweep, including the old resting position.
  const side=right=>page.screenshot({clip:{
    x:Math.round(box.x+(right?box.width+8:-152)),y:Math.floor(box.y),width:144,height:Math.ceil(box.height)
  }})
  const left=await side(false),right=await side(true)
  await button.hover()
  assert.notEqual(await light(),'none')
  const inside=new Map()
  for(const time of [0,110,250,390,700]){
    await button.evaluate((el,t)=>el.style.setProperty('--sample',-t+'ms'),time)
    assert((await side(false)).equals(left),'Light escaped left at '+time+'ms')
    assert((await side(true)).equals(right),'Light escaped right at '+time+'ms')
    // Use the solid band above the label so font antialiasing cannot affect the comparison.
    inside.set(time,await page.screenshot({clip:{...box,y:box.y+6,height:5}}))
  }
  assert(!inside.get(110).equals(inside.get(0)),'The light never appeared inside the button')
  assert(inside.get(700).equals(inside.get(0)),'The light remained after the animation')
  for(let i=0;i<3;i++){
    await page.mouse.move(1,1)
    assert.equal(await light(),'none')
    await button.hover()
  }
  await button.evaluate(b=>b.parentNode.className='nl-actions')
  await button.focus()
  await page.keyboard.press('ArrowRight')
  assert(await button.evaluate(b=>b.matches(':focus-visible')&&getComputedStyle(b).outlineStyle!=='none'))
  await button.hover()
  assert(await button.evaluate(b=>b.matches(':focus-visible:hover')&&getComputedStyle(b).clipPath==='none'))
  await page.emulateMedia({reducedMotion:'reduce'})
  assert.equal(await light(),'none')
  assert.equal(await button.evaluate(b=>getComputedStyle(b).transform),'none')
  await page.evaluate(()=>document.documentElement.classList.add('still'))
  await page.emulateMedia({reducedMotion:'no-preference'})
  assert.equal(await light(),'none')
  await button.evaluate(b=>{document.documentElement.classList.remove('still');b.disabled=true})
  assert.equal(await light(),'none')
  await page.close()

  const touch=await browser.newPage({hasTouch:true,viewport:{width:375,height:700}})
  await touch.setContent(scene)
  await touch.locator('button').tap()
  assert.equal(await touch.locator('button').evaluate(b=>getComputedStyle(b,'::after').content),'none')
  await touch.close()
}
;(async()=>{
  for(const [engine,config] of [[webkit,{executablePath:process.env.WEBKIT_EXECUTABLE}],[chromium,{channel:process.env.CHROMIUM_CHANNEL}]]){
    const browser=await engine.launch(config)
    try{await test(browser);console.log(engine.name(),'PASS: hover bounds, pointer exit, focus, reduced motion and touch')}
    finally{await browser.close()}
  }
})().catch(error=>{console.error(error);process.exitCode=1})
