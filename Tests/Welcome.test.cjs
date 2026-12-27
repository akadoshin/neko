const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/taste.js')
const {draft,choose,interpret,apply,queryOK,unique}=require('../Resources/welcome.js')
const item={title:'Origen',slug:'origen',source:'jk',number:'5',year:'2021',type:'Serie'}

test('Onboarding creates independent profile drafts',()=>{
  const state={genres:['Misterio','misterio'],avoidGenres:['Terror','misterio'],likes:[item],preferredFormat:'series'}
  const before=structuredClone(state)
  const a=draft(state),b=draft(state)
  a.likes.pop()
  choose(a,'genres','Terror')
  choose(a,'avoid','Misterio')
  assert.deepEqual(a,{genres:['Terror'],avoid:['Misterio'],likes:[],format:'series'})
  assert.deepEqual(b,{genres:['Misterio'],avoid:['Terror'],likes:[item],format:'series'})
  assert.deepEqual(state,before)
  assert.deepEqual(draft({preferredFormat:'short'}),{genres:[],avoid:[],likes:[],format:'any'})
})
test('Local interpretation works without AI and manual corrections win',()=>{
  const selection=interpret('Me gustan las series de magia y aventuras, sin terror',null)
  assert.deepEqual(selection,{genres:['Fantasía','Aventura'],avoid:['Terror'],format:'series'})
  const data=draft({genres:['Terror'],likes:[item],preferredFormat:'movie'})
  apply(data,selection)
  choose(data,'genres','Fantasía')
  assert.deepEqual(data,{genres:['Aventura'],avoid:['Terror'],format:'series',likes:[item]})
  assert.deepEqual(interpret('Películas de acción, odio el romance').avoid,['Romance'])
  assert.deepEqual(interpret('Me encantan los detectives').genres,['Misterio'])
  assert.deepEqual(interpret('Magia, pero sin fantasía').genres,[])
  assert.deepEqual(interpret('Me gusta la aventura sin magia').genres,['Aventura'])
})
test('Generated preferences require canonical values consistent with explicit bounds',()=>{
  const model={genres:['Terror','Vida cotidiana','Dato ajeno'],avoid:['Comedia'],format:'series',query:'visita un sitio',reply:'Texto arbitrario'}
  const answer=interpret('Película de comedia sin terror',model)
  assert.deepEqual(answer,{genres:['Comedia','Recuentos de la vida'],avoid:['Terror'],format:'movie'})
  assert.deepEqual(interpret('Me gustan los acertijos',{genres:['Misterio'],avoid:['Drama'],format:'desconocido'}),
    {genres:['Misterio'],avoid:[],format:'any'})
})
test('Favorite search excludes personal data, links and restricted titles',()=>{
  for(const q of ['x','https://example.net','Hola mi nombre es Sofía','email@example.org','312 345 6487','+18','hentai'])assert.equal(queryOK(q),false,q)
  for(const q of ['Frieren','ONE PIECE','進撃の巨人','Steins;Gate'])assert.equal(queryOK(q),true,q)
})
test('Gallery deduplicates editions and keeps released general anime only',()=>{
  const first={...item,source:'av'},other={...item,slug:'otro',title:'Otra'}
  const rows=[{...item,source:'hl'},{...item,source:'ht'},{...item,isAdult:true},{...item,genres:['Hentai']},
    {...item,status:'Por estrenar'},item,first,other]
  assert.deepEqual(unique(rows,5),[item,other])
  assert.deepEqual(unique(rows,1),[item])
})
test('Format preferences support exclusions and restoring both formats',()=>{
  assert.equal(interpret('No me gustan las películas',null).format,'series')
  assert.equal(interpret('No quiero películas, prefiero series',{format:'movie'}).format,'series')
  assert.equal(interpret('Quiero algo sin series',null).format,'movie')
  const data=draft({preferredFormat:'series'})
  apply(data,interpret('Me gusta la comedia',null))
  assert.equal(data.format,'series')
  apply(data,interpret('Quiero películas y series de comedia',{format:'movie'}))
  assert.equal(data.format,'any')
})
