const assert=require('node:assert/strict')
const {test}=require('node:test')
const fs=require('node:fs')
const vm=require('node:vm')
const scripts=['routing','plan'].map(name=>new vm.Script(fs.readFileSync(require.resolve('../Resources/'+name+'.js'),'utf8'),{filename:name+'.js'}))
const jk={source:'jk',slug:'serie',number:'1'}
const av={...jk,source:'av'}
const tio={...jk,source:'tio'}
const hostA='www.mp4upload.com',hostB='www.yourupload.com'
const embed=(host,video='ep1')=>({server:'Video',url:'https://'+host+'/embed/'+video})
const dub={...av,embeds:{DUB:[embed(hostA)]}}
const sub={...tio,embeds:{SUB:[embed(hostB)]}}
const flush=()=>new Promise(resolve=>setImmediate(resolve))
const pending=()=>new Promise(()=>{})
function setup(catalog={}){
  let now=Date.now(),seq=0
  const alarms=new Map()
  const scope=vm.createContext({
    URL,nekoHosts:[hostA,hostB,'test.invalid','nhplayer.com'],navigator:{onLine:true,connection:{}},
    Date:class extends Date {static now(){return now}},
    setTimeout(fn,ms){alarms.set(++seq,{fn,at:now+ms});return seq},
    clearTimeout(id){alarms.delete(id)},
    Catalog:{adapters:new Set(['jk','av','tio']),backups:async()=>[],episode:async()=>null,...catalog}
  })
  for(const script of scripts)script.runInContext(scope)
  async function advance(ms){
    await flush()
    const end=now+ms
    for(let i=0;i<100;i++){
      const next=[...alarms].sort((a,b)=>a[1].at-b[1].at)[0]
      if(!next||next[1].at>end){now=end;return}
      alarms.delete(next[0])
      now=next[1].at
      next[1].fn()
      await flush()
    }
    assert.fail('Selection timers looping')
  }
  const stats=scope.nekoRoutes
  function measure(key,height,load,extra={},series='serie'){
    stats.record(key,{at:now,height,load,play:60,wait:0,fail:false,...extra},series)
  }
  return {scope,plan:scope.NekoPlan,stats,router:scope.NekoRouting,measure,advance,alarms,network:scope.navigator}
}

test('TV considers only matched episodes and audio tracks without consuming the playback fallback',async()=>{
  let publish
  const {plan,advance}=setup({backups:()=>new Promise(resolve=>{publish=resolve})})
  const p=plan.open(jk)
  const selection=p.take()
  await advance(1000)
  const primary=await selection
  const controller=new AbortController()
  const candidates=p.tvLinks('SUB',controller.signal)
  publish([dub,sub,{...sub,number:'2'}])
  const links=await candidates
  assert.equal(primary.source,'jk')
  assert.deepEqual(Array.from(links,x=>x.host),[hostB])
  assert.equal((await p.tvLinks('LAT',controller.signal)).length,0)
  controller.abort()
  assert.equal((await p.tvLinks('SUB',controller.signal)).length,0)
  assert.equal((await p.take('SUB')).source,'tio')
})

test('Quality gets more startup time than Smoothness without blocking ready episodes',async()=>{
  for(const [priority,grace] of [['smooth',110],['auto',480],['quality',950]]){
    const {plan,stats,advance,alarms}=setup({backups:pending})
    stats.priority=priority
    const episode=plan.open(jk)
    let result
    const first=episode.take().then(row=>{result=row})
    await advance(grace-1)
    assert.equal(result,undefined)
    await advance(1)
    await first
    assert.equal(result.source,'jk')
    assert.equal(alarms.size,0)
    const retry=episode.take('SUB')
    await advance(6000)
    assert.equal(await retry,null)
    assert.equal(alarms.size,0)
  }
})

test('Initial searches with no playable video expire even on catalog timeout',async()=>{
  const {plan,advance,alarms}=setup({episode:pending,backups:pending})
  let result
  const attempt=plan.open(av).take().then(row=>{result=row})
  await advance(13999)
  assert.equal(result,undefined)
  await advance(1)
  await attempt
  assert.equal(result,null)
  assert.equal(alarms.size,0)
})

test('A measured fast HD route shortens the grace period only when the new episode offers it',async()=>{
  for(const [host,height,level,priority,ms] of [
    [hostA,1080,'fast','auto',110],[hostB,1080,'fast','auto',480],
    [hostA,720,'fast','auto',480],[hostA,1080,'steady','auto',480],
    [hostA,1080,'fast','quality',950]
  ]){
    const ep={...av,embeds:{SUB:[embed(host)]}}
    const {plan,stats,advance}=setup({episode:async()=>ep,backups:pending})
    stats.priority=priority
    stats.noteDelivery('av/sub/'+hostA,{level},height)
    let result
    const first=plan.open(av).take().then(row=>{result=row})
    await advance(ms-1)
    assert.equal(result,undefined)
    await advance(1)
    await first
    assert.equal(result.source,'av')
  }
})

test('Late results become backups without interrupting playback',async()=>{
  let offer
  const {plan,advance,alarms}=setup({backups:(_,cb)=>{offer=cb;return pending()}})
  const run=plan.open(jk)
  const first=run.take()
  await advance(500)
  assert.equal((await first).source,'jk')
  const retry=run.take('SUB')
  await advance(450)
  offer([sub])
  assert.equal((await retry).source,'tio')
  assert.equal(alarms.size,0)
})

test('Reuse resolved editions and reject duplicates, wrong numbers and unrelated titles',async()=>{
  const calls=[]
  const {plan}=setup({
    backups:async(_,offer)=>{offer([sub,sub,jk,{...av,number:'2'}]);return [sub,jk,av,av]},
    episode:async(slug,number,source)=>{calls.push([slug,number,source]);return {...dub,slug:'otra'}}
  })
  const run=plan.open(jk)
  assert.equal((await run.take()).source,'tio')
  assert.equal((await run.take('SUB')).source,'jk')
  assert.equal(run.canRetry('SUB'),false)
  assert.equal(await run.take('DUB'),null)
  assert.deepEqual(calls,[['serie','1','av']])
})

test('DUB waits for audio, allows SUB at startup and preserves language on recovery',async()=>{
  let offer
  const {plan,stats,advance}=setup({backups:(_,cb)=>{offer=cb;return pending()}})
  stats.language='DUB'
  const run=plan.open(jk)
  const first=run.take()
  await advance(680)
  offer([dub])
  await advance(320)
  assert.equal((await first).preferredLanguage,'DUB')
  const retry=run.take('DUB')
  await advance(6000)
  assert.equal(await retry,null)
  assert.equal((await run.take('SUB')).source,'jk')
  const other=setup({backups:()=>[sub]})
  other.stats.language='DUB'
  const choice=await other.plan.open(jk).take()
  assert.equal(choice.preferredLanguage,'SUB')
  assert.equal(other.stats.language,'DUB')
  assert.equal(other.stats.editions([jk,sub],'DUB').length,0)
})

test('Recovery never switches to a different channel language',async()=>{
  const yt={...jk,source:'yt',language:'Latino'}
  const {plan}=setup({backups:()=>[yt]})
  const run=plan.open(jk)
  assert.equal((await run.take()).source,'jk')
  assert.equal(await run.take('SUB'),null)
  assert.equal((await run.take('DUB')).source,'yt')
  assert.equal(run.canRetry('DUB'),false)
})

test('Select by resolution, speed, stability and frames with temporary failure penalties',async()=>{
  const high={...av,embeds:{SUB:[embed(hostA)]}}
  const {plan,stats,measure,advance}=setup({backups:()=>[high,sub]})
  const a='av/sub/'+hostA,b='tio/sub/'+hostB
  measure('jk/1/desu',480,3)
  measure(a,1080,8)
  measure(b,720,1)
  const best=async()=>(await plan.open(jk).take()).source
  assert.equal(await best(),'av')
  stats.priority='smooth'
  assert.equal(await best(),'tio')
  stats.priority='auto'
  measure(a,1080,8,{loss:.24})
  assert.equal(await best(),'tio')
  measure(b,0,1,{fail:true})
  assert.equal(stats.read(b).cooling,true)
  assert.notEqual(await best(),'tio')
  await advance(600001)
  assert.equal(stats.read(b).cooling,false)
  measure('jk/1/desu',1080,1)
  assert.equal(await best(),'jk')
  await advance(8*86400000)
  assert.equal(stats.read(a),null)
})

test('Repeated videos stay loaded and independent alternatives remain available',async()=>{
  const same=embed(hostA)
  const other=embed(hostB)
  for(const remaining of [[],[other]]){
    const one={...av,embeds:{SUB:[same]}}
    const two={...tio,embeds:{SUB:[{...same,url:same.url+'#video'},...remaining]}}
    const {plan,measure}=setup({backups:()=>[one,two]})
    measure('av/sub/'+hostA,1080,1)
    const run=plan.open(jk)
    assert.equal((await run.take()).source,'av')
    const rest=[await run.take('SUB'),await run.take('SUB')].filter(Boolean)
    assert.deepEqual(rest.map(ep=>ep.source).sort(),remaining.length?['jk','tio']:['jk'])
    const result=rest.find(ep=>ep.source==='tio')
    if(result)assert.deepEqual(Array.from(result.embeds.SUB,row=>row.url),[other.url])
  }
})

test('Preloads are shared, single-use, expiring and cleared on reset',async()=>{
  const calls=[]
  const {plan,advance,network}=setup({backups:row=>{calls.push(row.number);return []}})
  const warm=number=>plan.warm({...jk,number})
  warm('1');warm('1')
  await flush()
  assert.deepEqual(calls,['1'])
  await plan.open(jk).take()
  assert.equal(calls.length,1)
  await plan.open(jk).take()
  assert.equal(calls.length,2)
  warm('1')
  await advance(91000)
  await plan.open(jk).take()
  assert.equal(calls.length,4)
  warm('1')
  plan.clear()
  await plan.open(jk).take()
  assert.equal(calls.length,6)
  network.onLine=false;warm('2')
  network.onLine=true;network.connection.saveData=true;warm('3')
  network.connection.saveData=false
  plan.warm({...jk,source:'ht'})
  plan.warm({...jk,source:'hl'})
  await flush()
  assert.equal(calls.length,6)
  for(const n of ['4','5','6','7'])warm(n)
  await plan.open({...jk,number:'4'}).take()
  assert.deepEqual(calls.slice(6),['4','5','6','7','4'])
})

test('Player and plan accept only embeddable links and observed metrics',()=>{
  const {stats,router}=setup()
  const invalid=['http://www.mp4upload.com/embed/a','https://www.mp4upload.com:8080/embed/a',
    'https://user@www.mp4upload.com/embed/a','https://www.mp4upload.com.evil.invalid/embed/a',
    'https://www.mp4upload.com/login','javascript:alert(1)'].map(url=>({url}))
  const one=embed(hostA),two=embed(hostA,'ep2')
  const links=router.entries('av','SUB',[...invalid,one,one,two])
  assert.deepEqual(Array.from(links,r=>r.key),['av/sub/'+hostA,'av/sub/'+hostA+'.2'])
  assert.equal(stats.editions([{...av,embeds:{SUB:invalid}},jk])[0],jk)
  const attempt=router.attempt(()=>200)
  const sample=(totalVideoFrames,droppedVideoFrames)=>attempt.sample({getVideoPlaybackQuality:()=>({totalVideoFrames,droppedVideoFrames})})
  assert.equal(sample(99,1).loss,undefined)
  assert.equal(sample(200,300).loss,undefined)
  assert.equal(sample(200,10).loss,.05)
  assert.equal(attempt.sample({getVideoPlaybackQuality(){throw Error()}}).loss,undefined)
})

test('Switching to DUB skips exhausted links and retains alternatives',async()=>{
  const first={...av,embeds:{SUB:[embed(hostA)],DUB:[embed(hostB,'doblado')]}}
  const other=embed(hostA,'doblado2')
  const second={...tio,embeds:{DUB:[{url:'https://WWW.YOURUPLOAD.COM:443/embed/doblado#tiempo'},other]}}
  const {plan,stats}=setup({backups:()=>[first,second]})
  const episode=plan.open(jk)
  assert.equal((await episode.take()).source,'av')
  stats.setTrack('av','DUB')
  assert.ok(episode.canRetry('DUB'))
  const next=await episode.take('DUB')
  assert.equal(next.source,'tio')
  assert.equal(next.preferredLanguage,'DUB')
  assert.deepEqual(Array.from(next.embeds.DUB,x=>x.url),[other.url])
  assert.equal(episode.canRetry('DUB'),false)
})

test('Language preferences stay separate per scope and are never serialized',async()=>{
  const {stats,plan,router}=setup({
    episode:async(slug,number,source)=>({source,slug,number,embeds:{SUB:[embed(hostA)],EN:[embed(hostB)]}})
  })
  stats.setTrack('hl','EN')
  stats.setTrack('jk','DUB')
  assert.equal(stats.trackFor('av'),'DUB')
  assert.equal(stats.trackFor('tio'),'DUB')
  assert.equal(stats.trackFor('ht'),'SUB')
  const episode=plan.open({...jk,source:'hl'})
  assert.equal((await episode.take()).preferredLanguage,'EN')
  let saved
  const current=router.book({},snapshot=>{saved=snapshot})
  current.setTrack('hl','EN')
  current.setTrack('jk','DUB')
  current.priority='smooth'
  const restored=router.book(saved)
  assert.equal(restored.priority,'smooth')
  assert.equal(restored.trackFor('hl'),'SUB')
  assert.equal(restored.trackFor('jk'),'SUB')
})

test('Failure selects the best verified replacement and retains the last available link',async()=>{
  const high={...av,embeds:{SUB:[embed(hostA),embed('test.invalid')]}}
  const {plan,measure}=setup({backups:()=>[high,sub]})
  measure('av/sub/'+hostA,1080,1)
  measure('tio/sub/'+hostB,720,1)
  const run=plan.open(jk)
  assert.equal((await run.take()).source,'av')
  assert.equal(run.preferOther('SUB',new Set(['av/sub/'+hostA])),true)
  assert.equal((await run.take('SUB')).source,'tio')
  assert.equal((await run.take('SUB')).source,'jk')
  const backup=await run.take('SUB')
  assert.equal(backup.source,'av')
  assert.deepEqual(Array.from(backup.embeds.SUB,x=>x.url),[embed('test.invalid').url])
  assert.equal(await run.take('SUB'),null)
})

test('Multitrack channels respect requested language and missing episodes',async()=>{
  const yt={...jk,source:'yt',language:'Latino',tracks:{Latino:['a'],Subtitulado:['b']}}
  const {plan}=setup({backups:()=>[yt]})
  const run=plan.open(jk)
  await run.take()
  assert.equal((await run.take('SUB')).language,'Subtitulado')
  const another=plan.open({...jk,number:'2'})
  await another.take()
  assert.equal(await another.take('SUB'),null)
})

test('Movie Auto prefers integrated startup without measurements and learns actual quality',async()=>{
  const movie={...jk,presentation:'film'}
  const copy={...av,embeds:{SUB:[embed(hostA)]}}
  const {plan,stats,measure}=setup({backups:()=>[copy]})
  const cold=plan.open(movie)
  assert.equal((await cold.take()).source,'jk')
  assert.equal((await cold.take('SUB')).source,'av')
  stats.priority='quality'
  assert.equal((await plan.open(movie).take()).source,'av')
  stats.priority='auto'
  assert.equal((await plan.open(jk).take()).source,'av')
  measure('jk/1/desu',800,6)
  measure('av/sub/'+hostA,1080,3)
  assert.equal((await plan.open(movie).take()).source,'av')
  measure('av/sub/'+hostA,0,19,{fail:true})
  assert.equal((await plan.open(movie).take()).source,'jk')
})

test('Standby deducts elapsed wait only while a candidate is ready',async()=>{
  for(const [priority,budget] of [['smooth',110],['auto',480],['quality',950]]){
    for(const elapsed of [50,budget,budget+1000]){
      let requests=0,choice
      const {plan,stats,advance,alarms}=setup({backups:()=>{requests++;return pending()}})
      stats.priority=priority
      plan.warm(jk)
      await advance(elapsed)
      const opened=plan.open(jk).take().then(value=>{choice=value})
      if(elapsed<budget){
        await advance(budget-elapsed-1)
        assert.equal(choice,undefined)
        await advance(1)
      }else await advance(0)
      assert.equal(choice?.source,'jk')
      await opened
      assert.equal(requests,1)
      assert.equal(alarms.size,0)
    }
  }
})

test('Pending queries without candidates preserve the edition selection window',async()=>{
  let resolveEpisode,offer,choice
  const {plan,advance,measure}=setup({
    backups:(_,callback)=>{offer=callback;return pending()},
    episode:()=>new Promise(resolve=>{resolveEpisode=resolve})
  })
  plan.warm(av)
  await advance(2000)
  resolveEpisode({...av,embeds:{SUB:[embed(hostA)]}})
  await advance(20)
  const opened=plan.open(av).take().then(value=>{choice=value})
  await advance(330)
  assert.equal(choice,undefined)
  measure('tio/sub/'+hostB,1080,2)
  offer([sub])
  await advance(130)
  await opened
  assert.equal(choice.source,'tio')
})

test('Audio or priority changes invalidate preload waiting time',async()=>{
  for(const changeAudio of [false,true]){
    let offer,choice
    const {plan,stats,advance}=setup({backups:(_,cb)=>{offer=cb;return pending()}})
    plan.warm(jk)
    await advance(2000)
    if(changeAudio)stats.language='DUB'
    else stats.priority='quality'
    const opened=plan.open(jk).take().then(value=>{choice=value})
    await advance(900)
    assert.equal(choice,undefined)
    offer([changeAudio?dub:sub])
    await advance(100)
    await opened
    assert.equal(choice?.preferredLanguage,changeAudio?'DUB':'SUB')
    assert.equal(choice?.source,changeAudio?'av':'tio')
  }
})

test('Reused viewers do not inflate original connection speed',()=>{
  const {stats,measure}=setup()
  const a='av/sub/'+hostA,b='tio/sub/'+hostB
  const choices=[{key:a,native:true},{key:b,native:true}]
  measure(a,1080,.05,{prepared:true})
  assert.equal(stats.read(a).load,null)
  assert.equal(stats.read(a).mean,1080)
  assert.equal(stats.replacement(choices,new Set(),true),undefined)
  measure(a,1080,20)
  for(let i=0;i<4;i++)measure(a,1080,.08,{prepared:true})
  measure(b,720,1)
  assert.equal(stats.read(a).load,20)
  assert.equal(stats.automatic(choices)[0].key,b)
  assert.equal(stats.replacement(choices,new Set([b]),true),undefined)
  assert.equal(stats.replacement(choices,new Set([b]),false).key,a)
})

test('Preventive switching requires recent sufficient evidence while hard failures allow any native route',async()=>{
  const {stats,measure,advance}=setup()
  const key='jk/1/desu',choice={native:true,key}
  const select=()=>stats.replacement([choice],new Set(),true)
  measure(key,1080,1,{play:3})
  assert.equal(select(),undefined)
  measure(key,1080,2)
  assert.equal(select(),choice)
  await advance(48*3600*1000+1)
  assert.equal(select(),undefined)
  assert.equal(stats.replacement([choice],new Set(),false),choice)
})

test('Equal total waiting penalizes repeated stalls even in prepared sessions',()=>{
  const {stats,measure}=setup()
  const a='av/sub/'+hostA,b='tio/sub/'+hostB
  const choices=[{key:a,native:true},{key:b,native:true}]
  measure(a,1080,2,{wait:3,cuts:6})
  measure(b,1080,2,{wait:3,cuts:1})
  assert.equal(stats.read(a).stall,stats.read(b).stall)
  assert.equal(stats.read(b).repeats,0)
  for(const preference of ['auto','smooth','quality']){
    stats.priority=preference
    assert.equal(stats.automatic(choices)[0].key,b)
  }
  assert.equal(stats.replacement(choices,new Set([b]),true),undefined)
  measure(b,720,.08,{wait:15,cuts:8,prepared:true})
  assert.equal(stats.read(b).load,2)
  assert.ok(stats.read(b).repeats>0)
  assert.equal(stats.replacement(choices,new Set(),true),undefined)
})

test('Stall counts exclude startup, pauses and seeks',()=>{
  const {router}=setup()
  let now=0
  const attempt=router.attempt(()=>now)
  attempt.waiting()
  now=800;attempt.play()
  now=950;attempt.waiting()
  now=1000;attempt.play()
  now=1400;attempt.waiting()
  now=1800;attempt.seek()
  now=2100;attempt.play()
  now=4300;attempt.pause()
  now=5200;attempt.play()
  now=6200;attempt.waiting()
  now=7100
  assert.equal(attempt.sample(null).cuts,1)
  attempt.waiting()
  attempt.play()
  now=7800;attempt.waiting()
  now=8150;attempt.play()
  assert.equal(attempt.sample(null).cuts,2)
  assert.equal(attempt.sample(null).wait,1.25)
})

test('Legacy measurements remain compatible, startup type persists and corrupt marks are rejected',()=>{
  const {router}=setup()
  const key='av/sub/'+hostA
  const sample={at:Date.now(),height:1080,load:4,play:60,wait:0,fail:false}
  let stored
  const original=router.book({version:2,priority:'quality',samples:{[key]:[sample]}},value=>{stored=value})
  original.record(key,{...sample,prepared:true,cuts:3,load:.04,wait:2})
  original.record(key,{...sample,prepared:'false',load:.02})
  original.record(key,{...sample,cuts:-1})
  original.record(key,{...sample,cuts:NaN})
  assert.equal(stored.samples[key].length,2)
  const restored=router.book(JSON.parse(JSON.stringify(stored)))
  assert.equal(restored.priority,'quality')
  assert.equal(restored.read(key).load,4)
  assert.ok(restored.read(key).repeats>0)
})
test('An integrated channel in the chosen language precedes automatic language changes',async()=>{
  const yt={...jk,source:'yt',language:'Subtitulado',tracks:{Subtitulado:['a'],Latino:['b']}}
  const {plan,stats}=setup({backups:()=>[yt]})
  stats.language='DUB'
  const run=plan.open(jk)
  const first=await run.take()
  assert.equal(first.source,'yt')
  assert.equal(first.language,'Latino')
  assert.equal(first.preferredLanguage,'DUB')
  assert.equal(await run.take('DUB'),null)
  assert.equal((await run.take('SUB')).source,'jk')
})

test('Expired links close without reopening and clearing or consuming cancels the timer',async()=>{
  const {plan,advance,alarms}=setup()
  plan.warm(jk)
  await flush()
  assert.equal(alarms.size,1)
  await advance(90000)
  assert.equal(alarms.size,0)
  plan.warm(jk);plan.clear()
  assert.equal(alarms.size,0)
  plan.warm(jk);await plan.open(jk).take()
  assert.equal(alarms.size,0)
})

test('Background warmup starts no queries and network changes invalidate prepared results',async()=>{
  let calls=0
  const doc={hidden:true}
  const listeners={}
  const connection={saveData:false,addEventListener:(name,f)=>{listeners[name]=f}}
  const scope=vm.createContext({
    URL,document:doc,navigator:{onLine:true,connection},setTimeout,clearTimeout,
    Catalog:{adapters:new Set(['jk','av']),backups:async()=>{calls++;return []}}
  })
  for(const script of scripts)script.runInContext(scope)
  scope.NekoPlan.warm(jk);await flush()
  assert.equal(calls,0)
  doc.hidden=false
  scope.NekoPlan.warm(jk);await flush()
  assert.equal(calls,1)
  listeners.change()
  await scope.NekoPlan.open(jk).take()
  assert.equal(calls,2)
})
test('Matching paths alone cannot override distinct catalog titles or episodes',async()=>{
  const episode={...av,id:'10',episodeId:'102'}
  for(const altered of [{id:'11'},{episodeId:'103'}]){
    const {plan}=setup({episode:async()=>({...episode,...altered,embeds:dub.embeds})})
    assert.equal(await plan.open(episode).take(),null)
  }
  const {plan}=setup({episode:async()=>({...episode,id:10,episodeId:102,embeds:dub.embeds})})
  assert.equal((await plan.open(episode).take()).source,'av')
})
test('Identifier changes invalidate preload without changing destination',async()=>{
  const original={...jk,id:'5',episodeId:'14'}
  for(const change of [{id:'6'},{episodeId:'15'}]){
    const {plan}=setup()
    plan.warm(original)
    const target={...original,...change}
    const selected=await plan.open(target).take()
    assert.equal(selected.id,target.id)
    assert.equal(selected.episodeId,target.episodeId)
  }
})

test('Constrained networks disable card warmup but allow explicit playback',async()=>{
  let requests=0
  const {plan,scope,alarms}=setup({backups:async()=>{requests++;return []}})
  scope.nekoLimitPrefetch=true
  plan.warm(jk)
  await flush()
  assert.equal(alarms.size,0)
  assert.equal(requests,0)
  assert.equal((await plan.open(jk).take()).number,jk.number)
  assert.equal(requests,1)
  scope.nekoLimitPrefetch=false
  plan.warm(jk)
  await flush()
  assert.equal(requests,2)
  plan.clear()
})
