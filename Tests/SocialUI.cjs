// Browser to local Worker integration. This test never connects to a remote service.
const {webkit,chromium}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {randomBytes}=require('node:crypto')
const api=process.env.NEKO_TEST_API||'http://127.0.0.1:8753'
if(!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(api))throw Error('Local test server required')
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')
const nonce=()=>randomBytes(32).toString('base64url')
const errors=[]
// Invoke the app's actual Core Image generator and decoder on macOS.
const nativeQR=body=>{
  if(process.platform!=='darwin')return {ok:false}
  const source=read('Sources/Together.swift')
  const start=source.indexOf('enum SocialQR {')
  assert(start>=0)
  const command=['import Foundation','import CoreImage','import ImageIO',
    source.slice(start,source.indexOf('#endif',start)),
    'let request = try! JSONSerialization.jsonObject(with:Data(base64Encoded:"'+Buffer.from(JSON.stringify(body)).toString('base64')+'")!) as! [String:Any]',
    'print(String(data:try! JSONSerialization.data(withJSONObject:SocialQR.process(request)),encoding:.utf8)!)'
  ].join('\n')
  // Keep the browser bridge responsive while Swift loads Core Image.
  return new Promise((resolve,reject)=>{
    const child=require('node:child_process').execFile('swift',['-'],{timeout:30000},(error,output)=>{
      if(error)return reject(error)
      try{resolve(JSON.parse(output))}catch(err){reject(err)}
    })
    child.stdin.on('error',reject)
    child.stdin.end(command)
  })
}
async function send(token,route,method,body,scope){
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'}
  if(scope)headers['X-Neko-Profile']=scope
  const response=await fetch(api+'/v1/'+route,{method,headers,redirect:'error',body:body?JSON.stringify(body):undefined})
  if(route==='account')assert(response.ok,'Account '+method+' failed: '+response.status)
  return response.json()
}
const profile=(name,token,avatar)=>({name,avatar,token,scope:nonce()})
const call=(p,fields)=>send(p.token,'social','POST',{name:p.name,avatar:p.avatar,...fields},p.scope)
const button=(p,name)=>p.getByRole('button',{name,exact:true})
async function click(p,name){
  await button(p,name).first().click()
  await p.waitForFunction(()=>!document.querySelector('.nsx-social[aria-busy=true]'))
}
const screenshot=async(p,name)=>{
  if(process.env.NEKO_CAPTURE)await p.screenshot({path:path.join(process.env.NEKO_CAPTURE,'social-'+name+'.png')})
}
async function page(browser,who,en,width){
  const page=await browser.newPage({viewport:{width,height:width<500?800:780},reducedMotion:'reduce'})
  page.setDefaultTimeout(5000)
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  await page.route('**/*',route=>route.abort())
  await page.exposeFunction('nativeQR',nativeQR)
  await page.exposeFunction('socialRequest',async body=>{
    if(body.op==='list'&&process.env.NEKO_DELAY_LIST)await new Promise(done=>setTimeout(done,600))
    const result=await call(who,body)
    if(who.legacySummary)for(const person of result.contacts||[]){
      delete person.listSize
      delete person.hasArchive
    }
    return result
  })
  await page.setContent('<!doctype html><html lang="'+(en?'en':'es')+'"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="home"></main></body></html>')
  for(const file of ['Resources/app.css','Resources/watch.css','Resources/watchStage.css','Resources/watchMessages.css','Resources/watchBreak.css','Resources/social.css','Resources/match-deck.css','Resources/presence.css','Resources/together.css',...(width<500?['iPhone/Web/phone.css']:[])])await page.addStyleTag({content:read(file)})
  const display=fs.readFileSync(path.resolve(__dirname,'../Web/assets/barlow.woff2')).toString('base64')
  await page.addStyleTag({content:"@font-face{font-family:'Neko Display';font-style:italic;font-weight:900;src:url(data:font/woff2;base64,"+display+") format('woff2')}"})
  assert.equal(await page.evaluate(async()=>(await document.fonts.load('italic 900 20px "Neko Display"')).length),1)
  await page.evaluate(en=>{globalThis.nekoLanguage=en?'en':'es'},en)
  for(const file of ['locale','icons','avatars','catalog','cinema','mika-policy','taste','platforms','shared-progress','checkIn','checkInUI','watchStage','watchMessages','watchBreakArt','watchBreak','watch','presence','match-catalog','match-deck','social','together'])await page.addScriptTag({content:read('Resources/'+file+'.js')})
  await page.evaluate(({name,en})=>{
    const item={title:'Orbit',year:'2020',source:'jk',slug:'orbit',runtime:'21 min',number:'2',genres:['Drama'],seconds:99,duration:1260,stream:'https://example.invalid'}
    const state={saved:[item],history:[item],remember:true,sharedBookmarks:[{profile:'other',item,seconds:17}]}
    globalThis.item=item
    globalThis.nekoSession='local'
    globalThis.profileBook={active:'mine',profiles:[{name,id:'mine',avatar:2,color:5},{name:'Tama',id:'other',avatar:3}]}
    // Replace only the native bridge, retaining the coordinator and real Worker.
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{globalThis.copied=s}}})
    const status={linked:true,busy:false}
    const listeners=new Set()
    const account={status,subscribe:f=>{listeners.add(f);f(status);return ()=>listeners.delete(f)}}
    globalThis.setLink=(linked,busy=false)=>{
      Object.assign(status,{linked,busy})
      listeners.forEach(f=>f(status))
    }
    const settings=()=>{
      const panel=document.createElement('dialog')
      panel.id='account'
      document.body.append(panel)
      panel.showModal()
      panel.onclose=()=>panel.remove()
      return panel
    }
    globalThis.friendActions=[]
    globalThis.webkit={messageHandlers:{nekoAccount:{postMessage:async({action,body,method,handle})=>{
      if(action==='friendOutput'){
        friendActions.push({method,handle})
        return {ok:method==='share'}
      }
      if(action!=='social'||body.op==='localRead')return {ok:false}
      if(body.op==='qr')return nativeQR(body)
      if(body.op==='friendLink'||body.op==='friendPreview')friendActions.push(body)
      return socialRequest(body)
    }}}}
    const socialModule=NekoSocial
    globalThis.NekoSocial=api=>(globalThis.social=socialModule(api))
    let playing=null
    globalThis.together=NekoTogether({
      en,icon:nekoIcon,notice:()=>{},account,settings,roomLink:()=>{globalThis.privateRoom=true},playing:()=>playing,
      quick:()=>{globalThis.household=true},native:()=>{globalThis.temporary=true},holding:()=>false,state,allowed:r=>NekoTaste.allowed(r),detail:()=>{},
      resolve:async r=>({...r,number:'2',next:'3'}),launch:async(r,seconds)=>{playing=r;globalThis.launchAt=seconds},
      poster:()=>'',save:()=>{},persist:()=>{},completed:r=>r?.completed,historyRecord:r=>r,
      shelf:{reset:rows=>{state.history=rows}}
    })
    together.home(document.querySelector('#home'))
    together.open()
  },{name:who.name,en})
  await page.waitForFunction(()=>document.querySelector('.nsx-scroll .nsx-entry, .nsx-scroll .nsx-empty'))
  return page
}
async function checkRoomHover(p,label){
  // Opening a connected room queues a refresh that can replace its controls.
  await p.evaluate(()=>social.refresh())
  const launch=button(p,label)
  await launch.waitFor({state:'visible'})
  const surface=()=>p.evaluate(()=>{
    const el=document.querySelector('.nsx-social[open] .nsx-launch')
    const css=getComputedStyle(el)
    return {color:css.color,arrow:getComputedStyle(el.querySelector('.glyph-right')).color,
      texture:css.backgroundImage,fill:css.backgroundColor,width:el.clientWidth,height:el.clientHeight}
  })
  await p.mouse.move(0,0)
  const idle=await surface()
  assert.match(idle.texture,/gradient/)
  assert.equal(await launch.getAttribute('title'),null)
  await launch.hover()
  await launch.evaluate(async el=>{await Promise.all(el.getAnimations().map(a=>a.finished))})
  const hover=await surface()
  assert(await launch.evaluate(el=>el.matches(':hover')))
  assert.match(hover.fill,/^rgb\(/,'The illustrated action must keep an opaque fill on hover')
  for(const key of ['texture','color','arrow','width','height'])assert.equal(hover[key],idle[key],key)
  await p.mouse.move(0,0)
}
const current=async p=>p.evaluate(async()=>{await social.refresh()})
async function sharedShelves(mac,guest,mobile,a,b){
  // Listing people, choosing a recipient and backing out must never add a title.
  await click(mobile,'Lists')
  await button(mobile,'Add a friend').waitFor()
  await button(mobile,'My QR and link').waitFor()
  await screenshot(mobile,'lists-empty')
  await click(mobile,'Friends')
  await click(mac,'Listas')
  await click(mac,'Crear lista con Rayo')
  await screenshot(mac,'create-list')
  await click(mac,'Volver')
  const me=(await call(a,{op:'state'})).me.id
  const shared=()=>call(b,{op:'list',peer:me})
  assert.deepEqual((await shared()).items,[])
  await click(mac,'Crear lista con Rayo')
  await click(mac,'Añadir Orbit')
  await mac.locator('.nsx-shared').waitFor()
  const first=await shared()
  assert.equal(first.items.length,1)
  assert(!('stream' in first.items[0])&&!('seconds' in first.items[0]))
  await current(mac)
  assert.match(await mac.locator('.nsx-status').innerText(),/Rayo/)
  await click(mac,'Volver')
  await button(mac,'Abrir lista con Rayo').waitFor()
  // An old server hides unpinned previews. Unknown counts must never
  // turn an existing list into a new one or hide its contents.
  b.legacySummary=true
  await guest.evaluate(()=>together.lists())
  await current(guest)
  await button(guest,'Open list with Yuki').waitFor()
  assert.equal(await button(guest,'Start list with Yuki').count(),0)
  b.legacySummary=false
  await current(guest)
  await guest.locator('.nsx-directoryRow').filter({hasText:'1 title'}).waitFor()
  const base=guest.viewportSize()
  for(const width of [320,375,600,620]){
    await guest.setViewportSize({width,height:568})
    await guest.evaluate(()=>document.documentElement.style.setProperty('--native-scale','1.35'))
    const overflow=await guest.evaluate(async()=>{
      await document.fonts.ready
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      return [...document.querySelectorAll('.nsx-tab,.nsx-scroll,.nsx-social,.nsx-directoryRow')]
        .filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>[n.className,n.clientWidth,n.scrollWidth])
    })
    assert.deepEqual(overflow,[],'Shared list overflow '+width+' '+JSON.stringify(overflow))
  }
  await guest.evaluate(()=>document.documentElement.style.removeProperty('--native-scale'))
  await guest.setViewportSize(base)
  await screenshot(guest,'lists-mobile')
  await click(guest,'Add to list with Yuki')
  await guest.locator('.nsx-results button:disabled').filter({hasText:'Orbit'}).waitFor()
  await click(guest,'Back')
  await guest.evaluate(()=>{setLink(false);together.lists({...item,slug:'comet',title:'Comet'})})
  await click(guest,'Connect my profile')
  await guest.evaluate(()=>setLink(true,true))
  assert(await guest.locator('#account[open]').isVisible())
  await guest.evaluate(()=>setLink(true))
  await guest.locator('.nsx-social[data-page="lists"] .nsx-selected').filter({hasText:'Comet'}).waitFor()
  await button(guest,'Add to list with Yuki').waitFor()
  await screenshot(guest,'list-add-mobile')
  assert.equal((await shared()).items.length,1)
  await click(guest,'Add to list with Yuki')
  await guest.locator('.nsx-shared').filter({hasText:'Comet'}).waitFor()
  const second=await shared()
  assert.equal(second.items.length,2)
  await current(mac)
  await click(mac,'Abrir lista con Rayo')
  await mac.locator('.nsx-shared').filter({hasText:'Comet'}).waitFor()
  await click(mac,'Añadir título')
  assert(await mac.locator('.nsx-results button').filter({hasText:'Orbit'}).isDisabled())
  await click(mac,'Volver')
  await click(mac,'Volver')
  for(const row of second.items)assert((await call(b,{op:'archive',peer:me,key:row.key,value:true})).ok)
  await current(mac)
  await click(mac,'Abrir lista con Rayo')
  await button(mac,'Restaurar').first().waitFor()
  await click(mac,'Volver')
  for(const row of second.items)assert((await call(b,{op:'drop',peer:me,key:row.key})).ok)
  await current(mac)
  await button(mac,'Crear lista con Rayo').waitFor()
  await click(mac,'Amigos')
}
// Two authenticated clients use the real list service. Keep the catalog
// small and deterministic for a reproducible, cross-language gesture test.
async function tryDeck(mac,mobile,a,c){
  const me=(await call(a,{op:'state'})).me.id
  const peer=(await call(c,{op:'state'})).me.id
  const entries=()=>call(c,{op:'list',peer:me})
  const own=()=>call(a,{op:'list',peer})
  for(const p of [mac,mobile]){
    await p.evaluate(()=>{
      const catalog=Array.from({length:6},(_,i)=>({
        title:'Sky '+i,slug:'sky-'+i,source:'jk',year:2020+i,
        runtime:'23 min',type:'Serie',genres:['Drama'],poster:'',stream:'private'
      }))
      globalThis.NekoExplore={index:()=>catalog}
    })
  }
  await mac.evaluate(peer=>social.open(null,{tab:'pair',peer}),peer)
  await mac.locator('.nsx-sparkLink').click()
  await mac.locator('.nmd-cover').waitFor()
  await click(mac,'Invitar a la ronda a Mochi')
  await mobile.evaluate(()=>social.open(null,{tab:'inbox'}))
  await current(mobile)
  const invite=(await call(c,{op:'state'})).inbox.find(row=>row.kind==='sparkInvite')
  assert(invite&&!invite.item&&!invite.votes&&!invite.sparks)
  await click(mobile,'Open round')
  await mobile.locator('.nmd-cover').waitFor()
  assert.equal((await call(c,{op:'state'})).inbox.length,0)
  const title=p=>p.locator('.nmd-title').innerText()
  const first=await title(mac)
  assert.equal(first,await title(mobile))
  await click(mac,'Sobre este título')
  await mac.keyboard.press('ArrowRight')
  await click(mac,'Volver a la carta')
  assert.equal((await own()).sparks.length,0)
  await mac.keyboard.press('ArrowLeft')
  assert.notEqual(await title(mac),first)
  await click(mac,'Deshacer')
  assert.equal(await title(mac),first)
  const area=await mac.locator('.nmd-cover').boundingBox()
  const x=area.x+area.width/2,y=area.y+area.height/2
  const drag=async(dx,dy)=>{
    await mac.mouse.move(x,y)
    await mac.mouse.down()
    await mac.mouse.move(x+dx,y+dy,{steps:8})
    await mac.mouse.up()
  }
  await drag(8,62)
  await drag(25,0)
  assert.equal(await title(mac),first)
  await drag(135,-9)
  await mac.waitForFunction(()=>document.querySelector('.nmd-undo:enabled'))
  const privateList=await own()
  assert.equal(privateList.sparks.length,1)
  assert(!('stream' in privateList.sparks[0]))
  assert.equal((await entries()).sparks.length,0)
  assert.equal((await entries()).items.length,0)
  await click(mac,'Deshacer')
  assert.equal((await own()).sparks.length,0)
  await click(mac,'Me apunto')
  await click(mobile,'I’m in')
  await mobile.locator('.nmd-reveal').waitFor()
  await current(mac)
  await mac.locator('.nmd-reveal').waitFor()
  const match=await entries()
  assert.equal(match.items.length,1)
  assert.equal(match.items[0].match,true)
  assert.equal((await own()).sparks.length,0)
  await click(mac,'Ver juntos')
  assert.match(await mac.locator('.nsx-social[data-page=watch] .nsx-info').first().innerText(),/Sky /)
  await click(mac,'Volver')
  await mac.locator('.nmd-reveal').waitFor()
  await click(mobile,'Undo')
  await current(mac)
  assert.equal(await mac.locator('.nmd-reveal').count(),0)
  assert.equal((await own()).items[0].match,false)
  assert.equal((await own()).items[0].vote,true)
  await click(mac,'Mis votos')
  await mac.locator('.nmd-row .nmd-undo').click()
  await mac.waitForFunction(()=>!document.querySelector('.nmd-row'))
  assert.equal((await own()).items[0].vote,false)
  for(const p of [mac,mobile])await p.evaluate(()=>social.close())
  const latest=await own()
  const clean=await call(a,{op:'drop',key:latest.items[0].key,peer,revision:latest.revision})
  assert.equal(clean.items.length,0)
  await mobile.evaluate(()=>social.open(null,{tab:'people'}))
  await current(mobile)
}
async function run(){
  const tokens=[nonce(),nonce()]
  const browser=await (process.env.NEKO_CHROME?chromium.launch({channel:'chrome'}):webkit.launch({executablePath:process.env.NEKO_WEBKIT}))
  const a=profile('Yuki',tokens[0],4),b=profile('Rayo',tokens[0],3),c=profile('Mochi',tokens[1],1)
  const accounts=[]
  try{
    for(const t of tokens){await send(t,'account','POST');accounts.push(t)}
    const mac=await page(browser,a,false,1080)
    const guest=await page(browser,b,true,375)
    const mobile=await page(browser,c,true,390)
    await current(mac)
    assert.equal(await mac.locator('.nsx-entry .nsx-person').count(),1)
    assert.equal(await mobile.locator('.nsx-entry .nsx-person').count(),0)
    await click(guest,'Watch together')
    await guest.locator('.nsx-resume').first().click()
    assert(await guest.locator('.nt-confirm .neko-avatar').isVisible())
    await screenshot(guest,'consent')
    await click(guest,'Just watch')
    await guest.waitForFunction(()=>together.active())
    assert.equal(await guest.evaluate(()=>launchAt),17)
    await guest.evaluate(()=>together.people())
    await click(guest,'Watch together')
    await button(guest,'Sleep check-ins').waitFor()
    await click(guest,'Cancel')
    assert(await guest.evaluate(()=>together.active()&&!social.isOpen()))
    await guest.evaluate(()=>{together.stop();together.open()})
    await click(guest,'Invite household')
    assert.equal(await guest.evaluate(()=>household),true)
    await guest.evaluate(()=>together.open())
    await checkRoomHover(guest,'Create private room')
    await click(guest,'Create private room')
    assert.equal(await guest.evaluate(()=>privateRoom),true)
    await guest.evaluate(()=>together.open())
    await click(guest,'Join by link or QR')
    assert.equal(await guest.evaluate(()=>temporary),true)
    await guest.evaluate(()=>together.open())
    await screenshot(guest,'rooms')
    await screenshot(mobile,'empty')
    await sharedShelves(mac,guest,mobile,a,b)
    const initial=(await call(a,{op:'state'})).me.friendCode
    assert.match(initial,/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/)
    assert.notEqual((await call(b,{op:'state'})).me.friendCode,initial)
    await click(mac,'Mi QR y enlace')
    await click(mac,'Cambiar mi ID')
    await click(mac,'Generar nuevo ID')
    const code=(await call(a,{op:'state'})).me.friendCode
    assert.notEqual(initial,code)
    const grouped=code.slice(0,5)+'-'+code.slice(5)
    let image
    if(process.platform==='darwin'){
      const qr=mac.locator('.nsx-qr img')
      await qr.waitFor({timeout:30000})
      image=Buffer.from((await qr.getAttribute('src')).split(',')[1],'base64')
      assert.equal((await nativeQR({image:image.toString('base64')})).value,'neko-pocket://friend/'+code)
      await screenshot(mac,'friend-qr')
      const desktop=mac.viewportSize()
      for(const [width,height] of [[320,568],[390,844],[844,390]]){
        await mac.setViewportSize({width,height})
        assert(await mac.evaluate(()=>[...document.querySelectorAll('.nsx-scroll,.nsx-social,.nsx-ticket,.nsx-holder')].every(n=>n.scrollWidth<=n.clientWidth+1)),'Friend pass overflow '+width)
        const picture=await qr.screenshot()
        assert.equal((await nativeQR({image:picture.toString('base64')})).value,'neko-pocket://friend/'+code)
        await screenshot(mac,'pass-'+width)
      }
      await mac.setViewportSize(desktop)
    }
    await mac.getByRole('button',{name:'Copiar enlace'}).evaluate(b=>b.click())
    assert.deepEqual(await mac.evaluate(()=>friendActions),[])
    await click(mac,'Copiar enlace')
    const link=await mac.evaluate(()=>copied)
    assert.match(link,/^https:\/\/neko\.akadoshingames\.co\/friend\/[A-F0-9]{32}$/)
    const handle=link.split('/').at(-1)
    await click(mac,'Compartir')
    assert.deepEqual(await mac.evaluate(()=>friendActions),[
      {op:'friendLink',code,color:5},{method:'copy',handle},
      {op:'friendLink',code,color:5},{method:'share',handle}
    ])
    assert.match(await mac.locator('.nsx-idSheet').innerText(),/nombre y avatar/)
    await click(mac,'Volver')
    await click(mac,'Copiar mi ID de amigo · '+grouped)
    assert.equal(await mac.evaluate(()=>copied),grouped)
    await click(mobile,'Add a friend')
    const address=mobile.getByLabel('Friend ID or link')
    assert.equal(await address.inputValue(),'')
    assert(await button(mobile,'Send request').isDisabled())
    await address.fill(link.slice(0,-1))
    await address.fill(handle)
    assert.deepEqual(await mobile.evaluate(()=>friendActions),[])
    await address.fill(link+'/?lang=es')
    await mobile.locator('.nsx-recipient .neko-avatar').waitFor()
    assert.equal(await mobile.locator('.nsx-recipient strong').innerText(),'Yuki')
    assert.equal(await mobile.locator('.nsx-recipient rect').first().getAttribute('fill'),'#a0dc65')
    await screenshot(mobile,'invitation')
    await click(mobile,'Use another ID')
    assert.equal(await address.inputValue(),'')
    await address.fill('neko1-local-test-key')
    assert.equal(await address.inputValue(),'')
    await address.fill((await call(c,{op:'state'})).me.friendCode)
    await click(mobile,'Send request')
    assert.match(await mobile.locator('.nsx-error').innerText(),/your own ID/)
    assert.equal((await call(c,{op:'state'})).requests.length,0)
    await address.fill(initial)
    await click(mobile,'Send request')
    await mobile.locator('.nsx-error').waitFor()
    if(image){
      const choose=mobile.waitForEvent('filechooser')
      await click(mobile,'Read a QR code')
      await (await choose).setFiles({name:'friend.png',mimeType:'image/png',buffer:image})
      await mobile.waitForFunction(id=>document.querySelector('#nsx-add').value===id,grouped,{timeout:30000})
    }
    await mobile.evaluate(value=>{setLink(false);together.friendCode(value)},code)
    assert.equal(await mobile.getByLabel('Friend ID or link').inputValue(),grouped)
    await screenshot(mobile,'pending')
    await click(mobile,'Connect and continue')
    await mobile.evaluate(()=>setLink(true,true))
    assert.equal(await mobile.locator('#account[open]').count(),1)
    await mobile.evaluate(()=>setLink(true,false))
    await mobile.getByLabel('Friend ID or link').waitFor()
    await mobile.locator('.nsx-passport').waitFor()
    assert.equal(await mobile.getByLabel('Friend ID or link').inputValue(),grouped)
    assert.equal((await call(a,{op:'state'})).requests.length,0)
    await screenshot(mobile,'add')
    // Account status can arrive after a cold URL launch.
    await mobile.evaluate(value=>{setLink(false,true);together.friendCode(value);setLink(true,false)},handle)
    await mobile.locator('.nsx-recipient .neko-avatar').waitFor()
    assert.equal(await mobile.locator('.nsx-recipient strong').innerText(),'Yuki')
    assert.equal((await call(a,{op:'state'})).requests.length,0)
    await click(mobile,'Send request')
    await current(mac)
    await screenshot(mac,'pending-inbox')
    await mac.locator('.nsx-tabs .nsx-tab').last().click()
    await screenshot(mac,'approve')
    await click(mac,'Bloquear')
    assert(await button(mac,'Confirmar bloqueo').isVisible())
    assert.equal((await call(a,{op:'state'})).requests.length,1)
    await click(mac,'Cancelar')
    await click(mac,'Aceptar')
    await mac.locator('.nsx-tabs .nsx-tab').first().click()
    await current(mobile)
    await mobile.locator('.nsx-tabs .nsx-tab').first().click()
    await click(mac,'Fijar a Mochi')
    await screenshot(mac,'people')
    await screenshot(mobile,'people-mobile')
    for(const p of [mobile,mac]){
      const width=p.viewportSize().width
      const height=p.viewportSize().height
      await p.setViewportSize({width:320,height:600})
      await screenshot(p,p===mobile?'people-compact':'personas-compact')
      assert(await p.evaluate(()=>new Set([...document.querySelectorAll('.nsx-head .nsx-tab')].map(n=>n.offsetTop)).size===1),'Friend tabs fit a single row')
      await p.setViewportSize({width,height})
    }
    await click(mac,'Listas')
    await screenshot(mac,'lists')
    await click(mac,'Amigos')
    await tryDeck(mac,mobile,a,c)
    await mac.evaluate(()=>social.share(item))
    await mac.locator('.nsx-entry').filter({hasText:'Mochi'}).getByRole('button',{name:'Enviar ficha'}).click()
    await mac.waitForFunction(()=>document.querySelector('.nsx-status').textContent.includes('Mochi'))
    await current(mobile)
    const own=await call(a,{op:'state'}),peer=await call(c,{op:'state'})
    assert.equal(peer.inbox.length,1)
    assert.equal(peer.inbox[0].item.slug,'orbit')
    assert(!('stream' in peer.inbox[0].item)&&!('seconds' in peer.inbox[0].item))
    assert.deepEqual((await call(b,{op:'state'})).inbox,[])
    await mac.locator('.nsx-entry').filter({hasText:'Mochi'}).getByRole('button',{name:'Añadir a la lista'}).click()
    await button(mac,'Ver hoy').waitFor()
    assert.equal(await mac.locator('.nsx-entry').filter({hasText:'Orbit'}).count(),1)
    assert.match(await mac.locator('.nsx-shared .nsx-info').innerText(),/Episodio 2/)
    await mac.locator('.nsx-sparkLink').click()
    await mac.locator('.nmd-title').waitFor()
    assert.match(await mac.locator('.nmd-title').textContent(),/Orbit/)
    await click(mac,'Me apunto')
    await click(mac,'Deshacer')
    await click(mac,'Volver')
    await click(mac,'Ver hoy')
    const peerView=await call(c,{op:'list',peer:own.me.id})
    assert.equal(peerView.items[0].vote,false)
    assert.equal(peerView.items[0].match,false)
    await mobile.locator('.nsx-person').filter({hasText:'Yuki'}).click()
    assert.equal(await mobile.locator('.nsx-shared').filter({hasText:/Sky /}).count(),0)
    await mobile.locator('.nsx-shared').filter({hasText:'Orbit'}).getByRole('button',{name:'Watch today'}).click()
    await mobile.waitForFunction(()=>!document.querySelector('.nsx-social[aria-busy=true]'))
    await current(mac)
    await mac.getByText(/¡Coincidencia!/).first().waitFor()
    await screenshot(mobile,'match')
    await click(mac,'Opciones de Orbit')
    await click(mac,'Reservar')
    await current(mac)
    assert.deepEqual(await mac.evaluate(()=>social.reserved(item)),['Mochi'])
    await mobile.evaluate(()=>together.lists())
    await current(mobile)
    await click(mobile,'Open list with Yuki')
    await mobile.locator('.nsx-shared').filter({hasText:'Orbit'}).waitFor()
    await click(mac,'Mika para dos')
    await mac.getByText('Los dos la eligieron').waitFor()
    await screenshot(mac,'picks')
    await click(mac,'Volver')
    await mac.locator('.nsx-entry').filter({hasText:'Orbit'}).last().getByRole('button',{name:'Ver juntos'}).click()
    await click(mac,'Grupo')
    await screenshot(mac,'group')
    const guests=mac.locator('.nsx-guestsList .nsx-person')
    assert.equal(await mac.locator('.nsx-guests').innerText(),'1 / 3')
    const size=mac.viewportSize()
    await mac.setViewportSize({width:320,height:568})
    const submit=button(mac,'Crear sala')
    const rect=await submit.boundingBox()
    assert(rect&&rect.x>=0&&rect.y>=0&&rect.x+rect.width<=320&&rect.y+rect.height<=568)
    await guests.filter({hasText:'Mochi'}).click()
    assert(await submit.isDisabled())
    assert.equal(await mac.locator('.nsx-guests').innerText(),'0 / 3')
    await guests.filter({hasText:'Mochi'}).click()
    assert(await submit.isEnabled())
    await mac.setViewportSize(size)
    await click(mac,'Crear sala')
    await mac.getByRole('heading',{name:'Sala compartida'}).waitFor()
    await click(mac,'Invitar sin guardar')
    await mac.waitForFunction(()=>together.active())
    await mobile.evaluate(()=>social.close())
    await current(mobile)
    await mobile.getByRole('button',{name:/^Invitation from Yuki/}).click()
    await click(mobile,'Join without saving')
    await mobile.waitForFunction(()=>together.active())
    for(const p of [mac,mobile])await p.evaluate(()=>{
      globalThis.sync=[]
      addEventListener('neko-sync',e=>sync.push(e.detail))
      together.pulse({...item,mode:'media',waiting:false})
    })
    await mac.evaluate(()=>together.control({type:'play',seconds:0,speed:1}))
    await mobile.waitForFunction(()=>sync.at(-1)?.paused===false)
    await mac.evaluate(()=>together.control({type:'pause',seconds:3,speed:1}))
    await mobile.waitForFunction(()=>sync.at(-1)?.paused===true)
    assert.equal((await call(c,{op:'state'})).watch.live.length,1)
    assert.equal((await call(b,{op:'state'})).watch.live.length,0)
    await mac.evaluate(()=>together.people())
    await click(mac,'Ver juntos')
    await mac.locator('body.njw-expanded .njw-dock').waitFor()
    assert(await mac.evaluate(()=>together.active()&&!social.isOpen()))
    await mobile.evaluate(()=>together.stop())
    await mac.evaluate(()=>together.stop())
    await mobile.evaluate(()=>together.open())
    await mac.evaluate(()=>together.share(item))
    await click(mac,'Invitar a Mochi')
    await click(mac,'Proponer hora')
    const date=mac.locator('#nsx-date')
    await click(mac,'En 30 min')
    const minutes=await date.evaluate(n=>(Date.parse(n.value)-Date.now())/60000)
    assert(minutes>28&&minutes<=30)
    await click(mac,'Mañana, 8 p. m.')
    assert((await date.inputValue()).endsWith('T20:00'))
    assert((await mac.locator('.nsx-scroll [aria-live=polite]').innerText()).length>10)
    await click(mac,'En una hora')
    await click(mac,'Proponer esta hora')
    assert((await call(c,{op:'state'})).inbox.some(x=>x.kind==='schedule'))
    await click(mac,'Cerrar')
    await mac.locator('.nsx-railTitle').waitFor()
    await mac.locator('.nsx-railTitle').click()
    await click(mac,'Opciones de esta persona')
    await click(mac,'Bloquear')
    await click(mac,'Cancelar')
    assert.equal(await mac.getByRole('switch',{name:/Fijar en mi inicio/}).getAttribute('aria-checked'),'true')
    assert.equal(await mac.getByRole('switch',{name:/Silenciar invitaciones/}).getAttribute('aria-checked'),'false')
    await click(mac,'Bloquear')
    await click(mac,'Confirmar bloqueo')
    await current(mobile)
    assert.equal(await mac.locator('.nsx-railTitle').count(),0)
    assert.equal((await call(c,{op:'state'})).contacts.length,0)
    for(const p of [mac,guest,mobile]){
      for(const width of [320,390,740,1080]){
        await p.setViewportSize({width,height:width===740?375:820})
        assert(await p.evaluate(()=>[...document.querySelectorAll('.nsx-scroll,.nsx-social')].every(n=>n.scrollWidth<=n.clientWidth+1)),'Horizontal overflow '+width)
      }
    }
    await mac.evaluate(()=>social.open(null,{tab:'rooms'}))
    await checkRoomHover(mac,'Crear sala privada')
    await click(mac,'Crear sala privada')
    await mac.locator('.nsx-results .nsx-person').filter({hasText:'Orbit'}).first().click()
    await mac.waitForFunction(()=>privateRoom===true)
    await mac.evaluate(()=>{setLink(false);together.people()})
    await screenshot(mac,'unlinked')
    await click(mac,'Tengo un ID')
    await mac.getByLabel('ID o enlace de tu amigo').fill('https://neko.akadoshingames.co/#friend/'+code)
    await click(mac,'Conectar y continuar')
    assert.equal(await mac.locator('#account[open]').count(),1)
    await mac.evaluate(()=>document.querySelector('#account').close())
    await mac.locator('#account').waitFor({state:'detached'})
    await mac.evaluate(()=>setLink(true))
    assert.equal(await mac.locator('#nsx-add').count(),0)
    assert.deepEqual(errors,[])
    console.log('Passed stable friend ID, rotation, onboarding handoff, '+(process.platform==='darwin'?'Core Image QR round trip, ':'')+'three profile sessions across two accounts, shared list creation and discovery, private votes, same-household isolation, invitations, schedule, local resume, group room and synchronized pause, local ranking, revocation and responsive layouts')
  }finally{
    await browser.close()
    for(const token of accounts)await send(token,'account','DELETE')
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
