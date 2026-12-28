// Browser to local Worker integration. This test never connects to a remote service.
const {webkit,chromium}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {randomBytes}=require('node:crypto')
const api=process.env.NEKO_TEST_API||'http://127.0.0.1:8753'
if(!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(api))throw Error('Local test server required')
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')
const nonce=()=>randomBytes(32).toString('base64url')
const errors=[]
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
  await page.exposeFunction('socialRequest',body=>call(who,body))
  await page.setContent('<!doctype html><html lang="'+(en?'en':'es')+'"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main id="home"></main></body></html>')
  for(const file of ['Resources/app.css','Resources/social.css','Resources/watch.css','Resources/together.css',...(width<500?['iPhone/Web/phone.css']:[])])await page.addStyleTag({content:read(file)})
  await page.evaluate(en=>{globalThis.nekoLanguage=en?'en':'es'},en)
  for(const file of ['locale','icons','avatars','catalog','cinema','taste','platforms','shared-progress','social','watch','together'])await page.addScriptTag({content:read('Resources/'+file+'.js')})
  await page.evaluate(({name,en})=>{
    const item={title:'Orbit',year:'2020',source:'jk',slug:'orbit',runtime:'21 min',number:'2',genres:['Drama'],seconds:99,duration:1260,stream:'https://example.invalid'}
    const state={saved:[item],history:[item],remember:true,sharedBookmarks:[{profile:'other',item,seconds:17}]}
    globalThis.item=item
    globalThis.nekoSession='local'
    globalThis.profileBook={active:'mine',profiles:[{name,id:'mine',avatar:2},{name:'Tama',id:'other',avatar:3}]}
    // Replace only the native bridge, retaining the coordinator and real Worker.
    globalThis.webkit={messageHandlers:{nekoAccount:{postMessage:async({action,body})=>{
      if(action!=='social'||['qr','localRead'].includes(body.op))return {ok:false}
      return socialRequest(body)
    }}}}
    const socialModule=NekoSocial
    globalThis.NekoSocial=api=>(globalThis.social=socialModule(api))
    let playing=null
    globalThis.together=NekoTogether({
      en,icon:nekoIcon,notice:()=>{},account:{subscribe:f=>f({linked:true})},playing:()=>playing,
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
const current=async p=>p.evaluate(async()=>{await social.refresh()})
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
    await guest.locator('.nsx-resume').first().click()
    await click(guest,'Just watch')
    await guest.waitForFunction(()=>together.active())
    assert.equal(await guest.evaluate(()=>launchAt),17)
    await guest.evaluate(()=>{together.stop();together.open()})
    await click(guest,'Invite household')
    assert.equal(await guest.evaluate(()=>household),true)
    await guest.evaluate(()=>together.open())
    await click(guest,'Temporary room')
    assert.equal(await guest.evaluate(()=>temporary),true)
    await guest.evaluate(()=>together.open())
    await click(mac,'Añadir a alguien')
    await click(mac,'Crear mi código')
    const code=await mac.getByLabel('Tu código de un uso').inputValue()
    assert.match(code,/^[A-F0-9]{32}$/)
    await click(mobile,'Add a friend')
    await mobile.getByLabel('Friend code').fill(code)
    await click(mobile,'Send request')
    await click(mac,'Volver')
    await current(mac)
    await mac.locator('.nsx-tabs .nsx-tab').last().click()
    await click(mac,'Aceptar')
    await mac.locator('.nsx-tabs .nsx-tab').first().click()
    await current(mobile)
    await mobile.locator('.nsx-tabs .nsx-tab').first().click()
    await click(mac,'Fijar a Mochi')
    await screenshot(mac,'people')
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
    await click(mac,'Ver hoy')
    const peerView=await call(c,{op:'list',peer:own.me.id})
    assert.equal(peerView.items[0].vote,false)
    assert.equal(peerView.items[0].match,false)
    await mobile.locator('.nsx-person').filter({hasText:'Yuki'}).click()
    await click(mobile,'Watch today')
    await current(mac)
    await mac.getByText(/¡Coincidencia!/).first().waitFor()
    await screenshot(mobile,'match')
    await click(mac,'Opciones de Orbit')
    await click(mac,'Reservar')
    await current(mac)
    assert.deepEqual(await mac.evaluate(()=>social.reserved(item)),['Mochi'])
    await click(mac,'Mika para dos')
    await mac.getByText('Los dos la eligieron').waitFor()
    await screenshot(mac,'picks')
    await click(mac,'Volver')
    await mac.locator('.nsx-entry').filter({hasText:'Orbit'}).last().getByRole('button',{name:'Ver juntos'}).click()
    await click(mac,'Grupo')
    await screenshot(mac,'group')
    await click(mac,'Crear sala')
    await mac.getByRole('heading',{name:'Sala compartida'}).waitFor()
    await click(mac,'Invitar sin guardar mi avance')
    await mac.waitForFunction(()=>together.active())
    await mobile.evaluate(()=>social.close())
    await current(mobile)
    await click(mobile,'Invitation from Yuki')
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
    await mobile.evaluate(()=>together.stop())
    await mac.evaluate(()=>together.stop())
    await mobile.evaluate(()=>together.open())
    await mac.evaluate(()=>together.share(item))
    await click(mac,'Invitar a Mochi')
    await click(mac,'Proponer hora')
    await click(mac,'Proponer esta hora')
    assert((await call(c,{op:'state'})).inbox.some(x=>x.kind==='schedule'))
    await click(mac,'Cerrar')
    await mac.locator('.nsx-railTitle').waitFor()
    await mac.locator('.nsx-railTitle').click()
    await click(mac,'Opciones de esta persona')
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
    assert.deepEqual(errors,[])
    console.log('Passed three profile sessions across two accounts, private votes, same-household isolation, invitations, schedule, local resume, group room and synchronized pause, local ranking, revocation and responsive layouts')
  }finally{
    await browser.close()
    for(const token of accounts)await send(token,'account','DELETE')
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
