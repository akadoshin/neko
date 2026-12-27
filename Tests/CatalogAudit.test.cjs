const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
require('../Resources/platforms.js')
require('../Resources/colombia.js')
require('../Resources/crunchy.js')
require('../Resources/ratings.js')

const source=key=>fs.readFileSync(require.resolve('../Resources/'+key+'.js'),'utf8')
const context=adapters=>{
  const box={NekoPlatforms,setTimeout,clearTimeout,URL,URLSearchParams,...adapters}
  vm.runInNewContext(source('catalog'),box)
  return box.Catalog
}
const row=(source='jk',field={})=>({source,title:'Río',type:'Serie',slug:source+'-rio',year:'2024',...field})
const item={id:404,idMal:101,format:'TV',title:{romaji:'Río',english:'River'},seasonYear:2024,
  externalLinks:[{type:'STREAMING',url:'https://www.crunchyroll.com/series/ABCDE1234/river'}]}
const adapter=(show,playable=true)=>({
  list:async()=>({items:[show],page:1,pages:1}),
  series:async()=>show,episodes:async()=>({items:playable?[{...show,number:'1'}]:[],pages:1,total:playable?1:0})
})
test('Los alias de otra temporada o parte del mismo año no cuentan como la primera entrega',()=>{
  for(const suffix of [' T2',' Season 2',' 2nd Season',' Temporada 2',' Parte 2',' Cour 2']){
    const other={...item,title:{romaji:'Río'+suffix},synonyms:['Río']}
    assert.equal(NekoPlatforms.match(row(),[other]),null,suffix)
    assert.equal(NekoPlatforms.unique([other],[row()]).length,1,suffix)
    assert.equal(NekoCrunch.candidate(row(),[other]),null,suffix)
    assert.equal(NekoRatings.identify(row(),[other]),null,suffix)
  }
  assert.equal(NekoPlatforms.match(row('tio',{title:'Río T2'}),[{...item,title:{romaji:'Río Temporada 2'}}])?.id,404)
  assert.equal(NekoPlatforms.match(row(),[{...item,format:'TV_SHORT'}]),null)
})
test('La protección de marcadores privados se mantiene en plataformas, disponibilidad, valoraciones y catálogo',async()=>{
  const api=context({})
  for(const change of [{adult:true},{isAdult:true},{genres:['Hentai']},{genres:['+18']},{source:'ht'},{source:'hl'}]){
    const privateItem={...item,...change}
    assert.equal(NekoCrunch.link(privateItem),'')
    assert.equal(NekoCrunch.request(row('jk',change),null,'CO'),null)
    assert.equal(NekoPlatforms.match(row('jk',change),[item]),null)
    assert.equal(NekoRatings.identify({...row('jk',change),idMal:101},[item]),null)
    assert.equal(NekoRatings.identify({...row(),idMal:101},[privateItem]),null)
    assert.deepEqual(NekoPlatforms.providers(privateItem),[])
    assert.equal(api.merge([[row('jk',change)],[row('av')]]).length,2)
  }
})
test('La unificación conserva géneros y sinopsis conocidos, sin arrastrar IDs, pistas ni votos de otra edición',()=>{
  const api=context({})
  const base=Object.freeze(row('jk',{poster:'portada',episodes:24,genres:[]}))
  const other=row('av',{summary:'Un viaje de aventuras.',genres:['Aventura'],duration:'24 min',id:'84',rating:{score:9},tracks:{},episodeId:'54',poster:'ajena'})
  const [merged]=api.merge([[base],[other]])
  assert.equal(merged.duration,'24 min')
  assert.equal(merged.summary,other.summary)
  assert.deepEqual(merged.genres,other.genres)
  assert.equal(merged.poster,base.poster)
  assert.equal(merged.slug,base.slug)
  assert.deepEqual(base.genres,[])
  for(const key of ['rating','tracks','episodeId','id'])assert.equal(merged[key],undefined)
  assert.equal(api.merge([[base],[{...other,year:''}]])[0].summary,undefined)
  assert.equal(api.merge([[{...base,type:'Película',total:3}],[{...other,type:'Película',total:1}]])[0].duration,undefined)
})
test('Los ID incompatibles prevalecen sobre nombres idénticos, también al restaurar listas',async()=>{
  const base=row('jk',{idMal:101}),other=row('av',{idMal:102})
  assert.equal(NekoPlatforms.match(other,[item]),null)
  const api=context({JKCatalog:adapter(base),AVCatalog:{list:async({p})=>({page:p,pages:2,items:p===1?[]:[other]})}})
  assert.equal(api.merge([[base],[other]]).length,2)
  const stream=api.feed()
  assert.equal((await stream.next()).items[0].slug,base.slug)
  const cursor=stream.snapshot()
  stream.close()
  const continued=api.feed({},'all',JSON.parse(JSON.stringify(cursor)))
  assert.equal((await continued.next()).items[0].slug,other.slug)
})
test('La ampliación consulta las fuentes generales y recupera el vídeo aunque la primera ficha esté vacía',async()=>{
  let blocked=0
  const a=row(),b=row('av')
  const api=context({JKCatalog:adapter(a,false),AVCatalog:adapter(b),HLCatalog:{list(){blocked++}}})
  const expanded=await NekoPlatforms.inCatalog([item],[],'River',api)
  assert.deepEqual(expanded.map(r=>r.slug),[b.slug])
  const [saved]=NekoCrunch.outside([item],[])
  const restored=await NekoPlatforms.inCatalog([saved],[],'',api)
  assert.deepEqual(restored.map(r=>r.slug),[b.slug])
  assert.equal(blocked,0)
})
test('Varias copias confirmadas permiten volver a Neko y las homónimas dudosas no migran marcadores',async()=>{
  const [saved]=NekoCrunch.outside([item],[])
  for(const [other,expected] of [[row('av'),1],[row('av',{year:''}),0]]){
    const api=context({JKCatalog:adapter(row()),AVCatalog:adapter(other)})
    assert.equal((await NekoPlatforms.inCatalog([saved],[],'',api)).length,expected)
  }
})
test('Cambiar de sesión durante una búsqueda de ediciones bloquea las peticiones posteriores',async()=>{
  let release,calls=0
  const show=row('jk',{entries:[],total:0})
  const api=context({JKCatalog:adapter(show),AVCatalog:{list:()=>new Promise(resolve=>{release=resolve}),series(){calls++}}})
  const pending=api.editions(show)
  await new Promise(resolve=>setImmediate(resolve))
  api.reset()
  release({page:1,pages:1,items:[row('av')]})
  await pending
  assert.equal(calls,0)
})
test('La portada descartada no deja nombres guardados al cambiar de perfil',async()=>{
  let release
  const api=context({AVCatalog:{home:()=>new Promise(resolve=>{release=resolve})}})
  const pending=api.home()
  await new Promise(resolve=>setImmediate(resolve))
  api.reset()
  release({recent:[row('av')]})
  await assert.rejects(pending)
  assert.equal(api.alternatives(row()).length,0)
})
test('AnimeAV1 y HentaiLA reutilizan una única lectura de ficha al paginar y la invalidan en reset',async()=>{
  const raw={slug:'rio',id:6,title:'Río',mature:true,synopsis:'Adultos que trabajan en la oficina.',
    episodes:Array.from({length:18},(_,i)=>({id:i+1,number:i+1}))}
  const payload='type:"data",data:{media:'+JSON.stringify(raw)+'}'
  let reads=0
  const load=async()=>{reads++;return payload}
  const box=vm.createContext({getExtraText:load,getHLText:load,NekoPlatforms,setTimeout,clearTimeout})
  for(const file of ['hl','extra','catalog'])vm.runInContext(source(file),box)
  for(const source of ['av','hl']){
    reads=0
    const api=box.Catalog,show=await api.series('rio',source)
    if(source==='av')assert.equal(show.isAdult,true)
    assert.equal((await api.episodes(show,1)).items.length,16)
    assert.equal((await api.episodes(show,2)).items.length,2)
    await assert.rejects(api.episodes({...show,id:'55'}))
    assert.equal(reads,1)
    api.reset()
    await api.series('rio',source)
    assert.equal(reads,2)
  }
})
test('La selección CO se mantiene en una edición alternativa verificada y respeta región, año y formato',t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-27T05:00:00Z'))
  for(const source of ['av','tio']){
    const known=row(source,{title:'Solo Leveling',type:'TV',year:'2024'})
    assert.equal(NekoCrunch.lookup(known,'CO')?.direct,true)
    assert.equal(NekoCrunch.lookup(known,'ES')?.direct,false)
    assert.deepEqual(NekoCrunch.aliases('Solo Leveling',[known]),[])
    for(const change of [{year:''},{year:'2022'},{type:'OVA'},{type:''},{title:'Solo Leveling T2'},{isAdult:true}]){
      assert.equal(NekoCrunch.lookup({...known,...change},'CO'),null)
    }
  }
})
test('Una ficha sin año no puede ocultar dos adaptaciones de años distintos en cargas posteriores',async()=>{
  const undated=row('jk',{year:''})
  const pages=(source,pages)=>({list:async({p})=>({page:p,pages:pages.length,items:pages[p-1]})})
  const api=context({JKCatalog:adapter(undated),
    AVCatalog:pages('av',[[],[row('av',{year:'2001'})]]),
    TioCatalog:pages('tio',[[],[],[row('tio',{year:'2025'})]])})
  const feed=api.feed()
  assert.equal((await feed.next()).items[0].slug,undated.slug)
  assert.equal((await feed.next()).items[0].year,'2025')
})
test('La búsqueda por título original conserva la edición correcta y descarta otras partes',()=>{
  const api=context({})
  const base=row('jk',{originalTitle:'River'})
  assert.ok(api.matches(base,row('tio',{title:'River'})))
  assert.equal(api.matches(base,row('av',{title:'River Cour 2'})),false)
  assert.equal(api.matches(base,row('av',{title:'River',year:'2025'})),false)
})
