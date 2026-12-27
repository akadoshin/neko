const test=require('node:test')
const assert=require('node:assert/strict')
for(const mod of ['taste','platforms','curator','catalog','knowledge','crunchy','library'])require('../Resources/'+mod+'.js')
const movie={year:2001,title:'Sen to Chihiro no Kamikakushi',type:'MOVIE',aliases:['Spirited Away'],exact:true,genres:['Fantasía'],themes:['Magia'],minutes:124}
const direct={source:'jk',slug:'viaje',title:'Spirited Away',type:'Película'}
const candidate={source:'av',slug:'spirited',title:movie.title,year:2001,type:'Película'}
const make=(items=[movie],overrides={})=>{
  const messages=[]
  const state={assistantAI:true,learning:false,remember:false,likes:[],dislikes:[],history:[],avoidGenres:[],...overrides}
  const k=NekoKnowledge.create({state,call:async(channel,payload)=>{
    assert.equal(channel,'knowledge')
    messages.push(JSON.parse(payload))
    return JSON.stringify({items})
  }})
  return {k,messages}
}
const always=()=>true
const search={intent:'search',format:'any'}
const alias=async k=>k.find('Spirited Away',search,[],always)
const original=globalThis.Catalog
function fixtures({episodes=['1'],year=2001}={}){
  globalThis.Catalog={...original,aliasCandidates:async q=>({items:q===movie.title?[candidate]:[]}),
    series:async(slug,source)=>({...slug==='viaje'?direct:candidate,year,source,slug}),
    episodes:async show=>({items:episodes.map(number=>({...show,number}))})}
}
test('Un alias se une a la edición verificada, incluso si el listado oculta el año',async()=>{
  fixtures()
  const {k}=make()
  const live=await alias(k)
  assert.equal(live.length,1)
  assert.equal(live[0].runtime,'124 min')
  assert.equal(live[0].indexType,'alias')
  const rows=await k.reconcile(live,[direct,candidate],always)
  assert.equal(rows.length,1)
  assert.ok(rows[0].slug)
  assert.deepEqual(rows[0].themes,['Magia'])
})
test('Un alias no inventa fichas sin episodios ni une remakes',async()=>{
  fixtures({episodes:[]})
  const {k}=make()
  assert.deepEqual(await alias(k),[])
  fixtures({year:2002})
  assert.deepEqual(await alias(k),[])
  fixtures()
  const live=await alias(k)
  assert.equal((await k.reconcile(live,[{...direct,year:2020}],always)).length,2)
})
test('Se validan año, formato y temporada en la ampliación de la ficha',()=>{
  for(const diff of [{year:2005},{type:'Serie'},{title:movie.title+' Season 2'},{isAdult:true},{source:'hl'},{source:'ht'}]){
    const row={...candidate,...diff}
    assert.equal(NekoKnowledge.merge(row,movie),row)
  }
})
test('Enriquecer grupos no comunica fuentes privadas, historial ni sinopsis',async()=>{
  const {k,messages}=make([{...movie,at:0}])
  const item={...candidate,summary:'Nunca saldrá del motor de perfiles'}
  await k.learn([item,item,{...direct,source:'hl'},{...direct,adult:true}])
  await k.learn([item])
  assert.deepEqual(messages,[{op:'lookup',names:[candidate.title]}])
  assert.ok(k.decorate(item).themes.includes('Magia'))
})
test('Señales de perfil y texto privado quedan fuera del mensaje de búsqueda',async()=>{
  fixtures()
  const {k,messages}=make([],{assistantAI:false,likes:[direct]})
  await k.find('Quiero viajar en el tiempo',{intent:'recommend',format:'series'},[],always)
  await k.find('user@example.org',search,[],always)
  await k.find('Consulta cancelada',search,[],()=>false)
  assert.equal(messages.length,1)
  assert.equal(messages[0].semantic,false)
  assert.ok(!JSON.stringify(messages).includes('Spirited'))
})
test('La preferencia de formato no anula una petición de los dos formatos',()=>{
  const text='Quiero series y películas'
  const local=NekoTaste.plan(text)
  assert.equal(NekoCurator.combine(local,{format:'movie',intent:'recommend'},text).format,'any')
})
test('Una alerta de progreso antiguo no devuelve historiales al perfil',()=>{
  globalThis.initialState={saved:[direct],history:[]}
  globalThis.nekoImport={hasProgress:true}
  const shelf=NekoLibrary.open()
  assert.equal(shelf.hasProgress(),true)
  assert.deepEqual(shelf.state.history,[])
  shelf.clear()
  assert.equal(shelf.hasProgress(),false)
  assert.deepEqual(shelf.state.saved,[direct])
  delete globalThis.nekoImport
  delete globalThis.initialState
})
test('El índice de sesión encuentra fichas posteriores a la edición pública sin retener historial ni reproductores',()=>{
  const state={learning:true}
  const recent=NekoKnowledge.liveIndex(state)
  const item={...candidate,year:new Date().getFullYear(),summary:'Un grupo de aprendices de repostería.',seconds:71,embeds:['no'],title:'Serie nueva'}
  recent.add([item,{...item,source:'ht'}, {...item,source:'hl'},{...item,source:'tio',isAdult:true}])
  assert.equal(recent.size,1)
  const [found]=recent.search('reposteria')
  assert.equal(found.title,item.title)
  assert.ok(!found.seconds&&!found.embeds)
  recent.add([{...item,summary:'Aventuras en la naturaleza'}])
  assert.equal(recent.search('repostería').length,0)
  assert.equal(recent.search('naturaleza').length,1)
  state.learning=false
  assert.deepEqual(recent.search('naturaleza'),[])
  recent.clear()
  assert.equal(recent.size,0)
})
test('El índice de sesión retira sus términos al expulsar la ficha más antigua',()=>{
  const recent=NekoKnowledge.liveIndex({learning:true})
  recent.add(Array.from({length:513},(_,i)=>({...candidate,slug:'obra-'+i,title:'Título '+i,summary:i?'':'primogénita'})))
  assert.equal(recent.size,512)
  assert.equal(recent.search('primogénita').length,0)
})

test('Un deseo sobre el ánimo no es una petición de analizar el perfil',()=>{
  for(const q of ['Me gustaría reír y sentir que todavía podemos cambiar','Hoy me apetece desconectar','Quisiera volver a sonreír','Necesito distraerme','Tengo ganas de llorar','Quiero emocionarme']){
    const local=NekoTaste.plan(q)
    assert.equal(local.intent,'recommend',q)
    for(const intent of ['taste','continue','saved'])assert.equal(NekoCurator.combine(local,{intent},q).intent,'recommend',q)
  }
  assert.equal(NekoTaste.plan('¿Qué géneros me gustan?').intent,'taste')
})
