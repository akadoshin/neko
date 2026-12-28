import {periods,charge,model} from './costs.mjs'

// A single SQLite-backed object serializes only short, synchronous bookkeeping
// operations. A provider call never holds this lock. No questions or API keys.
export class Ledger {
  constructor(sql,limits){
    this.db=sql
    this.limits=limits
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS usage (
        bucket TEXT PRIMARY KEY, expiry INTEGER NOT NULL,
        requests INTEGER NOT NULL DEFAULT 0, deep INTEGER NOT NULL DEFAULT 0,
        micros INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0,
        input INTEGER NOT NULL DEFAULT 0, output INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS stale_usage ON usage(expiry);
      CREATE TABLE IF NOT EXISTS reservations (
        ticket TEXT PRIMARY KEY, actor TEXT UNIQUE NOT NULL, until INTEGER NOT NULL,
        day TEXT NOT NULL, month TEXT NOT NULL, engine TEXT NOT NULL, micros INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS cooldown (provider TEXT PRIMARY KEY, until INTEGER NOT NULL);
    `)
  }
  one(sql,...args){return this.db.exec(sql,...args).toArray()[0]}
  bucket(id){return this.one('SELECT requests,deep,micros FROM usage WHERE bucket=?',id)||{requests:0,deep:0,micros:0}}
  // Read only aggregate buckets. Keep identity-scoped rows, tickets and network
  // quotas out of the projection, even temporarily. No collection or cleanup here.
  snapshot(now){
    const {day,month}=periods(now)
    const previousMonth=new Date(Date.parse(month+'-01T00:00:00Z')-1).toISOString().slice(0,7)
    const dates=Array.from({length:30},(_,i)=>periods(now-(29-i)*86400).day)
    const rows=this.db.exec(`SELECT bucket,requests,deep,micros,failures,input,output FROM usage
      WHERE bucket BETWEEN ? AND ? OR bucket IN (?,?) OR bucket GLOB ?`,
      'day:'+dates[0],'day:'+day,'month:'+month,'month:'+previousMonth,'model:'+month+':*').toArray()
    const sums=new Map(),models=[]
    for(const {bucket,...stats} of rows){
      if(!bucket.startsWith('model:')){sums.set(bucket,stats);continue}
      const engine=bucket.split(':')[2],info=model(engine)
      if(info?.model)models.push({engine,provider:info.provider,model:info.model,...stats})
    }
    models.sort((a,b)=>b.micros-a.micros||a.engine.localeCompare(b.engine))
    const get=key=>sums.get(key)??{requests:0,deep:0,micros:0,failures:0,input:0,output:0}
    const daily=dates.map(day=>({day,...get('day:'+day)}))
    const inFlight=this.one('SELECT count(*) AS n FROM reservations WHERE until>?',now).n
    const cooldowns=this.db.exec(`SELECT provider,until FROM cooldown
      WHERE until>? AND provider IN ('openai','anthropic') ORDER BY provider`,now).toArray()
      .map(({provider,until})=>({provider,until}))
    const {day:dailyLimit,month:monthlyLimit,linked,guest}=this.limits
    return {day,month,previousMonth,limits:{day:dailyLimit,month:monthlyLimit,linked,guest},
      today:get('day:'+day),current:get('month:'+month),previous:get('month:'+previousMonth),
      daily,models,inFlight,cooldowns}
  }
  cleanup(now){
    // An expired ticket releases concurrency only. Its full reservation stays charged.
    this.db.exec('DELETE FROM reservations WHERE until<=?',now)
    this.db.exec('DELETE FROM usage WHERE bucket IN (SELECT bucket FROM usage WHERE expiry<=? LIMIT 100)',now)
  }
  usage({actor,linked,network},now,continuation=false){
    const p=periods(now),l=this.limits
    const limit=linked?l.linked:l.guest
    const actorUse=this.bucket(p.day+':u:'+actor)
    const day=this.bucket('day:'+p.day),month=this.bucket('month:'+p.month)
    const net=this.bucket(p.day+':n:'+network)
    const netFull=net.requests>=200||(!linked&&this.bucket(p.day+':g:'+network).requests>=40)
    const remaining=Math.max(0,limit-actorUse.requests)
    // Every valid request reserves at least the protocol overhead plus 160 output tokens.
    const minimum=charge('haiku',512,160)
    const monthly=month.micros+minimum>l.month
    const full=monthly||day.micros+minimum>l.day
    return {limit,remaining,linked,available:!full&&(continuation||(!netFull&&remaining>0)),resetAt:monthly?p.monthReset:p.resetAt}
  }
  reserve(ctx,choices,input,now,ticket,continuation=false){
    this.cleanup(now)
    const p=periods(now),l=this.limits
    const status=this.usage(ctx,now,continuation)
    const reject=(error,retryAfter)=>({...status,available:false,error,retryAfter,resetAt:error==='quota'?now+retryAfter:status.resetAt})
    if(!status.available)return reject('quota',status.resetAt-now)
    if(this.one('SELECT 1 FROM reservations WHERE actor=?',ctx.actor)||
      this.one('SELECT count(*) AS n FROM reservations').n>=12)return reject('rate',5)
    const day=this.bucket('day:'+p.day),month=this.bucket('month:'+p.month)
    const actor=this.bucket(p.day+':u:'+ctx.actor)
    const cooled=new Set(this.db.exec('SELECT provider FROM cooldown WHERE until>?',now).toArray().map(r=>r.provider))
    let cheapest=Infinity
    for(const choice of choices){
      if(cooled.has(choice.provider))continue
      const deep=choice.engine==='mini'?1:0
      if(deep&&(actor.deep>=(ctx.linked?8:2)||day.micros>=l.day*.8||month.micros>=l.month*.85))continue
      const cost=charge(choice.engine,input,choice.maxTokens)
      cheapest=Math.min(cheapest,cost)
      if(day.micros+cost>l.day||month.micros+cost>l.month)continue
      const add=(key,expiry,price=0)=>this.db.exec(`INSERT INTO usage(bucket,expiry,requests,deep,micros) VALUES(?,?,1,?,?)
        ON CONFLICT(bucket) DO UPDATE SET requests=requests+1,deep=deep+excluded.deep,micros=micros+excluded.micros`,key,expiry,deep,price)
      add('day:'+p.day,p.resetAt+32*86400,cost)
      add('month:'+p.month,p.monthReset+92*86400,cost)
      add('model:'+p.month+':'+choice.engine,p.monthReset+92*86400,cost)
      if(!continuation){
        add(p.day+':u:'+ctx.actor,p.resetAt)
        add(p.day+':n:'+ctx.network,p.resetAt)
        if(!ctx.linked)add(p.day+':g:'+ctx.network,p.resetAt)
      }else if(deep){
        this.db.exec('UPDATE usage SET deep=deep+1 WHERE bucket=?',p.day+':u:'+ctx.actor)
      }
      this.db.exec('INSERT INTO reservations VALUES(?,?,?,?,?,?,?)',ticket,ctx.actor,now+90,p.day,p.month,choice.engine,cost)
      return {ticket,choice}
    }
    if(!Number.isFinite(cheapest))return reject('unavailable',60)
    return reject('quota',(month.micros+cheapest>l.month?p.monthReset:p.resetAt)-now)
  }
  settle(ticket,measured,failed,cool,now,next){
    const row=this.one('SELECT * FROM reservations WHERE ticket=?',ticket)
    if(!row)return
    let amount=row.micros,input=0,output=0
    if(measured){
      try{
        amount=charge(row.engine,measured.tokensIn,measured.tokensOut)
        input=measured.tokensIn
        output=measured.tokensOut
      }catch{ /* keep the full reserve when the usage report cannot be verified */ }
    }
    this.db.exec('DELETE FROM reservations WHERE ticket=?',ticket)
    for(const key of ['day:'+row.day,'month:'+row.month,'model:'+row.month+':'+row.engine]){
      this.db.exec('UPDATE usage SET micros=micros+?,failures=failures+?,input=input+?,output=output+? WHERE bucket=?',
        amount-row.micros,failed?1:0,input,output,key)
    }
    if(cool)this.db.exec('INSERT OR REPLACE INTO cooldown VALUES(?,?)',row.engine==='haiku'?'anthropic':'openai',now+cool)
    // Continuations are internal, atomic and single-use. Keep both financial
    // reservations, but don't charge a second personal or network slot.
    if(next&&failed&&!measured&&cool&&row.actor===next.user.actor&&row.day===periods(now).day){
      return this.reserve(next.user,next.choices,next.estimate,now,next.ticket,true)
    }
  }
}
