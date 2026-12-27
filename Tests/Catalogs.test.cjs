const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/platforms.js')
require('../Resources/crunchy.js')
require('../Resources/channels.js')
const series=(source,total=3,changes={})=>({
  source,title:'Serie',slug:'serie',year:'2024',type:'TV',total,
  entries:Array.from({length:total},(_,i)=>({number:String(i+1)})),...changes
})
const a=series('jk'),b=series('av',4),c=series('tio',5)
const adapter=show=>({
  list:async()=>({items:[show],page:1,pages:1}),
  series:async()=>show,
  episodes:async()=>({items:show.entries.map(ep=>({...show,...ep})),pages:1,total:show.total})
})
globalThis.JKCatalog=adapter(a)
globalThis.AVCatalog=adapter(b)
globalThis.TioCatalog=adapter(c)
globalThis.HLCatalog=adapter(series('hl'))
globalThis.HTCatalog=adapter(series('ht'))
require('../Resources/catalog.js')
test('Las seis fuentes conservan el ámbito y separan catálogos de adultos',async()=>{
  assert.equal(Catalog.adapters.size,6)
  const rows=await Catalog.list({q:'Serie'})
  assert.deepEqual(rows.items.map(row=>row.source),['jk','hl'])
  for(const key of ['av','tio','ht','hl','jk'])assert.equal((await Catalog.list({},key)).items[0].source,key)
})
test('La deduplicación respeta formatos, años, números y temporadas',()=>{
  const season=series('tio',3,{title:'Serie Season 2'})
  for(const other of [season,{...c,year:'2020'},{...c,type:'OVA'}])assert.equal(Catalog.matches(a,other),false)
  assert.equal(Catalog.merge([[{...a,number:'1'}],[{...b,number:'2'},{...c,number:'1'}]],true).length,2)
  assert.equal(Catalog.matches({...a,title:'Serie (TV)'},b),true)
})
test('Solo se ofrece el capítulo siguiente cuando la numeración es continua y coincide la edición',()=>{
  assert.equal(Catalog.nextRelease(a,[b,c]).number,'4')
  for(const other of [c,{...b,year:'2021'},{...b,entries:[{number:'3'}]},series('ht',4)])assert.equal(Catalog.nextRelease(a,[other]),null)
})
test('La recuperación exige capítulo coincidente y recuentos compatibles',async()=>{
  const rows=await Catalog.backups({...a,number:'2'})
  assert.deepEqual(rows.map(row=>[row.source,row.number]),[['av','2']])
  assert.deepEqual(await Catalog.backups({...a,number:'20'}),[])
  assert.deepEqual(await Catalog.backups({...a,source:'hl',number:'2'}),[])
})
test('Los canales conservan idioma y dirección para cada episodio',async()=>{
  const ids=new Set()
  for(const row of ChannelCatalog.rows){
    for(const [language,videos] of Object.entries(row.tracks)){
      assert.equal(videos.length,row.total)
      videos.forEach((id,i)=>{
        assert.match(id,/^[a-z0-9_-]{11}$/i)
        ids.add(id)
        assert.equal(ChannelCatalog.video(row.slug,i+1,language),'https://www.youtube.com/watch?v='+id)
      })
    }
    if(row.full)ids.add(row.all.split('?v=')[1])
    assert.equal(ChannelCatalog.video(row.slug,row.total+1),'')
  }
  assert.equal(ids.size,73)
  assert.equal((await Catalog.list({q:'Pokemon Evolutions'},'yt')).items[0].total,8)
})
test('Una ficha de YouTube vuelve a aparecer sin duplicar una edición integrada',()=>{
  const media={title:{romaji:'Serie'},id:707,format:'TV',externalLinks:[{type:'STREAMING',url:'https://www.youtube.com/watch?v=80npsOIuT5U'}]}
  assert.equal(NekoCrunch.outside([media],[])[0].service,'YouTube')
  assert.equal(NekoCrunch.outside([media],[a]).length,0)
  assert.equal(NekoCrunch.outside([{...media,isAdult:true}],[]).length,0)
})
