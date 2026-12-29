const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const name of ['platforms','catalog','taste','cinema','explore','library','premieres','account'])require('../Resources/'+name+'.js')
const {verify,restore,schedule,caption}=NekoPremieres
const row={source:'jk',slug:'winter',title:'Winter',id:'45',year:'2031',type:'Serie',premiereDate:'2031-01-04'}
const first={...row,number:'1'}
const page={items:[first],total:12}
const account=NekoAccount
const snapshot=premieres=>account.capture({premieres})
test('Only the first full episode with an actual player can notify',async()=>{
  let checks=0
  const catalog={episode:async()=>{checks++;return first}}
  for(const ep of [{number:'0'}, {...first,number:'1.5'}, {...first,id:'42'}, {...first,slug:'other'}, {...first,source:'tio'}]){
    assert.equal(await verify(row,row,{items:[ep]},catalog),false)
  }
  assert.equal(await verify(row,row,{total:12,items:[]},catalog),false)
  assert.equal(checks,0)
  assert.equal(await verify(row,row,page,catalog),true)
  assert.equal(await verify(row,row,page,{episode:async()=>({...first,id:'44'})}),false)
  assert.equal(await verify(row,row,page,{episode:async()=>({...first,number:'2'})}),false)
  assert.equal(await verify(row,{...row,year:'2032'},page,catalog),false)
})
test('Additional sources require a player link for the selected edition',async()=>{
  for(const source of ['av','tio']){
    const show={...row,source},ep={...first,source}
    const check=embeds=>verify(show,show,{items:[ep]},{episode:async()=>({...ep,embeds})})
    assert.equal(await check({SUB:[]}),false)
    assert.equal(await check({SUB:[{url:'https://example.org/player'}]}),true)
  }
})
test('Following excludes private editions, URLs and device receipts from sync',()=>{
  const privateRows=[{...row,source:'hl'},{...row,private:true},{...row,isAdult:true},{...row,slug:'../one'},{...row,genres:['Hentai']}]
  assert.deepEqual(restore(privateRows),[])
  const item={...row,airAt:Date.UTC(2031,0,4,15),poster:'hidden',token:'hidden',summary:'hidden'}
  const profile=account.capture({premieres:[item,...privateRows,item],premiereReady:{hidden:53}})
  const copy=account.encode(profile)
  assert.doesNotMatch(JSON.stringify(copy),/hidden|premiereReady/)
  assert.deepEqual(account.decode(copy).premieres,[{...row,airAt:item.airAt}])
  assert.throws(()=>account.decode({...copy,premieres:privateRows}))
  assert.deepEqual(profile.saved,[])
})
test('Following merges by edition, honors cancellation and survives older clients',()=>{
  const other={...row,slug:'spring'}
  const base=snapshot([row])
  assert.deepEqual(account.combine(base,snapshot([]),snapshot([row,other])).premieres,[other])
  assert.deepEqual(account.combine(base,base,account.capture({})).premieres,[row])
  assert.equal(account.combine(snapshot([]),base,snapshot([other])).premieres.length,2)
  assert.equal(restore(Array.from({length:70},(_,n)=>({...row,slug:'test-'+n}))).length,40)
})
test('Partial dates never count down to an estimated time',()=>{
  const at=Date.UTC(2031,0,4,15),now=at-1000
  assert.equal(schedule({}),Infinity)
  assert.equal(caption({year:2032},now),'2032')
  assert.match(caption({...row,airAt:at},now),/1 min/)
  assert.match(caption({...row,airAt:at},at),/Esperando/)
  assert.doesNotMatch(caption(row,now),/Emisión/)
})
test('Opening a pass reuses only a compatible broadcast and live corrections win',()=>{
  const airAt=Date.UTC(2031,0,4,15)
  const followed={...row,airAt}
  const opened={...row}
  NekoPremieres.restoreSchedule(opened,[followed])
  assert.deepEqual(NekoCinema.premiereTime(opened),{at:airAt})
  assert.deepEqual(NekoCinema.premiereTime(opened,{nextAiringEpisode:{episode:1,airingAt:airAt/1000+60}}),{at:airAt+60000})
  for(const edit of [{id:'121'},{source:'tio'},{slug:'other'},{year:'2032'},{premiereDate:'2031-01-07'}]){
    const other={...row,...edit}
    NekoPremieres.restoreSchedule(other,[followed])
    assert.equal(other.airAt,undefined)
  }
})
