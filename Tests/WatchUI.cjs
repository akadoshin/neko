// Optional NEKO_WATCH_VIDEO runs the production iframe player against a local
// H.264 fixture, including real byte range starvation, seeks and frame decoding.
// ffmpeg -f lavfi -i testsrc2=size=480x270:rate=15 -t 75 -c:v libx264 -g 15 -movflags +faststart -an /tmp/test.mp4
// The API must be a local Wrangler server. Users exist for this run only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {randomBytes}=require('node:crypto')
const {webkit}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const base=process.env.NEKO_TEST_API||'http://127.0.0.1:8753'
if(!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base))throw Error('Local Worker required')
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')
const key=()=>randomBytes(32).toString('base64url')
let failures=[]
let mediaServer
// Optional timing runs use the same player for all three profiles. In mixed
// mode the last phone gets an 819 kb/s link and a forced outage on a cold seek.
const network=process.env.NEKO_WATCH_PROFILE
const planning=process.env.NEKO_WATCH_MIKA==='1'
const decisions=process.env.NEKO_WATCH_DECISIONS==='1'
const rounds=process.env.NEKO_WATCH_ROUNDS==='1'||planning||decisions
const checkIns=process.env.NEKO_WATCH_CHECKIN==='1'
if(checkIns&&(!process.env.NEKO_WATCH_VIDEO||network))throw Error('Use a 120 second NEKO_WATCH_VIDEO and no network preset for check-ins')
if(network&&(!['mixed','good'].includes(network)||!process.env.NEKO_WATCH_VIDEO))throw Error('Use good or mixed with NEKO_WATCH_VIDEO')
const frameHTML='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body><div id="host" class="playerHost"></div>'
async function serveVideo(file){
  const data=fs.readFileSync(file)
  let stalled=!checkIns&&!rounds&&network!=='good'
  const held=new Set(),threshold=Math.floor(data.length*.32)
  const server=require('node:http').createServer((req,res)=>{
    const [route,query]=req.url.split('?')
    const name=query==='slow'?'slow':'fast'
    if(route!=='/test.mp4'){
      res.setHeader('Content-Type','text/html; charset=utf-8')
      if(route==='/')return res.end(frameHTML)
      if(route==='/title')return res.end('<!doctype html><html class="neko-embedded"><style>'+read('Resources/embedded.css')+'</style><body><button class="servers mode_normal active">Fixture</button><div id="video_box"><iframe class="player_conte" src="/stream?'+name+'"></iframe></div>')
      if(route==='/stream')return res.end('<!doctype html><video muted playsinline preload="auto" src="/test.mp4?'+name+'"></video>')
      res.writeHead(404);return res.end()
    }
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
    const start=Number(range?.[1]||0),end=Math.min(Number(range?.[2]||data.length-1),data.length-1)
    if(start>end){res.writeHead(416);return res.end()}
    const headers={'Content-Type':'video/mp4','Content-Length':end+1-start,'Accept-Ranges':'bytes','Cache-Control':'no-store'}
    if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+data.length
    res.writeHead(range?206:200,headers)
    if(network==='mixed'&&name==='slow'){
      let pos=start,timer
      const sendChunk=()=>{
        if(res.destroyed)return
        if(stalled&&pos>=threshold){held.add(sendChunk);return}
        const stop=Math.min(end+1,pos+12288,stalled?threshold:Infinity)
        if(stop>end)return res.end(data.subarray(pos,stop))
        res.write(data.subarray(pos,stop))
        pos=stop;timer=setTimeout(sendChunk,120)
      }
      timer=setTimeout(sendChunk,80)
      res.on('close',()=>{held.delete(sendChunk);clearTimeout(timer)})
      return
    }
    const block=stalled&&name==='slow'&&end>=threshold
    if(!block)return res.end(data.subarray(start,end+1))
    res.flushHeaders()
    if(start<threshold)res.write(data.subarray(start,threshold))
    const finish=()=>res.end(data.subarray(Math.max(start,threshold),end+1))
    held.add(finish);res.on('close',()=>held.delete(finish))
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  return {url:'http://127.0.0.1:'+server.address().port+'/',close:()=>{server.closeAllConnections();server.close()},
    release:()=>{stalled=false;for(const finish of held)finish()}}
}
function realPlayer(slow){
  globalThis.errors=[]
  globalThis.framesDecoded=0
  globalThis.measurements=[]
  const frameURL=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'src')
  Object.defineProperty(HTMLIFrameElement.prototype,'src',{...frameURL,set(value){
    if(!this.matches('.np-episode')||!value.startsWith('https://jkanime.net/'))throw Error('Unexpected frame')
    frameURL.set.call(this,'/title?'+(slow?'slow':'fast'))
  }})
  globalThis.media=()=>document.querySelector('.np-episode')?.contentDocument?.querySelector('.player_conte')?.contentDocument?.querySelector('video')
  let dispose
  globalThis.run=(_,params)=>{
    dispose?.()
    globalThis.nekoRoutes=NekoRouting.book()
    dispose=mountPlayer(document.getElementById('host'),sessionItem,{...params,
      metadata:()=>{},resume:()=>0,autoplay:()=>false,progress:()=>{},back:()=>{},details:()=>{},icon:nekoIcon})
  }
  setInterval(()=>{
    const v=media()
    if(!v)return
    const count=v.getVideoPlaybackQuality().totalVideoFrames
    if(count>framesDecoded)framesDecoded=count
    measurements.push([Date.now(),v.currentTime,v.paused,v.readyState,v.seeking,count,document.querySelector('.njw-status')?.textContent,
      NekoRouting.ahead(v),v.playbackRate,globalThis.lastPulse?.waiting])
  },100)
}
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
  if(!r.ok&&!['room_unavailable','member_done','member_break','on_break'].includes(data.error))throw Error((fields?.op||method)+' '+r.status+' '+data.error)
  return data
}
async function setup(browser,id,phone=false,slow=false){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1160,height:730},hasTouch:phone,reducedMotion:'reduce'})
  page.setDefaultTimeout(network?20000:8500)
  page.on('pageerror',e=>{console.error(e);failures.push(e.message)})
  for(const script of ['guard','remote'])await page.addInitScript({content:read('Resources/'+script+'.js')})
  if(mediaServer)await page.goto(mediaServer.url)
  else await page.route('**/*',route=>route.abort())
  await page.exposeFunction('sendSocial',fields=>send(id,fields))
  if(!mediaServer)await page.setContent(frameHTML)
  const styles=['Resources/app.css','Resources/player.css','Resources/watch.css','Resources/watchStage.css','Resources/watchMessages.css','Resources/watchBreak.css','Resources/watchStatus.css','Resources/checkIn.css']
  if(rounds)styles.push('Resources/social.css','Resources/match-deck.css','Resources/together.css')
  if(phone)styles.push('iPhone/Web/phone.css','iPhone/Web/videoMobile.css')
  for(const css of styles)await page.addStyleTag({content:read(css)})
  const display=fs.readFileSync(path.resolve(__dirname,'../Web/assets/barlow.woff2')).toString('base64')
  await page.addStyleTag({content:"@font-face{font-family:'Neko Display';font-style:italic;font-weight:900;src:url(data:font/woff2;base64,"+display+") format('woff2')}"})
  await page.evaluate(()=>document.fonts.load('italic 900 20px "Neko Display"').then(f=>f.length))
  await page.evaluate(language=>{globalThis.nekoLanguage=language},phone?'en':'es')
  const source=[...(mediaServer?[]:['Tests/Playback/mock.js']),...['locale','icons','catalog','routing','cinema','advance','mikaWatch','standby','player','shared-progress','checkIn','checkInUI','avatars','watchStage','watchMessages','watchBreakArt','watchBreak','watchStatus','watch',...(rounds?['platforms','mika-policy','taste','match-catalog','match-deck','social']:[]),'together']
    .map(name=>'Resources/'+name+'.js'),'iPhone/Web/videoMobile.js'].map(read).join('\n;\n')
  await page.addScriptTag({content:source})
  if(mediaServer)await page.evaluate(realPlayer,slow)
  await page.evaluate(({phone,name,real,delay,checkIns,rounds,planning})=>{
    globalThis.nekoPhone=phone
    globalThis.nekoSession='test'
    globalThis.profileBook={active:name}
    globalThis.sessionItem={title:'Moonlight',number:'3',source:'jk',slug:'night'}
    // The real video fixture is a 75-second short. Publish its runtime so
    // playback validation can distinguish it from an unlabelled preview.
    if(real)sessionItem.runtime=checkIns||rounds?'2 min':'1 min'
    globalThis.messages=[]
    globalThis.videos=0
    globalThis.notices=[]
    globalThis.wire=[]
    globalThis.setMini=value=>{
      document.body.classList.toggle('mini',value)
      window.dispatchEvent(new Event('neko-mini'))
    }
    let current=null
    const state=globalThis.testState={remember:true,history:[]}
    const progress=NekoSharedProgress.connect({state,shelf:{reset:rows=>{state.history=rows}},allowed:()=>true,
      completed:r=>!!r?.completed,historyRecord:r=>r,persist:()=>{}})
    globalThis.webkit={messageHandlers:{neko:{postMessage:()=>{}}}}
    const env={
      request:async fields=>{
        const wait=()=>new Promise(resolve=>setTimeout(resolve,delay))
        if(delay)await wait()
        const response=await sendSocial(fields)
        if(delay)await wait()
        const r=response.state
        if(r)wire.push({at:Date.now(),op:fields.op,seconds:r.seconds,hold:r.holding,seek:r.seekRevision,
          bytes:new TextEncoder().encode(JSON.stringify(response)).length,revision:r.revision,
          turn:r.turn,paused:r.paused,consent:r.consent,progress:r.progress?.intervals,mode:r.mode})
        return response
      },profile:()=>name,en:phone,playing:()=>current,allowed:()=>true,
      state:()=>state,progress,icon:nekoIcon,nativeActive:()=>false,
      mini:()=>setMini(!document.body.classList.contains('mini')),
      play:async item=>{
        videos++
        current=item
        run({},{startPaused:true,duo:()=>watch.show(),duoAction:a=>watch.control(a),finished:()=>watch.ended(),mini:()=>setMini(!document.body.classList.contains('mini')),
          pulse:sample=>{if(globalThis.testingTV)return;globalThis.lastPulse=sample;watch.pulse({...sample,slug:item.slug,source:item.source,number:item.number})}})
        return true
      },
      refresh:()=>document.body.classList.toggle('neko-duo',watch.active()),
      notice:msg=>notices.push(msg),
      react:value=>window.dispatchEvent(new CustomEvent('neko-duo-reaction',{detail:value})),
      sync:data=>{
        const video=media(),before=video?.currentTime
        window.dispatchEvent(new CustomEvent('neko-sync',{detail:data}))
        // The fallback fixture uses plain JS fields, which do not dispatch
        // media events. The H.264 run always relies on WebKit's own events.
        if(!real&&video&&video.currentTime!==before)video.dispatchEvent(new Event('seeked'))
      },
      next:item=>({...item,number:String(Number(item.number)+1)})
    }
    if(checkIns||rounds){
      // Run the application coordinator. Only the account channel, profile
      // shelf and social navigation are supplied by the local fixture.
      const mount=NekoWatch
      globalThis.NekoWatch=api=>(globalThis.watch=mount(api))
      if(!rounds)globalThis.NekoSocial=()=>({start(){},refresh(){},close(){}})
      else {
        profileBook.profiles=[{id:name,name,avatar:2}]
        if(planning){
          env.account={subscribe:fn=>fn({linked:true})}
          profileBook.profiles.push({name:'Tama',id:'localGuest',avatar:1})
          state.sharedBookmarks=[{profile:'localGuest',item:sessionItem,seconds:17}]
          state.history=[{...sessionItem,number:'8',seconds:45,duration:120}]
        }
        state.saved=[{...sessionItem,number:'1',title:'Luna',slug:'luna'}]
      }
      webkit.messageHandlers.nekoAccount={postMessage:({body})=>body?.op==='localRead'?{ok:true,rows:[]}:env.request(body)}
      globalThis.nekoTogether=NekoTogether({...env,state,completed:r=>!!r?.completed,historyRecord:r=>r,
        shelf:{reset:rows=>{state.history=rows}},persist(){},holding:()=>false,poster:()=>'',launch:async item=>{
          if(planning)NekoMikaWatch.enter(item)
          if(rounds&&videos&&globalThis.deferLoad)await new Promise(resolve=>{globalThis.releaseLoad=resolve})
          videos++
          current=item
          run({},{startPaused:true,duo:()=>watch.show(),duoAction:a=>nekoTogether.control(a),
            roomEnding:next=>nekoTogether.ending(next),waitForRoom:nekoTogether.waitForRoom,
            sharedReplay:()=>{nekoTogether.change(current);return true},
            checkIn:()=>nekoTogether.checkIn,finished:()=>nekoTogether.ended(),
            pulse:sample=>{globalThis.lastPulse=sample;nekoTogether.pulse({...item,...sample})}})
        }})
      // Supply only the previous 15 minutes of viewing. Nothing is fed to
      // the video, room or history. The full response window runs in real time.
      globalThis.previousViewing=()=>{
        const now=performance.now(),check=nekoTogether.checkIn
        check.suspend()
        for(let n=0;n<=900;n+=3)check.pulse({mode:'media',seconds:n,duration:1500,paused:false},current,now-(900-n)*1000)
      }
    }else globalThis.watch=NekoWatch(env)
    globalThis.readInbox=async()=>watch.inbox((await sendSocial({op:'state'})).watch)
  },{name:id.name,phone,real:!!mediaServer,checkIns,rounds,planning,delay:network==='mixed'?(slow?135:phone?42:12):network?6:Number(process.env.NEKO_WATCH_DELAY||0)})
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
    const code=(await send(parent,{op:'state'})).me.friendCode
    const guest=(await send(friend,{op:'request',code})).me
    await send(parent,{op:'approve',peer:guest.id})
    browser=await webkit.launch({headless:true,executablePath:process.env.NEKO_WEBKIT})
    if(process.env.NEKO_WATCH_VIDEO)mediaServer=await serveVideo(process.env.NEKO_WATCH_VIDEO)
    const a=await setup(browser,parent),b=await setup(browser,sibling,true),c=await setup(browser,friend,true,true)
    const accept=async(page,mode=1)=>{
      await page.click('.njw-choices button:nth-child('+mode+')')
      await page.waitForSelector('.njw-dock')
    }
    const join=async(page,choice=1)=>{
      await page.evaluate(()=>readInbox())
      await page.click('.njw-invite button:first-of-type')
      await accept(page,choice)
    }
    const begin=async(...members)=>{
      await a.waitForSelector('.njw-begin:enabled')
      for(const p of [a,...members]){
        assert(await p.isVisible('.njw-waiting .njw-lobby'))
        assert(!await p.isVisible('.njw-bar .njw-play'))
        if(p!==a)assert(!await p.isVisible('.njw-begin'))
      }
      await snap(a,'lobby-ready')
      await snap(members[0],'lobby-guest')
      await a.click('.njw-begin')
    }
    const pages=[a,b,c]
    const all=predicate=>Promise.all(pages.map(p=>p.waitForFunction(predicate))).catch(async error=>{
      console.error(JSON.stringify(await Promise.all(pages.map(p=>p.evaluate(()=>({videos,notices,errors,
        phase:document.querySelector('.njw-status')?.textContent,time:media()?.currentTime,player:media()?.paused,
        wire:wire.slice(-12).map(x=>[x.hold,x.seconds,x.paused,x.op])}))))))
      throw error
    })
    const playingFrames=()=>!wire.at(-1)?.hold&&media()?.currentTime>.35&&!media().paused&&media().getVideoPlaybackQuality().totalVideoFrames>2
    if(planning){
      assert(mediaServer,'Provide the 120 second H.264 fixture')
      // A longer-than-advertised first episode must pause for a manual
      // decision after WebKit discovers the actual media duration.
      await b.evaluate(()=>{
        const short=NekoMikaWatch.plan({item:{...sessionItem,runtime:'1 min'},minutes:1})
        if(!NekoMikaWatch.start(short))throw Error('Could not prepare plan')
        run({},{startPaused:false,owner:sessionItem,pulse:()=>{},notice:msg=>notices.push(msg)})
      })
      await b.waitForFunction(()=>media()?.paused&&notices.some(m=>m.includes('exceeds your time')))
      assert.ok(await b.evaluate(()=>media().duration>115&&media().currentTime<1))
      const peer=guest.id
      await a.waitForFunction(id=>nekoTogether.mikaPeers().some(p=>p.id===id),peer)
      const title={title:'Moonlight',source:'jk',slug:'night',runtime:'2 min',presentation:'series'}
      const shared=()=>send(parent,{op:'list',peer})
      const prepareList=()=>a.evaluate(({peer,title})=>nekoTogether.mikaSave(peer,{...title,number:'8',seconds:33,URL:'private'}),{peer,title})
      assert.equal(await a.evaluate(item=>nekoTogether.mikaSave('local:localGuest',item),title),false)
      assert.equal(await prepareList(),true)
      await a.waitForSelector('[data-page=review] .nsx-primary')
      assert.equal((await shared()).items.length,0)
      await snap(a,'mika-shared-desktop')
      await a.setViewportSize({width:320,height:568})
      assert.ok(await a.evaluate(()=>[...document.querySelectorAll('.nsx-social,.nsx-scroll,.nsx-primary')].every(n=>n.scrollWidth<=n.clientWidth+1)))
      await snap(a,'mika-shared-compact')
      await a.setViewportSize({width:1160,height:730})
      await a.keyboard.press('Escape')
      assert.equal((await shared()).items.length,0)
      assert.equal(await prepareList(),true)
      await a.click('[data-page=review] .nsx-primary')
      await a.waitForSelector('.nsx-shared')
      const added=(await shared()).items
      assert.equal(added.length,1)
      assert.equal(added[0].slug,title.slug)
      for(const key of ['number','seconds','URL'])assert.equal(key in added[0],false)
      await a.keyboard.press('Escape')
      assert.equal(await prepareList(),true)
      await a.waitForSelector('[data-page=review] .nsx-primary')
      assert.equal(await a.locator('[data-page=review] .nsx-primary').innerText(),'Ver lista')
      await a.keyboard.press('Escape')
      const local=await a.evaluate(()=>nekoTogether.mikaPicks('local:localGuest',{}))
      assert.deepEqual(local[0].checkpoint,{number:'3',seconds:17})
      const reserved=await a.evaluate(()=>nekoTogether.mikaPicks('local:localGuest',{
        reservation:{...testState.history[0],slug:'seasons',title:'Seasons'}}))
      const first=reserved.find(r=>r.item.slug==='seasons')
      assert.equal(first.checkpoint,null)
      assert.ok(!('seconds' in first.item)&&!('number' in first.item))
      const propose=()=>a.evaluate(async id=>{
        const {item,checkpoint,selection}=(await nekoTogether.mikaPicks(id,{minutes:2})).find(x=>x.item.slug==='night')
        const plan=NekoMikaWatch.plan({item:{...item,number:'3'},episodes:[{number:'3'},{number:'4'}],pair:true,
          peer:id,acknowledged:true,minutes:2,checkpoint,selection})
        return {checkpoint,offered:nekoTogether.mikaInvite(id,plan),episodes:plan.entries.length,seconds:plan.entries[0]?.seconds}
      },peer)
      const draft={checkpoint:null,offered:true,episodes:1,seconds:0}
      assert.deepEqual(await propose(),draft)
      await a.waitForSelector('.njw-choices')
      await snap(a,'mika-invite')
      assert.equal(await a.evaluate(()=>NekoMikaWatch.active()||watch.active()||!!videos),false)
      assert.equal((await send(friend,{op:'state'})).watch.invites?.length||0,0)
      await send(parent,{op:'add',peer,item:{...title,title:'Sky',slug:'sky'}})
      await a.click('.njw-choices button:nth-child(1)')
      await a.waitForSelector('.njw-prompt',{state:'detached'})
      assert.equal(await a.evaluate(()=>NekoMikaWatch.active()||watch.active()||!!videos),false)
      assert.deepEqual(await propose(),draft)
      await accept(a)
      assert(await a.evaluate(()=>!videos&&NekoMikaWatch.active()))
      await join(c,2)
      await begin(c)
      for(const p of [a,c])await p.waitForFunction(playingFrames)
      assert.ok(await a.evaluate(()=>media().currentTime<12&&nekoTogether.mikaHost()))
      assert.equal(await c.evaluate(()=>NekoMikaWatch.stopAfter(sessionItem)),false)
      await a.evaluate(()=>watch.control({type:'seek',seconds:113}))
      for(const p of [a,c])await p.waitForFunction(()=>media()?.currentTime>=112&&!media().seeking)
      assert.equal(await a.evaluate(()=>watch.voteNext(true)),false)
      await a.waitForFunction(()=>media()?.ended)
      assert.equal(await c.evaluate(()=>testState.history[0].number),'8')
      assert.equal(await a.evaluate(()=>videos),1)
      await a.evaluate(()=>watch.close())
      await c.waitForFunction(()=>!watch.active())
      assert.equal(await a.evaluate(()=>NekoMikaWatch.active()),false)
      assert.deepEqual(failures,[])
      console.log('Mika · stale consent, shared checkpoint, real H.264 room across devices, host and episode limits passed')
      return
    }
    if(decisions){
      assert(mediaServer,'Provide the 120 second H.264 fixture')
      await a.evaluate(ids=>watch.start('group',ids,sessionItem),[moon.id,guest.id])
      await accept(a);await join(b);await join(c,2);await begin(b,c)
      await all(playingFrames)
      const openPlan=async page=>{
        await page.evaluate(()=>watch.show())
        await page.click('.njw-plan-toggle[aria-expanded=false]')
        await page.waitForSelector('.njw-plan')
      }
      const vote=(page,choice)=>page.click('.njw-plan [data-intent='+choice+']:enabled')
      const noOverflow=async page=>assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.njw-dock,.njw-body,.njw-plan,.njw-who,.njw-proposal,.njw-choices-row button')]
        .filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.className)),[])
      await openPlan(b)
      assert(!await b.isVisible('.njw-plan [data-intent=next]'))
      await vote(b,'choose')
      await all(()=>!!document.querySelector('.njw-roster [data-state=choose]'))
      await a.waitForSelector('.njw-partner[data-state=choose]')
      await snap(a,'peer-folded')
      await b.click('.njw-suggest')
      await b.click('.nsx-results .nsx-person:has-text("Luna")')
      await b.click('.njw-prompt .njw-choices button:first-child')
      await openPlan(a)
      await a.waitForSelector('.njw-proposal button')
      assert.match(await a.innerText('.njw-proposal'),/Luna/)
      await snap(a,'suggestion')
      await a.click('.njw-proposal button')
      await a.keyboard.press('Escape')
      await all(playingFrames)
      await openPlan(c)
      await vote(c,'done')
      await all(()=>!!document.querySelector('.njw-roster [data-state=done]'))
      assert(!await a.isVisible('.njw-proposal button'))
      assert.equal(await a.evaluate(()=>watch.change({...sessionItem,number:'4'})),false)
      await all(()=>videos===1&&!media()?.paused)
      await snap(c,'decision-phone')
      await noOverflow(c)
      await vote(b,'choose')
      await all(()=>!document.querySelector('.njw-proposal'))
      await b.click('.njw-chat')
      await a.evaluate(()=>watch.control({type:'seek',seconds:119}))
      await all(()=>media()?.ended&&document.querySelector('.njw-plan')?.offsetWidth)
      assert(await a.isDisabled('.njw-plan [data-intent=next]'))
      await all(()=>!!document.querySelector('.njw-finale'))
      const fits=page=>page.evaluate(()=>{
        const player=document.querySelector('.np-player').getBoundingClientRect()
        return [...document.querySelectorAll('.np-finale .np-primary,.np-finale .np-series')].every(el=>{
          const rect=el.getBoundingClientRect()
          return rect.left>=player.left&&rect.right<=player.right&&rect.bottom<=player.bottom&&rect.top>=player.top
        })
      })
      await snap(a,'done-mac')
      assert(await fits(a))
      await snap(b,'done-phone')
      await vote(c,'done')
      await c.click('.njw-break')
      assert(!await c.isVisible('.nwb-secondary'))
      await c.click('.nwb-primary')
      await all(()=>!!document.querySelector('.njw-roster [data-state=away]')&&media().ended)
      assert(await c.isDisabled('.njw-plan [data-intent=next]'))
      assert.equal(await a.evaluate(()=>watch.change({...sessionItem,number:'4'})),false)
      await c.click('.njw-break')
      await c.click('.nwb-primary')
      await all(()=>!document.querySelector('.njw-roster [data-state=away]')&&media().ended)
      await vote(a,'next')
      await vote(b,'next')
      await all(()=>document.querySelectorAll('.njw-roster [data-state=next]').length===2&&videos===1)
      await snap(c,'last-vote')
      for(const page of pages)await noOverflow(page)
      for(const [width,height] of [[320,568],[844,390],[667,375],[390,844]]){
        await c.setViewportSize({width,height})
        await c.waitForTimeout(160)
        await snap(c,'decision-'+width)
        await noOverflow(c)
        assert(await fits(c),'Phone end screen cropped at '+width)
      }
      await vote(c,'next')
      await all(()=>videos===2&&media()?.currentTime>.35&&!media().paused&&!document.querySelector('.njw-roster :is([data-state=next],[data-state=done],[data-state=choose])'))
      await openPlan(b)
      await vote(b,'choose')
      await b.click('.njw-suggest')
      await b.click('.nsx-results .nsx-person:has-text("Luna")')
      await b.click('.njw-prompt .njw-choices button:first-child')
      await openPlan(a)
      await a.click('.njw-proposal button')
      await a.click('.njw-prompt .njw-choices button:first-child')
      await all(()=>videos===3&&!document.querySelector('.njw-proposal')&&document.querySelector('.njw-title').textContent.includes('Luna'))
      await all(playingFrames)
      await a.evaluate(()=>watch.close())
      await all(()=>!watch.active())
      assert.deepEqual(failures,[])
      console.log('PASS · identities, explicit plans, proposal preview, stop, undo, unanimous advance and reset')
      return
    }
    if(rounds){
      assert(mediaServer,'Provide the 120 second H.264 fixture')
      await a.evaluate(ids=>watch.start('group',ids,sessionItem),[moon.id,guest.id])
      await accept(a);await join(b);await join(c,2);await begin(b,c)
      await all(()=>document.querySelector('.nws-stage')&&media()?.paused)
      await snap(a,'countdown-host')
      await snap(c,'countdown-guest')
      await all(playingFrames)
      await b.evaluate(()=>watch.show())
      await b.fill('.njw-form input','¡Esa escena!')
      await b.press('.njw-form input','Enter')
      await a.waitForSelector('.nwm-note')
      assert.equal(await a.locator('.njw-chat').getAttribute('data-unread'),'1')
      await snap(a,'floats')
      await a.click('.njw-chat')
      await a.click('.nwm-add')
      await snap(a,'react-to-message')
      await a.click('.nwm-keys button:first-child')
      await all(()=>document.querySelector('.nwm-votes button[data-value="heart"]'))
      await snap(b,'reply')
      await a.waitForTimeout(410)
      await a.click('.nwm-votes button[data-value="heart"]')
      await all(()=>!document.querySelector('.nwm-votes button[data-value="heart"]'))
      // A break is an explicit decision. Cancelling it never sends a room command.
      await b.click('.njw-break')
      await snap(b,'break-phone')
      await b.click('.nwb-close')
      assert.equal(await b.locator('.nwb-dialog').count(),0)
      await b.click('.njw-break')
      await b.keyboard.press('Escape')
      assert.equal(await b.locator('.nwb-dialog').count(),0)
      await all(playingFrames)
      await a.click('.njw-break')
      await snap(a,'break-mac')
      await a.click('.nwb-secondary')
      await all(()=>!!document.querySelector('.nwm-break')&&!media().paused)
      const continued=await a.evaluate(()=>media().currentTime)
      await a.waitForFunction(t=>media().currentTime>t+.25,continued)
      await a.click('.njw-break')
      assert.equal(await a.isVisible('.nwb-secondary'),false)
      await a.click('.nwb-primary')
      await all(()=>document.querySelectorAll('.nwm-break').length===2&&!media().paused)
      await b.click('.njw-break')
      await b.click('.nwb-primary')
      await all(()=>media().paused&&wire.at(-1).paused&&document.querySelectorAll('.nwm-break').length===3)
      await snap(a,'break-received')
      const stopped=await c.evaluate(()=>media().currentTime)
      await b.click('.njw-break')
      await b.waitForSelector('.nwb-secondary')
      await snap(b,'break-return')
      assert.ok(Math.abs(stopped-await c.evaluate(()=>media().currentTime))<.3)
      await b.click('.nwb-primary')
      await all(playingFrames)
      await all(()=>document.querySelectorAll('.nwm-break').length===4)
      await a.click('.njw-line:first-child .nwm-add')
      await a.click('.nwm-answer')
      await a.click('.njw-quick')
      await snap(a,'chat-quick')
      await a.click('.njw-phrases button:first-child')
      assert.equal(await a.inputValue('.njw-form input'),'¿Viste eso?')
      assert.equal(await a.locator('.njw-line').count(),5)
      await snap(a,'chat-draft')
      await a.fill('.njw-form input','¡Qué buena escena!')
      await a.press('.njw-form input','Enter')
      await all(()=>document.querySelector('.nwm-quote')?.textContent.includes('¡Esa escena!'))
      await b.click('.nwm-quote')
      await b.waitForSelector('.njw-line.nwm-highlight')
      await snap(b,'chat-jump')
      await b.click('.njw-latest')
      assert.equal(await b.isVisible('.njw-latest'),false)
      assert.ok(await b.locator('.njw-log').evaluate(e=>e.scrollTop+e.clientHeight>=e.scrollHeight-3))
      await snap(a,'chat-thread')
      // The compact transport must route the owner through the return
      // decision. Announcing a return can deliberately preserve the pause.
      await a.click('.njw-break')
      await a.click('.nwb-primary')
      await all(()=>media().paused&&wire.at(-1).paused)
      await a.click('.njw-play[data-state="break"]')
      await a.click('.nwb-secondary')
      await all(()=>media().paused&&document.querySelectorAll('.nwm-break').length===6)
      // A notice on an existing pause never grants a fresh play action.
      await b.click('.njw-break')
      assert.equal(await b.isVisible('.nwb-secondary'),false)
      await b.click('.nwb-primary')
      await b.waitForSelector('.nwb-out')
      await b.click('.njw-break')
      assert.equal(await b.isVisible('.nwb-secondary'),false)
      await b.click('.nwb-primary')
      await all(()=>media().paused&&document.querySelectorAll('.nwm-break').length===8)
      await a.click('.njw-play')
      await all(playingFrames)
      await a.click('.njw-more')
      await a.waitForSelector('.njw-options .njw-pick')
      await a.keyboard.press('Escape')
      assert.equal(await a.locator('.nwm-sheet').count(),0)
      await all(playingFrames)
      assert.equal(await b.evaluate(()=>watch.change({...sessionItem,number:'4'})),false)
      assert.equal(await a.evaluate(()=>watch.change({...sessionItem,privateVideo:true})),false)
      await a.evaluate(()=>watch.control({type:'seek',seconds:119}))
      await all(()=>media()?.ended)
      await c.evaluate(()=>{globalThis.deferLoad=true})
      await a.click('.np-finale .np-primary')
      await a.waitForSelector('.nsx-results .nsx-person')
      await snap(a,'next-pick')
      await a.click('.nsx-results .nsx-person:has-text("Luna")')
      await c.waitForFunction(()=>!!globalThis.releaseLoad)
      await a.waitForFunction(()=>media()?.readyState>=2&&videos===2)
      await a.evaluate(()=>window.dispatchEvent(new CustomEvent('neko-transport',{detail:'play'})))
      await a.waitForTimeout(1400)
      assert(await a.evaluate(()=>media()?.paused&&media().currentTime<.2&&videos===2))
      await c.evaluate(()=>{globalThis.deferLoad=false;releaseLoad()})
      await all(()=>document.querySelector('.nws-stage')&&media()?.paused)
      await all(playingFrames)
      await all(()=>videos===2&&document.querySelector('.nwm-prior')&&document.querySelector('.njw-title').textContent.includes('Luna'))
      const samples=await Promise.all(pages.map(p=>p.evaluate(()=>media().currentTime)))
      assert(Math.max(...samples)-Math.min(...samples)<.6,JSON.stringify(samples))
      assert.equal(await c.evaluate(()=>testState.history.length),0)
      await a.evaluate(()=>watch.control({type:'seek',seconds:119}))
      await all(()=>media()?.ended)
      await a.click('.np-finale .np-secondary')
      await all(()=>videos===3&&document.querySelector('.nws-stage')&&media()?.paused)
      await all(playingFrames)
      await a.evaluate(()=>watch.close())
      await all(()=>!watch.active()&&!document.querySelector('.nws-stage,.nwm-feed'))
      assert.deepEqual(failures,[])
      console.log('PASS · break choices, shared resume, replies, quick phrases, reactions, video end, title switch, slow guest and consent',samples)
      return
    }
    if(checkIns){
      await a.evaluate(ids=>watch.start('group',ids,sessionItem),[moon.id,guest.id])
      await accept(a);await join(b);await join(c,2);await begin(b,c)
      await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('Juntos'))
      await b.evaluate(()=>watch.show())
      await b.click('.njw-more')
      await b.click('.njw-check-in')
      await b.click('.nci-step:has([value="15"])')
      await b.click('.nci-editor .nci-primary')
      await b.keyboard.press('Escape')
      assert.equal(await b.evaluate(()=>testState.checkInInterval),15)
      for(const p of pages)await p.waitForFunction(()=>media()?.currentTime>1&&framesDecoded>3)
      await b.evaluate(()=>previousViewing())
      await b.waitForSelector('.nci-overlay')
      const started=Date.now()
      await b.waitForFunction(()=>{
        const video=document.querySelector('.playerHost').getBoundingClientRect()
        const alert=document.querySelector('.nci-overlay')?.getBoundingClientRect()
        return alert&&alert.top>=video.bottom-1&&alert.bottom<=innerHeight
      })
      await snap(b,'check-in-asking')
      for(const p of [a,c])assert.equal(await p.locator('.nci-overlay').count(),0)
      await b.waitForFunction(()=>nekoTogether.checkIn.status()?.phase==='paused',null,{timeout:85000})
      assert.ok(Date.now()-started>58000)
      for(const p of pages)await p.waitForFunction(()=>wire.at(-1).paused&&media().paused)
      const times=await Promise.all(pages.map(p=>p.evaluate(()=>media().currentTime)))
      console.log('Paused after',Math.round((Date.now()-started)/1000),'s at',times)
      assert.ok(Math.max(...times)-Math.min(...times)<.8)
      await snap(b,'check-in-paused')
      await b.click('.nci-overlay .nci-primary')
      for(const p of pages)await p.waitForFunction(at=>!media().paused&&media().currentTime>at+1,times[0])
      for(const p of [a,b])assert.ok(await p.evaluate(()=>testState.sharedProgress?.length))
      assert.equal(await c.evaluate(()=>testState.history.length),0)
      await a.evaluate(()=>watch.control({type:'seek',seconds:119}))
      await all(()=>media()?.ended)
      await a.click('.np-finale .np-secondary')
      await all(()=>videos===2&&document.querySelector('.nws-stage')&&media()?.paused)
      await all(playingFrames)
      await a.evaluate(()=>watch.close())
      await b.waitForFunction(()=>!watch.active())
      assert.deepEqual(failures,[])
      console.log('OK · Check-in, room pause and resume with decoded frames, two profiles, a separate account and history opt-out')
      return
    }
    if(network){
      await a.evaluate(ids=>watch.start('group',ids,sessionItem),[moon.id,guest.id])
      await accept(a);await join(b);await join(c,2);await begin(b,c)
      await benchmark([a,b,c])
      assert.deepEqual(failures,[])
      return
    }
    // Crossing invitations with no title must form a single lobby without
    // preparing a player. Either profile may win the server transaction.
    const parentID=(await send(parent,{op:'state'})).me.id
    await Promise.all([[a,moon.id],[b,parentID]].map(([p,id])=>p.evaluate(id=>watch.start('group',[id],null),id)))
    await Promise.all([accept(a),accept(b,2)])
    for(const p of [a,b])await p.waitForSelector('.njw-waiting .njw-lobby')
    const snapshots=await Promise.all([parent,sibling].map(p=>send(p,{op:'state'})))
    const rooms=snapshots.map(v=>v.watch.live[0])
    assert(rooms[0].lobby&&rooms[0].room===rooms[1].room)
    assert(snapshots.every(v=>!v.watch.invites.length))
    const [owner,partner]=rooms[0].from===parentID?[a,b]:[b,a]
    await owner.waitForSelector('.njw-begin:enabled')
    await partner.fill('.njw-form input','¿Qué vemos?')
    await partner.press('.njw-form input','Enter')
    await owner.getByText('¿Qué vemos?',{exact:true}).first().waitFor()
    for(const p of [owner,partner])assert.equal(await p.evaluate(()=>videos),0)
    await owner.evaluate(()=>watch.close())
    await partner.waitForFunction(()=>!watch.active())
    // Stress a long invitation without making a real request. Deferring it
    // must not dismiss the later invitation from the connected test profile.
    for(const [width,height] of [[320,568],[568,320]]){
      await b.setViewportSize({width,height})
      await b.evaluate(room=>watch.inbox({invites:[{mode:'sofa',name:'A'.repeat(30),room,
        item:{...sessionItem,title:'Moonlight'.repeat(17)}}]}),'sample-'+width)
      await b.click('.njw-invite button:first-of-type')
      assert(await b.evaluate(()=>{
        const dialog=document.querySelector('.njw-prompt')
        return dialog.scrollWidth<=dialog.clientWidth+1&&dialog.scrollTop===0&&document.activeElement.id==='njw-heading'
      }),'The heading of a long invitation must remain visible at '+width)
      await b.click('.njw-choices button:last-child')
      assert(!await b.isVisible('.njw-invite'))
    }
    await b.setViewportSize({width:390,height:844})
    await a.evaluate(id=>watch.start('sofa',[id],sessionItem),moon.id)
    await snap(a,'create-room')
    await accept(a)
    await b.evaluate(()=>readInbox())
    await snap(b,'invite')
    await b.click('.njw-invite button:first-of-type')
    await snap(b,'join-room')
    assert(!await b.isVisible('.njw-invite'))
    assert(await b.evaluate(()=>document.activeElement.matches('#njw-heading')))
    assert.equal(await b.locator('.njw-choices button[title]').count(),0)
    await b.keyboard.press('Escape')
    await b.waitForSelector('.njw-invite')
    await b.click('.njw-invite button:first-of-type')
    await b.click('.njw-choices button:nth-child(3)')
    await a.waitForFunction(()=>!watch.active())
    await a.evaluate(id=>watch.start('sofa',[id],sessionItem),moon.id)
    await accept(a)
    await join(b)
    assert.equal(await a.evaluate(()=>videos),0)
    await begin(b)
    await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('Juntos'))
    await a.click('.njw-bar button:first-of-type')
    await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('En pausa'))
    assert.equal(await b.evaluate(()=>videos),0)
    if(process.env.NEKO_WATCH_TV){
      await a.evaluate(()=>{
        globalThis.testingTV=true
        globalThis.nekoTogether={tvMode:()=>watch.active()?'watch':'solo',tvVote:r=>watch.voteNext(r),tvReact:name=>watch.tvReact(name),tvChat:data=>watch.tvChat(data),tvLines:()=>watch.tvLines(),tvStatus:()=>watch.tvStatus()}
        globalThis.nekoIsSticker=s=>typeof s==='string'
        const host=globalThis.nekoTVSession=NekoTVRoom('renderer',{
          control:d=>watch.control(d),
          chapters:()=>({previous:'0.125',next:'2.5'}),
          pulse:s=>watch.pulse({...sessionItem,...s}),
          end:()=>clearInterval(timer)
        })
        let at=0,paused=true,commandUntil=0
        const timer=setInterval(()=>{
          if(!paused)at+=.43
          const result=host.receive('renderer','tick',{seconds:Math.floor(at),duration:lastPulse.duration,paused,ahead:25,display:true,remote:true,
            commanded:performance.now()<commandUntil})
          // As in TVController.drive, an acknowledged command is not a fresh
          // physical remote input, even if the room changed in the meantime.
          if(Number.isFinite(result.seek)||typeof result.paused==='boolean')commandUntil=performance.now()+2000
          if(Number.isFinite(result.seek))at=Math.floor(result.seek)
          if(typeof result.paused==='boolean')paused=result.paused
          globalThis.screenReport={at,paused,...result}
        },430)
      })
      await b.fill('.njw-remote input','15')
      await a.waitForFunction(()=>globalThis.screenReport?.at===15&&screenReport.paused)
      assert.deepEqual(await a.evaluate(()=>[screenReport.display.previous,screenReport.display.next]),['0.125','2.5'])
      await b.click('.njw-bar button:first-of-type')
      await a.waitForFunction(()=>screenReport.at>17&&!screenReport.paused)
      await b.click('.njw-palette button:first-child')
      await a.waitForFunction(()=>!!screenReport.sticker&&screenReport.display.react)
      assert.equal(await a.evaluate(()=>nekoTVSession.receive('renderer','input',{type:'reaction',value:'invalid'})),false)
      assert.equal(await a.evaluate(()=>nekoTVSession.receive('renderer','input',{type:'reaction',value:'hug'})),true)
      await b.waitForFunction(()=>document.querySelector('.njw-stamp [aria-label="Hug"]'))
      await a.waitForFunction(()=>screenReport.lines.some(line=>line.mine&&line.sticker==='hug'))
      await a.waitForTimeout(350)
      assert.equal(await a.evaluate(()=>nekoTVSession.receive('renderer','input',{type:'chat',text:'Hello from the TV remote'})),true)
      await b.waitForFunction(()=>document.body.innerText.includes('Hello from the TV remote'))
      assert.equal(await a.evaluate(()=>JSON.stringify(screenReport.display).includes('Hello from the TV remote')),false)
      const remoteBreak=(type,text)=>a.evaluate(data=>nekoTVSession.receive('renderer','input',data),{type,text})
      await a.waitForTimeout(350)
      assert.equal(await remoteBreak('away','notify'),true)
      await a.waitForFunction(()=>screenReport.display.onBreak&&!screenReport.paused&&
        screenReport.lines.some(line=>line.mine&&line.text==='Ya vuelvo'))
      assert.equal(await a.evaluate(()=>screenReport.display.resumeBreak),false)
      assert.equal(await remoteBreak('returned','resume'),true)
      await a.waitForFunction(()=>!screenReport.display.onBreak&&!screenReport.paused)
      assert.equal(await remoteBreak('away','pause'),true)
      await a.waitForFunction(()=>screenReport.display.onBreak&&screenReport.display.resumeBreak&&screenReport.paused)
      assert.equal(await remoteBreak('returned','resume'),true)
      await a.waitForFunction(()=>!screenReport.display.onBreak&&!screenReport.paused)
      await a.evaluate(()=>nekoTVSession.receive('renderer','input',{type:'pause'}))
      await b.waitForFunction(()=>wire.at(-1).paused)
      await b.evaluate(()=>watch.close())
      await a.waitForFunction(()=>!watch.active())
      await a.evaluate(()=>nekoTVSession.close(false))
      assert.deepEqual(failures,[])
      console.log("PASS Watch room with a WebKit phone remote and a whole-second receiver clock")
      return
    }
    assert(await b.isVisible('.njw-greeting'))
    await b.focus('.njw-palette button:first-child')
    const selectedReaction=()=>b.evaluate(()=>document.activeElement.getAttribute('aria-label'))
    await b.keyboard.press('ArrowLeft')
    assert.equal(await selectedReaction(),'Dizzy')
    await b.keyboard.press('ArrowRight')
    assert.equal(await selectedReaction(),'Love it')
    await b.keyboard.press('End')
    assert.equal(await selectedReaction(),'Dizzy')
    await b.keyboard.press('Home')
    assert.equal(await selectedReaction(),'Love it')
    assert.equal(await b.locator('.njw-line').count(),0)
    await snap(b,'remote-empty')
    await b.fill('.njw-remote input','5')
    await a.waitForFunction(()=>Math.abs(media().currentTime-5)<.1&&!media().seeking)
    await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('En pausa'))
    await b.click('.njw-bar button:first-of-type')
    await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('Juntos'))
    if(mediaServer)await a.waitForFunction(()=>media()?.currentTime>1&&framesDecoded>3)
    if(mediaServer){
      await b.click('.njw-actions button:nth-child(2)')
      await b.click('.njw-log .njw-line button')
      await a.waitForFunction(()=>media()?.currentTime<.9&&!media().seeking&&!media().paused)
      assert.equal(await b.evaluate(()=>!!media()),false)
      await b.waitForTimeout(400)
    }
    await b.fill('.njw-form input','Salut!')
    await b.press('.njw-form input','Enter')
    await a.waitForFunction(()=>document.querySelector('.njw-log').textContent.includes('Salut!'))
    await b.waitForTimeout(320) // Room chat and stickers share a 300 ms cooldown.
    await b.click('.njw-palette button:last-child')
    await b.click('.njw-palette button:first-child')
    await a.waitForFunction(()=>document.querySelector('.njw-log svg[role="img"]'))
    assert.equal(await a.locator('.njw-log svg[role="img"]').first().getAttribute('aria-label'),'Beso')
    assert.equal(await a.locator('.njw-greeting').count(),0)
    await snap(b,'sofa-phone')
    await snap(a,'folded')
    const folded=await a.locator('.njw-dock').boundingBox()
    assert(folded.width<250&&folded.height<58)
    await a.focus('.njw-grip')
    await a.keyboard.press('ArrowLeft')
    assert((await a.locator('.njw-dock').boundingBox()).x<folded.x)
    await a.keyboard.press('Enter')
    await a.waitForSelector('.njw-wide')
    await snap(a,'sofa-mac')
    const right=(await a.locator('.njw-dock').boundingBox()).x
    await a.click('.njw-swap')
    assert((await a.locator('.njw-dock').boundingBox()).x<right)
    await a.click('.njw-swap')
    assert.equal((await a.locator('.njw-dock').boundingBox()).x,right)
    await a.focus('.njw-form input')
    await a.keyboard.press('Escape')
    assert(await a.evaluate(()=>document.activeElement.matches('.njw-chat[aria-expanded=false]')))
    await a.keyboard.press('Enter')
    await a.waitForSelector('.njw-wide')
    await a.evaluate(()=>setMini(true))
    await a.setViewportSize({width:360,height:202})
    await b.waitForTimeout(350)
    await b.fill('.njw-form input','Mini!')
    await b.press('.njw-form input','Enter')
    await a.waitForSelector('.nwm-note:has-text("Mini!")')
    await snap(a,'mini')
    assert.equal(await a.locator('.njw-dock').isVisible(),false)
    assert.equal((await a.locator('.playerHost').boundingBox()).width,360)
    await a.locator('.np-outside-duo').evaluate(el=>el.click())
    await a.setViewportSize({width:1160,height:730})
    await a.waitForSelector('.njw-wide')
    await b.evaluate(()=>watch.close())
    assert.equal(await b.evaluate(()=>testState.sharedProgress.length),1)
    await a.waitForFunction(()=>!watch.active())
    await a.evaluate(ids=>watch.start('group',ids,sessionItem),[moon.id,guest.id])
    await accept(a);await join(b);await join(c,2);await begin(b,c)
    await c.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('Together'))
    if(mediaServer)await validatePlayback([a,b,c])
    await c.evaluate(()=>watch.show())
    for(const [width,height] of [[320,568],[375,667],[390,844],[568,320],[667,375],[844,390]]){
      await c.setViewportSize({width,height})
      await c.evaluate(()=>{
        for(const [key,value] of Object.entries({sat:innerWidth===390?47:0,sab:innerWidth>=844||innerWidth===390?28:0,
          sal:innerWidth===844?47:0,sar:innerWidth===844?47:0}))
          document.documentElement.style.setProperty('--native-'+key,value+'px')
      })
      await c.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      await snap(c,'group-'+width)
      const result=await c.evaluate(()=>{
        const dock=document.querySelector('.njw-dock')
        const r=dock.getBoundingClientRect()
        const p=document.querySelector('.playerHost').getBoundingClientRect()
        const last=dock.querySelector('.njw-bar button:last-child').getBoundingClientRect()
        return (p.right<=r.left+1||p.bottom<=r.top+1)&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.left>=0&&r.top>=0&&dock.scrollWidth<=r.width+1&&dock.scrollHeight<=r.height+1&&last.right<=innerWidth-(innerWidth===844?47:0)
      })
      assert(result,'Room overflow '+width)
    }
    await c.click('.njw-bar button:first-of-type')
    await a.waitForFunction(()=>document.querySelector('.njw-status')?.textContent.includes('En pausa'))
    if(mediaServer){
      await a.waitForFunction(()=>media().paused&&!media().seeking)
      const target=await a.evaluate(()=>{
        const before=media().currentTime
        for(let n=0;n<2;n++)window.dispatchEvent(new CustomEvent('neko-transport',{detail:'forward'}))
        return before+20
      })
      for(const p of [a,b,c])await p.waitForFunction(t=>Math.abs(media().currentTime-t)<.2&&media().paused&&!media().seeking,target)
    }
    await a.evaluate(seconds=>Promise.all(Array.from({length:8},(_,i)=>watch.control({type:'seek',seconds:seconds-7+i}))),mediaServer?30:330)
    for(const p of [b,c])await p.waitForFunction(time=>Math.abs(media().currentTime-time)<.2&&media().paused&&!media().seeking,mediaServer?30:330)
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
    await snap(b,'review')
    await b.locator('.njw-range input').nth(1).fill('0:77')
    await b.click('.njw-choices button:first-child')
    assert(await b.locator('.njw-warning').isVisible())
    assert(await b.evaluate(()=>document.activeElement.matches('.njw-range input[aria-invalid=true]')))
    await snap(b,'review-error')
    await b.locator('.njw-range input').nth(1).fill('0:39')
    assert.equal(await b.locator('.njw-range input[aria-invalid]').count(),0)
    await confirm(b)
    assert.equal(await b.evaluate(()=>testState.history.find(r=>r.number==='4')?.seconds),39)
    await b.evaluate(async()=>watch.undo((await sendSocial({op:'state'})).watch.recent[0]))
    await confirm(b)
    assert.equal(await b.evaluate(()=>testState.history.some(r=>r.number==='4')),false)
    for(const p of [a,b,c])assert.deepEqual(await p.evaluate(()=>errors),[])
    assert.deepEqual(failures,[])
    console.log('OK · Local Worker and WebKit — private ID, remote scrubber, two profiles, cross-account group, consent, messages, correction and undo, mini and six phone sizes')
  }finally{
    await browser?.close()
    mediaServer?.close()
    for(const p of local)await send(p,null,'DELETE')
  }
}
async function validatePlayback(pages){
  const sample=async label=>{
    const states=await Promise.all(pages.map(p=>p.evaluate(()=>{
      const v=media(),{progress,hold,seconds,seek}=wire.at(-1)
      return {at:Date.now(),time:v.currentTime,rate:v.playbackRate,paused:v.paused,seeking:v.seeking,hold,seconds,seek,progress}
    })))
    const last=Math.max(...states.map(r=>r.at))
    const clocks=states.map(r=>r.time+(r.paused||r.seeking?0:(last-r.at)*r.rate/1000))
    const drift=Math.max(...clocks)-Math.min(...clocks)
    console.log(label,'times',clocks.map(v=>v.toFixed(3)).join(' '),'spread',Math.round(drift*1000)+'ms',
      'state',states.map(s=>s.hold||(s.paused?'paused':'playing')).join(' '))
    return {states,drift}
  }
  const [a,b,c]=pages
  try{
    await Promise.all(pages.map(p=>p.waitForFunction(()=>media()?.currentTime>.8&&framesDecoded>3)))
    await sample('first frames')
    await a.evaluate(()=>watch.control({type:'seek',seconds:50}))
    await c.waitForFunction(()=>media()?.seeking||media()?.readyState<3)
    await c.waitForTimeout(3600)
    const held=await sample('stalled')
    assert(held.states.every(r=>r.paused&&Math.abs(r.time-50)<.2&&r.hold==='loading'))
    assert(held.states[2].seeking)
    assert(held.states.every(r=>!r.progress||r.progress.every(([,end])=>end<50)))
    // A newer seek into already buffered video must be able to cancel the
    // blocked range before the simulated outage is lifted.
    await b.evaluate(()=>watch.control({type:'seek',seconds:12}))
    await Promise.all(pages.map(p=>p.waitForFunction(()=>!media().paused&&!media().seeking&&media().currentTime>12&&media().currentTime<20)))
    await sample('superseded')
    await a.evaluate(()=>watch.control({type:'seek',seconds:50}))
    await c.waitForFunction(()=>media().seeking&&media().currentTime>45)
    mediaServer.release()
    await Promise.all(pages.map(p=>p.waitForFunction(()=>media()?.currentTime>51&&!media().paused&&media().readyState>=3)))
    await c.waitForTimeout(2000)
    const after=await sample('after stall')
    assert(after.states.every(s=>!s.paused&&!s.seeking&&!s.hold))
    assert(after.drift<.35,'Clock divergence after the slow client resumed')
    assert(after.states[0].progress.some(([start,end])=>start===50&&end>51))
    assert.equal(after.states[2].progress,undefined)
    await b.evaluate(()=>watch.control({type:'rate',speed:1.5}))
    await Promise.all(pages.map(p=>p.waitForFunction(()=>Math.abs(media().playbackRate-1.5)<.1)))
    await a.waitForTimeout(800)
    await sample('at 1.5x')
    await a.evaluate(()=>watch.control({type:'seek',seconds:media().duration-4}))
    await Promise.all(pages.map(p=>p.waitForFunction(()=>media().ended||document.querySelector('.np-player').dataset.mode==='ended')))
    await sample('end')
    await a.locator('.np-finale button').last().click()
    await Promise.all(pages.map(p=>p.waitForFunction(()=>!media().paused&&media().currentTime>.4&&media().currentTime<10&&!media().seeking)))
    await sample('replay')
  }finally{
    await sample('last')
    if(process.env.NEKO_CAPTURE)for(const [i,p] of pages.entries()){
      fs.writeFileSync(path.join(process.env.NEKO_CAPTURE,'group-'+i+'.json'),JSON.stringify(await p.evaluate(()=>measurements)))
      fs.writeFileSync(path.join(process.env.NEKO_CAPTURE,'wire-'+i+'.json'),JSON.stringify(await p.evaluate(()=>wire)))
    }
  }
}
async function benchmark(pages){
  const [a,,c]=pages,metrics={network,warm:[]}
  const wait=(fn,x)=>Promise.all(pages.map(p=>p.waitForFunction(fn,x)))
  const playing=target=>wait(t=>!wire.at(-1).hold&&media()?.currentTime>=t+.15&&!media().paused&&!media().seeking,target)
  const save=(name,data)=>{
    if(process.env.NEKO_CAPTURE)fs.writeFileSync(path.join(process.env.NEKO_CAPTURE,network+'-'+name+'.json'),JSON.stringify(data))
  }
  try{
    await wait(()=>media()?.readyState>=3&&!media().seeking&&!wire.at(-1)?.hold)
    const start=Date.now()
    await a.evaluate(()=>watch.control({type:'play'}));await playing(0)
    metrics.startMs=Date.now()-start
    await a.evaluate(()=>watch.show())
    for(const line of ['What a great episode!','I like the scenery.','Can we watch another?']){
      await a.fill('.njw-form input',line)
      await a.press('.njw-form input','Enter')
      await a.waitForTimeout(380)
    }
    await wait(()=>document.querySelector('.njw-log')?.textContent.includes('Can we watch another?'))
    await a.waitForTimeout(900)
    for(const target of [2,4,6,50]){
      const rev=await a.evaluate(()=>wire.at(-1).revision)
      let start=Date.now()
      await a.evaluate(seconds=>watch.control({type:'seek',seconds}),target)
      await wait(n=>wire.at(-1).revision>n,rev)
      if(target===50&&network==='mixed'){
        await c.waitForFunction(()=>media().seeking&&media().currentTime>45)
        await c.waitForTimeout(1400)
        await wait(()=>media().paused&&wire.at(-1).hold==='loading'&&(!wire.at(-1).progress||wire.at(-1).progress.every(([,end])=>end<50)))
        mediaServer.release();start=Date.now()
      }
      await playing(target)
      if(target===50){
        metrics.firstFrameMs=Date.now()-start
        // An isolated frame can arrive before the continuous byte range.
        // Require a running decoder and at least one second of usable data.
        await wait(()=>!wire.at(-1).hold&&!media().paused&&!media().seeking&&NekoRouting.ahead(media())>=1)
        metrics.lastMs=Date.now()-start
      }
      else metrics.warm.push(Date.now()-start)
      await a.waitForTimeout(420)
    }
    await a.waitForTimeout(1600)
    const rows=await Promise.all(pages.map(p=>p.evaluate(()=>({
      wall:Date.now(),time:media().currentTime,framesDecoded,count:wire.length,bytes:wire.reduce((sum,r)=>sum+r.bytes,0),
      held:!!wire.at(-1)?.hold,playing:!media().paused&&!media().seeking
    }))))
    const clocks=rows.map(r=>r.time*1000-r.wall)
    metrics.spreadMs=Math.round(Math.max(...clocks)-Math.min(...clocks))
    metrics.rebuffers=await c.evaluate(()=>wire.filter((r,i)=>r.revision===wire.at(-1).revision&&
      wire[i-1]?.revision===r.revision&&r.hold==='loading'&&!wire[i-1].hold).length)
    if(network==='mixed'){
      metrics.gap=await c.evaluate(()=>{
        const jumped=wire.filter(r=>r.revision===wire.at(-1).revision)
        const first=measurements.find(([at,time,,,seeking,,,ahead])=>at>=jumped[0].at&&time>=50&&!seeking&&ahead>=1)
        return Math.max(0,...jumped.filter(r=>r.at<first?.[0]).map(r=>r.seconds-50))
      })
    }
    metrics.clients=rows
    metrics.elapsedMs=Date.now()-start
    metrics.bytes=rows.reduce((sum,r)=>sum+r.bytes,0)
    assert.equal(await c.evaluate(()=>testState.history.length),0)
    console.log(JSON.stringify(metrics));save('metrics',metrics)
    assert(rows.every(row=>row.framesDecoded>10))
    assert(metrics.spreadMs<350)
    assert(rows.every(row=>row.playing&&!row.held),'Room still stalled after the link recovered')
    assert.equal(metrics.rebuffers,0,'Rebuffered after the initial hold')
    if(network==='mixed')assert(metrics.gap<.2,'The clock advanced while the slow client lacked a playable range')
  }finally{
    for(const [i,p] of pages.entries())save('trace'+i,await p.evaluate(()=>({wire,measurements,notices})))
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
