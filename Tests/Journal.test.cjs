const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/journal.js')
const J=globalThis.NekoJournal
const day=new Date(2024,3,6).getTime()
const item={source:'jk',slug:'cuento',title:'Cuento',number:'2',year:'2022',genres:['Drama'],duration:1200,seconds:1000,seenAt:day}
const base=()=>({history:[item],saved:[item],likes:[],dislikes:[],genres:[],avoidGenres:[],journal:J.restore()})
test('Routes include editions and direct links while excluding recommendations and duplicates',()=>{
 const titles=J.saga({...item,seriesLinks:[{title:'Prólogo',slug:'pre',year:'2018'}],related:[{title:'Otro',slug:'otro'}]},[
   item,{...item,title:'Cuento: el viaje',slug:'film',year:'2021'},{...item,title:'Cuento 2nd Season',slug:'next',year:'2024'},
   {...item,title:'Cuento de otro mundo',slug:'x'},{...item,title:'Cuento 3rd Season',slug:'other',adult:true}])
 assert.deepEqual(titles.map(r=>r.slug),['pre','film','cuento','next'])
})
test('Sessions respect time and avoid repeating series across episode editions',()=>{
 const rows=[{...item,minutes:16.4},{...item,minutes:3},{...item,slug:'dos',minutes:13},{...item,slug:'tres',minutes:24}]
 assert.deepEqual(J.tonight(rows,30).map(r=>r.minutes),[17,13])
 assert.deepEqual(J.tonight(rows,12).map(r=>r.minutes),[3])
 assert.equal(J.tonight(rows,2).length,0)
})
test('Yearly summaries separate dated titles and episodes and ignore other years',()=>{
 const stats=J.yearStats([item,{...item,number:'1',completed:true,seconds:200},{...item,seenAt:0},{...item,seenAt:new Date(2023,11).getTime()}],2024)
 assert.deepEqual([stats.rows.length,stats.titles,stats.minutes,stats.finished,stats.genres],[2,1,20,1,['Drama']])
})
test('Import preserves latest progress, local preferences and private fields without duplicates',()=>{
 const local=base(), other=base()
 other.history=[{...item,seconds:301,seenAt:day+500},{...item,number:'4'}]
 other.likes=[item];other.genres=['Drama'];local.avoidGenres=['Drama']
 other.journal.auto=['jk/cuento'];other.journal.pins=[{row:item,time:201,label:'Mi escena'}]
 other.conversation=[{question:'privado'}]
 const transfer=J.snapshot(other,()=>true)
 const first=J.merge(local,JSON.parse(JSON.stringify(transfer)),()=>true)
 const merged=J.merge(first,transfer,()=>true)
 assert.equal(merged.history[0].seconds,301)
 assert.equal(merged.history.length,2)
 assert.equal(merged.journal.pins.length,1)
 assert.deepEqual(merged.genres,[])
 assert.deepEqual(merged.journal.auto,[])
 assert.equal(merged.conversation,undefined)
 assert.equal(local.history[0].seconds,1000)
 assert.deepEqual(J.merge(merged,J.snapshot(local,()=>true),()=>true),merged)
})
test('Disabled memory excludes links, credentials, private titles and progress',()=>{
 const s=base()
 s.saved.push({...item,slug:'private',source:'hl'},{...item,isAdult:true,slug:'hidden'},{...item,slug:'https://test.invalid/x'})
 s.saved[0]={...item,secret:'sensitive',videoURL:'https://example.com/secret'}
 const data=J.snapshot(s,()=>false)
 assert.equal(data.saved.length,1)
 assert.equal(data.history.length,0)
 assert(!/https|secret|private|hidden|sensitive/.test(JSON.stringify(data)))
 assert.throws(()=>J.merge(s,{},()=>true))
})
test('SRT and WebVTT timing overlaps, tags, backward seeks and invalid lines',()=>{
 const cues=J.subtitles('\uFEFFWEBVTT\r\n\r\n00:02.000 --> 00:04.000\r\nA\r\n\r\n2\n00:00:03,000 --> 00:00:05,000\n<b>B</b>\n\n00:15.0 --> 00:07.0\nignorar')
 assert.equal(cues.length,2)
 assert.equal(J.activeCue(cues,3.5),'A\nB')
 assert.equal(J.activeCue(cues,4),'B')
 assert.equal(J.activeCue(cues,2),'A')
 assert.equal(J.activeCue(cues,5),'')
})
test('Caption styles and timestamps leave comparisons and line breaks intact',()=>{
 const cues=J.subtitles('00:00.000 --> 00:03.500\n<v Speaker><c.red>2 < 3 > 1</c></v>\n{\\i1}<00:01.500><i>OK</i>')
 assert.equal(J.activeCue(cues,2),'2 < 3 > 1\nOK')
})
test('Automatic preferences are independent, bounded and reject arbitrary paths',()=>{
 assert.deepEqual(J.restore({auto:['jk/cuento','bad/../x'],intros:{'jk/cuento':120,'jk/invalid':601}}),{auto:['jk/cuento'],intros:{'jk/cuento':120},pins:[]})
})
