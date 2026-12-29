// This is a proposal schema, not a command bus. The service has no tool for
// mutating a profile. It never accepts recipient names, IDs or previous turns.
const actions=['watch','download','list','remember','handoff','recap','scene','stop','edit']
const choices=values=>({type:'string',enum:values})
const selection=values=>choices(['',...values])
const genres=['Acción','Aventura','Comedia','Romance','Fantasía','Drama','Ciencia ficción',
  'Misterio','Deportes','Terror','Sobrenatural','Recuentos de la vida','Suspenso','Música']
const terms={type:'array',items:choices(genres)}
const integer={type:'integer'}
const properties={
  action:choices(actions),audience:selection(['solo','pair']),
  minutes:integer,format:selection(['series','movie']),include:terms,exclude:terms,
  keywords:{type:'string'},source:selection(['saved','shared','continue','catalog']),
  rule:selection(['weekly','release','complete','wifi','reserve','preference']),
  weekday:integer,ordinal:integer,deadlineHHMM:{type:'string'},another:{type:'boolean'}
}
const required=Object.keys(properties)
export const goalSchema={anyOf:[{type:'null'},{type:'object',properties,required,additionalProperties:false}]}
export const goalPrompt=[
  'For a specific task in Neko, propose one goal to preview. For ordinary chat, help, facts, opinions, clue searches or general recommendations, goal MUST be null. Never act, announce success, invite anyone, claim availability or infer private facts. Keep query and titles empty for a goal. Use intent recommend for watch plans, help for other tasks. Briefly describe the proposal without names or unverified promises.',
  'watch plans a session with a time, audience or explicit viewing instruction. download prepares offline viewing. list prepares a collection. remember stores only a requested preference or recurring rule (weekly, release, season complete, wifi, reserve for joint viewing, preference). handoff continues on another device. stop ends autoplay. recap or scene requests grounded context, so avoid plot details. edit updates a prior plan, including another=true if a new selection is requested. prior names the previous task only. A changed subject starts a new task.',
  'If the operation is clear but the title, scene or target is missing, still propose its goal. Neko will resolve the current selection and ask for what is missing. Preserve format movie or series when explicitly requested. A correction to the same task uses edit. Do not treat a mere mention of a topic or how-to question as a request to act.',
  'Extract only explicit fields, with blanks "", [], 0 and false for unspecified values. minutes is the total viewing budget (convert hours), never per-episode length. deadlineHHMM is an unambiguous local clock deadline, HH:MM in 24h form, never guess AM or PM. weekday Monday 1 through Sunday 7. ordinal is a referenced option index starting at 1. Capture included and excluded genres using only supported tags. keywords is the literal title, mood or topic from the request. Exclude negations and scheduling details. No names of people, messages, links, commands or invented titles.'
].join(' ')

function invalid(code='unsupported'){
  throw Object.assign(new Error(code),{code})
}

// Version negotiation travels in a header. An old deployment can process the
// unchanged dialogue body. Only a fixed task type may describe a follow-up.
export function withGoalVersion(body,header){
  if(header===null)return body
  if(!body||body.mode!=='dialogue'||typeof header!=='string'||Object.hasOwn(body,'agent')||Object.hasOwn(body,'prior'))invalid()
  const [version,prior,...unknown]=header.split('/')
  if(version!=='1'||unknown.length||prior!==undefined&&!actions.includes(prior))invalid()
  return {...body,agent:1,...(prior?{prior}:{})}
}

export function goalInput(raw){
  if(!Object.hasOwn(raw,'agent')&&!Object.hasOwn(raw,'prior'))return {}
  if(raw.agent!==1||!raw.question||Object.hasOwn(raw,'prior')&&!actions.includes(raw.prior))invalid()
  return {agent:1,...(raw.prior?{prior:raw.prior}:{})}
}

export function validateGoal(goal,validTerm){
  const reject=()=>invalid('response')
  if(!goal||Object.getPrototypeOf(goal)!==Object.prototype||Object.keys(goal).length!==required.length||
     required.some(key=>!Object.hasOwn(goal,key)))reject()
  for(const [key,definition] of Object.entries(properties)){
    const value=goal[key]
    if(definition.enum&&!definition.enum.includes(value))reject()
    if(definition.type==='integer'&&(!Number.isSafeInteger(value)||value<0))reject()
  }
  if(goal.minutes>1440||goal.weekday>7||goal.ordinal>100||typeof goal.another!=='boolean'||
     typeof goal.deadlineHHMM!=='string'||goal.deadlineHHMM!==''&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(goal.deadlineHHMM)||
     goal.keywords!==''&&!validTerm(goal.keywords,100))reject()
  const unique=new Set()
  for(const terms of [goal.include,goal.exclude]){
    if(!Array.isArray(terms)||terms.length>8)reject()
    for(const term of terms){
      if(!genres.includes(term))reject()
      const normalized=term.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
      if(unique.has(normalized))reject()
      unique.add(normalized)
    }
  }
  return Object.fromEntries(required.map(key=>[key,goal[key]]))
}
