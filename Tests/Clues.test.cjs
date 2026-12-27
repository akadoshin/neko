const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')
for(const source of ['taste','clues-data','clues'])require('../Resources/'+source+'.js')
const {search,match}=globalThis.NekoClues

test('El índice difiere la creación de estructuras hasta una consulta permitida',()=>{
  let calls=0
  const context=vm.createContext({NekoTaste,NekoClueData:()=>{calls++;return globalThis.NekoClueData()}})
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Resources/clues.js'),'utf8'),context)
  for(const text of [null,{},'', ' ', 'dos hermanos alquimistas, mi correo es uno@ejemplo.invalid', 'https://example.invalid/elf', 'a'.repeat(1001)]){
    assert.equal(context.NekoClues.search(text).length,0)
  }
  assert.equal(calls,0)
  context.NekoClues.search('Dos hermanos alquimistas')
  context.NekoClues.search('Un pirata')
  assert.equal(calls,1)
})
test('Si falta la proyección se conserva una lista vacía',()=>{
  const context=vm.createContext({NekoTaste})
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Resources/clues.js'),'utf8'),context)
  assert.equal(context.NekoClues.search('hermanos alquimistas').length,0)
})
test('Los identificadores y las referencias internas son válidos y únicos',()=>{
  const [docs,groups]=NekoClueData()
  assert.ok(docs.length>10000&&groups.length>100)
  assert.equal(new Set(docs.map(d=>d[0])).size,docs.length)
  for(const [label,pattern,codes] of groups){
    assert.ok(label&&pattern&&codes.length)
    let last=-1
    for(const code of codes){
      const i=code>>2
      assert.ok(Number.isSafeInteger(code)&&i>last&&!!docs[i])
      last=i
    }
  }
})
for(const prompt of [
  'hay una serie de dos hermanos que son alquimistas, como se llama?',
  'cómo se yama el anime de dos ermanos alkimistas',
  'Busco dos hermanos que son alquimistas',
  'Un par de hermanos que practican alqumia',
  'Eran dos herrmanos dedicados a la alquimia',
  'two brothers who practice alchemy',
  'The two alchemists are siblings'
])test('Identifica ambas adaptaciones · '+prompt,()=>{
  const rows=search(prompt,'series')
  assert.deepEqual(new Set(rows.slice(0,2).map(r=>r.title)), new Set(['Fullmetal Alchemist','Fullmetal Alchemist: Brotherhood']))
  assert.ok(rows.slice(0,2).every(r=>r.strong&&r.labels.length===2))
})
test('La fecha y el formato excluyen otras adaptaciones',()=>{
  for(const [year,title] of [[2003,'Fullmetal Alchemist'],[2009,'Fullmetal Alchemist: Brotherhood']]){
    const rows=search('hermanos alquimistas','series',year)
    assert.equal(rows[0].title,title)
    assert.ok(rows.every(r=>r.year===year))
  }
  const movies=search('hermanos alquimistas','movie')
  assert.ok(movies.every(r=>!['Fullmetal Alchemist','Fullmetal Alchemist: Brotherhood'].includes(r.title)))
})
for(const [prompt,format,title] of [
  ['un estudiante mata escribiendo nombres en una libreta','series','Death Note'],
  ['dos jóvenes cambian de cuerpo y un cometa','movie','Kimi no Na wa.'],
  ['a girl and a boy swap bodies, a comet','movie','Kimi no Na wa.'],
  ['humanos tras muros defendidos de titanes','series','Shingeki no Kyojin'],
  ['un espía adopta a una niña telépata y se casa con una asesina','series','Spy x Family'],
  ['una elfa maga que viaja después de derrotar al rey demonio','series','Sousou no Frieren'],
  ['niña cuyos padres se convierten en cerdos y trabaja en unos baños','movie','Sen to Chihiro no Kamikakushi'],
  ['dos hermanas y un espíritu del bosque','movie','Tonari no Totoro'],
  ['a bald hero beats his enemies with one punch','series','One Punch Man'],
  ['un detective que se convierte en niño','series','Meitantei Conan']
]) test('Pistas de trama · '+prompt,()=>{
  const rows=search(prompt,format)
  assert.ok(rows.length>0&&rows.length<=10)
  assert.equal(rows[0].title,title)
  assert.ok(rows[0].strong)
  assert.ok(rows.every((r,i)=>!i||rows[i-1].score>=r.score))
  assert.deepEqual(match(prompt,rows[0].id),rows[0])
})
test('La repetición de una sola pista no aporta detalles independientes',()=>{
  const words=['hermanos hermanos hermanos','brothers and sisters','un niño','una serie que vi hace tiempo','un anime de una escuela','magos con magia','dos hermanos sin alquimia','dos hermanos que no eran alquimistas']
  for(const text of words){
    const rows=search(text)
    assert.ok(rows.every(r=>!r.strong&&r.labels.length<=1),text)
  }
})
test('Puede evaluar una hipótesis del modelo que no entró entre las diez primeras',()=>{
  const [docs,groups]=NekoClueData()
  const ids=groups.find(row=>row[0]==='magia')[2]
  const offered=new Set(search('magia').map(r=>r.id))
  assert.equal(offered.size,10)
  const [id,title]=docs[ids.find(code=>!offered.has(docs[code>>2][0]))>>2]
  assert.ok(!offered.has(id))
  assert.equal(match('magia',id).title,title)
  assert.equal(match('magia',0),undefined)
  assert.equal(match('sin ninguna pista',id),undefined)
})
test('Los cruces por lote conservan el orden de la búsqueda y las coincidencias adicionales',()=>{
  const [docs,groups]=NekoClueData()
  const query='magia'
  const ids=groups.find(([label])=>label==='magia')[2].map(code=>docs[code>>2][0])
  const first=search(query)
  const rest=ids.filter(id=>!first.some(row=>row.id===id)).slice(0,5)
  const results=NekoClues.select(query,'any',0,[...rest,...rest])
  assert.deepEqual(results.slice(0,10),first)
  assert.equal(results.length,first.length+rest.length)
  for(const id of rest)assert.deepEqual(results.find(r=>r.id===id),match(query,id))
})
test('Una negación cercana también descarta un término con error ortográfico',()=>{
  const rows=search('Dos hermanos que no son alqimistas y practican voleibol')
  assert.ok(rows.some(row=>row.labels.includes('voleibol')))
  assert.ok(rows.every(row=>!row.labels.includes('alquimia')))
})
