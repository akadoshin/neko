import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {UsageStore} from '../usage-store.mjs'
import {accept,localDay,dateLabel,parseUsage,counters} from '../usage-wire.mjs'
import {assetCounts,validate} from '../../Tools/Insights/report.mjs'

const now=Date.parse('2026-12-28T13:00Z')
const today=localDay(now)
const make=(changes={})=>({v:1,action:'record',platform:'mac',kind:'new',
  token:'a'.repeat(64),version:'10.18.0',day:dateLabel(today),counts:{activeSeconds:46},...changes})
function store(){
  const db=new DatabaseSync(':memory:')
  return new UsageStore({exec(sql,...args){
    if(sql.includes('CREATE TABLE'))return db.exec(sql)
    const out=db.prepare(sql).all(...args)
    return {toArray:()=>out}
  }})
}
function put(s,id,ago,counts,rest={}){
  const day=today-ago
  const event=parseUsage(make({day:dateLabel(day),counts,...rest}),day)
  assert.ok(event)
  assert.equal(s.apply(id,event,day),204)
}
const url='https://neko-api.akadoshingames.co/v1/usage'
const allow={limit:async()=>({success:true})}
const bindings={INGEST:allow,ERASE:allow}
const req=(o,headers={},target=url)=>new Request(target,{method:'POST',
  headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(o)})
const fail=()=>assert.fail('invalid report reached storage')
test('write-only edge drops unknown fields, identifiers, oversized packets and browser requests',async()=>{
  for(const key of ['title','query','url','ip','profileID','account','message','timestamp']){
    for(const payload of [make({[key]:'x'}),make({counts:{[key]:1}}),{v:1,action:'delete',token:make().token,[key]:1}]){
      assert.equal((await accept(req(payload),bindings,fail,now)).status,400)
    }
  }
  for(const header of ['Cookie','Referer','Authorization','Origin','Content-Encoding'])
    assert.equal((await accept(req(make(),{[header]:'x'}),bindings,fail,now)).status,400)
  for(const method of ['GET','OPTIONS','PUT','PATCH','DELETE'])
    assert.equal((await accept(new Request(url,{method}),bindings,fail,now)).status,405)
  assert.equal((await accept(req(make(),{},url+'?who=1'),bindings,fail,now)).status,400)
  assert.equal((await accept(req(make(),{},url+'/report'),bindings,fail,now)).status,404)
  assert.equal((await accept(req(make({raw:'x'.repeat(2000)})),bindings,fail,now)).status,413)
  assert.equal((await accept(req(make(),{'Content-Type':'text/plain'}),bindings,fail,now)).status,415)
  assert.equal((await accept(req(make()),{INGEST:{limit:async()=>({success:false})}},fail,now)).status,429)
})
test('boundary strips credentials and handles replay after withdrawal',async()=>{
  const s=store()
  const submit=(id,x)=>{
    assert.match(id,/^[a-f0-9]{64}$/)
    assert.notEqual(id,make().token)
    assert.equal(JSON.stringify(x).includes(make().token),false)
    return s.apply(id,x,today)
  }
  const drop={v:1,action:'delete',token:make().token}
  for(const [data,status] of [[make(),204],[make(),204],[drop,204],[drop,204],[make(),410]]){
    const res=await accept(req(data),bindings,submit,now)
    assert.equal(res.status,status)
    assert.equal(await res.text(),'')
    assert.equal(res.headers.get('Cache-Control'),'no-store')
  }
  assert.equal(s.report(now).since,null)
  assert.equal(s.one('SELECT count(*) n FROM revoked').n,1)
  s.prune(today+8)
  assert.equal(s.one('SELECT count(*) n FROM revoked').n,0)
})
test('strict numeric fields, current release syntax and Bogotá midnight',()=>{
  assert.equal(dateLabel(localDay(Date.parse('2026-12-28T04:59:59Z'))),'2026-12-27')
  assert.equal(dateLabel(localDay(Date.parse('2026-12-28T05:00Z'))),'2026-12-28')
  for(const count of [NaN,1.5,true,{},-1,10001,null,Infinity,'3',[],0]){
    assert.equal(parseUsage(make({counts:{plays:count}}),today),undefined)
  }
  for(const change of [{v:2},{token:[]},{version:'abc'},{kind:'device'}, {day:'2026-11-31'},
    {day:dateLabel(today+1)},{day:dateLabel(today-7)},{counts:{activeSeconds:86401}}])
    assert.equal(parseUsage(make(change),today),undefined)
  assert.ok(parseUsage(make({day:dateLabel(today-6),counts:Object.fromEntries(counters.map(k=>[k,1]))}),today))
})
test('retries merge by maximum, versions by release order, distinct devices per window',()=>{
  const s=store()
  put(s,'one',1,{sessions:1,plays:2})
  put(s,'one',0,{activeSeconds:10,mika:5})
  put(s,'one',0,{activeSeconds:30,mika:2},{version:'10.19.0'})
  put(s,'one',0,{activeSeconds:10,mika:5})
  put(s,'two',0,{activeSeconds:9},{platform:'iphone',kind:'existing'})
  assert.equal(s.apply('one',parseUsage(make({platform:'iphone'}),today),today),400)
  const report=validate(s.report(now),now)
  assert.equal(report.periods[7].plays,2)
  assert.equal(report.periods[7].activeSeconds,39)
  assert.equal(report.periods[7].mika,5)
  assert.equal(report.periods[7].active,1)
  assert.equal(report.periods[7].reporting,2)
  assert.equal(report.periods[7].installs,2)
  assert.equal(report.periods[7].fresh,1)
  assert.equal(report.periods[1].fresh,0)
  assert.equal(report.previous[1].plays,2)
  assert.equal(report.versions.find(v=>v.platform==='mac').version,'10.19.0')
  assert.equal(report.versions.length,2)
  assert.equal(report.platforms.find(v=>v.platform==='iphone').active,0)
  assert.equal(report.daily.length,30)
  assert.equal(report.daily[29].active,1)
  assert.equal(JSON.stringify(report).includes('"one"'),false)
  assert.throws(()=>validate(report,now+4*3600000))
})
test('retention waits for closed days, exact returns and mutually exclusive inactivity bands',()=>{
  const s=store(),play={plays:1}
  put(s,'A',31,play)
  put(s,'A',30,play)
  put(s,'A',1,play)
  put(s,'B',8,play)
  put(s,'B',1,play)
  put(s,'C',30,play)
  put(s,'D',7,play)
  put(s,'E',0,play)
  const report=s.report(now)
  assert.deepEqual(report.retention,[{days:1,eligible:4,returned:1},{days:7,eligible:3,returned:1},{days:30,eligible:1,returned:1}])
  assert.deepEqual({...report.dormant},{atRisk:1,lapsed:1,reactivated:1})
  assert.equal(report.previous[30].reporting,2)
  assert.equal(report.periods[30].reporting,4)
})
test('expiry forgets inactive devices and cannot turn a long-standing device into a new installation',()=>{
  const s=store()
  put(s,'long',90,{launches:1})
  put(s,'old',91,{launches:1})
  put(s,'long',2,{activeSeconds:99})
  s.prune(today)
  assert.equal(s.one('SELECT count(*) n FROM devices').n,1)
  assert.equal(s.report(now).periods[90].installs,0)
  assert.equal(s.report(now).periods[90].active,1)
  assert.equal(s.report(now).since,dateLabel(today-2))
})
test('downloads exclude source, simulator, internal releases and update metadata',()=>{
  const sample={published_at:'2026-12-28T03:00Z',tag_name:'v10.5',assets:['Mac.dmg','Mac.zip','iPhone.ipa','Simulator.zip'].map((name,i)=>({name:'Neko-10.5-'+name,download_count:i+1}))}
  assert.deepEqual(assetCounts([sample,{...sample,draft:true},{...sample,prerelease:true}]),
    [{date:'2026-12-27',version:'10.5',mac:1,updates:2,iphone:3}])
})
