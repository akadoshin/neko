// WebKit lifecycle checks use the actual catalog route with online chat disabled.
// The existing Library fixtures supply the local catalog. There is no inference fixture.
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
    'Object.assign(initialState,{assistantAI:true,assistantCloud:false,onboardingDone:true,rememberChat:false})',
    read('Resources/account.js'),
    `globalThis.profileBook={active:'local',profiles:[{id:'local',name:'Nori',avatar:2,color:0}]}
    globalThis.nekoSession='startup'
    webkit.messageHandlers.nekoAccount={postMessage:async({action})=>action==='status'?
      new Promise(resolve=>{globalThis.resolveStatus=()=>resolve({ok:true,linked:true,memberID:'household-member'})}):
      {ok:false,code:'offline'}}`,
    ...resources('let bundle=').map(name=>read('Resources/'+name+'.js'))
  ]
  if(phone){
    for(const name of ['phone','catalogMobile','studioMobile','videoMobile'])css.push(read('iPhone/Web/'+name+'.css'))
    for(const name of ['phone','catalogMobile','studioMobile'])scripts.push(read('iPhone/Web/'+name+'.js'))
  }
  const html=read('Resources/shell.html').replace(/<meta http-equiv=[^>]+>/,'')
    .replaceAll('{{brand}}',()=>read('Resources/lockup.svg')).replace('{{css}}',()=>css.join('\n'))
    .replace('</body>',()=>'<script>'+scripts.join('\n;\n')+'</script></body>')
  const page=await browser.newPage({viewport:{width,height},hasTouch:phone,reducedMotion:'reduce'})
  page.setDefaultTimeout(5500)
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  await page.route('**/*',r=>r.abort())
  const open=()=>page.evaluate(()=>nekoCommand('mika'))
  const dock=page.locator('#mika-dock')
  const input=dock.locator('.ns-input')
  const assertFit=async()=>{
    const issues=await dock.evaluate(d=>{
      const frame=d.getBoundingClientRect()
      const wrong=[]
      for(const n of d.querySelectorAll('.ns-chat-head,.ns-pane,.ns-feed,.ns-dock,.ns-form,.ns-disclosure,.ns-chat-context,.ns-minimize,.ns-end')){
        if(n.hidden)continue
        const rect=n.getBoundingClientRect()
        if(!n.clientHeight||rect.left<frame.left-1||rect.right>frame.right+1||rect.bottom>frame.bottom+1||
          n.scrollWidth>n.clientWidth+1)wrong.push(n.className)
      }
      return wrong
    })
    assert.deepEqual(issues,[])
  }
  try{
    await page.setContent(html,{waitUntil:'domcontentloaded'})
    await page.evaluate(()=>document.querySelector('#splash')?.remove())
    await open()
    await input.waitFor()
    assert.equal(await input.evaluate(n=>document.activeElement===n),!phone)
    assert.equal(await page.locator('#main').evaluate(n=>n.inert),false)
    assert.equal(await page.locator('.ns-shade').count(),0)
    await assertFit()

    const draft='Busca «serie»'
    await input.fill(draft)
    await page.evaluate(()=>resolveStatus())
    await input.evaluate(n=>n.setSelectionRange(1,4))
    await dock.locator('.ns-minimize').click()
    await dock.waitFor({state:'hidden'})
    await open()
    assert.equal(await input.inputValue(),draft)
    assert.deepEqual(await input.evaluate(n=>[n.selectionStart,n.selectionEnd]),[1,4])
    const stage=await page.evaluate(()=>{
      document.querySelector('.ns-form').requestSubmit()
      nekoCommand('mika')
      return document.querySelector('#askMika').dataset.mika
    })
    assert.equal(stage,'thinking')
    await page.waitForSelector('#askMika[data-mika=ready]',{state:'attached'})
    assert.equal(await dock.isVisible(),false)
    await open()
    assert.equal(await dock.locator('.ns-answer').count(),1)
    assert.equal(await dock.locator('.ns-open strong').first().textContent(),'serie')
    assert.equal(await page.locator('#askMika').getAttribute('data-mika'),'idle')
    await assertFit()
    await dock.locator('.ns-chat-head .ns-icon').first().click()
    await dock.locator('.ns-confirm .ns-quiet').press('Escape')
    assert.equal(await dock.locator('.ns-confirm').count(),0)
    assert.equal(await dock.isVisible(),true)

    await dock.locator('.ns-open').first().click()
    await page.waitForSelector('.sheet[data-slug=serie]')
    await open()
    await input.fill(draft)
    const context=dock.locator('.ns-chat-context')
    assert.equal(await context.locator('span').textContent(),'serie')
    await context.locator('button').click()
    assert.equal(await context.isVisible(),false)
    await page.evaluate(()=>{
      document.querySelector('.ns-form').requestSubmit()
      document.querySelector('.ns-send').click()
    })
    assert.equal(await input.inputValue(),draft)
    assert.equal(await dock.locator('.ns-wait').count(),0)
    assert.equal(await dock.locator('.ns-answer').count(),1)
    await dock.locator('.ns-end').click()
    assert.equal(await dock.locator('.ns-companion').count(),0)
    await open()
    assert.equal(await input.inputValue(),'')
    assert.equal(await dock.locator('.ns-answer').count(),0)
    await input.fill(draft)
    await page.evaluate(()=>{
      document.querySelector('.ns-form').requestSubmit()
      globalThis.nekoSession='next-session'
    })
    await page.waitForSelector('.ns-companion',{state:'detached'})
    assert.equal(await page.evaluate(()=>messages.some(m=>m.action==='persist'&&JSON.parse(m.value).conversation?.length)),false)
    assert.deepEqual(errors,[])
    console.log('PASS Mika conversation',language,width,height)
  }finally{await page.close()}
}
;(async()=>{
  const browser=await webkit.launch({executablePath:process.env.NEKO_WEBKIT})
  try{
    for(const view of [[1140,740,'es',false],[390,844,'en',true],[320,568,'es',true],[667,375,'en',true]])await run(browser,...view)
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
