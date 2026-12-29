const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const name of ['mika-policy','taste','curator','crunchy','library','account','mikaTasks'])require('../Resources/'+name+'.js')
const tasks=NekoMikaTasks,account=NekoAccount
const profile=(rows=[],more={})=>NekoLibrary.restoreState({mikaTasks:rows,...more})
const item={source:'jk',slug:'orbital',title:'Orbital',number:'7',seconds:310,year:'2024'}
const now=Date.now()
const row=(rule,more={},show)=>({...tasks.draft({rule,...more},show),updated:now,paused:false,id:crypto.randomUUID()})
const capture=rows=>account.capture(profile(rows))
const shelf=state=>({encode:()=>JSON.stringify(state),reset:r=>state.history=r})
const monday=new Date(2026,11,28)
const tuesday=new Date(2026,11,29)
const prefs=row('preference',{include:['aventura','sports','Acción'],exclude:['action'],format:'series'})
const friday=row('weekly',{weekday:5,minutes:45,audience:'pair'})
const wifi=row('wifi',{minutes:35},item)
const sent={...row('handoff',{},item),expires:now+60000}

test('Agent permission defaults to enabled for a new profile and remains local',()=>{
  assert.equal(profile().mikaAgent,true)
  const state=profile([],{mikaAgent:false})
  assert.equal(state.mikaAgent,false)
  assert.ok(!('mikaAgent' in account.capture(state)))
})
test('The task projector keeps explicit, normalized preferences and rejects free text',()=>{
  const clean=tasks.project([{...prefs,query:'personal',history:[item],message:'private',model:'private'}])
  assert.equal(clean.length,1)
  assert.equal(JSON.stringify(clean).includes('private'),false)
  assert.deepEqual(tasks.preferences(clean,monday),{include:['Aventura','Deportes'],exclude:['Acción'],format:'series',minutes:0})
  assert.deepEqual(tasks.project([row('preference',{keywords:'rain'})]),[])
  assert.deepEqual(tasks.project([{...prefs,id:'other'}]),[])
  assert.deepEqual(tasks.project([prefs,prefs]),[prefs])
})
test('Profile preferences support weekday exceptions, pausing and conflict handling',()=>{
  const mondayOnly=row('preference',{include:['action'],exclude:['Aventura'],weekday:1,format:'movie',minutes:30})
  assert.deepEqual(tasks.preferences([mondayOnly,prefs],monday),
    {include:['Deportes','Acción'],exclude:['Aventura'],format:'movie',minutes:30})
  assert.deepEqual(tasks.preferences([prefs,mondayOnly],tuesday),tasks.preferences([prefs],tuesday))
  assert.deepEqual(tasks.preferences([{...mondayOnly,paused:true},prefs],monday),tasks.preferences([prefs],monday))
})
test('Joint reminders cannot carry private genres, hidden votes, playback or solo list references',()=>{
  const rule=tasks.draft({...friday,include:['Acción'],source:'saved',user:'other'},item)
  assert.equal(rule.source,'shared')
  assert.deepEqual(rule.include,[])
  assert.ok(!('user' in rule))
  assert.ok(!('number' in rule.item))
  assert.ok(!('seconds' in rule.item))
  assert.equal(tasks.draft({rule:'reserve'},null),null)
})
test('The calendar issues one review per day, on the requested weekday',()=>{
  const reminder=row('weekly',{weekday:1,minutes:45})
  const event=tasks.signal(reminder,[],monday,{})
  assert.equal(event.goal.action,'watch')
  assert.equal(event.goal.minutes,45)
  assert.equal(tasks.signal({...reminder,lastDay:event.tick},[],monday,{}),null)
  assert.equal(tasks.signal(reminder,[],tuesday,{}),null)
  assert.equal(tasks.signal({...reminder,paused:true},[],monday,{}),null)
})
test('Notifications distinguish editions and ignore promised counts and private or missing records',()=>{
  const alert=row('release',{after:7},item)
  const newer={...item,number:'8'}
  const other={...newer,year:'2010'}
  const rejected=[item,{...item,total:40},other,{...newer,source:'av'},{...newer,hidden:true},{...newer,private:true}]
  assert.equal(tasks.signal(alert,rejected,monday,{}),null)
  assert.equal(tasks.signal(alert,[newer],monday,{}).tick,'8')
  assert.equal(tasks.signal(alert,[newer],monday,{}).goal.releasedNumber,'8')
  const complete=row('complete',{},item)
  assert.equal(tasks.signal(complete,[{...item,status:'En emisión'}],monday,{}),null)
  assert.ok(tasks.signal(complete,[{...item,status:'Finished Airing'}],monday,{}))
  assert.ok(tasks.signal(complete,[{...item,status:'Finalizado'}],monday,{}))
  assert.ok(tasks.signal(complete,[{...item,status:'Concluido'}],monday,{}))
})
test('The local Wi-Fi draft requires an eligible network and never syncs',()=>{
  assert.equal(tasks.signal(wifi,[item],monday,{wifi:false}),null)
  const event=tasks.signal(wifi,[item],monday,{wifi:true})
  assert.equal(event.goal.action,'download')
  assert.equal(event.goal.wifi,true)
  assert.deepEqual(capture([wifi]).mikaTasks,[])
  const local=profile([wifi])
  account.apply(local,capture([prefs]),shelf(local))
  assert.deepEqual(local.mikaTasks,[prefs,wifi])
})
test('Transfers carry no local sender marker, never auto-start and expire',()=>{
  const state=profile([sent],{mikaOutgoing:sent.id})
  const snapshot=account.encode(account.capture(state))
  const received=account.decode(snapshot)
  assert.equal(received.mikaTasks[0].item.number,'7')
  assert.equal(received.mikaTasks[0].item.seconds,310)
  assert.ok(!('mikaOutgoing' in snapshot))
  assert.equal(tasks.signal(sent,[],new Date(),{linked:false}),null)
  assert.equal(tasks.signal(sent,[],new Date(),{linked:true,sent:sent.id}),null)
  const offered=tasks.signal(sent,[],new Date(),{linked:true})
  assert.ok(offered.goal.handoff)
  assert.equal(licenseFree(offered.item),true)
  assert.equal(tasks.signal(sent,[],new Date(sent.expires),{linked:true}),null)
  assert.ok(tasks.validTransfer([{...sent,updated:now-10000,expires:now-1}]))
  assert.equal(tasks.project([{...sent,updated:now-10000,expires:now-1}]).length,0)
  function licenseFree(r){return !('url' in r||'token' in r||'user' in r)}
})
test('Private, malformed or forged tasks are rejected before opening the editor or receiving a handoff',()=>{
  for(const invalid of [{source:'ht'},{source:'hl'},{slug:'https://example.net'},{private:true},{privateVideo:true},{hidden:true},
      {adult:true},{offline:true},{title:'neko1-abc'},{local:true},{title:'user@example.net'},{genres:['Hentai']}]){
    assert.equal(tasks.draft({action:'handoff'},Object.assign({},item,invalid)),null)
  }
  for(const injected of [{...sent,item:{...sent.item,url:'https://bad.invalid'}},{...sent,expires:now+8*60*60*1000},
      {...sent,history:[item]},{...sent,profileID:'other'},wifi,{...sent,updated:Infinity},null]){
    assert.throws(()=>account.decode({...account.encode(capture([])),mikaTasks:[injected]}),{code:'invalid'})
  }
})
test('Deleting a task wins concurrent edits, and old clients do not delete unfamiliar tasks',()=>{
  const base=capture([prefs]),old={...base}
  delete old.mikaTasks
  const edited={...prefs,updated:now+10,paused:true}
  assert.deepEqual(account.combine(base,capture([edited]),old).mikaTasks,[edited])
  assert.deepEqual(account.combine(base,capture([]),capture([edited])).mikaTasks,[])
  assert.deepEqual(account.combine(base,capture([{...edited,updated:now+22}]),capture([{...prefs,updated:now+15}])).mikaTasks,
    [{...edited,updated:now+22}])
  const reversed=JSON.parse(JSON.stringify(account.encode(base)))
  reversed.mikaTasks=[Object.fromEntries(Object.entries(prefs).reverse())]
  assert.deepEqual(account.decode(reversed),base)
})
test('Clearing playback removes outstanding handoffs without deleting standing preferences',()=>{
  const state=profile([prefs,sent],{mikaOutgoing:sent.id})
  assert.equal(tasks.clearProgress(state),true)
  assert.deepEqual(state.mikaTasks,[prefs])
  assert.equal(state.mikaOutgoing,'')
  assert.equal(tasks.clearProgress(state),false)
  assert.deepEqual(profile([sent],{remember:false}).mikaTasks,[])
})
test('Pausing history defers both handoff delivery and acknowledgment until consent resumes',()=>{
  const state=profile([prefs,sent])
  state.remember=false
  const remote=capture([prefs,sent])
  const tx=account.transaction(state,remote,remote,false)
  assert.deepEqual(tx.local.mikaTasks,[prefs])
  assert.deepEqual(tx.merged.mikaTasks,[prefs,sent])
  assert.deepEqual(tx.next.mikaTasks,[prefs])
  assert.deepEqual(tx.anchor.mikaTasks,[prefs])
  account.apply(state,tx.next,shelf(state))
  state.remember=true
  const resumed=account.transaction(state,tx.anchor,tx.merged,false)
  assert.deepEqual(resumed.next.mikaTasks,[prefs,sent])
})
test('A stale hint or profile switch cannot trigger another viewer’s plan',async()=>{
  const rule=row('release',{after:2},item)
  const state=profile([rule,prefs])
  let count=0
  const controller=tasks.connect({state,open:()=>{count++}})
  const old=controller.refresh([{...item,number:'8'}])
  assert.ok(old)
  state.mikaTasks[0]={...state.mikaTasks[0],paused:true}
  await old.open()
  assert.equal(count,0)
  assert.equal(controller.due(),null)
  const first=globalThis.profileBook
  try{
    globalThis.profileBook={active:'different'}
    assert.deepEqual(controller.preferences().include,[])
    assert.equal(controller.due(),null)
    assert.equal(await old.open(),false)
    assert.equal(count,0)
  }finally{globalThis.profileBook=first}
})
test('A refresh checks all active editions in bounded batches, respects pause, and reuses local observations',async()=>{
  const previous=globalThis.Catalog
  const editions=Array.from({length:6},(_,i)=>({...item,slug:item.slug+'-'+i}))
  const records=editions.map(show=>row('release',{after:7},show))
  const state=profile(records)
  const turn=()=>new Promise(resolve=>setImmediate(resolve))
  const checks=[]
  let running=0,peak=0
  globalThis.Catalog={
    async series(slug){
      checks.push(slug)
      peak=Math.max(peak,++running)
      await turn()
      running--
      return editions.find(e=>e.slug===slug)
    },
    async episodes(show,page){return {pages:2,items:[{number:page===1?'7':'9'}]}}
  }
  try{
    const controller=tasks.connect({state})
    controller.refresh([])
    state.mikaTasks.at(-1).paused=true
    for(let i=0;i<6;i++)await turn()
    assert.equal(peak,2)
    assert.deepEqual(checks,editions.slice(0,-1).map(r=>r.slug))
    assert.ok(controller.due().label.includes('9'))
    controller.refresh([])
    assert.equal(checks.length,5)
    state.mikaAgent=false
    assert.equal(controller.refresh([]),null)
  }finally{globalThis.Catalog=previous}
})
