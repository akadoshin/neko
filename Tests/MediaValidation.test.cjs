const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const file of ['catalog','routing','explore-index','explore','standby'])require('../Resources/'+file+'.js')

const episode={source:'jk',slug:'one-piece',number:'1151'}
const media=duration=>({duration,readyState:1})
test('The index supplies runtime for One Piece 1151 even from history',()=>{
  const limits=NekoStandby.bounds({...episode,duration:240,seconds:5})
  assert(NekoStandby.wrong(media(240),limits))
  assert(NekoStandby.wrong(media(596),limits))
  for(const length of [1320,1440,2640])assert(!NekoStandby.wrong(media(length),limits))
  assert(!NekoStandby.wrong({duration:240,readyState:0},limits))
})
test('Matching backup editions inherit original runtime',()=>{
  const other={source:'av',slug:'otra-edicion',number:'1151'}
  assert(NekoStandby.wrong(media(240),NekoStandby.bounds(other,episode)))
  assert(!NekoStandby.wrong(media(240),NekoStandby.bounds(other)))
  assert(!NekoStandby.wrong(media(240),NekoStandby.bounds({...episode,source:'tio'})))
})
test('Full movie length cannot serve as each part minimum',()=>{
  const film={presentation:'parts',runtime:'2 h 20 min',number:1}
  assert(!NekoStandby.wrong(media(600),NekoStandby.bounds(film)))
  assert(!NekoStandby.wrong(media(240),NekoStandby.bounds({...episode,number:'1151.5'})))
  assert(!NekoStandby.wrong(media(35),NekoStandby.bounds({presentation:'single',runtime:'1 min',number:1})))
})
test('Unknown durations need usable metadata and a plausible runtime, including on standby',()=>{
  const unknown=NekoStandby.bounds({number:1})
  for(const length of [0,NaN,Infinity,6,15,30,45,60,90]){
    assert.equal(NekoStandby.measured(media(length),unknown),false)
  }
  assert.equal(NekoStandby.measured(media(1350),unknown),true)
  assert.equal(NekoStandby.measured({...media(1350),readyState:0},unknown),false)
  assert.equal(NekoStandby.measured(media(45),NekoStandby.bounds({number:1,runtime:'1 min'})),true)
  assert.equal(NekoStandby.measured(media(95),NekoStandby.bounds({number:1,presentation:'parts'})),true)
})
test('Pages with incorrect slugs or numbers are rejected before reading metadata',()=>{
  const wrong=path=>NekoStandby.wrongEpisode({URL:'https://jkanime.net/'+path},episode)
  assert.equal(wrong('one-piece/1151/?play=1'),false)
  assert.equal(wrong('one-piece/1150/'),true)
  assert.equal(wrong('otra/1151/'),true)
})
test('Disjoint seekable ranges do not imply buffered data',()=>{
  const media={currentTime:3,buffered:{length:3,start:i=>[0,36,54][i],end:i=>[13,41,75][i]}}
  assert.equal(NekoRouting.ahead(media),10)
  assert.equal(NekoRouting.ahead(media,15),0)
  assert.equal(NekoRouting.ahead(media,37),4)
  assert.equal(NekoRouting.ahead(media,55),20)
})
