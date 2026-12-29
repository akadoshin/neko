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
