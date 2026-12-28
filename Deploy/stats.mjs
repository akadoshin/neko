import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import {UsageStore} from './usage-store.mjs'
import {PresenceStore,presenceTTL} from './presence.mjs'
import {accept,localDay} from './usage-wire.mjs'

const ledger=env=>env.USAGE.getByName('neko-usage-v1')
const live=env=>env.PRESENCE.getByName('neko-presence-v1')
const hour=3600000
const transient=()=>new Response(null,{status:503,headers:{'Retry-After':'60','Cache-Control':'no-store'}})

export class UsageLedger extends DurableObject {
  constructor(ctx,env){
    super(ctx,env)
    this.store=new UsageStore(ctx.storage.sql)
    this.lastRun=ctx.storage.kv.get('published')??0
    this.arm=null
    this.job=null
  }
  async ingest(id,event){
    const status=this.ctx.storage.transactionSync(()=>this.store.apply(id,event,localDay(Date.now())))
    // Coalesce submissions across restarts. Public traffic cannot force a
    // fresh scan on every request, even by replaying deletion requests.
    if(event.erase)this.recent=null
    if(status===204&&!this.arm){
      this.arm=this.schedule().finally(()=>{this.arm=null})
      await this.arm
    }
    return status
  }
  async schedule(){
    const prior=await this.ctx.storage.getAlarm()
    const next=Math.max(Date.now()+5000,this.lastRun+hour/2)
    if(prior==null||prior>next)await this.ctx.storage.setAlarm(next)
  }
  async alarm(){
    if(Date.now()-this.lastRun<hour/2){
      await this.schedule()
      return
    }
    await this.refresh()
  }
  async refresh(){
    if(!this.job)this.job=this.snapshot().finally(()=>{this.job=null})
    await this.job
  }
  current(){
    const now=Date.now()
    if(!this.recent||now-this.recent.at>=15000||localDay(now)!==localDay(this.recent.at))
      this.recent={at:now,report:this.store.report(now)}
    return this.recent.report
  }
  async snapshot(){
    const now=Date.now()
    this.ctx.storage.transactionSync(()=>this.store.prune(localDay(now)))
    const summary=this.store.report(now)
    // Only projected counters are exposed to the dashboard and Wrangler.
    await this.env.REPORTS.put('summary-v1',JSON.stringify(summary),{expirationTtl:86400})
    this.ctx.storage.kv.put('published',now)
    this.lastRun=now
  }
}
// Keep heartbeat expiry independent from the installation ledger and its
// slower report schedule. The live session index is rebuilt on cold starts.
export class PresenceLedger extends DurableObject{
  #store
  #wake
  async #schedule(due){
    if(!Number.isFinite(due))return
    const storage=this.ctx.storage
    this.#wake??=await storage.getAlarm()
    if(!this.#wake||this.#wake>due){
      await storage.setAlarm(due)
      this.#wake=due
    }
  }
  async #run(change,writing=false){
    const storage=this.ctx.storage
    this.#store??=new PresenceStore(storage.kv)
    try{
      // Refuse a new session if the first cleanup alarm cannot be armed.
      if(writing)await this.#schedule(Date.now()+presenceTTL)
      const result=storage.transactionSync(()=>change(this.#store,Date.now()))
      await this.#schedule(this.#store.deadline())
      return result
    }catch(error){
      this.#store=this.#wake=undefined
      throw error
    }
  }
  ingest(id,event){return this.#run((store,now)=>store.apply(id,event,now),true)}
  current(){return this.#run((store,now)=>store.report(now))}
  alarm(){
    this.#wake=undefined
    return this.#run((store,now)=>store.expire(now))
  }
}

export default {
  async fetch(request,env){
    try{return await accept(request,env,(id,event)=>(event.presence?live(env):ledger(env)).ingest(id,event))}
    catch{return transient()}
  },
  // Repeat on idle days as well so expiry and cohort boundaries keep advancing.
  async scheduled(_event,env){await ledger(env).refresh()}
}

// Live counts belong only to this private read. An archived summary should
// never display an old observation as current connectivity.
export class InsightsStats extends WorkerEntrypoint {
  async current(){
    const [report,presence]=await Promise.all([
      ledger(this.env).current(),
      Promise.resolve().then(()=>live(this.env).current()).catch(()=>null)
    ])
    return {...report,presence}
  }
}
