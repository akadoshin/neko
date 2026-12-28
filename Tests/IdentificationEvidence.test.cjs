const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const module of ['locale','platforms','taste','clues-data','clues','plot-words','explore-index','identify','mika']){
  require('../Resources/'+module+'.js')
}
const clue='hay una serie de un monje y un man que parece jesus, como se llama?'
const next='creo se llama sait algo'
const evidence=(text,extra)=>NekoIdentify.evidence({text,call:assert.fail,...extra})

test('Spanish clue selects the OVA even though the matching alias and synopsis are on the film',async()=>{
  const {prepare}=await import('../Deploy/inference.mjs')
  for(const text of [clue,clue+' · '+next,clue+' · creo se llama saint algo']){
    const rows=await evidence(text)
    assert.equal(rows.length,1)
    const [{item,confidence}]=rows
    assert.equal(confidence,'strong')
    assert.equal(item.title,'Saint☆Onii-san')
    assert.equal(item.slug,'saintonii-san')
    assert.equal(item.type,'OVA')
    assert.equal(item.total,2)
    assert.equal(+item.year,2012)
    assert.ok(item.aliases.includes('Saint☆Young Men'))
    assert.ok(!item.aliases.includes('Las Vacaciones de Jesús y Buda'))
    const outbound=NekoMika.evidence(rows)
    assert.equal(outbound.length,1)
    assert.match(outbound[0].summary,/Related adaptation Las Vacaciones de Jesús y Buda/)
    assert.doesNotMatch(JSON.stringify(outbound),/monje|sait algo|saintonii-san|jk/)
    assert.doesNotThrow(()=>prepare({mode:'dialogue',provider:'mika',hint:'identify',question:text,evidence:outbound}))
  }
})

test('An explicit year and format stay authoritative across related editions',async()=>{
  const [movie]=await evidence(clue.replace('serie','película')+' · la de 2013')
  assert.equal(movie.item.slug,'saintonii-san-movie')
  assert.equal(+movie.item.year,2013)
  assert.equal((await evidence(clue+' · la de 2012'))[0].item.slug,'saintonii-san')
  assert.deepEqual(await evidence(clue+' · la de 2013'),[])
  assert.deepEqual(await evidence(clue+' · la de 1998'),[])
  assert.deepEqual(await evidence(clue,{format:'other'}),[])
})

test('A fuzzy title fragment requires independent plot support and never fabricates a match',async()=>{
  for(const text of ['internet · creo se llama laim algo','internet · creo se llama layn algo',
      'What is the anime with a girl in a parallel internet universe, I think the title started with Layn?']){
    const [row]=await evidence(text)
    assert.equal(row.item.title,'Serial Experiments Lain')
    assert.equal(row.confidence,'candidate')
  }
  for(const text of [next,'creo se llama lain algo','una serie donde hay un monje','un anime de dos hermanos',
      'un chico con pelo verde','monje que no era Jesús · '+next,clue+' · no era Saint']){
    assert.deepEqual(await evidence(text),[],text)
  }
  assert.equal((await evidence(clue+' · creo se llama naruto algo'))[0]?.confidence,'candidate')
})

test('A film with a verified plot retains its path outside the Explore snapshot',async()=>{
  const [row]=await evidence('Busco la película donde hay bandas de motociclistas en Tokio y Tetsuo consigue poderes psíquicos y su amigo Kaneda intenta detenerlo')
  assert.equal(row.item.slug,'akira')
  assert.equal(row.item.title,'Akira')
  assert.equal(+row.item.year,1988)
  assert.notEqual(row.confidence,'strong')
})

test('Independent support for the original and a later edition survives a close ranking',async()=>{
  const q='como se yama la serie d dos ermanos alkímistas que buscan la piedra filosofal'
  assert.deepEqual((await evidence(q)).map(r=>r.item.title),['Fullmetal Alchemist','Fullmetal Alchemist: Brotherhood'])
  assert.deepEqual((await evidence(q+' · la de 2009')).map(r=>+r.item.year),[2009])
  const english='What was the anime about humanity living behind walls to survive attacks from Titans?'
  const works=await evidence(english)
  assert.equal(works[0].item.title,'Shingeki no Kyojin')
  assert.ok(works.some(r=>r.item.title.endsWith('Season 2')))
  assert.ok(works.every(r=>r.confidence==='candidate'))
})

test('No private, cancelled, malformed or oversized description reaches retrieval',async()=>{
  assert.deepEqual(await evidence(clue,{live:()=>false}),[])
  for(const text of [null,[],4,'',clue.repeat(20),clue+' · my passcode is 5432',clue+' · mi correo es user@example.org']){
    assert.deepEqual(await evidence(text),[])
  }
  const known=[{slug:'private',title:'Unpublished',source:'local',summary:clue}]
  assert.deepEqual(await evidence(clue,{known}),await evidence(clue))
})

test('The bilingual clue corpus yields bounded public evidence that passes server validation',async t=>{
  const {prepare}=await import('../Deploy/inference.mjs')
  const corpus=require('./MikaScenarios/sets/clues.json')
  let proposed=0,aligned=0,strong=0
  for(const {q,first,id} of corpus){
    const input=NekoLocale.intent(q)
    const rows=await evidence(input)
    assert.ok(rows.length<=4,id)
    if(!rows.length)continue
    proposed++
    const expected=new RegExp(first,'i')
    const matches=({item})=>[item.title,...item.aliases||[]].some(s=>expected.test(s.normalize('NFD').replace(/\p{M}/gu,'')))
    if(rows.some(matches))aligned++
    if(rows[0].confidence==='strong'){
      assert.ok(matches(rows[0]),id)
      strong++
    }
    const outbound=NekoMika.evidence(rows)
    assert.equal(outbound.length,rows.length,id)
    assert.ok(rows.every(r=>r.item.source==='jk'&&NekoTaste.allowed(r.item)&&!NekoTaste.upcoming(r.item)),id)
    assert.doesNotThrow(()=>prepare({mode:'dialogue',provider:'mika',hint:'identify',question:q,evidence:outbound}),id)
  }
  t.diagnostic(corpus.length+' cases, '+proposed+' shortlists, '+aligned+' containing the expected title, '+strong+' strong')
  assert.ok(proposed>=100)
  assert.ok(aligned/proposed>=.97)
})
