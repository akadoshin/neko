const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const name of ['catalog','platforms','taste','explore-index','explore','match-catalog'])require('../Resources/'+name+'.js')
const {shareable}=require('../Resources/social.js')
const {build,same,enrich}=NekoMatchCatalog
const catalog=NekoExplore.index()
const config={self:'north',peer:'south',day:20000,catalog,safe:shareable}
const item={source:'jk',slug:'orbit',year:'2024',type:'Serie',title:'An Orbit',genres:['Drama']}
const ids=rows=>rows.map(row=>row.slug)
function collection(size){
  return Array.from({length:size},(_,i)=>({...item,slug:'work-'+i,title:'Title '+String.fromCodePoint(0x4e00+i),studio:'Studio '+i}))
}

test('The bundled index deals a varied, reproducible deck in both directions, even without a shared list',()=>{
  const initial=build(config)
  assert.deepEqual(initial.shared,[])
  assert.equal(initial.discover.length,12)
  assert.equal(initial.nextRound,1)
  assert.equal(new Set(ids(initial.discover)).size,12)
  assert.deepEqual(build({...config,catalog:[...catalog].reverse(),peer:config.self,self:config.peer}),initial)
  assert.notDeepEqual(ids(build({...config,day:config.day+1}).discover),ids(initial.discover))
  assert.notDeepEqual(ids(build({...config,peer:'east'}).discover),ids(initial.discover))
  assert.ok(initial.discover.every(r=>catalog.includes(r)&&shareable(r)&&!NekoTaste.upcoming(r)))
  assert.ok(initial.discover.some(r=>r.type==='Serie'))
  assert.ok(new Set(initial.discover.map(r=>r.studio)).size>1)
  for(const format of ['movie','series']){
    const {discover}=build({...config,format})
    assert.equal(discover.length,12)
    assert.ok(discover.every(r=>NekoTaste.format(r)===format))
  }
  assert.equal(build({catalog}).discover.length,12)
  assert.deepEqual(build(),{shared:[],discover:[],nextRound:null})
})

test('Likes and passes are local exclusions. Neither moves a later card into a different round',()=>{
  const base={...config,catalog:collection(37)}
  const first=build(base)
  const second=build({...base,round:first.nextRound})
  const next=build({...base,round:second.nextRound})
  const last=build({...base,round:next.nextRound})
  const all=[first,second,next,last].flatMap(deck=>ids(deck.discover))
  assert.equal(new Set(all).size,37)
  assert.equal(last.discover.length,1)
  assert.equal(last.nextRound,null)
  const update={sparks:first.discover.slice(0,2),seen:first.discover.slice(2,4),blocked:first.discover.slice(4,6)}
  assert.deepEqual(build({...base,...update}).discover,first.discover.slice(6))
  assert.deepEqual(build({...base,...update,round:first.nextRound}),second)
  assert.deepEqual(build({...base,sparks:first.discover}),second)
  assert.equal(build({...base,seen:second.discover}).nextRound,2)
  assert.equal(build({...base,seen:base.catalog}).nextRound,null)
  assert.equal(build({...base,round:999}).discover.length,0)
})

test('Shared items are enriched without replacing playback, vote or list data or copying private history',()=>{
  const row=Object.freeze({...item,key:'key-1',vote:false,number:'3',genres:[],title:'An-ORBIT',source:'av',slug:'orbit-av'})
  const local=Object.freeze({...item,studio:'Studio',summary:'An idea',poster:'art',number:'11',seconds:40,key:'wrong',stream:'private',token:'test'})
  const card=enrich(row,[local])
  assert.deepEqual(card,{...row,studio:local.studio,summary:local.summary,poster:local.poster,genres:item.genres})
  const index=[local,{...item,title:'Different',slug:'different'}]
  const result=build({...config,rows:[row],catalog:index})
  assert.deepEqual(result.shared,[card])
  assert.deepEqual(ids(result.discover),['different'])
  assert.deepEqual(enrich(row,[{...local,poster:''}],r=>'cdn/'+r.slug).poster,'cdn/orbit')
  for(const flag of [{hidden:true},{isAdult:true},{year:'1994'}])assert.equal(enrich(row,[{...local,...flag}]),row)
  assert.deepEqual(build({...config,catalog:index,rows:[row],avoid:['Drama']}).shared,[])
  assert.deepEqual(build({catalog:index,rows:[row],safe:r=>r!==local}).shared,[])
})

test('Source-local IDs cannot join remakes, parts, or unrelated shows. A date is required for a cross-source match',()=>{
  const a={...item,id:'1'}
  const b={...item,slug:'orbit-av',source:'av',id:'2',title:'An.Orbit'}
  assert.ok(same(a,b))
  assert.ok(same(a,{...a,title:'Other title'}))
  for(const patch of [{source:'jk'},{id:'1',title:'Another title'},{year:undefined},{year:'2022'}])assert.ok(!same(a,{...b,...patch}))
  assert.ok(!same({...a,presentation:'series'},{...b,presentation:'film'}))
  assert.ok(!same(null,null))
  assert.equal(build({catalog:[a,b]}).discover.length,1)
  assert.deepEqual(build({catalog:[a],sparks:[b]}).discover,[])
})

test('The shared deck preserves list order and reservation state but suppresses prior decisions, archives and duplicates',()=>{
  const [first,second,third,fourth,fifth,sixth]=collection(6)
  const rows=[{...first,reserved:true},{...second,vote:true},{...third,match:true},{...fourth,archived:true},fifth,fifth,sixth]
  const deck=build({rows,sparks:[sixth],catalog:collection(6)})
  assert.deepEqual(deck.shared,[rows[0],fifth])
  assert.deepEqual(deck.discover,[])
  assert.deepEqual(build({rows,format:'movie'}).shared,[])
  assert.deepEqual(build({rows,blocked:[first],seen:[sixth]}).shared,[fifth])
})

test('Unsupported media, excluded genres, hidden cards and unavailable shows never fill a discovery page',()=>{
  const flags=[{hidden:true},{private:true},{privateVideo:true},{offline:true},{local:true},{blocked:true},{isAdult:true},{adult:true},
    {source:'ht'},{source:'hl'},{source:'yt'},{source:'index'},{genres:['18+']},{genres:['Hentai']},{genres:['Erótica']},
    {vote:true},{archived:true},{match:true},{slug:'../invalid'},{title:'  '},{status:'Upcoming'},{year:'9999'}]
  const invalid=flags.map((patch,i)=>({...item,slug:'other-'+i,...patch}))
  const blocked={...item,slug:'banned'}
  const rows=[...invalid,item,blocked,null]
  assert.deepEqual(build({catalog:rows,safe:r=>r!==blocked}).discover,[item])
  assert.deepEqual(build({catalog:rows,avoid:['Drama']}).discover,[])
})

test('Shared affinity uses actual matches, never the individual vote. It can surface less common genres',()=>{
  const pool=collection(96).map((r,i)=>({...r,genres:[i%3?'Drama':'Deportes']}))
  const anchor={...item,genres:['Deportes']}
  const opts={...config,catalog:pool,rows:[anchor]}
  const preferred=build(opts)
  const hits=deck=>deck.discover.filter(r=>r.genres.includes('Deportes')).length
  assert.ok(hits(preferred)>hits(build({...opts,rows:[]})))
  assert.deepEqual(ids(build({...opts,rows:[{...anchor,vote:true}]}).discover),ids(preferred.discover))
})
