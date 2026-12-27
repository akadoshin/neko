const test=require('node:test')
const assert=require('node:assert/strict')
for(const mod of ['taste','platforms','curator','catalog','knowledge','crunchy','library'])require('../Resources/'+mod+'.js')
const episode=(i,source='jk')=>({title:'Serie',slug:'serie',number:String(i),source,year:2020,
  seconds:12,duration:1212,completed:false,seenAt:i,leftAt:i+1,engaged:12,next:String(i+1),
  following:{number:String(i+1)},genres:['Aventura']})
const same=(a,b)=>a.slug===b.slug&&a.source===b.source
function open(initial={}){
  globalThis.initialState=initial
  return NekoLibrary.open()
}
test('El historial antiguo se conserva y el archivo se restaura sin perder fracciones, datos ni orden',()=>{
  for(const length of [0,199,200,201,10000]){
    const history=Array.from({length},(_,i)=>episode(length-i+.5,i%2?'jk':'av'))
    const shelf=open({history}),encoded=shelf.encode(),stored=JSON.parse(encoded)
    assert.equal(stored.history.length,Math.min(length,200))
    assert.equal(stored.progressV1?.episodes.length||0,Math.max(0,length-200))
    if(length===10000){
      assert.ok(Buffer.byteLength(encoded)<3000000)
      assert.equal(stored.progressV1.titles.length,2)
    }
    assert.deepEqual(open(stored).state.history,history)
  }
})
test('Reanudar, editar y desmarcar una edición preserva las demás y actualiza el índice',()=>{
  const shelf=open({history:[...Array.from({length:220},(_,i)=>episode(i+2)),episode(1),episode(1,'av')]})
  const one=episode(1)
  assert.equal(shelf.episodes(1).length,2)
  assert.equal(shelf.replace(one,{...one,completed:true},same),false)
  const first=JSON.parse(shelf.encode())
  assert.equal(shelf.replace(one,{...one,seconds:600},same),true)
  assert.equal(shelf.episodes(1)[0].seconds,600)
  assert.deepEqual(JSON.parse(shelf.encode(true)).progressV1,first.progressV1)
  shelf.replace(one,null,same)
  assert.deepEqual(open(JSON.parse(shelf.encode())).episodes(1),[episode(1,'av')])
})
test('El cambio de alias elimina duplicados únicamente en la misma edición',()=>{
  const row=episode(12.5)
  const shelf=open({history:[row,{...row,slug:'alias'},episode(12.5,'av'),episode(12)]})
  assert.equal(shelf.replace(row,{...row,seconds:120},(a,b)=>a.source===b.source&&a.title===b.title),false)
  assert.equal(shelf.episodes(12.5).length,2)
  assert.equal(shelf.episodes(12)[0].number,'12')
})
test('No se recuperan datos de aprendizaje revocados ni episodios borrados',()=>{
  const shelf=open({history:Array.from({length:300},(_,i)=>episode(i))})
  shelf.encode()
  for(const row of shelf.state.history){delete row.leftAt; delete row.seenAt; delete row.engaged}
  const stored=JSON.parse(shelf.encode())
  const next=open(stored)
  assert.ok(next.state.history.every(r=>!('seenAt' in r||'engaged' in r||'leftAt' in r)))
  next.clear()
  assert.equal(next.episodes(290).length,0)
  assert.ok(!('progressV1' in stored))
  assert.deepEqual(open(JSON.parse(next.encode(true))).state.history,[])
})
test('Los fragmentos dañados se omiten sin invalidar el resto de la biblioteca',()=>{
  const history=[episode(1)]
  const progressV1={titles:[episode(2),{slug:'../fuera'}],episodes:[[],[0,null],[1,{}],[-1,{}],[0,[]],[0,{}]]}
  assert.deepEqual(open({history,progressV1}).state.history,[episode(1),episode(2)])
})
