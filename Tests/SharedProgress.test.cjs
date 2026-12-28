'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
require('../Resources/shared-progress.js')
const {connect,tracker,union}=globalThis.NekoSharedProgress
const item={source:'jk',slug:'moon',number:'3',title:'Moon'}
const old={...item,duration:100,seconds:35,seenAt:1}
const receipt=(recordId,intervals)=>({recordId,item,intervals,duration:100,startedAt:Date.now()})
function viewer(history=[]){
  const state={remember:true,history}
  const save=connect({state,shelf:{reset:rows=>{state.history=rows}},
    allowed:x=>x?.source==='jk'&&!x.private,completed:x=>x?.completed===true,
    historyRecord:x=>({...x}),persist(){}})
  return {save,state,latest:()=>state.history[0]}
}
test('Joining late, repeated scenes and a jump to the credits do not fake completion',()=>{
  const v=viewer()
  assert.ok(v.save(receipt('session',[[40,60],[45,55],[90,100]])))
  assert.equal(v.state.history.length,0)
  assert.deepEqual(v.state.sharedProgress[0].intervals,[[40,60],[90,100]])
  v.save(receipt('session',[[0,40],[40,45]]))
  assert.equal(v.latest().seconds,60)
  v.save(receipt('second',[[60,90]]))
  assert.equal(v.latest().completed,true)
  assert.equal(v.latest().seconds,100)
  assert.equal(v.save({recordId:'second',undo:true}),true)
  assert.equal(v.latest().seconds,60)
  assert.equal(v.save({recordId:'session',undo:true}),true)
  assert.deepEqual(v.state.history,[])
})
test('Independent profiles on one screen, idempotent replay, private history, opt out and undo',()=>{
  const a=viewer(),b=viewer([old])
  const r=receipt('pair',[[1,25]])
  a.save(r);b.save(r);b.save(r)
  assert.equal(a.latest().seconds,25)
  assert.deepEqual(b.latest(),old)
  b.state.remember=false
  assert.equal(b.save(receipt('pair',[[1,65]])),false)
  assert.deepEqual(b.latest(),old)
  a.save(receipt('pair',[[1,65]]))
  assert.equal(a.latest().seconds,65)
  assert.equal(a.save({recordId:'pair',undo:true}),true)
  assert.equal(a.latest(),undefined)
  assert.deepEqual(b.latest(),old)
})
test('A later solo play or a different cut cannot be erased by a shared receipt',()=>{
  const v=viewer([old])
  assert.equal(v.save({...receipt('session',[[0,45]]),duration:180}),false)
  assert.equal(v.save({...receipt('session',[[0,45]]),item:{...item,private:true}}),false)
  v.save(receipt('session',[[30,53]]))
  assert.equal(v.latest().seconds,53)
  const solo={...old,seconds:69,seenAt:Date.now()+10000}
  v.state.history=[solo]
  assert.equal(v.save({recordId:'session',undo:true}),false)
  assert.equal(v.save(receipt('session',[[30,72]])),false)
  assert.deepEqual(v.latest(),solo)
})
test('A later episode keeps its place at the top and a completed episode stays complete',()=>{
  const later={...old,number:'4',seenAt:900}
  const v=viewer([later,old])
  v.save(receipt('session',[[10,55]]))
  assert.deepEqual(v.latest(),later)
  const done={...old,completed:true,seconds:100}
  const b=viewer([done])
  b.save(receipt('session',[[10,55]]))
  assert.deepEqual(b.latest(),done)
})
test('Only observed playback counts, including speed changes, gaps, buffering and seeks',()=>{
  const rows=[],t=tracker(item,r=>rows.push(r))
  let wall=0
  const pulse=(seconds,extra={})=>t.pulse({...item,mode:'media',duration:100,seconds,speed:1,...extra},wall+=1000)
  pulse(5);pulse(6);pulse(7,{waiting:true});pulse(8);pulse(37);pulse(38,{speed:2});pulse(40,{paused:true})
  pulse(43);pulse(44,{privateVideo:true});pulse(46);pulse(47);t.cut()
  pulse(48);pulse(49,{mode:'ended'})
  assert.deepEqual(rows.at(-1).intervals,[[5,7],[37,40],[46,47],[48,49]])
  assert.ok(rows.every(r=>r.recordId===t.id))
  assert.deepEqual(union([[-2,1],[0,5],[4,9],[9,12],[1,Infinity],[12,114],null],100),[[0,12]])
})
