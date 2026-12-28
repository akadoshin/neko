import {DurableObject} from 'cloudflare:workers'
import {OperationsStore,checks} from './ops-store.mjs'
import {probe} from './ops-probes.mjs'
import {catalog} from './catalog.mjs'
import {json} from './wire.mjs'

// Check the application dependencies directly without generating traffic in
// app business counters, spending inference tokens, or creating dummy rooms.
function check(name,env,ctx){
  if(name==='usage')return probe(name,request=>env.STATS_HEALTH.fetch(request))
  if(name==='catalog')return probe(name,request=>catalog(request,env,ctx))
  if(name==='trends'||name==='calendar')return probe(name,async()=>{
    const data=await env.FEEDS.getByName('bulletin:1:'+name).getBulletin(name)
    return data.value?json(data.value):json({},503)
  })
  return probe(name)
}

export class Operations extends DurableObject {
  constructor(ctx,env){
    super(ctx,env)
    this.store=new OperationsStore(ctx.storage.sql)
    this.published=ctx.storage.kv.get('published')??0
  }
  count(names,n){
    this.ctx.storage.transactionSync(()=>this.store.count(names,n))
    return this.start()
  }
  request(name,status,ms,cache,events){
    this.ctx.storage.transactionSync(()=>this.store.request(name,status,ms,cache,events))
    return this.start()
  }
  async start(){
    // Coalesce the first burst and surface changes before the next cron tick.
    // Never schedule an extra check more often than once per two minutes.
    if(Date.now()-this.published<120000||this.armed||this.job)return
    this.armed=true
    try{
      if(await this.ctx.storage.getAlarm()===null)await this.ctx.storage.setAlarm(Date.now()+8000)
    }catch{this.armed=false}
  }
  async alarm(){this.armed=false;await this.refresh()}
  async refresh(){
    if(Date.now()-this.published<60000)return
    if(!this.job)this.job=this.snapshot().finally(()=>{this.job=null})
    await this.job
  }
  async current(){
    const [mika,community]=await Promise.all([
      this.env.MIKA_METER.getByName('neko-global').snapshot().catch(()=>null),
      this.env.SOCIAL_DIRECTORY.getByName('relationships:v1').population().catch(()=>null)
    ])
    return {...this.store.report(Date.now()),mika,community}
  }
  async recheck(){
    // Only the operator service can force a measurement. A previous read
    // could have started just before a repair, so let it finish first.
    if(this.job)await this.job
    this.job=this.snapshot().finally(()=>{this.job=null})
    await this.job
    return this.store.report(Date.now()).checks
  }
  async snapshot(){
    const results=await Promise.all(checks.map(name=>check(name,this.env,this.ctx)))
    const now=Date.now()
    this.ctx.storage.transactionSync(()=>this.store.sample(results,now))
    const summary=await this.current()
    await this.env.OPS_REPORTS.put('operations-v1',JSON.stringify(summary),{expirationTtl:86400})
    this.ctx.storage.kv.put('published',now)
    this.published=now
  }
}
