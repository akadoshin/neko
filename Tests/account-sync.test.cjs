const test=require('node:test'),assert=require('node:assert/strict')
require('../Resources/taste.js')
require('../Resources/explore.js')
require('../Resources/library.js')
require('../Resources/account.js')
const A=globalThis.NekoAccount
const show=slug=>({slug,title:'Título '+slug,genres:['Acción','Drama'],source:'jk'})
const ep=(seconds,seenAt,number='1')=>({...show('a'),number,duration:1200,seconds,seenAt})
const local=(changes={})=>({
  saved:[],genres:[],avoidGenres:[],history:[],likes:[],dislikes:[],exploreSaved:[],
  journal:{pins:[],intros:{},auto:[]},learning:true,remember:true,...changes
})
const id=x=>x.slug
const snapshot=changes=>A.capture(local(changes))
const tick=()=>new Promise(r=>setImmediate(r))
test('Snapshots exclude keys, permissions, chats, downloads, private sources, links and queries',()=>{
  const state=local({apiKey:'secreto',conversation:['secreto'],rememberChat:true,assistantCloud:true,offline:['secreto'],
    saved:[{...show('a'),videoURL:'secreto',poster:'secreto',token:'secreto'},...['hl','ht','local','official'].map(source=>({...show('secreto'),source})),
      {...show('secreto'),isAdult:true},{...show('secreto'),genres:['Hentai']},show('https://secreto')],
    exploreSaved:[{include:['Drama'],title:'secreto'},{exclude:['Terror']}],
    history:[{...ep(45,100),engaged:43,leftAt:150,following:'secreto'}],
    journal:{intros:{'hl/secreto':100,'jk/a':99},auto:['secreto'],pins:[{row:{...ep(30,30),source:'ht'},label:'secreto',time:4}]}})
  const wire=A.encode(A.capture(state))
  assert.doesNotMatch(JSON.stringify(wire),/secreto|token|poster|apiKey|assistantCloud|rememberChat|conversation|videoURL/)
  assert.deepEqual(wire.saved.map(id),['a'])
  assert.deepEqual(wire.exploreSaved,[{exclude:['Terror']}])
  assert.deepEqual(A.decode(wire),A.capture(state))
  state.learning=false
  const noSignals=A.capture(state)
  assert.equal(noSignals.history[0].leftAt,undefined)
  assert.equal(noSignals.history[0].engaged,undefined)
  state.remember=false
  assert.deepEqual(A.capture(state).history,[])
  assert.deepEqual(A.capture(state).intros,{})
})
test('A thousand episodes share metadata and foreign schemas cannot become empty libraries',()=>{
  const s=snapshot({history:Array.from({length:1100},(_,i)=>ep(400,i+1,String(i+1)))})
  const wire=A.encode(s)
  assert.equal(wire.shows.length,1)
  assert.equal(A.decode(wire).history.length,1100)
  assert.throws(()=>A.decode({...wire,format:'future'}))
  assert.throws(()=>A.decode({...wire,episodes:[[-1]]}))
  assert.throws(()=>A.decode({...wire,saved:[{...show('x'),source:'ht'}]}))
  assert.throws(()=>A.encode({...s,saved:Array(25000).fill(show('abc'))}),{code:'limit'})
})
test('Three-way merges reconcile new lists, deletions, opposing votes and latest progress including rewinds',()=>{
  const old=snapshot({saved:[show('b'),show('a')],likes:[show('a')],genres:['Terror'],history:[ep(500,100)]})
  const here=snapshot({saved:[show('c'),show('a')],dislikes:[show('a')],genres:['Terror','Acción'],history:[ep(580,200)]})
  const there=snapshot({saved:[show('d'),show('b')],likes:[show('a')],avoidGenres:['Terror'],history:[ep(27,300)]})
  const value=A.combine(old,here,there)
  assert.deepEqual(value.saved.map(id),['c','d'])
  assert.deepEqual(value.genres,['Acción'])
  assert.deepEqual(value.avoidGenres,['Terror'])
  assert.deepEqual(value.likes,[])
  assert.deepEqual(value.dislikes.map(id),['a'])
  assert.equal(value.history[0].seconds,27)
  assert.deepEqual(A.combine(old,here,snapshot({history:[]})).history,[])
})
test('Initial linking preserves remote preferences and newer local progress',()=>{
  const tx=A.transaction(local({history:[ep(13,101)]}),snapshot(),snapshot({preferredFormat:'movie',autoNext:false,history:[ep(1020,100)]}),true)
  assert.equal(tx.next.preferredFormat,'movie')
  assert.equal(tx.next.autoNext,false)
  assert.equal(tx.next.history[0].seconds,13)
})
test('Paused history keeps the previous base and prevents restoring deletions',()=>{
  const old=snapshot({history:[ep(100,80)]})
  const state=local({remember:false,history:[ep(100,80)]})
  const there=snapshot({saved:[show('b')],history:[ep(199,500,'2')]})
  const tx=A.transaction(state,old,there,false)
  assert.deepEqual(tx.next.history,[])
  assert.deepEqual(tx.merged.history,there.history)
  assert.deepEqual(tx.anchor.history,old.history)
  state.remember=true
  assert.deepEqual(A.transaction(state,tx.anchor,there,false).next.history,there.history)
})
test('Disabled learning excludes other device signals',()=>{
  const state=local({learning:false})
  const remote=snapshot({history:[{...ep(100,500),leftAt:501,engaged:50}]})
  const tx=A.transaction(state,snapshot(),remote,true)
  assert.equal(tx.next.history[0].engaged,undefined)
  assert.equal(tx.anchor.history[0].leftAt,undefined)
  assert.equal(tx.merged.history[0].leftAt,501)
})
test('Local application preserves private data, links and covers without exporting them',()=>{
  const state=local({history:[{...ep(6,100),source:'ht'}],conversation:['privado'],saved:[{...show('x'),poster:'privado',legacyBookmarks:['privado']}]})
  const shelf={reset:rows=>state.history=rows,encode:()=>JSON.stringify(state)}
  const change=A.apply(state,snapshot({saved:[show('x')],history:[ep(90,200)]}),shelf)
  assert.equal(state.saved[0].poster,'privado')
  assert.deepEqual(state.saved[0].legacyBookmarks,['privado'])
  assert.equal(state.history.length,2)
  assert.deepEqual(state.conversation,['privado'])
  change.rollback()
  assert.equal(state.history.length,1)
  assert.equal(state.history[0].source,'ht')
})
async function device(state,remote,config={}){
  const calls=[]
  let base=config.base||null,pending=null,linked=config.linked??true,timer
  const events=new EventTarget()
  const env=Object.assign(events,{document:new EventTarget(),nekoSession:'stamp',profileBook:{active:'p'},
    setTimeout:fn=>{timer=fn;return fn},clearTimeout:()=>{timer=null},
    webkit:{messageHandlers:{nekoAccount:{postMessage:async m=>{
      calls.push(m.action)
      assert.equal(m.session,'stamp');assert.equal(m.profileID,'p')
      const fail=await config.before?.(m)
      if(fail)return fail
      const ok={ok:true,linked,updated:50}
      switch(m.action){
        case 'status':case 'unlock':return ok
        case 'link':case 'create':linked=true;return {...ok,linked}
        case 'unlink':case 'erase':linked=false;return {...ok,linked}
        case 'pull':
          pending=remote.value
          return {...ok,base,remote:pending,revision:remote.rev,unchanged:JSON.stringify(base)===JSON.stringify(pending)}
        case 'push':
          if(m.revision!==remote.rev)return {ok:false,code:'conflict'}
          remote.value=pending=m.data
          return {...ok,revision:++remote.rev}
        case 'persist':return ok
        case 'accept':
          base=m.data||pending
          return ok
        default:throw Error('Unexpected action')
      }
    }}}}})
  const shelf={reset:rows=>state.history=rows,encode:()=>JSON.stringify(state)}
  const account=A.connect({state,shelf,busy:()=>!!config.busy},env)
  await tick()
  return {account,env,calls,get base(){return base},fire:async()=>{timer?.();await tick()}}
}
test('Two linked devices merge an offline list rename and independent edits without another upload at rest',async()=>{
  const initial=NekoLibrary.collections.create('Weekend')
  initial.keys=['jk:a','jk:b']
  const mac=local({saved:[show('a'),show('b')],collections:[initial],pocketCurrency:'COP'})
  const phone=local({collections:[]}),remote={rev:0,value:null}
  const a=await device(mac,remote),b=await device(phone,remote)
  await a.fire()
  await b.fire()
  assert.deepEqual(phone.collections,mac.collections)
  assert.equal(remote.rev,1)
  mac.collections[0].name='Monday'
  mac.collections[0].keys.shift()
  mac.saved.push(show('c'))
  mac.collections[0].keys.push('jk:c')
  a.account.changed()
  phone.saved.push(show('d'))
  phone.collections[0].keys.push('jk:d')
  b.account.changed()
  await b.fire()
  await a.fire()
  await b.account.run('sync')
  assert.deepEqual(phone.collections,mac.collections)
  assert.equal(phone.collections[0].name,'Monday')
  assert.deepEqual(phone.collections[0].keys.slice().sort(),['jk:b','jk:c','jk:d'])
  assert.equal(remote.rev,3)
  await a.account.run('sync')
  await b.account.run('sync')
  assert.equal(remote.rev,3)
  phone.collections=[]
  b.account.changed()
  await b.fire()
  await a.account.run('sync')
  assert.deepEqual(mac.collections,[])
  assert.deepEqual(mac.saved.map(id).sort(),['a','b','c','d'])
  assert.equal(remote.rev,4)
  a.account.stop()
  b.account.stop()
})
test('Locked startup keeps the link and local edits, and resumes sync only after an explicit successful unlock',async()=>{
  const state=local(),remote={rev:0,value:null}
  const denial={ok:false,code:'locked',message:'Keychain access paused'}
  let denied=true
  const d=await device(state,remote,{before:m=>{
    if(m.action==='status')return {ok:true,linked:true,locked:true,updated:50,household:true,memberID:'me'}
    if(m.action==='unlock'&&denied)return denial
  }})
  assert.equal(d.account.status.locked,true)
  state.saved.push(show('pending'))
  d.account.changed()
  for(const target of ['focus','online'])d.env.dispatchEvent(new Event(target))
  d.env.document.dispatchEvent(new Event('visibilitychange'))
  await d.fire()
  await d.account.run('sync')
  assert.deepEqual(d.calls,['status'])
  await d.account.run('unlock')
  assert.equal(d.account.status.message,denial.message)
  assert.equal(d.account.status.memberID,'me')
  assert.equal(d.account.status.linked,true)
  assert.equal(d.account.status.updated,50)
  d.account.resume()
  await d.fire()
  assert.deepEqual(d.calls,['status','unlock'])
  denied=false
  assert.equal(await d.account.run('unlock'),true)
  assert.equal(d.account.status.locked,false)
  await d.fire()
  assert.deepEqual(d.calls,['status','unlock','unlock','pull','push','accept'])
  assert.deepEqual(remote.value.saved.map(id),['pending'])
})
test('A locked sync or social read pauses automatic requests without clearing the profile',async()=>{
  for(const path of ['sync','social']){
    let locked=true
    const d=await device(local(),{rev:0,value:null},{before:m=>locked&&m.action==='pull'?{ok:false,code:'locked'}:null})
    if(path==='sync')await d.fire()
    else d.account.pauseForUnlock()
    assert.equal(d.account.status.linked,true)
    assert.equal(d.account.status.locked,true)
    const before=[...d.calls]
    d.account.changed()
    d.account.resume()
    await d.fire()
    assert.deepEqual(d.calls,before)
    locked=false
    await d.account.run('unlock')
    await d.fire()
    assert.equal(d.account.status.locked,false)
    assert.equal(d.calls.at(-1),'accept')
  }
})
test('Guest unlock is explicit and does not establish a sync link or schedule a pull',async()=>{
  let denied=true
  const d=await device(local(),{rev:0,value:null},{linked:false,before:m=>m.action==='unlock'&&denied?{ok:false,code:'locked'}:null})
  assert.ok(!await d.account.run('unlock'))
  assert.equal(d.account.status.linked,false)
  assert.equal(d.account.status.locked,false)
  denied=false
  assert.equal(await d.account.run('unlock'),true)
  await d.fire()
  assert.deepEqual(d.calls,['status','unlock','unlock'])
  assert.equal(d.account.status.linked,false)
})
test('Retired keys require an explicit cleanup request, independent of the active profile',async()=>{
  let blocked=true
  const d=await device(local(),{rev:0,value:null},{linked:false,before:m=>{
    if(m.action==='cleanupKeys')assert.equal(m.confirm,true)
    return {ok:true,linked:false,cleanupPending:blocked}
  }})
  assert.equal(d.account.status.cleanupPending,true)
  assert.deepEqual(d.calls,['status'])
  assert.equal(await d.account.run('cleanupKeys',{confirm:true}),false)
  assert.equal(d.account.status.locked,false)
  blocked=false
  assert.equal(await d.account.run('cleanupKeys',{confirm:true}),true)
  assert.equal(d.account.status.cleanupPending,false)
  assert.deepEqual(d.calls,['status','cleanupKeys','cleanupKeys'])
})
test('Two devices create, merge, delete and converge without writes on reads',async()=>{
  const remote={rev:0,value:null}
  const first=local({saved:[show('uno')],history:[ep(80,10)]}),second=local({saved:[show('dos')]})
  const mac=await device(first,remote,{linked:false}),phone=await device(second,remote,{linked:false})
  await mac.account.run('create')
  await phone.account.run('link')
  await mac.account.run('sync')
  assert.equal(first.saved.length,2)
  assert.deepEqual(A.capture(first),A.capture(second))
  await phone.account.run('sync');await mac.account.run('sync')
  assert.equal(remote.rev,2)
  second.saved=second.saved.filter(x=>x.slug!=='uno')
  first.history=[ep(360,500)]
  await phone.account.run('sync')
  await mac.account.run('sync')
  await phone.account.run('sync')
  assert.deepEqual(first.saved.map(id),['dos'])
  assert.equal(second.history[0].seconds,360)
  assert.deepEqual(A.capture(first),A.capture(second))
  assert.equal(remote.rev,4)
})
test('Revision conflicts reload the base before saving local changes',async()=>{
  const remote={rev:1,value:A.encode(snapshot({saved:[show('uno')]}))}
  const state=local({saved:[show('local')]})
  const d=await device(state,remote,{before:m=>{
    if(m.action==='push'&&remote.rev===1){
      remote.value=A.encode(snapshot({saved:[show('dos')]}));remote.rev=2
    }
  }})
  await d.account.run('sync')
  assert.deepEqual(state.saved.map(id),['local','dos'])
  assert.deepEqual(d.calls,['status','pull','push','pull','push','persist','accept'])
})
test('Upload responses cannot undo concurrent local deletions',async()=>{
  const remote={rev:0,value:null}
  const state=local({saved:[show('a')]})
  let d
  d=await device(state,remote,{before:m=>{
    if(m.action==='push'&&remote.rev===0){state.saved=[];d.account.changed()}
  }})
  await d.account.run('sync')
  assert.deepEqual(state.saved,[])
  await d.account.run('sync')
  assert.deepEqual(remote.value.saved,[])
})
test('Profile changes, playback pauses and persistence failures block revision acceptance',async()=>{
  for(const reason of ['changed','busy','storage','offline']){
    const remote={rev:1,value:A.encode(snapshot({saved:[show('nuevo')]}))}
    const state=local()
    let d
    const config={before:m=>{
      if(reason==='busy'&&m.action==='pull')config.busy=true
      if(reason==='changed'&&m.action==='pull')d.env.profileBook.active='otro'
      if(reason==='storage'&&m.action==='persist'||reason==='offline'&&m.action==='pull')return {ok:false,code:reason,message:reason}
    }}
    d=await device(state,remote,config)
    await d.account.run('sync')
    assert.equal(d.calls.includes('accept'),false)
    assert.deepEqual(state.saved,[])
    if(reason!=='busy')assert.equal(d.account.status.code,reason)
    d.account.stop()
  }
})
test('Conflict retries are bounded and resume on reconnection',async()=>{
  const remote={rev:0,value:null}
  let conflict=true
  const d=await device(local(),remote,{before:m=>conflict&&m.action==='push'?{ok:false,code:'conflict',message:'conflict'}:null})
  await d.account.run('sync')
  assert.equal(d.calls.filter(x=>x==='push').length,3)
  conflict=false;d.env.dispatchEvent(new Event('online'))
  await d.fire()
  assert.equal(remote.rev,1)
})
test('Rebuild other source covers and movie format without remote URLs',()=>{
  const state=local()
  const source=(src,id)=>({...show(src),source:src,id,presentation:'film',poster:'https://ejemplo.invalid/falso'})
  const wire=A.encode(snapshot({saved:[source('av','230'),source('tio',155),source('tio','url/no')] }))
  assert.doesNotMatch(JSON.stringify(wire),/https|url\/no/)
  A.apply(state,A.decode(wire),{reset:rows=>state.history=rows,encode:()=>JSON.stringify(state)})
  assert.equal(state.saved[0].poster,'https://cdn.animeav1.com/covers/230.jpg')
  assert.equal(state.saved[1].poster,'https://tioanime.com/uploads/portadas/155.jpg')
  assert.equal(state.saved[2].poster,undefined)
  assert.equal(state.saved[1].presentation,'film')
})
test('Revoking learning removes signals already on the device',()=>{
  const state=local({learning:false,history:[ep(100,500)]})
  const old=snapshot({history:[{...ep(100,500),leftAt:505,engaged:50}]})
  const tx=A.transaction(state,old,old,false)
  assert.equal(tx.merged.history[0].leftAt,undefined)
  assert.equal(tx.merged.history[0].engaged,undefined)
  assert.equal(tx.merged.history[0].seconds,100)
})
test('Automatic sync starts on return, waits for playback to end and batches changes',async()=>{
  const remote={rev:1,value:A.encode(snapshot({genres:['Drama']}))}
  const state=local()
  const config={busy:true}
  const d=await device(state,remote,config)
  await d.fire()
  assert.deepEqual(d.calls,['status'])
  config.busy=false
  d.account.resume();await d.fire()
  assert.deepEqual(state.genres,['Drama'])
  state.genres.push('Música')
  d.account.changed();d.account.changed()
  await d.fire()
  assert.deepEqual(remote.value.genres,['Drama','Música'])
  assert.equal(d.calls.filter(a=>a==='push').length,1)
})
test('Listing another account never links, uploads or exposes the key in observable state',async()=>{
  const before=async m=>m.action==='status'?{ok:true,linked:false,sources:['sibling']}:
    m.action==='members'?{ok:true,members:[{id:'main',name:'Guest'}],household:true}:null
  const {account,calls}=await device(local(),{rev:0,value:null},{linked:false,before})
  const visible=[]
  account.subscribe(info=>visible.push(JSON.stringify(info)))
  const roster=await account.run('members',{key:'private-test-value'})
  assert.equal(roster.members.length,1)
  assert.deepEqual(account.status.sources,['sibling'])
  assert.equal(account.status.linked,false)
  assert.deepEqual(calls,['status','members'])
  assert(!visible.join('').includes('private-test-value'))
  account.stop()
})
test('Account profile operations preserve active identity, pending edits and the next sync',async()=>{
  const state=local(),remote={rev:0,value:null}
  const book={active:'p',profiles:[{id:'p'},{id:'partner'}]}
  const before=async m=>{
    if(m.action==='status')return {ok:true,linked:true,household:true,memberID:'main'}
    if(['createMember','importMembers'].includes(m.action))return {ok:true,profileBook:JSON.stringify(book),added:1}
    if(m.action==='members')return {ok:true,members:book.profiles}
    if(m.action==='updateMember')return {ok:false,code:'conflict',message:'Refresh required'}
  }
  const {account,env,calls,fire}=await device(state,remote,{before})
  const ref=env.profileBook
  state.saved.push(show('local'))
  account.changed()
  for(const action of ['createMember','importMembers','members','updateMember'])await account.run(action)
  assert.equal(account.status.code,'conflict')
  assert.equal(account.status.memberID,'main')
  assert.equal(account.status.household,true)
  assert.equal(account.status.linked,true)
  assert.equal(env.profileBook,ref)
  assert.deepEqual(env.profileBook,book)
  assert(!calls.includes('push'))
  await fire()
  assert.deepEqual(A.decode(remote.value).saved.map(id),['local'])
  account.stop()
})
