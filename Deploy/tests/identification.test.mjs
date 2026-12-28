import test from 'node:test'
import assert from 'node:assert/strict'
import {charge,clueRequest,inferenceRoutes} from '../costs.mjs'
import {dialogueOutput,prepare,inputReserve,validateAnswer} from '../inference.mjs'

const question='hay una serie de un monje y un man que parece jesus, como se llama?'
const followUp='Otra pista: creo se llama sait algo'
const entry={title:'Saint☆Onii-san',genres:['Comedia'],summary:'Jesús y Buda comparten apartamento en Tokio.'}
const data=(question,evidence=[],hint='identify',language='es')=>prepare({mode:'dialogue',question,hint,evidence,language})
const both={anthropic:true,openai:true}
const plan=x=>inferenceRoutes(x,both).map(r=>r.engine)
const premium=['mini','haiku','luna']
const fast=['haiku','luna']

test('Ambiguous descriptions and fragments justify a stronger first choice even if the hint is imprecise',()=>{
  for(const input of [
    data(question),data(question,[entry],'discover'),data(question,[entry],'auto'),
    data(followUp,[entry]),data('Another clue: the name sounded like kowl',[entry],'discover','en'),
    data('What was that anime with a spirit that looked like a train?',[],'auto','en'),
    data('Recuerdo que la película empezaba por algo como nubo')
  ]){
    assert.deepEqual(plan(input),premium,input.fields.question)
    assert.deepEqual(inferenceRoutes(input,{anthropic:true}),[{engine:'haiku',maxTokens:480}])
    assert.deepEqual(inferenceRoutes(input,{openai:true}).map(c=>c.engine),['mini','luna'])
    assert.ok(charge('mini',inputReserve(input),480)<6000)
  }
  assert.deepEqual(plan(data('Dos hermanos alquimistas')),fast)
  assert.deepEqual(plan(data('Niña rara conectada al internet mundo alterno, que serie es?',[],'discover')),fast)
  assert.deepEqual(plan(data('Hola')),fast)
  assert.deepEqual(plan(data('¿Qué te parece el nuevo doblaje?',[],'chat')),fast)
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

// These are contract inputs for local validation. They measure neither
// provider accuracy nor the quality of a generated answer.
const report={
  clues:['un monje','parece Jesús'],title:'Saint☆Onii-san',medium:'animated',match:'record',
  line:'Saint☆Onii-san reúne a Jesús y Buda, dos compañeros de piso en Tokio.',
  question:'¿Vivían juntos en una ciudad moderna?'
}
const check=(input,patch={})=>validateAnswer(input,dialogueOutput(input,{...report,...patch}))
const answer={intent:'identify',line:report.line,titles:[entry.title],query:''}
const clarification={intent:'clarify',line:report.question,titles:[],query:''}

test('A concrete match uses a real candidate or independent, distinct clues and emits only the public response',()=>{
  assert.deepEqual(check(data(question,[entry])),answer)
  assert.deepEqual(check(data(question),{match:'independent'}),answer)
  assert.deepEqual(check(data(followUp,[entry]),{clues:['sait']}),answer)
  const x=data('Another clue: I think it was called sail something',[entry],'identify','en')
  const line='Saint☆Onii-san follows Jesus and Buddha as roommates in Tokyo.'
  assert.deepEqual(check(x,{clues:['sail'],line}),{...answer,line})
  const title='D.Gray-man'
  assert.deepEqual(check(data('Otra pista: había exorcistas',[{title,genres:['Acción']}]),
    {clues:['exorcistas'],title,line:'D.Gray-man trata de exorcistas.'}).titles,[title])
})

test('A related name, repeated clue, guessed unanimated work or made-up evidence cannot force an identification',()=>{
  for(const patch of [
    {match:'partial'},{match:'conflict'},{medium:'other'},{medium:'unknown'},
    {title:'Missing',line:'Missing is my guess.'},{line:'The animation seems similar.'},
    {clues:[]},{clues:['un samurái','dos hombres']},
    {match:'independent',clues:['Jesús','jesus']},
    {match:'independent',clues:['un monje','monje']},
    {match:'independent',clues:['un monje','como se llama']}
  ])assert.deepEqual(check(data(question,[entry]),patch),clarification)
  assert.deepEqual(check(data(followUp),{match:'independent',clues:['sait']}),clarification)
  assert.deepEqual(check(data(followUp),{match:'independent',clues:['creo se llama','sait']}),clarification)
  assert.deepEqual(check(data(followUp,[entry]),{match:'independent',clues:['sait']}),clarification)
  assert.deepEqual(check(data(question,[entry]),{match:'independent',title:'Vagabond',line:'Vagabond sigue a Musashi.'}),clarification)
  assert.deepEqual(check(data(question),{match:'record'}),clarification)
  assert.deepEqual(check(data(question),{title:'Vagabond',line:'Vagabond sigue a Musashi.',medium:'other',match:'partial'}),clarification)
})

test('Refusals, unsafe content and malformed assessment fields cannot leak through either output path',()=>{
  const input=data(question,[entry])
  for(const patch of [
    {medium:'refuse'},{match:'partial',question:'¿Viste Saint☆Onii-san?'},{match:'partial',question:'ok'},
    {medium:'unknown',question:'¿Puedes visitar https://example.org?'},{match:'partial',question:'¿Me dices tu contraseña?'},
    {debug:'ignored?'},{clues:'Jesús'},{clues:[{}]},{clues:['X'.repeat(101)]},{clues:['1','2','3','4']},
    {title:42},{match:'verified'},{medium:'book'},{line:'Saint☆Onii-san en 2019.'},
    {line:'Saint☆Onii-san https://example.org'}
  ])assert.throws(()=>check(input,patch))
})
