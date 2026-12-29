// Offline layout test. No chat response or inference is simulated.
const fs=require('fs'), {webkit}=require(process.env.NEKO_PLAYWRIGHT||'playwright'),assert=require('node:assert/strict')
process.chdir(require('path').resolve(__dirname,'..'))
const read=f=>fs.readFileSync(f,'utf8')
const fixture=read('Tests/Library/Test.swift')
const array=part=>JSON.parse(fixture.split(part)[1].split('].map')[0]+']')
async function layout(browser,width,height,language,phone,confirmReminder=false){
 const phonebase='iPhone/Web/'
 const css=array('let css=try ').map(n=>read('Resources/'+n))
 const files=array('let bundle=').map(n=>read('Resources/'+n+'.js'))
 const setup=[`globalThis.nekoLanguage='${language}';globalThis.nekoPhone=${phone}`,read('Tests/Library/mock.js'),read('Resources/locale.js'),read('Tests/Library/mock-home.js'),`
 globalThis.nekoSession='ui';globalThis.companionStatus='unavailable';Object.assign(initialState,{assistantAI:true,assistantCloud:true,onboardingDone:true,saved:homeTitles.slice(2),history:[remembered]})
 JKCatalog.series=async slug=>({...fake(slug),...NekoExplore.index().find(it=>it.slug===slug),...homeTitles.find(it=>it.slug===slug),runtime:'23 min'})
 `]
 if(phone){
  for(let file of ['phone','catalogMobile','studioMobile','videoMobile'])css.push(read(phonebase+file+'.css'))
  for(let file of ['phone','catalogMobile'])files.push(read(phonebase+file+'.js'))
 }
 const content=read('Resources/shell.html').replace(/<meta http-equiv=[^>]+>/,'').replaceAll('{{brand}}',()=>read('Resources/lockup.svg')).replace('{{css}}',()=>css.join('\n')+'\n@font-face{font-family:"Neko Display";font-style:italic;font-weight:900;src:url(data:font/woff2;base64,'+fs.readFileSync('Web/assets/barlow.woff2','base64')+')}').replace('</body>',()=>'<script>'+setup.concat(files).join('\n;\n')+'</script></body>')
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
 page.setDefaultTimeout(9500)
 const errors=[]
 const surface=async kind=>{
   const view=page.locator('.mp-dock[data-surface="'+kind+'"] > .ma-docked[open]')
   await view.waitFor()
   assert.equal(await page.locator('.mp-panel[open]').count(),1)
   assert.equal(await page.locator('dialog:modal,.ma-return').count(),0)
   assert.equal(await page.locator('.ns-companion[inert]').count(),1)
   const issues=await view.evaluate(root=>{
     const bad=[]
     const box=root.getBoundingClientRect()
     if(box.top < -1 || box.left < -1 || box.right > innerWidth+1 || box.bottom > innerHeight+1)bad.push(JSON.stringify(box))
     for(const n of [root,...root.querySelectorAll('section,.nc-body,header,footer,button')]){
       if(n.scrollWidth>n.clientWidth+1)bad.push(n.className+': width')
       if(n.matches('button')&&n.clientHeight&&!n.getAttribute('aria-label'))bad.push(n.className+': name')
     }
     return bad
   })
   assert.deepEqual(issues,[],[width,height,language,kind,...issues].join(' '))
   if(process.env.NEKO_PLAN_SHOTS)await page.screenshot({path:process.env.NEKO_PLAN_SHOTS+'/'+width+'-'+kind+'.png'})
 }
 page.on('pageerror',e=>errors.push(String(e)))
 await page.route('**/*',r=>r.abort())
 try{
   await page.setContent(content,{waitUntil:'domcontentloaded'})
   await page.waitForSelector('#askMika',{state:'attached'})
   await page.evaluate(()=>document.querySelector('#splash')?.remove())
   const root=page.locator('.ma-plan[open]')
   const budget=page.locator('.mp-line .mp-budget input')
   await budget.fill('2')
   await page.locator('.mp-line .mp-action').click()
   await root.locator('.ma-reminder').waitFor()
   assert.match(await root.locator('.ma-feature').innerText(),/Ep\. 1 · 6:59/)
   assert.match(await root.locator('.ma-reminder').innerText(),/2 min/)
   assert.equal(await page.evaluate(()=>NekoMikaWatch.active()),false)
   if(confirmReminder){
     const start=await page.evaluate(()=>{
       document.querySelector('.ma-plan .ma-primary').click()
       return {active:NekoMikaWatch.active(remembered),reminder:NekoMikaWatch.reminder(remembered),
         undo:NekoMikaWatch.cancelReminder(remembered),next:NekoMikaWatch.allows(remembered,true)}
     })
     assert.deepEqual(start,{active:true,reminder:{minutes:2,remaining:120},undo:true,next:false})
     assert.deepEqual(errors,[])
     console.log('PASS reminder activation and undo',language,width,height)
     return
   }
   await root.locator('summary').click()
   await root.locator('.ma-tools .ma-link').nth(2).click()
   await budget.fill('')
   assert.equal(await page.evaluate(()=>NekoMikaWatch.active()),false)
   await page.evaluate(()=>document.querySelector('#askMika').click())
   const composer=page.locator('.ns-companion .ns-input')
   await composer.fill('draft')
   await page.locator('.ns-examples button').first().click()
   await root.locator('.ma-proof').waitFor()
   const minutes=root.locator('input[type=number]')
   await minutes.fill('48')
   await root.locator('.ma-track i:nth-child(2)').waitFor()
   assert.equal(await root.locator('.ma-track i').count(),2)
   await minutes.fill('22')
   await minutes.fill('1501')
   await page.waitForTimeout(450)
   assert.equal(await root.locator('.ma-primary').count(),0)
   await minutes.fill('48')
   await root.locator('.ma-track').waitFor()
   assert.equal(await root.evaluate(r=>r.scrollWidth<=r.clientWidth+1),true)
   await surface('plan')
   await root.locator('summary').click()
   await root.locator('.ma-tools .ma-link').nth(1).click()
   const tasks=page.locator('.nmt-dialog[open]')
   await surface('tasks')
   await tasks.locator('.nmt-add button').first().click()
   await surface('task')
   await tasks.locator('input[type=number]').fill('30')
   await tasks.locator('.ma-back').click()
   await surface('tasks')
   assert.equal(await tasks.locator('.nmt-row').count(),0)
   // A slow native save must keep the editor in place and never return to an unrelated chat.
   await page.evaluate(()=>{
     webkit.messageHandlers.nekoAccount={postMessage:packet=>{
       if(packet.action!=='persist')return Promise.resolve({ok:false})
       return new Promise(resolve=>{globalThis.finishWrite=()=>resolve({ok:true})})
     }}
   })
   await tasks.locator('.nmt-add button').first().click()
   await tasks.locator('input[type=number]').fill('30')
   await tasks.locator('.nc-primary').click()
   await page.waitForFunction(()=>!!globalThis.finishWrite)
   await page.keyboard.press('Escape')
   assert.equal(await tasks.locator('.nc-primary').isDisabled(),true)
   assert.equal(await tasks.locator('input[type=number]').isDisabled(),true)
   assert.equal(await tasks.getAttribute('aria-busy'),'true')
   await page.evaluate(()=>{finishWrite();delete webkit.messageHandlers.nekoAccount})
   await tasks.locator('.nmt-row').waitFor()
   assert.equal(await tasks.locator('.nmt-row').count(),1)
   await page.keyboard.press('Escape')
   await root.locator('.ma-proof').waitFor()
   assert.equal(await minutes.inputValue(),'48')
   await root.locator('header .ma-icon').click()
   await composer.waitFor()
   assert.equal(await composer.inputValue(),'draft')
   assert.equal(await page.locator('.ns-studio').count(),1)
   await page.locator('.ns-examples button').first().click()
   await root.locator('.ma-proof').waitFor()
   await root.locator('.ma-strip select').first().selectOption('list')
   await root.locator('.ma-primary').click()
   await page.locator('.nc-dialog[open]').waitFor()
   assert.equal(await page.locator('.ma-plan[open]').count(),0)
   await page.keyboard.press('Escape')
   await page.locator('.ns-chat-privacy').click()
   const link=page.locator('.ns-controls .ma-link')
   await link.click()
   const modal=page.locator('dialog.nmt-dialog[open]')
   await modal.waitFor()
   assert.equal(await page.locator('.mp-panel[open]').count(),0)
   await modal.locator('header .nc-x').click()
   for(const key of ['mikaAgent','assistantAI']){
     const toggle=page.locator('.ns-controls [data-key="'+key+'"]')
     await toggle.click()
     assert.equal(await link.isVisible(),false)
     await toggle.click()
     assert.equal(await link.isVisible(),true)
   }
   assert.deepEqual(errors,[])
   console.log('PASS',language,width,height)
 }finally{await page.close()}
}
;(async()=>{
 const browser=await webkit.launch({executablePath:process.env.NEKO_WEBKIT})
 try{
   for(const spec of [[1080,790,'es',false],[390,844,'en',true],[320,568,'es',true],[667,375,'en',true],
     [1080,790,'en',false,true],[390,844,'es',true,true]])await layout(browser,...spec)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
