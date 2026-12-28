import {DurableObject} from 'cloudflare:workers'
import {address} from './vault.mjs'
import {json,limit,method,readJSON} from './wire.mjs'
import {countEvent} from './ops-events.mjs'

const ttl=5*60_000
const fields=new Map([['start','commit'],['join','commit'],['open','publicKey'],
  ['approve','box'],['poll',null],['cancel',null]])
const gone=()=>({status:410,error:'pair_expired'})
const bad=()=>({status:400,error:'invalid'})
const ok=(state,data={})=>({status:200,state,...data})
const binary=(s,n=32)=>{
  if(typeof s!=='string'||s.length!==Math.ceil(n/3)*4)return false
  try{const bytes=atob(s);return bytes.length===n&&btoa(bytes)===s}catch{return false}
}
async function digest(text){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
}

// The eight-character code locates the exchange. It cannot poll, disclose a
// profile, unlock a box or replace either device's private 256-bit ticket.
export async function pair(request,env,ip){
  if(request.method!=='POST')return method('POST')
  if(!(await env.PAIR_IP.limit({key:ip})).success)return limit()
  if(['Cookie','Upgrade','X-Neko-Profile','X-Neko-Scope'].some(h=>request.headers.has(h)))
    return json({error:'unsupported_request'},400)
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'type'},415)
  let data
  try{data=await readJSON(request,1024)}
  catch(e){return json({error:'invalid_payload'},e instanceof RangeError?413:400)}
  const {op,code,ticket}=data||{},extra=fields.get(op)
  if(extra===undefined||typeof code!=='string'||!/^[0-9A-HJKMNP-TV-Z]{8}$/.test(code)||!binary(ticket)||
    Object.keys(data).length!==(extra?4:3)||extra&&!binary(data[extra],op==='approve'?60:32))
    return json({error:'invalid'},400)
  const trusted=request.headers.has('Authorization')
  if(!trusted&&['join','approve'].includes(op)||trusted&&op==='start')return json({error:'unauthorized'},401)
  if((op==='start'||op==='join')&&!(await env.PAIR_OPEN.limit({key:ip})).success)return limit()
  let owner=null
  if(trusted){
    const account=await address(request.headers.get('Authorization'))
    if(!account)return json({error:'unauthorized'},401)
    if(op==='join'&&!(await env.PAIR_OWNER.limit({key:account})).success)return limit()
    owner=await env.PROFILES.getByName(account).socialHandle()
    if(!owner)return json({error:'unauthorized'},401)
  }
  const [name,capability,commitment]=await Promise.all([
    digest('Neko.pair.v1/code/'+code),digest('Neko.pair.v1/ticket/'+ticket),
    op==='open'?digest('Neko.pair.v1/'+(trusted?'owner':'device')+'/'+code+'/'+data.publicKey):null
  ])
  const actor=env.DEVICE_PAIRS.getByName(name)
  const {status,...body}=await actor.exchange(op,owner,capability,extra?data[extra]:null,commitment)
  return json(body,status)
}

// One serialized exchange per code. Only commitments, public keys, hashed
// capabilities and the 60-byte sealed envelope are kept until the deadline.
export class DevicePair extends DurableObject{
  async exchange(op,owner,capability,value,commitment){
    const now=Date.now(),db=this.ctx.storage.kv
    const row=db.get('session')
    if(op==='start'){
      if(row&&row.expiresAt>now)return {status:409,error:'conflict'}
      const expiresAt=now+ttl
      db.put('session',{expiresAt,device:{capability,commit:value}})
      await this.ctx.storage.setAlarm(expiresAt)
      if(row?.device)countEvent(this.ctx,this.env,'pairExpired')
      countEvent(this.ctx,this.env,'pairStarted')
      return ok('waiting',{expiresAt})
    }
    if(!row?.device||row.expiresAt<=now)return gone()
    const {expiresAt}=row
    if(op==='join'){
      if(row.owner||!owner||capability===row.device.capability||value===row.device.commit)return gone()
      row.owner={capability,account:owner,commit:value}
      db.put('session',row)
      countEvent(this.ctx,this.env,'pairJoined')
      return ok('waiting',{expiresAt,commit:row.device.commit})
    }
    const side=owner?row.owner:row.device,other=owner?row.device:row.owner
    if(!side||side.capability!==capability||owner&&side.account!==owner)return gone()
    // A consumed exchange holds only the deadline to prevent replay or
    // re-registration under the same code during its original lifetime.
    const close=()=>db.put('session',{expiresAt})
    if(op==='cancel'){
      close()
      return ok('cancelled')
    }
    if(op==='open'){
      if(!other||(!owner&&!other.publicKey)||side.commit!==commitment||value===other.publicKey||
         side.publicKey&&side.publicKey!==value||row.box)return bad()
      side.publicKey=value
      db.put('session',row)
    }
    if(op==='approve'){
      if(!owner||!side.publicKey||!other.publicKey||row.box)return gone()
      row.box=value
      db.put('session',row)
      countEvent(this.ctx,this.env,'pairApproved')
      return ok('approved')
    }
    if(row.box){
      if(owner)return ok('approved')
      close()
      countEvent(this.ctx,this.env,'pairDelivered')
      return ok('approved',{box:row.box})
    }
    if(!other?.publicKey)return ok('waiting',{expiresAt})
    return ok('checking',{expiresAt,commit:other.commit,publicKey:other.publicKey})
  }
  async alarm(){
    const row=this.ctx.storage.kv.get('session')
    if(row&&row.expiresAt>Date.now())await this.ctx.storage.setAlarm(row.expiresAt)
    else if(row){
      this.ctx.storage.kv.delete('session')
      if(row.device)countEvent(this.ctx,this.env,'pairExpired')
    }
  }
}
