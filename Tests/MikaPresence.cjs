// Profile controls, transitions and responsive surfaces. No model calls are expected.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {webkit}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
process.chdir(require('node:path').resolve(__dirname,'..'))
const read=file=>fs.readFileSync(file,'utf8')
const suite=read('Tests/Library/Test.swift')
const resources=key=>JSON.parse(suite.split(key)[1].split('].map')[0]+']')

async function run(browser,width,height,language,phone){
  const css=resources('let css=try ').map(name=>read('Resources/'+name))
  const scripts=[
    'globalThis.nekoLanguage='+JSON.stringify(language)+';globalThis.nekoPhone='+phone,
    read('Tests/Library/mock.js'),read('Resources/locale.js'),
    'Object.assign(initialState,{assistantAI:true,assistantCloud:true,motion:true,onboardingDone:true,rememberChat:false})',
    ...resources('let bundle=').map(name=>read('Resources/'+name+'.js'))
  ]
  if(phone){
    for(const name of ['phone','catalogMobile','studioMobile','videoMobile'])css.push(read('iPhone/Web/'+name+'.css'))
    for(const name of ['phone','catalogMobile','studioMobile'])scripts.push(read('iPhone/Web/'+name+'.js'))
  }
  const html=read('Resources/shell.html').replace(/<meta http-equiv=[^>]+>/,'')
    .replaceAll('{{brand}}',()=>read('Resources/lockup.svg')).replace('{{css}}',()=>css.join('\n'))
    .replace('</body>',()=>'<script>'+scripts.join('\n;\n')+'</script></body>')
  const page=await browser.newPage({viewport:{width,height},hasTouch:phone,reducedMotion:width===320?'reduce':'no-preference'})
  page.setDefaultTimeout(5500)
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  await page.route('**/*',r=>r.abort())
  const snap=async name=>{
    await page.waitForTimeout(410)
    if(process.env.NEKO_MIKA_SHOTS)await page.screenshot({path:process.env.NEKO_MIKA_SHOTS+'/'+name+'-'+width+'.png'})
  }
  try{
    await page.setContent(html,{waitUntil:'domcontentloaded'})
    await page.evaluate(()=>document.querySelector('#splash')?.remove())
    const line=page.locator('.mp-line:visible')
    const command=key=>page.evaluate(key=>nekoCommand(key),key)
    const select=async value=>{
      const input=page.locator('.mp-modes input[value='+value+']')
      await input.check()
      assert.equal(await input.isChecked(),true)
      assert.equal(await page.evaluate(()=>JSON.parse(messages.filter(m=>m.action==='persist').at(-1).value).mikaPresence),value)
    }
    await line.scrollIntoViewIfNeeded()
    assert.match(await line.innerText(),/min/)
    await snap('line')
    const clashes=await line.evaluate(node=>{
      const boxes=['.mp-words','strong','input','.mp-dismiss'].map(s=>node.querySelector(s).getBoundingClientRect())
      return boxes.filter((a,i)=>a.x<0||a.right>innerWidth+1||boxes.slice(i+1).some(b=>
        a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom))
    })
    assert.deepEqual(clashes,[])
    const minutes=line.locator('input')
    await minutes.fill('1441')
    assert(await line.locator('.mp-action').isDisabled())
    await minutes.fill('30')
    await line.locator('.mp-action').click()
    await page.locator('.ma-docked').waitFor()
    await snap('budget')
    assert.equal(await page.locator('.ma-plan input[type=number]').inputValue(),'30')
    await page.keyboard.press('Escape')
    await page.locator('.mp-dock').waitFor({state:'hidden'})
    await command('mika')
    await snap('chat')
    const range=page.locator('.mp-duration input')
    const primary=page.locator('.mp-plan-now')
    assert.equal(await range.inputValue(),'0')
    assert(await primary.evaluate(b=>{
      const r=b.getBoundingClientRect(),f=b.closest('.ns-feed').getBoundingClientRect()
      return r.bottom<=f.bottom+1&&r.left>=f.left&&r.right<=f.right+1
    }),'The plan action should fit above the composer')
    await range.fill('55')
    await range.press('ArrowRight')
    assert.match(await range.getAttribute('aria-valuetext'),/^60 min, /)
    assert.match(await primary.getAttribute('aria-label'),/60 min/)
    assert.equal(await page.locator('.ns-question,.ns-wait').count(),0)
    await snap('time')
    await range.press('Enter')
    const planned=page.locator('.ma-plan input[type=number]')
    await planned.waitFor()
    assert.equal(await planned.inputValue(),'60')
    await page.keyboard.press('Escape')
    await range.waitFor()
    assert.equal(await range.inputValue(),'60')
    await range.press('Home')
    assert.equal(await range.inputValue(),'0')
    assert.equal(await page.locator('.ns-shade,dialog:modal').count(),0)
    assert.equal(await page.locator('#main').evaluate(n=>n.inert),false)
    if(phone){
      await page.locator('.ns-chat-head').evaluate(header=>{
        for(const [name,y] of [['touchstart',80],['touchmove',135],['touchend',165]]){
          const e=new Event(name,{bubbles:true})
          const touches=[{clientX:120,clientY:y}]
          Object.assign(e,{touches,changedTouches:touches})
          header.dispatchEvent(e)
        }
      })
      await page.locator('.mp-dock').waitFor({state:'hidden'})
      await command('mika')
    }
    await page.locator('.ns-chat-privacy').click()
    await page.locator('.mp-modes').scrollIntoViewIfNeeded()
    assert(await page.locator('.mp-modes input[value=balanced]').isChecked())
    await select('quiet')
    await snap('settings')
    assert.equal(await line.count(),0)
    await page.locator('[data-key=mikaAgent]').click()
    assert.equal(await page.locator('.mp-modes').isVisible(),false)
    await page.locator('[data-key=mikaAgent]').click()
    await select('companion')
    await command('back')
    await page.evaluate(()=>nekoCommand('browse'))
    await page.locator('.ne').waitFor()
    await page.locator('.ne-query').fill('serie')
    await page.locator('.ne-query').press('Enter')
    await page.locator('.mp-results .mp-action').waitFor()
    assert(await page.evaluate(()=>nekoMikaPresence.scope().rows.every(r=>NekoMikaGoals.safe(r))))
    await snap('explore')
    await command('saved')
    await page.locator('.tile .hit').first().click()
    await page.locator('.mp-speech').waitFor()
    await snap('title')
    await page.locator('.mp-title').click()
    assert.equal(await page.locator('.mp-speech').count(),0)
    const input=page.locator('.ns-input')
    await input.fill('Draft')
    assert(await page.locator('.ns-chat-context').isVisible())
    await input.press('Escape')
    await page.locator('.mp-dock').waitFor({state:'hidden'})
    assert(await page.locator('.sheet').isVisible())
    await command('back')
    await command('home')
    await line.locator('.mp-dismiss').click()
    await command('saved')
    await command('home')
    await page.locator('.homepage').waitFor()
    assert.equal(await line.count(),0)
    await command('mika')
    assert.equal(await input.inputValue(),'Draft')
    await page.evaluate(()=>nekoMikaPresence.reset())
    assert.equal(await page.locator('.ns-input').count(),0)
    assert.deepEqual(errors,[])
    console.log(language,width,'presence OK')
  }catch(e){
    console.error(errors,await page.locator('body').innerText().then(t=>t.slice(-280)))
    await snap('failure')
    throw e
  }finally{await page.close()}
}
;(async()=>{
  const browser=await webkit.launch({executablePath:process.env.NEKO_WEBKIT})
  try{
    for(const [width,height,language,phone] of [[1190,790,'es',false],[390,844,'es',true],[320,568,'en',true],[667,375,'en',true]])
      await run(browser,width,height,language,phone)
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
