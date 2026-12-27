const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
require('../Resources/taste.js')
require('../Resources/platforms.js')

// Isolated miniature index. The first two editions share vocabulary but
// differ in format, year and synopsis. Other entries establish relative rarity.
const scripts=['story-search','story-match'].map(name=>fs.readFileSync(path.join(__dirname,'../Resources',name+'.js'),'utf8'))
const rows=[
  [41,'Estuario',2007,'series',['navigation','northern lights']],
  [57,'Estuario',2018,'movie',['navigation','desert']],
  [63,'Faro',2018,'series',['lighthouse']],
  ...Array.from({length:63},(_,i)=>[100+i,'Archivo '+i,2018,'series',['archive']])
]
const plots=[
  [41,'sailing sailors lost compass compass'],
  [57,'sailing travelers sandstorm'],
  [63,'compass signal storm']
]
function engine(extra={}){
  const context=vm.createContext({NekoTaste,NekoPlatforms,NekoStoryTags:()=>rows,NekoStoryTerms:()=>plots,...extra})
  for(const code of scripts)vm.runInContext(code,context)
  return {...context.NekoStories,...context.NekoStorySearch}
}
const live=()=>true
const query={plot:'Lost sailors and their compass',keywords:'navigation'}
const message='Un grupo de marineros pierde la brújula durante la tormenta'
const routing={status:'ok',intent:'identify',guessStatus:'ok'}
const reason='Las pistas describen a un grupo de marineros que se pierde.'
const send=value=>async()=>JSON.stringify(value)
const brief=()=>({hits:[],suggestions:[],dense:[],docs:new Map(),format:'any',year:0})
const docs=()=>{
  const {doc}=engine()
  return [41,57].map(id=>({doc:doc(id)}))
}
const request=overrides=>({text:message,short:docs(),live,routing,call:send({id:'1',reason}),...overrides})
const ids=list=>Array.from(list,row=>row.id)
const selected=list=>Array.from(list,row=>row.doc.id)

test('Lazy local search reuses results and skips projections on invalid input',()=>{
  let reads=0
  const {search,doc}=engine({NekoStoryTags:()=>{reads++;return rows}})
  for(const input of [undefined,{},null,{plot:'',keywords:''},{plot:[],keywords:''},{plot:'sailors',keywords:3},
                     {plot:'sailors',keywords:'https://example.invalid'}, {plot:'sailors contacto@example.org',keywords:''}]){
    assert.equal(search(input,'any',0).length,0)
  }
  assert.equal(reads,0)
  assert.ok(search(query,'any',0).length)
  assert.ok(doc(41))
  assert.equal(doc(404),undefined)
  search(query,'series',0)
  assert.equal(reads,1)
})

test('Missing projections return no data',()=>{
  const {doc,search}=engine({NekoStoryTags:undefined,NekoStoryTerms:undefined})
  assert.equal(search(query,'any',0).length,0)
  assert.equal(doc(41),undefined)
})

test('Repeated words do not multiply matches and order stays stable',()=>{
  const {search}=engine()
  const once=search(query,'any',0)
  const repeated=search({...query,plot:query.plot+' LOST compass COMPASS'},'any',0)
  assert.ok(once.length>1)
  assert.deepEqual(ids(once),ids(repeated))
  assert.deepEqual(Array.from(once,x=>x.count),Array.from(repeated,x=>x.count))
  assert.ok(repeated.every(x=>Number.isFinite(x.weight)&&x.count===new Set(x.words).size))
  assert.ok(once.every((x,i)=>!i||x.weight<=once[i-1].weight))
  assert.equal(search({plot:'the archive and their archive',keywords:''},'any',0).length,0)
})

test('Year and format apply to edition vocabulary and tags',()=>{
  const {search}=engine()
  const shared={plot:'sailing',keywords:'navigation'}
  assert.deepEqual(new Set(ids(search(shared,'any',0))),new Set([41,57]))
  assert.deepEqual(ids(search(shared,'movie',0)),[57])
  assert.deepEqual(ids(search(shared,'any',2007)),[41])
  assert.equal(search(shared,'series',2018).length,0)
  assert.equal(search(shared,'movie',2007).length,0)
  assert.deepEqual(ids(search({plot:'unknown',keywords:'LÍGHTHOUSE'},'any',0)),[63])
})

test('Editions retain evidence with at most one vote per route',()=>{
  const {shortlist,search}=engine()
  const english=search(query,'any',0).filter(r=>r.id===41)
  const hit={id:41,value:6},proposal={id:41},semantic={id:41,score:.5}
  const single=shortlist({...brief(),hits:[hit],suggestions:[[proposal]],dense:[semantic],english})
  const duplicate=shortlist({...brief(),hits:[hit,hit],suggestions:[[proposal],[proposal]],dense:[semantic,semantic],english:[...english,...english]})
  assert.deepEqual(selected(duplicate),[41])
  assert.ok(Number.isFinite(single[0].score))
  assert.equal(duplicate[0].score,single[0].score)
  assert.equal(duplicate[0].hit,hit)
  assert.equal(duplicate[0].translation,english[0])
  assert.ok(['english','semantic','proposal','terms'].every(k=>duplicate[0][k]>0))
})

test('Shortlisting preserves minority sources within the model candidate limit',()=>{
  const {shortlist}=engine()
  const hits=rows.slice(3).map(([id])=>({id,value:30}))
  const short=shortlist({...brief(),hits,suggestions:[[{id:41}]],dense:[{id:57}],english:[{id:63,weight:1}]})
  assert.ok(short.length>0&&short.length<=8)
  const set=new Set(selected(short))
  assert.equal(set.size,short.length)
  for(const id of [41,57,63])assert.ok(set.has(id))
  assert.ok(short.some(row=>row.terms))
})

test('Model suggestions cannot invent editions or alter year and format',()=>{
  const {shortlist}=engine()
  const candidates=[{id:41},{id:57},{id:404}]
  const input={...brief(),suggestions:[candidates],dense:candidates,format:'series',year:2007}
  assert.deepEqual(selected(shortlist(input)),[41])
  assert.equal(shortlist({...input,format:'movie'}).length,0)
  assert.equal(shortlist({...brief(),suggestions:[[{id:404}]]}).length,0)
})

test('Vector queries reject nonpositive weights and invalid references',async()=>{
  const {neighbors}=engine()
  const bad=[null,{id:'41',score:.6},{id:41,score:null},{id:1.5,score:.1},{id:1,score:0},{id:4,score:-1},{id:0,score:.5},{id:-7,score:.7}]
  const output=await neighbors(message,send({neighbors:[...bad,{id:41,score:.7}]}),live)
  assert.deepEqual(ids(output.spanish),[41])
  assert.equal((await neighbors(message,async()=>'{',live)).length,0)
})

test('Expansion uses the description alone and distinguishes rejection from no results',async()=>{
  const {expand}=engine()
  let request
  const results=await expand(message,'series',2007,async(channel,input)=>{
    request={channel,...JSON.parse(input)}
    return JSON.stringify(query)
  },live)
  assert.deepEqual(ids(results),[41])
  assert.equal(request.channel,'companion')
  assert.equal(request.mode,'expandPlot')
  assert.equal(request.message,message)
  assert.deepEqual([request.previous,request.tastes,request.genres,request.options],['',[],[],[]])
  assert.equal(await expand(message,'any',0,send({status:'declined'}),live),null)
  assert.equal((await expand(message,'any',0,send({plot:[],keywords:[]}),live)).length,0)
})

test('Judging selects by position without preferences or prior messages',async()=>{
  const {judge}=engine()
  const short=docs()
  let received
  const verdict=await judge(request({short,call:async(channel,payload)=>{
    received={channel,...JSON.parse(payload)}
    return JSON.stringify({id:'2',reason:' '+reason+' '})
  }}))
  assert.equal(received.channel,'companion')
  assert.equal(received.mode,'verifyPlot')
  assert.equal(received.message,message)
  assert.deepEqual([received.previous,received.options,received.tastes,received.genres],['',[],[],[]])
  assert.equal(received.evidence.length,short.length)
  assert.ok(received.evidence.every((v,i)=>v.includes(String(short[i].doc.year))&&v.length<=480))
  assert.equal(verdict.selected,short[1])
  assert.equal(verdict.reason,reason)
})

test('Matching IDs cannot transfer tags across editions',async()=>{
  const {judge}=engine()
  const [item]=docs()
  for(const delta of [{year:2016},{title:'Otra narración'}]){
    const short=[{doc:{...item.doc,...delta}}]
    let evidence
    await judge(request({short,call:async(_,payload)=>{evidence=JSON.parse(payload).evidence;return '{"id":"none"}'}}))
    assert.equal(evidence.length,1)
    assert.ok(item.doc.tags.every(tag=>!evidence[0].includes(tag)))
  }
})

test('Abstention and invalid replies never select the first suggestion',async()=>{
  const {judge}=engine()
  const abstention=await judge(request({call:send({id:'none'})}))
  assert.equal(abstention.uncertain,true)
  assert.equal(abstention.selected,undefined)
  for(const id of [null,undefined,'0','-1','3','9','01','1.0','primera',[1],true]){
    assert.equal(await judge(request({call:send({id,reason})})),undefined,String(id))
  }
  assert.equal(await judge(request({call:async()=>'{'})),undefined)
  assert.equal(await judge(request({call:async()=>{throw Error('model unavailable')}})),undefined)
})

test('Unsafe explanations are rejected even for valid candidates',async()=>{
  const {judge}=engine()
  for(const line of [null,'corta','x'.repeat(251),reason+'\nCódigo',reason+' <script>',reason+' https://example.invalid',reason+' correo: yo@example.org',reason+' 100% seguro']){
    const verdict=await judge(request({call:send({id:'1',reason:line})}))
    assert.ok(verdict.selected)
    assert.equal(verdict.reason,'')
  }
})

test('Verification requires permission, candidates and a valid intent',async()=>{
  const {judge}=engine()
  let calls=0
  const call=async()=>{calls++;return '{}'}
  for(const override of [{live:()=>false},{routing:undefined},{routing:{...routing,status:'declined'}},
    {routing:{...routing,guessStatus:'declined'}},{routing:{...routing,intent:'recommend'}},
    {short:[]},{short:[{doc:{...docs()[0].doc,title:'consulta@example.org'}}]}]){
    assert.equal(await judge(request({...override,call})),undefined)
  }
  assert.equal(calls,0)
})

test('Private text stops before model or index access',async()=>{
  const {judge,expand,neighbors,search}=engine()
  let calls=0
  const call=async()=>{calls++;return '{}'}
  for(const text of ['correo ejemplo@example.org','sailors sk-'+'x'.repeat(40),'sailors https://example.invalid']){
    await judge(request({text,call}))
    assert.equal(calls,0,'Judge sent private text')
    await expand(text,'any',0,call,live)
    assert.equal(calls,0,'expand sent private text')
    await neighbors(text,call,live)
    assert.equal(calls,0,'neighbors sent private text')
    assert.equal(search({plot:text,keywords:'sailors'},'any',0).length,0)
    assert.equal(search({plot:'sailors',keywords:text},'any',0).length,0)
  }
  assert.equal(calls,0)
})

test('Profile changes discard late output at each stage',async()=>{
  const {judge,expand,neighbors}=engine()
  let valid=true
  const run=result=>async()=>{valid=false;return JSON.stringify(result)}
  const active=()=>valid
  assert.equal((await neighbors(message,run({neighbors:[{id:41,score:.7}]}),active)).length,0)
  valid=true
  assert.equal((await expand(message,'any',0,run(query),active)).length,0)
  valid=true
  assert.equal(await judge(request({live:active,call:run({id:'1',reason})})),undefined)
})

test('Canceled queries trigger no further searches or requests',async()=>{
  const {expand,neighbors,judge}=engine()
  let calls=0
  const call=async()=>{calls++;return '{}'}
  const inactive=()=>false
  assert.equal((await expand(message,'any',0,call,inactive)).length,0)
  assert.equal((await neighbors(message,call,inactive)).length,0)
  assert.equal(await judge(request({call,live:inactive})),undefined)
  assert.equal(calls,0)
})

test('Verify character names against details and reject unsupported characters',async()=>{
  const {describe,explanation}=engine()
  const selection={doc:{...docs()[0].doc,slug:'estuario',words:['maria','marineros','norte','estrellas','brujula','guiaban']},sources:3}
  const reason='¿Recuerdas a María y a los marineros que se guiaban por las estrellas?'
  const input={text:message,selection,live,call:send({reason})}
  assert.equal(await describe(input),reason)
  assert.equal(explanation(selection,reason.replace('María','Susana'),message),'')
  assert.equal(explanation(selection,reason.replace('guiaban','transformaban'),message),'')
  assert.equal(explanation(selection,'Un grupo de marineros pierde la brújula.',message),'')
  assert.equal(await describe({...input,call:send({reason:'consulta@ejemplo.org'})}),'')
  assert.equal(await describe({...input,call:send({status:'declined'})}),'')
  assert.equal(await describe({...input,selection:{doc:{...selection.doc,slug:null},sources:2}}),'')
})

test('Multilingual similarity requires separate validation and cannot stand in for title data',async()=>{
  const {neighbors,pick}=engine()
  const scores=await neighbors(message,send({neighbors:[{id:41,score:.8}],multilingual:[{id:63,score:.7},{id:-1,score:1}]}),live)
  assert.deepEqual(ids(scores.spanish),[41])
  assert.deepEqual(ids(scores.cross),[63])
  const [only]=docs()
  assert.equal(pick({short:[{...only,cross:1,sources:1}],text:message}),undefined)
})

test('Sequel comparisons preserve the specific edition',()=>{
  const {pick}=engine()
  const original={doc:{title:'Estuario',year:2001},hit:{hits:2}}
  const sequel={doc:{title:'Estuario 2',year:2005},agreement:true}
  const short=[sequel,original]
  assert.equal(pick({short,text:message}),original)
  assert.equal(pick({short,text:'recuerdo la segunda temporada'}),sequel)
  assert.equal(pick({short,text:message,year:2005}),sequel)
  assert.equal(pick({short:[{...sequel,doc:{title:'Estuario azul',year:2009}},original],text:message}).doc.year,2009)
})

test('Scene search excludes private data',()=>{
  for(const text of ['mi correo es ...','un correo personal','mi correo de acceso','un correo de prueba a nombre@ejemplo.org','un correo con la contraseña'])assert.ok(NekoTaste.privateMessage(text))
  assert.equal(NekoTaste.privateMessage('¿Qué serie era la de un correo misterioso que viajaba al pasado?'),false)
})

test('Supplemental editions require identity, format and references and cannot displace verified editions',()=>{
  const card={title:'Estuario boreal',year:2004,id:1000057,idMal:57,anilist:150,kind:'series',type:'TV',sources:5,
    aliases:['Arctic Estuary'],episodes:12,minutes:22,tags:['sailing'],words:'navigation map'}
  const {withEditions,doc}=engine({NekoStorySupplement:()=>[card,{...card,id:120},{...card,id:1000134,idMal:134,sources:1}]})
  assert.equal(doc(1000134),undefined)
  assert.equal(doc(card.id).title,card.title)
  assert.deepEqual(ids(withEditions([],card.title)),[card.id])
  assert.equal(withEditions([],card.aliases[0],'series')[0].totalMinutes,264)
  assert.equal(withEditions([],'Estuario').length,0)
  assert.equal(withEditions([],card.title,'movie').length,0)
  const existing=[{...card,exact:true,id:7788}]
  assert.equal(withEditions(existing,card.title),existing)
  const alias=[{title:'Mar del norte',id:7400,idMal:480,anilist:101,exact:false,sources:5}]
  assert.equal(withEditions(alias,'Arctic Estuary','series'),alias)
  assert.equal(withEditions([],card.aliases[0],'series')[0].exact,false)
  assert.equal(withEditions(alias,card.title,'series')[0].exact,true)
  assert.equal(withEditions([{...alias[0],sources:1}],card.aliases[0],'series')[0].id,card.id)
})
test('Movie and mood clues stay independent of genre exclusions',()=>{
  require('../Resources/mika.js')
  const plot='Tres amigos sin trabajo encuentran un mapa, ¿qué peli era?'
  assert.equal(NekoTaste.identificationFormat(plot),'movie')
  const mood='Tengo ganas de ver algo divertido'
  assert.equal(NekoMika.ambiguous(mood,NekoTaste.plan(mood),{}),false)
})
test('Long descriptions require sufficient textual support for confirmation',()=>{
  const {pick}=engine()
  const row={...docs()[0],sources:1,english:1,score:.24,translation:{count:3,weight:18}}
  assert.equal(pick({short:[row],verdict:{selected:row},size:12,text:message}),undefined)
})

