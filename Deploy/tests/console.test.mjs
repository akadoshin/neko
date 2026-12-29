import test,{beforeEach} from 'node:test'
import assert from 'node:assert/strict'
import {cookie,digest,flowCookie,flowLifetime,lifetime,parse,random,safeWrite,sessionCookie,Sessions,validAction} from '../console/access.mjs'
import {ActionLog,repairResult} from '../console/actions.mjs'
import {start,finish,configured,callback} from '../console/github.mjs'
import {login} from '../console/login.mjs'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {csv} from '../console/csv.mjs'

const now=Date.parse('2026-12-30T16:30:00Z'),day=86400000
const settings={revision:0,day:125,month:3000,linked:40,guest:8,pauseMinutes:0}
const mika=patch=>({action:'mika',settings:{...settings,...patch}})

beforeEach(t=>{
  const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected network request')})
  t.after(()=>assert.equal(network.mock.callCount(),0))
  t.mock.timers.enable({apis:['Date'],now})
})

function storage(){
  const data=new Map()
  return {
    kv:{
      get:key=>structuredClone(data.get(key)),
      put:(key,value)=>data.set(key,structuredClone(value)),
      delete:key=>data.delete(key),
      list:({prefix})=>new Map([...data].filter(([key])=>key.startsWith(prefix)))
    },
    transactionSync:fn=>fn()
  }
}

test('Action schemas only accept documented commands, feed selections and integer settings',()=>{
  for(const action of ['refresh','checks','sources','community']){
    assert.equal(validAction({action}),true)
    assert.equal(validAction({action,selection:'both'}),false)
  }
  for(const selection of ['both','calendar','trends'])assert.equal(validAction({action:'feeds',selection}),true)
  for(const pauseMinutes of [0,15,60,240])assert.equal(validAction(mika({pauseMinutes})),true)
  assert.equal(validAction(mika({day:0,month:0,linked:0,guest:0})),true)
  for(const value of [null,[],{},'refresh',{action:'unknown'},{action:'feeds'},{action:'feeds',selection:'all'},
    {action:'mika'},{action:'mika',settings:null},mika({pauseMinutes:1}),mika({caps:{}}),{...mika(),owner:true}])
    assert.ok(!validAction(value))
  for(const field of Object.keys(settings)){
    const missing=mika()
    delete missing.settings[field]
    assert.equal(validAction(missing),false)
    for(const bad of [-1,1.5,'1',null,true,Infinity,Number.MAX_SAFE_INTEGER+1])
      assert.equal(validAction(mika({[field]:bad})),false)
  }
})

test('Public counts and projections are constrained before any publishing RPC',async()=>{
  const files=[{version:'10.19.0',date:'2026-12-30',mac:1,iphone:2,updates:0}]
  const bulletin={fetchedAt:now/1000,stale:false,items:[{name:'Show',date:now/1000+600,episode:2}]}
  const assisted={action:'feeds',selection:'calendar',bulletins:{calendar:bulletin}}
  assert.equal(validAction(assisted),true)
  assert.equal(validAction({...assisted,selection:'trends'}),false)
  assert.equal(validAction({...assisted,bulletins:{calendar:{...bulletin,source:'https://example.com'}}}),false)
  const log=new ActionLog(storage().kv,{})
  assert.equal((await log.run({action:'counts',files})).status,200)
  assert.deepEqual(await log.releases(),files)
  assert.deepEqual(log.history(),[])
  for(const input of [[],[files[0],files[0]],[{...files[0],name:'private'}],[{...files[0],mac:-1}],[{...files[0],date:'=Formula'}]])
    assert.equal(validAction({action:'counts',files:input}),false)
})

test('Writes require an explicit same-origin JSON POST from the console',()=>{
  const origin='https://operator.example'
  const headers={Origin:origin,'Sec-Fetch-Site':'same-origin','X-Neko-Console':'1','Content-Type':'application/json; charset=utf-8'}
  function allowed(patch,method='POST'){
    const h=new Headers(headers)
    for(const [k,v] of Object.entries(patch))v===null?h.delete(k):h.set(k,v)
    return safeWrite(new Request(origin+'/action',{method,headers:h}),origin)
  }
  assert.equal(allowed({}),true)
  assert.equal(allowed({'Sec-Fetch-Site':null,'Content-Type':'Application/JSON'}),true)
  for(const method of ['GET','PUT','DELETE','OPTIONS'])assert.equal(allowed({},method),false)
  for(const patch of [{Origin:null},{Origin:'null'},{Origin:origin+'.invalid'},{Origin:'http://operator.example'},
    {'Sec-Fetch-Site':'same-site'},{'Sec-Fetch-Site':'cross-site'},{'X-Neko-Console':'0'},{'X-Neko-Console':null},
    {'Content-Type':null},{'Content-Type':'text/plain'},{'Content-Type':'application/jsonp'}])
    assert.equal(allowed(patch),false)
})

test('Console JSON parsing bounds bytes, including requests without a length header',async()=>{
  const read=(body,headers)=>parse(new Request('https://operator.example/action',{method:'POST',body,headers}))
  const base=JSON.stringify({action:'checks'})
  assert.ok(validAction(await read(base.padEnd(1024))))
  for(const body of [undefined,'{',base.padEnd(1025),JSON.stringify('é'.repeat(512)),new Uint8Array([0xff])])
    assert.equal(await read(body),null)
  assert.equal(await read(base,{'Content-Length':'1025'}),null)
})

test('Session cookies are host scoped and ambiguous credentials are rejected',()=>{
  const key=random(),header=sessionCookie(key),pair=header.split(';')[0]
  for(const flag of ['Path=/','HttpOnly','Secure','SameSite=Strict','Max-Age='+lifetime])
    assert.ok(header.split('; ').includes(flag))
  assert.ok(pair.startsWith('__Host-neko-operator='))
  assert.ok(!header.includes('Domain='))
  assert.ok(sessionCookie('',0).endsWith('Max-Age=0'))
  const read=value=>cookie(new Request('https://operator.example',{headers:{Cookie:value}}))
  assert.equal(read('other=1; '+pair),key)
  for(const bad of ['',pair+'; '+pair,pair+'1',pair.slice(1),pair.slice(0,-1)])assert.equal(read(bad),null)
})

function auth(){
  const env={SITE:'https://operator.example',GH_OWNER_ID:'205',GH_CLIENT_ID:'test_only_client',GH_CLIENT_SECRET:random()}
  const db=storage(),sessions=new Sessions(db,env.GH_OWNER_ID)
  const begin=async()=>{
    const flow=await start(env,{begin:proof=>sessions.begin(proof,Date.now())})
    const params=new URL(flow.location).searchParams
    const url=new URL(callback,env.SITE)
    url.searchParams.set('code',random())
    url.searchParams.set('iss','https://github.com/login/oauth')
    url.searchParams.set('state',params.get('state'))
    const pair=flowCookie(flow.verifier).split(';')[0]
    return {...flow,params,url,pair,request:()=>new Request(url,{headers:{cookie:pair}})}
  }
  return {db,sessions,env,begin}
}

test('Published configuration never supplies a default owner, credentials or a ticket store',()=>{
  const config=JSON.parse(readFileSync(new URL('../console.jsonc',import.meta.url),'utf8'))
  assert.deepEqual(Object.keys(config.vars),['SITE'])
  assert.equal(config.workers_dev,false)
  assert.equal(config.preview_urls,false)
  assert.equal(config.observability.enabled,false)
  assert.ok(!config.kv_namespaces?.some(b=>b.binding==='GRANTS'))
  // The deployed compatibility date needs this explicit opt-in for redirect:error.
  assert.ok(config.compatibility_flags.includes('fetch_redirect_error'))
})

test('Private login fails closed on unconfigured forks, non-HTTPS origins, and legacy Mac sessions',async()=>{
  const {db,env,sessions}=auth()
  const hash=random()
  db.kv.put('auth:session:'+hash,now+60000)
  db.kv.put('auth:used:'+random(),now+60000)
  db.kv.put('history',['unchanged'])
  assert.equal(sessions.authorized(hash,now),false)
  sessions.prune(now)
  assert.equal(db.kv.list({prefix:'auth:'}).size,0)
  assert.deepEqual(db.kv.get('history'),['unchanged'])
  for(const patch of [{GH_OWNER_ID:undefined},{GH_OWNER_ID:'205 '},{GH_CLIENT_SECRET:''},{GH_CLIENT_ID:''},
     {SITE:'http://operator.example'},{SITE:env.SITE+'/'}]){
    assert.equal(configured({...env,...patch}),false)
    assert.equal(await start({...env,...patch},null),null)
  }
  const {html,policy}=login()
  assert.match(html,/href="\/auth\/github"/)
  assert.doesNotMatch(html,/Panel.command|ticket|client_secret|access_token|\/session/)
  assert.match(policy,/default-src 'none'/)
})

test('GitHub login uses a short host-only Lax cookie, PKCE S256 and a fixed callback with no scopes',async()=>{
  const {begin,env}=auth()
  const {location,params,verifier}=await begin()
  const link=new URL(location)
  assert.equal(link.origin+link.pathname,'https://github.com/login/oauth/authorize')
  assert.equal(params.get('redirect_uri'),env.SITE+callback)
  assert.equal(params.get('code_challenge_method'),'S256')
  assert.equal(params.get('code_challenge'),createHash('sha256').update(verifier).digest('base64url'))
  assert.equal(params.has('scope'),false)
  assert.ok(!location.includes(verifier)&&!location.includes(env.GH_CLIENT_SECRET))
  assert.match(flowCookie(verifier),/^__Host-neko-github=.*; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=600$/)
})

test('Invalid, ambiguous, expired, or cross-browser OAuth responses are rejected before exchange',async t=>{
  const {begin,env,sessions}=auth()
  const {url,pair,request}=await begin(),other=await begin()
  const wrong=[new Request(url),new Request(url,{headers:{cookie:other.pair}}),
    new Request(url,{headers:{cookie:pair+'; '+pair}}),new Request(url,{method:'POST',headers:{cookie:pair}}),
    ...[url.href+'&state='+random(),url.href+'&code=unexpected',url.href+'&error=invalid_request',
      url.href.replace(/&iss=[^&]+/,''),url.href.replace(/&iss=[^&]+/,'&iss=https://example.org'),
      url.href+'&iss=https://github.com/login/oauth',
      url.href.replace('operator.','other.'),
      url.href.replace(callback,'/other'),url.href.replace(/state=.*/,'state='+random()),url.href.replace('code=','error=')]
      .map(href=>new Request(href,{headers:{cookie:pair}}))]
  for(const r of wrong)assert.notEqual(await finish(env,sessions,r,random()),'success')
  t.mock.timers.tick(flowLifetime*1000)
  assert.equal(await finish(env,sessions,request(),random()),'restart')
})

test('One callback creates a single owner session, reusable for four hours until logout',async t=>{
  const {begin,env,db,sessions}=auth()
  const {url,request,verifier}=await begin()
  url.searchParams.set('code','opaque.value+with/encoding=')
  url.searchParams.set('extension','ignored')
  const token=random(),calls=[]
  const send=async(path,options)=>{
    calls.push(path)
    assert.equal(options.redirect,'error')
    if(path==='https://github.com/login/oauth/access_token'){
      assert.equal(options.method,'POST')
      assert.equal(options.body.get('code_verifier'),verifier)
      assert.equal(options.body.get('code'),url.searchParams.get('code'))
      assert.equal(options.body.has('extension'),false)
      assert.equal(options.body.get('client_secret'),env.GH_CLIENT_SECRET)
      return Response.json({access_token:token,token_type:'bearer'})
    }
    if(path==='https://api.github.com/user'){
      assert.equal(options.headers.Authorization,'Bearer '+token)
      return Response.json({type:'User',id:205,login:'renamed-owner'})
    }
    assert.equal(path,'https://api.github.com/applications/test_only_client/token')
    assert.equal(options.method,'DELETE')
    assert.equal(JSON.parse(options.body).access_token,token)
    return new Response(null,{status:204})
  }
  const hashes=[await digest(random()),await digest(random())]
  const results=await Promise.all(hashes.map(h=>finish(env,sessions,request(),h,send)))
  assert.deepEqual(new Set(results),new Set(['success','restart']))
  assert.equal(calls.length,3)
  const winner=hashes[results.indexOf('success')]
  const reopened=new Sessions(db,env.GH_OWNER_ID)
  assert.equal(reopened.authorized(winner,now),true)
  assert.equal(new Sessions(db,'207').authorized(winner,now),false)
  assert.equal(sessions.authorized(hashes[results.indexOf('restart')],now),false)
  const all=JSON.stringify([...db.kv.list({prefix:'auth:'})])
  for(const secret of [token,verifier,env.GH_CLIENT_SECRET])assert.ok(!all.includes(secret))
  assert.equal(lifetime,14400)
  t.mock.timers.tick(lifetime*1000-1)
  assert.equal(reopened.authorized(winner,Date.now()),true)
  t.mock.timers.tick(1)
  assert.equal(reopened.authorized(winner,Date.now()),false)
  const again=await begin()
  assert.equal(await finish(env,sessions,again.request(),winner,async path=>Response.json(
    path.endsWith('/access_token')?{access_token:random(),token_type:'bearer'}:{type:'User',id:205})),'success')
  reopened.revoke(winner)
  assert.equal(sessions.authorized(winner,Date.now()),false)
})

test('Matching username, email, or a string ID cannot substitute for the owner account',async()=>{
  const {begin,env,sessions}=auth()
  for(const user of [{id:204,type:'User',login:'owner',email:'owner@example.test'},
    {id:'205',type:'User'},{id:205,type:'Bot'},{id:205,type:'Organization'},null]){
    const {request}=await begin(),hash=random()
    const send=async path=>Response.json(path.endsWith('/access_token')?{access_token:random(),token_type:'bearer'}:user)
    assert.notEqual(await finish(env,sessions,request(),hash,send),'success')
    assert.equal(sessions.authorized(hash,now),false)
  }
  const {request}=await begin()
  assert.equal(await finish(env,sessions,request(),random(),async()=>Response.json({error:'denied'})),'invalid')
  assert.equal(await finish(env,sessions,request(),random()),'restart')
})

test('An in-flight command excludes other writes and per-action cooldown survives restart',async t=>{
  const {kv}=storage()
  let release
  const pending=new Promise(resolve=>{release=resolve})
  const env={API:{verify:()=>pending,configure:async()=>({ok:true,controls:settings})}}
  const log=new ActionLog(kv,env),check={action:'checks'}
  assert.equal((await log.run({action:'other'})).status,400)
  const job=log.run(check)
  assert.equal((await log.run(mika())).status,409)
  assert.deepEqual(log.history(),[])
  release([{ok:true,stale:false}])
  assert.equal((await job).status,200)
  const reopened=new ActionLog(kv,env)
  assert.equal((await reopened.run(mika())).status,200)
  t.mock.timers.tick(29999)
  assert.equal((await reopened.run(check)).status,429)
  assert.deepEqual(reopened.history().map(r=>r.action),['mika','checks'])
  t.mock.timers.tick(1)
  assert.equal((await reopened.run(check)).status,200)
})

test('Failures release the action lock and never expose raw errors or private inputs in history',async t=>{
  const {kv}=storage()
  const env={API:{
    verify:async()=>{throw Error('private diagnostics')},
    configure:async s=>({ok:false,error:s.revision===1?'conflict':'invalid'})
  }}
  const log=new ActionLog(kv,env)
  const failed=await log.run({action:'checks'})
  assert.equal(failed.status,503)
  assert.equal((await log.run({action:'checks'})).status,429)
  assert.equal((await log.run(mika({revision:1}))).status,409)
  t.mock.timers.tick(2000)
  assert.equal((await log.run(mika())).status,400)
  const history=log.history()
  assert.equal(history.length,3)
  for(const row of history){
    assert.deepEqual(Object.keys(row).sort(),['action','at','detail','ok'])
    assert.equal(row.ok,false)
  }
  assert.doesNotMatch(JSON.stringify([failed,history]),/private diagnostics|revision|pauseMinutes/)
})

test('History keeps the latest 60 completed actions and excludes the 30-day boundary',async t=>{
  const {kv}=storage()
  const log=new ActionLog(kv,{API:{configure:async controls=>({ok:true,controls})}})
  for(let i=0;i<=60;i++){
    assert.equal((await log.run(mika({revision:i}))).status,200)
    t.mock.timers.tick(2000)
  }
  const history=log.history()
  assert.equal(history.length,60)
  assert.equal(Date.parse(history.at(-1).at),now+2000)
  assert.equal(Date.parse(history[0].at),now+120000)
  assert.equal(log.history(now+30*day+2000).length,59)
  assert.deepEqual(log.history(now+30*day+120000),[])
})

test('Health and repair outcomes distinguish stale checks and partial provider failures from success',async()=>{
  const ok={name:'calendar',ok:true,stale:false},stale={name:'trends',ok:true,stale:true}
  const result={name:'calendar',state:'updated',after:now/1000}
  const reply=repairResult({results:[result],checks:[ok]})
  assert.equal(reply.status,200)
  assert.equal(repairResult({results:[result],checks:[]}).status,503)
  assert.equal(repairResult({results:[result],checks:[{...ok,stale:true}]}).status,503)
  const api={
    verify:async()=>[ok,stale],
    repair:async()=>({results:[result,{name:'trends',state:'failed',reason:'rate',retryAfter:70}],checks:[ok,stale]})
  }
  const log=new ActionLog(storage().kv,{API:api})
  assert.equal((await log.run({action:'checks'})).status,503)
  const partial=await log.run({action:'feeds',selection:'both'})
  assert.equal(partial.status,503)
  assert.equal(partial.ok,false)
  assert.equal(log.history()[0].detail,partial.message)
})

test('Empty verification and feed repair responses cannot confirm success',async()=>{
  const api={verify:async()=>[],repair:async()=>({results:[],checks:[]})}
  const log=new ActionLog(storage().kv,{API:api})
  assert.equal((await log.run({action:'checks'})).status,503)
  assert.equal((await log.run({action:'feeds',selection:'both'})).status,503)
})

test('Report refresh only succeeds when both reports and the release inventory respond',async t=>{
  const ok=async()=>({}),missing=async()=>{throw Error('private report error')}
  const env={API:{current:missing},ACTIVITY:{current:ok}}
  const log=new ActionLog(storage().kv,env)
  let releases=[]
  log.releases=async force=>force?releases:null
  const run=async()=>{
    const reply=await log.run({action:'refresh'})
    t.mock.timers.tick(20000)
    return reply.status
  }
  assert.equal(await run(),503)
  env.API.current=ok
  env.ACTIVITY.current=missing
  assert.equal(await run(),503)
  env.ACTIVITY.current=ok
  releases=null
  assert.equal(await run(),503)
  releases=[]
  assert.equal(await run(),200)
  assert.doesNotMatch(JSON.stringify(log.history()),/private report error/)
})

test('Spreadsheet exports neutralize formula prefixes and preserve quoted text in every column',()=>{
  const raw=csv({daily:[{day:'\t=1+1',' +metric':5}],operations:{
    checks:[{at:'2026-12-30',name:'\r\n@check;"test"',ok:true,status:200}],
    periods:{1:{services:[{name:'-test',requests:3}]}}
  }})
  assert.ok(raw.startsWith('\uFEFF"Periodo";'))
  assert.ok(raw.endsWith('\r\n'))
  assert.ok(raw.includes(`"' =1+1";"App";"Actividad";"' +metric";"5"`))
  assert.ok(raw.includes(`"'  @check;""test""";"ok";"1"`))
  assert.ok(raw.includes(`"API";"'-test";"requests";"3"`))
  assert.equal(raw.trimEnd().split('\r\n').length,5)
})

test('Exports contain numeric aggregates and omit free text, nulls, private history and absent reports',()=>{
  const out=csv({periods:{1:{active:2}},history:[{detail:'secret'}],operations:{
    community:{liveMembers:3,roomInvites:null,detail:'secret',missing:NaN},
    mika:{month:'2026-12',current:{requests:4},limits:{day:1250000},models:[],daily:[]}
  }})
  assert.match(out,/"active";"2"/)
  assert.match(out,/"liveMembers";"3"/)
  assert.match(out,/"requests";"4"/)
  assert.doesNotMatch(out,/secret|roomInvites|missing|NaN/)
  assert.equal(csv({}).trimEnd().split('\r\n').length,1)
})
