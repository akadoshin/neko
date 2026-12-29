const test=require('node:test')
const assert=require('node:assert/strict')
for(const f of ['locale','platforms','taste','starters','ratings','scoreboard','facts','clues-data','clues','plot-words','explore-index','identify','mika','curator'])require('../Resources/'+f+'.js')
const {plan,clues,evidence,record,mentioned}=NekoMika
const items=NekoStarters.rows()
test('A selected synopsis cannot introduce unsupported character or place names',()=>{
  const rows=[{item:{...items[0],title:'En el puerto',summary:'Lucía aprende a navegar con su abuela en Cádiz.'}}]
  assert(NekoMika.supportedSynopsis('La nieta, Lucía, aprende a navegar en Cádiz.',rows))
  assert(!NekoMika.supportedSynopsis('La historia sigue a Andrea.',rows))
  assert(!NekoMika.supportedSynopsis('Navegan por Lisboa.',rows))
  assert(!NekoMika.supportedSynopsis('The heroine goes sailing.',[]))
})
const literal='¿Por qué crees que en Frieren el paso del tiempo cambia la forma de ver la amistad?'
// Client contract fixtures. Tests/MikaLive.command exercises both real providers.
const receipt={provider:'openai',http:200,managed:true,model:'gpt-5.4-mini',intent:'chat',
  titles:[],line:'Una OVA se estrena directamente en vídeo.',query:'',cached:false}
const profile={assistantAI:true,learning:false,genres:['Acción'],likes:[],dislikes:[],saved:[],history:[]}
for(const [text,field] of [
  ['¿Qué puedo retomar?','personal'],['¿Qué puedo seguir viendo?','personal'],
  ['¿Qué tengo en mi lista?','personal'],['¿Qué géneros me gustan?','personal'],
  ['Analiza mis preferencias','personal'],['¿Qué es un OVA?','explain'],
  ['¿Qué diferencia hay entre una película y una serie?','explain'],[literal,'explain'],
  ['Contrasta dos hipótesis sobre la identidad de Lain','explain'],
  ['Buenas, Mika','greeting'],['¿Por qué la segunda?','referring']
])test('Signals before classification · '+text,()=>{
  assert.equal(clues(text,NekoTaste.plan(text),[{item:items[0]}])[field],true)
})
test('Explicit viewing requests retain their filters in Spanish and English',()=>{
  for(const [question,key,filter] of [
    ['¿Qué puedo ver sobre soccer?','sports','fútbol'],
    ['¿Qué anime podría ver sobre béisbol?','sports','béisbol'],
    ['What can I watch about basketball?','sports','baloncesto'],
    ['What should we watch about volleyball?','sports','voleibol'],
    ['¿Qué podemos ver de ciencia ficción?','genres','Ciencia ficción']
  ]){
    const message=NekoLocale.intent(question),local=NekoTaste.plan(message)
    assert.deepEqual(local[key],[filter],question)
    assert.equal(NekoMika.ambiguous(message,local,clues(message,local,[])),false,question)
  }
  const description='Niña rara conectada al internet mundo alterno, qué serie es?'
  const local=NekoTaste.plan(description)
  assert.equal(clues(description,local,[]).choosing,false)
  assert.equal(NekoMika.ambiguous(description,local,clues(description,local,[])),true)
})
test('A conflicting planner suggestion cannot turn an explicit recommendation into a plot search or analysis',async t=>{
  const previous=globalThis.companionStatus
  t.after(()=>{globalThis.companionStatus=previous})
  globalThis.companionStatus='available'
  for(const [intent,question] of [
    ['identify','What can I watch about soccer?'],
    ['analysis','What should we watch about volleyball?'],
    ['facts','¿Qué anime podría ver sobre béisbol?'],
    ['ratings','¿Qué podemos ver de ciencia ficción?']
  ]){
    const proposals=[],requests=[]
    let live=true
    const brain=NekoCurator.create({state:{...profile,assistantCloud:true},data:()=>({}),pack:item=>item,
      call:async(_,request)=>{
        proposals.push(JSON.parse(request))
        return JSON.stringify({...receipt,intent,
          query:intent==='facts'?'¿Qué serie tiene más episodios?':'¿Qué serie tiene la mejor nota?'})
      },
      direct:async request=>{requests.push(request);live=false}
    })
    await brain.ask(question,[],()=>live,()=>{})
    assert.deepEqual(proposals.map(r=>r.hint),['recommend'])
    assert.equal(requests.length,1)
    const route=requests[0]
    assert.equal(route.inference.intent,intent)
    assert.equal(route.intent,'recommend')
    assert.equal(route.conversation,false)
    assert.equal(route.ratingMode,undefined)
    assert.equal(route.factMode,undefined)
  }
})
test('A precise metric still takes precedence over a request for viewing options',async()=>{
  let route
  const brain=NekoCurator.create({state:{...profile,assistantAI:false},data:()=>({}),pack:item=>item,
    direct:async request=>{route=request}
  })
  await brain.ask('¿Qué anime puedo ver con más episodios?',[],()=>!route,()=>{})
  assert.equal(route.factMode,'rank')
})
test('Public cards exclude personal state, markers, IDs and channels',()=>{
  const item={...items[0],summary:'Una sinopsis de prueba\ncon un salto de línea.',seenAt:42,number:'8',completed:true}
  const rows=evidence([{item,score:8.8,reason:'Marcado en mi perfil',affinity:9}])
  assert.equal(rows.length,1)
  assert.deepEqual(Object.keys(rows[0]).sort(),['genres','score','summary','title','year'])
  assert.equal(rows[0].summary,'Una sinopsis de prueba con un salto de línea.')
  assert.equal(evidence([{item:{...item,hidden:true}},{item:{...item,source:'hl'}},{item:{...item,source:'ht'}}]).length,0)
})
test('Analysis skips synopses containing links or private data',()=>{
  for(const summary of ['Correo contacto@ejemplo.net','https://example.org','Mi contraseña es privada']){
    assert.equal(evidence([{item:{...items[1],summary}}])[0].summary,undefined)
  }
})
test('Unambiguous titles retrieve the right card without mixing sequels',()=>{
  const frieren=items.find(x=>x.title==='Sousou no Frieren')
  const sequel={...frieren,slug:'otra',title:frieren.title+' 2nd Season'}
  assert.deepEqual(mentioned(literal,[frieren,sequel]).map(r=>r.item.title),[frieren.title])
  assert.deepEqual(mentioned('¿Qué significa un OVA?',items),[])
})
test('Evidence cannot come from other conversations or canceled chats',async()=>{
  const fail=()=>assert.fail('Provider accessed after cancellation')
  assert.deepEqual(await NekoMika.references({message:literal,rows:[],clues:{explain:true},live:()=>false,known:fail,detail:fail,browse:fail}),[])
  for(const [enabled,active] of [[false,true],[true,false]]){
    const {routing}=await plan({call:fail,live:()=>active,state:{assistantAI:enabled}})
    assert.equal(routing.status,'disabled')
    assert.equal(routing.used,undefined)
  }
})
test('Chat requires a receipt regardless of local model availability',async()=>{
  for(const availability of ['unavailable','available','disabled','downloading']){
    globalThis.companionStatus=availability
    const calls=[]
    const result=await plan({state:profile,message:literal,status:()=>{},live:()=>true,
      call:async(key,value)=>{calls.push([key,JSON.parse(value)]);return JSON.stringify(receipt)}})
    assert.deepEqual(calls,[['secondOpinion',{mode:'dialogue',provider:'mika',hint:'auto',question:literal,evidence:[]}]])
    assert.equal(result.reply,receipt.line)
    assert.equal(result.routing.used,'openai')
    assert.equal(record(result.routing).version,receipt.model)
  }
  for(const patch of [{managed:false},{provider:'apple'},{model:'claude-haiku-5-5'},{http:401},
      {intent:'save'},{titles:['https://example.org']},{line:''},{query:'q'.repeat(241)}]){
    const result=await plan({state:profile,message:literal,status:()=>{},live:()=>true,
      call:async()=>JSON.stringify({...receipt,...patch})})
    assert.ok(result.error)
    assert.equal(record(result.routing),undefined)
    assert.equal(result.reply,undefined)
  }
})
test('Disabled profiles and private questions never reach models',async()=>{
  const fail=()=>assert.fail('Unexpected output')
  const brain=NekoCurator.create({state:profile,pack:v=>v,data:()=>({}),call:fail,continuing:()=>[],persist:fail})
  assert.equal(await brain.ask('mi correo es persona@example.org',[],()=>true,()=>{}),undefined)
  for(const state of [{assistantAI:false},{...profile,assistantCloud:false}]){
    assert.equal((await plan({state,live:()=>true,call:fail,status:fail})).routing.status,'disabled')
  }
})
test('Personal files stay out of references and analysis context',async()=>{
  const item={...items[0],source:'local',slug:'archivo-123',title:'Video doméstico ficticio'}
  const rows=[{item,score:8.9}]
  const fail=()=>assert.fail('Personal files must not be queried')
  assert.deepEqual(evidence(rows),[])
  assert.deepEqual(mentioned(item.title,[item]),[])
  assert.deepEqual(await NekoMika.references({message:'¿Qué opinas de esa?',clues:{explain:true,referring:true},
    rows,live:()=>true,known:()=>[],detail:fail,browse:fail}),[])
})
test('Private actions release only the requested action type',async()=>{
  for(const [hint,message] of [['saved','Mi lista'],['continue','Where did I leave off?'],['taste','Lo que me gusta'],
      ['focus','Why did you pick the second?'],['focus','¿Por qué esa?'],['recommend','Según mis gustos'],
      ['ratings','La mejor nota de mis géneros'],['compare','Compare my favorites']]){
    const calls=[]
    const result=await plan({state:profile,hint,message,previous:{question:literal},references:[{item:items[0]}],
      live:()=>true,status:()=>{},call:async(key,value)=>{
        calls.push([key,JSON.parse(value)])
        return JSON.stringify({...receipt,intent:hint})
      }})
    assert.deepEqual(calls,[['secondOpinion',{mode:'dialogue',provider:'mika',hint,question:'',evidence:[]}]])
    assert.equal(record(result.routing).redacted,true)
  }
})
test('Watch time comparisons preserve the data route when interpreting metrics',async()=>{
  require('../Resources/identify.js')
  globalThis.companionStatus='available'
  for(const [text,hint] of [
    ['¿Qué anime me tendría ocupado más horas si lo viera de principio a fin?','facts'],
    ['¿Qué serie me tomaría más horas ver completa?','facts'],
    ['¿Qué anime me ocuparía más tiempo si lo viera entero?','facts'],
    ['Niña rara conectada al internet mundo alterno, que serie es?','discover']
  ]){
    let request
    const brain=NekoCurator.create({state:profile,pack:v=>v,data:()=>({}),continuing:()=>[],
      call:async(_,input)=>{
        if(input==='providers')return '[]'
        request=JSON.parse(input)
        throw new Error('Stop on planning request')
      }})
    await brain.ask(text,[],()=>!request,()=>{})
    assert.equal(request?.hint,hint,text)
    assert.equal(request?.mode,'dialogue')
  }
})

test('Revoking permission mid-turn discards the provider answer',async()=>{
  const state={...profile,assistantCloud:true}
  const response=await plan({state,message:literal,live:()=>true,status:()=>{},
    call:async()=>{state.assistantCloud=false;return JSON.stringify(receipt)}})
  assert.equal(response.routing.cloud,'cancelled')
  assert.equal(response.reply,undefined)
})
test('Recaps require complete consecutive episodes from one unambiguous edition',async()=>{
  const row={source:'jk',title:'Sousou no Frieren',slug:'sousou-no-frieren',year:2023,type:'Serie'}
  const reference={...row,recap:{through:2,following:true}}
  const history=['1','2'].map(number=>({...row,number,completed:true}))
  const base={...profile,history,assistantCloud:true,ratingsOnline:true}
  const resume='Retoma «Sousou no Frieren» en el episodio 3.'
  let calls=0
  const req={reference,message:'Recordar',state:base,live:()=>true,pack:r=>({...r}),status(){},call:()=>{calls++}}
  for(const state of [{...base,assistantAI:false},{...base,assistantCloud:false},{...base,ratingsOnline:false},
      {...base,history:history.slice(1)},{...base,history:[history[0],{...history[1],year:2024}]},
      {...base,history:[history[0],{...history[1],completed:false,duration:1400,seconds:100}]}]){
    const turn=await NekoMika.recap({...req,state})
    assert.equal(turn.answer,resume)
    assert.equal(turn.routing,undefined)
  }
  assert.equal(calls,0)
  const edition={...row,idMal:52991,sources:4,exact:true}
  for(const matches of [[],[{...edition,exact:false}],[{...edition,year:2025}],[{...edition,conflict:true}],
      [{...edition,multiSegment:true}],[{...edition,idMal:12},edition]]){
    const seen=[]
    const turn=await NekoMika.recap({...req,call:async(key,value)=>{
      seen.push([key,value])
      return value==='providers'?'["openai"]':JSON.stringify({matches:[matches]})
    }})
    assert.equal(turn.answer,resume)
    assert.deepEqual(seen.map(a=>a[0]),['secondOpinion','knowledge'])
  }
})
test('Mika rechecks history and permissions before requesting a synopsis',async()=>{
  const row={source:'jk',title:'Sousou no Frieren',slug:'sousou-no-frieren',year:2023,type:'Serie'}
  const edition={...row,idMal:52991,sources:4,exact:true}
  const reference={...row,recap:{through:2,following:true}}
  const changes=[state=>{state.remember=false},state=>{state.ratingsOnline=false},state=>{state.history.pop()},
    state=>{state.history[0].completed=false},state=>{state.assistantCloud=false},state=>{state.assistantAI=false}]
  for(const change of changes)for(const pending of ['providers','knowledge']){
    const history=['1','2'].map(number=>({...row,number,completed:true}))
    const state={...profile,history,assistantCloud:true,ratingsOnline:true,remember:true}
    const requests=[]
    const turn=await NekoMika.recap({reference,message:'Recordar',state,live:()=>true,pack:r=>({...r}),status(){},
      call:async(key,value)=>{
        const stage=value==='providers'?'providers':key
        requests.push(stage)
        if(stage===pending)change(state)
        if(stage==='providers')return '["openai"]'
        if(stage==='knowledge')return JSON.stringify({matches:[[edition]]})
        throw Error('Episode sent after switching')
      }})
    assert.deepEqual(requests,pending==='providers'?['providers']:['providers','knowledge'])
    assert.equal(turn.routing,undefined)
    assert.equal(turn.orchestrated,false)
  }
})

test('Mika quota validates account state, device time and limits',()=>{
  const usage={limit:6,remaining:3,linked:false,available:true,resetAt:1809234000}
  const result=NekoMika.quota(usage)
  assert.equal(result.fraction,.5)
  assert.match(result.label,/3 de 6/)
  assert.match(result.hint,/Este dispositivo/)
  const paused=NekoMika.quota({...usage,available:false})
  assert.match(paused.label,/3 de 6 sin usar/)
  const next=Math.ceil(Date.now()/1000)+3600
  assert.match(NekoMika.cloudMessage('quota',next),/Se renueva el/)
  assert.equal(NekoMika.cloudMessage('quota',1),NekoMika.cloudMessage('quota'))
  assert.equal(NekoMika.cloudMessage('quota',Number.MAX_SAFE_INTEGER),NekoMika.cloudMessage('quota'))
  const linked=NekoMika.quota({...usage,remaining:0,linked:true,available:false})
  assert.equal(linked.fraction,0)
  assert.match(linked.hint,/Cuenta de Neko/)
  for(const v of [{remaining:7},{remaining:-1},{limit:0},{limit:1.5},{linked:'true'},{available:1},{resetAt:1e30}]){
    assert.equal(NekoMika.quota({...usage,...v}),undefined)
  }
})
test('Only authorized managed models receive attribution',()=>{
  for(const [provider,model] of [['openai','gpt-6-luna'],['openai','gpt-5.4-mini-2026-03-17'],['anthropic','claude-haiku-5-5']]){
    const r={provider,model,http:200,managed:true}
    assert.equal(NekoMika.managedModel(r),true)
    for(const update of [{provider:'other'},{model:model+' '},{model:model+'-preview'},{managed:false},{http:503}]){
      assert.equal(NekoMika.managedModel({...r,...update}),false)
    }
  }
})
test('Questions and cards reject synchronization credentials',async()=>{
  for(const secret of ['neko1-'+'A'.repeat(43),'NekoGuest '+'B'.repeat(43)]){
    const message='Interpreta esta pista '+secret
    assert.equal(NekoTaste.privateMessage(message),true)
    const req={live:()=>true,state:profile,message,advice:{providers:['openai'],routing:{status:'unavailable'}},
      action:'chat',provider:'openai',routing:{status:'unavailable'},status:assert.fail,call:assert.fail}
    assert.equal((await plan(req)).routing.cloud,'invalid')
    assert.deepEqual(NekoMika.evidence([{item:{title:message,source:'jk',year:2021}}]),[])
  }
})
test('Failures never trigger Apple, a library mutation, or a historical answer',async()=>{
  for(const code of ['rate','locked','quota','offline','unsupported','unavailable','unauthorized','invalid','failed']){
    const calls=[]
    const brain=NekoCurator.create({state:profile,pack:v=>v,data:()=>({}),saveSelection:assert.fail,
      call:async(key,value)=>{calls.push(key);if(code==='failed')throw Error();return JSON.stringify({code})}})
    const turn=await brain.ask('Guarda la primera en mi lista',[{items:[{item:items[0]}]}],()=>true,()=>{})
    assert.deepEqual(calls,['secondOpinion'])
    assert.deepEqual(turn.items,[])
    assert.equal(turn.transient,true)
    assert.equal(turn.routing.cloud,code)
    assert.equal(turn.answer,NekoMika.cloudMessage(code))
    assert.equal(turn.routing.used,undefined)
  }
})
test('Managed answers survive history hydration without reclassification as Apple',async()=>{
  const call=async()=>JSON.stringify(receipt)
  const brain=NekoCurator.create({state:profile,pack:v=>v,data:()=>({}),call})
  const turn=await brain.ask('¿Qué es una OVA?',[],()=>true,()=>{})
  assert.equal(turn.answer,receipt.line)
  assert.equal(turn.engine,'online')
  const [stored]=NekoCurator.stateFrom({conversation:[turn]},()=>true).conversation
  assert.equal(stored.engine,'online')
  assert.equal(stored.routing.used,'openai')
  assert.equal(stored.routing.version,receipt.model)
})
test('Every public scenario reaches the managed boundary exactly once even when Apple is available',async t=>{
  require('../Resources/guide.js')
  for(const name of ['mikaGoals','mikaWatch','mikaAgent'])require('../Resources/'+name+'.js')
  const agent=NekoMikaAgent.connect({state:profile})
  const policy=require('../Resources/mika-policy.js')
  const {prepare}=await import('../Deploy/inference.mjs')
  const {clueRequest}=await import('../Deploy/costs.mjs')
  const old=globalThis.companionStatus
  globalThis.companionStatus='available'
  t.after(()=>{globalThis.companionStatus=old})
  const questions=new Set()
  let total=0,focused=0,withEvidence=0
  for(const suite of ['help','clues','dialogue','discover','measurements','reviews','titles']){
    for(const {q} of require('./MikaScenarios/sets/'+suite+'.json')){
      questions.add(q)
      const calls=[]
      const brain=NekoCurator.create({agent,state:profile,pack:v=>v,data:()=>({}),continuing:()=>[],
        call:async (channel,raw)=>{
          if(channel==='knowledge')return '{"items":[]}'
          if(channel==='explorePlan')throw new Error('Device model unavailable during transport test')
          calls.push([channel,JSON.parse(raw)])
          throw new Error('Transport disconnected for the routing check')
        }})
      const turn=await brain.ask(q,[],()=>true,()=>{})
      if(NekoTaste.privateMessage(q)){
        assert.deepEqual(calls,[],q)
        continue
      }
      assert.deepEqual(calls.map(([key])=>key),['secondOpinion'],q)
      const input=calls[0][1]
      assert.equal(input.mode,'dialogue')
      if(!input.question||['identify','discover','facts','ratings'].includes(input.hint))assert.equal(input.agent,undefined,q)
      else assert.equal(input.agent,1,q)
      const clean=['identify','discover'].includes(input.hint)?policy.clue(q):q
      assert.ok(input.question===clean||input.question==='',q)
      const request=prepare(input)
      if(clueRequest(request)){
        assert.equal(suite,'clues',q)
        if(input.evidence.length)withEvidence++
        ++focused
      }
      assert.equal(turn.transient,true,q)
      assert.equal(turn.routing.used,undefined,q)
      ++total
    }
  }
  t.diagnostic(questions.size+' unique questions, '+total+' managed submissions, '+focused+' specialized clue requests, '+withEvidence+' with public evidence, no model output simulated')
  assert.ok(focused>=120)
  assert.ok(withEvidence>=105)
  assert.ok(total>=500)
})

test('Scene help is bounded to the preceding completed episode and one public question',async()=>{
  const reference={source:'jk',title:'Sousou no Frieren',slug:'sousou-no-frieren',year:2023,type:'Serie'}
  const history=[1,2,3,4].map(number=>({...reference,number,completed:true}))
  const state={...profile,history,assistantCloud:true,ratingsOnline:true}
  const edition={...reference,idMal:52991,sources:4,exact:true}
  const seen=[]
  const request={reference,current:3,message:'¿Quiénes viajaban con la elfa?',state,live:()=>true,
    call:async(key,value)=>{
      if(value==='providers')return '["openai"]'
      if(key==='knowledge')return JSON.stringify({matches:[[edition]]})
      seen.push(JSON.parse(value))
      return '{"code":"unsupported"}'
    }}
  const result=await NekoMika.scene(request)
  assert.ok(result.error)
  assert.equal(result.through,2)
  assert.deepEqual(seen,[{mode:'recap',mal:52991,number:2,question:request.message}])
  seen.length=0
  await NekoMika.scene({...request,message:''})
  assert.deepEqual(seen,[{mode:'recap',mal:52991,number:2}])
  let count=0
  for(const change of [{current:1},{current:0},{current:1.5},{live:()=>false},
    {state:{...state,assistantCloud:false}},{state:{...state,ratingsOnline:false}},
    {state:{...state,history:history.slice(1)}},
    {state:{...state,history:[history[0],{...history[1],completed:false,duration:100,seconds:96}]}},
    {state:{...state,history:[history[0],{...history[1],source:'other'}]}},
    {message:'¿Qué episodio vi?'},{message:'My profile'},{message:'https://example.org'},
    {message:'¿Quién es? '+ 'x'.repeat(421)},{reference:{...reference,source:'local'}}]){
    const result=await NekoMika.scene({...request,...change,call:async()=>{count++}})
    assert.ok(result.error)
  }
  assert.equal(count,0)
})

test('A planning-capable client omits task details on private and specialized turns',async()=>{
  for(const [hint,message] of [['facts','¿Cuántos capítulos tiene la serie?'],
    ['ratings','¿Qué nota tiene la película?'],['identify','¿Cómo se llama ese anime?'],
    ['taste','¿Qué me gusta?'],['recommend','Prepara una sesión de 45 minutos.']]){
    const requests=[]
    await plan({state:profile,message,hint,agent:true,prior:'watch',live:()=>true,status(){},call:async(key,value)=>{
      requests.push(JSON.parse(value))
      return '{"code":"unsupported"}'
    }})
    assert.equal(requests.length,1)
    assert.equal(requests[0].agent,hint==='recommend'?1:undefined)
    if(hint!=='recommend')assert.equal(requests[0].prior,undefined)
  }
})
