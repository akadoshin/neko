const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs')
for(const module of ['taste','curator','crunchy','library','account','journal'])require('../Resources/'+module+'.js')
const C=NekoLibrary.collections,A=NekoAccount,J=NekoJournal
const title=(slug,source='jk')=>({slug,source,title:'Series '+slug})
const collection=(name,...keys)=>({...C.create(name),keys})
const profile=(collections=[],saved=[title('a'),title('b')])=>NekoLibrary.restoreState({saved,collections})
const serialize=state=>A.encode(A.capture(state))
const shelf=state=>({reset:rows=>state.history=rows,encode:()=>JSON.stringify(state)})
const plain=state=>JSON.parse(JSON.stringify(state))
const remember=()=>true

test('Old shelves start with no lists and personal lists survive a relaunch and history reset',()=>{
  const group=collection('  Café  \n week-end ', 'jk:a','jk:a','jk:deleted','av:a','hl:a')
  assert.equal(group.name,'Café week-end')
  assert.equal(C.create('  \t '),null)
  assert.equal(C.create('\u200b\u2060\u200d'),null)
  assert.equal(C.normalize('👩‍🎨'),'👩‍🎨')
  assert.equal(C.normalize('a'.repeat(C.nameLimit-1)+'🐈'),'a'.repeat(C.nameLimit-1))
  assert.deepEqual(NekoLibrary.restoreState({saved:[title('a')]}).collections,[])
  globalThis.initialState={saved:[title('a'),title('a','av')],collections:[
    null,group,{...group,name:'Duplicate'}, {...group,id:'file:///invalid'},C.create('Empty')
  ]}
  try{
    const store=NekoLibrary.open()
    assert.equal(store.state.collections.length,2)
    assert.deepEqual(store.state.collections[0].keys,['jk:a','av:a'])
    store.clear()
    const restored=NekoLibrary.restoreState(JSON.parse(store.encode()))
    assert.deepEqual(restored.collections,store.state.collections)
  }finally{delete globalThis.initialState}
})
test('WebKit contexts without crypto.randomUUID still create distinct restorable list IDs',()=>{
  const ctx=vm.createContext({crypto:{getRandomValues:array=>crypto.getRandomValues(array)}})
  vm.runInContext(fs.readFileSync(require.resolve('../Resources/library.js'),'utf8'),ctx)
  const groups=Array.from({length:20},()=>ctx.NekoLibrary.collections.create('Ready'))
  assert.equal(C.restore(groups,[]).length,groups.length)
})
test('Cloud and file transfers project only safe lists and safe saved members',()=>{
  const group=collection('Weekend','jk:a','ht:secret','jk:mature')
  const local=profile([group,collection('Private shelf','ht:secret'),collection('someone@example.net','jk:a'),C.create('Empty')],
    [title('a'),title('secret','ht'),{...title('mature'),genres:['Hentai']}])
  local.collections[0].notes='not in transfer format'
  for(const exportData of [serialize(local),J.snapshot(local,remember)]){
    assert.doesNotMatch(JSON.stringify(exportData),/example.net|secret|mature|Private shelf|not in transfer format/)
    assert.deepEqual(exportData.collections.map(r=>[r.name,r.keys]),[['Weekend',['jk:a']],['Empty',[]]])
  }
  const incoming=A.decode(plain(serialize(local)))
  incoming.collections[0].name='Renamed'
  const before=plain(local.collections)
  const change=A.apply(local,incoming,shelf(local))
  assert.deepEqual(local.collections[0].keys,['jk:a','ht:secret','jk:mature'])
  assert.equal(local.collections[0].name,'Renamed')
  assert.equal(local.collections.length,4)
  assert.deepEqual(A.capture(local).collections,incoming.collections)
  change.rollback()
  assert.deepEqual(local.collections,before)
})
test('Remote list deletion preserves device-only members without re-uploading the removed list',()=>{
  const local=profile([collection('Mixed','jk:a','hl:secret')],[title('a'),title('secret','hl')])
  const remote=A.capture(profile([],[title('a')]))
  A.apply(local,remote,shelf(local))
  assert.deepEqual(local.collections[0].keys,['hl:secret'])
  assert.deepEqual(A.capture(local).collections,[])
  assert.equal(local.saved.length,2)
})
test('A missing collections field on an older device differs from deleting its last list',()=>{
  const entry=collection('Favorites','jk:a')
  const base=A.capture(profile([entry])),mac=profile([{...entry,name:'Weekend'}])
  const legacy=serialize(profile([entry]))
  delete legacy.collections
  const restored=A.transaction(mac,base,A.decode(legacy),false)
  assert.deepEqual(restored.next.collections,mac.collections)
  assert.deepEqual(A.transaction(mac,base,A.capture(profile([])),false).next.collections,[])
})
test('Concurrent removal of an edition clears membership even if the other device just added it',()=>{
  const entry=collection('Favorites')
  const base=A.capture(profile([entry]))
  const phone=A.capture(profile([entry],[title('a')]))
  const mac=profile([{...entry,keys:['jk:a','jk:b']}])
  const merged=A.transaction(mac,base,phone,false).merged
  assert.deepEqual(merged.collections[0].keys,['jk:a'])
  assert.deepEqual(A.decode(A.encode(merged)),merged)
})
test('Invalid remote IDs, unknown members and duplicate lists are rejected before changing the profile',()=>{
  const wire=serialize(profile([collection('Anime','jk:b')]))
  const [row]=wire.collections
  for(const collections of [{},[row,row],[{...row,id:'bad'}],[{...row,keys:['jk:missing']}],[{...row,keys:['jk:b','jk:b']}]])
    assert.throws(()=>A.decode({...wire,collections}),{code:'invalid'})
})
test('Journal imports are additive and idempotent, and never reference titles absent from their file',()=>{
  const entry=collection('Weekend','jk:a'),local=profile([entry])
  const transfer=J.snapshot(profile([{...entry,name:'Other',keys:['jk:c']},C.create('Empty')],[title('c')]),remember)
  transfer.collections[0].keys.push('jk:b')
  const first=J.merge(local,transfer,remember)
  assert.equal(first.collections.length,2)
  assert.deepEqual(first.collections[0],{...entry,keys:['jk:a','jk:c']})
  assert.deepEqual(J.merge(first,transfer,remember),first)
  assert.deepEqual(local.collections,[entry])
})
test('Merging too many personal lists never truncates a profile',()=>{
  const full=profile(Array.from({length:C.limit},(_,i)=>C.create('Shelf '+i)))
  const other=profile([C.create('Weekend')])
  assert.throws(()=>A.transaction(full,A.decode(null),A.capture(other),true),{code:'limit'})
  assert.throws(()=>J.merge(full,J.snapshot(other,remember),remember))
  assert.equal(full.collections.length,C.limit)
})
