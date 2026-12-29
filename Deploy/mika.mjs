import {DurableObject} from 'cloudflare:workers'
import {address} from './vault.mjs'
import {json,method,readJSON} from './wire.mjs'
import {infer,inputReserve,prepare} from './inference.mjs'
import {withGoalVersion} from './goals.mjs'
import {Ledger} from './ledger.mjs'
import {periods,inferenceRoutes,limits,model} from './costs.mjs'
import {countEvent} from './ops-events.mjs'
import {mikaEvents} from './mika-events.mjs'

const now=()=>Math.floor(Date.now()/1000)
const utf8=new TextEncoder()
const meter=env=>env.MIKA_METER.getByName('neko-global')
const credentials=env=>({openai:env.MIKA_OPENAI,anthropic:env.MIKA_ANTHROPIC})
const enabled=env=>env.MIKA_ENABLED==='1'&&!!env.MIKA_PEPPER&&!!(env.MIKA_OPENAI||env.MIKA_ANTHROPIC)
const httpCode={rate:429,quota:429,unsupported:422,invalid:400,unavailable:503}
function response(data){
  const status=data.error?(httpCode[data.error]||503):200
  return json(data,status,data.retryAfter?{'Retry-After':String(data.retryAfter)}:{})
}
async function digester(pepper){
  const key=await crypto.subtle.importKey('raw',utf8.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  return async(...parts)=>{
    const input=utf8.encode(JSON.stringify(parts))
    const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,input))
    return [...bytes].map(x=>x.toString(16).padStart(2,'0')).join('')
  }
}
// CF-Connecting-IP is set by the edge. Account and guest quotas are also
// enforced by one global atomic ledger across locations and installations.
function subnet(ip){
  if(!ip.includes(':'))return ip
  const [a,b]=ip.toLowerCase().split('::')
  const left=a?a.split(':'):[],right=b?b.split(':'):[]
  return [...left,...Array(Math.max(0,8-left.length-right.length)).fill('0'),...right]
    .slice(0,4).map(s=>Number.parseInt(s,16).toString(16)).join(':')
}
export class MikaBudget extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    this.book=new Ledger(ctx.storage.sql,limits(env))
    // Reserve the entire isolated launch test envelope once, even if the
    // measured local spend was lower. Subsequent months start at zero.
    const {day,month,resetAt,monthReset}=periods(now())
    if(day===env.MIKA_TEST_DAY&&limits(env).month>250000){
      for(const [key,expiry] of [['day:'+day,resetAt+32*86400],['month:'+month,monthReset+92*86400]]){
        ctx.storage.sql.exec('INSERT OR IGNORE INTO usage(bucket,expiry,micros) VALUES(?,?,?)',key,expiry,250000)
      }
    }
  }
  usage(user){return this.book.usage(user,now())}
  snapshot(){
    const summary=this.book.snapshot(now())
    const {day,month,linked,guest,pauseUntil}=summary.controls
    return {...summary,enabled:enabled(this.env)&&!pauseUntil&&day>0&&month>0&&(linked>0||guest>0)}
  }
  configure(change){
    return this.ctx.storage.transactionSync(()=>this.book.configure(change,now()))
  }
  reuse(linked){
    const time=now(),policy=this.book.policy(time)
    if(policy.pauseUntil)return {error:'unavailable',retryAfter:policy.pauseUntil-time}
    if(!policy.day||!policy.month||!(linked?policy.linked:policy.guest))return {error:'quota',retryAfter:60}
    return null
  }
  reserve(user,choices,amount){
    return this.ctx.storage.transactionSync(()=>this.book.reserve(user,choices,amount,now(),crypto.randomUUID()))
  }
  finish(ticket,usage,failure,cool,next){
    return this.ctx.storage.transactionSync(()=>this.book.settle(ticket,usage,failure,cool,now(),
      next?{...next,ticket:crypto.randomUUID()}:null))
  }
}

const retryable=new Set(['denied','quota','unavailable'])
async function requestModel(ctx,env,user,prepared){
  const keys=credentials(env)
  const predictions=inferenceRoutes(prepared,keys).map(c=>({...c,provider:model(c.engine).provider}))
  const estimate=inputReserve(prepared)
  if(estimate>24000||estimate<1)return {error:'invalid'}
  const start=Date.now()
  let grant=await meter(env).reserve(user,predictions,estimate)
  for(let attempt=0;grant&&attempt<2;attempt++){
    if(grant.error)return grant
    const {engine,maxTokens,provider}=grant.choice
    if(attempt===1)countEvent(ctx,env,'aiFallback')
    let result,code,usage
    try{
      result=await infer(prepared,{provider,model:model(engine).model,maxTokens,apiKey:keys[provider]})
      usage={tokensIn:result.tokensIn,tokensOut:result.tokensOut}
    }catch(e){code=e.code||'response';usage=e.usage}
    const retry=retryable.has(code)
    const choices=predictions.filter(c=>c.provider!==provider)
    const malformed=code==='malformed'&&!!usage
    const next=attempt===0&&(retry&&!usage||malformed)&&choices.length&&Date.now()-start<=5500?
      {user,choices,estimate,malformed}:null
    grant=await meter(env).finish(grant.ticket,usage||null,!!code,retry?(code==='denied'?600:60):0,next)
    if(result)return result
    if(code==='unsupported')return {error:code}
  }
  return {error:'unavailable',retryAfter:60}
}

// Only validated answers, never questions, may stay in RAM. A room is specific
// to one account or one guest profile. In-flight work is coalesced by exact
// input, even when two devices submit the same request at once.
export class MikaRoom extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    this.recent=new Map()
    this.jobs=new Map()
  }
  async answer(user,hash,prepared){
    for(const [key,entry] of this.recent)if(entry.until<=now())this.recent.delete(key)
    const reusable=prepared.task!=='dialogue'&&!(prepared.task==='episode'&&prepared.fields.question)
    const hit=reusable&&this.recent.get(hash)
    const running=this.jobs.get(hash)
    // Cache hits and duplicate callers skip reserve. Explicit pauses and zero
    // limits still apply, without consuming a second allowance for a hit.
    if(hit||running){
      const denied=await meter(this.env).reuse(user.linked)
      if(denied)return denied
      const data=hit?hit.value:await running
      return data.error?data:{...data,cached:true}
    }
    if(this.jobs.size)return {error:'rate',retryAfter:3}
    const job=requestModel(this.ctx,this.env,user,prepared)
    this.jobs.set(hash,job)
    try{
      const result=await job
      if(result.error)return result
      if(!reusable)return {...result,cached:false}
      const ttl=prepared.task==='editorial'||prepared.task==='episode'?1800:300
      if(this.recent.size>=24)this.recent.delete(this.recent.keys().next().value)
      this.recent.set(hash,{until:now()+ttl,value:result})
      return {...result,cached:false}
    }finally{this.jobs.delete(hash)}
  }
}

export async function mika(request,env,ip,readOnly,ctx){
  if(request.method!==(readOnly?'GET':'POST'))return method(readOnly?'GET':'POST')
  if(request.headers.has('Cookie'))return json({error:'invalid'},400)
  const auth=request.headers.get('Authorization')||''
  const guest=/^NekoGuest ([a-zA-Z0-9_-]{42}[AEIMQUYcgkosw048])$/.exec(auth)
  const account=guest?null:await address(auth)
  // Caches are profile-specific. Only the root identity counts against the
  // shared account allowance, even if a client varies its scope every call.
  const supplied=request.headers.get('X-Neko-Scope')
  if(account&&supplied!==null&&!/^[A-Za-z0-9_-]{43}$/.test(supplied))return json({error:'invalid'},400)
  const scope=supplied??''
  if((!guest&&!account)||(guest&&!/^(?:[A-Za-z0-9_-]{22}|[A-Za-z0-9_-]{43})$/.test(scope||'')))return json({error:'unauthorized'},401)
  if(!enabled(env)){
    if(readOnly)return json({available:false,linked:!!account,remaining:0,limit:0,resetAt:periods(now()).resetAt})
    return response({error:'unavailable',retryAfter:300})
  }
  const mac=await digester(env.MIKA_PEPPER)
  const who=account||guest[1],linked=!!account
  const day=periods(now()).day
  const [actor,network]=await Promise.all([mac('actor',day,linked,who),mac('subnet',day,subnet(ip))])
  const user={actor,network,linked}
  if(!(await env.MIKA_NETWORK.limit({key:network})).success)return response({error:'rate',retryAfter:60})
  if(linked&&!(await env.PROFILES.getByName(account).exists()))return json({error:'unauthorized'},401)
  if(readOnly)return json(await meter(env).usage(user))
  if(!(await env.MIKA_BURST.limit({key:actor})).success)return response({error:'rate',retryAfter:60})
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'invalid'},415)
  let prepared
  try{
    const raw=await readJSON(request,16384)
    prepared=prepare(withGoalVersion(raw,request.headers.get('X-Neko-Goal')))
  }
  catch(e){
    // No task or prompt is trusted at this point. Count only the rejection.
    countEvent(ctx,env,'aiInvalid')
    return json({error:'invalid'},e instanceof RangeError?413:400)
  }
  // Count one logical result per validated request, even when calls coalesce.
  // Provider attempts and the quota endpoint have separate accounting.
  try{
    const hash=await mac('mika:1',prepared)
    const room=await mac('private',linked,who,scope)
    const result=await env.MIKA_ROOMS.getByName(room).answer(user,hash,prepared)
    const status=await meter(env).usage(user)
    const reply=response({...status,...result})
    countEvent(ctx,env,mikaEvents(prepared.task,result))
    return reply
  }catch(e){
    countEvent(ctx,env,mikaEvents(prepared.task))
    throw e
  }
}
