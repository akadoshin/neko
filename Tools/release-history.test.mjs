import {test} from 'node:test'
import assert from 'node:assert/strict'
import {checkHistory,fingerprint} from './release-history.mjs'

const asset={name:'Neko.zip',size:4,id:7,state:'uploaded',digest:'sha256:'+'a'.repeat(64)}
const old={id:1,tag_name:'v1',target_commitish:'one',assets:[asset,{...asset,id:8,name:'notes'}]}
const next={...old,id:2,tag_name:'v2',target_commitish:'two',immutable:true}
const tags=['one','two'].map((sha,i)=>({name:'v'+(i+1),commit:{sha}}))
const baseline={v1:fingerprint(old,'one')}
test('Release history ignores ordering and private drafts',()=>{
  assert.deepEqual(checkHistory([next,{...old,assets:old.assets.toReversed()},{draft:true}],tags,baseline),
    {releases:2,assets:4})
})
test('Release history detects tag moves, replaced or missing assets, and mutable new releases',()=>{
  for(const change of [{id:4},{digest:'sha256:'+'b'.repeat(64)},{name:'changed'},{size:42},{state:'starter'}]){
    assert.throws(()=>checkHistory([{...old,assets:[{...asset,...change},old.assets[1]]}],tags,baseline))
  }
  assert.throws(()=>checkHistory([old],tags.slice(1),baseline),/Missing tag/)
  assert.throws(()=>checkHistory([old],[{name:'v1',commit:{sha:'different'}}],baseline),/target/)
  assert.throws(()=>checkHistory([next],tags,baseline),/Missing historical/)
  assert.throws(()=>checkHistory([old,{...next,immutable:false}],tags,baseline),/mutable/)
})
