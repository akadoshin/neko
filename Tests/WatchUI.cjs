// Both clients use the application player and a generated test media fixture.
// The API must be a local Wrangler server. Users exist for this run only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {randomBytes}=require('node:crypto')
const {webkit}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const base=process.env.NEKO_TEST_API||'http://127.0.0.1:8753'
if(!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base))throw Error('Local Worker required')
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')
const key=()=>randomBytes(32).toString('base64url')
let failures=[]
async function send(p,fields,method='POST'){
  if(!fields){
    const {account,check}=await import('../Deploy/tests/api.mjs')
    return check(await account(p.token,method,null,method==='DELETE'?{'X-Neko-Household':'all'}:{}),200)
  }
  const headers={Authorization:'Bearer '+p.token,'Content-Type':'application/json'}
  headers['X-Neko-Profile']=p.scope
  const r=await fetch(base+'/v1/social',{method,headers,redirect:'error',
    body:JSON.stringify({name:p.name,avatar:0,...fields})})
  const data=await r.json()
  if(!r.ok&&data.error!=="room_unavailable")throw Error((fields?.op||method)+' '+r.status+' '+data.error)
  return data
}
async function setup(browser,id,phone=false){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1160,height:730},hasTouch:phone,reducedMotion:'reduce'})
  page.setDefaultTimeout(8500)
  page.on('pageerror',e=>{console.error(e);failures.push(e.message)})
  await page.route('**/*',route=>route.abort())
  await page.exposeFunction('sendSocial',fields=>send(id,fields))
  await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="host" class="playerHost"></div></body></html>')
  const styles=['Resources/app.css','Resources/player.css','Resources/watch.css']
  if(phone)styles.push('iPhone/Web/phone.css','iPhone/Web/videoMobile.css')
  for(const css of styles)await page.addStyleTag({content:read(css)})
  const source=['Tests/Playback/mock.js',...['icons','catalog','routing','cinema','advance','standby','player','shared-progress','watch']
    .map(name=>'Resources/'+name+'.js'),'iPhone/Web/videoMobile.js'].map(read).join('\n;\n')
  await page.addScriptTag({content:source})
  await page.evaluate(({phone,name})=>{
    globalThis.nekoPhone=phone
    globalThis.nekoSession='test'
    globalThis.profileBook={active:name}
    globalThis.sessionItem={title:'Moonlight',number:'3',source:'jk',slug:'night'}
    globalThis.messages=[]
    globalThis.videos=0
    globalThis.notices=[]
    let current=null
    const state=globalThis.testState={remember:true,history:[]}
    const progress=NekoSharedProgress.connect({state,shelf:{reset:rows=>{state.history=rows}},allowed:()=>true,
      completed:r=>!!r?.completed,historyRecord:r=>r,persist:()=>{}})
    globalThis.webkit={messageHandlers:{neko:{postMessage:()=>{}}}}
    globalThis.watch=NekoWatch({
      request:globalThis.sendSocial,profile:()=>name,en:phone,playing:()=>current,allowed:()=>true,
      state:()=>state,progress,icon:nekoIcon,nativeActive:()=>false,
      play:async item=>{
        videos++
        current=item
        run({},{startPaused:true,duo:()=>watch.show(),duoAction:a=>watch.control(a),
          pulse:sample=>watch.pulse({...sample,slug:item.slug,source:item.source,number:item.number})})
        return true
      },
      refresh:()=>document.body.classList.toggle('neko-duo',watch.active()),
      notice:msg=>notices.push(msg),
      react:value=>window.dispatchEvent(new CustomEvent('neko-duo-reaction',{detail:value})),
      sync:data=>window.dispatchEvent(new CustomEvent('neko-sync',{detail:data})),
      next:item=>({...item,number:String(Number(item.number)+1)})
    })
    globalThis.readInbox=async()=>watch.inbox((await sendSocial({op:'state'})).watch)
  },{name:id.name,phone})
  return page
}
async function snap(page,file){
  if(process.env.NEKO_CAPTURE)await page.screenshot({path:path.join(process.env.NEKO_CAPTURE,file+'.png')})
}
const run=async()=>{
  const parent={token:key(),name:'Jhon',scope:key()}
  const sibling={...parent,name:'Luna',scope:key()}
  const friend={token:key(),name:'Noa',scope:key()}
  const local=[]
  let browser
  try{
    for(const profile of [parent,friend]){await send(profile);local.push(profile)}
    const moon=(await send(sibling,{op:'state'})).me
    const code=(await send(parent,{op:'code'})).code
    const guest=(await send(friend,{op:'request',code})).me
    await send(parent,{op:'approve',peer:guest.id})
    browser=await webkit.launch({headless:true,executablePath:process.env.NEKO_WEBKIT})
    const a=await setup(browser,parent),b=await setup(browser,sibling,true),c=await setup(browser,friend,true)
    const accept=async(page,mode=1)=>{
      await page.click('.njw-choices button:nth-child('+mode+')')
      await page.waitForSelector('.njw-dock')
    }
    const join=async(page,choice=1)=>{
      await page.evaluate(()=>readInbox())
      await page.click('.njw-invite button:first-of-type')
      await accept(page,choice)
    }
    await a.evaluate(id=>watch.start('sofa',[id],sessionItem),moon.id)
    await accept(a)
    await join(b)
    await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('En pausa'))
    assert.equal(await b.evaluate(()=>videos),0)
    await b.click('.njw-bar button:first-of-type')
    await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('Juntos'))
    await b.fill('.njw-form input','Salut!')
    await b.press('.njw-form input','Enter')
    await a.waitForFunction(()=>document.querySelector('.njw-log').textContent.includes('Salut!'))
    await b.click('.njw-palette button:last-child')
    await b.click('.njw-palette button:first-child')
    await snap(b,'sofa-phone')
    await a.evaluate(()=>watch.show())
    await snap(a,'sofa-mac')
    await b.evaluate(()=>watch.close())
    assert.equal(await b.evaluate(()=>testState.sharedProgress.length),1)
    await a.waitForFunction(()=>!watch.active())
    await a.evaluate(ids=>watch.start('group',ids,sessionItem),[moon.id,guest.id])
    await accept(a);await join(b);await join(c,2)
    await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('En pausa'))
    await a.click('.njw-bar button:first-of-type')
    await c.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('Together'))
    await c.evaluate(()=>watch.show())
    for(const [width,height] of [[320,568],[390,844],[667,375],[844,390]]){
      await c.setViewportSize({width,height})
      await snap(c,'group-'+width)
      const result=await c.evaluate(()=>{
        const dock=document.querySelector('.njw-dock')
        const r=dock.getBoundingClientRect()
        return r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.left>=0&&r.top>=0&&dock.scrollWidth<=r.width+1&&dock.scrollHeight<=r.height+1
      })
      assert(result,'Room overflow '+width)
    }
    await c.click('.njw-bar button:first-of-type')
    await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('En pausa'))
    await a.evaluate(()=>watch.control({type:'seek',seconds:330}))
    await c.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('5:30'))
    await b.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('5:30'))
    assert.equal(await c.evaluate(()=>testState.history.length),0)
    assert.equal(await b.evaluate(()=>videos),1)
    await a.evaluate(()=>watch.close())
    await b.waitForFunction(()=>!watch.active())
    const confirm=async page=>{
      await page.click('.njw-choices button:first-child')
      await page.waitForSelector('.njw-prompt',{state:'detached'})
    }
    await a.evaluate(id=>watch.retrospective(id,{...sessionItem,number:'4'},42,1410),moon.id)
    await confirm(a)
    await b.evaluate(()=>readInbox())
    await b.click('.njw-invite button:first-of-type')
    await b.locator('.njw-range input').nth(1).fill('39')
    await confirm(b)
    assert.equal(await b.evaluate(()=>testState.history.find(r=>r.number==='4')?.seconds),39)
    await b.evaluate(async()=>watch.undo((await sendSocial({op:'state'})).watch.recent[0]))
    await confirm(b)
    assert.equal(await b.evaluate(()=>testState.history.some(r=>r.number==='4')),false)
    for(const p of [a,b,c])assert.deepEqual(await p.evaluate(()=>errors),[])
    assert.deepEqual(failures,[])
    console.log('OK · Local Worker and WebKit — one screen, two profiles, cross-account group, opt-out, group seek, messages, retrospective edit/undo and four viewport sizes')
  }finally{
    await browser?.close()
    for(const p of local)await send(p,null,'DELETE')
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
