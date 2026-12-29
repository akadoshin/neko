// Local WebKit exercise of the task editor and native persistence protocol.
// No network, AI inference, production profiles or sync endpoint are used.
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const {webkit}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')
const app=read('Resources/app.js')
const styles=JSON.parse(read('Tests/Library/Test.swift').match(/let css=try (\[.*?\]).map/)[1])
const helpers=app.slice(app.indexOf('  const el ='),app.indexOf('  const settle'))+
  app.slice(app.indexOf('  const icon ='),app.indexOf('  const CR ='))+
  app.slice(app.indexOf('  const btn ='),app.indexOf('  const isHL'))
function setup(){
  Object.assign(globalThis,{
    profileBook:{active:'A'},nekoSession:'active',nekoTaskWifi:false,nekoLimitPrefetch:false,
    writes:[],changed:0,opened:[],notices:[],ready:false,initialState:{},
    webkit:{messageHandlers:{nekoAccount:{postMessage:async (packet)=>{
      if(packet.action!=='persist'||packet.profileID!=='A'||packet.session!=='active')throw Error()
      if(!ready)return {ok:false}
      writes.push(JSON.parse(packet.value))
      return {ok:true}
    }}}}
  })
  const shelf=NekoLibrary.open()
  const account={status:{linked:true,memberID:'myProfile'},changed:()=>changed++}
  globalThis.state=shelf.state
  globalThis.tasks=NekoMikaTasks.connect({
    state,shelf,el,btn,icon,account:()=>account,linked:()=>true,
    open:(goal,item)=>{opened.push({goal,item})},notice:msg=>notices.push(msg)
  })
  globalThis.sample={title:'A long title for a public edition of a show in the catalog',slug:'series-name',source:'jk',number:'10',seconds:705}
}
async function run(browser,width,height,lang){
  const phone=width<960
  const p=await browser.newPage({viewport:{width,height},hasTouch:phone})
  p.setDefaultTimeout(3200)
  const errors=[]
  p.on('pageerror',err=>errors.push(err.message))
  const css=[...new Set([...styles,'mikaTasks.css'])].map(f=>read('Resources/'+f))
  if(phone)css.push(...['phone','catalogMobile','studioMobile','videoMobile'].map(f=>read('iPhone/Web/'+f+'.css')))
  const init='globalThis.nekoLanguage="'+lang+'";globalThis.nekoPhone='+phone+';'
  const scripts=['locale','icons','mika-policy','taste','curator','crunchy','library','account','mikaTasks']
    .map(f=>read('Resources/'+f+'.js'))
  const html='<!doctype html><html><head><meta charset="utf-8"><style>'+css.join('\n')+
    '</style></head><body><script>'+[init,...scripts,helpers,'('+setup+')()'].join('\n;\n').replaceAll('</script>','<\\/script>')+'</script></body></html>'
  await p.route('**/*',r=>r.request().url()==='https://neko.invalid/'?
    r.fulfill({contentType:'text/html',body:html}):r.abort())
  await p.goto('https://neko.invalid/')
  assert.deepEqual(errors,[])
  const flow=p.locator('dialog.nmt-dialog[open]')
  const ok=flow.locator('footer .nc-primary')
  const close=flow.locator('header button')
  const stage=async name=>{
    assert.deepEqual(errors,[])
    await flow.evaluate(d=>Promise.all(d.getAnimations().map(a=>a.finished)))
    const issues=await flow.evaluate(d=>{
      const bad=[]
      const rect=d.getBoundingClientRect()
      if(rect.left<-1||rect.right>innerWidth+1||rect.top<-1||rect.bottom>innerHeight+1)bad.push(JSON.stringify(rect))
      for(const c of [d,...d.querySelectorAll('.nc-body,button,header,footer,.nmt-row')]){
        if(c.scrollWidth>c.clientWidth+1)bad.push(c.className)
        if(c.matches('button')&&!c.getAttribute('aria-label'))bad.push('label')
      }
      return bad
    })
    assert.deepEqual(issues,[],[lang,width,name,...issues].join(' '))
    if(process.env.NEKO_TASK_SHOTS)await p.screenshot({path:path.join(process.env.NEKO_TASK_SHOTS,width+'-'+name+'.png')})
  }
  await p.evaluate(()=>tasks.manage())
  await stage('empty')
  await flow.locator('.nmt-add button').first().click()
  assert.equal(await ok.isDisabled(),true)
  await flow.locator('input').fill('45')
  await ok.click()
  assert.equal(await p.evaluate(()=>state.mikaTasks.length),0)
  assert.ok(await flow.locator('[role=alert]').isVisible())
  await p.evaluate(()=>{ready=true})
  await ok.click()
  await flow.locator('.nmt-row').first().waitFor()
  assert.equal(await p.evaluate(()=>tasks.preferences().minutes),45)
  await stage('managed')
  const controls=flow.locator('.nmt-row .nmt-controls button')
  await controls.nth(1).click()
  assert.equal(await p.evaluate(()=>tasks.preferences().minutes),0)
  assert.equal(await flow.locator('.nmt-row small').evaluate(s=>getComputedStyle(s).display),'block')
  await stage('paused')
  await controls.first().click()
  await flow.locator('input').fill('55')
  await ok.click()
  await controls.nth(1).click()
  assert.equal(await p.evaluate(()=>tasks.preferences().minutes),55)
  await controls.last().click()
  await flow.locator('.nmt-danger').click()
  assert.equal(await p.evaluate(()=>tasks.preferences().minutes),0)
  await close.click()
  await p.evaluate(()=>{tasks.review({rule:'weekly',weekday:5,minutes:45,audience:'pair'})})
  await stage('weekly')
  await ok.click()
  await p.evaluate(()=>{tasks.review({rule:'release'},sample)})
  await stage('release')
  await ok.click()
  assert.ok(await p.evaluate(()=>tasks.refresh([{...sample,number:'11'}])?.label.includes('11')))
  await p.evaluate(()=>tasks.due().open())
  assert.equal(await p.evaluate(()=>tasks.due()?.label.includes('11')||false),false)
  await p.evaluate(()=>{tasks.review({rule:'wifi'},sample)})
  await stage('wifi')
  await ok.click()
  await p.evaluate(()=>{nekoTaskWifi=true})
  await p.evaluate(()=>tasks.due().open())
  assert.equal(await p.evaluate(()=>opened.at(-1).goal.wifi),true)
  await p.evaluate(()=>{tasks.review({action:'handoff'},sample)})
  await stage('handoff')
  await ok.click()
  assert.equal(await p.evaluate(()=>state.mikaOutgoing.length),36)
  assert.equal(await p.evaluate(()=>writes.length),await p.evaluate(()=>changed))
  await p.evaluate(()=>tasks.manage())
  await stage('full')
  await close.click()
  await p.evaluate(()=>{tasks.review({rule:'weekly',weekday:2})})
  const before=await p.evaluate(()=>{profileBook.active='B';return writes.length})
  await ok.click()
  assert.equal(await p.evaluate(()=>writes.length),before)
  assert.deepEqual(errors,[])
  await p.close()
  console.log(lang,width,height,'passed')
}
;(async()=>{
  const browser=await webkit.launch({headless:true,executablePath:process.env.NEKO_WEBKIT})
  try{
    for(const [width,height,language] of [[390,844,'es'],[320,568,'en'],[667,375,'es'],[1280,770,'en']])
      await run(browser,width,height,language)
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
