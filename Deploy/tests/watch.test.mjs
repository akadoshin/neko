import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {watch,watchInbox,watchRevoke} from '../watch.mjs'

const uuid=()=>crypto.randomUUID()
const series={slug:'night',source:'jk',number:'3',title:'Night',next:'4'}
function fixture(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const storage={sql:{exec:(text,...args)=>db.prepare(text).all(...args)}}
  const all=Array.from({length:5},()=>uuid()),[a,b,c,d,e]=all
  const devices=new Map(all.map(id=>[id,uuid()]))
  let now=Date.now(),seq=0,room,turn,ephemeral=new Map()
  const context=id=>({id,storage,ephemeral,now,allowed:(x,y)=>x!==y&&![x,y].includes(e),
    user:key=>({name:'Viewer '+all.indexOf(key)}),blocked:()=>false,muted:()=>false,bump:()=>{}})
  const call=(id,op,values={})=>{
    const r=watch(context(id),{op:'watch.'+op,seq:++seq,device:devices.get(id),room,turn,...values})
    if(r.state&&op==='start'){room=r.state.room;turn=r.state.turn}
    return r
  }
  function request(...args){
    const r=call(...args)
    assert.equal(r.status,200,JSON.stringify(r))
    return r.state||r
  }
  const start=(mode='sofa',peers=[b])=>request(a,'start',{mode,peers,item:series,seconds:10,consent:true})
  const join=(id,consent=true)=>request(id,'join',{consent})
  const poll=(id=a,more={})=>request(id,'poll',{duration:300,waiting:false,...more})
  const control=(action,more={})=>request(a,'control',{action,...more})
  return {a,b,c,d,e,call,request,context,poll,control,start,join,hibernate:()=>{ephemeral=new Map()},
    advance:ms=>{now+=ms},inbox:id=>watchInbox(context(id))}
}
test('Watch rooms restrict recipients, identities, media, membership and per-device acceptance',t=>{
  const {a,b,c,d,e,call,start,join,inbox,context}=fixture(t)
  const data={peers:[b],item:series,seconds:0,mode:'group'}
  for(const value of [{peers:[a]},{peers:[e]},{peers:[b,b]},{item:{...series,privateVideo:true}},
    {item:{...series,source:'local'}},{item:{...series,title:'https://bad.example'}}])
    assert.equal(call(a,'start',{...data,...value}).ok,false)
  start()
  assert.equal(inbox(c).invites.length,0)
  assert.equal(inbox(b).invites.length,1)
  assert.equal(call(c,'join').status,404)
  join(b)
  assert.equal(call(b,'join',{device:uuid()}).status,409)
  assert.equal(call(b,'poll',{device:uuid()}).status,404)
  assert.equal(call(d,'chat',{type:'chat',text:'hello'}).status,404)
  watchRevoke(context(b),a)
  assert.equal(call(a,'poll').status,404)
  assert.equal(inbox(a).live.length,0)
})
test('One screen credits accepted intervals only, excluding gaps, seeks, pauses, late join and refusal',t=>{
  const {a,b,advance,start,join,poll,request,inbox,control}=fixture(t)
  start()
  poll()
  control('play')
  advance(5000)
  assert.equal(poll().seconds,10)
  join(b,false)
  advance(1000)
  assert.equal(poll(b).progress,null)
  request(b,'consent',{consent:true})
  advance(2500)
  assert.deepEqual(poll(b).progress.intervals,[[11,13.5]])
  control('seek',{seconds:215})
  advance(1000)
  control('pause')
  const value=poll(b)
  assert.deepEqual(value.progress.intervals,[[11,13.5],[215,216]])
  assert.equal(inbox(a).markers[0].seconds,216)
  request(b,'consent',{consent:false})
  control('play')
  advance(500)
  assert.equal(poll(b).progress,null)
  request(b,'leave')
  assert.equal(inbox(a).markers[0].seconds,216)
  assert.equal(inbox(b).live.length,0)
})
test('A stopped player pauses the clock only if the transport revision is current',t=>{
  const {b,advance,start,join,poll,control}=fixture(t)
  start('group')
  join(b)
  poll();poll(b)
  const {revision}=control('play')
  advance(1000)
  assert.equal(poll(b,{stopped:true,revision:revision-1}).paused,false)
  advance(1000)
  const stopped=poll(b,{stopped:true,revision})
  assert.equal(stopped.paused,true)
  assert.equal(stopped.seconds,11)
  assert.deepEqual(stopped.progress.intervals,[[10,11]])
})
test('Group holds on buffering, incompatible edits, stale guests and process restart',t=>{
  const {b,c,advance,start,join,poll,control,hibernate}=fixture(t)
  start('group',[b,c])
  join(b);join(c)
  poll();poll(b)
  control('play')
  assert.equal(poll(c,{duration:290}).holding,'edition')
  advance(1000)
  assert.equal(poll().seconds,10)
  assert.equal(poll(c).holding,'')
  advance(2000)
  assert.equal(poll(b,{waiting:true}).holding,'loading')
  advance(1500)
  assert.equal(poll(b).seconds,12)
  advance(2000)
  assert.equal(poll().seconds,14)
  advance(16000)
  assert.equal(poll().holding,'away')
  assert.ok(poll().seconds<=22)
  hibernate()
  assert.equal(poll().paused,true)
})
test('Group messages remain ephemeral and episode changes require unanimous votes',t=>{
  const {a,b,c,advance,start,join,poll,control,request,call}=fixture(t)
  start('group',[b,c]);join(b);join(c);poll();poll(b);poll(c)
  request(c,'chat',{type:'reaction',text:'kiss'})
  assert.equal(poll(b).messages[0].text,'kiss')
  advance(400)
  assert.equal(call(b,'chat',{type:'reaction',text:'bad'}).status,400)
  assert.equal(call(b,'chat',{type:'chat',text:'https://bad.example'}).status,400)
  control('seek',{seconds:299});control('play');advance(1000)
  assert.equal(request(a,'vote',{next:{...series,number:'4',next:'5'},yes:true}).item.number,'3')
  assert.equal(request(b,'vote',{yes:true}).item.number,'3')
  const next=request(c,'vote',{yes:true})
  assert.equal(next.item.number,'4')
  assert.equal(next.messages.length,0)
  assert.equal(next.previous.item.number,'3')
  assert.equal(next.previous.seconds,300)
  assert.equal(call(b,'control',{action:'seek',seconds:110}).status,409)
  assert.equal(poll().holding,'loading')
})
test('Retroactive registration requires recipient consent and supports correction, replay-safe retries, undo and expiry',t=>{
  const {a,b,c,inbox,call,request,advance}=fixture(t)
  const propose=()=>request(a,'propose',{peer:b,item:series,start:0,seconds:60,duration:90}).room
  const room=propose(),data={room,start:5,seconds:55}
  assert.equal(inbox(b).pending.length,1)
  assert.equal(inbox(b).markers.length,0)
  assert.equal(call(c,'accept',data).status,404)
  assert.deepEqual(request(b,'accept',data).progress.intervals,[[5,55]])
  assert.deepEqual(request(b,'accept',{...data,start:0}).progress.intervals,[[5,55]])
  assert.equal(inbox(a).markers[0].seconds,55)
  request(b,'undo',{room})
  assert.equal(inbox(a).markers.length,0)
  const pending=propose()
  advance(8*86400000)
  assert.equal(call(b,'accept',{...data,room:pending}).status,404)
  assert.equal(inbox(b).pending.length,0)
})
