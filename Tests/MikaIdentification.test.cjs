const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const script of ['locale','platforms','taste','starters','ratings','scoreboard','facts',
  'clues-data','clues','plot-words','story-tags','story-terms','explore-index','identify','mika','curator','guide'])require('../Resources/'+script+'.js')
const policy=require('../Resources/mika-policy.js')
const question='hay una serie de un monje y un man que parece jesus, como se llama?'
const fragment='creo se llama sait algo'
const alias='Saint Young Men'
const item=NekoExploreIndex.rows().find(i=>i.slug==='saintonii-san')
const prior={question,route:'identify',items:[{item}],plan:{intent:'identify',clues:question},answer:'Vagabond'}
const live=()=>true
const noop=()=>{}

// Inspect the actual outbound payload and stop there. Only CloudUI --live
// clues makes a paid request and tests the resulting native UI.
async function outbound(text,history=[]){
  const requests=[]
  const state={assistantAI:true,assistantCloud:true,learning:false,genres:[],likes:[],dislikes:[],saved:[],history:[]}
  const brain=NekoCurator.create({state,pack:v=>v,data:()=>({}),continuing:()=>[],call:async(key,input)=>{
    requests.push([key,JSON.parse(input)])
    throw new Error('transport disabled')
  }})
  const result=await brain.ask(text,history,live,noop)
  assert.equal(result.transient,true)
  assert.deepEqual(requests.map(([key])=>key),['secondOpinion'])
  return requests[0][1]
}

test('A correction transmits only the new public clue and retrieved records',async()=>{
  const {prepare}=await import('../Deploy/inference.mjs')
  const {clueRequest}=await import('../Deploy/costs.mjs')
  const first=await outbound(question)
  const next=await outbound(fragment,[prior])
  assert.equal(first.question,question)
  assert.equal(next.question,'Otra pista: '+fragment)
  assert.doesNotMatch(JSON.stringify(next),/monje|Vagabond|slug|history|conversation|profile/i)
  for(const input of [first,next]){
    assert.equal(input.hint,'identify')
    assert.deepEqual(input.evidence.map(r=>r.title),[item.title])
    assert.match(input.evidence[0].summary,/alternate title Saint☆Young Men/)
    assert.match(input.evidence[0].summary,/apartamento/)
    assert.ok(clueRequest(prepare(input)))
  }
  const disabled=await outbound(fragment,[{...prior,routing:{status:'disabled'}}])
  assert.deepEqual(disabled.evidence,[])
})

test('Only a contiguous, public search can carry clues across turns',()=>{
  const I=NekoIdentify
  for(const follow of [fragment,'No era esa, creo que se llamaba Sait algo','I think it was called sait something',
    'Another clue: their apartment was small','¿Y la de 2009?']){
    assert.equal(I.description(follow,prior),question+' · '+follow)
  }
  for(const text of ['Hola','Gracias','Quiero ver otra','¿Y cuántos capítulos tiene?','What is it about?',
    'Compara estas dos','Otra serie con un monje','I want to see something else','Busca «Monster»']){
    assert.equal(I.description(text,prior),text)
  }
  for(const patch of [{route:'facts'},{routing:{redacted:true}},{plan:{clues:'mi historial de anime'}},
    {plan:{clues:'mi correo es user@example.org'}},{transient:true},{items:[{item:{...item,hidden:true}}]},
    {plan:{profileOnly:true,clues:question}},{items:[{item:{source:'local'}}]}]){
    assert.equal(I.description(fragment,{...prior,...patch}),fragment)
  }
  let turn=prior
  for(let i=1;i<=9;i++)turn={...turn,plan:{clues:I.description('Otra pista: detalle '+i,turn)}}
  assert.ok(turn.plan.clues.startsWith(question))
  assert.ok(turn.plan.clues.endsWith('detalle 9'))
  assert.equal(turn.plan.clues.split(' · ').length,4)
})

test('A childhood memory is omitted while a history lookup stays private',async()=>{
  for(const text of ['¿Cómo se llama esa película que vi de pequeña?','¿Cuál era el nombre de esa serie que vi hace años?']){
    const input=await outbound(text)
    assert.ok(input.question)
    assert.doesNotMatch(input.question,/que vi/i)
    assert.equal(input.hint,'identify')
  }
  for(const text of ['¿Qué vi ayer?','¿Qué vi hace años?','¿Qué serie vi ayer?','What did I watch yesterday?',
    '¿Cómo se llama lo que vi en mi historial?'])assert.ok(policy.personal(policy.clue(text)),text)
})

// Unit inputs below exercise the renderer boundary, not provider accuracy.
// CloudUI reads actual receipts from the native transport in live checks.
const route=intent=>({status:'dialogue',intent,managed:true,used:'anthropic',version:'claude-haiku-5-5'})
async function render({guesses=[],reply,evidence=[],intent='identify',routing=route(intent),text=question}){
  const turn=await NekoIdentify.resolve({text,format:'any',routing,call:async()=>{throw new Error('no database')},
    live,status:noop,known:[],pack:v=>({...v,aliases:undefined}),evidence,guesses,reply})
  return {...turn,match:routing.match}
}

test('A retrieval score cannot overrule disagreement, missing receipt or a provider clarification',async()=>{
  const evidence=(await NekoIdentify.evidence({text:question})).map(row=>({...row,confidence:'strong'}))
  for(const guesses of [['Vagabond'],['Vinland Saga'],[alias,'Vinland Saga'],[]]){
    const turn=await render({evidence,guesses,reply:'Por tus pistas parece ser Vinland Saga.'})
    assert.equal(turn.match,'unverified')
    assert.deepEqual(turn.items,[])
    assert.doesNotMatch(turn.answer,/Vagabond|Vinland|Saint/)
  }
  const ask='¿En qué lugar vivían los personajes?'
  const clarify=await render({evidence,intent:'clarify',reply:ask})
  assert.equal(clarify.match,'uncertain')
  assert.equal(clarify.answer,ask)
  assert.deepEqual(clarify.items,[])
  for(const override of [{managed:false},{redacted:true},{intent:'chat'}]){
    const turn=await render({evidence,guesses:[alias],reply:alias,routing:{...route('identify'),...override}})
    assert.deepEqual(turn.items,[])
    assert.equal(turn.match,'unverified')
  }
  const line='Podría ser Saint Young Men. ¿Recuerdas otra escena?'
  const supported=await render({evidence,guesses:[alias,item.title],reply:line})
  assert.equal(supported.match,'supported')
  assert.equal(supported.answer,line)
  assert.equal(supported.items[0].item.slug,item.slug)
  assert.ok(!supported.items[0].item.summary)
  assert.equal((await render({evidence,guesses:[item.title],reply:'Otra obra.'})).match,'unverified')
})

test('Rotating real catalog records cannot change the selected title or force a first result',async()=>{
  const inventory=NekoExploreIndex.rows().filter(i=>i.source==='jk'&&NekoTaste.allowed(i)&&!NekoTaste.upcoming(i)&&
    NekoPlatforms.safe(i)&&i.title.length>=5&&i.title.length<64&&i.year&&!i.hidden&&!NekoTaste.privateMessage(i.title))
  const pool=inventory.filter((_,i)=>i%Math.ceil(inventory.length/48)===0)
  assert.ok(pool.length>32)
  for(let i=0;i<pool.length;i++){
    const target=pool[i]
    const rows=[pool[(i+1)%pool.length],pool[(i+2)%pool.length],target].map(item=>({item}))
    const reply='My best match is '+target.title+'. Here is my explanation.'
    for(const evidence of [rows,[...rows].reverse()]){
      const turn=await render({text:'Which show fits the clues?',evidence,guesses:[target.title],reply})
      assert.equal(turn.match,'supported',target.title)
      assert.equal(turn.items.length,1)
      assert.equal(turn.items[0].item.slug,target.slug)
      assert.equal(turn.answer,reply)
    }
    const none=await render({evidence:rows.slice(0,2),guesses:[target.title],reply})
    assert.equal(none.items.length,0)
  }
})

test('Rejecting a surfaced edition excludes it on that turn and the next one',async()=>{
  const I=NekoIdentify
  const original=await I.evidence({text:question})
  for(const message of ['No era esa, tenía un gato','no era esa, aparecía un samurái','Not that one, he had a cat']){
    const next=await outbound(message,[prior])
    assert.deepEqual(next.evidence.filter(row=>row.title===item.title),[])
    const rejected=I.exclusions(message,prior)
    assert.equal(rejected.length,1)
    const routing=route('clarify')
    const turn=await I.resolve({text:I.description(message,prior),format:'series',live,status:noop,
      pack:v=>v,routing,evidence:original,rejected,known:[],call:assert.fail})
    assert.deepEqual(turn.items,[])
    assert.doesNotMatch(turn.answer,/Saint/)
    assert.deepEqual(I.exclusions('Otra pista: el gato era negro',turn),rejected)
  }
  assert.deepEqual(I.exclusions(fragment,prior),[])
  assert.deepEqual(I.exclusions('No era esa, tenía un gato',{...prior,items:[]}),[])
})

test('Changing modes drops the original search before a follow-up can inherit it',async()=>{
  const disabled={...prior,routing:{status:'disabled'}}
  const next=await outbound(fragment,[disabled])
  assert.equal(next.question,fragment)
  assert.deepEqual(next.evidence,[])
  const request=await outbound('¿Y la de 2009?',[{...prior,items:[],plan:{clues:'Busco la serie de dos hermanos alquimistas'}}])
  assert.equal(request.hint,'identify')
  assert.match(request.question,/^Otra pista/)
  assert.equal(request.evidence[0].year,2009)
})

test('English questions keep evidence even if the localized form looks like a request for interpretation',async()=>{
  const input=await outbound("What is the anime with Edward and Alphonse Elric searching for the Philosopher's Stone? Two brothers practising alchemy.")
  assert.ok(input.evidence.some(r=>r.title.includes('Fullmetal Alchemist')))
  assert.match(input.question,/^What is the anime/)
})

test('Independent English and Spanish plot indexes support a unique role and a rare shared clue',async()=>{
  const text='What is the anime about an isolated girl discovering another world through the internet?'
  const request=await outbound(text)
  assert.equal(request.question,text)
  assert.deepEqual(request.evidence.map(r=>[r.title,r.year]),[['Serial Experiments Lain',1998]])
  assert.doesNotMatch(request.evidence[0].summary,/isolated|discovering|another world/i)
  for(const [question,title] of [
    ['I remember a boy training with Kumatetsu','Bakemono no Ko'],
    ['What anime involves a girl and a stolen radio?','Akanesasu Shoujo'],
    ['Which boy became friends with Tetsuo?','Akira']
  ]){
    const evidence=await NekoIdentify.evidence({text:question})
    assert.deepEqual(evidence.map(row=>row.item.title),[title])
    const rejected=NekoIdentify.exclusions('Not that one',{route:'identify',items:evidence,plan:{clues:question}})
    assert.deepEqual(await NekoIdentify.evidence({text:question,rejected}),[])
  }
})

test('A role mismatch, competing plots or an excluded clue do not provide bilingual evidence',async()=>{
  for(const text of [
    'A girl is training with Kumatetsu',
    'Someone is training with Kumatetsu',
    'A boy learning to play rock',
    'I remember a boy and a girl training with Kumatetsu',
    'I remember a boy training without Kumatetsu',
    'I remember a boy training with Kumatetsu from 1985'
  ])assert.deepEqual(await NekoIdentify.evidence({text}),[],text)
  assert.deepEqual(await NekoIdentify.evidence({text:'I remember a boy training with Kumatetsu',format:'series'}),[])
})
