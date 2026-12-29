const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path')
const settle=()=>new Promise(resolve=>setImmediate(resolve))

// Exercise the production playback coordinator, social queue and visibility
// control together. Capture only messages sent across the native boundary.
async function player(){
  const item={source:'jk',slug:'orbit',title:'Orbit',number:'3',url:'private',id:'123',genres:['Drama']}
  const writes=[],state={remember:true}
  let live,api,group=false
  const window=new EventTarget(),document=new EventTarget()
  document.body={classList:{toggle(){}}}
  document.querySelectorAll=()=>[]
  document.createElement=()=>Object.assign(new EventTarget(),{
    dataset:{},children:[],setAttribute(){},replaceChildren(){},append(...parts){this.children.push(...parts)}
  })
  window.webkit={messageHandlers:{nekoAccount:{async postMessage({body}){
    if(body.activity)writes.push(structuredClone(body.activity))
    return {ok:true,contacts:[],presence:{people:[]}}
  }}}}
  const runtime=vm.createContext({window,document,crypto:require('node:crypto').webcrypto,
    profileBook:{active:'owner'},setTimeout(){},clearTimeout(){},
    NekoWatch:a=>{api=a;return {active:()=>group,pulse(){},close(){group=false}}}})
  for(const file of ['shared-progress','checkIn','checkInUI','presence','social','together'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../Resources/'+file+'.js'),'utf8'),runtime)
  const mount=runtime.NekoPresence
  runtime.NekoPresence=options=>(live=mount(options))
  const room=runtime.NekoTogether({
    state,account:{subscribe(fn){fn({linked:true})}},playing:()=>({...item}),holding:()=>false,
    allowed:r=>!!r&&!r.private&&!r.offline,icon(){},notice:assert.fail
  })
  await settle()
  const select=async mode=>{
    const choices=live.settings().children.find(n=>n.className==='nlv-modes')
    choices.children.find(n=>n.dataset.liveMode===mode).dispatchEvent(new Event('click'))
    await settle()
  }
  const pulse=(patch={})=>room.pulse({...item,seconds:12,mode:'media',paused:false,...patch})
  return {room,api,pulse,select,item,state,writes,window,document,group(on){group=on;api.refresh()}}
}

test('Watching is opt-in, sends only public episode metadata and coalesces progress pulses',async()=>{
  const {pulse,select,item,writes,api}=await player()
  pulse()
  await settle()
  assert.deepEqual(writes,[])
  await select('watching')
  for(let seconds=13;seconds<=90;seconds++)pulse({seconds})
  await settle()
  assert.equal(writes.length,1)
  assert.match(writes[0].device,/^[a-f0-9-]{36}$/)
  assert.deepEqual(writes[0],{device:writes[0].device,seq:1,status:'watching',canAsk:true,
    item:{source:'jk',slug:'orbit',title:'Orbit',number:'3'}})
  assert.equal(api.activity().seconds,90)
  item.number='4'
  pulse()
  await settle()
  assert.equal(writes.at(-1).item.number,'4')
  pulse({number:'3'})
  await settle()
  assert.equal(writes.at(-1).status,'online')
})

test('Paused, private, offline, non-media, mismatched and history-free playback stay undisclosed',async()=>{
  const {pulse,select,writes,item,state}=await player()
  await select('watching')
  for(const patch of [{paused:true},{privateVideo:true},{mode:'loading'},{mode:'external'},{mode:'ended'},
    {mode:'error'},{source:'av'},{slug:'other'},{number:'1'}])pulse(patch)
  for(const key of ['offline','private','isAdult','blocked']){
    item[key]=true
    pulse()
    delete item[key]
    pulse({paused:true})
  }
  state.remember=false
  pulse()
  await settle()
  assert.deepEqual(writes.map(r=>r.status),['online'])
})

test('Native and group rooms suppress solo activity, and playback exits clear it',async()=>{
  const {room,pulse,select,group,writes,window,document}=await player()
  await select('watching')
  for(const [enter,leave] of [
    [()=>room.room({kind:'peer',id:'guest'}),()=>room.room({kind:'peer',id:''})],
    [()=>room.room({kind:'room',paired:true}),()=>room.room({kind:'room',paired:false})],
    [()=>group(true),()=>group(false)]
  ]){
    pulse()
    await settle()
    assert.equal(writes.at(-1).status,'watching')
    enter()
    await settle()
    assert.equal(writes.at(-1).status,'online')
    const before=writes.length
    pulse()
    await settle()
    assert.equal(writes.length,before)
    leave()
  }
  for(const clear of [room.ended,room.stop,()=>room.stop(true),()=>pulse({paused:true}),()=>pulse({privateVideo:true})]){
    pulse()
    await settle()
    assert.equal(writes.at(-1).status,'watching')
    clear()
    await settle()
    assert.equal(writes.at(-1).status,'online')
  }
  pulse()
  await settle()
  for(const hidden of [true,false]){
    document.hidden=hidden
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    assert.equal(writes.at(-1).status,hidden?'hidden':'watching')
  }
  window.dispatchEvent(new Event('pagehide'))
  await settle()
  assert.equal(writes.at(-1).status,'hidden')
})
