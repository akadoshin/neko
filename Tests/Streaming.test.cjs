const assert=require('node:assert/strict')
const test=require('node:test')
require('../Resources/routing.js')
require('../Resources/platforms.js')
const {book,attempt,key,ahead}=globalThis.NekoRouting
const {match,unique,providers}=globalThis.NekoPlatforms
const sample=(height,load=2,wait=0,fail=false)=>({at:Date.now(),height,load,play:55,wait,fail})
const a={key:key('jk',1,'A')},b={key:key('jk',1,'B')}
test('Conserva el orden original si no hay muestras',()=>{
  assert.deepEqual(book().order([b,a]),[b,a])
})
test('La resolución y la estabilidad tienen pesos diferentes',()=>{
  const meter=book()
  meter.record(a.key,sample(1080,8))
  meter.record(b.key,sample(720,1))
  assert.equal(meter.order([b,a])[0],a)
  meter.priority='smooth'
  assert.equal(meter.order([a,b])[0],b)
})
test('Un fallo reciente o cortes prolongados ceden el paso a una ruta estable',()=>{
  for(const bad of [sample(1080,2,45),sample(1080,2,0,true)]){
    const meter=book()
    meter.record(a.key,bad)
    meter.record(b.key,sample(720))
    assert.equal(meter.order([a,b])[0],b)
  }
})
test('Separa idiomas y fuentes, descarta medidas corruptas y caduca las antiguas',()=>{
  const meter=book()
  meter.record(a.key,sample(720))
  meter.record(b.key,{...sample(720),at:Date.now()-8*86400000})
  meter.record(b.key,{...sample(720),play:NaN})
  assert.equal(meter.read(b.key),null)
  assert.equal(meter.read(key('hl',1,'A')),null)
  assert.equal(meter.read(key('jk',2,'A')),null)
})
test('Guarda como máximo seis muestras por ruta y permite restablecerlas',()=>{
  let snapshot
  const meter=book({},settings=>{snapshot=settings})
  for(let i=0;i<12;i++)meter.record(a.key,sample(1080))
  assert.equal(snapshot.samples[a.key].length,6)
  assert.equal(book(snapshot).read(a.key).height,1080)
  meter.clear()
  assert.deepEqual(snapshot.samples,{})
})
test('Una espera inicial, una pausa y un salto manual no cuentan como cortes',()=>{
  let t=0
  const m=attempt(()=>t)
  m.waiting()
  t=4200;m.play();t=7200;m.pause()
  t=15000;m.play();t=17000;m.seek();m.waiting()
  t=22000;m.play();t=24500;m.waiting();t=24580;m.play()
  t=26000;m.waiting();t=28000;m.play()
  const r=m.sample({videoHeight:1080})
  assert.equal(m.cuts,1)
  assert.equal(r.load,4.2)
  assert.equal(r.wait,2)
  assert.equal(r.height,1080)
})
test('La espera continuada no reinicia el reloj al repetirse waiting',()=>{
  let t=0
  const m=attempt(()=>t)
  m.play();t=2500;m.waiting();t=6000;m.waiting();t=16000
  assert.equal(m.delay,13.5)
  assert.equal(m.cuts,1)
})
test('Solo mide el tramo de búfer que contiene el instante de reproducción',()=>{
  const media={currentTime:12,buffered:{length:2,start:i=>[5,40][i],end:i=>[15,75][i]}}
  assert.equal(ahead(media),3)
  media.currentTime=24
  assert.equal(ahead(media),0)
})
const entry={id:100,title:{romaji:'Serie',english:'Example'},format:'TV',seasonYear:2024,isAdult:false,
  externalLinks:[{type:'STREAMING',url:'https://www.crunchyroll.com/series/ABCDE1234/example'}],
  streamingEpisodes:[{title:'Episode 3 - Test',url:'https://www.crunchyroll.com/watch/ABCDE1111/test'}]}
test('Unifica alias y evita confundir temporadas, ediciones y películas',()=>{
  const main={source:'jk',title:'Example',type:'Serie',year:2024}
  assert.equal(match(main,[entry]),entry)
  assert.equal(match({...main,year:2016},[entry]),null)
  assert.equal(match({...main,type:'Película'},[entry]),null)
  assert.equal(match({...main,title:'Example 2nd Season'},[entry]),null)
  assert.equal(match({...main,source:'hl'},[entry]),null)
  assert.equal(match(main,[entry,{...entry,id:101}]),null)
  assert.equal(unique([entry,entry],[main]).length,0)
  assert.equal(unique([entry,entry],[]).length,1)
})
test('Prioriza episodios exactos y descarta enlaces ajenos a las plataformas',()=>{
  const extended={...entry,externalLinks:entry.externalLinks.concat(
    ['https://example.com/series/ABCDE1234','https://www.netflix.com.evil.example/title/12345','https://netflix.com:8080/title/12345','https://www.netflix.com/login'].map(url=>({type:'STREAMING',url})))}
  assert.equal(providers(extended,3).length,1)
  assert.equal(providers(extended,3)[0].number,'3')
  assert.equal(providers(extended,4)[0].number,'')
  assert.deepEqual(providers({...entry,isAdult:true}),[])
})
test('Comparte la carga de la ficha y de episodios, separa páginas y vuelve a intentar tras un fallo',async()=>{
  let fetches=0,pages=0
  globalThis.JKCatalog={
    series:async slug=>{
      if(++fetches===1)throw Error('Sin red')
      return {source:'jk',id:'10',slug}
    },
    episodes:async()=>++pages
  }
  require('../Resources/catalog.js')
  await assert.rejects(Catalog.series('serie'))
  const [first,copy]=await Promise.all([Catalog.series('serie'),Catalog.series('serie')])
  assert.equal(first,copy)
  assert.equal(fetches,2)
  await Promise.all([Catalog.episodes(first),Catalog.episodes(copy),Catalog.episodes(copy,2)])
  assert.equal(pages,2)
  Catalog.reset()
  await Catalog.series('serie')
  assert.equal(fetches,3)
})

test('Las preferencias antiguas migran y las elecciones nuevas se guardan',()=>{
  assert.equal(book({priority:'quality'}).priority,'auto')
  assert.equal(book({priority:'smooth'}).priority,'smooth')
  let saved
  const routes=book({},data=>{saved=data})
  routes.priority='quality'
  assert.equal(book(saved).priority,'quality')
  routes.priority='auto'
  assert.equal(book(saved).priority,'auto')
})
test('Una página ajena nunca reemplaza al reproductor de Neko aunque anuncie más resolución',()=>{
  const routes=book(),local={...a,native:true},external={...b,native:false}
  routes.record(a.key,sample(720))
  routes.record(b.key,sample(2160))
  for(const mode of ['auto','quality','smooth']){
    routes.priority=mode
    assert.deepEqual(routes.automatic([external,local]),[local])
    assert.deepEqual(routes.automatic([external]),[])
    assert.equal(routes.replacement([external,local],new Set([a.key]),false),undefined)
  }
})
test('Sin historial de JK se prueba la opción de alta resolución y se descarta si falla',()=>{
  const routes=book()
  const one={native:true,key:key('jk',1,'Tengu')},two={native:true,key:key('jk',1,'Desu')}
  assert.equal(routes.automatic([one,two])[0],two)
  assert.equal(routes.read(two.key),null)
  routes.record(two.key,sample(0,1,0,true))
  assert.equal(routes.automatic([one,two])[0],one)
  assert.equal(routes.replacement([one,two],new Set([two.key]),true),undefined)
  routes.record(one.key,sample(720,2))
  assert.equal(routes.replacement([one,two],new Set([two.key]),true),one)
})
test('Recuerda la resolución por serie solo en memoria y la borra junto a las mediciones',()=>{
  let data
  const routes=book({},snapshot=>{data=snapshot})
  const reg=[{...a,native:true,series:'actual'},{...b,native:true,series:'actual'}]
  routes.record(a.key,sample(1080),'actual')
  routes.record(b.key,sample(720),'actual')
  for(let i=0;i<4;i++)routes.record(a.key,sample(384),'otra')
  assert.equal(routes.automatic(reg)[0].key,a.key)
  assert.equal(JSON.stringify(data).includes('actual'),false)
  assert.equal(book(data).automatic(reg)[0].key,b.key)
  routes.clear()
  routes.record(a.key,sample(384))
  routes.record(b.key,sample(720))
  assert.equal(routes.automatic(reg)[0].key,b.key)
})
test('La búsqueda por alias exige la misma edición y episodios de Neko, sin sustituir títulos existentes',async()=>{
  const show={title:'Serie',year:2024,type:'Serie',source:'jk',slug:'serie'}
  const api={list:async({q},source)=>{
    assert.equal(q,'Serie')
    assert.equal(source,'jk')
    return {items:[show,show,{...show,source:'hl',slug:'otro'}]}
  },series:async()=>show,episodes:async()=>({items:[{...show,number:'1'}]})}
  const find=(existing,stub=api)=>NekoPlatforms.inCatalog([entry,entry],existing,'Example',stub)
  assert.deepEqual(await find([]),[{...show,platformMatch:entry}])
  assert.deepEqual(await find([show]),[])
  assert.deepEqual(await find([],{...api,episodes:async()=>({items:[]})}),[])
  assert.deepEqual(await find([],{...api,series:async()=>({...show,year:2019})}),[])
  assert.deepEqual(await find([],{...api,list:async()=>({items:[{...show,source:'official'}]})}),[])
  await assert.rejects(find([],{...api,episodes:async()=>{throw Error('Sin conexión')}}))
  await assert.rejects(find([],{...api,series:async()=>{throw Error('Sin conexión')}}))
})


const vm = require('node:vm')
const loadSource = name => require('node:fs').readFileSync(require.resolve('../Resources/'+name+'.js'),'utf8')

test('El catálogo elimina repetidos y distingue fuentes y episodios con el mismo nombre',async()=>{
  const adapter=source=>{
    const entry={source,slug:'obra',title:'Obra'}
    return {
      home:async()=>({
        featured:[entry,entry],recent:[entry,entry],top:[entry,entry],
        latest:[1,1,2].map(number=>({...entry,number:String(number)}))
      }),
      list:async()=>({items:[entry,entry],pages:1,page:1})
    }
  }
  const scope={JKCatalog:adapter('jk'),HLCatalog:adapter('hl'),setTimeout,clearTimeout}
  vm.runInNewContext(loadSource('catalog'),scope)
  const home=await scope.Catalog.home()
  assert.equal(home.featured.length,2)
  assert.equal(home.recent.length,2)
  assert.equal(home.top.length,1)
  assert.deepEqual(Array.from(home.latest,it=>it.source+it.number),['jk1','jk2','hl1','hl2'])
  assert.equal((await scope.Catalog.list({q:'Obra'})).items.length,2)
})
test('Una fuente vacía no inicia la cuenta atrás para ocultar otra que sigue buscando',async()=>{
  const delays=[]
  const scope={JKCatalog:{list:async()=>({page:1,pages:1,items:[]})},
    HLCatalog:{list:async()=>{await new Promise(resolve=>setImmediate(resolve));return {page:1,pages:1,items:[{slug:'obra',source:'hl'}]}}},
    setTimeout(fn,ms){delays.push(ms);return setTimeout(fn,ms)},clearTimeout}
  vm.runInNewContext(loadSource('catalog'),scope)
  const result=await scope.Catalog.list({q:'Obra'})
  assert.equal(result.items.length,1)
  assert.ok(!delays.includes(2600))
})
test('Un error antes de los metadatos se comunica al reproductor y uno ajeno se ignora',()=>{
  const source=loadSource('remote')
  const probe=status=>{
    const events=[],bindings={}
    const frame={postMessage:m=>events.push(m.type)}
    class LocalVideo{
      constructor(error){
        Object.assign(this,{duration:NaN,currentTime:0,paused:true,readyState:0,error,isConnected:true})
      }
    }
    const v=new LocalVideo(status===1?{code:3}:null)
    const document={addEventListener:(type,fn)=>bindings[type]=fn,querySelector:()=>v}
    const context={window:{},document,top:frame,parent:frame,performance:{now:()=>1000},
      location:{protocol:'https:',hostname:'movie.test'},nekoHosts:['movie.test'],HTMLVideoElement:LocalVideo,
      setInterval:()=>0,addEventListener:(type,fn)=>bindings[type]=fn}
    vm.runInNewContext(source,context)
    bindings.message({source:frame,origin:status===3?'https://example.invalid':'https://jkanime.net',
      data:{channel:'neko/control',type:'hello',token:'123'}})
    if(status>1){v.error={code:2};bindings.error({target:v})}
    return events
  }
  assert.deepEqual([0,1,2,3].map(probe),[['connected'],['connected','error'],['connected','error'],[]])
})


require('../Resources/colombia.js')
require('../Resources/crunchy.js')
const cr=globalThis.NekoCrunch
const originalNaruto={source:'jk',slug:'naruto',title:'Naruto',year:'2002',type:'Serie'}
test('La selección colombiana se limita a las doce ediciones documentadas con enlace oficial y fuente de temporada',t=>{
  const data=globalThis.nekoSeriesCO
  t.mock.method(Date,'now',()=>Date.parse('2026-12-27T05:00:00Z'))
  assert.equal(new Set(data.map(row=>row.slug)).size,12)
  for(const row of data){
    assert.equal(row.season,1)
    assert.ok(row.sourceURL.startsWith('https://www.justwatch.com/co/serie/')&&row.sourceURL.endsWith('/temporada-1'))
    assert.equal(cr.checkedURL(row.url),row.url)
  }
  assert.equal(cr.picks('CO').length,12)
  assert.equal(cr.picks('MX').length,0)
  assert.equal(cr.lookup(originalNaruto,'CO').direct,true)
  assert.equal(cr.lookup(originalNaruto,'MX').direct,false)
  assert.equal(cr.lookup(originalNaruto,'MX').url,cr.lookup(originalNaruto,'CO').url)
  assert.equal(cr.lookup({...originalNaruto,source:'hl'},'CO'),null)
  for(const row of [{year:'2012'},{title:'Naruto 2nd Season'},{type:'Película'},{title:'Boruto'}]){
    assert.equal(cr.lookup({...originalNaruto,...row},'CO'),null)
  }
})
test('Una oferta antigua deja de tener prioridad y mantiene el enlace de la serie',t=>{
  t.mock.method(Date,'now',()=>Date.parse('2027-09-01T12:00:00Z'))
  const info=cr.lookup(originalNaruto,'CO')
  assert.ok(info.url)
  assert.equal(info.direct,false)
  assert.equal(cr.picks('CO').length,0)
})
test('La prioridad nunca elimina resultados, respeta la coincidencia exacta y deja los externos al final',t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-27T12:00:00Z'))
  const exact={title:'Naru',source:'jk',slug:'naru'}
  const another={...exact,source:'hl'}
  const external={title:'Naru',source:'official',slug:'anilist-5'}
  const rows=[external,exact,another,originalNaruto]
  assert.deepEqual(cr.priority(rows,'CO'),[originalNaruto,exact,another,external])
  assert.deepEqual(cr.priority(rows,'CO','Naru'),[exact,another,originalNaruto,external])
  assert.equal(rows[0],external)
})
test('Una consulta inglesa recupera la edición local una sola vez',()=>{
  assert.equal(cr.aliases('Solo Leveling',[])[0]?.slug,'ore-dake-level-up-na-ken')
  assert.equal(cr.aliases('My Hero Academia',[{source:'jk',slug:'boku-no-hero-academia'}]).length,0)
  assert.equal(cr.aliases('My Hero Academia Final Season',[]).length,0)
})
test('La numeración alternativa de My Hero Academia no duplica temporadas ni confunde títulos con números',()=>{
  for(const n of [2,3,4]){
    const show={source:'jk',type:'Serie',title:'Boku no Hero Academia '+n+'th Season',slug:'boku-'+n,year:2015+n}
    const media={...entry,title:{romaji:'Boku no Hero Academia '+n,english:'My Hero Academia Season '+n},seasonYear:2015+n}
    assert.equal(cr.candidate(show,[media]),media)
    assert.deepEqual(cr.outside([media],[show]),[])
    assert.equal(cr.candidate({...show,title:'Boku no Hero Academia 7th Season'},[media]),null)
  }
  assert.equal(cr.candidate({source:'jk',title:'Mob Psycho 100th Season'},[{...entry,title:'Mob Psycho 100'}]),null)
})
test('Un especial con numeración editorial no se añade como externo si ya se encontró la edición en Neko',()=>{
  const local={source:'jk',type:'Serie',title:'Boku no Hero Academia: More',year:2026}
  const special={...entry,title:{romaji:'Boku no Hero Academia No. 170+1: More'},format:'SPECIAL',seasonYear:2026}
  assert.deepEqual(cr.outside([special],[local]),[])
  assert.equal(cr.outside([special],[{...local,year:2022}]).length,1)
})
test('Las tarjetas externas permiten únicamente direcciones de serie o película de Crunchyroll',()=>{
  for(const dir of ['https://www.crunchyroll.com/login','https://crunchyroll.com/account','https://example.com/series/ABCDEF',
    'https://www.crunchyroll.com/watch/GXABC1234/episode','https://crunchyroll.com/redirect','https://crunchyroll.com.evil.test/serie',
    'https://www.crunchyroll.com/series/GXABC1234/test?callback=other','https://www.crunchyroll.com/series/GXABC1234/%2e%2e']){
    assert.equal(cr.checkedURL(dir),'')
  }
  assert.equal(cr.checkedURL('https://www.crunchyroll.com/naruto-shippuden'),'https://www.crunchyroll.com/naruto-shippuden')
  assert.equal(cr.outside([{...entry,isAdult:true}],[]).length,0)
  assert.equal(cr.outside([{...entry,externalLinks:[]}],[]).length,0)
})
test('La consulta de disponibilidad pide la temporada real, descarta partes dudosas y excluye otras fuentes',()=>{
  const input={source:'jk',slug:'serie-3',title:'Serie 3rd Season',year:2020,type:'Serie'}
  assert.deepEqual(cr.request(input,null,'CO'),{title:'Serie',aliases:[],year:2020,format:'TV',season:3,region:'CO'})
  assert.equal(cr.request({...input,source:'hl'},null,'CO'),null)
  assert.equal(cr.request({...input,title:'Serie Part 2'},null,'CO'),null)
  assert.equal(cr.request({...input,type:'Película'},null,'CO'),null)
  assert.equal(cr.request({...input,year:''},null,'CO'),null)
})
test('Una página de episodios vacía retira la sugerencia temporal, conserva el acceso y caduca',t=>{
  let now=Date.parse('2026-12-27T12:00:00Z')
  t.mock.method(Date,'now',()=>now)
  cr.noteEpisodes(originalNaruto,{items:[],total:0,pages:1})
  assert.equal(cr.picks('CO').some(s=>s.slug==='naruto'),false)
  assert.equal(cr.priority([originalNaruto],'CO')[0],originalNaruto)
  now+=151000
  assert.equal(cr.picks('CO').some(s=>s.slug==='naruto'),true)
})


const makeGuard=()=>{
  const guard=NekoRouting.prefetchGuard()
  return (left,ahead,extra={})=>guard.update({left,ahead,ready:true,speed:1,...extra})
}

test('El presupuesto depende del búfer, del final cubierto y de los cortes',()=>{
  for(const [left,ahead,cuts,result] of [
    [46,46,0,'idle'],[42,31,0,'links'],[41,2,0,'idle'],[38,8,0,'links'],
    [38,12,0,'video'],[38,12,1,'links'],[38,18,1,'video'],[38,30,2,'links'],
    [38,38,8,'video'],[6,.1,0,'idle'],[3,3,4,'video'],[.4,0,0,'idle']
  ])assert.equal(makeGuard()(left,ahead,{cuts}).action,result)
})
test('El ritmo de descarga se estima sobre varios segundos y distingue las ráfagas',()=>{
  const warm=makeGuard()
  assert.equal(warm(36,14).action,'video')
  for(const [left,ahead] of [[35,13],[34,12],[33,11],[32,15],[31,14],[30,13]]){
    assert.deepEqual(warm(left,ahead),{action:'video',release:false})
  }
  const drop=makeGuard()
  assert.equal(drop(36,14).action,'video')
  assert.deepEqual(drop(32,10),{action:'links',release:true})
  assert.deepEqual(drop(28,16),{action:'links',release:false})
  assert.deepEqual(drop(14,14),{action:'video',release:false})
})
test('Si no hay datos fiables se libera una sola vez y se espera al final cubierto',()=>{
  for(const event of [{ahead:NaN},{ahead:0},{ready:false},{ahead:6}]){
    const step=makeGuard()
    assert.equal(step(31,18).action,'video')
    assert.equal(step(30,18,event).release,true)
    assert.equal(step(29,18,event).release,false)
    assert.equal(step(24,18).action,'links')
    assert.equal(step(10,10).action,'video')
  }
})
test('Las esperas completadas caducan y una pausa o salto no acelera el cambio de ruta',()=>{
  let now=0
  const m=attempt(()=>now)
  m.play()
  const stall=ms=>{m.waiting();now+=ms;m.play()}
  stall(500);stall(1900)
  assert.equal(m.repeated,false)
  m.waiting();now+=3500;m.pause();m.play()
  assert.equal(m.repeated,false)
  stall(1550)
  assert.equal(m.repeated,true)
  now+=60001
  assert.equal(m.repeated,false)
  stall(1600);stall(1650)
  assert.equal(m.repeated,true)
  m.seek()
  assert.equal(m.repeated,false)
})
