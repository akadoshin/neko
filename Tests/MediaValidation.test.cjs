const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const file of ['catalog','routing','explore-index','explore','standby'])require('../Resources/'+file+'.js')

const episode={source:'jk',slug:'one-piece',number:'1151'}
const media=duration=>({duration,readyState:1})
test('El índice aporta la duración de One Piece 1151 incluso al abrir desde el historial',()=>{
  const limits=NekoStandby.bounds({...episode,duration:240,seconds:5})
  assert(NekoStandby.wrong(media(240),limits))
  assert(NekoStandby.wrong(media(596),limits))
  for(const length of [1320,1440,2640])assert(!NekoStandby.wrong(media(length),limits))
  assert(!NekoStandby.wrong({duration:240,readyState:0},limits))
})
test('La edición de respaldo recibe la duración de la ficha original por identidad',()=>{
  const other={source:'av',slug:'otra-edicion',number:'1151'}
  assert(NekoStandby.wrong(media(240),NekoStandby.bounds(other,episode)))
  assert(!NekoStandby.wrong(media(240),NekoStandby.bounds(other)))
  assert(!NekoStandby.wrong(media(240),NekoStandby.bounds({...episode,source:'tio'})))
})
test('La duración de una película completa no se usa como mínimo de cada parte',()=>{
  const film={presentation:'parts',runtime:'2 h 20 min',number:1}
  assert(!NekoStandby.wrong(media(600),NekoStandby.bounds(film)))
  assert(!NekoStandby.wrong(media(240),NekoStandby.bounds({...episode,number:'1151.5'})))
  assert(!NekoStandby.wrong(media(35),NekoStandby.bounds({presentation:'single',runtime:'1 min',number:1})))
})
test('Una página con el slug o número incorrectos se descarta antes de usar sus metadatos',()=>{
  const wrong=path=>NekoStandby.wrongEpisode({URL:'https://jkanime.net/'+path},episode)
  assert.equal(wrong('one-piece/1151/?play=1'),false)
  assert.equal(wrong('one-piece/1150/'),true)
  assert.equal(wrong('otra/1151/'),true)
})
test('La búsqueda en tramos separados no confunde una posición alcanzable con datos disponibles',()=>{
  const media={currentTime:3,buffered:{length:3,start:i=>[0,36,54][i],end:i=>[13,41,75][i]}}
  assert.equal(NekoRouting.ahead(media),10)
  assert.equal(NekoRouting.ahead(media,15),0)
  assert.equal(NekoRouting.ahead(media,37),4)
  assert.equal(NekoRouting.ahead(media,55),20)
})
