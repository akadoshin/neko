const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const script of ['catalog','cinema','taste','platforms'])require('../Resources/'+script+'.js')
const {shareable,metadata,tonight}=require('../Resources/social.js')
const item={title:'Orbit',source:'jk',slug:'orbit',runtime:'24 min',genres:['Drama'],presentation:'series'}

test('Sharing projects title metadata only, even when the player holds a complete episode',()=>{
  const active={...item,number:'3.5',genres:['Drama','Drama'],next:'4',seenAt:7777,seconds:12,duration:1454,
    hiddenReason:'private',poster:'https://example.invalid/i',stream:'https://example.invalid/test',token:'test',vote:true}
  assert.deepEqual(metadata(active),item)
  assert.deepEqual(metadata(active,true),{...item,number:'3.5'})
  assert.deepEqual(metadata({...active,number:'3e7'},true),item)
})
test('Unsupported, hidden and restricted editions are never offered to another profile',()=>{
  for(const invalid of [
    {source:'ht'},{source:'hl'},{source:'local'},{source:'cr'},{source:'yt'},{source:'custom'},
    {private:true},{privateVideo:true},{hidden:true},{isAdult:true},{adult:true},{local:true},{offline:true},
    {genres:['18+']},{slug:'../orbit'},{slug:'.orbit'},{slug:'-orbit'},{slug:'unsafe*'},{title:' '},{slug:'x'.repeat(181)}
  ]){
    assert.equal(shareable({...item,...invalid}),false,JSON.stringify(invalid))
    assert.equal(metadata({...item,...invalid}),null)
  }
})
test('Tonight uses mutual selections and reservations, never a hidden vote or history',()=>{
  const pair={...item,match:true}
  const saved={...item,title:'Luna',slug:'luna',reserved:true}
  const plain={...item,title:'Sky',slug:'sky'}
  const items=[{...item,archived:true,match:true,reserved:true},{...saved,private:true},plain,saved,pair]
  const expected=tonight(items)
  assert.deepEqual(expected.map(r=>r.item.title),['Orbit','Luna','Sky'])
  assert.equal(expected[0].common,'Drama')
  const voted=tonight(items.map(row=>({...row,vote:row===plain})))
  assert.deepEqual(voted.map(r=>[r.item.title,r.weight]),expected.map(r=>[r.item.title,r.weight]))
})
test('Time, format and genre are hard filters and unknown runtime cannot pass a time limit',()=>{
  const film={...item,title:'Moon',slug:'moon',runtime:'91 min',genres:['Fantasy'],presentation:'film'}
  const missing={...item,title:'Star',slug:'star',runtime:undefined,match:true}
  const pool=[item,film,missing]
  assert.deepEqual(tonight(pool,23),[])
  assert.deepEqual(tonight(pool,24).map(r=>r.item.title),['Orbit'])
  assert.deepEqual(tonight(pool,90,'movie'),[])
  assert.deepEqual(tonight(pool,91,'movie','Fantasy').map(r=>r.item.title),['Moon'])
  assert.deepEqual(tonight(pool,100,'series','Fantasy'),[])
})

test('Short profile IDs work in either case, with a nickname, a Neko link, or the older one-use code',()=>{
  const {parseFriend,displayID,friendLink}=require('../Resources/social.js')
  const id='926JKMNDQH'
  assert.equal(displayID(id),'926JK-MNDQH')
  for(const input of [id,'926jk mndqh','926JK-MNDQH',' #926jk-mndqh ','Nube de té#926JK-MNDQH',
    'neko-pocket://friend/'+id,'https://neko.akadoshingames.co/#friend/'+id,'https://neko.akadoshingames.co/#friend/926jk-mndqh']){
    assert.equal(parseFriend(input),id)
  }
  const legacy='0192AFBCDE0475942FD0ADEC000019E4'
  assert.equal(parseFriend(legacy.toLowerCase()),legacy)
  assert.equal(parseFriend('neko-pocket://friend/'+legacy),legacy)
  assert.equal(parseFriend('https://neko.akadoshingames.co/#friend/'+legacy),legacy)
  assert.equal(friendLink(id),'')
  assert.equal(friendLink('neko1-private'),'')
  assert.equal(friendLink(legacy),'https://neko.akadoshingames.co/friend/'+legacy)
  for(const suffix of ['','/','?lang=en','?lang=es','/?lang=es','/?lang=en']){
    assert.equal(parseFriend(friendLink(legacy).toLowerCase()+suffix),legacy)
  }
})
test('Friend entry never forwards an account key, a room link, a foreign domain or ambiguous characters',()=>{
  const {parseFriend}=require('../Resources/social.js')
  const link='https://neko.akadoshingames.co/friend/'+'AB'.repeat(16)
  for(const raw of [null,{},'',12,'Neko1-926JK-MNDQH','neko-pocket://room/926JKMNDQH',
    link+'?',link+'#share',link+'//',link.slice(0,-1),link.replace('.co/','.co.example/'),link.replace('https:','http:'),
    link+'?lang=fr',link+'/?lang=ES',link+'?lang=en&send=1',link+'?other=es',link+'/?lang=en#extra',
    'https://name@neko.akadoshingames.co/friend/'+'AB'.repeat(16),
    'https://neko.akadoshingames.co/friend/%41%42'+'AB'.repeat(15),'https://neko.akadoshingames.co/friend/926JKMNDQH',
    'https://evil.example/#friend/926JKMNDQH','https://neko.akadoshingames.co.evil.example/#friend/926JKMNDQH',
    'neko-pocket://friend/926JKMNDQH?invite=ABCD','Fiona#926JK#MNDQH','926JK<MNDQH','926JK\nMNDQH',
    ...'O0LI1'.split('').map(c=>'926JKMNDQ'+c)]){
    assert.equal(parseFriend(raw),'',JSON.stringify(raw))
  }
})
