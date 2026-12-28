import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {registerHooks} from 'node:module'
import {randomBytes} from 'node:crypto'
import {validBatch} from '../ops-events.mjs'

// Use the production actors and event adapter with in-memory SQLite and KV.
// The only Worker runtime import needed here is the base constructor.
const hooks=registerHooks({resolve(name,context,next){
  if(name!=='cloudflare:workers')return next(name,context)
  const base='export class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env}}'
  return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(base)}
}})
const {SocialDirectory,SocialList}=await import('../social.mjs')
const {ProfileVault}=await import('../vault.mjs')
const {DevicePair}=await import('../pair.mjs')
hooks.deregister()

function fixture(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const counts={},calls=[],pending=[]
  const storage={
    kv:Object.assign(new Map(),{put:Map.prototype.set}),getAlarm:async()=>null,setAlarm:async()=>{},deleteAlarm:async()=>{},
    deleteAll:async()=>storage.kv.clear(),
    sql:{exec(sql,...args){
      const rows=db.prepare(sql).all(...args)
      return Object.assign(rows,{toArray:()=>rows})
    }},
    transactionSync(fn){
      db.exec('BEGIN')
      try{
        const value=fn()
        db.exec('COMMIT')
        return value
      }catch(error){db.exec('ROLLBACK');throw error}
    }
  }
  const ctx={storage,waitUntil:task=>pending.push(task),getWebSockets:()=>[]}
  const env={OPS:{getByName:()=>({count:(...args)=>calls.push(args)})}}
  async function check(expected){
    await Promise.all(pending.splice(0))
    for(const call of calls.splice(0)){
      assert.equal(call.length,2)
      const [key,n]=call,names=Array.isArray(key)?key:[key]
      assert.ok(validBatch(names,n))
      for(const name of names)counts[name]=(counts[name]??0)+n
    }
    assert.deepEqual(counts,expected)
  }
  return {ctx,env,check,db}
}

test('Friend and invitation counters follow committed transitions, deduplicate retries and expire in batches',async t=>{
  const {ctx,env,check,db}=fixture(t)
  const dir=new SocialDirectory(ctx,env)
  async function user(name){
    const publicKey=randomBytes(32).toString('base64')
    const call=(op,fields={})=>dir.dispatch(name,'profile',{name,avatar:2,publicKey,op,...fields})
    const {me}=await call('state')
    return {...me,call}
  }
  const a=await user('A'),b=await user('B'),c=await user('C')
  const link=()=>a.call('friendLink',{color:1,code:a.friendCode})
  assert.equal((await link()).handle,(await link()).handle)
  const ask=()=>b.call('request',{code:a.friendCode})
  assert.equal((await ask()).status,200)
  assert.equal((await ask()).status,409)
  const times=[]
  ctx.storage.setAlarm=async at=>times.push(at)
  assert.deepEqual(await dir.reviewInvitations(),{pending:1,invitations:0,roomInvites:0,rescheduled:true})
  assert.equal(times.length,1)
  ctx.storage.getAlarm=async()=>times[0]
  assert.equal((await dir.reviewInvitations()).rescheduled,false)
  assert.equal((await ask()).status,409)
  await b.call('decline',{peer:a.id})
  await ask()
  await a.call('decline',{peer:b.id})
  await ask()
  await a.call('approve',{peer:b.id})
  const invite=()=>a.call('invite',{peer:b.id,box:'A'.repeat(40)})
  const first=await invite()
  assert.equal(first.id,(await invite()).id)
  await b.call('accept',{id:first.id})
  assert.equal((await b.call('accept',{id:first.id})).status,404)
  await a.call('dismiss',{id:(await invite()).id})
  await b.call('dismiss',{id:(await invite()).id})
  await invite()
  await c.call('request',{code:a.friendCode})
  await c.call('request',{code:b.friendCode})
  assert.deepEqual({...dir.population()},{households:3,profiles:3,friends:1,pending:2,invitations:1,
    liveRooms:0,liveMembers:0,roomInvites:0})
  db.exec('UPDATE requests SET expires=0; UPDATE letters SET expires=0')
  await dir.alarm()
  await dir.alarm()
  await check({friendLink:1,friendRequest:5,friendWithdraw:1,friendDecline:1,friendApprove:1,
    friendExpired:2,directInvite:4,directAccept:1,directDecline:1,directExpired:1})
})

test('Failed transactions emit no metrics and a successful retry counts exactly once',async t=>{
  const {ctx,env,check}=fixture(t)
  const dir=new SocialDirectory(ctx,env)
  const state=name=>dir.dispatch(name,'profile',{name,op:'state',avatar:1})
  const {me}=await state('a')
  await state('b')
  const request=()=>dir.dispatch('b','profile',{op:'request',name:'b',avatar:1,code:me.friendCode})
  const original=dir.bump
  dir.bump=()=>{throw Error('rollback')}
  await assert.rejects(request(),/rollback/)
  await check({})
  dir.bump=original
  assert.ok((await request()).ok)
  await check({friendRequest:1})
})

test('Shared list counters deduplicate repeated adds and votes',async t=>{
  const {ctx,env,check}=fixture(t)
  const list=new SocialList(ctx,env)
  const add={op:'add',item:{title:'Test',source:'jk',slug:'test'}}
  const [{key}]=list.apply('a','b','a',add).items
  list.apply('a','b','b',add)
  const vote={op:'vote',value:true,key}
  for(const id of ['a','a','b','b'])list.apply('a','b',id,vote)
  await check({sharedAdd:1,sharedMatch:1})
})

test('Retries, revocation and repeated alarms do not overcount household invitations or accounts',async t=>{
  const {ctx,env,check}=fixture(t)
  const vault=new ProfileVault(ctx,env)
  const record={id:'a'.repeat(32),box:'A'.repeat(40)}
  for(let i=0;i<2;i++)await vault.change('POST')
  for(let i=0;i<2;i++)await vault.invitation('PUT',record)
  await vault.invitation('DELETE',{id:record.id})
  await vault.alarm()
  await vault.invitation('PUT',record)
  ctx.storage.kv.get('invite').expiresAt=0
  await vault.alarm()
  await vault.alarm()
  for(let i=0;i<2;i++)await vault.change('DELETE')
  await check({accountCreated:1,householdInvite:2,householdExpired:1,accountDeleted:1})
})

test('A device handoff counts only the first envelope retrieval, never polls or cancelled transfers',async t=>{
  const {ctx,env,check}=fixture(t)
  const actor=new DevicePair(ctx,env)
  const device=op=>actor.exchange(op,null,'receiver','key','key')
  const owner=op=>actor.exchange(op,'owner','sender','other','other')
  await device('start')
  await owner('join')
  await owner('open')
  await device('open')
  await device('poll')
  await owner('approve')
  await owner('poll')
  await device('poll')
  await device('poll')
  ctx.storage.kv.get('session').expiresAt=0
  await actor.alarm()
  await device('start')
  await device('cancel')
  ctx.storage.kv.get('session').expiresAt=0
  await device('start')
  ctx.storage.kv.get('session').expiresAt=0
  await actor.alarm()
  await actor.alarm()
  await check({pairStarted:3,pairJoined:1,pairApproved:1,pairDelivered:1,pairExpired:1})
})

test('Community stock counts connected household members without exposing identities or playback',async t=>{
  const {ctx,env}=fixture(t)
  const dir=new SocialDirectory(ctx,env)
  dir.register('home','one',{name:'private A',avatar:0})
  const peer=dir.register('home','two',{name:'private B',avatar:0})
  const counts={households:1,profiles:2,friends:0,pending:0,invitations:0}
  assert.deepEqual(dir.population(),{...counts,liveRooms:0,liveMembers:0,roomInvites:0})
  const {state}=await dir.dispatch('home','one',{name:'private A',avatar:0,op:'watch.start',device:crypto.randomUUID(),
    peers:[peer.id],mode:'sofa',seconds:5,item:{slug:'night',source:'jk',number:'3',title:'Night'}})
  assert.deepEqual(dir.population(),{...counts,liveRooms:0,liveMembers:0,roomInvites:1})
  await dir.dispatch('home','two',{name:'private B',avatar:0,op:'watch.join',device:crypto.randomUUID(),room:state.room})
  assert.deepEqual(dir.population(),{...counts,liveRooms:1,liveMembers:2,roomInvites:0})
})
