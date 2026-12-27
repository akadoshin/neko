const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/tuning.js')
require('../Resources/routing.js')
const {ideas}=NekoTuning
const base=Object.freeze({learning:true,prefetch:true,autoNext:true,remember:true,motion:true,rotate:true})
const codes=(state={},context={})=>ideas({...base,...state},context).map(r=>r.id)
const start=Date.now()-60000
const sample=(n,fields={})=>({at:start+n,play:54,wait:0,cuts:0,load:2,height:720,fail:false,...fields})
const stall={wait:6,cuts:3}
const recent=()=>({count:4,interrupted:2,starts:3,slow:2})

test('Un perfil nuevo recibe consejos accionables sin consultar títulos',()=>{
  const state={...base,get history(){throw Error('No leer historial')}}
  assert.deepEqual(ideas(state).map(r=>r.id),['save','pause','still'])
  assert.deepEqual(codes({preferredFormat:'series',autoNext:false}),['series','save','still'])
  assert.deepEqual(codes({preferredFormat:'movie',autoNext:false}),['save','still'])
  assert.deepEqual(codes({prefetch:false,autoNext:false,motion:false}),['current'])
})
test('Sin conexión o con ahorro de datos no se propone precarga ni reproducción continua',()=>{
  const state={preferredFormat:'series',autoNext:false,prefetch:false}
  for(const context of [{offline:true},{saveData:true}]){
    assert.deepEqual(codes(state,{...context,recent:()=>assert.fail('Sin mediciones')}),['still'])
  }
  assert.deepEqual(codes({...state,rotate:false},{reduced:true}),['warm','series'])
  assert.deepEqual(codes({prefetch:false,rotate:false,autoNext:false,remember:false}),['current'])
})
test('Las métricas no se leen si el aprendizaje o el historial están apagados',()=>{
  for(const partial of [{learning:false},{remember:false}]){
    assert.deepEqual(codes(partial,{recent:()=>assert.fail('No consultar')}),['save','pause','still'])
  }
})
test('Los cortes recurrentes priorizan fluidez y los arranques lentos explican la precarga',()=>{
  assert.equal(codes({},{recent})[0],'smooth')
  assert.ok(!codes({},{recent,priority:'smooth'}).includes('smooth'))
  assert.ok(!codes({prefetch:false},{recent}).includes('warm'))
  assert.equal(codes({prefetch:false},{recent:()=>({...recent(),interrupted:1})})[0],'warm')
  assert.ok(!codes({prefetch:false},{recent:()=>({...recent(),interrupted:0,starts:2})}).includes('warm'))
})
test('Solo se resumen métricas recientes de anime general y desde tres reproducciones útiles',()=>{
  const book=NekoRouting.book()
  const add=(k,rows)=>rows.forEach(row=>book.record(k+'/1/s',row,'privado'))
  for(const k of ['hl','ht','otro'])add(k,[sample(0,stall),sample(1,stall),sample(2,stall)])
  add('jk',[sample(0,{play:5}),sample(1,{fail:true}),sample(2,{at:start-4*86400000}),sample(3,{at:start+70000})])
  add('av',[sample(4,{...stall,prepared:true,load:15}),sample(5,stall)])
  assert.equal(book.recentPlayback(),null)
  add('tio',[sample(6,{load:10})])
  assert.deepEqual(book.recentPlayback(),{count:3,interrupted:2,starts:2,slow:1})
  book.clear()
  assert.equal(book.recentPlayback(),null)
})
test('La ventana usa las ocho muestras más recientes sin contar esperas triviales',()=>{
  const book=NekoRouting.book()
  for(let i=0;i<6;i++)book.record('jk/1/a',sample(i,stall))
  for(let i=6;i<12;i++)book.record('av/1/b',sample(i,{cuts:3,wait:1,load:10}))
  assert.deepEqual(book.recentPlayback(),{count:8,interrupted:2,starts:8,slow:6})
})
test('Las combinaciones no proponen cambios de privacidad ni acciones redundantes',()=>{
  for(let i=0;i<128;i++){
    const state={...base,preferredFormat:i&1?'series':'movie',prefetch:!!(i&2),autoNext:!!(i&4),remember:!!(i&8),
      learning:!!(i&16),rotate:!!(i&32),motion:!!(i&64)}
    for(const item of ideas(state,{recent})){
      if(item.id==='current'){assert.equal(item.action,undefined);continue}
      assert.ok(['prefetch','autoNext','rotate','priority'].includes(item.key))
      assert.notEqual(state[item.key],item.value)
      if(item.value===true)assert.match(item.detail,/más datos/)
    }
  }
})
