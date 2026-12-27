const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/taste.js')
require('../Resources/signals.js')
const {suggest,change}=NekoSignals
const movie=(slug,extra={})=>({title:'Título '+slug,slug,type:'Película',source:'jk',genres:['Misterio'],...extra})
const cards=(n,extra={})=>Array.from({length:n},(_,i)=>movie('obra-'+i,extra))

test('Fresh profiles, one title or multiple episodes of one series provide insufficient evidence',()=>{
  assert.equal(suggest({}),null)
  assert.equal(suggest({likes:cards(1)}),null)
  const history=Array.from({length:9},(_,i)=>movie('única',{type:'TV',number:i+1,completed:true}))
  assert.equal(suggest({history}),null)
  assert.equal(suggest({likes:[movie('primera'),movie('segunda',{source:'av',title:'Título primera'})]}),null)
})
test('Two distinct favorites support a genre even with learning disabled',()=>{
  const likes=cards(2)
  likes[0].genres=['Mystery','Misterio','Misterio']
  const state={likes,learning:false,saved:cards(12),history:cards(14,{completed:true})}
  const before=structuredClone(state)
  const tip=suggest(state)
  assert.equal(tip.value,'Misterio')
  assert.equal(tip.action,'Añadir Misterio')
  assert.match(tip.reason,/2 de tus favoritos/)
  assert.deepEqual(state,before)
})
test('Private, hidden, pending and dismissed titles stay out of evidence',()=>{
  for(const extra of [{source:'hl'},{source:'ht'},{adult:true},{isAdult:true},{hidden:true},{status:'Por estrenar'},{title:'Correo personal'},{title:'+18'}]){
    assert.equal(suggest({likes:cards(4,extra)}),null)
  }
  assert.equal(suggest({likes:cards(2),dislikes:[movie('obra-0')]}),null)
  assert.equal(suggest({likes:cards(2),avoidGenres:['Misterio']}),null)
  assert.equal(suggest({likes:cards(2),genres:['Misterio']}),null)
  assert.equal(suggest({likes:cards(2)},{paused:new Set(['Misterio'])}),null)
})
test('Implicit signals require learning, memory and sufficient evidence',()=>{
  const history=cards(3,{completed:true})
  assert.equal(suggest({history}).value,'Misterio')
  assert.equal(suggest({history,learning:false}),null)
  assert.equal(suggest({history,remember:false}),null)
  assert.equal(suggest({history:cards(4,{duration:1200,seconds:230})}),null)
  assert.equal(suggest({history:cards(4,{completed:true,dismissed:true})}),null)
  assert.equal(suggest({saved:cards(3)}),null)
  assert.equal(suggest({saved:cards(5)}).value,'Misterio')
  assert.equal(suggest({saved:cards(5),learning:false}),null)
  assert.equal(suggest({likes:cards(1),saved:cards(1),history:cards(1,{completed:true})}),null)
})
test('Suggested formats require a clear majority and preserve explicit choices',()=>{
  const likes=cards(3,{genres:[]})
  likes.push(movie('televisión',{type:'Serie',genres:[]}))
  likes.push(movie('especial',{type:'OVA',genres:[]}))
  const tip=suggest({likes})
  assert.equal(tip.key,'preferredFormat')
  assert.equal(tip.value,'movie')
  assert.match(tip.reason,/3 de 4/)
  assert.equal(suggest({likes,preferredFormat:'series'}),null)
  assert.equal(suggest({likes},{paused:new Set(['format'])}),null)
  likes.push(movie('otra',{type:'Serie',genres:[]}))
  assert.equal(suggest({likes}),null)
})
test('Local decoration adds context without profile writes',()=>{
  const state={likes:cards(2,{genres:[]})}
  const tip=suggest(state,{decorate:row=>({...row,genres:['Comedy']})})
  assert.equal(tip.value,'Comedia')
  assert.deepEqual(state.likes[0].genres,[])
  assert.equal(suggest(state),null)
})
test('Each edit updates only required keys and keeps genre groups mutually exclusive',()=>{
  const state={genres:['Drama'],avoidGenres:['Misterio'],preferredFormat:'series'}
  assert.deepEqual(change(state,'genres','Misterio'),{genres:['Drama','Misterio'],avoidGenres:[]})
  assert.deepEqual(change(state,'avoidGenres','Drama'),{genres:[],avoidGenres:['Misterio','Drama']})
  assert.deepEqual(change(state,'genres','Drama'),{genres:[],avoidGenres:['Misterio']})
  assert.deepEqual(change(state,'preferredFormat','any'),{preferredFormat:'any'})
  assert.equal(change(state,'preferredFormat','ova'),null)
  assert.equal(change(state,'genres','not-a-genre'),null)
  assert.equal(change(state,'learning',false),null)
  assert.deepEqual(state,{genres:['Drama'],avoidGenres:['Misterio'],preferredFormat:'series'})
})
