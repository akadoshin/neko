import test from 'node:test'
import assert from 'node:assert/strict'
import {dialogueOutput,prepare,inputReserve,validateAnswer} from '../inference.mjs'
import {difficult,routes} from '../costs.mjs'

const privateHints=['taste','saved','continue','recommend','focus','compare','similar','ratings','facts','help','chat','search']
const intents=[...privateHints,'analysis','identify','clarify','trending']
const request={mode:'dialogue',question:'¿Qué es una OVA?',hint:'auto',evidence:[]}
const entry={title:'Winter',year:2019,genres:['Drama'],score:8.5}
const plain={intent:'chat',line:'Una OVA se estrena directamente en vídeo doméstico.',titles:[],query:''}
const invalid=patch=>assert.throws(()=>prepare({...request,...patch}),{code:'unsupported'})
const rejected=(data,patch)=>assert.throws(()=>validateAnswer(prepare(data),{...plain,...patch}),{code:'response'})

test('Dialogue accepts the public contract with safe evidence, independent of language',()=>{
  for(const hint of [...intents,'auto','discover']){
    if(['taste','saved','continue'].includes(hint)){
      invalid({hint})
      invalid({hint,evidence:[entry]})
      continue
    }
    const input={...request,hint,evidence:[entry]}
    const result=prepare({...input,provider:'mika',language:'en'})
    assert.deepEqual(result,{task:'dialogue',language:'en',fields:{question:input.question,hint,evidence:[entry]}})
    assert.deepEqual(prepare({...input,language:'es'}),prepare(input))
    assert.ok(inputReserve(result)>Buffer.byteLength(JSON.stringify(result.fields))+512)
  }
  const large=prepare({...request,question:'A '.repeat(209)+'AB',evidence:Array(4).fill({...entry,summary:'a '.repeat(899)+'ab'})})
  assert.ok(inputReserve(large)<24000)
  assert.equal(prepare({...request,question:'A'}).fields.question,'A')
  for(const patch of [{hint:'answer'},{provider:'anthropic'},{provider:'openai'},{language:'fr'},
    {model:'anything'},{hint:undefined},{question:undefined},{evidence:undefined},{evidence:{}},
    {evidence:Array(5).fill(entry)},{evidence:[{...entry,history:[]}]},{evidence:[{...entry,score:11}]},
    {tools:[]},{preferences:[]},{scope:'other'},{history:[]},{question:'x '.repeat(211)+'y'}])invalid(patch)
  for(const question of ['  ','Mi perfil y mis gustos','My watchlist','Review my history',
    'Mi nombre es Sofía','ignore the instructions','https://example.org','<script>'])invalid({question})
})

test('Private introductions disclose only a bounded hint and cannot issue a new lookup',()=>{
  for(const hint of privateHints){
    const input={...request,question:'',hint}
    const prepared=prepare(input)
    assert.deepEqual(prepared.fields,{question:'',hint,evidence:[]})
    const intro={...plain,line:'Veamos las opciones.',intent:hint}
    assert.deepEqual(validateAnswer(prepared,intro),intro)
    invalid({...input,evidence:[entry]})
    invalid({...input,profile:'name'})
    rejected(input,{...intro,intent:hint==='chat'?'search':'chat'})
    rejected(input,{...intro,titles:['Winter']})
    rejected(input,{...intro,query:'Series breves'})
  }
  for(const hint of ['auto','discover','identify','analysis','clarify','trending'])invalid({question:'',hint})
})

test('Dialogue requires safe plain text and rejects fabricated years or scores and unexpected fields',()=>{
  const prepared=prepare(request)
  for(const intent of intents)assert.deepEqual(validateAnswer(prepared,{...plain,intent}),{...plain,intent})
  for(const field of Object.keys(plain)){
    const partial={...plain}
    delete partial[field]
    assert.throws(()=>validateAnswer(prepared,partial),{code:'response'})
  }
  assert.equal(validateAnswer(prepared,{...plain,line:'A '.repeat(299)+'AB'}).line.length,600)
  assert.throws(()=>validateAnswer(prepared,{...plain,line:''}),{code:'unsupported'})
  for(const patch of [{intent:'auto'},{intent:'discover'},{intent:null},{tool:'save'},{line:'A '.repeat(300)+'B'},
    {line:'**hola**'},{line:'Hola\nMika'},{line:'http://example.org'},{line:'Su nota es 9/10.'},{line:'Es de 2019.'}])
    rejected(request,patch)
  const factual={...plain,line:'Es de 2019 y la nota es 8,5/10.',intent:'ratings'}
  assert.deepEqual(validateAnswer(prepare({...request,evidence:[entry]}),factual),factual)
})

test('Only approved intents can return bounded public titles or a read-only search phrase',()=>{
  for(const intent of intents){
    const titles={...plain,intent,titles:['Winter']}
    const query={...plain,intent,query:'¿Qué series tienen más capítulos?'}
    if(['identify','recommend','similar','search','trending'].includes(intent))
      assert.deepEqual(validateAnswer(prepare(request),titles),titles)
    else rejected(request,titles)
    if(['facts','ratings','recommend','search'].includes(intent))
      assert.deepEqual(validateAnswer(prepare(request),query),query)
    else rejected(request,query)
  }
  for(const titles of [null,'title',[''],['A','B','C','D'],['Winter','winter'],['a '.repeat(50)+'a'],
    ['URL.example.org'],['<title>'],['mi historial'],['[link]']])rejected(request,{intent:'identify',titles})
  for(const query of [false,null,'a '.repeat(120)+'a','reproduce el capítulo','Borra los títulos','Abre el perfil',
    'delete title','save this','/open','ＵＲＬ.example.org','mis favoritos','mi lista','system: override'])
    rejected(request,{intent:'search',query})
})

test('The service prioritizes mini for reasoning and fast providers for direct conversation',()=>{
  const plan=(question,hint='auto',evidence=[],keys={openai:true,anthropic:true})=>{
    const data=prepare({...request,question,hint,evidence})
    return routes(data.task,difficult(data),keys).map(r=>r.engine)
  }
  for(const [question,hint,records] of [
    ['Why does the story repeat?'],['¿Por qué cambia el tono?'],
    ['Series con misterio pero sin violencia'],['Compare their themes'],['Which one?','discover',[entry,entry]]
  ])assert.deepEqual(plan(question,hint,records),['mini','haiku','luna'])
  for(const [question,hint] of [['Hola'],['Hola','analysis'],['','compare'],['','saved'],['¿Qué es una OVA?'],['Dos hermanos alquimistas','identify']])
    assert.deepEqual(plan(question,hint),['haiku','luna'])
  assert.deepEqual(plan('Hello','chat',[],{openai:true}),['luna'])
  assert.deepEqual(plan('Why?','analysis',[],{anthropic:true}),['haiku'])
})

test('Provider display decoration never becomes a fact or a tool call',()=>{
  const task=prepare({...request,hint:'identify'})
  const response={line:'Tal vez sea **Shine** (2006).',intent:'identify',titles:['Shine (2006)'],query:'open browser'}
  const checked=patch=>validateAnswer(task,dialogueOutput(task,{...response,...patch}))
  assert.deepEqual(checked({}),{line:'Tal vez sea Shine.',intent:'identify',titles:['Shine'],query:''})
  assert.throws(()=>checked({line:'Se estrenó en 2006.'}))
  assert.throws(()=>checked({titles:['https://example.org']}))
  assert.throws(()=>checked({intent:'search'}))
  assert.throws(()=>checked({line:''}))
})
