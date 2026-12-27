const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/data.js')
require('../Resources/hl.js')
require('../Resources/extra.js')
require('../Resources/ht.js')

function node(textContent='',attrs={},children={}){
  return {textContent,getAttribute:key=>attrs[key],querySelector:key=>children[key],querySelectorAll:key=>children[key]||[]}
}
globalThis.DOMParser=class {
  parseFromString(){return {createElement:()=>({set innerHTML(value){this.content=value}})}}
}

async function jk(value){
  const line=(label,value)=>node(label+' '+value,{},{span:node(label)})
  globalThis.getText=async()=>node('',{},{
    '.anime_info h3':node('Luna'),'#guardar-anime':node('',{'data-anime':'90'}),
    '.anime_data':node('',{},{li:[line('Puntuación:',value),line('Votos:','3048')]}),
    '.vot':node('3048'),'.card-badge':node('16'),'.star-rating':node('5')
  })
  return JKCatalog.series('luna')
}
test('JKAnime usa la nota de la ficha y separa los «me gusta» de los votos de la nota',async()=>{
  for(const value of ['8,03','8.03','8.03 / 10'])assert.deepEqual((await jk(value)).rating,{score:8.03,scale:10})
  for(const value of ['','0','N/A','-3','-','11','4/5','9.4 votos','10.1'])assert.equal((await jk(value)).rating,undefined)
})

function payload(values){
  const row={title:'Luna',slug:'luna',id:91,synopsis:'Adultos trabajando en una empresa.',episodes:[],...values}
  return 'type:"data",data:{media:'+JSON.stringify(row)+'}'
}
test('Las notas de AnimeAV1 y HentaiLA conservan la escala, la referencia de MAL y los votos reales',async()=>{
  globalThis.getExtraText=globalThis.getHLText=async()=>payload({malId:20,score:8.03,votes:2185384})
  for(const catalog of [AVCatalog,HLCatalog]){
    const show=await catalog.series('luna')
    assert.equal(show.idMal,20)
    assert.deepEqual(show.rating,{score:8.03,scale:10,votes:2185384})
  }
})

test('Los marcadores vacíos no se convierten en notas ni en recuentos',async()=>{
  for(const change of [{score:0,votes:0},{score:null},{score:4,votes:0},{score:11},{score:[9]},{score:true}]){
    globalThis.getExtraText=async()=>payload({malId:-9,...change})
    const show=await AVCatalog.series('luna')
    assert.equal(show.rating,undefined)
    assert.equal(show.idMal,undefined)
  }
  globalThis.getExtraText=async()=>payload({score:9.5,votes:-3})
  assert.deepEqual((await AVCatalog.series('luna')).rating,{score:9.5,scale:10})
})

async function tio(...urls){
  const lines=urls.map(url=>node("async function jikan(){const response=await fetch('"+url+"')}"))
  globalThis.getExtraText=async()=>node('',{},{
    '.anime-single h1':node('Luna'),'#score':node('N/A'),'.vote-num':node('7.8'),
    'script:not([src])':[node('var anime_info = ["42","luna","Luna"];\nvar episodes = [1];'),...lines]
  })
  return TioCatalog.series('luna')
}
test('TioAnime conserva el identificador de la consulta de Jikan sin interpretar el código ni las notas relacionadas',async()=>{
  const url='https://api.jikan.moe/v4/anime/'
  const show=await tio(url+'32281')
  assert.equal(show.idMal,32281)
  assert.equal(show.rating,undefined)
  for(const inputs of [[],[url+'0'],[url+'23?x=4'],[url+'1',url+'2'],[url.replace('.moe','.moe.test')+'20']]){
    assert.equal((await tio(...inputs)).idMal,undefined)
  }
})

test('La nota de Hentai.tv es la media de episodios únicos con datos, sin contar vistas, likes ni vídeos relacionados',async()=>{
  const entry=(ep,rating,titleSlug='luna')=>({
    title:'Luna',id:'e'+ep,titleId:'t1',slug:'luna-episode-'+ep,titleSlug,ep,rating,
    description:'Married adults at work',tags:['Romance'],embedUrl:'https://nhplayer.com/v/abc/',
    likes:313,dislikes:16,views:98542
  })
  const items=[entry(1,7.8),entry(2,9.2),entry(2,9.2),entry(3,0),entry(4,12),entry(5,10,'otra')]
  globalThis.getHTText=async()=>'<script>self.__next_f.push('+JSON.stringify([1,'2:'+JSON.stringify({items})+'\n'])+')</script>'
  const show=await HTCatalog.series('luna')
  assert.deepEqual(show.rating,{score:8.5,scale:10,episodes:2})
  assert.equal(show.total,4)
  assert.equal((await HTCatalog.episode('luna',1)).rating,undefined)
})
