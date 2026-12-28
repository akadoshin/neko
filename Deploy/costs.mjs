import policy from '../Resources/mika-policy.js'

// USD per million tokens expressed in thousandths. All ledger amounts use
// integer microdollars; rounding and a 15% cushion always favor the ceiling.
const engines=Object.freeze({
  haiku:{provider:'anthropic',model:'claude-haiku-5-5',input:100,output:500},
  luna:{provider:'openai',model:'gpt-6-luna',input:100,output:500},
  mini:{provider:'openai',model:'gpt-5.4-mini',input:750,output:4500}
})
export function periods(now){
  const offset=18000
  const d=new Date((now-offset)*1000)
  const day=d.toISOString().slice(0,10)
  return {day,month:day.slice(0,7),resetAt:(Math.floor((now-offset)/86400)+1)*86400+offset,
    monthReset:Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)/1000+offset}
}
export function limits(env){
  function setting(key,defaults,max){
    const n=Number(env[key]??defaults)
    return Number.isSafeInteger(n)&&n>=0?Math.min(n,max):0
  }
  return {month:setting('MIKA_MONTH_USD_CENTS',0,3000)*10000,
    day:setting('MIKA_DAY_USD_CENTS',0,150)*10000,
    linked:setting('MIKA_USER_DAILY',40,100),guest:setting('MIKA_GUEST_DAILY',8,20)}
}
export function charge(engine,tokensIn,tokensOut){
  if(!Number.isSafeInteger(tokensIn)||tokensIn<1||tokensIn>100000||!Number.isSafeInteger(tokensOut)||tokensOut<0||tokensOut>4096)throw Error('invalid usage')
  const p=engines[engine]
  return Math.ceil((tokensIn*p.input+tokensOut*p.output)*115/100000)
}
export function model(engine){return engines[engine]}
export function routes(task,complex,keys){
  const priority=(task==='reason'||task==='dialogue')&&complex?['mini','haiku','luna']
    :task==='episode'||task==='editorial'?['luna','haiku']:['haiku','luna']
  return priority.filter(k=>keys[engines[k].provider]).map(k=>({
    engine:k,maxTokens:task==='identify'?160:task==='editorial'?220:task==='episode'?300:task==='dialogue'||k==='mini'?480:340
  }))
}

// The app sends context, not a model choice. A broad intent hint, a long
// description or a row of cards alone says little about the work required.
const reasoning=/\b(?:por que|why|anal[iy][sz]\w*|razona\w*|reasoning|explain how(?! to\b)|explica\w* como|en profundidad|in depth|subtexto?|paralel\w*|parallels?|cronolog\w*|chronolog\w*|watch order|orden (?:para|de) ver|pros y contras|pros and cons|implicacion\w*|implications?|hipotesis|hypothes[ie]s|interpret\w*|simbolismo|symbolism|metafor\w*|metaphor\w*)\b/
const interpretation=/\b(?:simboliz\w*|symboli[sz]\w*|que representa\b|what (?:role|does .{1,60} represent)|significa para ti|significado de|(?:explica\w*|explain) (?:la |el |the )?(?:importancia|papel|impacto|influencia|efecto|importance|impact|role|meaning|significance)|(?:como|how) (?:afect\w*|influ\w*|does .{1,60} (?:explore|depict|use|portray|influence|shape)))\b/
const comparison=/\b(?:compar[aeio]\w*|contrast\w*|diferenci\w*|differences?|versus|vs)\b/
const narrative=/\b(?:tema\w*|themes?|story|plot|argumentos?|trama\w*|estilo\w*|styles?|narrativ\w*|arcos?|arcs?|personajes?|characters?|desarrollo|development|tono|tone|ritmo|pacing|(?:los|sus) finales|(?:del|el|su) final|endings?|lecturas?|simbol\w*|symbol\w*|filosof\w*|philosoph\w*|perspectiv\w*)\b/
const measurements=/\b(?:episod\w*|capitulos?|temporadas?|seasons?|duracion|runtime|minutes?|minutos?|longer|shorter|cort[ao]s?|larg[ao]s?|notas?|puntajes?|puntuaci\w*|calific\w*|scores?|rated|ratings?|years?|anos?|fechas?|dates?|estreno\w*|released?)\b/

// Use the same task decision for model selection and the provider contract.
// The client hint alone never unlocks the more expensive route.
const approximate=/\b(?:parec(?:e|ia|en|ian|id[oa]s?)|se asemeja|aspecto de|como si fuera|sonaba|suena como|empieza (?:por|con)|empezaba (?:por|con)|terminaba (?:por|en)|algo (?:asi )?como|(?:creo|quizas) (?:que )?se llam\w*|(?:llama|llamaba) \w+ algo|looks? like|looked like|resembles?|sound(?:s|ed)? like|kind of like|sort of like|start(?:s|ed)? with|end(?:s|ed)? (?:with|in)|something like|i think (?:it|the title))\b/
export function clueRequest({task,fields}){
  if(task!=='dialogue'||!fields.question||!['identify','discover','auto'].includes(fields.hint))return
  const followUp=/^(?:otra pista|another clue)\s*:\s*\S/iu.test(fields.question)
  const words=fields.question.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  if(!followUp){
    if(/\b(?:como se llama|what is the name of) (?:el |la |the )?(?:protagonista|personaje|autor|director|estudio|villano|cancion|actor|main character|character|author|song|studio|villain) (?:de|del|en|of|from|in)\b/.test(words))return
    // A remembered scene can stand on its own, without asking for the title.
    // Do not turn an open discovery request into a forced identification.
    const remembered=fields.hint==='discover'&&fields.evidence?.length>0&&
      /\b(?:recuerdo|me acuerdo|remember|eran?|habia|tenian?|llevaban?|used to|was|were|had)\b/.test(words)&&
      !/\b(?:recomien\w*|quiero|sugier\w*|similar|recommend|suggest|i want)\b/.test(words)
    if(fields.hint!=='identify'&&!policy.titleRequest(words)&&!remembered)return
    if(/^(?:que es|what is) (?:un |una |an? )?\w+$/.test(words)||words.split(' ').length<3)return
  }
  return {followUp,complex:followUp||approximate.test(words)}
}

export function difficult({task,fields}){
  if(task!=='reason'&&task!=='dialogue'||!fields.question)return false
  if(clueRequest({task,fields})?.complex)return true
  const words=fields.question.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\b(?:sin|without) spoilers?\b/g,'').trim()
  if(reasoning.test(words)||interpretation.test(words))return true
  const compares=comparison.test(words)
  const aboutStory=narrative.test(words)
  if(aboutStory&&(compares||/\b(?:how (?:does|did)|significa\w*|meaning)\b/.test(words)))return true

  // Distinct requirements, not repeated connective words, warrant synthesis.
  const constraints=words.match(/\b(?:excepto|salvo|sin|menos de|mas de|except|without|under|over|less than|more than)\b/g)||[]
  if(constraints.length>=2||constraints.length&&/\b(?:con|with|pero|but)\b/.test(words))return true
  if(measurements.test(words))return false
  if(aboutStory&&/\b(?:how|como|which|cual\w*)\b/.test(words))return true
  if(/\bcontrast\w*\b/.test(words)||compares&&words.length>170)return true
  return fields.evidence?.length>1&&(/\b(?:which one|cual)(?: de (?:las|los) dos)?$/.test(words)||
    /\b(?:elige|escoge|prefier\w*|choose|prefer|better|mejor)\b/.test(words))
}

export function inferenceRoutes(prepared,keys){
  const choices=routes(prepared.task,difficult(prepared),keys)
  // A private turn only needs one short line and fixed structured fields.
  // Apply the same ceiling to the reservation and to either provider.
  return prepared.task==='dialogue'&&prepared.fields.question===''?
    choices.map(choice=>({...choice,maxTokens:160})):choices
}
