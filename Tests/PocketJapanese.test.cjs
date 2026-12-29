const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/pocketJapanese.js')

const es=NekoPocketJapanese(false),en=NekoPocketJapanese(true)

test('Both pocket editions share the same short, searchable Japanese entries',()=>{
  assert.deepEqual(es.groups.map(g=>g.id),['daily','reactions','people','anime'])
  assert.deepEqual(en.groups.map(g=>g.id),es.groups.map(g=>g.id))
  const all=es.search()
  assert.ok(all.length>=32&&all.length<=45)
  assert.equal(new Set(all.map(e=>e.id)).size,all.length)
  assert.deepEqual(es.search('  '),all)
  for(const book of [en,es]){
    assert.deepEqual(book.groups.flatMap(g=>book.search('',g.id)),book.search())
    for(const group of book.groups){
      assert.ok(group.label.length<=12)
      assert.ok(book.search('',group.id).length>=6)
    }
    for(const [index,row] of book.search().entries()){
      const {id,group,jp,romaji,meaning,note}=row
      assert.deepEqual(Object.keys(row).sort(),['group','id','jp','meaning','note','romaji'])
      assert.deepEqual([id,group,jp,romaji],['id','group','jp','romaji'].map(key=>all[index][key]))
      assert.ok(meaning.length&&meaning.length<=30&&note.length&&note.length<=55,id)
      assert.match(jp,/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u)
      for(const query of [jp,romaji])assert.equal(book.search(query)[0]?.id,id,query)
      assert.ok(book.search(meaning,group).some(e=>e.id===id),id)
    }
  }
})

test('Hearing the phrase, typing its reading and pasting captions give the same match',()=>{
  for(const [id,variants] of Object.entries({
    arigato:['ARIGATŌ','arigatou','arigató','arigato gozaimas','有難う','アリガトー','ｱﾘｶﾞﾄｳ'],
    ohayo:['¡Ojayó!','ohayou','おはようございます'],
    konnichiwa:['konichiwa','KONNICHIWA','こんにちは'],
    daijobu:['大丈夫？','daijōbu','daijoubu','daiyobu','だいじょうぶ','ダイジョーブ'],
    ganbatte:['がんばって','ｶﾞﾝﾊﾞｯﾃ','頑張って！','gambatte','ganbate'],
    'onii-chan':['Onii chan','onī-chan','お兄ちゃん','オニイチャン'],
    senpai:['Sempai','センパイ','先輩'],
    seiyu:['seiyū','seiyuu','セイユウ','声優'],
    'jikai-yokoku':['じかい よこく','次回予告','jikai-yokoku'],
    netabare:['ネタバレ','ねたばれ']
  })){
    for(const query of variants)assert.equal(es.search(query)[0]?.id,id,query)
  }
  assert.deepEqual(es.search('かんはって'),[])
})

test('Bilingual search favors the exact gloss, honors the category and keeps the display language',()=>{
  assert.equal(en.search('gracias')[0].meaning,'Thanks')
  assert.equal(es.search('welcome back')[0].id,'okaeri')
  assert.equal(en.search('SUBTITULOS','anime')[0].meaning,'Subtitles')
  assert.equal(es.search('animo')[0].id,'ganbatte')
  for(const query of ['sugoi','genial','amazing','chevere'])assert.equal(es.search(query)[0].id,'sugoi')
  assert.equal(es.search('doblaje')[0].id,'fukikae')
  assert.equal(es.search('colegas')[0].id,'otsukaresama')
  assert.deepEqual(es.search('senpai','anime'),[])
  assert.deepEqual(es.search('','missing'),[])
  assert.deepEqual(es.search('.*?'),[])
  assert.deepEqual(es.search('unmatchedtext'),[])
})

test('The same translation before and after a meal retains both usage notes in order',()=>{
  const [before,after]=en.search('gracias por la comida')
  assert.equal(before.id,'itadakimasu')
  assert.match(before.note,/before/)
  assert.equal(after.id,'gochisosama')
  assert.match(after.note,/After/)
})
