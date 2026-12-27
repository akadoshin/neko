const test=require('node:test')
const assert=require('node:assert/strict')
for(const f of ['taste','mika','radar'])require('../Resources/'+f+'.js')

function el(tag,className='',label=''){
  return {tag,className,children:[],isConnected:true,
    get firstElementChild(){return this.children[0]},
    get childElementCount(){return this.children.length},
    get textContent(){return label+this.children.map(n=>n.textContent).join(' ')},
    set textContent(value){this.children=[];label=value},
    append(...nodes){this.children.push(...nodes)},
    prepend(...nodes){this.children.unshift(...nodes)},
    replaceChildren(...nodes){label='';this.children=nodes},
    setAttribute(key,value){this[key]=value},
    after(n){this.next=n},
    remove(){this.isConnected=false},
    find(name){return this.className===name?this:this.children.map(n=>n.find(name)).find(Boolean)}
  }
}
const local='La amistad da forma a una travesía de verano.'
const summary='En un pueblo perdido dos amigas exploran las ruinas de un templo que aparece cuando baja el nivel de la laguna.'
const card={title:'La laguna',year:2023,type:'Película',genres:['Aventura','Fantasía'],summary}
function fixture({overrides={},respond=async()=>'{}',active=true}={}){
  const calls=[]
  const item={...card,slug:'laguna',source:'jk',studio:'privado',watchUrl:'privado',rating:8,seenAt:2023,...overrides}
  const state={genres:['Drama'],avoidGenres:['Terror'],likes:[{slug:'a',title:'privado'}],assistantAI:active,history:[],saved:[]}
  const line=el('div')
  const radar={annotate:()=>active?{line:local}:null,decorate:item=>item}
  const reader=NekoRadar.reader({el,icon:key=>el('svg',key),item,line,radar,state,
    call:async(key,body)=>{calls.push([key,body]);return body==='stop'?'{}':respond(JSON.parse(body))},
    persist:()=>{throw Error('No se debe guardar la segunda opinión')}
  })
  const panel=line.next
  const find=key=>panel.find('nr-cloud'+key)
  const [deepen]=find('-controls')?.children||[]
  return {calls,reader,panel,line,item,state,find,deepen}
}
test('Mika envía automáticamente solo la ficha pública al profundizar',async()=>{
  const {calls,reader,panel,deepen,find,item,state}=fixture({overrides:{year:'2023'}})
  const before=JSON.stringify({item,state})
  assert.match(find('').textContent,/Mika en línea/)
  assert.doesNotMatch(find('').textContent,/cargos|clave|cuenta conectada/)
  assert.equal(deepen.textContent.trim(),'Profundizar')
  assert.equal(find('-controls').childElementCount,1)
  assert.deepEqual(calls,[])
  await deepen.onclick()
  assert.equal(calls[0][0],'secondOpinion')
  assert.deepEqual(JSON.parse(calls[0][1]),{...card,provider:'mika'})
  assert.equal(find('-results').children.length,0)
  reader.refresh()
  assert.equal(panel.find('nr-line').textContent,local)
  assert.equal(JSON.stringify({item,state}),before)
  reader.cancel()
  assert.equal(calls.length,1)
})
test('No se ofrece lectura externa para fichas inválidas, privadas ni de adultos',()=>{
  for(const overrides of [
    {source:'hl'},{source:'ht'},{isAdult:true},{genres:['Ecchi']},{title:'18+'},{summary:'Breve'},
    {summary:'x'.repeat(1801)},{summary:summary+' https://dominio.test'},{summary:summary+' Mi correo es privado.'},
    {summary:summary+' 3 21 4444'},{summary:summary+'\n'},{year:'197x'},{year:1899},{year:9999},
    {genres:[]},{genres:['Aventura',null]},{genres:['a'.repeat(51)]},{genres:Array(15).fill('Aventura')},{type:'clip'},{title:'<script>'}
  ]){
    const {find,calls}=fixture({overrides})
    assert.equal(find(''),undefined)
    assert.equal(calls.length,0)
  }
})
test('Comprueba de nuevo el contenido al hacer clic y omite el año si no está disponible',async()=>{
  const {item,calls,deepen}=fixture({overrides:{year:null}})
  item.adult=true
  await deepen.onclick()
  assert.equal(calls.length,0)
  item.adult=false
  await deepen.onclick()
  assert.equal('year' in JSON.parse(calls[0][1]),false)
})
test('La IA desactivada impide abrir el análisis externo',()=>{
  const {find,calls}=fixture({active:false})
  assert.equal(find(''),undefined)
  assert.deepEqual(calls,[])
})
test('Cancelar la operación no genera un error ni detiene otra lectura',async()=>{
  const {reader,deepen,find,calls}=fixture({respond:async()=>'{}'})
  await deepen.onclick()
  assert.equal(find('-status').textContent,'')
  assert.equal(find('-results').textContent,'')
  assert.equal(deepen.disabled,false)
  reader.cancel()
  assert.equal(calls.length,1)
})
test('Un doble clic no duplica la acción y el cierre cancela una única vez',async()=>{
  let finish
  const {reader,deepen,find,calls}=fixture({respond:()=>new Promise(resolve=>{finish=resolve})})
  const first=deepen.onclick()
  await deepen.onclick()
  assert.equal(calls.length,1)
  reader.cancel()
  reader.cancel()
  assert.equal(calls.length,2)
  assert.deepEqual(calls[1],['secondOpinion','stop'])
  finish('{}')
  await first
  assert.equal(find('-results').children.length,0)
  await deepen.onclick()
  assert.equal(calls.length,2)
})
test('El mensajero ignora respuestas que no son datos y protege los mensajes de error',async()=>{
  for(const raw of ['not-json','null','<script>','{"error":"<img>"}']){
    const {deepen,find,panel}=fixture({respond:async()=>raw})
    await deepen.onclick()
    assert.equal(deepen.disabled,false)
    assert.equal(find('-results').textContent,'')
    assert.equal(panel.find('nr-line').textContent,local)
    assert.match(find('-status').textContent,/No pude completar/)
    assert.doesNotMatch(find('-status').textContent,/</)
  }
})
test('Desactivar la nube antes de profundizar impide la consulta',async()=>{
  const {state,calls,deepen}=fixture()
  state.assistantCloud=false
  await deepen.onclick()
  assert.equal(calls.length,0)
})
test('El lector conserva el análisis local si la sesión agotó su cupo',async()=>{
  const error=JSON.stringify({error:'Identificador privado',code:'quota'})
  const {deepen,find,panel,calls}=fixture({respond:async()=>error})
  await deepen.onclick()
  assert.equal(calls.length,1)
  assert.match(find('-status').textContent,/cupo/)
  assert.doesNotMatch(find('-status').textContent,/Identificador/)
  assert.equal(panel.find('nr-line').textContent,local)
})
