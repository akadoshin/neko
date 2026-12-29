const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
require('../Resources/platforms.js')

const script=name=>fs.readFileSync(require.resolve('../Resources/'+name+'.js'),'utf8')
function setup(overrides={},adapters=[]){
  const context=vm.createContext({NekoPlatforms,URL,setTimeout,clearTimeout,...overrides})
  for(const file of [...adapters,'catalog'])vm.runInContext(script(file),context)
  return context
}
const movie=(source='jk',total=1,changes={})=>({
  source,id:'39',slug:'luna',title:'Luna',year:'2024',type:'Película',total,
  entries:Array.from({length:total},(_,i)=>({source,number:String(i+1),id:'7'+i})),...changes
})
const fixture=show=>({
  series:async()=>show,
  list:async()=>({items:[show],page:1,pages:1})
})
test('An availability check refreshes the episode inventory without clearing other titles',async()=>{
  const requests=[],invalidated=[]
  const {Catalog}=setup({
    invalidateEpisodes:(source,row,page)=>invalidated.push([source,row.slug,page]),
    AVCatalog:{
      series:async slug=>{
        requests.push(slug)
        return {...movie('av',requests.length>2?1:0),slug}
      },
      episodes:async(show,page,load)=>{
        const current=await load(show.slug)
        return {items:current.entries,total:current.total,pages:1}
      }
    }
  })
  const first=await Catalog.series('luna','av')
  await Catalog.series('sol','av')
  assert.equal((await Catalog.episodes(first)).total,0)
  assert.equal((await Catalog.episodes(first,1,true)).total,1)
  assert.equal((await Catalog.episodes(first)).total,1)
  await Catalog.series('sol','av')
  assert.deepEqual(requests,['luna','sol','luna'])
  assert.deepEqual(invalidated,[['av','luna',1]])
})
test('Explicit format controls layout and verified inventory determines parts',()=>{
  const {presentation}=setup().Catalog
  for(const type of ['Película','Pelicula','FILM','Movie','películas','Largometraje']){
    assert.equal(presentation({type}),'film')
    assert.equal(presentation({type,total:0}),'film')
    assert.equal(presentation({type,total:'2'}),'parts')
    assert.equal(presentation({type,total:9},1),'film')
    assert.equal(presentation({type,total:1},2),'parts')
  }
  assert.equal(presentation({format:'MOVIE',episodes:2}),'parts')
  assert.equal(presentation({type:'Película',entries:[{},{}]}),'parts')
  assert.equal(presentation({type:'Película',number:'2'}),'parts')
  for(const type of ['OVA','Especial','Special','TV Special','Cortometraje','Short film']){
    assert.equal(presentation({type,total:1}),'single')
    assert.equal(presentation({type,total:1},0),'series')
    assert.equal(presentation({type,total:1},3),'series')
    assert.equal(presentation({type,total:1,status:'En emisión'}),'series')
    assert.equal(presentation({type}),'series')
  }
  for(const type of ['TV','TV_SHORT','Serie','ONA','','Colección']){
    assert.equal(presentation({title:'The Movie',type,total:1,duration:'115 min'}),'series')
  }
  for(const property of ['full','all','playlist','collection']){
    assert.equal(presentation({type:'Película',total:1,[property]:true}),'series')
  }
})
test('Rows share the format of a title without fetching every detail page',async()=>{
  let requests=0
  const summary={source:'jk',slug:'luna',title:'Luna'}
  const show=movie('jk',1,{total:5,entries:undefined,duration:'1 hr. 46 min.'})
  const {Catalog}=setup({JKCatalog:{
    home:async()=>({latest:[{...summary,number:'1'}],recent:[{...summary,type:'Película',year:'2024'}],featured:[summary]}),
    series:async()=>{requests++;return show},
    episodes:async()=>({total:1,pages:1,items:[{...summary,number:'1',episodeId:'10'}]}),
    episode:async()=>({...summary,number:'1',episodeId:'10'})
  }})
  const home=await Catalog.home()
  assert.equal(home.latest[0].type,'Película')
  assert.equal(home.featured[0].year,'2024')
  assert.equal(Catalog.presentation(summary),'film')
  assert.equal(Catalog.presentation({...summary,source:'av'}),'series')
  assert.equal(requests,0)
  const film=await Catalog.series('luna')
  assert.equal(film.duration,'1 h 46 min')
  const first=await Catalog.episodes(film)
  assert.equal(Catalog.presentation(film),'film')
  for(const row of [first.items[0],await Catalog.episode('luna','1')]){
    assert.deepEqual([row.type,row.year,row.total],['Película','2024',1])
    assert.equal(row.duration,undefined)
  }
  assert.equal(requests,1)
  Catalog.reset()
  assert.equal(Catalog.presentation(summary),'series')
})
test('Late queries cannot repopulate a refreshed catalog',async()=>{
  let release
  const {Catalog}=setup({JKCatalog:{series:()=>new Promise(resolve=>{release=resolve})}})
  const request=Catalog.series('luna')
  await new Promise(resolve=>setImmediate(resolve))
  Catalog.reset()
  release(movie())
  await request
  assert.equal(Catalog.presentation({slug:'luna'}),'series')
})
test('Movie and multipart versions keep separate progress and real part counts',async()=>{
  const full=movie('jk'),cut=movie('av',2),another=movie('tio')
  const {Catalog}=setup({JKCatalog:fixture(full),AVCatalog:fixture(cut),TioCatalog:fixture(another)})
  const editions=await Catalog.editions(full)
  assert.deepEqual(Array.from(editions,x=>x.source),['tio'])
  assert.equal(Catalog.equivalent(full,cut),false)
  assert.equal(Catalog.equivalent(full,another),true)
  assert.equal(Catalog.nextRelease(full,[cut]),null)
  assert.equal(Catalog.additional(full,[cut]).length,0)
  assert.deepEqual(Array.from(await Catalog.backups({...full,number:'1'}),x=>x.source),['tio'])
  assert.equal(Catalog.matches(full,{...cut,type:'TV'}),false)
  assert.equal(Catalog.merge([[full],[another]]).length,1)
  const empty=movie('jk',0)
  assert.equal(Catalog.additional(empty,[cut,another]).length,1)
  assert.deepEqual(Array.from(Catalog.additional(empty,[cut]),x=>x.number),['1','2'])
})
test('JKAnime recognizes movie links and preserves numbering for playback',async()=>{
  const slug='luna'
  const title='Luna'
  function node(textContent='',attributes={},children={}){
    return {textContent,getAttribute:key=>attributes[key],querySelector:key=>children[key],querySelectorAll:key=>children[key]||[]}
  }
  const li=(name,value)=>node(name+' '+value,{}, {span:node(name)})
  const profile=node('',{},{
    '.anime_info h3':node(title),'.anime_info h3 + span':node('Moon'),
    '#guardar-anime':node('',{'data-anime':'39'}),
    '.anime_data':node('',{},{li:[li('Tipo:','Pelicula'),li('Duracion:','46 min. por episodio'),li('Episodios:','1')]})
  })
  const playback=node('',{},{
    '#guardar-anime':node('',{'data-anime':'39'}),'#marcar_visto':node('',{'data-title':title}),'#video_box':node(),
    '.video_i span':node('1 episodios')
  })
  playback.URL='https://jkanime.net/luna/pelicula/'
  const home=node('',{},{
    '#animes .card a':[node('',{href:'/luna/pelicula/'},{'.card-title':node(title),'.badge-primary':node('Ep 1')})]
  })
  const answers={
    '/':home,'/luna/':profile,'/luna/1/':playback,
    '/ajax/episodes/39/1':JSON.stringify({data:[{number:1,id:42}],total:1,last_page:1})
  }
  class DOMParser{
    parseFromString(){return {createElement:()=>({set innerHTML(doc){this.content=doc}})}}
  }
  const {Catalog,JKCatalog}=setup({DOMParser,getText:async path=>answers[path]},['data'])
  const card=(await Catalog.home()).latest[0]
  assert.deepEqual([card.number,card.type],['1','Película'])
  const show=await Catalog.series(slug)
  assert.deepEqual([show.originalTitle,show.type,show.duration],['Moon','Película','46 min'])
  const first=(await Catalog.episodes(show)).items[0]
  assert.deepEqual([first.number,first.type,first.episodeId],['1','Película','42'])
  const detail=JKCatalog.readEpisode(slug,'1',playback)
  assert.deepEqual([detail.number,detail.type,detail.prev,detail.next],['1','Película','',''])
  assert.equal((await Catalog.episode(slug,'1')).type,'Película')
})
test('AnimeAV1 keeps format, year and alternate title and computes movie duration',async()=>{
  const media={id:39,title:'Luna',slug:'luna',startDate:'2024-01-01',runtime:106,categoryId:2,
    aka:{'en-us':'Moon'},episodes:[{number:1,id:80}],episodesCount:1}
  const {Catalog}=setup({HLCatalog:{payload:()=>({media})},getExtraText:async()=>''},['extra'])
  const show=await Catalog.series('luna','av')
  assert.deepEqual([show.type,show.duration,show.originalTitle],['Película','1 h 46 min','Moon'])
  const card=(await Catalog.episodes(show)).items[0]
  assert.deepEqual([card.type,card.year,card.total,card.number],['Película','2024',1,'1'])
})
