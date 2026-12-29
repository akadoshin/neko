// Compare the same real on-device outputs against the local validator.
// Usage: Tests/MikaApple.command > /tmp/neko-apple.log
//        node Tests/MikaAppleComparison.cjs /tmp/neko-apple.log
const fs=require('node:fs')
const assert=require('node:assert/strict')
const path=require('node:path')
for(const name of ['locale','platforms','taste','mikaGoals'])require('../Resources/'+name+'.js')
const spec=fs.readFileSync(path.join(__dirname,'MikaApple.command'),'utf8')
const cases=Array.from(spec.matchAll(/\("([^"]+)","([a-z]+)",(\d+)\)/g))
const replies=fs.readFileSync(process.argv[2],'utf8').split('\n').filter(r=>/^(OK|MISS) · /.test(r))
assert.ok(cases.length&&cases.length===replies.length,'Expected one real output per task')
let raw=0,validated=0
const G=NekoMikaGoals
let prior
for(const [i,[,text,intent,minutes]] of cases.entries()){
  const reply=JSON.parse(replies[i].slice(replies[i].indexOf('{')))
  raw+=Number(reply.action===intent&&reply.minutes===Number(minutes))
  const local=NekoTaste.plan(text)
  const base=G.combine({text,local,prior})
  const actual=G.combine({text,local,prior,device:reply})
  for(const key of ['action','audience','minutes','include','exclude','source','format','rule','deadlineHHMM'])
    assert.deepEqual(actual?.[key],base?.[key],text+' · '+key)
  const action=actual?.edited?'edit':actual?.action||'none'
  assert.equal(action,intent,text)
  assert.equal(actual?.minutes||0,Number(minutes),text)
  if(intent==='watch')prior=actual
  validated++
}
console.log({raw,validated,total:cases.length})
