import test from 'node:test'
import assert from 'node:assert/strict'
import {account,check,identity,local,send} from './api.mjs'

test('Worker accepts household and cross-account group members, isolates outsiders and revokes active sessions',{skip:!local&&process.env.NEKO_SOCIAL_LIVE!=='1'},async t=>{
  const tokens=[identity(),identity(),identity()]
  for(const token of tokens){
    await check(await account(token,'POST'),200)
    t.after(async()=>{await check(await account(token,'DELETE',null,{'X-Neko-Household':'all'}),200)})
  }
  async function device(name,token) {
    const id=crypto.randomUUID(),profile=identity()
    let seq=0
    const post=async(op,fields={},expect=200)=>check(await send('social',{
      method:'POST',headers:{Authorization:'Bearer '+token,'X-Neko-Profile':profile,'Content-Type':'application/json'},
      body:JSON.stringify({op,name,avatar:2,device:id,seq:++seq,...fields})
    }),expect)
    const me=(await post('state')).me
    return {id:me.id,post}
  }
  const a=await device('Night',tokens[0]),b=await device('Cloud',tokens[0])
  const c=await device('Moon',tokens[1]),d=await device('Sun',tokens[2])
  const {code}=await a.post('code')
  await c.post('request',{code})
  await a.post('approve',{peer:c.id})
  const peers=[b.id,c.id],item={title:'Room test',slug:'night',number:'7',source:'jk'}
  const {room,turn}=(await a.post('watch.start',{item,peers,mode:'group',seconds:0,consent:true})).state
  assert.equal((await d.post('state')).watch.invites.length,0)
  await d.post('watch.join',{room},404)
  for(const p of [b,c]){
    assert.equal((await p.post('state')).watch.invites[0].room,room)
    await p.post('watch.join',{room,consent:p===b})
  }
  for(const p of [a,b,c])await p.post('watch.poll',{room,turn,duration:150})
  const play={room,turn,action:'play'}
  assert.equal((await c.post('watch.control',play)).state.paused,false)
  await b.post('watch.chat',{room,turn,type:'reaction',text:'cool'})
  const checked=(await a.post('watch.control',{room,turn,action:'pause'})).state
  assert.equal(checked.messages[0].text,'cool')
  assert.equal(checked.members.length,3)
  assert.equal(checked.progress.intervals.length,1)
  const saved=(await a.post('watch.poll',{room,turn,since:0})).state
  const tick=(await a.post('watch.poll',{room,turn,since:saved.seq})).state
  assert.equal(tick.base,saved.seq)
  assert.equal(tick.messages,undefined)
  assert.equal(tick.members,undefined)
  assert.deepEqual(tick.progress.intervals,checked.progress.intervals)
  const full=(await a.post('watch.poll',{room,turn,since:saved.seq})).state
  assert.equal(full.messages[0].text,'cool')
  assert.equal(full.members.length,3)
  assert.equal((await c.post('watch.poll',{room,turn})).state.progress,null)
  await c.post('block',{peer:a.id})
  await a.post('watch.poll',{room,turn},404)
  const sofa=(await a.post('watch.start',{item,peers:[b.id],mode:'sofa',seconds:5,consent:true})).state
  await b.post('watch.join',{room:sofa.room,consent:true})
  assert.equal((await a.post('watch.poll',{room:sofa.room,turn:sofa.turn,duration:150})).state.holding,'')
  await a.post('watch.leave',{room:sofa.room})
  assert.equal((await b.post('state')).watch.live.length,0)
})
