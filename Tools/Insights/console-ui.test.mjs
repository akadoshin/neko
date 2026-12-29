import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {render,resources} from './render.mjs'
import {renderCore,renderBody} from './render-core.mjs'
import {mikaControl} from './console-view.mjs'
import {signals} from './console-signals.mjs'

const today='2026-12-28',generatedAt=today+'T16:04:00.000Z'
const probes=['calendar','trends'].map(name=>({name,at:generatedAt,ok:true,stale:true,ageSeconds:13920,status:200,ms:57}))
const period={events:{},services:[]}
const community={households:3,profiles:5,pending:2,friends:1,invitations:4,liveRooms:2,liveMembers:5,roomInvites:null}
const operations={today,since:generatedAt,generatedAt,checks:probes,periods:{1:period,7:period,30:period},community}
const report={today,since:null,generatedAt,downloads:[],operations}
const asset=name=>'/assets/'+name
const body=overrides=>renderBody({...report,...overrides},asset,true)

test('Live and offline reports have distinct CSP and no runtime code in partial updates',()=>{
  const r=resources(true)
  const page=renderCore(report,{...r,asset},true)
  for(const [type,data] of [['script',r.script],['style',r.css]]){
    const hash=createHash('sha256').update(data).digest('base64')
    assert.ok(r.policy.includes(type+"-src 'sha256-"+hash+"'"))
  }
  assert.match(r.policy,/connect-src 'self'/)
  // WebKit strips the Origin from POSTs in same-origin mode with no-referrer.
  assert.doesNotMatch(r.script,/mode:\s*['"]same-origin['"]/)
  assert.match(r.script,/target\.origin!==location\.origin/)
  assert.match(r.script,/redirect:'error'/)
  assert.ok(page.includes(body()))
  assert.doesNotMatch(body(),/<(?:script|style|dialog)|data-task="logout"/)
  assert.match(page,/data-task="logout"/)
  assert.match(page,/href="\/export\.csv"/)
  const standalone=render(report)
  assert.match(standalone,/inicia sesión con GitHub/)
  assert.doesNotMatch(standalone,/Panel\.command/)
  assert.doesNotMatch(standalone,/data-task=|connect-src|\/partial|\/export\.csv|\/action\b/)
})

test('A feed that returned HTTP 200 can still need updating',()=>{
  for(const [checks,task] of [[probes,'both'],[[probes[0]],'calendar'],[[probes[1]],'trends']]){
    const html=body({operations:{...operations,checks}})
    assert.ok(html.includes('class="tool primary" data-task="'+task+'"'))
    assert.match(html,/3 h 52 min/)
    assert.match(html,/HTTP 200/)
    assert.match(html,/Datos antiguos/)
  }
  const healthy=body({operations:{...operations,checks:probes.map(p=>({...p,stale:false,ageSeconds:30}))}})
  assert.doesNotMatch(healthy,/class="callout"/)
  for(const task of ['sources','both','checks','refresh','trends','calendar'])assert.ok(healthy.includes('data-task="'+task+'"'))
})

test('Room counts show unknown values separately from zero and history is text only',()=>{
  const detail='</template><script>window.invalid=true</script>'
  const html=body({history:[{at:generatedAt,action:'sources',ok:false,detail,token:'private-value'}]})
  assert.match(html,/Salas conectadas<\/dt><dd>2/)
  assert.match(html,/Invitaciones a sala pendientes<\/dt><dd>—/)
  assert(html.includes('&lt;/template&gt;&lt;script&gt;window.invalid=true&lt;/script&gt;'))
  assert(!html.includes(detail))
  assert.doesNotMatch(html,/private-value|NaN|>undefined/)
  assert.match(body({operations:{...operations,community:{...community,roomInvites:0}}}),/Invitaciones a sala pendientes<\/dt><dd>0/)
})

test('Only valid, versioned limits allow edits. Resuming an active pause is never selected by default',()=>{
  const caps={day:125,month:3000,linked:40,guest:8}
  const controls={...caps,revision:0,caps,pauseUntil:0}
  assert.equal(mikaControl({}),'')
  for(const bad of [{revision:null},{caps:null},{day:126},{guest:-1},{pauseUntil:'bad'}]){
    assert.equal(mikaControl({controls:{...controls,...bad}}),'')
  }
  const form=mikaControl({controls})
  assert.match(form,/max="30\.00"/)
  assert.match(form,/max="1\.25"/)
  assert.match(form,/data-revision="0"/)
  assert.match(form,/value="0" checked/)
  const pause=mikaControl({controls:{...controls,pauseUntil:Math.floor(Date.now()/1000)+600}})
  assert.match(pause,/Reanudar ahora/)
  assert.doesNotMatch(pause,/checked/)
})

test('Only measured sessions are current and missing intervals never count as zero',()=>{
  const at=generatedAt
  const point={at,active:4,playing:2}
  const ago=m=>new Date(Date.parse(at)-m*60000).toISOString()
  const presence={...point,windowSeconds:90,history:[point,
    {...point,at:ago(20),active:7},{...point,at:ago(20),playing:3},
    {...point,at:ago(1440),active:99},{...point,at:ago(60),playing:8}]}
  const html=body({presence})
  assert.match(html,/Sesiones activas<\/dt><dd>4<small>Pico 7/)
  assert.match(html,/En reproducción<\/dt><dd>2<small>Pico 3/)
  assert.match(html,/2 de 144/)
  assert.match(html,/Últimos 90 s/)
  assert.match(html,/recuento en vivo activado/)
  assert.match(body({presence:{at,active:0,playing:0}}),/Sesiones activas<\/dt><dd>0/)
  for(const invalid of [null,{...point,playing:5},{...point,at:'invalid'}]){
    assert.match(body({presence:invalid}),/Sesiones activas<\/dt><dd>—/)
  }
  assert.doesNotMatch(render({...report,presence}),/Sesiones activas/)
})

test('Delayed monitors, service errors and stale bulletins are independent',()=>{
  const key=html=>[...html.matchAll(/data-alert-key="([^"]+)"/g)].map(m=>m[1])
  const check={...probes[0],ok:false,stale:false,name:'api'}
  const at=new Date(Date.parse(generatedAt)-25*60000).toISOString()
  const panel=(checks,services=[])=>body({operations:{...operations,checks,
    periods:{...operations.periods,1:{events:{},services}}}})
  const service=(requests,errors)=>({name:'api',requests,errors,limited:3})
  assert.deepEqual(key(panel([...probes,check],[service(100,5)])),['feeds','service','errors'])
  assert.deepEqual(key(panel([{...check,at},{...probes[0],at}])),['monitor'])
  assert.deepEqual(key(panel([])),['monitor'])
  for(const sample of [service(20,1),service(10000,5),service(7,5)]){
    assert.deepEqual(key(panel([{...check,ok:true}],[sample])),[])
  }
})

test('Forecast excludes today, requires several complete days and respects the daily ceiling',()=>{
  const daily=Array.from({length:7},(_,i)=>({day:'2026-12-'+(i+9).toString().padStart(2,'0'),micros:1100000}))
  const mika={day:'2026-12-16',month:'2026-12',enabled:true,limits:{day:1250000,month:30000000},daily,
    today:{micros:30000},current:{micros:16000000}}
  const alerts=overrides=>signals({operations:{...operations,mika:{...mika,...overrides}}}).warnings.map(w=>w.key)
  assert.deepEqual(alerts({}),['forecast'])
  for(const overrides of [{daily:daily.slice(1)},{enabled:false},{controls:{pauseUntil:10}},
    {limits:{...mika.limits,day:250000}},{current:{micros:4000000}},
    {daily:daily.map((date,i)=>({...date,micros:i===0?1100000:0}))}]){
    assert.deepEqual(alerts(overrides),[])
  }
  assert.deepEqual(alerts({today:{micros:1140000}}),['budget'])
  assert.deepEqual(alerts({current:{micros:30000000}}),['exhausted'])
  assert.deepEqual(alerts({current:{micros:31000000},today:{micros:1250000}}),['exhausted'])
})
