// Pass-and-play test. Only the native bridge, player and small catalog are fixtures.
// No Worker, user account, external images or persistent profile are required.
const {webkit,chromium}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8')
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click()

async function play(browser,en,width){
  const mobile=width<500
  const page=await browser.newPage({
    viewport:{width,height:mobile?680:780},isMobile:mobile,hasTouch:mobile,
    reducedMotion:mobile?'reduce':'no-preference'
  })
  page.setDefaultTimeout(4500)
  const failures=[]
  page.on('pageerror',e=>failures.push(e.message))
  const tr=(es,eng)=>en?eng:es
  await page.route('**/*',route=>{
    if(route.request().url()==='https://local.invalid/')return route.fulfill({
      contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body><main id="home"></main>'
    })
    failures.push(route.request().resourceType())
    return route.abort()
  })
  await page.goto('https://local.invalid/')
  await page.evaluate(({en,mobile})=>{
    globalThis.nekoLanguage=en?'en':'es'
    globalThis.nekoPhone=mobile
  },{en,mobile})
  for(const name of ['app','watch','watchStage','watchMessages','watchBreak','watchStatus','social','match-deck','presence','together']){
    await page.addStyleTag({content:read('Resources/'+name+'.css')})
  }
  if(mobile)await page.addStyleTag({content:read('iPhone/Web/phone.css')})
  for(const name of ['locale','icons','avatars','catalog','cinema','mika-policy','taste','platforms','shared-progress','checkIn','checkInUI','watchStage','watchMessages','watchBreakArt','watchBreak','watchStatus','watch','presence','match-catalog','match-deck','social','together']){
    await page.addScriptTag({content:read('Resources/'+name+'.js')})
  }
  await page.evaluate(en=>{
    const row=slug=>({slug,source:'jk',title:'Series '+slug,year:'2021',runtime:'20 min',genres:['Drama'],presentation:'series'})
    const forbidden={...row('forbidden'),privateVideo:true}
    const state={saved:[],history:[{...row('history'),private:true}],remember:true}
    const index=['cloud','comet','moon'].map(row).concat(forbidden)
    globalThis.NekoExplore={index:()=>index}
    globalThis.nekoSession='local-room'
    globalThis.profileBook={active:'host',profiles:[{id:'host',name:'Sol',avatar:2,color:5},{id:'guest',name:'Mochi',avatar:3,color:4}]}
    const events=globalThis.events={bridge:[],launch:[],resolve:[],persistence:0}
    globalThis.webkit={messageHandlers:{nekoAccount:{postMessage:async message=>{
      events.bridge.push(message)
      return {ok:false}
    }}}}
    let playing=null
    const persist=()=>{events.persistence++}
    globalThis.together=NekoTogether({
      en,icon:nekoIcon,notice:()=>{},state,playing:()=>playing,holding:()=>false,
      resolve:async r=>{events.resolve.push(r.title);return {...r,number:'1'}},
      launch:async r=>{playing=r;events.launch.push(r.title)},
      poster:()=>'',allowed:r=>NekoTaste.allowed(r),save:persist,persist,completed:r=>r?.completed,
      historyRecord:r=>r,shelf:{reset:rows=>{state.history=rows}}
    })
    together.home(document.querySelector('#home'))
    return together.open()
  },en)
  const title=page.locator('.nmd-title')
  const undo=page.locator('.nmd-undo')
  const start=async()=>{
    await click(page,tr('Ver juntos','Watch together'))
    await click(page,'Mochi')
    await page.locator('.nsx-sparkLink').click()
    await title.waitFor()
    assert(await undo.isDisabled())
    assert.match(await page.locator('.nmd-who').textContent(),/Sol/)
  }
  const decide=async yes=>{
    const old=await title.textContent()
    await click(page,yes?tr('Me apunto','I’m in'):tr('Paso','Pass'))
    await page.waitForFunction(old=>document.querySelector('.nmd-title')?.textContent!==old,old)
    return old
  }
  const handoff=async()=>{
    assert.equal(await page.locator('.nmd-win').textContent(),tr('Pásale el turno','Pass it on'))
    await page.keyboard.press('Control+z')
    assert.doesNotMatch(await page.locator('.nsx-social').innerHTML(),/Series |nmd-undo|nmd-title|nmd-winner/)
    await click(page,tr('Empezar mi turno','Start my turn'))
    assert.match(await page.locator('.nmd-who').textContent(),/Mochi/)
    assert(await undo.isDisabled(),'The guest cannot undo a previous turn')
    assert.equal(await page.locator('.nmd-format,.nmd-mine').count(),0)
  }
  await start()
  const first=await title.textContent()
  await page.locator('.nmd-format').selectOption('movie')
  assert.equal(await title.count(),0)
  await click(page,tr('Mostrar todo','Show all'))
  assert.equal(await title.textContent(),first)
  await click(page,tr('Sobre este título','About this title'))
  await page.keyboard.press('Escape')
  await page.locator('.nmd-like').waitFor()
  if(mobile){
    await decide(true)
  }else{
    const drag=async(dx,dy)=>{
      const r=await page.locator('.nmd-cover').boundingBox()
      const x=r.x+r.width/2,y=r.y+r.height/2
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+dx,y+dy,{steps:6})
      await page.mouse.up()
    }
    await drag(8,3)
    await drag(10,66)
    assert.equal(await title.textContent(),first)
    assert(await undo.isDisabled(),'Taps and vertical scrolling must not cast a vote')
    await drag(142,0)
    await page.waitForFunction(first=>document.querySelector('.nmd-title')?.textContent!==first,first)
  }
  assert(await undo.isEnabled())
  await undo.click()
  assert.equal(await title.textContent(),first)
  const host=[await decide(true),await decide(false),await decide(true)]
  assert.deepEqual(host.slice().sort(),['Series cloud','Series comet','Series moon'])
  await handoff()
  const guest=[await decide(false),await decide(true),await decide(false)]
  assert.deepEqual(guest,host,'Both turns get the same editions in the same order')
  assert.equal(await page.locator('.nmd-win').textContent(),tr('Sin coincidencias','No matches yet'))
  assert.doesNotMatch(await page.locator('.nmd-deck').innerHTML(),/Series /)
  await click(page,tr('Volver a elegir','Play again'))
  assert.equal(await title.textContent(),first)
  assert(await undo.isDisabled())
  if(mobile){
    // Two matches allow a random tiebreaker. The third title was not selected
    // by both people and cannot appear in either the shortlist or the draw.
    await decide(true);await decide(true);await decide(false)
    await handoff()
    await decide(true);await decide(true);await decide(true)
    assert.deepEqual(await page.locator('.nmd-rowInfo strong').allTextContents(),host.slice(0,2))
    const draw=async()=>{
      await page.locator('.nmd-lucky').click()
      const winner=await page.locator('.nmd-winner').textContent()
      assert(host.slice(0,2).includes(winner))
      await click(page,tr('Ver resultados','See results'))
      return winner
    }
    assert.notEqual(await draw(),await draw())
    await click(page,tr('Volver a elegir','Play again'))
  }
  await decide(true)
  await click(page,tr('Cerrar','Close'))
  await page.evaluate(()=>together.open())
  await start()
  assert.equal(await title.textContent(),first)
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(first=>document.querySelector('.nmd-title')?.textContent!==first,first)
  assert.equal(await title.textContent(),host[1])
  await decide(true);await decide(true)
  await handoff()
  await decide(true);await decide(true)
  assert.equal(await page.locator('.nmd-reveal,.nmd-winner').count(),0,'No early match reveals')
  await decide(false)
  assert.equal(await page.locator('.nmd-winner').textContent(),host[1])
  for(const value of [host[0],host[2]])assert(!(await page.locator('.nmd-deck').innerHTML()).includes(value))
  assert.deepEqual(await page.evaluate(()=>({
    calls:events.bridge.map(m=>m.body),persistence:events.persistence,launch:events.launch,
    local:localStorage.length,session:sessionStorage.length
  })),{calls:[{op:'localRead'}],persistence:0,launch:[],local:0,session:0})
  await click(page,tr('Ver juntos','Watch together'))
  await page.locator('.nt-confirm').waitFor()
  assert.match(await page.locator('.nt-confirm').textContent(),/Mochi/)
  assert.doesNotMatch(await page.locator('.nt-confirm').innerHTML(),/Series /)
  assert.deepEqual(await page.evaluate(()=>events.launch),[])
  await click(page,tr('Solo acompañar','Just watch'))
  await page.waitForFunction(()=>together.active())
  assert.deepEqual(await page.evaluate(()=>[events.resolve,events.launch]),[[host[1]],[host[1]]])
  assert.deepEqual(failures,[])
  console.log('Local match passed',en?'en':'es',width)
  await page.close()
}

async function main(){
  const browser=await (process.env.NEKO_CHROME?chromium.launch({channel:'chrome'}):webkit.launch({executablePath:process.env.NEKO_WEBKIT}))
  try{
    for(const en of [false,true])for(const width of [390,1080])await play(browser,en,width)
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1})
