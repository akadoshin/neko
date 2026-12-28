export const presenceTTL=90000
const interval=10*60000,buckets=144
const fields=['v','action','token','state','seq']
const states=['active','playing','away']
export function parsePresence(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||input.v!==1||input.action!=='presence'||
    Object.keys(input).length!==fields.length||!fields.every(k=>Object.hasOwn(input,k))||
    typeof input.token!=='string'||!/^[0-9a-f]{64}$/.test(input.token)||
    !states.includes(input.state)||!Number.isSafeInteger(input.seq)||input.seq<1||input.seq>2147483647)return
  return {presence:input.state,seq:input.seq}
}

// Isolated SQLite-backed Durable Object KV. Only a digest of a random session
// token reaches this object. No installation keys, device details or media.
// The ordered maps bound recovery work and avoid scanning sessions per beat.
export class PresenceStore{
  constructor(kv,limit=4096){
    this.kv=kv
    this.limit=limit
    const entries=[...kv.list({prefix:'live:',limit:limit+1})]
    if(entries.length>limit)throw Error('Presence capacity exceeded')
    this.sessions=new Map(entries.sort((a,b)=>a[1].expires-b[1].expires))
    this.peaks=new Map([...kv.list({prefix:'peak:',limit:buckets})].map(([,v])=>[v.at,v]).sort(([a],[b])=>a-b))
    this.incomplete=kv.get('incomplete')||0
    this.active=this.playing=0
    for(const item of this.sessions.values())this.adjust(item.state,1)
  }
  adjust(state,delta){
    if(state!=='away')this.active+=delta
    if(state==='playing')this.playing+=delta
  }
  expire(now){
    for(const [key,item] of this.sessions){
      if(item.expires>now)break
      this.adjust(item.state,-1)
      this.sessions.delete(key)
      this.kv.delete(key)
    }
    for(const at of this.peaks.keys()){
      if(at+interval*buckets>now)break
      this.peaks.delete(at)
      this.kv.delete('peak:'+at)
    }
    if(this.incomplete&&this.incomplete<=now){
      this.kv.delete('incomplete')
      this.incomplete=0
    }
  }
  deadline(){
    const first=this.sessions.values().next().value
    const peak=this.peaks.keys().next().value
    return Math.min(first?.expires??Infinity,peak==null?Infinity:peak+interval*buckets,this.incomplete||Infinity)
  }
  apply(id,{presence:state,seq},now){
    this.expire(now)
    const key='live:'+id,prior=this.sessions.get(key)
    if(prior&&seq<=prior.seq)return 204
    if(!prior&&this.sessions.size>=this.limit){
      // Do not publish an undercount. Coalesce overflow writes and allow the
      // last rejected heartbeat to age out before showing live values again.
      const until=Math.ceil((now+presenceTTL)/30000)*30000
      if(until>this.incomplete){
        this.incomplete=until
        this.kv.put('incomplete',until)
      }
      return 429
    }
    if(prior){
      this.adjust(prior.state,-1)
      this.sessions.delete(key)
    }
    // Away stops counting immediately. Retain only the sequence fence for
    // one expiry window so an older in-flight beat cannot revive the session.
    const item={state,seq,expires:now+presenceTTL}
    this.kv.put(key,item)
    this.sessions.set(key,item)
    this.adjust(state,1)
    if(!this.incomplete)this.observe(now)
    return 204
  }
  observe(now){
    const at=Math.floor(now/interval)*interval
    const previous=this.peaks.get(at)
    if(previous&&previous.active>=this.active&&previous.playing>=this.playing)return
    const peak={at,active:Math.max(previous?.active??0,this.active),playing:Math.max(previous?.playing??0,this.playing)}
    this.kv.put('peak:'+at,peak)
    this.peaks.set(at,peak)
  }
  report(now){
    this.expire(now)
    if(this.incomplete)return null
    const history=Array.from(this.peaks.values(),({at,active,playing})=>({at:new Date(at).toISOString(),active,playing}))
    return {active:this.active,playing:this.playing,at:new Date(now).toISOString(),windowSeconds:presenceTTL/1000,history}
  }
}
