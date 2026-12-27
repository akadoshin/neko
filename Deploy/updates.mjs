import {createHash,createPublicKey,verify} from 'node:crypto'
import {existsSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {strict as assert} from 'node:assert'
import {setTimeout as delay} from 'node:timers/promises'
import {validateSource} from './altstore.mjs'

export const homepage = 'https://neko.akadoshingames.co/'
export const repository = 'https://github.com/akadoshin/neko'
export const downloadBase = version => repository+'/releases/download/v'+version
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
export const numericVersion = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/

// These files are part of the reviewed revision. Never take the trust anchor from a downloaded feed.
export function releaseInfo() {
  const mac=readFileSync(new URL('../Info.plist',import.meta.url),'utf8')
  const phone=readFileSync(new URL('../Phone.yml',import.meta.url),'utf8')
  const field=name=>mac.match(new RegExp('<key>'+name+'</key>\\s*<string>([^<]+)</string>'))?.[1]
  const version=field('CFBundleShortVersionString')
  const build=Number(field('CFBundleVersion'))
  const phoneBuild=Number(phone.match(/CURRENT_PROJECT_VERSION: (\d+)/)?.[1])
  const minimumOS=phone.match(/iOS: "([\d.]+)"/)?.[1]
  assert(numericVersion.test(version) && version===phone.match(/MARKETING_VERSION: "([\d.]+)"/)?.[1], 'Mac and iPhone versions must match')
  assert([build,phoneBuild].every(n=>Number.isSafeInteger(n)&&n>0) && minimumOS,'Invalid build numbers or minimum iOS')
  assert.equal(field('SUFeedURL'),homepage+'updates/appcast.xml')
  return {version,build,phoneBuild,minimumOS,key:field('SUPublicEDKey'),bundle:field('CFBundleIdentifier'),minimumMac:field('LSMinimumSystemVersion')}
}

export function requireAdvance(next,previous) {
  const before=previous.version.split('.').map(Number)
  const difference=next.version.split('.').map((value,i)=>Number(value)-before[i]).find(x=>x!==0)
  assert(difference>0 && next.build>previous.build && next.phoneBuild>previous.phoneBuild,
    'Increase the public version and both build numbers. Never overwrite a released version.')
}

export function validatePhone(bytes,info) {
  assert(bytes.length<=8192,'iPhone notice is too large')
  const {version,build,minimumOS,appStoreID,testFlightCode}=JSON.parse(bytes)
  assert.equal(version,info.version)
  assert.equal(build,info.phoneBuild)
  assert.equal(minimumOS,info.minimumOS)
  assert(appStoreID===null || (typeof appStoreID==='string' && /^[1-9]\d{5,11}$/.test(appStoreID)))
  assert(testFlightCode===null || (typeof testFlightCode==='string' && /^[A-Za-z0-9]{8}$/.test(testFlightCode)))
}

export function validateMac(bytes,archive,info) {
  assert(bytes.length<=512*1024)
  const key=createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(info.key,'base64').toString('base64url')}})
  const xml=bytes.toString('utf8')
  const footer=xml.match(/<!-- sparkle-signatures:\nedSignature: ([\w+/=]+)\nlength: (\d+)\n-->\s*$/)
  const length=bytes.lastIndexOf('<!-- sparkle-signatures:')
  assert(footer && length===Number(footer[2]) && verify(null,bytes.subarray(0,length),key,Buffer.from(footer[1],'base64')), 'Invalid Sparkle appcast signature')
  // Accept only the one-release format emitted by the pinned generate_appcast tool.
  assert.equal(xml.match(/<item>/g)?.length,1)
  for(const [name,value] of Object.entries({version:info.build,shortVersionString:info.version,
      bundleIdentifier:info.bundle,minimumSystemVersion:info.minimumMac,hardwareRequirements:'arm64'})){
    assert(xml.includes('<sparkle:'+name+'>'+value+'</sparkle:'+name+'>'),'Mismatched '+name)
  }
  const tags=xml.match(/<enclosure\b[^>]*>/g)
  assert.equal(tags?.length,1)
  const attr=name=>tags[0].match(new RegExp('\\s'+name+'="([^"]+)"'))?.[1]
  assert.equal(attr('url'),downloadBase(info.version)+'/Neko-'+info.version+'-Mac.zip')
  assert.equal(Number(attr('length')),archive.length)
  assert(verify(null,archive,key,Buffer.from(attr('sparkle:edSignature')||'','base64')),'Invalid Sparkle archive signature')
}

// A site-only rebuild recovers the same signed feeds from the immutable release assets.
export async function prepareUpdates(site,cfg) {
  if(cfg.website!==homepage)return null
  const info=releaseInfo()
  assert.equal(cfg.release.replace(/\/$/,''),downloadBase(info.version))
  const files={}
  for(const name of ['appcast.xml','iphone.json','altstore.json']){
    const path=join(site,'updates',name)
    if(existsSync(path))files[name]=readFileSync(path)
    else {
      const response=await fetch(downloadBase(info.version)+'/'+name,{signal:AbortSignal.timeout(20000)})
      if(!response.ok)throw Error('No published '+name+'. Prepare the release with Tools/release.mjs first.')
      files[name]=Buffer.from(await response.arrayBuffer())
    }
  }
  const zip=readFileSync(join(site,'descargas',cfg.files.mac))
  assert.equal(sha256(zip),cfg.macZip.sha256)
  validateMac(files['appcast.xml'],zip,info)
  validatePhone(files['iphone.json'],info)
  const download=name=>readFileSync(join(site,'descargas',name))
  validateSource(files['altstore.json'],info,homepage,downloadBase(info.version),download(cfg.files.ipa))
  const dmg=download(cfg.files.dmg)
  assert.equal(sha256(dmg),cfg.macDmg.sha256)
  assert.equal(dmg.length,cfg.macDmg.bytes)
  return files
}

export function copyUpdates(dest,files) {
  if(!files)return
  mkdirSync(join(dest,'updates'),{recursive:true})
  for(const [name,bytes] of Object.entries(files))writeFileSync(join(dest,'updates',name),bytes)
}

// Edge locations can briefly disagree as a deployment propagates. Only accept
// the exact published bytes, even on the final retry.
export async function checkPublicFeeds(expected,request=fetch,wait=delay) {
  await Promise.all(['appcast.xml','iphone.json','altstore.json'].map(async name=>{
    const url=homepage+'updates/'+name
    for(const pause of [0,1000,2000,4000,8000,15000,30000]){
      if(pause)await wait(pause)
      try {
        const response=await request(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})
        const mime=response.headers.get('content-type')?.split(';')[0].trim()
        if(response.ok && mime===(name.endsWith('xml')?'application/xml':'application/json') &&
           sha256(Buffer.from(await response.arrayBuffer()))===expected[name])return
      } catch (error) {
        if(error.name!=='TypeError' && error.name!=='TimeoutError')throw error
      }
    }
    throw Error('Failed to verify '+url+'. Check propagation with node Tools/release.mjs verify.')
  }))
}
