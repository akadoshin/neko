const test=require('node:test')
const assert=require('node:assert/strict')
for(const f of ['platforms','ratings','taste','radar','curator'])require('../Resources/'+f+'.js')
const T=NekoTaste,R=NekoRadar
const item=(slug,opts={})=>({slug,title:slug,year:2022,type:'Serie',source:'jk',genres:['Acción'],...opts})
const a=item('Brisa'),b=item('Hielo'),film=item('Cine',{type:'Película'})
const entry={id:45,idMal:678,title:'Brisa',format:'TV',year:2022,score:85,votes:54,genres:['Fantasy'],tags:['Time Travel']}
const feed=(options={})=>({fetchedAt:Date.now()/1000,stale:false,items:[entry],...options})
const state=(options={})=>({ratingsOnline:true,learning:true,remember:true,saved:[],genres:[],likes:[],dislikes:[],history:[],...options})
test('Solo una ficha compatible recibe datos del índice y se conservan los géneros propios',()=>{
  const list=R.index(feed())
  const match=R.choose(a,list)
  assert.equal(match.id,45)
  const r=R.merge(a,match,true)
  assert.equal(r.trendRank,1)
  assert.deepEqual(r.genres,['Acción','Fantasía'])
  assert.deepEqual(r.themes,['Viajes en el tiempo'])
  assert.equal(r.reception.score,8.5)
  for(const row of [{...a,year:2024},{...a,type:'Película'},{...a,idMal:123},{...a,source:'ht'},{...a,source:'hl'},{...a,isAdult:true},{...a,title:'Brisa 2nd Season'}]){
    assert.equal(R.choose(row,list),null)
  }
  assert.equal(R.choose(a,[...list,{...list[0],id:46,idMal:679}]),null)
  assert.deepEqual(R.index(feed({fetchedAt:Date.now()/1000-86401})),[])
  assert.deepEqual(R.index(feed({items:[{...entry,isAdult:true}]})),[])
})
test('El índice se comparte dentro de la pantalla y solo envía un comando fijo',async()=>{
  const s=state(),sent=[]
  const radar=R.create({state:s,data:()=>({top:[a,b,a]}),update:()=>{},call:async(...args)=>{sent.push(args);return JSON.stringify(feed())}})
  await Promise.all([radar.load(),radar.load()])
  await radar.load()
  assert.deepEqual(sent,[['trends','read']])
  assert.deepEqual(radar.trends().map(x=>x.slug),['Brisa'])
  assert.equal(radar.decorate(a).reception.score,8.5)
  s.ratingsOnline=false
  radar.clear()
  await radar.load()
  assert.deepEqual(radar.trends(),[])
  assert.equal(radar.decorate(a).reception,undefined)
  assert.equal(sent.length,1)
})
test('Una copia vencida no aparece como tendencia y se ignora la actualización tardía',async()=>{
  const s=state(),calls=[]
  let resolve
  const delayed=new Promise(done=>{resolve=done})
  const radar=R.create({state:s,data:()=>({top:[a]}),update:()=>{},call:async(_,mode)=>{
    calls.push(mode)
    if(mode==='refresh')await delayed
    return JSON.stringify(feed({stale:mode==='read'}))
  }})
  const pending=radar.load()
  await new Promise(r=>setImmediate(r))
  assert.equal(radar.stale,true)
  assert.deepEqual(radar.trends(),[])
  assert.equal(radar.decorate(a).trendRank,undefined)
  radar.clear();resolve()
  await pending
  assert.deepEqual(radar.trends(),[])
  assert.deepEqual(calls,['read','refresh'])
})
test('La preferencia de formato inclina el orden y nunca impide una búsqueda explícita',()=>{
  const s=state({preferredFormat:'movie',avoidGenres:['Terror']})
  const horror=item('Umbral',{genres:['Terror']})
  assert.equal(T.rank([a,film,horror],s)[0].item,film)
  assert.equal(T.rank([horror],s).length,0)
  assert.equal(T.rank([horror],s,T.plan('Busca Umbral'))[0].item,horror)
  assert.equal(T.rank([horror],s,T.plan('Algo de terror')).length,1)
  assert.equal(T.rank([a,film],s,T.plan('Una serie'))[0].item,a)
})
test('No se infiere desinterés por un fallo, una salida breve o dejar un solo título',()=>{
  const epoch=Date.now()-3*86400000
  const part={seconds:101,duration:1350,number:'1'}
  const x={...a,...part},y={...b,...part}
  for(const row of [{...x,source:'hl'},{...x,seconds:42},{...x,seconds:1010},{...x,number:'2'},{...x,completed:true}]){
    assert.equal(T.registerExit(row,100,epoch),false)
  }
  assert.equal(T.registerExit(x,30,epoch),false)
  assert.equal(T.registerExit(x,78,epoch),true)
  assert.deepEqual(T.analyze(state({history:[x,x]})).cooled,[])
  T.registerExit(y,99)
  assert.deepEqual(T.analyze(state({history:[x,y]})).cooled,[])
  y.leftAt=epoch
  assert.deepEqual(T.analyze(state({history:[x,y]})).cooled,['Acción'])
  for(const opts of [{remember:false},{learning:false},{genres:['Acción']},{likes:[x]},{history:[x,{...y,leftAt:epoch-40*86400000}]},{history:[x,{...y,seconds:1200}]}]){
    assert.deepEqual(T.analyze(state({history:[x,y],...opts})).cooled,[])
  }
})
test('La recencia, los temas y la confianza de la nota pesan en la clasificación',()=>{
  const old={...a,seenAt:Date.now()-60*86400000,completed:true}
  const recent={...b,genres:['Drama'],seenAt:Date.now(),completed:true}
  const profile=T.analyze(state({history:[old,recent]}))
  assert.equal(profile.genres[0].name,'Drama')
  const option={...a,summary:'Un viaje en el tiempo cambia el destino.'}
  assert.deepEqual(T.rank([b,option],state(),{themes:['Viajes en el tiempo']}).map(r=>r.item),[option])
  const best={...b,reception:{score:9,votes:8000}}
  assert.equal(T.rank([a,best],state({genres:['Acción']}))[0].item,best)
  assert.equal(T.rank([a,best],state({genres:['Acción'],ratingsOnline:false}))[0].item,a)
})
test('Las reseñas no duplican la puntuación de AniList y el rango excluye referencias',()=>{
  const data={entry:{...entry,averageScore:85,reviews:{nodes:[90,40,70,95,300,'3'].map(score=>({score}))}}}
  const result=NekoRatings.summaries(a,data)
  assert.equal(result.used,1)
  assert.equal(result.average,8.5)
  assert.equal(result.panel.median,8)
  assert.equal(result.panel.count,4)
  assert.equal(NekoRatings.summaries({...a,source:'ht'},data).panel,null)
  assert.match(R.reception({...result,rows:[...result.rows,{reference:true,value:2}]}),/Una sola fuente/)
})
test('Una lectura se reutiliza y la IA nunca recibe perfil, historial, datos +18 ni preferencias',async()=>{
  const previous=globalThis.companionStatus
  globalThis.companionStatus='available'
  const s=state({assistantAI:true,likes:[b]})
  const calls=[]
  const radar=R.create({state:s,call:async(name,json)=>{
    const message=JSON.parse(json)
    calls.push(message)
    return JSON.stringify({themes:['Amistad','Desconocido'],line:'Historia de amistad.'})
  }})
  const card={...a,summary:'Una aventura emotiva de amistad sobre el poder de dos jóvenes para resolver grandes problemas.'}
  await radar.analyze({...card,source:'hl'})
  await radar.analyze(card)
  await radar.analyze(card)
  assert.deepEqual(radar.annotate(card).themes,['Amistad'])
  assert.equal(calls.length,1)
  assert.deepEqual(calls[0].tastes,[])
  assert.equal(calls[0].message,card.summary)
  s.assistantAI=false
  assert.equal(radar.annotate(card),null)
  globalThis.companionStatus=previous
})
test('El índice opcional exige año, formato y título exactos y omite ambigüedades',()=>{
  const note={provider:'openai',themes:['Cocina'],title:'Brisa',year:2022,type:'serie',line:'Una aventura.'}
  globalThis.nekoEditorial=[note]
  const s=state({assistantAI:true})
  const r=R.create({state:s})
  assert.equal(r.annotate(a).provider,'openai')
  for(const v of [b,{...a,type:'Película'},{...a,year:null},{...a,year:2021},{...a,source:'hl'}])assert.equal(r.annotate(v),null)
  globalThis.nekoEditorial.push({...note,provider:'anthropic'})
  assert.equal(R.create({state:s}).annotate(a),null)
  delete globalThis.nekoEditorial
})
