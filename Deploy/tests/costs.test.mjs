import test from 'node:test'
import assert from 'node:assert/strict'
import {charge,inferenceRoutes,routes} from '../costs.mjs'
import {inputReserve,prepare} from '../inference.mjs'

const keys={openai:true,anthropic:true}
const pair=['Winter','Summer'].map(title=>({title,year:2019,genres:['Drama'],score:8.5}))
const dialogue=(question,hint='auto',evidence=[])=>prepare({mode:'dialogue',question,hint,evidence})
const plan=data=>inferenceRoutes(data,keys).map(c=>c.engine)

test('Every private introduction is metered on a fast provider, with the same short ceiling on failover',()=>{
  for(const hint of ['taste','saved','continue','recommend','focus','compare','similar','ratings','facts','help','chat','search']){
    const request=dialogue('',hint)
    const choices=inferenceRoutes(request,keys)
    assert.deepEqual(choices,[{engine:'haiku',maxTokens:160},{engine:'luna',maxTokens:160}])
    assert.deepEqual(inferenceRoutes(request,{openai:true}),[choices[1]])
    assert.deepEqual(inferenceRoutes(request,{anthropic:true}),[choices[0]])
    assert.deepEqual(inferenceRoutes(request,{}),[])
    const reserve=inputReserve(request)
    assert.ok(reserve>512&&reserve<inputReserve(dialogue('Hola')))
    for(const {engine,maxTokens} of choices)assert.ok(charge(engine,reserve,maxTokens)<250)
  }
})

test('Generic hints, references, filler, simple lookups and metric comparisons do not force a premium model',()=>{
  for(const question of [
    'Hola','What is an OVA?', '¿Qué diferencia hay entre una OVA y una ONA?', 'OVA vs ONA',
    '¿Cuál tiene más capítulos?', '¿Cuál de las dos está mejor calificada?', 'Compare their ratings',
    'Which one came out earlier? Compare release dates.', 'How many episodes were in the final season?',
    '¿De qué año es la primera?', 'Who directed both films?', 'Explain how to use Neko',
    'Compare the ratings of their final episodes.', '¿Cuál es el título de la primera?', 'Una serie con robots y con magia, sin spoilers',
    'I want a show with a cat and with a dog, without spoilers.', '¿Cuál es el puntaje de la segunda?',
    'What is the title of the anime with two brothers who are learning alchemy and trying to recover what they lost when a forbidden experiment goes wrong in their home in a small town?'
  ]){
    for(const hint of ['compare','analysis','facts','auto']){
      const request=dialogue(question,hint,pair)
      assert.deepEqual(inferenceRoutes(request,keys),routes('dialogue',false,keys),question)
    }
    assert.deepEqual(plan(prepare({mode:'reason',question,evidence:pair})),['haiku','luna'],question)
  }
})

test('Reasoning, constraints, ambiguous choices and mixed factual questions still receive the full route',()=>{
  for(const question of [
    '¿Qué simboliza el cuaderno?', '¿Qué representa la amistad en esta historia?',
    'Explica la importancia de la música sin spoilers', '¿Qué significa para ti este viaje?',
    'What does the notebook represent?', 'How does the show explore grief?',
    'Analyze the subtext.', 'Analiza el duelo en la serie', '¿Por qué la segunda tiene mejor nota?',
    'Compare the themes of both final episodes.', 'Compara la evolución de sus personajes.',
    'Explain how Frieren uses the passage of time to explore friendship without spoilers.',
    'Contrasta dos lecturas de la soledad en Frieren y Barakamon sin spoilers.',
    'Which one?', '¿Cuál de las dos prefieres?', 'Serie con misterio pero sin violencia',
    'Anime under twelve episodes without romance', '¿Qué significa el final del episodio?',
    'How does the first episode develop its characters?', 'Compara los argumentos de las dos.',
    'What is the watch order?', '¿Qué simbolismo tiene la lluvia en el capítulo final?'
  ]){
    const request=dialogue(question,'facts',pair)
    assert.deepEqual(inferenceRoutes(request,keys),routes('dialogue',true,keys),question)
    assert.deepEqual(inferenceRoutes(request,{anthropic:true}),[{engine:'haiku',maxTokens:480}])
    assert.deepEqual(plan(prepare({mode:'reason',question,evidence:pair})),['mini','haiku','luna'],question)
  }
})

test('Non-dialogue output ceilings remain unchanged',()=>{
  for(const task of ['reason','identify','editorial','episode']){
    const data={task,fields:{question:'What is an anime?'}}
    assert.deepEqual(inferenceRoutes(data,keys),routes(task,false,keys))
  }
})
