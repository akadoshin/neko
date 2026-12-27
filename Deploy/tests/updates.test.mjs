import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {checkPublicFeeds,sha256,validatePhone,validateMac,releaseInfo,downloadBase,requireAdvance} from '../updates.mjs'

const {privateKey,publicKey}=generateKeyPairSync('ed25519')
const info={...releaseInfo(),key:publicKey.export({format:'jwk'}).x}
const archive=Buffer.from('Neko archive')
const signature=bytes=>sign(null,bytes,privateKey).toString('base64')
function appcast(overrides={}) {
  const {version,build,minimumMac,bundle}=info
  const {id,url,sequence,os}= {
    id:bundle,url:downloadBase(version)+'/Neko-'+version+'-Mac.zip',sequence:build,os:minimumMac,...overrides
  }
  const rss='<rss><channel><sparkle:bundleIdentifier>'+id+'</sparkle:bundleIdentifier><item><title>Versión</title>'+
    '<sparkle:shortVersionString>'+version+'</sparkle:shortVersionString><sparkle:version>'+sequence+'</sparkle:version>'+
    '<sparkle:hardwareRequirements>arm64</sparkle:hardwareRequirements><sparkle:minimumSystemVersion>'+os+'</sparkle:minimumSystemVersion>'+
    '<enclosure url="'+url+'" length="'+archive.length+'" sparkle:edSignature="'+signature(archive)+'"/></item></channel></rss>'
  return Buffer.from(rss+'<!-- sparkle-signatures:\nedSignature: '+signature(Buffer.from(rss))+'\nlength: '+Buffer.byteLength(rss)+'\n-->\n')
}

test('Mac requires independent signatures on the exact feed and the exact archive',()=>{
  validateMac(appcast(),archive,info)
  const changed=Buffer.from(archive)
  changed[0]^=1
  assert.throws(()=>validateMac(appcast(),changed,info),/archive signature/)
  const bytes=appcast()
  bytes[8]^=1
  assert.throws(()=>validateMac(bytes,archive,info),/appcast signature/)
  assert.throws(()=>validateMac(Buffer.from('<rss/>'),archive,info))
  assert.throws(()=>validateMac(appcast(),archive,{...info,key:releaseInfo().key}))
})
test('A signature alone cannot publish the wrong product, OS, build or download',()=>{
  for(const change of [{id:'other'},{os:'1.0'},{url:'https://example.org/not-neko'},{sequence:0}]){
    assert.throws(()=>validateMac(appcast(change),archive,info))
  }
})
test('Versions compare numerically and neither channel may move backwards',()=>{
  const previous={version:'10.9.3',build:60,phoneBuild:14}
  const next={version:'10.10.0',build:61,phoneBuild:15}
  requireAdvance(next,previous)
  for(const change of [{version:'10.9.3'},{version:'9.99.0'},{build:59},{phoneBuild:14}]) {
    assert.throws(()=>requireAdvance({...next,...change},previous))
  }
})
test('Only distribution identifiers and the matching phone release are accepted',()=>{
  const phone={version:info.version,build:info.phoneBuild,minimumOS:info.minimumOS,appStoreID:null,testFlightCode:null}
  const check=change=>validatePhone(Buffer.from(JSON.stringify({...phone,...change})),info)
  check({})
  check({appStoreID:'1234567890',testFlightCode:'AB12CD34'})
  for(const change of [{version:'1'},{build:0},{minimumOS:'99'},{appStoreID:'https://other'},{testFlightCode:'../bad'}])assert.throws(()=>check(change))
})

test('Edge checks retry stale files and reject persistent mismatches',async()=>{
  let calls=0
  const wait=async()=>{}
  const expected={'appcast.xml':sha256('xml'),'iphone.json':sha256('json')}
  const request=async url=>{
    const type=url.split('.').at(-1)
    return new Response(++calls<=2?'stale':type,{headers:{'Content-Type':'application/'+type}})
  }
  await checkPublicFeeds(expected,request,wait)
  assert.equal(calls,4)
  await assert.rejects(checkPublicFeeds({...expected,'iphone.json':sha256('older')},request,wait),/Failed to verify/)
})
