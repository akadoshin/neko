const test=require('node:test')
const assert=require('node:assert/strict')
for(const f of ['locale','platforms','taste','explore-index','explore','mikaGoals','mikaWatch','mikaAgent'])require('../Resources/'+f+'.js')
const G=NekoMikaGoals
const plan=(text,prior,device)=>G.combine({text,prior,local:NekoTaste.plan(text),device})
const first=plan('Tenemos 45 minutos para ver juntos algo de comedia sin terror')
test('Changing the duration keeps the audience, source and exclusions',()=>{
  assert.deepEqual([first.minutes,first.audience,first.source],[45,'pair','shared'])
  const second=plan('La segunda, pero de 30 minutos',first)
  assert.deepEqual([second.ordinal,second.minutes,second.audience,second.source],[2,30,'pair','shared'])
  assert.deepEqual(second.exclude,['Terror'])
  assert.deepEqual(second.include,['Comedia'])
  assert.equal(plan('Mejor media hora',first).minutes,30)
  assert.equal(plan('Actually, 20 minutes',first).minutes,20)
  const separate=plan('Tengo 20 minutos. Prepara una nueva sesión',first)
  assert.deepEqual([separate.audience,separate.source,separate.minutes],['solo','catalog',20])
})
test('Change of audience clears private slots',()=>{
  const privatePlan=plan('Tengo 55 minutos para una película de acción de mi lista sin romance')
  const shared=plan('Mejor juntos',privatePlan)
  assert.deepEqual([shared.audience,shared.source,shared.minutes],['pair','shared',55])
  assert.deepEqual([shared.include,shared.exclude,shared.format],[[],[],''])
})
test('No device suggestion changes explicit constraints',()=>{
  const text='Tengo 40 minutos para ver algo en pareja, sin acción'
  const base=plan(text)
  for(const action of G.actions){
    const value=plan(text,null,{action,minutes:240,genre:'Acción',audience:'solo'})
    assert.equal(value.audience,base.audience)
    assert.equal(value.minutes,base.minutes)
    assert.deepEqual(value.include,base.include)
    assert.deepEqual(value.exclude,base.exclude)
  }
})
test('Keep questions out of personal task operations',()=>{
  for(const text of ['¿Qué es una OVA?','¿Qué series tienen más capítulos?','How do I download episodes?',
    '¿Cómo puedo crear una lista?','¿Qué series están mejor calificadas que esa?','I remember two brothers who were alchemists. What was the show?']){
    assert.equal(plan(text),null,text)
  }
})
test('Draft intent and privacy are distinct from granting permission',()=>{
  for(const [text,expected] of [['Tengo hora y media para ver algo','watch'],['Prepare 90 minutes for the flight','download'],
    ['Crea una lista corta de películas musicales','list'],['Cada viernes recomienda una comedia','remember'],
    ['Send this plan to my iPhone','handoff'],['Stop after this','stop'],['Catch me up on the last episode','recap']]){
    assert.equal(plan(text)?.action,expected,text)
  }
  for(const text of ['Guarda esta para nosotros','Add this to our list']){
    const g=plan(text)
    assert.equal(g.action,'list')
    assert.equal(g.audience,'pair')
    assert.equal(G.signals(text).privateContext,true)
  }
  assert.equal(plan('Tenemos una hora y media antes de salir').minutes,90)
  assert.equal(plan('Tengo hora y media para ver algo').minutes,90)
  assert.equal(plan('We have half an hour to spare').minutes,30)
  assert.equal(G.signals('ver juntos hasta las 7').deadlineHHMM,'?')
  assert.equal(G.until('?'),-1)
  assert.equal(G.signals('until 9:35 pm').deadlineHHMM,'21:35')
})
const item={slug:'test',title:'Test',source:'jk',type:'Serie',year:'2020',genres:['Comedia'],runtime:'24 min'}
const api={state:{history:[],saved:[],likes:[],dislikes:[],avoidGenres:[],genres:[],learning:false},preferred:()=>null,
  tasks:{reserved:r=>r.slug==='reserved',preferences:()=>({include:[],exclude:[]})},pack:r=>({...r}),withFormat:r=>r,
  completed:r=>r.completed,remember:()=>true,sameShow:(a,b)=>a.slug===b.slug}
test('Filter private, excluded, reserved and duplicate candidates before ranking',()=>{
  const pool=[item,item,{...item,private:true,slug:'hidden'},{...item,slug:'reserved'},
    {...item,title:'Ghost',slug:'ghost',genres:['Comedia','Terror']},{...item,source:'official'}]
  assert.deepEqual(G.rank(pool,first,api).map(r=>r.slug),['test'])
})
test('Only completed consecutive episodes in this edition count',()=>{
  const history=[1,2,4].map(number=>({...item,number,completed:true}))
  history.push({...item,number:3,completed:true,year:'2001'})
  assert.equal(G.through(item,{...api,state:{history}}),2)
  assert.equal(G.through(item,{...api,state:{history},remember:()=>false}),0)
})
test('A social shortcut cannot retarget a missing peer or share with a local-only profile',()=>{
  globalThis.nekoTogether={mikaPeers:()=>[{id:'one'},{id:'local:two',local:true}]}
  const agent=NekoMikaAgent.connect({...api,state:{...api.state,assistantAI:true}})
  try{
    const pair={action:'watch',audience:'pair',source:'shared'}
    assert.equal(agent.open(pair,undefined,'unknown'),false)
    assert.equal(agent.open(pair,undefined,''),false)
    assert.equal(agent.open({...pair,action:'list'},item,'local:two'),false)
    assert.equal(agent.open({...pair,audience:'solo'},item,'one'),false)
  }finally{delete globalThis.nekoTogether}
})
test('One Home prompt is offered to the companion, with stale actions gated by profile and recall permissions',()=>{
  const reminder={label:'New episode',open:()=>{},dismiss:()=>{dismissals++}}
  let hint,dismissals=0,asks=0,due=reminder
  globalThis.nekoMikaPresence={hint:value=>{hint=value;return true}}
  const history=[{...item,completed:true,number:1,seenAt:Date.now()-10*86400000}]
  const state={...api.state,history,assistantAI:true,remember:true,ratingsOnline:true}
  const agent=NekoMikaAgent.connect({...api,state,continuing:()=>[{...item,number:2}],
    tasks:{due:()=>due},ask:()=>{asks++},el:()=>assert.fail('No duplicate shelf')})
  const refresh=()=>agent.home({querySelector:()=>null})
  try{
    refresh()
    assert.equal(hint.kind,'task')
    assert.equal(hint.action,reminder.open)
    state.assistantAI=false
    hint.dismiss()
    assert.equal(dismissals,0)
    refresh()
    assert.equal(hint,null)
    state.assistantAI=true
    due=null
    refresh()
    assert.equal(hint.kind,'recap')
    assert.equal(hint.text,item.title)
    state.ratingsOnline=false
    hint.action()
    assert.equal(asks,0)
    state.ratingsOnline=true
    hint.action()
    assert.equal(asks,1)
    due=reminder
    refresh()
    hint.dismiss()
    refresh()
    assert.equal(dismissals,1)
    assert.equal(hint,null)
  }finally{delete globalThis.nekoMikaPresence}
})
test('A question about the open title carries only public evidence, while personal matches stay on device',async()=>{
  for(const f of ['ratings','scoreboard','facts','mika','curator'])require('../Resources/'+f+'.js')
  const state={...api.state,assistantAI:true,assistantCloud:true,genres:['Comedia']}
  const reference={...item,summary:'A catalog synopsis.',seconds:101,seenAt:123,peer:'private-peer'}
  const post=[]
  const brain=NekoCurator.create({state,pack:r=>r,data:()=>({}),call:async(key,value)=>{
    if(key==='secondOpinion')post.push(JSON.parse(value))
    throw Error('Stop at the network boundary')
  }})
  const ask=(q,card=reference)=>brain.ask(q,[],()=>true,()=>{},null,{reference:card,scope:null})
  for(const q of ['¿De qué trata?','¿De qué se trata esta serie?','What’s it about?','Tell me more about this show']){
    await ask(q)
    const sent=post.pop()
    assert.equal(sent.hint,'focus')
    assert.equal(sent.question,q)
    assert.deepEqual(sent.evidence,[{title:item.title,genres:item.genres,year:2020,summary:reference.summary}])
  }
  for(const q of ['¿Va con mis gustos?','¿Crees que me gustaría?','Would I like this?','Is it my kind of show?']){
    await ask(q)
    const sent=post.pop()
    assert.deepEqual([sent.hint,sent.question,sent.evidence],['focus','',[]])
  }
  for(const card of [null,{...reference,hidden:true},{...reference,source:'local'},{...reference,private:true}]){
    await ask('¿De qué trata?',card)
    assert.deepEqual(post.pop().evidence,[])
  }
  await ask('¿De qué trata otra historia?')
  assert.deepEqual(post.pop().evidence,[])
  assert.equal(post.length,0)
  state.assistantCloud=false
  const local=await ask('¿Va con mis gustos?')
  assert.equal(local.layout,'focus')
  assert.equal(local.items[0].item.slug,reference.slug)
  assert.match(local.answer,/comedia/i)
  state.avoidGenres=['Comedia']
  assert.match((await ask('¿Va con mis gustos?')).answer,/evitar/)
  assert.equal(post.length,0)
})
test('The episode resolver uses measured progress, actual page boundaries and consent',async()=>{
  const pages=[[1,2],[3,4],[5]]
  globalThis.Catalog={openIndexed:async()=>item,episodes:async(_,p)=>({pages:pages.length,items:pages[p-1].map(number=>({...item,number:String(number)}))})}
  const player={...api,preferred:()=>({...item,number:'2',seconds:1250,duration:1410})}
  const solo=await NekoMikaAgent.resolve({item},{audience:'solo',minutes:27},player,()=>true)
  assert.deepEqual(solo.plan.entries.map(e=>[e.item.number,e.seconds]),[['2',1250],['3',0]])
  const pick={item,peer:'friend'}
  const priv={...api,preferred:()=>assert.fail('private history must not be read')}
  const waiting=await NekoMikaAgent.resolve(pick,first,priv,()=>true)
  assert.equal(waiting.reason,'checkpoint')
  const shared=await NekoMikaAgent.resolve(pick,first,priv,()=>true,'3')
  assert.deepEqual(shared.plan.entries.map(e=>[e.item.number,e.seconds]),[['3',0]])
  const alert=await NekoMikaAgent.resolve({item},{releasedNumber:'5'},player,()=>true)
  assert.equal(alert.plan.entries[0].seconds,0)
  assert.equal(alert.plan.entries[0].item.number,'5')
  assert.equal(await NekoMikaAgent.resolve({item},{},api,()=>false),null)
  assert.equal(await NekoMikaAgent.resolve({item:{...item,year:'2019'}},{},api,()=>true),null)
  delete globalThis.Catalog
})
test('Only an explicit solo choice can offer a short session with a verified resume point',async()=>{
  const W=NekoMikaWatch
  const player={...api,preferred:()=>({...item,number:'2',seconds:705,duration:1410})}
  globalThis.Catalog={openIndexed:async()=>item,episodes:async()=>({pages:1,items:[1,2,3].map(number=>({...item,number:String(number)}))})}
  const watch={action:'watch',audience:'solo',fixed:true,explicit:true,minutes:5}
  const resolve=goal=>NekoMikaAgent.resolve({item},goal,player,()=>true)
  try{
    const {plan,reminder}=await resolve(watch)
    assert.equal(plan.reason,'time')
    assert.equal(W.valid(plan),false)
    assert.equal(W.active(),false)
    assert.equal(reminder.minutes,5)
    assert.equal(reminder.resumed,true)
    assert.equal(W.valid(reminder.single),true)
    assert.deepEqual(reminder.single.entries.map(e=>[e.item.number,e.seconds]),[['2',705]])
    for(const override of [{minutes:15},{action:'download'},{audience:'pair'},{explicit:false},
      {fixed:false},{count:2},{handoff:true},{releasedNumber:'2'},{minutes:-1},{minutes:1441}]){
      assert.equal((await resolve({...watch,...override})).reminder,undefined)
    }
    W.clear()
    assert.equal(W.valid(reminder.single),false)
  }finally{delete globalThis.Catalog}
})
