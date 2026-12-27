const test=require('node:test')
const assert=require('node:assert/strict')
for(const f of ['taste','mika','radar'])require('../Resources/'+f+'.js')

function el(tag,className='',label=''){
  return {tag,className,dataset:{},children:[],isConnected:true,
    get firstElementChild(){return this.children[0]},
    get childElementCount(){return this.children.length},
    get textContent(){return label+this.children.map(n=>n.textContent).join(' ')},
    set textContent(value){this.children=[];label=value},
    append(...nodes){this.children.push(...nodes)},
    prepend(...nodes){this.children.unshift(...nodes)},
    replaceChildren(...nodes){label='';this.children=nodes},
    setAttribute(key,value){this[key]=value},
    querySelector(selector){
      const match=n=>selector==='details[open]'?n.tag==='details'&&n.open:n.tag===selector
      return this.children.find(match)||this.children.map(n=>n.querySelector(selector)).find(Boolean)
    },
    focus(){this.focused=true},
    after(n){this.next=n},
    remove(){this.isConnected=false},
    find(name){return this.className.split(' ').includes(name)?this:this.children.map(n=>n.find(name)).find(Boolean)}
  }
}
// Only the summary of a folded disclosure participates in the primary reading.
function visible(node){
  if(!node||node.hidden||!node.isConnected)return []
  const children=node.tag==='details'&&!node.open?node.children.filter(n=>n.tag==='summary'):node.children
  return [node,...children.flatMap(visible)]
}
function primary(panel){
  return visible(panel).filter(n=>n.className.split(' ').includes('nr-line')).map(n=>n.textContent.trim()).filter(Boolean)
}
const local='La amistad da forma a una travesía de verano.'
const remote='La búsqueda de un templo pone a prueba una amistad de verano.'
const assessment={managed:true,provider:'openai',http:200,model:'gpt-5.4-mini',tokensIn:324,tokensOut:65,
  themes:['Amistad','Superación'],line:remote}
const summary='En un pueblo perdido dos amigas exploran las ruinas de un templo que aparece cuando baja el nivel de la laguna.'
const card={title:'La laguna',year:2023,type:'Película',genres:['Aventura','Fantasía'],summary}
function fixture({overrides={},respond=async()=>'{}',active=true,reviews,analyze,cached=active?{line:local}:null}={}){
  const calls=[]
  const item={...card,slug:'laguna',source:'jk',studio:'privado',watchUrl:'privado',rating:8,seenAt:2023,...overrides}
  const state={genres:['Drama'],avoidGenres:['Terror'],likes:[{slug:'a',title:'privado'}],assistantAI:active,history:[],saved:[]}
  const line=el('div')
  const radar={annotate:()=>cached,decorate:item=>item,analyze}
  const reader=NekoRadar.reader({el,icon:key=>el('svg',key),item,line,radar,state,reviews,
    call:async(key,body)=>{calls.push([key,body]);return body==='stop'?'{}':respond(JSON.parse(body))},
    persist:()=>{throw Error('Do not save the second opinion')}
  })
  const panel=line.next
  const find=key=>panel.find('nr-cloud'+key)
  const deepen=panel.find('nr-deepen')
  return {calls,reader,panel,line,item,state,find,deepen}
}
test('Mika sends only public title data for deeper analysis',async()=>{
  const {calls,reader,panel,deepen,find,item,state}=fixture({overrides:{year:'2023'}})
  const before=JSON.stringify({item,state})
  assert.match(find('').textContent,/Mika en línea/)
  assert.match(deepen['aria-description'],/ficha pública.*OpenAI o Anthropic/)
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
test('Invalid, private and mature titles omit external analysis',()=>{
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
test('Click revalidates content and omits unknown years',async()=>{
  const {item,calls,deepen}=fixture({overrides:{year:null}})
  item.adult=true
  await deepen.onclick()
  assert.equal(calls.length,0)
  item.adult=false
  await deepen.onclick()
  assert.equal('year' in JSON.parse(calls[0][1]),false)
})
test('Disabling AI blocks external analysis',()=>{
  const {find,calls}=fixture({active:false})
  assert.equal(find(''),undefined)
  assert.deepEqual(calls,[])
})
test('Cancellation avoids errors and leaves other analysis active',async()=>{
  const {reader,deepen,find,calls}=fixture({respond:async()=>'{}'})
  await deepen.onclick()
  assert.equal(find('-status').textContent,'')
  assert.equal(find('-results').textContent,'')
  assert.equal(deepen.disabled,false)
  reader.cancel()
  assert.equal(calls.length,1)
})
test('Double clicks trigger once and closing cancels once',async()=>{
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
test('Messaging rejects non-data replies and sanitizes errors',async()=>{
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
test('Disabling cloud before deeper analysis prevents querying',async()=>{
  const {state,calls,deepen}=fixture()
  state.assistantCloud=false
  await deepen.onclick()
  assert.equal(calls.length,0)
})
test('Exhausted session quota preserves local analysis',async()=>{
  const error=JSON.stringify({error:'Identificador privado',code:'quota'})
  const {deepen,find,panel,calls}=fixture({respond:async()=>error})
  await deepen.onclick()
  assert.equal(calls.length,1)
  assert.match(find('-status').textContent,/cupo/)
  assert.doesNotMatch(find('-status').textContent,/Identificador/)
  assert.equal(panel.find('nr-line').textContent,local)
})

test('A managed reading replaces the primary line and keeps its origin available on demand',async()=>{
  for(const reply of [assessment,{...assessment,cached:true,provider:'anthropic',model:'claude-haiku-5-5'}]){
    const {panel,find,deepen,calls}=fixture({respond:async()=>JSON.stringify(reply)})
    assert.deepEqual(primary(panel),[local])
    await deepen.onclick()
    const reading=find('-reading')
    assert.equal(reading.dataset.provider,reply.provider)
    assert.equal(reading.dataset.model,reply.model)
    assert.equal(reading.dataset.cached,String(!!reply.cached))
    const origin=reading.find('nr-engine')
    assert(origin.textContent.includes(reply.model))
    assert(!origin.open)
    assert.deepEqual(primary(panel),[remote])
    assert(!visible(panel).includes(deepen))
    await deepen.onclick()
    assert.equal(calls.length,1)
    assert.equal(find('-status').textContent,'')
  }
})

test('The visible reading stays stable when ratings arrive or change',()=>{
  let data
  const {reader,panel}=fixture({reviews:{summary:()=>data}})
  assert.deepEqual(primary(panel),[local])
  data={rows:[{label:'IMDb',value:8.2},{label:'MyAnimeList',value:8.4}],average:8.3,
    panel:{count:8,median:9,spread:1}}
  reader.refresh()
  const context=panel.find('nr-context')
  assert.equal(context.tag,'details')
  assert(!context.open)
  assert.match(context.find('nr-score').textContent,/8,3\/10.*2 fuentes/)
  assert.match(context.find('nr-evidence').textContent,/9,0/)
  assert.deepEqual(primary(panel),[local])
  context.open=true
  data={rows:[data.rows[0],{label:'Mirror',value:8.2,reference:true}],average:8.2,panel:null}
  reader.refresh()
  assert.equal(context.open,true)
  assert.match(context.find('nr-score').textContent,/8,2\/10.*1 de 2 fuentes\b/)
  assert.doesNotMatch(context.textContent,/9,0/)
})

test('A deeper reading preserves the open disclosure and lets Escape close the innermost layer first',async()=>{
  const {reader,panel,deepen}=fixture({respond:async()=>JSON.stringify(assessment)})
  const context=panel.find('nr-context')
  context.open=true
  await deepen.onclick()
  assert.equal(panel.find('nr-context'),context)
  assert(context.open)
  const origin=context.find('nr-engine')
  origin.open=true
  assert.equal(reader.collapse(),true)
  assert(!origin.open)
  assert(origin.querySelector('summary').focused)
  assert(context.open)
  assert.equal(reader.collapse(),true)
  assert(!context.open)
  assert(context.querySelector('summary').focused)
  assert.equal(reader.collapse(),false)
  assert.deepEqual(primary(panel),[remote])
})

test('A local rating without AI is clearly attributed to the catalog',()=>{
  const {panel,reader}=fixture({active:false,reviews:{summary:()=>({rows:[{label:'IMDb',value:8.2}],average:8.2})}})
  assert.equal(panel.find('nr-engine').textContent,'Datos de catálogo')
  assert.equal(panel.find('nr-empty').hidden,true)
  assert.equal(panel.find('nr-context').hidden,false)
  reader.cancel()
})

test('Missing synopsis and ratings do not create an empty accordion or offer online analysis',()=>{
  const {panel,reader,calls,deepen}=fixture({active:false,overrides:{summary:'',genres:[],rating:null}})
  reader.refresh()
  assert.equal(deepen,undefined)
  assert.deepEqual(calls,[])
  assert.deepEqual(primary(panel),[])
  assert(!visible(panel).some(node=>node.tag==='details'))
  assert.doesNotMatch(panel.textContent,/undefined|NaN|Leyendo la sinopsis/)
})

function pendingLocal(t,options={}){
  const previous=globalThis.companionStatus
  globalThis.companionStatus='available'
  t.after(()=>{
    if(previous===undefined)delete globalThis.companionStatus
    else globalThis.companionStatus=previous
  })
  let resolve,started=false
  const pending=new Promise(done=>{resolve=done})
  const view=fixture({...options,cached:null,analyze:()=>{started=true;return pending}})
  assert(started)
  return {...view,finish:async()=>{
    resolve({line:local,themes:['Amistad']})
    await new Promise(done=>setImmediate(done))
  }}
}

test('A slower on-device result cannot revive a loading status or overwrite the online reading',async t=>{
  const {reader,panel,deepen,finish}=pendingLocal(t,{respond:async()=>JSON.stringify(assessment)})
  await deepen.onclick()
  assert.deepEqual(primary(panel),[remote])
  assert.doesNotMatch(panel.textContent,/Leyendo la sinopsis/)
  await finish()
  reader.refresh()
  assert.deepEqual(primary(panel),[remote])
  assert.doesNotMatch(panel.textContent,/Leyendo la sinopsis/)
})

test('An invalid online result leaves the delayed local reading usable and allows retry',async t=>{
  let reply={...assessment,managed:false}
  const {panel,find,deepen,finish}=pendingLocal(t,{respond:async()=>JSON.stringify(reply)})
  await deepen.onclick()
  await finish()
  assert.equal(find('-reading'),undefined)
  assert.equal(deepen.disabled,false)
  assert.deepEqual(primary(panel),[local])
  assert.doesNotMatch(panel.textContent,/gpt-5|La búsqueda de un templo/)
  reply=assessment
  await deepen.onclick()
  assert.deepEqual(primary(panel),[remote])
  assert.equal(find('-status').textContent,'')
})

test('Closing during both requests cancels each once and ignores late replies',async t=>{
  let complete
  const {reader,deepen,panel,calls,finish,find}=pendingLocal(t,{respond:()=>new Promise(done=>{complete=done})})
  const sent=deepen.onclick()
  reader.cancel()
  reader.cancel()
  assert.deepEqual(calls.filter(([,body])=>body==='stop').map(([key])=>key).sort(),['companion','secondOpinion'])
  complete(JSON.stringify(assessment))
  await Promise.all([sent,finish()])
  assert(!panel.isConnected)
  assert.equal(find('-reading'),undefined)
  assert.doesNotMatch(panel.textContent,/La búsqueda de un templo|La amistad da forma/)
})
