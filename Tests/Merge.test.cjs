const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
require('../Resources/platforms.js')

const code=fs.readFileSync(require.resolve('../Resources/catalog.js'),'utf8')
function sandbox(adapters={}){
  const names={jk:'JKCatalog',av:'AVCatalog',tio:'TioCatalog',yt:'ChannelCatalog',hl:'HLCatalog',ht:'HTCatalog'}
  const context={NekoPlatforms,setTimeout,clearTimeout}
  for(const [key,adapter] of Object.entries(adapters))context[names[key]]=adapter
  vm.runInNewContext(code,context)
  return context.Catalog
}
const show=(source,total=3,changes={})=>({
  source,slug:source+'-obra',title:'Isla de cristal',year:'2021',type:'TV',id:source+'-id',total,
  entries:Array.from({length:total},(_,i)=>({number:String(i+1),source,id:source+'-'+(i+1)})),
  ...changes
})
const fixture=(row,overrides={})=>({
  home:async()=>({recent:[row],featured:[],latest:[]}),
  list:async()=>({items:[row],page:1,pages:1}),
  series:async()=>row,
  ...overrides
})
const sources=rows=>Array.from(rows,row=>row.source)
const numbers=rows=>Array.from(rows,row=>row.number)

test('Títulos, aliases, idiomas, año y formato distinguen una serie de sus adaptaciones',()=>{
  const api=sandbox()
  const a=show('jk',3,{title:'Café × Sol 2nd Season (2021)',synonyms:['Kohi to Taiyou Season 2']})
  const b=show('av',3,{title:'Cafe x Sol Temporada 2 (Latino)',type:'Serie'})
  const c=show('tio',3,{title:'Kohi to Taiyou T2 [Sub Español]'})
  assert.ok(api.matches(a,b))
  assert.ok(api.matches(a,c))
  for(const changed of [{year:2020},{title:'Café × Sol'},{type:'OVA'},{title:'Café × Sol Season 2 Part 2'},
    {title:'Café × Sol Season 2 (2017)'},{title:'Café × Sol Season 2',source:'hl'}]){
    assert.equal(api.matches(a,{...b,...changed}),false)
  }
  assert.equal(api.merge([[a],[b],[c]]).length,1)
  assert.equal(api.merge([[c],[b],[a]]).length,1)
  assert.equal(api.merge([[{...a,type:''}],[b],[{...c,type:'OVA'}]]).length,2)
  assert.equal(api.merge([[{...a,number:'02'}],[{...b,number:'2'},{...b,number:'2.5'}]],true).length,2)
})
test('Una ficha sin año nunca mezcla dos versiones con años diferentes',()=>{
  const api=sandbox()
  const first=show('jk',3,{year:'1989'}),unknown=show('av',3,{year:''}),remake=show('tio')
  for(const order of [[first,unknown,remake],[unknown,remake,first],[first,remake,unknown]]){
    assert.equal(api.merge([order]).length,3)
  }
  assert.equal(api.matches({...first,title:'Órbita'},show('av',3,{year:'1989',title:'Orbita Latino'})),true)
})
test('Los canales se mezclan en la portada sin desplazar una edición completa ni duplicar la búsqueda',async()=>{
  const a=show('jk',12),b=show('yt',2,{title:'Crystal Island',synonyms:[a.title]})
  const other=show('yt',2,{title:'Otras islas',slug:'otra'})
  const api=sandbox({jk:fixture(a),yt:fixture(b,{rows:[b,other],home:()=>({recent:[b,other]})})})
  assert.deepEqual(sources(api.merge([[b],[a]])),['jk'])
  const home=await api.home()
  assert.deepEqual(Array.from(home.recent,row=>row.slug),[a.slug,other.slug])
  assert.equal(home.channels.length,0)
  assert.deepEqual(sources((await api.list({q:'Isla'})).items),['jk'])
  assert.equal(api.equivalent(a,b),false)
})
test('La equivalencia solo se registra tras verificar las fichas y se limpia al reiniciar',async()=>{
  const a=show('jk',10),b=show('av',12),c=show('tio',11)
  const api=sandbox({jk:fixture(a),av:fixture(b),tio:fixture(c)})
  await api.list({q:'Isla'})
  assert.equal(api.equivalent(a,b),false)
  const rows=await api.editions(a)
  assert.equal(api.equivalent({slug:a.slug},b),true)
  assert.equal(api.equivalent(b,{...a,year:1998}),false)
  const extras=api.additional(a,rows)
  assert.deepEqual(numbers(extras),['11','12'])
  assert.deepEqual(sources(extras),['av','av'])
  assert.equal(extras[0].slug,b.slug)
  assert.equal(extras[0].id,b.id)
  assert.equal(extras[0].episodeId,'av-11')
  assert.equal(extras[0].prev,'10')
  assert.equal(extras[0].next,'12')
  assert.equal(extras[1].next,'')
  api.reset()
  assert.equal(api.equivalent(a,b),false)
})
test('El relleno usa episodios reales y no duplica el número posterior a un hueco',()=>{
  const api=sandbox()
  const base=show('jk',3),full=show('av',4)
  const sparse={...base,total:2,entries:[base.entries[0],base.entries[2]]}
  assert.deepEqual(numbers(api.additional(sparse,[full])),['2','4'])
  assert.deepEqual(numbers(api.additional(base,[{...full,entries:full.entries.slice(0,3)}])),[])
  assert.deepEqual(numbers(api.additional(base,[{...full,year:''}])),[])
  assert.deepEqual(numbers(api.additional(base,[{...full,source:'hl'}])),[])
})
test('Se comprueba el episodio paginado y nunca se inventan números a partir del total anunciado',async()=>{
  const a=show('av',4),b=show('jk',99,{entries:undefined})
  const setup=wrong=>sandbox({av:fixture(a),jk:fixture(b,{
    episodes:async(row,p)=>({total:5,pages:3,items:[1,2,3,4,5].slice((p-1)*2,p*2)
      .map(n=>({number:String(wrong&&n===5?6:n),source:'jk',slug:b.slug,episodeId:'ep'+n,image:'thumb'+n}))})
  })})
  const api=setup(false)
  const extra=api.additional(a,await api.editions(a))
  assert.deepEqual(numbers(extra),['5'])
  assert.equal(extra[0].image,'thumb5')
  assert.equal(extra[0].episodeId,'ep5')
  assert.equal((await api.backups({...a,number:'4'}))[0].episodeId,'ep4')
  const broken=setup(true)
  assert.equal(broken.additional(a,await broken.editions(a)).length,0)
  assert.equal((await broken.backups({...a,number:'5'})).length,0)
})
test('Una ficha vacía puede recuperar los episodios verificados en otra edición',async()=>{
  const a=show('jk',12,{entries:undefined}),b=show('av',3)
  const api=sandbox({jk:fixture(a,{episodes:async()=>({items:[],total:0,pages:1})}),av:fixture(b)})
  assert.deepEqual(numbers(api.additional(a,await api.editions(a))),['1','2','3'])
})
test('Una edición larga solo solicita páginas necesarias y conserva todos los episodios adicionales',async()=>{
  const a=show('av',12),b=show('jk',24,{entries:undefined})
  const requested=[]
  let active=0,peak=0
  const api=sandbox({av:fixture(a),jk:fixture(b,{episodes:async(row,p)=>{
    requested.push(p)
    peak=Math.max(++active,peak)
    await new Promise(resolve=>setImmediate(resolve))
    active--
    return {pages:12,total:24,items:[p*2-1,p*2].map(n=>({slug:b.slug,source:'jk',number:String(n),episodeId:'e'+n}))}
  }})})
  const extras=api.additional(a,await api.editions(a))
  assert.deepEqual(numbers(extras),Array.from({length:12},(_,i)=>String(13+i)))
  assert.deepEqual(requested,[1,7,8,9,10,11,12])
  assert.equal(peak,2)
})
test('Un origen lento no bloquea el respaldo listo y se incorpora al llegar',async()=>{
  const a=show('jk'),b=show('av'),c=show('tio')
  let release
  const late=new Promise(resolve=>{release=resolve})
  const api=sandbox({jk:fixture(a),av:fixture(b),tio:fixture(c,{series:()=>late})})
  const events=[]
  const first=await api.backups({...a,number:'2'},rows=>events.push(sources(rows)))
  assert.deepEqual(sources(first),['av'])
  assert.deepEqual(events,[['av']])
  release(c)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(events,[['av'],['av','tio']])
})
test('El respaldo descarta números ambiguos, identificadores ajenos y temporadas incompatibles',async()=>{
  const a=show('jk'),b=show('av'),c=show('tio',3,{title:'Isla de cristal Season 2'})
  const api=sandbox({jk:fixture(a),av:fixture(b),tio:fixture(c)})
  for(const number of ['02','1.5','0','4',undefined]){
    assert.equal((await api.backups({...a,number})).length,0)
  }
  assert.equal((await api.backups({...a,number:'2',episodeId:'otro'})).length,0)
  assert.deepEqual(sources(await api.backups({...a,number:'2'})),['av'])
})
test('Un canal parcial queda al final y solo aporta episodios con video y pista',async()=>{
  const a=show('jk',12),b=show('av',12),videoURL='https://www.youtube.com/watch?v=aaaaaaaaaaa'
  const yt=show('yt',1,{tracks:{Latino:['aaaaaaaaaaa']}})
  const api=sandbox({jk:fixture(a),av:fixture(b),yt:fixture(yt,{rows:[yt],video:()=>videoURL})})
  const first=await api.backups({...a,number:'1'})
  assert.deepEqual(sources(first),['av','yt'])
  assert.equal(first[1].language,'Latino')
  assert.equal(first[1].videoURL,videoURL)
  assert.deepEqual(sources(await api.backups({...a,number:'2'})),['av'])
  assert.deepEqual(numbers(api.additional(yt,[a,b])),Array.from({length:11},(_,i)=>String(i+2)))
  const empty=show('jk',0)
  assert.equal(api.additional(empty,[yt])[0].videoURL,videoURL)
  assert.equal(api.additional(empty,[yt,b])[0].source,'av')
})
test('Las fuentes restringidas exigen IDs y un idioma común explícito, sin consultas a catálogos generales',async()=>{
  const a=show('hl'),b=show('ht')
  let requests=0
  const adapter=(row,lang,id)=>fixture(row,{episode:async(slug,number)=>({
    source:row.source,slug,number,id:row.id,episodeId:id||row.entries[Number(number)-1].id,
    embeds:{[lang]:[{server:'s',url:'https://example.test/video'}]}
  })})
  const check=(l,r,id)=>sandbox({hl:adapter(a,l),ht:adapter(b,r,id),jk:{list(){requests++}}}).backups({...a,number:'1'})
  assert.deepEqual(sources(await check('RAW','RAW')),['ht'])
  assert.equal((await check('RAW','RAW','ajeno')).length,0)
  assert.equal((await check('SUB','SUB')).length,0)
  assert.equal((await check('SUB_ES','EN')).length,0)
  assert.equal(requests,0)
})
test('Se comparte una petición simultánea sin guardar enlaces temporales ni errores',async()=>{
  let calls=0
  const api=sandbox({av:{episode:async()=>{
    if(++calls===1)throw Error('caducado')
    return {version:calls}
  }}})
  const load=()=>api.episode('serie','2','av')
  await assert.rejects(load())
  const [first,duplicate]=await Promise.all([load(),load()])
  assert.equal(duplicate,first)
  assert.equal(first.version,2)
  assert.equal((await load()).version,3)
})
test('Un reinicio descarta las coincidencias que llegan tarde',async()=>{
  const a=show('jk'),b=show('av')
  let release
  const api=sandbox({jk:fixture(a),av:fixture(b,{series:()=>new Promise(resolve=>{release=resolve})})})
  let called=false
  const loading=api.editions(a,()=>{called=true})
  await new Promise(resolve=>setImmediate(resolve))
  api.reset()
  release(b)
  assert.equal((await loading).length,0)
  assert.equal(called,false)
  assert.equal(api.equivalent(a,b),false)
})
