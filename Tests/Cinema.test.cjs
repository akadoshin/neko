const {test}=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/catalog.js')
require('../Resources/cinema.js')
require('../Resources/taste.js')
require('../Resources/platforms.js')
const {minutes,timing,part,action}=globalThis.NekoCinema
const {announced,premiereTime,premiereMedia}=globalThis.NekoCinema
test('Premieres preserve partial dates and do not turn an empty catalog response into an announcement',()=>{
  assert.equal(announced({status:'Por estrenar'}),true)
  assert.equal(announced({status:'NOT_YET_RELEASED'}),true)
  assert.equal(announced({status:'En emisión',total:0}),false)
  assert.equal(announced({premiereDate:'2031-05-04'},new Date(2031,4,3)),true)
  assert.equal(announced({premiereDate:'2031-05-04'},new Date(2031,4,4)),false)
  assert.equal(premiereTime({}),null)
  assert.deepEqual(premiereTime({year:'2031'}),{year:2031})
  assert.deepEqual(premiereTime({premiereDate:'2031-05'}),{year:2031,month:5})
  assert.deepEqual(premiereTime({premiereDate:'2031-02-29',year:'2031'}),{year:2031})
  assert.equal(premiereTime({premiereDate:'2031-02-00'}),null)
})
test('Only an explicit first broadcast compatible with the release date can start a countdown',()=>{
  const show={premiereDate:'2031-05-04T00:00:00Z'}
  const day={year:2031,month:5,day:4}
  const at=Date.UTC(2031,4,4,9)
  const event=(episode,airingAt=at/1000)=>({startDate:day,nextAiringEpisode:{episode,airingAt}})
  assert.deepEqual(premiereTime(show,event(1)),{at})
  assert.deepEqual(premiereTime(show,event(2)),day)
  assert.deepEqual(premiereTime(show,event(1,at)),day)
  assert.deepEqual(premiereTime(show,event(1,at/1000+172800)),day)
  const adjacent=Date.UTC(2031,4,3,17)
  assert.deepEqual(premiereTime(show,event(1,adjacent/1000)),{at:adjacent})
  assert.deepEqual(premiereTime(show,{...event(1),startDate:{...day,month:6}}),day)
  assert.deepEqual(premiereTime({year:2031},{startDate:day}),day)
})
test('A spelling variation requires a unique match for the same date, format and edition',async()=>{
  const title='Luna de Abril: Otra aventura bajo las estrellas lejanas'
  const show={title,type:'Serie',year:'2031',premiereDate:'2031-05-04'}
  const entry={id:51,format:'TV',startDate:{year:2031,month:5,day:4},title:{romaji:title.replace('aventura','aventurra')}}
  const lookup=async text=>{assert.equal(text,'Luna de Abril');return [entry]}
  assert.equal(await premiereMedia(show,[],lookup),entry)
  assert.equal(await premiereMedia(show,[],async()=>[entry,{...entry,id:52}]),null)
  assert.equal(await premiereMedia(show,[],async()=>[{...entry,format:'MOVIE'}]),null)
  assert.equal(await premiereMedia(show,[],async()=>[{...entry,startDate:{...entry.startDate,day:5}}]),null)
  assert.equal(await premiereMedia({...show,source:'hl'},[],assert.fail),null)
  assert.equal(await premiereMedia({...show,premiereDate:''},[],assert.fail),null)
  const exact={...entry,title:{romaji:title}}
  assert.equal(await premiereMedia(show,[exact],assert.fail),exact)
})
const film={presentation:'film',number:'1',type:'Película',duration:'2 h 1 min'}
test('Video duration takes priority without inflating remaining minutes',()=>{
  const now=new Date(2026,8,23,17,10)
  const first=timing(film,{duration:7287,seconds:6},false,1,now)
  assert.equal(first.runtime,'2 h 1 min')
  assert.equal(first.remaining,first.runtime)
  assert.equal(first.end,'19:11')
  const middle=timing(film,{duration:6000,seconds:3000},false,1.25,now)
  assert.deepEqual([middle.runtime,middle.percent,middle.remaining,middle.end],['1 h 40 min',50,'50 min','17:50'])
})
test('The schedule handles midnight, repeats and speed changes',()=>{
  const now=new Date(2026,11,31,23,15)
  const replay=timing(film,{duration:7200,seconds:7200},true,2,now)
  assert.deepEqual([replay.tomorrow,replay.end,replay.percent,replay.remaining],[true,'00:15',0,'2 h'])
  assert.equal(timing(film,null,false,1,now).end,'01:16')
  assert.equal(timing({duration:'Sin confirmar'},null,false),null)
})
test('Movies hide internal identifiers',()=>{
  for(const item of [film,{presentation:'single',type:'OVA',number:'1'}]){
    assert.doesNotMatch(part(item),/1|episodio/i)
    assert.equal(action(item,{seconds:183}),'Continuar')
    assert.equal(action(item,{seconds:183},true),'Volver a ver')
  }
  assert.equal(action(film,null),'Ver película')
  assert.equal(part({presentation:'parts',number:'3'}),'Parte 3')
})
test('Year, episode number and unknown duration cannot become minute counts',()=>{
  assert.deepEqual(['2 h','42 min','1 hr. 50 min.',null,'','2026','24 capítulos','-7 min','00:00','1 h 88 min'].map(minutes),[120,42,110,0,0,0,0,0,0,0])
})
