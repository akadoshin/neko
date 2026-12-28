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
export function difficult({task,fields}){
  if(task!=='reason'&&task!=='dialogue')return false
  const words=String(fields.question).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  if(task==='dialogue'&&(['analysis','compare'].includes(fields.hint)||
    /\b(?:anali[sz]\w*|analys\w*|razona\w*|reasoning|diferencias?|differences?|versus|vs|por que|why|en profundidad|in depth|subtexto?|paralel\w*|parallels?|cronolog\w*|chronolog\w*|watch order|orden (?:para|de) ver|pros y contras|pros and cons|implicacion\w*|implications?)\b/.test(words)||
    (words.match(/\b(?:pero|excepto|salvo|sin|menos de|mas de|con|entre|ademas|but|except|without|under|over|with|between|also)\b/g)||[]).length>=2))return true
  return fields.evidence?.length>1||words.length>170||
    /\b(hipotesis|contrast\w*|compar\w*|argument\w*|simbol\w*|filosof\w*|metafor\w*|interpret\w*|perspectivas|perspectives|hypothes[ie]s|symbol\w*|philosoph\w*|metaphor\w*)\b/.test(words)
}
