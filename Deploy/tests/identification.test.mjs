import test from 'node:test'
import assert from 'node:assert/strict'
import {charge,clueRequest,inferenceRoutes} from '../costs.mjs'
import {dialogueOutput,prepare,inputReserve,validateAnswer} from '../inference.mjs'

const question='Recuerdo a una chica que viaja en un tren nocturno. ¿Cómo se llama la película?'
const followUp='Otra pista: el tren parecía volar'
const entry={title:'El viaje',genres:['Drama'],summary:'Varios pasajeros toman un tren nocturno.'}
const alternative={title:'Luz de luna',genres:['Fantasía'],summary:'Una chica conoce al conductor de un tren.'}
const data=(question,evidence=[],hint='identify',language='es')=>prepare({mode:'dialogue',question,hint,evidence,language})
const both={anthropic:true,openai:true}
const plan=x=>inferenceRoutes(x,both).map(r=>r.engine)

test('An approximate memory, a follow-up or the position of a record does not select a premium model',()=>{
  for(const input of [
    data(question),data(question,[entry],'discover'),data(question,[entry],'auto'),
    data(followUp,[entry]),data('Another clue: the name sounded like kowl',[entry],'discover','en'),
    data('What was that anime with a spirit that looked like a train?',[],'auto','en'),
    data('Recuerdo que la película empezaba por algo como nubo'),
    data('Un tren nocturno',[alternative,entry]),
    data('¿Qué te parece el nuevo doblaje?',[],'chat')
  ]){
    assert.deepEqual(plan(input),['haiku','luna'],input.fields.question)
    assert.deepEqual(inferenceRoutes(input,{anthropic:true}),[{engine:'haiku',maxTokens:480}])
    assert.deepEqual(inferenceRoutes(input,{openai:true}).map(c=>c.engine),['luna'])
    assert.ok(charge('haiku',inputReserve(input),480)<1000)
  }
  const reasoning=data('¿Cómo se llama la película del tren nocturno? Explica qué simboliza ese viaje.',[entry])
  assert.deepEqual(plan(reasoning),['mini','haiku','luna'])
})

test('Title investigation leaves other operations and private requests on their existing contracts',()=>{
  for(const x of [
    data('¿Cómo se llama el protagonista de esa película?',[],'discover'),
    data('¿Qué es una OVA?',[],'identify'),
    data('¿Cómo se llama el estudio de esta serie?',[],'auto'),
    data('Quiero ver algo como una serie de piratas',[],'discover'),
    data('Otra pista: nombres favoritos',[],'help'),
    data('',[],'focus'),data('',[],'facts'),
    prepare({mode:'reason',question,evidence:[entry]}),
    prepare({mode:'identify',question})
  ])assert.equal(clueRequest(x),undefined,x.fields.question)
  assert.equal(clueRequest(data(followUp)).followUp,true)
  assert.equal(clueRequest(data(question)).followUp,false)
  const memory='Me acuerdo de un viajero que llevaba una máscara de piedra.'
  assert.ok(clueRequest(data(memory,[entry],'discover')))
  assert.equal(clueRequest(data(memory,[],'discover')),undefined)
  assert.equal(clueRequest(data('Recomienda otra como la que recuerdo',[entry],'discover')),undefined)
})

// These are schema validation fixtures, not model responses or quality metrics.
const selection={
  intent:'identify',source:'catalog',title:entry.title,quote:'tren nocturno',
  line:'El viaje incluye el trayecto en tren nocturno.'
}
const clarification={intent:'clarify',source:'none',quote:'',title:'',line:'¿Hacia dónde viajaba la protagonista?'}
const check=(input,output)=>validateAnswer(input,dialogueOutput(input,output))
const publicAnswer=({line,intent,title})=>({intent,line,titles:title?[title]:[],query:''})

test('Only the provider selects a title or asks for clarification regardless of shortlist order',()=>{
  for(const evidence of [[entry],[entry,alternative],[alternative,entry]]){
    const input=data(question,evidence)
    assert.deepEqual(check(input,selection),publicAnswer(selection))
    assert.deepEqual(check(input,clarification),publicAnswer(clarification))
    if(evidence.length>1){
      const second={...selection,title:alternative.title,line:'Luz de luna trata del encuentro de una chica con el conductor de un tren.'}
      assert.deepEqual(check(input,second),publicAnswer(second))
    }
  }
})

test('A public shortlist does not exclude an independently proposed title from client verification',()=>{
  const independent={...selection,source:'knowledge'}
  for(const evidence of [[],[alternative],[entry,alternative]]){
    assert.deepEqual(check(data(question,evidence),independent),publicAnswer(independent))
    const next={...independent,quote:'volar'}
    assert.deepEqual(check(data(followUp,evidence),next),publicAnswer(next))
  }
  const english=data('Another clue: it was called Moonlight',[entry],'identify','en')
  const translated={...independent,quote:'Moonlight',title:'Moonlight',line:'Moonlight matches the title fragment.'}
  assert.deepEqual(check(english,translated),publicAnswer(translated))
})

test('A malformed attribution is rejected rather than turned into another answer',()=>{
  const input=data(question,[entry])
  for(const patch of [
    {title:alternative.title,line:'Luz de luna incluye un tren.'},
    {line:'La animación parece similar.'},{quote:''},{quote:'dos pasajeros'},
    {quote:'viaja en tren nocturno'},{source:'none'},{source:'other'},
    {intent:'clarify'},{intent:'answer'},{title:'tren',line:'Otro subtren.'},
    {intent:'help'}, {debug:true}, {line:undefined}, {title:42},
    {quote:['tren']},{quote:null}
  ])assert.throws(()=>check(input,{...selection,...patch}),{code:'response'})
  assert.throws(()=>check(data(question),selection),{code:'response'})
  assert.throws(()=>check(data(followUp,[entry]),{...selection,quote:'Otra pista'}),{code:'response'})
  for(const patch of [{source:'knowledge'},{title:entry.title},{quote:'tren'},{line:'El viaje.'}]){
    assert.throws(()=>check(input,{...clarification,...patch}),{code:'response'})
  }
})

test('An explicit refusal stops processing and neither response path can publish private or invalid fields',()=>{
  const input=data(question,[entry])
  assert.throws(()=>check(input,{...clarification,intent:'refuse',line:''}),{code:'unsupported'})
  for(const line of ['¿Puedes visitar https://example.org?','¿Me dices tu contraseña?','¿Fue en 1994?']){
    assert.throws(()=>check(input,{...clarification,line}))
  }
  for(const line of ['El viaje en 2019.','El viaje https://example.org','El viaje revela tu correo.']){
    assert.throws(()=>check(input,{...selection,line}))
  }
})
