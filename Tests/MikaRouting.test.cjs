const test=require('node:test')
const assert=require('node:assert/strict')
for(const f of ['locale','platforms','taste','starters','ratings','scoreboard','facts','identify','mika','curator'])require('../Resources/'+f+'.js')
const {plan,clues,evidence,record,mentioned}=NekoMika
const items=NekoStarters.rows()
const literal='¿Por qué crees que en Frieren el paso del tiempo cambia la forma de ver la amistad?'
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
    assert.equal(NekoCurator.needsModel(message,local),false,question)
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
    const brain=NekoCurator.create({state:{...profile,assistantCloud:false},data:()=>({}),pack:item=>item,
      call:async(_,request)=>{
        proposals.push(JSON.parse(request))
        return JSON.stringify({id:crypto.randomUUID(),intent,reasoning:'deep',model:'apple',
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
    assert.equal(route.analysis,false)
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
test('Devices lacking models never claim inference',async()=>{
  globalThis.companionStatus='unavailable'
  const calls=[]
  const result=await plan({state:profile,message:literal,rows:[],status:()=>{},live:()=>true,
    call:async(key,value)=>{calls.push(value);return value==='providers'?'[]':'unavailable'}})
  assert.deepEqual(calls,['providers','status'])
  assert.equal(result.routing.status,'unavailable')
  assert.equal(result.routing.used,undefined)
  assert.equal(result.remoteFallback,false)
})
test('Inference failures preserve tool access without fabricating confirmation',async()=>{
  globalThis.companionStatus='available'
  const response=await plan({state:profile,message:literal,rows:[],status:()=>{},live:()=>true,
    call:async(_,value)=>{if(value==='providers')return '[]';throw new Error('cancelled')}})
  assert.equal(response.routing.status,'failed')
  assert.equal(response.routing.used,undefined)
  assert.equal(record({status:'ok',intent:'chat',model:'apple'}),undefined)
})
test('Disabled profiles and private questions never reach models',async()=>{
  const fail=()=>assert.fail('Unexpected output')
  const brain=NekoCurator.create({state:profile,pack:v=>v,data:()=>({}),call:fail,continuing:()=>[],persist:fail})
  assert.equal(await brain.ask('mi correo es persona@example.org',[],()=>true,()=>{}),undefined)
  await NekoMika.reason({state:{assistantAI:false},live:()=>true,call:fail,provider:'anthropic',routing:{}})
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
test('Unexpected external plans cannot trigger queries for local profile actions',async()=>{
  for(const action of ['saved','continue','save','skip','taste','profile','guide','facts','hello']){
    let requested=false
    await NekoMika.reason({action,provider:'openai',state:profile,message:'Consulta de prueba',routing:{},
      turn:{items:[]},rows:[],live:()=>true,status:()=>{},call:()=>{requested=true}})
    assert.equal(requested,false,action)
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
    assert.equal(request?.stage,'planner')
  }
})

test('Remote analysis respects privacy and profile settings despite orchestration suggestions',async()=>{
  let calls=0
  const req={call:()=>{calls++},provider:'openai',action:'chat',state:profile,routing:{status:'unavailable'},
    turn:{items:[]},rows:[],status(){},live:()=>true,message:'Analiza los temas de esta serie'}
  await NekoMika.reason({...req,state:{...profile,assistantCloud:false}})
  await NekoMika.reason({...req,routing:{status:'declined'}})
  for(const message of ['Compara mi lista','Analiza lo que he visto','Qué hay en mis favoritos','Analiza mis géneros y mi perfil']){
    await NekoMika.reason({...req,message})
  }
  assert.equal(calls,0)
})
test('Private clues, local refusals and disabled cloud access prevent remote guesses',async()=>{
  let calls=0
  const advice={routing:{status:'unavailable'},providers:['openai']}
  const req={advice,message:'Una estudiante viaja en el tiempo',call:()=>{calls++},state:profile,status(){},live:()=>true}
  for(const override of [{live:()=>false},{message:'mi correo es foo@example.org'},{state:{...profile,assistantCloud:false}},
      {advice:{...advice,routing:{status:'declined'}}},{advice:{...advice,guesses:['Un título']}}]){
    assert.deepEqual(await NekoMika.identify({...req,...override}),[])
  }
  assert.equal(calls,0)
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
    await NekoMika.reason(req)
    assert.deepEqual(await NekoMika.identify(req),[])
    assert.deepEqual(NekoMika.evidence([{item:{title:message,source:'jk',year:2021}}]),[])
  }
})
test('Transport failures avoid duplicate requests and preserve local responses',async()=>{
  const routing={status:'unavailable'},turn={items:[],answer:'Respuesta local'}
  let calls=0
  const req={state:profile,turn,live:()=>true,status(){},call:async()=>{calls++;throw Error('offline')},
    message:'Explica la amistad en esta serie',action:'chat',provider:'openai',routing,rows:[]}
  await NekoMika.reason(req)
  await NekoMika.reason({...req,provider:'anthropic'})
  assert.equal(calls,1)
  assert.equal(turn.answer,'Respuesta local')
  assert.equal(routing.cloud,'failed')
  assert.match(NekoMika.cloudMessage('quota'),/cupo/)
  for(const code of ['constructor','__proto__','<script>'])assert.equal(NekoMika.cloudMessage(code),'')
})
test('A locked key preserves the local result and provides a path to unlock without retrying',async()=>{
  for(const payload of [{error:'locked'},{code:'locked',error:'Keychain access paused'}]){
    const routing={status:'unavailable'},turn={items:[],answer:'Local'}
    let attempts=0
    const request={state:profile,turn,live:()=>true,status(){},call:async()=>{attempts++;return JSON.stringify(payload)},
      message:'Explica la amistad en esta serie',action:'chat',provider:'openai',routing,rows:[]}
    await NekoMika.reason(request)
    await NekoMika.reason({...request,provider:'anthropic'})
    assert.equal(attempts,1)
    assert.equal(turn.answer,'Local')
    assert.equal(NekoMika.record(routing).cloud,'locked')
    assert.match(NekoMika.cloudMessage('locked'),/perfil.*cupo de Mika/)
  }
})
test('Exhausted quota preserves catalog results without retrying',async()=>{
  const routing={status:'unavailable'},turn={items:[{item:items[0]}],answer:'Resultado del catálogo'}
  const before=structuredClone(turn),requests=[]
  const req={state:profile,turn,live:()=>true,status(){},
    call:async(key,value)=>{requests.push([key,value]);return '{"error":"quota","code":"quota"}'},
    message:'Explica la amistad en esta serie',action:'focus',provider:'openai',routing,rows:[]}
  await NekoMika.reason(req)
  await NekoMika.reason({...req,provider:'anthropic'})
  assert.equal(requests.length,1)
  assert.deepEqual(turn,before)
  assert.deepEqual(NekoMika.record(routing),{status:'unavailable',cloud:'quota'})
})
test('Position-based selections use local context for explanations and allow title analysis',async()=>{
  const requests=[]
  const ask=message=>NekoMika.reason({state:profile,action:'focus',message,turn:{items:[{item:items[0]}]},rows:[],
    routing:{status:'unavailable'},provider:'openai',live:()=>true,status(){},
    call:async(_,body)=>{requests.push(JSON.parse(body));throw Error('End run before inference')}})
  for(const q of ['¿Por qué la primera?', '¿Y por qué esa?', '¿Por qué elegiste la segunda opción?', '¿La recomiendas para mis gustos?', '¿Por qué me la sugieres?'])await ask(q)
  assert.equal(requests.length,0)
  for(const q of ['¿De qué trata la primera?', '¿Por qué la segunda temporada tiene otro tono?', 'Analiza la narrativa de la obra'])await ask(q)
  assert.equal(requests.length,3)
  assert.ok(requests.every(r=>r.evidence.length===1&&r.evidence[0].title===items[0].title))
})
