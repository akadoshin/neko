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
    await p.post('watch.join',{room,consent:p===b,countdown:local})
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
  if(local){
    const key=full.messages[0].key
    await d.post('watch.react',{room,turn,key,text:'heart'},404)
    await a.post('watch.react',{room,turn,key,text:'heart'})
    const updated=(await b.post('watch.poll',{room,turn})).state
    assert.deepEqual(updated.messages[0].reactions,[{id:a.id,text:'heart'}])
    assert.equal(updated.members[0].avatar,2)
    assert.ok(updated.features.breaks&&updated.features.reply)
    const replied=(await c.post('watch.chat',{room,turn,type:'chat',text:'That scene!',replyTo:key})).state
    assert.equal(replied.messages.at(-1).replyTo,key)
    await c.post('watch.control',play)
    const paused=(await b.post('watch.control',{room,turn,action:'away'})).state
    const owner=paused.members.find(v=>v.id===b.id)
    assert.ok(paused.paused&&owner.break.canResume)
    const back={room,turn,action:'back',key:owner.break.key,resume:true}
    await a.post('watch.control',back,409)
    const resumed=(await b.post('watch.control',back)).state
    assert.equal(resumed.paused,false)
    assert.equal(resumed.messages.at(-1).resumed,true)
    assert.equal(resumed.members.find(v=>v.id===b.id).break,undefined)
    const notice=(await a.post('watch.chat',{room,turn,type:'away'})).state
    assert.equal(notice.paused,false)
    assert.equal(notice.members[0].break.canResume,false)
    await c.post('watch.control',{room,turn,action:'pause'})
    const stopped=(await a.post('watch.control',{...back,key:notice.members[0].break.key})).state
    assert.equal(stopped.paused,true)
    assert.equal(stopped.messages.at(-1).resumed,false)
    const change={room,turn,item:{...item,slug:'another',number:'1'},seconds:0}
    await c.post('watch.change',change,400)
    assert.equal(stopped.features.intent,true)
    await d.post('watch.intent',{room,turn,intent:'done'},404)
    await b.post('watch.intent',{room,turn,intent:'done'})
    await c.post('watch.intent',{room,turn,intent:'choose',proposal:change.item})
    const choices=(await a.post('watch.poll',{room,turn})).state
    assert.equal(choices.turn,turn)
    assert.equal(choices.paused,true)
    assert.equal(choices.members.find(v=>v.id===b.id).intent,'done')
    assert.deepEqual(choices.members.find(v=>v.id===c.id).proposal,change.item)
    assert.equal((await a.post('watch.change',change,409)).error,'member_done')
    await b.post('watch.intent',{room,turn,intent:''})
    const next=(await a.post('watch.change',change)).state
    assert.ok(next.members.every(m=>!m.intent&&!m.proposal&&!m.vote))
    assert.equal(next.holding,'loading')
    assert.equal(next.previous.recordId,turn)
    assert.equal(next.messages[0].turn,turn)
    await b.post('watch.control',play,409)
    const ready={room,turn:next.turn,duration:103}
    for(const p of [a,c])assert.equal((await p.post('watch.poll',ready)).state.holding,'loading')
    const intro=(await b.post('watch.poll',ready)).state
    assert.equal(intro.countdownMs,3000)
    assert.equal(intro.holding,'countdown')
    assert.equal(intro.messages[0].key,key)
    assert.equal(intro.progress,null)
    await new Promise(resolve=>setTimeout(resolve,intro.countdownMs+50))
    const released=(await a.post('watch.poll',ready)).state
    assert.equal(released.holding,'')
    assert.ok(released.seconds>0)
    assert.equal(released.progress.recordId,next.turn)
    assert.equal((await c.post('watch.poll',ready)).state.progress,null)
    await a.post('watch.react',{room,turn:next.turn,key,text:''})
    assert.deepEqual((await c.post('watch.poll',ready)).state.messages[0].reactions,[])
  }
  await c.post('block',{peer:a.id})
  await a.post('watch.poll',{room,turn},404)
  const sofa=(await a.post('watch.start',{item,peers:[b.id],mode:'sofa',seconds:5,consent:true})).state
  await b.post('watch.join',{room:sofa.room,consent:true})
  assert.equal((await a.post('watch.poll',{room:sofa.room,turn:sofa.turn,duration:150})).state.holding,'')
  await a.post('watch.leave',{room:sofa.room})
  assert.equal((await b.post('state')).watch.live.length,0)
})

test('Simultaneous offers converge on one waiting room for household profiles and friends on separate accounts',{skip:!local},async t=>{
  const home=identity(),other=identity()
  for(const token of [home,other]){
    await check(await account(token,'POST'),200)
    t.after(()=>account(token,'DELETE',null,{'X-Neko-Household':'all'}).then(r=>check(r,200)))
  }
  async function profile(token,name){
    const device=crypto.randomUUID(),profile=identity()
    let seq=0
    const call=async(op,data={},status=200)=>check(await send('social',{
      method:'POST',headers:{Authorization:'Bearer '+token,'X-Neko-Profile':profile,'Content-Type':'application/json'},
      body:JSON.stringify({op,device,seq:++seq,name,avatar:1,...data})
    }),status)
    return {id:(await call('state')).me.id,call}
  }
  const a=await profile(home,'Home A'),b=await profile(home,'Home B'),c=await profile(other,'Friend')
  const {code}=await a.call('code')
  await c.call('request',{code})
  await a.call('approve',{peer:c.id})
  const item={title:'First choice',slug:'night',source:'jk',number:'3'}
  for(const peer of [b,c]){
    const invite=(who,guest)=>who.call('watch.start',{
      lobby:true,countdown:true,mode:'group',seconds:0,peers:[guest.id],consent:who===a
    })
    const first=await Promise.all([invite(a,peer),invite(peer,a)])
    assert.equal(first[0].state.room,first[1].state.room)
    assert.equal(first.filter(r=>r.merged).length,1)
    const {room,turn,host}=first[0].state
    const [sender,recipient]=host===a.id?[a,peer]:[peer,a]
    for(const viewer of [a,peer]){
      const {watch}=await viewer.call('state')
      assert.equal(watch.invites.length,0)
      assert.equal(watch.live.length,1)
      assert.equal(watch.live[0].lobby,true)
      const status=(await viewer.call('watch.poll',{room,turn,duration:120})).state
      assert.equal(status.item,null)
      assert.equal(status.duration,0)
      assert.equal(status.holding,'lobby')
      assert.ok(status.members.every(m=>m.joined&&m.online))
      assert.equal(status.consent,viewer===a)
    }
    await recipient.call('watch.change',{room,turn,item,seconds:0},400)
    const entry=(await sender.call('watch.change',{room,turn,item,seconds:0})).state
    assert.equal(entry.lobby,false)
    assert.notEqual(entry.turn,turn)
    assert.equal(entry.holding,'loading')
    const loaded=(await recipient.call('watch.poll',{room,turn})).state
    assert.equal(loaded.turn,entry.turn)
    assert.deepEqual(loaded.item,item)
    await sender.call('watch.leave',{room,turn:entry.turn})
    assert.equal((await recipient.call('state')).watch.live.length,0)
  }
  const saved=await c.call('state')
  const proposal=(await a.call('watch.start',{lobby:true,mode:'group',seconds:0,peers:[c.id],item})).state
  const {room,turn}=proposal
  const inbox=await c.call('state',{version:saved.version})
  assert.equal(inbox.watch.invites[0].room,room)
  await a.call('watch.begin',{room,turn},409)
  await c.call('watch.decline',{room})
  await a.call('watch.poll',{room,turn},404)
  assert.equal((await c.call('state',{version:inbox.version})).watch.invites.length,0)
})
