async function testBuffer(){
  function countWrites(v){
    let value=v.currentTime
    const writes=[]
    Object.defineProperty(v,'currentTime',{configurable:true,get:()=>value,set:t=>{value=t;writes.push(t)}})
    return writes
  }
  const change=at=>{
    const control=q('.np-progress')
    control.value=at
    control.dispatchEvent(new Event('input'))
  }
  await test('Reject a four-minute video before reporting progress and resume the valid copy',async()=>{
    const reported=[],started=[]
    run({},{number:1151,info:{runtime:'24 min'},resume:515,
      airVideo:v=>{
        v.duration=seen.length?1440:240
        v.addEventListener('playing',()=>started.push(v.duration))
      },report:(_,pos,total)=>reported.push(total)})
    await ready('B')
    assert(media().currentTime===515&&started.join()==='1440'&&!reported.includes(240),'Rejected track displayed or start position lost')
    assert(nekoRoutes.rejected('jk/1/a',{source:'jk',number:'1151',slug:'local'}),'Failure not linked to episode')
    assert(!nekoRoutes.read('jk/1/a'),'A wrong resource was confused with a slow network')
  })
  await test('Reject samples even when their duration matches',async()=>{
    run({},{airVideo:v=>Object.defineProperty(v,'currentSrc',{value:seen.length?'https://media.invalid/program.mp4':'https://media.invalid/demo.mp4'})})
    await ready('B')
    assert(clicks.join()==='B','Incorrect copy change')
  })
  await test('Short episodes may run for four minutes',async()=>{
    run({},{info:{runtime:'4 min'},airVideo:v=>v.duration=240})
    await ready('A')
    assert(!clicks.length&&media().duration===240,'A legitimate short format was excluded')
  })
  await test('An all-sample list neither plays nor loops',async()=>{
    const reports=[]
    run({},{info:{duration:'24 min por episodio'},airVideo:v=>v.duration=240,report:(...args)=>reports.push(args)})
    await ensure(()=>mode()==='error','An incompatible video was accepted')
    assert(!reports.length&&clicks.join()==='B'&&q('.np-message').textContent.includes('no coincide'),'History altered or an attempt repeated')
  })
  await test('Late metadata still rejects incompatible lengths',async()=>{
    run({},{info:{runtime:'22 min'},stuck:'A'})
    await ensure(()=>!!media(),'First copy not created')
    const v=media()
    v.readyState=1;v.duration=240
    v.dispatchEvent(new Event('loadedmetadata'))
    await ready('B')
    assert(v.paused,'Sample still audible')
  })
  await test('An opaque replacement cannot finish a real episode, alter progress or win a download',async()=>{
    const progress=[],downloads=[]
    run({},{autoplay:true,info:{runtime:'24 min',next:'4'},report:at=>progress.push(at),
      download:r=>downloads.push(r),airVideo:v=>Object.defineProperty(v,'currentSrc',{
        value:'https://cdn.invalid/episode.mp4',writable:true})})
    await ready('A')
    const v=media()
    v.currentTime=462
    v.dispatchEvent(new Event('timeupdate'))
    v.currentSrc='https://cdn.invalid/other-file.mp4'
    v.currentTime=3
    v.ended=true
    window.dispatchEvent(new Event('neko-download'))
    v.dispatchEvent(new Event('ended'))
    await ready('B')
    assert(v.paused&&v.muted&&!config.dest&&!progress.includes(3)&&!downloads.some(r=>r.url),'Unverified resource was used')
    assert(media().currentTime===462&&clicks.join()==='B','Recovery lost the last verified position')
  })
  await test('Startup waits for duration even if an embedded video starts early',async()=>{
    const plays=[]
    run({},{stuck:'A',airVideo:v=>v.addEventListener('play',()=>plays.push(v.duration))})
    await ensure(()=>!!media(),'No initial candidate')
    const v=media()
    v.duration=NaN
    v.dispatchEvent(new Event('playing'))
    await delay(190)
    assert(!plays.length&&v.muted&&mode()==='loading'&&!q('.np-episode').hasAttribute('data-verified'),'Premature playback')
    v.readyState=1
    v.duration=30
    v.dispatchEvent(new Event('loadedmetadata'))
    await ready('B')
    assert(plays.join()==='1410'&&v.paused,'Short advertisement started')
  })
  await test('Coalesce six unbuffered seeks at the latest point',async()=>{
    run();await ready('A')
    const v=media()
    v.currentTime=180
    const writes=countWrites(v)
    for(let i=0;i<6;i++)q('.np-forward').click()
    assert(q('.np-progress').value==='240'&&writes.length===0,'Clock or queue missed the seek burst')
    await ensure(()=>writes.length>0,'Command not executed')
    assert(writes.join()==='240'&&!v.paused,'Requested intermediate ranges')
  })
  await test('Separate seek delay from a stall just after resuming',async()=>{
    run();await ready('A')
    const v=media()
    change(116)
    v.seeking=true
    v.dispatchEvent(new Event('seeking'))
    v.dispatchEvent(new Event('waiting'))
    tick(460)
    v.seeking=false
    v.dispatchEvent(new Event('seeked'))
    v.currentTime=116.2
    v.dispatchEvent(new Event('timeupdate'))
    tick(200)
    v.dispatchEvent(new Event('waiting'))
    tick(530)
    v.dispatchEvent(new Event('playing'))
    q('.np-settings').click()
    assert(q('.np-health .np-stat:nth-child(4) strong').textContent==='1','Subsequent stall lost or counted twice')
  })
  await test('Buffered seeks are immediate and dragging cancels pending seeks',async()=>{
    run();await ready('A')
    const v=media(),writes=countWrites(v)
    q('.np-forward').click()
    assert(writes.join()==='10','Unnecessary wait for buffered range')
    v.currentTime=60
    q('.np-forward').click()
    change(251)
    await delay(220)
    assert(v.currentTime===251&&!writes.includes(70),'Stale seek applied')
  })
  await test('Remote buffer ranges survive seeks and stale signals cannot move the cursor',async()=>{
    run({},{hl:true})
    await ensure(()=>mode()==='media','Missing remote viewer')
    const f=q('.np-episode'),bar=q('.np-progress')
    const ranges=[[0,36],[70,125],[184,195]]
    sendSynthetic(f,'progress',{ranges,seekId:0})
    const initial=bar.style.getPropertyValue('--np-ranges')
    assert(initial.split('transparent').length===7,'Missing ranges or filled gaps')
    change(81)
    sendSynthetic(f,'timeupdate',{currentTime:20,seekId:0,ranges:[[0,36]]})
    assert(+bar.value===81&&initial===bar.style.getPropertyValue('--np-ranges'),'Earlier reply reversed seek')
    sendSynthetic(f,'seeked',{currentTime:81,seekId:1,ranges,buffered:125})
    q('.np-settings').click()
    assert(q('.np-health .np-stat:nth-child(3) strong').textContent.includes('44,0'),'Gap counted as playback time')
    sendSynthetic(f,'progress',{currentTime:81,seekId:1,ranges:[[70,125]],buffered:125})
    assert(bar.style.getPropertyValue('--np-ranges').split('transparent').length===3,'Discarded range reported available')
  })
  await test('Remote viewers also reject four-minute mismatches',async()=>{
    run({},{hl:true,connectedOnly:'A',info:{runtime:'24 min'}})
    await ensure(()=>q('.np-player')?.dataset.connected,'Viewer not connected')
    sendSynthetic(q('.np-episode'),'playing',{duration:240})
    await ensure(()=>mode()==='media'&&q('.np-episode').dataset.testHost==='B','Viewer not replaced')
    assert(hosts.join()==='A,B','Repeated routes tested')
  })
  await test('Empty seeks switch earlier to proven routes and retain the destination',async()=>{
    run({A:[1080,1],B:[720,2]});await ready('A')
    const v=media();v.currentTime=401;v.seeking=true;v.dispatchEvent(new Event('seeking'))
    tick(6300)
    await ready('B')
    assert(media().currentTime===401,'Seek position lost')
  })
  await test('Seeks with incoming data preserve the connection',async()=>{
    run({A:[1080,1],B:[720,2]});await ready('A')
    const v=media();v.currentTime=401;v.seeking=true;v.dispatchEvent(new Event('seeking'))
    v.buffered={length:1,start:()=>400,end:()=>407}
    tick(6300)
    assert(media()===v&&server()==='A','Changed route as data arrived')
  })
  await test('A six-second seek avoids restarting on an eleven-second copy',async()=>{
    run({A:[1080,1],B:[720,11]});await ready('A')
    const v=media();v.currentTime=401;v.seeking=true;v.dispatchEvent(new Event('seeking'))
    tick(6300)
    assert(!clicks.length&&media()===v,'Left early for a slower route')
    tick(5100)
    await ready('B')
    assert(media().currentTime===401,'Target lost when headroom ran out')
  })
  const coldSeek=(at=615)=>{
    const v=media()
    v.seeking=true
    change(at)
    v.dispatchEvent(new Event('seeking'))
    return v
  }
  await test('Without history an explicit empty seek tries another copy at the exact second',async()=>{
    run();await ready('A')
    coldSeek()
    tick(7400)
    assert(!clicks.length,'Premature change')
    tick(900)
    await ready('B')
    assert(media().currentTime===615&&clicks.join()==='B','Target lost')
    coldSeek(716)
    tick(12500)
    assert(mode()==='media'&&clicks.join()==='B','The last route was abandoned or a cycle was created')
  })
  await test('Without history quality preference adjusts seek tolerance',async()=>{
    for(const [priority,limit] of [['smooth',6500],['quality',11000]]){
      run({},{priority});await ready('A')
      coldSeek()
      tick(limit-800)
      assert(!clicks.length,'Deadline too short in '+priority)
      tick(950)
      await ready('B')
      assert(media().currentTime===615,'Lost target for '+priority)
    }
  })
  await test('Without history preserve fractional progress, pause and sole route',async()=>{
    run();await ready('A')
    const v=coldSeek()
    v.buffered={length:1,start:()=>615,end:()=>615.08}
    v.dispatchEvent(new Event('progress'))
    tick(9500)
    assert(!clicks.length&&media()===v,'Freshly received range discarded')
    v.pause()
    coldSeek(700)
    tick(12500)
    assert(!clicks.length&&v.paused,'It resumed or changed while on pause')
    run({},{onlyNativeA:true});await ready('A')
    coldSeek()
    tick(12100)
    assert(!clicks.length&&mode()==='media','Sole source abandoned')
  })
  await test('Cold startup retains twelve seconds of headroom and switches after sixteen',async()=>{
    run({},{stuck:'A',airVideo:v=>v.buffered={length:0}})
    await ensure(()=>media()?.dataset.host==='A','The first copy was not mounted')
    tick(12500)
    assert(!clicks.length,'Normal startup interrupted')
    tick(4100)
    await ready('B')
    assert(clicks.join()==='B','Empty startup never recovered')
  })
  await test('A verified faster copy can recover a silent startup before the generic timeout',async()=>{
    run({A:[1080,2],B:[720,3]},{stuck:'A'})
    await ensure(()=>media()?.dataset.host==='A','Missing the original source')
    tick(6100)
    assert(!clicks.length,'Normal startup interrupted')
    tick(3200)
    await ready('B')
    assert(clicks.join()==='B','A dead source continued to block playback')
  })
  await test('Replacement frames cannot extend a silent startup forever',async()=>{
    run({},{onlyNativeA:true,stuck:'A'})
    await ensure(()=>media()?.dataset.host==='A','Missing the original source')
    tick(23000)
    const parent=q('.np-episode').contentDocument
    const stale=media()
    q('#video_box',parent).replaceChildren(parent.createElement('iframe'))
    stale.dispatchEvent(new Event('error'))
    assert(mode()==='loading','An obsolete element failed a newer stream')
    tick(100)
    assert(mode()==='loading','Timed out before the startup limit')
    tick(5100)
    assert(mode()==='error','Nested navigation restarted the deadline')
  })
  await test('An earlier sibling iframe cannot displace the actual player',async()=>{
    run();await ready('A')
    const original=media(),parent=q('.np-episode').contentDocument
    const other=parent.createElement('iframe')
    q('#video_box',parent).prepend(other)
    setupMedia(other,'unrelated')
    tick(500)
    assert(!original.paused&&original.hasAttribute('data-neko-media')&&q('video',other.contentDocument).paused,'Unrelated media promoted')
  })
  await test('An interrupted seek retains the requested target despite stale decoder position',async()=>{
    run();await ready('A')
    const v=coldSeek(619)
    v.currentTime=23
    v.buffered={length:2,start:i=>i?618:0,end:i=>i?619.15:24}
    v.dispatchEvent(new Event('progress'))
    tick(1600)
    fail()
    await ready('B')
    assert(media().currentTime===619,'Incoming bytes were mistaken for a completed seek')
  })
  await test('A small timestamp discontinuity is crossed only once, after a sustained freeze',async()=>{
    run();await ready('A')
    const v=media()
    v.currentTime=5
    v.buffered={length:2,start:i=>i?5.12:0,end:i=>i?9:5}
    const writes=countWrites(v)
    v.dispatchEvent(new Event('waiting'))
    tick(860)
    assert(!writes.length,'A short stall forced a seek')
    tick(900)
    assert(writes.length===1&&writes[0]>5.12&&writes[0]<5.16,'Missing correction inside the next range')
    v.currentTime=5
    tick(2200)
    assert(writes.length===2&&!clicks.length,'Repeated a correction without new frames')
  })
  await test('No automatic skips through missing data, an empty next segment, or shared playback',async()=>{
    run();await ready('A')
    const v=media()
    v.currentTime=5
    const writes=countWrites(v)
    v.dispatchEvent(new Event('waiting'))
    for(const [start,end] of [[5.8,13],[5.12,5.2],[5,9]]){
      v.buffered={length:2,start:i=>i?start:0,end:i=>i?end:5}
      tick(1800)
    }
    document.body.classList.add('neko-duo')
    try{
      v.buffered={length:2,start:i=>i?5.12:0,end:i=>i?13:5}
      tick(300)
      assert(!writes.length&&!clicks.length,'Skipped unverified content or changed the room timeline')
    }finally{document.body.classList.remove('neko-duo')}
  })
  await test('Resumed motion clears stale waits at HAVE_CURRENT_DATA and late waits respect pause',async()=>{
    run();await ready('A')
    const v=media()
    const stalled=()=>q('.np-player').classList.contains('np-wait')
    v.readyState=2
    v.dispatchEvent(new Event('waiting'))
    await ensure(stalled,'Missing waiting state')
    v.currentTime=.04;v.dispatchEvent(new Event('timeupdate'))
    assert(stalled(),'A single frame cleared a real stall')
    v.currentTime=.27;v.dispatchEvent(new Event('timeupdate'))
    assert(!stalled(),'The loading indicator covered moving video')
    v.pause()
    v.dispatchEvent(new Event('waiting'))
    await delay(410)
    assert(v.paused&&!stalled(),'A late wait covered paused playback')
  })
  await test('A dropped seek is retried once and a stale playhead cannot reverse the clock',async()=>{
    run();await ready('A')
    const v=media(),writes=[]
    let position=112
    Object.defineProperty(v,'currentTime',{configurable:true,get:()=>position,set:t=>writes.push(t)})
    change(68)
    position=113
    v.dispatchEvent(new Event('timeupdate'))
    assert(+q('.np-progress').value===68,'A stale position undid a pending rewind')
    tick(800)
    assert(writes.length===1,'Duplicated a pending seek')
    tick(1000);tick(2300)
    assert(writes.join()==='68,68','Dropped request was not retried exactly once')
    position=68
    v.dispatchEvent(new Event('seeked'))
    position=68.3
    v.dispatchEvent(new Event('timeupdate'))
    assert(Math.abs(+q('.np-progress').value-68.3)<.11&&!clicks.length,'Did not resume the decoder clock')
  })
  await test('A repeated tap advances from the requested frame and does not restart active network requests',async()=>{
    run();await ready('A')
    const v=media(),writes=[]
    Object.defineProperty(v,'currentTime',{configurable:true,get:()=>5,set:t=>{writes.push(t);v.seeking=true}})
    q('.np-forward').click()
    tick(2400)
    assert(writes.join()==='15'&&+q('.np-progress').value===15,'Seek started twice or jumped back')
    q('.np-forward').click()
    tick(2600)
    assert(writes.join()==='15,25'&&+q('.np-progress').value===25,'Second tap lost the pending destination')
    fail()
    await ready('B')
    assert(media().currentTime===25,'A buffered but unacknowledged seek lost its target')
  })
  await test('A decoder refusing to seek restores the real timeline after a bounded retry',async()=>{
    run();await ready('A')
    const v=media(),writes=[]
    Object.defineProperty(v,'currentTime',{configurable:true,get:()=>5,set:t=>writes.push(t)})
    change(100)
    tick(1800);tick(2600);tick(3900)
    assert(writes.join()==='100,100'&&+q('.np-progress').value===5&&!clicks.length,'Seek retry loop or stuck cursor')
  })
  await test('Resume keeps the saved checkpoint while a decoder reports stale frames',async()=>{
    const reports=[]
    run({},{resume:34,report:at=>reports.push(at),airVideo:v=>{
      if(seen.length)return
      let position=0
      Object.defineProperty(v,'currentTime',{configurable:true,get:()=>position,set:()=>{v.seeking=true}})
      v.lateFrame=()=>{position=1;v.dispatchEvent(new Event('timeupdate'))}
    }})
    await ready('A')
    media().lateFrame()
    media().pause()
    assert(+q('.np-progress').value===34&&!reports.includes(1),'A late frame displaced the saved checkpoint')
    fail()
    await ready('B')
    assert(media().currentTime===34,'Lost the saved position on recovery')
  })
  await test('A near-edge tap uses the next progress event instead of canceling an almost ready range',async()=>{
    run();await ready('A')
    const v=media()
    v.currentTime=3
    v.buffered.end=()=>10
    const writes=countWrites(v)
    q('.np-forward').click()
    assert(+q('.np-progress').value===13&&!writes.length,'Near tap failed to update the pending clock')
    v.buffered.end=()=>13.5
    v.dispatchEvent(new Event('progress'))
    assert(writes.join()==='13','A newly buffered tap waited for another timer')
    await delay(370)
    assert(writes.length===1,'The old timer replayed a completed jump')
  })
  await test('A growing neighboring range protects both known and cold forward seeks',async()=>{
    for(const routes of [{},{A:[1080,1],B:[720,2]}]){
      run(routes);await ready('A')
      const v=media()
      v.currentTime=3
      v.buffered.end=()=>10
      coldSeek(13)
      for(let i=1;i<=9;i++){
        v.buffered.end=()=>10+i*.25
        v.dispatchEvent(new Event('progress'))
        tick(1000)
      }
      assert(!clicks.length&&media()===v,'Switched while the original range was about to reach the target')
      v.buffered.end=()=>15
      v.seeking=false
      v.dispatchEvent(new Event('seeked'))
      v.currentTime=13.4
      v.dispatchEvent(new Event('timeupdate'))
      assert(+q('.np-progress').value>13&&!clicks.length,'Decoder never resumed at the target')
    }
  })
  await test('A stationary neighbor or a growing distant range cannot extend the seek deadline',async()=>{
    for(const target of [13,100]){
      run();await ready('A')
      const v=media()
      v.currentTime=3
      v.buffered.end=()=>10
      coldSeek(target)
      tick(7200)
      if(target===100)v.buffered.end=()=>11
      v.dispatchEvent(new Event('progress'))
      tick(1100)
      await ready('B')
      assert(media().currentTime===target,'Unrelated data blocked recovery or lost the target')
    }
  })
  await test('An adjacent trickle has its own hard timeout',async()=>{
    run();await ready('A')
    const v=media()
    v.currentTime=3
    v.buffered.end=()=>10
    coldSeek(13)
    for(let i=1;i<=13;i++){
      v.buffered.end=()=>10+i*.06
      v.dispatchEvent(new Event('progress'))
      tick(1000)
    }
    await ready('B')
    assert(media().currentTime===13&&clicks.join()==='B','An endless trickle prevented recovery')
  })
  async function interruptRepeatedly(track,base=201){
    for(let i=0;i<4;i++){
      track.currentTime=base+i
      track.dispatchEvent(new Event('waiting'))
      tick(600)
      track.dispatchEvent(new Event('playing'))
      tick(1000)
    }
    assert(!clicks.length,'Route changed after too few stalls')
    track.currentTime=base+4
    track.dispatchEvent(new Event('waiting'))
    tick(400)
  }
  await test('Repeated short stalls recover the same position using a proven alternative',async()=>{
    run({A:[1080,1],B:[720,2]});await ready('A')
    await interruptRepeatedly(media())
    await ready('B')
    assert(media().currentTime===205&&clicks.join()==='B','Change of position or more than one recovery')
  })
  await test('Brief stalls avoid slow restarts and last-second switches',async()=>{
    run({A:[1080,1],B:[720,7]});await ready('A')
    await interruptRepeatedly(media())
    assert(!clicks.length,'The change cost more time than pauses')
    run({A:[1080,1],B:[720,2]});await ready('A')
    await interruptRepeatedly(media(),1405)
    assert(!clicks.length,'The episode was restarted in its last second')
  })
  await test('Quality preference prevents downgrades after minor stalls',async()=>{
    run({A:[1080,1],B:[720,2]},{priority:'quality'});await ready('A')
    media().videoHeight=1080
    await interruptRepeatedly(media())
    assert(!clicks.length,'Quality preference ignored')
  })
  await test('Standby rejects short files and prepares the correct episode',async()=>{
    const prior=globalThis.NekoPlan
    const row={source:'jk',slug:'local',number:'1151',runtime:'24 min'}
    globalThis.nekoRoutes=NekoRouting.book()
    globalThis.NekoPlan={open:()=>({take:async()=>row})}
    const reserve=NekoStandby.create(document.body)
    let t
    try{
      clicks=[];seen=[];hosts=[]
      config={airVideo:v=>v.duration=seen.length?1440:240}
      reserve.prepare(row,0,'next')
      await ensure(()=>reserve.ready(),'The second copy was not ready')
      t=reserve.claim(row,0)?.transport
      assert(t?.media?.duration===1440&&t.media.paused&&t.media.muted&&t.key==='jk/1/b','Invalid standby')
    }finally{reserve.clear();t?.host.remove();globalThis.NekoPlan=prior}
  })
  await test('During a delayed host switch standby cannot promote the old iframe',async()=>{
    const prior=globalThis.NekoPlan
    const row={source:'jk',slug:'local',number:'4'}
    globalThis.nekoRoutes=NekoRouting.book()
    globalThis.nekoRoutes.record('jk/1/b',{at:Date.now(),height:1080,load:2,play:60,wait:0,fail:false})
    globalThis.NekoPlan={open:()=>({take:async()=>row})}
    const reserve=NekoStandby.create(document.body)
    let release,t
    try{
      clicks=[];seen=[];hosts=[]
      config={airVideo:v=>{
        if(seen.length)return
        const doc=v.ownerDocument.defaultView.frameElement.ownerDocument
        const button=doc.querySelectorAll('.servers')[1]
        const original=button.onclick
        button.onclick=()=>{release=original}
      }}
      reserve.prepare(row,0,'next')
      await ensure(()=>release,'Preferred source was not selected')
      await delay(300)
      assert(!reserve.ready(),'Videoframe A was associated with route B')
      release()
      await ensure(()=>reserve.ready(),'Expected the newly selected source')
      t=reserve.claim(row,0)?.transport
      assert(t?.key==='jk/1/b'&&t.media.dataset.host==='B'&&hosts.join()==='A,B','Standby route and media disagree')
    }finally{reserve.clear();t?.host.remove();globalThis.NekoPlan=prior;config={}}
  })
  await test('A silent remote standby yields once to a responsive backup',async()=>{
    const prior=globalThis.NekoPlan,known=globalThis.nekoHosts,timer=globalThis.setTimeout
    const names=['www.mp4upload.com','www.yourupload.com']
    const row={source:'av',slug:'local',number:'4',embeds:{SUB:names.map(host=>({url:'https://'+host+'/embed/local'}))}}
    globalThis.nekoRoutes=NekoRouting.book()
    globalThis.nekoHosts=names
    globalThis.NekoPlan={open:()=>({take:async()=>row})}
    const reserve=NekoStandby.create(document.body)
    let retry,t
    try{
      clicks=[];seen=[];hosts=[];config={hl:true}
      globalThis.setTimeout=(fn,ms,...args)=>{
        if(ms===16000)retry=fn
        return timer(fn,ms,...args)
      }
      reserve.prepare(row,0,'next')
      await ensure(()=>retry,'No deadline for an unresponsive remote player')
      const silent=q('.neko-buffer')
      retry()
      const frame=q('.neko-buffer')
      assert(frame&&!silent.isConnected&&hosts.length===2,'Inactive viewer still downloading')
      const data={channel:'neko/video',type:'canplay',token:frame.dataset.token,paused:true,muted:true,
        duration:1440,currentTime:0,buffered:12,readyState:4}
      window.dispatchEvent(new MessageEvent('message',{source:frame.contentWindow,origin:'https://'+names[1],data}))
      assert(reserve.ready(),'Backup did not warm up')
      const slot=reserve.claim(row,0)
      t=slot?.transport
      assert(t?.key==='av/sub/'+names[1]&&slot.failed.has('av/sub/'+names[0]),'Wrong host promoted')
    }finally{
      reserve.clear();t?.host.remove();globalThis.NekoPlan=prior;globalThis.nekoHosts=known
      globalThis.setTimeout=timer;config={}
    }
  })
}
