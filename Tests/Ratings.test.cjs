const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/platforms.js')
require('../Resources/ratings.js')
const {summaries,identify}=NekoRatings
const show={source:'jk',slug:'luna',title:'Luna',year:2017,type:'Serie'}
const anime={id:41,idMal:62,title:{romaji:'Luna'},startDate:{year:2017},format:'TV',averageScore:81,
  stats:{scoreDistribution:[{amount:121},{amount:38}]},isAdult:false}
const mal={id:62,year:2017,format:'TV',score:8.04,scale:10,votes:202410}
const imdb={id:'tt1234567',votes:99000,score:8.4,scale:10,scope:'series',shared:false}
const av={source:'av',idMal:62,rating:{score:8.04,scale:10,votes:200910}}
test('Misma escala y un peso por fuente aunque haya millones de votos',()=>{
  const result=summaries(show,{entry:anime,imdb,mal})
  assert.equal(result.used,3)
  assert.ok(Math.abs(result.average-8.18)<.00001)
  assert.deepEqual(result.rows.map(row=>[row.key,row.votes]),[['imdb',99000],['mal',202410],['ani',159]])
})
test('La nota de MAL de AnimeAV1 y la coincidente de JK no vuelven a sumar',()=>{
  const result=summaries({...show,rating:{score:8.04,scale:10}},{entry:anime,imdb,mal,editions:[av,av]})
  assert.equal(result.used,3)
  assert.equal(result.rows.length,4)
  assert.equal(result.rows.at(-1).reference,true)
  assert.equal(result.rows.find(r=>r.key==='mal').votes,mal.votes)
  assert.equal(summaries(av,{entry:anime,editions:[av]}).used,2)
})
test('Las notas distintas del catálogo sí aportan al promedio',()=>{
  const result=summaries({...show,rating:{score:9,scale:10}},{entry:anime,imdb,mal})
  assert.equal(result.used,4)
  assert.ok(Math.abs(result.average-8.385)<.00001)
})
test('IMDb global solo informa para una temporada o una franquicia con varias entregas',()=>{
  for(const [title,shared] of [['Luna',true],['Luna 2nd Season',false],['Luna Parte 2',false]]){
    const result=summaries({...show,title},{entry:anime,imdb:{...imdb,shared}})
    assert.equal(result.rows[0].reference,true)
    assert.equal(result.average,8.1)
  }
})
test('Los largometrajes no heredan la nota de la serie',()=>{
  const film={...show,type:'Película'}
  const movie={...imdb,scope:'movie'}
  assert.equal(summaries(film,{imdb}).average,null)
  assert.equal(summaries(show,{imdb:movie}).average,null)
  assert.equal(summaries(film,{imdb:movie}).average,8.4)
})
test('Rechaza señales inválidas y no convierte datos ausentes en cero',()=>{
  for(const score of [-10,NaN,Infinity,'8',null,0,11]){
    assert.equal(summaries({...show,rating:{score,scale:10}},{mal:{...mal,score},imdb:{...imdb,score}}).average,null)
  }
  assert.equal(summaries(show,{imdb:{...imdb,id:'incorrecto'}}).average,null)
  assert.equal(summaries(show,{imdb:{...imdb,votes:0}}).average,null)
  assert.equal(summaries(show,{entry:{...anime,averageScore:null}}).average,null)
})
test('La coincidencia respeta año, formato, parte, ID y ambigüedad',()=>{
  assert.equal(identify(show,[anime]),anime)
  assert.equal(identify(show,[anime,{...anime,id:99,idMal:169}]),null)
  assert.equal(identify({...show,idMal:62},[anime,{...anime,id:99,idMal:169}]),anime)
  assert.equal(identify({...show,idMal:72},[anime]),null)
  assert.equal(identify({...show,year:1999},[anime]),null)
  assert.equal(identify({...show,type:'Película'},[anime]),null)
  assert.equal(identify({...show,title:'Luna 2nd Season'},[{...anime,synonyms:['Luna 2nd Season']}]),null)
  assert.equal(identify(show,[{...anime,isAdult:true}]),null)
  assert.equal(identify({...show,source:'official',id:'9'},[anime]),null)
  assert.equal(identify({...show,source:'official',id:'41'},[anime]),anime)
})
test('Una edición verificada puede aportar el ID de MAL si AniList no responde',()=>{
  const edition={source:'tio',idMal:62}
  assert.equal(summaries(show,{editions:[edition],mal}).used,1)
  assert.equal(summaries(show,{editions:[edition,{idMal:77}],mal}).used,0)
  for(const wrong of [{id:85},{format:'Movie'},{year:2018},{votes:-20}]){
    assert.equal(summaries(show,{editions:[edition],mal:{...mal,...wrong}}).used,0)
  }
})
test('Los títulos privados usan datos de su ficha y la media de episodios se identifica',()=>{
  for(const source of ['ht','hl'])assert.equal(identify({...show,source},[anime]),null)
  const data=summaries({...show,source:'ht',rating:{score:7.7,scale:10,episodes:2}},{entry:anime})
  assert.equal(data.used,1)
  assert.match(data.rows[0].detail,/2 episodios/)
  assert.equal(data.rows[0].votes,0)
})

