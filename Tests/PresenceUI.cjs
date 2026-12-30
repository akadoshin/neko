// The real social Worker, presence UI and room controller run together. The
// account bridge and the media decoder are the only native boundaries here.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {randomBytes}=require('node:crypto')
const {webkit,chromium}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const api=process.env.NEKO_TEST_API||'http://127.0.0.1:8753'
if(!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(api))throw Error('Loopback Worker required')
const resource=name=>fs.readFileSync(path.resolve(__dirname,'..',name))
const nonce=()=>randomBytes(32).toString('base64url')
const errors=[]
const account=(key,method)=>send({key},'account',method)
async function send(user,route,method,body){
  const headers={Authorization:'Bearer '+user.key,'Content-Type':'application/json'}
  if(user.scope)headers['X-Neko-Profile']=user.scope
  if(method==='DELETE')headers['X-Neko-Household']='all'
  const response=await fetch(api+'/v1/'+route,{method,headers,redirect:'error',signal:AbortSignal.timeout(12000),
    body:body?JSON.stringify(body):undefined})
  const data=await response.json()
  if(!response.ok)throw Error((body?.op||method)+' failed '+response.status+' '+data.error)
  return data
}
const request=(p,body)=>send(p,'social','POST',{...body,name:p.name,avatar:p.avatar})
const state=p=>request(p,{op:'state'})
async function profile(key,name,avatar){
  const p={key,name,avatar,scope:nonce()}
  p.id=(await state(p)).me.id
  return p
}
async function client(browser,who,width,en){
  const mobile=width<500
  const page=await browser.newPage({viewport:{width,height:mobile?812:780},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'})
  page.setDefaultTimeout(7000)
  page.on('pageerror',err=>{console.error(err);errors.push(err.message)})
  await page.route('**/*',route=>route.request().url()==='https://local.invalid/'?
    route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body><main id="home"></main>'}):route.abort())
  await page.goto('https://local.invalid/')
  let sequence=0
  await page.exposeFunction('bridge',async body=>{
    if(body.activity){
      const {item,seq}=body.activity
      if(!Number.isSafeInteger(seq)||seq<=sequence)errors.push('Presence sequence did not advance')
      sequence=seq
      if(item&&(item.title==='never-share'||Object.keys(item).some(k=>!['source','slug','title','year','number','presentation'].includes(k))))
        errors.push('Private fields crossed the bridge')
    }
    try{return await request(who,body)}catch(error){errors.push(error.message);return {ok:false,error:'offline'}}
  })
  await page.evaluate(({en,mobile})=>{
    document.documentElement.lang=globalThis.nekoLanguage=en?'en':'es'
    globalThis.nekoPhone=mobile
  },{en,mobile})
  for(const file of ['app','watch','watchStage','watchMessages','watchBreak','watchStatus','social','match-deck','presence','together'])await page.addStyleTag({content:resource('Resources/'+file+'.css').toString()})
  if(mobile)for(const file of ['phone','catalogMobile','studioMobile','videoMobile'])await page.addStyleTag({content:resource('iPhone/Web/'+file+'.css').toString()})
  const font=resource('Web/assets/barlow.woff2').toString('base64')
  await page.addStyleTag({content:'@font-face{font-family:"Neko Display";font-weight:900;font-style:italic;src:url(data:font/woff2;base64,'+font+')}'})
  for(const file of ['locale','icons','avatars','catalog','cinema','mika-policy','taste','platforms','shared-progress','checkIn','checkInUI','watchStage','watchMessages','watchBreakArt','watchBreak','watchStatus','watch','presence','match-catalog','match-deck','social','together']){
    await page.addScriptTag({content:resource('Resources/'+file+'.js').toString()})
  }
  await page.evaluate(async({en,name,avatar})=>{
    const badge=document.createElement('button')
    badge.className='nt-open'
    badge.dataset.socialOpen=''
    badge.setAttribute('aria-label',en?'Friends & Watch Together':'Amigos y Ver juntos')
    badge.append(nekoIcon('duo',23))
    document.querySelector('main').append(badge)
    const active='main',state={history:[],saved:[],remember:true}
    globalThis.profileBook={active,profiles:[{id:active,name,avatar,color:2}]}
    let playing=null,activity
    globalThis.nekoSession='local'
    globalThis.launches=[]
    globalThis.webkit={messageHandlers:{nekoAccount:{postMessage:async({action,body})=>{
      if(action!=='social'||body.op==='localRead')return {ok:false}
      const response=await bridge(body)
      if(globalThis.omitPresence&&body.op==='state')delete response.presence
      return response
    }}}}
    // Keep references to the actual controllers created by the coordinator.
    const makeWatch=NekoWatch,makeSocial=NekoSocial
    globalThis.NekoWatch=api=>(globalThis.watch=makeWatch(api))
    globalThis.NekoSocial=api=>(globalThis.social=makeSocial(api))
    const together=globalThis.together=NekoTogether({
      en,icon:nekoIcon,state,account:{subscribe:fn=>fn({linked:true})},playing:()=>playing,
      allowed:r=>!!(r&&!r.offline&&!r.privateVideo&&!r.private&&NekoPlatforms.safe(r)&&NekoTaste.allowed(r)),
      poster:()=>'',notice:()=>{},holding:()=>false,
      launch:async(item,seconds)=>{launches.push({slug:item.slug,number:item.number,seconds});playing=item}
    })
    // Wait for the real publication, including any in-flight state poll.
    const changed=social.activityChanged
    social.activityChanged=()=>{activity=changed();return activity}
    globalThis.sample=async(extra={})=>{
      together.pulse({...playing,mode:'media',readyState:4,paused:false,ahead:12,...extra})
      await activity
    }
    globalThis.remember=value=>{state.remember=value;return sample()}
    globalThis.playEpisode=(number,extra={})=>{
      playing={source:'jk',title:'Orbit',slug:'orbit',number,year:2020,presentation:'series',
        stream:'https://never-share.invalid/',seconds:123,duration:1200,...extra}
      return sample()
    }
    together.people()
    await document.fonts.ready
  },{name:who.name,avatar:who.avatar,en})
  await page.locator('.nlv-visibility').waitFor()
  return page
}
async function capture(page,name){
  const clipped=await page.evaluate(()=>{
    const modal=document.querySelector('.nsx-social[open]')
    const bounds=modal.getBoundingClientRect()
    return [...modal.querySelectorAll('button[class^=nlv-],.nlv-playing,.nlv-request,.nlv-audienceList,.nsx-quiet,.nsx-peerActions,.nsx-peerActions button')].filter(el=>{
      const box=el.getBoundingClientRect()
      return !box.width||box.left<Math.max(0,bounds.left)-1||box.right>Math.min(innerWidth,bounds.right)+1||el.scrollWidth>el.clientWidth+1
    }).map(el=>el.className)
  })
  assert.deepEqual(clipped,[],name+' controls must fit the dialog')
  if(process.env.NEKO_CAPTURE)await page.screenshot({animations:'disabled',path:path.join(process.env.NEKO_CAPTURE,'presence-'+name+'.png')})
}
const refresh=page=>page.evaluate(()=>social.refresh())
const peer=(page,user)=>page.locator('.nsx-entry[data-peer="'+user.id+'"]')
async function clicked(page,locator){
  await locator.click()
  await page.waitForFunction(()=>!document.querySelector('.nsx-social[aria-busy=true]'))
}
async function visibility(page,mode,viewer){
  const before=await page.locator('.nlv-visibility').getAttribute('data-mode')
  await page.locator('.nlv-visibility').click()
  const button=page.locator('[data-live-mode="'+mode+'"]')
  await button.waitFor()
  assert.equal(await page.locator('[data-live-mode][aria-pressed=true]').getAttribute('data-live-mode'),before)
  if(mode==='online')await capture(page,'settings')
  if(mode==='available')await capture(page,'phone-settings')
  // Omitting the viewer preserves the audience. A null viewer restores all.
  if(viewer!==undefined){
    await clicked(page,page.locator('.nlv-audience'))
    await page.locator('.nlv-audienceList').waitFor()
    const target=viewer?'.nlv-viewer[data-peer="'+viewer.id+'"]':'.nlv-everyone'
    await clicked(page,page.locator(target))
    assert.equal(await page.locator(target).getAttribute('aria-pressed'),'true')
    assert.equal(await page.locator('.nlv-audienceList [aria-pressed=true]').count(),1)
    if(viewer){
      await clicked(page,page.locator(target))
      assert.equal(await page.locator('.nlv-save').isDisabled(),true)
      await clicked(page,page.locator(target))
      if(await page.locator('.nlv-viewer').count()>1){
        const other=page.locator('.nlv-viewer:not([data-peer="'+viewer.id+'"])').first()
        await clicked(page,other)
        assert.equal(await page.locator('.nlv-viewer[aria-pressed=true]').count(),2)
        await clicked(page,other)
      }
    }
    await page.locator('.nlv-save:enabled').waitFor()
    assert.equal(await page.locator(target).getAttribute('aria-pressed'),'true')
    await capture(page,'audience-'+(viewer?.name||'all'))
    await clicked(page,page.locator('.nlv-save'))
    await button.waitFor()
  }
  await clicked(page,button)
  await page.locator('.nlv-visibility[data-mode="'+mode+'"]').waitFor()
}
async function assertLive(viewer,host,expected,episode){
  const data=await state(viewer)
  const row=data.presence.people.find(r=>r.id===host.id)
  assert.equal(row?.status,expected)
  assert.equal(row?.item?.number,episode)
  if(!episode)assert.equal(row?.item,undefined)
  else{
    assert.equal(row.item.title,'Orbit')
    assert.equal(row.canAsk,true)
  }
}
async function activity(page){
  await refresh(page)
  await clicked(page,page.locator('.nsx-tabs .nsx-tab').last())
  await page.locator('.nlv-approve').waitFor()
}
async function run(){
  const browser=await (process.env.NEKO_CHROME?chromium.launch({channel:'chrome'}):webkit.launch({executablePath:process.env.NEKO_WEBKIT}))
  const keys=[]
  try{
    for(const token of [nonce(),nonce()]){
      await account(token,'POST')
      keys.push(token)
    }
    const a=await profile(keys[0],'Yuki',2)
    const b=await profile(keys[0],'Mochi',1)
    const c=await profile(keys[1],'Hana',3)
    const {code}=await request(a,{op:'code'})
    await request(c,{op:'request',code})
    await request(a,{op:'approve',peer:c.id})
    const host=await client(browser,a,1120,false)
    const home=await client(browser,b,390,true)
    const friend=await client(browser,c,375,true)
    for(const [page,title,empty,partner] of [[host,'Mi estado','Nadie comparte su estado ahora',c],
        [friend,'My status','Nobody is sharing their status right now',a]]){
      assert.equal(await page.locator('.nlv-label strong').innerText(),title)
      assert.equal(await page.locator('.nlv-visibility').getAttribute('data-mode'),'hidden')
      assert.ok((await page.locator('.nsx-quiet').innerText()).includes(empty))
      await capture(page,'invisible-'+partner.name)
      await clicked(page,peer(page,partner).locator('.nsx-playSpark'))
      await page.locator('.nmd-deck').waitFor()
      await clicked(page,page.locator('.nsx-head .nsx-mini').first())
      await page.locator('.nlv-visibility[data-mode=hidden]').waitFor()
    }
    await assertLive(c,a,undefined)
    await host.evaluate(()=>{globalThis.omitPresence=true})
    await refresh(host)
    assert.equal(await host.locator('.nsx-quiet,.nlv-visibility').count(),0)
    assert.equal(await host.locator('.nsx-retryStatus').innerText(),'Reintentar')
    assert.ok(await peer(host,c).isVisible())
    await host.evaluate(()=>{globalThis.omitPresence=false})
    await clicked(host,host.locator('.nsx-retryStatus'))
    await host.locator('.nlv-visibility[data-status=hidden]').waitFor()
    await host.evaluate(()=>playEpisode('1'))
    await assertLive(b,a,undefined)
    await visibility(host,'online')
    await assertLive(c,a,'online')
    await assertLive(b,a,'online')
    await assertLive(a,b,undefined)
    await visibility(home,'available',a)
    await assertLive(a,b,'available')
    await assertLive(c,b,undefined)
    await refresh(host)
    assert.equal(await host.locator('.nsx-quiet').count(),0)
    const badge=host.locator('[data-social-open]')
    assert.equal(await badge.getAttribute('data-social-live'),'1')
    assert.match(await badge.getAttribute('title'),/En línea · 1/)
    await capture(host,'available')
    await clicked(host,host.locator('.nsx-online'))
    assert.equal(await peer(host,c).count(),0)
    assert.equal(await peer(host,b).count(),1)
    await clicked(host,host.locator('.nsx-online'))
    assert.equal(await peer(host,c).count(),1)
    await host.evaluate(()=>playEpisode('1',{privateVideo:true,title:'never-share',slug:'private-video'}))
    await visibility(host,'watching')
    await assertLive(c,a,'online')
    assert.equal(await host.locator('.nlv-visibility .nlv-value').innerText(),'En línea')
    assert.match(await host.locator('.nlv-visibility small').innerText(),/sin mostrar el título/)
    await host.evaluate(()=>playEpisode('2'))
    await assertLive(c,a,'watching','2')
    assert.equal(await host.locator('.nlv-visibility .nlv-value').innerText(),'Viendo ahora')
    await assertLive(b,a,'watching','2')
    // Household membership must never override an explicit audience.
    await visibility(host,'watching',c)
    await assertLive(c,a,'watching','2')
    await assertLive(b,a,undefined)
    const secondScreen=await client(browser,a,320,false)
    assert.equal(await secondScreen.locator('.nlv-visibility').getAttribute('data-mode'),'hidden')
    await secondScreen.evaluate(()=>playEpisode('9'))
    await assertLive(c,a,'watching','2')
    await assertLive(b,a,undefined)
    await secondScreen.close()
    await refresh(home)
    assert.doesNotMatch(await peer(home,a).innerText(),/Orbit/)
    assert.equal(await home.locator('[data-social-open]').getAttribute('data-social-live'),null)
    assert.equal(await peer(home,a).locator('.nlv-ask').count(),0)
    await visibility(host,'watching',null)
    await assertLive(b,a,'watching','2')
    await refresh(friend)
    await clicked(friend,peer(friend,a).locator('.nlv-ask'))
    await peer(friend,a).locator('.nlv-withdraw').waitFor()
    assert.equal((await state(c)).presence.outgoing.length,1)
    // Excluding the requester must revoke the pending request as well.
    await visibility(host,'watching',b)
    await assertLive(b,a,'watching','2')
    await assertLive(c,a,undefined)
    assert.deepEqual((await state(c)).presence.outgoing,[])
    await refresh(friend)
    assert.equal(await peer(friend,a).locator('.nlv-playing').count(),0)
    await visibility(host,'watching',null)
    await assertLive(c,a,'watching','2')
    await assertLive(b,a,'watching','2')
    await host.evaluate(()=>sample({paused:true}))
    await assertLive(c,a,'online')
    assert.equal(await host.locator('.nlv-visibility').getAttribute('data-status'),'online')
    await host.evaluate(()=>sample())
    await assertLive(c,a,'watching','2')
    await host.evaluate(()=>remember(false))
    await assertLive(c,a,'online')
    assert.equal(await host.locator('.nlv-visibility').getAttribute('data-status'),'online')
    await host.evaluate(()=>remember(true))
    await assertLive(c,a,'watching','2')
    for(const kind of ['offline','adult','local','hidden','blocked','privateVideo']){
      await host.evaluate(k=>playEpisode('2',{[k]:true,title:'never-share'}),kind)
      await assertLive(b,a,'online')
      await host.evaluate(()=>playEpisode('2'))
      await assertLive(b,a,'watching','2')
    }
    await refresh(friend)
    await peer(friend,a).locator('.nlv-ask').waitFor()
    const liveRow=peer(friend,a)
    assert.match(await liveRow.innerText(),/Orbit/)
    assert.equal((await liveRow.innerText()).match(/Watching now|Viendo ahora/g)?.length,1)
    assert.equal(await liveRow.locator('.nlv-ask,.nlv-join,.nsx-action').count(),1)
    await capture(friend,'watching')
    await clicked(friend,peer(friend,a).locator('.nlv-ask'))
    await peer(friend,a).locator('.nlv-withdraw').waitFor()
    await capture(friend,'pending')
    await clicked(friend,peer(friend,a).locator('.nlv-withdraw'))
    assert.deepEqual((await state(c)).presence.outgoing,[])
    assert.deepEqual((await state(c)).watch.invites,[])
    await refresh(home)
    await clicked(home,peer(home,a).locator('.nlv-ask'))
    await activity(host)
    await capture(host,'requests')
    await clicked(host,host.locator('.nlv-decline'))
    assert.deepEqual((await state(b)).presence.outgoing,[])
    assert.deepEqual((await state(b)).watch.invites,[])
    await host.evaluate(()=>playEpisode('3'))
    await refresh(friend)
    await clicked(friend,peer(friend,a).locator('.nlv-ask'))
    await refresh(host)
    await clicked(host,host.locator('.nlv-approve'))
    await host.locator('.njw-prompt[open]').waitFor()
    const approve=host.getByRole('button',{name:'Invitar sin guardar',exact:true})
    await approve.waitFor()
    assert.deepEqual((await state(c)).watch.invites,[],'The host has not consented to start a room yet')
    // Auto-next must invalidate a previously rendered approval, even when
    // the two episodes have the same title and edition.
    await host.evaluate(()=>playEpisode('4'))
    if(await approve.isVisible()&&await approve.isEnabled())await approve.click()
    await host.waitForFunction(()=>!document.querySelector('.njw-prompt[aria-busy=true]'))
    assert.equal(await host.evaluate(()=>watch.active()),false)
    assert.deepEqual((await state(c)).watch.invites,[])
    if(await host.locator('.njw-prompt[open]').count())await host.keyboard.press('Escape')
    await refresh(friend)
    await clicked(friend,peer(friend,a).locator('.nlv-ask'))
    await host.evaluate(()=>social.open(null,{tab:'people'}))
    await activity(host)
    await clicked(host,host.locator('.nlv-approve'))
    await host.evaluate(()=>sample({seconds:177}))
    await host.getByRole('button',{name:'Invitar sin guardar',exact:true}).click()
    await host.waitForFunction(()=>watch.active())
    const invite=(await state(c)).watch.invites[0]
    assert.equal(invite.from,a.id)
    assert.equal(invite.item.number,'4')
    assert.deepEqual((await state(b)).watch.invites,[])
    await refresh(friend)
    await liveRow.locator('.nlv-join').waitFor()
    const indicator=friend.locator('[data-social-open]')
    assert.equal(await indicator.getAttribute('data-social-live'),'1')
    assert.match(await indicator.getAttribute('aria-description'),/Online · 1 · Pending · 1/)
    assert.equal(await liveRow.locator('.nlv-ask,.nlv-join,.nsx-action').count(),1)
    await capture(friend,'join')
    await clicked(friend,peer(friend,a).locator('.nlv-join'))
    assert.deepEqual(await friend.evaluate(()=>launches),[],'Playback must wait for the guest')
    await friend.getByRole('button',{name:'Join without saving',exact:true}).click()
    await friend.waitForFunction(()=>watch.active())
    await host.waitForSelector('.njw-begin:enabled')
    assert.deepEqual(await friend.evaluate(()=>launches),[],'Joining does not launch the player')
    await host.click('.njw-begin')
    await friend.waitForFunction(()=>watch.active()&&launches.length)
    assert.deepEqual(await friend.evaluate(()=>launches),[{slug:'orbit',number:'4',seconds:177}])
    for(const user of [a,c])assert.equal((await state(user)).watch.live[0].room,invite.room)
    // Leaving a two-person room closes it for both. Release the other
    // controller before the guest exits to avoid a redundant leave command.
    await host.evaluate(()=>watch.reset())
    await friend.evaluate(()=>watch.close())
    assert.deepEqual((await state(a)).watch.live,[])
    await host.evaluate(()=>social.open(null,{tab:'people'}))
    await visibility(host,'hidden')
    await assertLive(c,a,undefined)
    await assertLive(b,a,undefined)
    assert.deepEqual(errors,[])
    console.log('Passed private playback, audience, revocation, account isolation, ask, withdraw, decline, group invite and room join')
  }finally{
    await browser.close()
    for(const token of keys)await account(token,'DELETE')
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
