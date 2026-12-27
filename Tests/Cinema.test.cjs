const {test}=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/catalog.js')
require('../Resources/cinema.js')
const {minutes,timing,part,action}=globalThis.NekoCinema
const film={presentation:'film',number:'1',type:'Película',duration:'2 h 1 min'}
test('El tiempo del vídeo prevalece sobre la ficha sin inflar los minutos restantes',()=>{
  const now=new Date(2026,8,23,17,10)
  const first=timing(film,{duration:7287,seconds:6},false,1,now)
  assert.equal(first.runtime,'2 h 1 min')
  assert.equal(first.remaining,first.runtime)
  assert.equal(first.end,'19:11')
  const middle=timing(film,{duration:6000,seconds:3000},false,1.25,now)
  assert.deepEqual([middle.runtime,middle.percent,middle.remaining,middle.end],['1 h 40 min',50,'50 min','17:50'])
})
test('El horario contempla la medianoche, la repetición y los cambios de velocidad',()=>{
  const now=new Date(2026,11,31,23,15)
  const replay=timing(film,{duration:7200,seconds:7200},true,2,now)
  assert.deepEqual([replay.tomorrow,replay.end,replay.percent,replay.remaining],[true,'00:15',0,'2 h'])
  assert.equal(timing(film,null,false,1,now).end,'01:16')
  assert.equal(timing({duration:'Sin confirmar'},null,false),null)
})
test('Los identificadores internos nunca se muestran en una película',()=>{
  for(const item of [film,{presentation:'single',type:'OVA',number:'1'}]){
    assert.doesNotMatch(part(item),/1|episodio/i)
    assert.equal(action(item,{seconds:183}),'Continuar')
    assert.equal(action(item,{seconds:183},true),'Volver a ver')
  }
  assert.equal(action(film,null),'Ver película')
  assert.equal(part({presentation:'parts',number:'3'}),'Parte 3')
})
test('No se interpretan años, episodios ni duraciones indeterminadas como minutos',()=>{
  assert.deepEqual(['2 h','42 min','1 hr. 50 min.',null,'','2026','24 capítulos','-7 min','00:00','1 h 88 min'].map(minutes),[120,42,110,0,0,0,0,0,0,0])
})
