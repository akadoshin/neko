const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/taste.js')
require('../Resources/curator.js')

const anime=(title,genres,extra={})=>({
  slug:title.toLowerCase().replace(/\s+/g,'-'),source:'jk',title,type:'Serie',year:2023,genres,...extra
})
const east=anime('Bruma',['Misterio'])
const west=anime('Luz',['Comedia'])
const river=anime('Río',['Aventura'],{type:'Película',duration:'95 min'})
const lost=anime('Extramuros',['Aventura','Terror'],{type:'Película'})
const privateRows=[
  anime('Privado Uno',[],{source:'hl'}),anime('Privado Dos',[],{source:'ht'}),
  anime('Privado Tres',[],{adult:true}),anime('Privado Cuatro',[],{isAdult:true}),
  anime('Privado Cinco',['Hentai'])
]
const turns=items=>[{question:'Recomiéndame algo',answer:'Prueba estas opciones.',items:items.map(item=>({item,reason:'Ejemplo'}))}]
const pack=({slug,source,title,number})=>({slug,source,title,number})
const titles=turn=>turn.items.map(row=>row.item.title)
const valid=row=>!!row?.slug

// Profiles share a test catalog. Each instance owns its preferences and messages.
function fixture({home=[east,west,river,lost],remote=[],series,model,radar,direct,availability='available'}={}){
  const calls=[],pages=[],requests=[],writes=[]
  globalThis.companionStatus=availability
  globalThis.Catalog={
    list:async(params,scope)=>{
      pages.push({params,scope})
      return {items:remote}
    },
    series:async(slug,source)=>{
      requests.push({slug,source})
      if(series)return series(slug,source)
      return [...home,...remote].find(row=>row.slug===slug&&row.source===source)
    }
  }
  const open=(stored={},next=[])=>{
    const state={saved:[],history:[],remember:true,...stored,...NekoCurator.stateFrom(stored,valid)}
    const brain=NekoCurator.create({
      state,pack,radar,direct,continuing:()=>next,data:()=>({featured:home}),
      persist:()=>writes.push(state),
      call:async(channel,json)=>{
        const input=JSON.parse(json)
        calls.push({channel,input})
        return JSON.stringify(model?await model(input):{intent:'recommend',reply:'Según tu selección.'})
      }
    })
    const ask=(message,history=state.conversation,live=()=>true)=>brain.ask(message,history,live,()=>{})
    return {brain,state,ask}
  }
  return {open,calls,pages,requests,writes}
}
test('Shared catalog profiles keep preferences, context and suggestions separate',async()=>{
  const {open,calls}=fixture()
  const a=open({likes:[anime('Océano',['Misterio'])],conversation:turns([west])})
  const b=open({likes:[anime('Aurora',['Comedia'])]})
  assert.equal(a.brain.top()[0].title,east.title)
  assert.equal(b.brain.top()[0].title,west.title)
  const first=await a.ask('¿Qué veo?')
  const second=await b.ask('¿Qué veo?')
  assert.ok(first.ai&&second.ai)
  assert.equal(titles(first)[0],east.title)
  assert.equal(titles(second)[0],west.title)
  assert.deepEqual(calls.map(row=>row.channel),['companion','companion'])
  assert.deepEqual(calls[0].input.options,[west.title])
  assert.deepEqual(calls[1].input.options,[])
  assert.equal(calls[1].input.previous,'')
  assert.ok(calls[0].input.tastes.includes('Océano'))
  assert.ok(calls[1].input.tastes.includes('Aurora'))
  assert.doesNotMatch(JSON.stringify(calls[0]),/Aurora/)
  assert.doesNotMatch(JSON.stringify(calls[1]),/Océano/)
})
test('The model gets only eligible recent titles without covers or full turn text',async()=>{
  const {open,calls}=fixture()
  const history=[...turns([lost]),...turns([privateRows[0],river,...privateRows.slice(1),east])]
  history[1].question='Una de aventura'
  history[1].answer='Detalle que no se debe enviar al modelo'
  await open().ask('¿Qué me recomiendas para hoy?',history)
  const {input}=calls[0]
  assert.deepEqual(input.options,[river.title,east.title])
  assert.equal(input.previous,'Una de aventura')
  assert.doesNotMatch(JSON.stringify(input),/Privado|Detalle que no|Extramuros/)
})
test('Catalog queries work with AI disabled or unavailable',async()=>{
  for(const [assistantAI,availability] of [[false,'available'],[true,'unsupported'],[true,'disabled'],[true,'downloading']]){
    const {open,calls}=fixture({availability})
    const turn=await open({assistantAI}).ask('Una película de aventura sin terror')
    assert.equal(turn.ai,false)
    assert.deepEqual(titles(turn),[river.title])
    assert.equal(calls.length,0)
  }
})
test('Model failures preserve constraints and real cards',async()=>{
  const {open}=fixture({model(){throw Error('Unavailable')}})
  const turn=await open().ask('Una película de aventura sin terror para desconectar')
  assert.equal(turn.ai,false)
  assert.deepEqual(titles(turn),[river.title])
  assert.ok(turn.answer.length>0)
})
test('Title searches use requested names and recommendations send only catalog filters',async()=>{
  const {open,pages}=fixture({home:[],remote:[east,west,river,lost],model:input=>({intent:'search',query:input.message})})
  const {ask}=open()
  const search=await ask('Busca Bruma en Neko')
  const picks=await ask('Recomiéndame una película de aventura sin terror')
  assert.deepEqual(titles(search),[east.title])
  assert.deepEqual(titles(picks),[river.title])
  assert.deepEqual(pages,[{params:{q:'Bruma'},scope:'anime'},{params:{tipo:'peliculas',genero:'Aventura'},scope:'anime'}])
})
test('Model inventions and open-ended requests cannot become title queries',async()=>{
  for(const literal of ['Luz','aventura','https://ajeno.invalid']){
    const {open,pages}=fixture({model:()=>({intent:'search',query:literal})})
    await open().ask('Quiero una película de aventura para relajarme')
    assert.ok(pages.every(({params})=>!params.q))
  }
})
test('Temporary chats support follow-ups without saving or restoring threads',async()=>{
  const {open,calls,writes}=fixture()
  const {state,ask}=open({rememberChat:false,conversation:turns([west])})
  assert.deepEqual(state.conversation,[])
  const first=await ask('Busca Bruma')
  assert.equal(calls.length,0)
  await ask('¿Cuál me recomiendas?',[first])
  assert.equal(calls[0].input.previous,'Busca Bruma')
  assert.deepEqual(calls[0].input.options,[east.title])
  assert.deepEqual(state.conversation,[])
  assert.equal(writes.length,0)
})
test('Dismissals exclude recommendations but preserve explicit actions and searches',async()=>{
  const {open}=fixture()
  const pending={...east,number:'2',seconds:82,duration:1200}
  const {ask}=open({assistantAI:false,saved:[east],history:[pending],dislikes:[east]},[pending])
  assert.ok(!titles(await ask('Recomiéndame algo')).includes(east.title))
  for(const q of ['Busca Bruma','Mi lista','Continuar']){
    assert.deepEqual(titles(await ask(q)),[east.title],q)
  }
  assert.equal((await ask('Continuar')).items[0].item.number,'2')
})
test('Private messages stop before enrichment, inference, network or storage',async()=>{
  const sensitive=['Mi contraseña es «claveSecreta»','Me llamo "Ana Pérez" y prefiero acción','Mi teléfono es "345 567 2345"']
  const {open,calls,pages,requests,writes}=fixture()
  const old=sensitive.map(question=>({...turns([west])[0],question}))
  const {ask,state}=open({saved:[anime('Sin datos',[])],conversation:old})
  assert.deepEqual(state.conversation,[])
  for(const question of sensitive)assert.equal(await ask(question),undefined)
  assert.deepEqual([requests,calls,pages,writes],[[],[],[],[]])
})
test('Private sources and markers stay out of search, recommendations, context and preferences',async()=>{
  const {open,calls,requests}=fixture({home:[...privateRows,east],remote:privateRows})
  const {state,ask}=open({saved:privateRows,history:privateRows,likes:privateRows,dislikes:privateRows,
    conversation:turns([...privateRows,west])},privateRows)
  assert.deepEqual(state.likes,[])
  assert.deepEqual(state.dislikes,[])
  assert.deepEqual(state.conversation[0].items.map(r=>r.item.title),[west.title])
  assert.deepEqual(titles(await ask('Recomiéndame algo')),[east.title])
  assert.ok(!JSON.stringify(calls).includes('Privado'))
  for(const q of ['Busca Privado','Continuar','Mi lista'])assert.deepEqual(titles(await ask(q)),[])
  assert.equal(requests.length,0)
})
test('Expired queries never reach model or catalog',async()=>{
  const {open,calls,pages,requests}=fixture()
  const {ask}=open({likes:[anime('Sin datos',[])]})
  assert.equal(await ask('Busca Bruma',[],()=>false),undefined)
  assert.deepEqual([calls,pages,requests],[[],[],[]])
})
test('Profile switches discard pending detail responses without saving',async()=>{
  let resolve,live=true
  const waiting=new Promise(done=>{resolve=done})
  let signal
  const loading=new Promise(start=>{signal=start})
  const {open,writes,calls,requests}=fixture({series:()=>{signal();return waiting}})
  const row={...east,genres:[]}
  const old=open({likes:[row]})
  const pending=old.ask('¿Qué veo?',[],()=>live)
  await loading
  assert.equal(requests.length,1)
  live=false
  const current=open({genres:['Comedia']})
  resolve(east)
  assert.equal(await pending,undefined)
  assert.deepEqual(row.genres,[])
  assert.equal(writes.length,0)
  assert.equal(calls.length,0)
  assert.equal(current.brain.top()[0].title,west.title)
})

test('Disabling history keeps past episodes out of learning and enrichment',async()=>{
  const {open,calls,requests,writes}=fixture()
  const watched={...anime('Historial oculto',[]),number:'4',seconds:1400,duration:1400}
  const {ask}=open({remember:false,history:[watched]})
  const turn=await ask('Analiza mis gustos')
  assert.doesNotMatch(turn.answer,/Historial oculto/)
  assert.equal(calls.length,0)
  await ask('¿Qué veo?')
  assert.deepEqual(calls[0].input.tastes,[])
  assert.deepEqual([requests,writes],[[],[]])
})
test('A profile change before search invalidates the model response',async()=>{
  let release,start,live=true
  const ready=new Promise(done=>{start=done})
  const blocked=new Promise(done=>{release=done})
  const {open,pages,writes}=fixture({model:()=>{start();return blocked}})
  const current=open()
  const pending=current.ask('¿Qué me recomiendas para hoy?',[],()=>live)
  await ready
  live=false
  release({intent:'search',query:'Luz'})
  assert.equal(await pending,undefined)
  assert.deepEqual([pages,writes],[[],[]])
})

test('Similar titles keep the rated card without searching the button label',async()=>{
  const {open,calls,pages}=fixture()
  const seed=anime('Lluvia: North//South!',['Misterio'])
  const {brain}=open()
  const pick=await brain.ask('Algo como '+seed.title,[],()=>true,()=>{},seed)
  assert.equal(pick.plan.intent,'similar')
  assert.equal(pick.plan.query,seed.title)
  assert.deepEqual(titles(pick),[east.title])
  assert.ok(pages.every(row=>!row.params.q))
  assert.deepEqual(calls,[])
})
test('Favorite genre questions do not trigger comparisons',async()=>{
  const {open}=fixture()
  const {ask}=open({genres:['Acción'],likes:[east]})
  const turn=await ask('¿Cuál es mi género favorito?',turns([west]))
  assert.equal(turn.plan.intent,'taste')
  assert.match(turn.answer,/acción/i)
  assert.match(turn.answer,/Bruma/)
  assert.doesNotMatch(turn.answer,/Luz/)
})
test('Specific queries skip inference and store only view criteria',async()=>{
  const {open,calls}=fixture()
  const {ask}=open({genres:['Aventura'],avoidGenres:['Terror'],preferredFormat:'movie'})
  for(const msg of ['Busca Bruma','Algo como Luz','¿Qué tengo en mi lista?','Continuar','Una película de aventura sin terror','¿Qué está en tendencia?']){
    assert.equal(NekoCurator.needsModel(msg),false,msg)
  }
  const prefs=await ask('Analiza mis gustos')
  assert.equal(prefs.layout,'taste')
  assert.ok(prefs.criteria.genres.includes('Aventura'))
  const short=await ask('Una película de aventura sin terror de menos de 120 minutos')
  assert.equal(short.layout,'time')
  assert.deepEqual(titles(short),[river.title])
  assert.equal(calls.length,0)
  assert.equal(NekoCurator.needsModel('Me siento triste y quiero una película'),true)
  const restored=open({conversation:[prefs,short]}).state.conversation
  assert.deepEqual(restored[0].criteria,prefs.criteria)
  assert.equal(restored[1].layout,'time')
})
test('Comparisons retain alternatives and reject invented titles',async()=>{
  for(const [reply,chosen,ai] of [['Vería Luz.',1,true],['Empezaría por Piratas.',0,false]]){
    const {open,calls}=fixture({model:()=>({intent:'chat',reply})})
    const result=await open().ask('¿Cuál de estas opciones me recomiendas?',turns([east,west,privateRows[0]]))
    assert.deepEqual(titles(result),[east.title,west.title])
    assert.equal(result.ai,ai)
    assert.equal(result.layout,'compare')
    assert.equal(result.selected,chosen)
    assert.doesNotMatch(result.answer,/Piratas|Privado/)
    assert.equal(calls.length,1)
    const saved=open({conversation:[result]}).state.conversation[0]
    assert.equal(saved.layout,'compare')
    assert.equal(saved.selected,chosen)
  }
})
test('Known runtimes compare locally without model calls',async()=>{
  const {open,calls}=fixture()
  const brief=anime('Faro',['Aventura'],{type:'Película',runtime:'20 min'})
  const opts=turns([river,brief,east])
  const {ask}=open()
  const general=await ask('Compara estas opciones',opts)
  assert.equal(general.selected,0)
  assert.match(general.answer,/Faro.*20 min/)
  const quick=await ask('¿Cuál de estas dura menos?',opts)
  assert.equal(quick.selected,1)
  assert.match(quick.answer,/Faro.*20 min/)
  assert.equal(calls.length,0)
})
test('Rest requests respect profile exclusions',async()=>{
  const {open}=fixture({model:()=>({intent:'recommend',genres:['Acción']})})
  const q='Quiero algo para desconectar después de un día largo'
  assert.equal(titles(await open().ask(q))[0],'Luz')
  assert.ok(!titles(await open({avoidGenres:['Comedia']}).ask(q)).includes('Luz'))
})
test('Accidentally pasted keys stop before search, inference or restoration',async()=>{
  const {open,calls,pages}=fixture()
  for(const text of ['sk-'+'x'.repeat(45),'sk-ant-'+'y'.repeat(40),'NEKO_ANTHROPIC_API_KEY=prueba']){
    const question='Busca '+text
    const {state,ask}=open({conversation:[{question,answer:'No'}]})
    assert.deepEqual(state.conversation,[])
    assert.equal(await ask(question),undefined)
  }
  assert.deepEqual([calls,pages],[[],[]])
})
test('Genre comparisons prioritize explicit requests over inference',async()=>{
  const {open}=fixture({model:()=>({intent:'chat',genres:['Misterio'],reply:'Vería Bruma.'})})
  const compare=await open().ask('¿Cuál de estas es comedia?',turns([east,west]))
  assert.equal(compare.selected,1)
  assert.match(compare.answer,/Luz/)
})
test('Unverifiable comparisons declare no winner',async()=>{
  const {open}=fixture({model:()=>({intent:'recommend',genres:['Terror']})})
  const {ask}=open()
  const filtered=await ask('¿Cuál de estas puedo ver sin terror?',turns([lost,river]))
  assert.equal(filtered.selected,1)
  for(const q of ['¿Cuál de estas es de terror?','¿Cuál de estas dura menos?']){
    const turn=await ask(q,turns([east,west]))
    assert.equal(turn.unmatched,true)
    assert.equal(turn.items.length,2)
    assert.equal(open({conversation:[turn]}).state.conversation[0].unmatched,true)
  }
})

test('Mika opens with three personalized questions without fetching pages or calling a model',()=>{
  const seed=anime('Días de lluvia',['Comedia'])
  const {open,calls,pages,requests}=fixture()
  const a=open({likes:[...privateRows,seed],preferredFormat:'movie',genres:['Drama']})
  const b=open({history:[{...seed,completed:true}],saved:[seed],learning:false,preferredFormat:'series',genres:['Aventura']})
  const first=a.brain.examples()
  assert.equal(first.length,3)
  assert.equal(first[0],'Algo como «Días de lluvia»')
  assert.equal(first[1],'Una película de drama')
  assert.equal(NekoTaste.plan(first[0]).query,seed.title)
  assert.doesNotMatch(first.join(' '),/Privado/)
  const second=b.brain.examples()
  assert.equal(second.length,3)
  assert.equal(second[0],'Una serie de aventura')
  assert.doesNotMatch(second.join(' '),/Días de lluvia|Privado/)
  assert.deepEqual([calls,pages,requests],[[],[],[]])
})
test('Home and For You share a verified starting point and respond to preference edits',async t=>{
  const rows=[...privateRows,lost,anime('Montaña',['Aventura']),anime('Costa',['Aventura']),
    anime('Bosque',['Aventura']),anime('Desierto',['Aventura']),anime('Futura',['Aventura'],{year:3000})]
  const before=globalThis.NekoStarters
  t.after(()=>{globalThis.NekoStarters=before})
  globalThis.NekoStarters={rows:()=>rows}
  const {open,pages,calls,requests}=fixture({home:[west]})
  const {brain,state,ask}=open({genres:['Aventura'],avoidGenres:['Terror']})
  const first=brain.top()
  assert.equal(first.length,4)
  assert.ok(first.every(row=>row.recommendationReason.includes('aventura')&&!row.number))
  const reply=await ask('Recomiéndame algo según mis gustos')
  assert.deepEqual(titles(reply),first.map(x=>x.title))
  for(const phrase of ['Para mí','Recomiéndame algo para mí','Sugiereme algo para mi','Algo para mí']){
    assert.equal(NekoCurator.needsModel(phrase),false,phrase)
    assert.deepEqual(titles(await ask(phrase)),first.map(x=>x.title),phrase)
  }
  assert.match(reply.answer,/Montaña/)
  assert.deepEqual([pages,calls,requests],[[],[],[]])
  state.genres=['Comedia']
  assert.deepEqual(brain.top().map(x=>x.title),['Luz'])
  state.dislikes=[west]
  assert.deepEqual(brain.top(),[])
  assert.deepEqual(titles(await ask('Busca Luz')),['Luz'])
})
test('Compatible trends resolve ties and stay offline when disabled',()=>{
  let reads=0
  const fresh=anime('Tarde',['Comedia'],{trendRank:1,number:'384'})
  const radar={decorate:x=>x,trends:()=>{reads++;return [fresh,{...lost,trendRank:2}]}}
  const {open}=fixture({home:[west],radar})
  const {brain,state}=open({genres:['Comedia'],ratingsOnline:true})
  assert.deepEqual(brain.top().map(x=>x.title),['Tarde','Luz'])
  assert.equal(brain.top()[0].number,'')
  assert.match(brain.top()[0].recommendationReason,/tendencia en AniList/)
  assert.ok(brain.examples().some(text=>text.includes('tendencia')))
  const before=reads
  state.ratingsOnline=false
  assert.deepEqual(brain.top().map(x=>x.title),['Luz'])
  assert.ok(brain.examples().every(text=>!text.includes('tendencia')))
  assert.equal(reads,before)
})
test('Supplemental picks fill sparse genres and related titles without affecting name searches',async t=>{
  const before=globalThis.NekoStarters
  t.after(()=>{globalThis.NekoStarters=before})
  const seed=anime('Castillo',['Misterio'],{studio:'Piedra'})
  const mystery=anime('Ruinas',['Misterio'])
  globalThis.NekoStarters={rows:()=>[seed,mystery,river,lost,...privateRows]}
  const {open}=fixture({home:[east,west]})
  const {ask}=open({assistantAI:false,avoidGenres:['Terror']})
  assert.deepEqual(titles(await ask('Una película de aventuras')),['Río'])
  assert.deepEqual(titles(await ask('Algo como Castillo')),['Bruma','Ruinas'])
  assert.deepEqual(titles(await ask('Busca Castillo')),[])
  assert.deepEqual(titles(await ask('Mi lista')),[])
})
test('Completing favorites with learning off preserves list and history',async()=>{
  const {open}=fixture()
  const saved={...east,genres:[]},liked={...east,genres:[]},watched={...east,genres:[],completed:true}
  const {state,brain}=open({learning:false,saved:[saved],likes:[liked],history:[watched]})
  await brain.enrich(()=>true)
  assert.deepEqual(state.likes[0].genres,['Misterio'])
  assert.deepEqual([saved.genres,watched.genres],[[],[]])
})

test('The summary uses an isolated draft and matches Home after saving',async()=>{
  const liked=anime('Invierno',['Comedia','Drama','Deportes','Romance'],{themes:['Amistad','Superación']})
  const romance=anime('Cartas',['Romance','Comedia'],{themes:['Amistad']})
  const sports=anime('Pista',['Deportes'],{themes:['Superación']})
  const offTopic=anime('Otro lugar',['Comedia','Drama'],{themes:['Amistad']})
  const horror=anime('Mal sueño',['Romance','Terror'])
  const fixtureHome=[east,liked,romance,sports,offTopic,horror]
  const {open,pages,calls,writes,requests}=fixture({home:fixtureHome})
  const {brain,state,ask}=open({genres:['Misterio'],assistantAI:false})
  const draft={genres:['Deportes','Romance'],likes:[liked],preferredFormat:'series',avoidGenres:['Terror']}
  const snapshot=structuredClone([state,draft])
  const projected=brain.top(draft)
  assert.deepEqual(new Set(projected.map(x=>x.title)),new Set(['Cartas','Pista']))
  assert.ok(projected.every(x=>/romance|deportes/i.test(x.recommendationReason)&&!/Amistad|Superación/i.test(x.recommendationReason)))
  assert.deepEqual(brain.top().map(x=>x.title),['Bruma'])
  assert.deepEqual(snapshot,[state,draft])
  assert.deepEqual([pages,calls,writes,requests],[[],[],[],[]])
  Object.assign(state,draft)
  assert.deepEqual(brain.top(),projected)
  assert.deepEqual(titles(await ask('Recomiéndame algo según mis gustos')),projected.map(x=>x.title))
  assert.deepEqual(titles(await ask('Busca Mal sueño')),['Mal sueño'])
})
test('Initial cards complete missing favorite data offline',async t=>{
  const before=globalThis.NekoStarters
  t.after(()=>{globalThis.NekoStarters=before})
  globalThis.NekoStarters={rows:()=>[east]}
  const {open,requests}=fixture({home:[]})
  const {brain,state}=open({likes:[{...east,genres:[]}]})
  await brain.enrich(()=>true)
  assert.deepEqual(requests,[])
  assert.deepEqual(state.likes[0].genres,['Misterio'])
})
test('Refreshing For You retains genres and allows new families',async()=>{
  const originals=Array.from({length:8},(_,i)=>anime('Rincón '+(i+20),['Romance']))
  const sequel=anime('Rincón 20 2nd Season',['Romance'])
  const {open,pages,calls}=fixture({home:[west,...originals,sequel]})
  const {ask}=open({genres:['Romance']})
  const first=await ask('Recomiéndame algo según mis gustos')
  const second=await ask('¿Más opciones?',[first])
  assert.equal(first.items.length,4)
  assert.equal(second.items.length,4)
  assert.deepEqual(new Set([...titles(first),...titles(second)]),new Set(originals.map(x=>x.title)))
  assert.deepEqual([pages,calls],[[],[]])
})

const focusSecond=async input=>input.mode==='route'?{route:'focus',refs:[1]}:
  {layout:'focus',proof:[{field:'genres',value:'Comedia'}]}

test('Plot questions use the requested edition synopsis without affinity reasons',async()=>{
  const remote=[{...west,source:'otro',year:2012,summary:'Otra adaptación.'},
    {...west,source:'otro',summary:'Una comediante pierde su libreto. Al final gana el premio.'}]
  const {open,pages}=fixture({direct:focusSecond,remote})
  const result=await open({genres:['Comedia']}).ask('¿De qué va la segunda?',turns([east,west]))
  assert.match(result.answer,/Luz.*comediante pierde su libreto/)
  assert.doesNotMatch(result.answer,/interés|adaptación|premio/)
  assert.deepEqual(pages.map(p=>p.params),[{q:west.title}])
})

test('A local synopsis avoids another search',async()=>{
  const {open,pages}=fixture({direct:focusSecond,home:[{...west,summary:'Un paseo por la ciudad.'}],series:()=>null})
  const result=await open().ask('Dame más detalles sobre la segunda',turns([east,west]))
  assert.match(result.answer,/paseo por la ciudad/)
  assert.equal(pages.length,0)
})

test('Plot summaries reject mismatched editions and private data',async()=>{
  const remote=[{...west,year:2020,summary:'El estreno anterior.'},
    {...west,type:'Película',summary:'Un largometraje.'},
    {...west,summary:'Escribe a contacto@example.org.'},{...west,hidden:true,summary:'Referencia oculta.'}]
  const {open}=fixture({direct:focusSecond,remote})
  const result=await open().ask('¿De qué trata la segunda?',turns([east,west]))
  assert.match(result.answer,/sinopsis verificada de «Luz»/)
  assert.doesNotMatch(result.answer,/anterior|largometraje|@|oculta/)
})

test('Profile switches discard pending synopsis responses',async()=>{
  const {open}=fixture({direct:focusSecond})
  let current=true
  globalThis.Catalog.list=async()=>{current=false;return {items:[{...west,summary:'Se pierde en el metro.'}]}}
  const result=await open().ask('¿De qué va la segunda?',turns([east,west]),()=>current)
  assert.equal(result,undefined)
})
