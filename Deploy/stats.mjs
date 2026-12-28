import {DurableObject} from 'cloudflare:workers'
import {UsageStore} from './usage-store.mjs'
import {accept,localDay} from './usage-wire.mjs'

const ledger=env=>env.USAGE.getByName('neko-usage-v1')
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
  async snapshot(){
    const now=Date.now()
    this.ctx.storage.transactionSync(()=>this.store.prune(localDay(now)))
    const summary=this.store.report(now)
    // There is no public read route. Only the operator's existing Cloudflare
    // login can read the aggregate via Wrangler. No pseudonyms leave SQLite.
    await this.env.REPORTS.put('summary-v1',JSON.stringify(summary),{expirationTtl:86400})
    this.ctx.storage.kv.put('published',now)
    this.lastRun=now
  }
}
export default {
  async fetch(request,env){
    try{return await accept(request,env,(id,event)=>ledger(env).ingest(id,event))}
    catch{return transient()}
  },
  // Repeat on idle days as well so expiry and cohort boundaries keep advancing.
  async scheduled(_event,env){await ledger(env).refresh()}
}
