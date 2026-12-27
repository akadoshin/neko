const test=require('node:test')
const assert=require('node:assert/strict')
for(const key of ['taste','platforms','catalog','explore','typeahead','autocomplete'])require('../Resources/'+key+'.js')
const profile={ratingsOnline:true,assistantAI:true,learning:true}
const rows=['Niebla','Lluvia','Bosque','Travesía'].map((title,i)=>({
  source:'jk',slug:'obra-'+i,title,year:'2004',type:'Serie',genres:[['Aventura','Terror','Acción','Drama'][i]]
}))
const projection={version:1,build:'12345678abcd4321',rows:rows.map((item,i)=>
  [item.slug,2004,i?[]:['Foxtrot del jardín'],i?[0]:[1,2,3],1])}
const {graph}=NekoTypeahead
const index=NekoTypeahead.create(rows)

test('Amplía alias de una edición local solo mientras esté activada la función',()=>{
  const find=state=>index.suggest('Foxtrot del jardín',{state})
  assert.deepEqual(find(profile),[])
  assert.equal(graph.install(projection,rows),true)
  assert.equal(find(profile)[0].item.slug,rows[0].slug)
  assert.deepEqual(find({...profile,assistantAI:false}),[])
  assert.deepEqual(find({...profile,ratingsOnline:false}),[])
  assert.deepEqual(graph.related({...rows[0],source:'hl'}),[])
  assert.deepEqual(graph.related({...rows[0],year:'2019'}),[])
  assert.deepEqual(graph.related({...rows[0],type:'Película'}),[])
})
test('Los permisos, exclusiones y filtros del perfil se aplican sin editar el grafo compartido',()=>{
  assert.ok(graph.install(projection,rows))
  const related=(overrides,accept)=>NekoAutocomplete.related(rows[0],{...profile,...overrides},accept)
  assert.deepEqual(related({avoidGenres:['Terror'],history:[rows[2]]}),[rows[3]])
  assert.deepEqual(related({history:[rows[1]],remember:false},item=>item.genres.includes('Terror')),[rows[1]])
  assert.deepEqual(related({dislikes:[rows[2]],saved:[rows[3]]}),[rows[1]])
  assert.deepEqual(related({assistantAI:false}),[])
  assert.deepEqual(graph.related(rows[0]),rows.slice(1))
})
test('Un despliegue inválido no sustituye el índice válido ni introduce rutas desconocidas',()=>{
  assert.ok(graph.install(projection,rows))
  for(const value of [[-1],[4],[0],[1,1],['1']]){
    const invalid=structuredClone(projection)
    invalid.rows[0][3]=value
    assert.equal(graph.install(invalid,rows),false)
    assert.deepEqual(graph.related(rows[0]),rows.slice(1))
  }
  const subset=rows.slice(0,2)
  assert.ok(graph.install({...projection,build:'abcdeeedabcd1234'},subset))
  assert.deepEqual(graph.related(rows[0]),subset.slice(1))
})

require('../Resources/shortlist.js')
require('../Resources/home.js')

const homeRows=rows.map(r=>({...r,genres:['Drama']}))
const projected={...projection,build:'1100000000000077',
  rows:projection.rows.map((r,i)=>[r[0],r[1],[],i?[0]:[3,2],1])}
function home(changes={},starters=homeRows){
  const state={...profile,learning:true,remember:true,genres:['Drama'],likes:[homeRows[0]],...changes}
  return NekoHome.prepare({home:{},state,starters})
}
test('Inicio cruza afinidades con gustos en el dispositivo y explica el cambio de orden',()=>{
  assert.ok(graph.install(projected,homeRows))
  const plan=home()
  assert.equal(plan.choices[0].slug,homeRows[3].slug)
  assert.equal(NekoHome.compose(plan).slides[0].recommendationReason,'Afinidad con «Niebla»')
  for(const state of [{assistantAI:false},{learning:false},{ratingsOnline:false},{likes:[]},
                     {likes:[],remember:false,history:[{...homeRows[0],completed:true}]}]){
    const p=home(state)
    assert.notEqual(p.choices[0]?.slug,homeRows[3].slug)
    assert.ok(!p.items.some(item=>p.card(item).recommendationReason.startsWith('Afinidad con')))
  }
})
test('La afinidad no sustituye filtros, descartes, abandonos ni familias',()=>{
  assert.ok(graph.install(projected,homeRows))
  const ignored=homeRows[3]
  for(const state of [{dislikes:[ignored]},{history:[{...ignored,completed:true}]},
    {history:[{...ignored,leftAt:Date.now(),duration:1500,seconds:110,dismissed:true}]}]){
    assert.ok(!home(state).items.some(item=>item.slug===ignored.slug))
  }
  const exits=home({history:[{...homeRows[0],dismissed:true,seconds:125,duration:900}]})
  assert.ok(!exits.items.some(item=>exits.card(item).recommendationReason.startsWith('Afinidad con')))
  const filtered=home({avoidGenres:['Terror']},[...homeRows.slice(0,3),{...ignored,genres:['Drama','Terror']}])
  assert.ok(!filtered.items.some(item=>item.slug===ignored.slug))
  const sequel={...ignored,title:ignored.title+' 2nd Season',slug:ignored.slug+'-2'}
  const eds=home({},[...homeRows,sequel]).items
  assert.equal(eds.filter(item=>item.title.startsWith(ignored.title)).length,1)
})
