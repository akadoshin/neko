// Usage and recovery steps are in Updates.md. Only the publish command changes production.
import {execFileSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
import {copyFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {inspectRelease,publishDraft,requireMain} from './release-gate.mjs'
import {buildSource,validateSource} from '../Deploy/altstore.mjs'
import {checkPublicFeeds,downloadBase,homepage,numericVersion,releaseInfo,repository,requireAdvance,sha256,validateMac,validatePhone} from '../Deploy/updates.mjs'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const [action,arg,...extra]=process.argv.slice(2)
assert(['bump','prepare','publish','verify'].includes(action) && !extra.length, 'Usage: node Tools/release.mjs bump VERSION | prepare [signed-mac-directory] | publish | verify')
const read=path=>readFileSync(path,'utf8')
const get=(tool,...args)=>execFileSync(tool,args,{encoding:'utf8'}).trim()
const run=(tool,args,env={})=>execFileSync(tool,args,{stdio:'inherit',env:{...process.env,...env}})
const git=(...args)=>get('git',...args)
const info=releaseInfo()
const {version,build,phoneBuild,minimumOS}=info
const rev=git('rev-parse','HEAD')
const tag='v'+version
const folder=resolve('dist/releases',tag)
const assets=join(folder,'assets')
const site=join(folder,'web')
const feeds=join(site,'updates')
const macName='Neko-'+version+'-Mac.zip'
const diskName='Neko-'+version+'-Mac.dmg'
const deviceName='Neko-'+version+'-iPhone.ipa'
const phoneName='Neko-iPhone.zip'
const simName='Neko-Simulador-arm64.zip'
const downloads=join(site,'descargas')
const files=[macName,diskName,deviceName,phoneName,simName,'Neko-Fuente.zip','SHA256SUMS.txt','appcast.xml','iphone.json','altstore.json']
const file=name=>join(name.endsWith('.xml')||name.endsWith('.json') ? feeds : downloads,name)
const receipt=join(folder,'receipt.json')
const releaseText=read('Release-notes.md').split(/\n# Neko /)[0].trim()
const notes=join(folder,'notes.md')
const repo='akadoshin/neko'
const github=(path,...args)=>get('gh','api','--hostname','github.com','repos/'+repo+'/'+path,...args)
const api=(path,...args)=>JSON.parse(github(path,...args))
function tagRevision(){
  const ref='refs/tags/'+tag
  const rows=git('ls-remote','--tags','origin',ref,ref+'^{}').split('\n')
  const refs=new Map(rows.map(row=>row.split('\t').reverse()))
  return refs.get(ref+'^{}')??refs.get(ref)??''
}
const clean=()=>assert(!git('status','--porcelain') && git('rev-parse','HEAD')===rev, 'Commit all intended changes and keep this revision fixed while building.')
const fileHashes=()=>Object.fromEntries(files.map(name=>[name,sha256(readFileSync(file(name)))]))

function bump(next) {
  assert(numericVersion.test(next),'Use three numeric components')
  requireAdvance({...info,version:next,build:build+1,phoneBuild:phoneBuild+1},info)
  const staged=new Map()
  function replace(path,from,to) {
    const before=staged.get(path)??read(path)
    const after=before.replaceAll(from,to)
    assert.notEqual(after,before,'Missing version in '+path)
    staged.set(path,after)
  }
  for(const [field,old,value] of [['CFBundleShortVersionString',version,next],['CFBundleVersion',build,build+1]]) {
    replace('Info.plist','<key>'+field+'</key>\n\t<string>'+old+'</string>','<key>'+field+'</key>\n\t<string>'+value+'</string>')
  }
  replace('Phone.yml','MARKETING_VERSION: "'+version+'"','MARKETING_VERSION: "'+next+'"')
  replace('Phone.yml','CURRENT_PROJECT_VERSION: '+phoneBuild+'\n','CURRENT_PROJECT_VERSION: '+(phoneBuild+1)+'\n')
  replace('Neko.xcodeproj/project.pbxproj','MARKETING_VERSION = '+version+';','MARKETING_VERSION = '+next+';')
  replace('Neko.xcodeproj/project.pbxproj','CURRENT_PROJECT_VERSION = '+phoneBuild+';','CURRENT_PROJECT_VERSION = '+(phoneBuild+1)+';')
  for(const path of ['README.md','Mika.md','MAC.md','iPhone/README.md']){
    const text=read(path)
    staged.set(path,text.replace(/^# .*/,heading=>heading.replace(version,next)))
  }
  for(const [path,text] of staged)writeFileSync(path,text)
  console.log('Add a new # Neko '+next+' section to Release-notes.md, review the changes, run tests and commit.')
}

function buildMac(imported) {
  const zip=join(assets,macName)
  const cast=join(assets,'appcast.xml')
  if(imported) {
    for(const name of [macName,'appcast.xml'])copyFileSync(join(imported,name),join(assets,name))
    validateMac(readFileSync(cast),readFileSync(zip),info)
  } else {
    if(process.env.NEKO_DEVELOPER_ID||process.env.NEKO_NOTARY_PROFILE) {
      run('Tools/notarize-mac.sh',[assets])
    } else {
      assert.equal(process.env.NEKO_LOCAL_SIGNATURE,'1','Configure Developer ID and notarization, or explicitly select NEKO_LOCAL_SIGNATURE=1 for a local signature.')
      run('/bin/zsh',['build.command',folder],{NEKO_TEST:'0',NEKO_RELEASE_BUILD:'1'})
      run('ditto',['-c','-k','--norsrc','--keepParent',join(folder,'Neko.app'),zip])
    }
  }
  const check=join(folder,'check')
  run('ditto',['-x','-k',zip,check])
  const app=join(check,'Neko.app')
  run('codesign',['--verify','--deep','--strict',app])
  for(const file of ['barlow.woff2','Barlow-LICENSE.txt'])run('cmp',[join('Web/assets',file),join(app,'Contents/Resources',file)])
  const converter=join(app,'Contents/Helpers/NekoConverter')
  run('codesign',['--verify','--strict',converter])
  for(const library of get('otool','-L',converter).split('\n').slice(1)){
    assert(/^\s+\/(System\/Library|usr\/lib)\//.test(library),'The TV converter depends on external software.')
  }
  const sources=join(app,'Contents/Resources/Converter')
  run('cmp',['Tools/TVConverter/build.sh',join(sources,'build.sh')])
  for(const file of ['FFmpeg-LGPL.txt','dav1d-license.txt','ffmpeg-9.1.tar.xz','dav1d-1.6.0.tar.bz2']){
    assert(existsSync(join(sources,file)),'Missing converter source or license '+file)
  }
  const vault=join(app,'Contents/XPCServices/local.neko.jkanime.Keychain.xpc')
  if(existsSync(vault)||!imported&&!process.env.NEKO_DEVELOPER_ID){
    assert(existsSync(vault),'The local release requires the signed Keychain service.')
    run('Tools/LocalSigning/verify.sh',[app])
    run('Tools/KeychainService/verify.sh',[app])
  } else {
    run('spctl',['--assess','--type','execute',app])
  }
  const meta=JSON.parse(get('plutil','-convert','json','-o','-',join(app,'Contents/Info.plist')))
  assert.deepEqual(meta,JSON.parse(get('plutil','-convert','json','-o','-','Info.plist')))
  assert(get('otool','-L',join(app,'Contents/MacOS/Neko')).includes('@rpath/Sparkle.framework/'))
  if(!imported) {
    const summary=releaseText.split('\n').filter(line=>line.startsWith('- ')).map(line=>line.slice(2).replaceAll('**','')
      .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')).join('</li><li>')
    writeFileSync(join(assets,macName.replace('.zip','.html')),'<ul><li>'+summary+'</li></ul>')
    const sdk=get('Tools/sparkle.sh')
    run(join(sdk,'bin/generate_appcast'),['--account','co.akadoshingames.neko.updates','--embed-release-notes',
      '--download-url-prefix',downloadBase(version)+'/',assets])
  }
  validateMac(readFileSync(cast),readFileSync(zip),info)
}

// Bundle only the public Worker and its assets. This also keeps esbuild from
// scanning parent directories of the checkout for unrelated package settings.
function website(dryRun) {
  const dir=mkdtempSync(join(tmpdir(),'neko-site-'))
  try {
    const cwd=join(dir,'Deploy')
    mkdirSync(cwd)
    for(const name of ['worker.mjs','film.mjs','friend.mjs','alerts.mjs','wire.mjs','wrangler.jsonc','package.json']){
      copyFileSync(join('Deploy',name),join(cwd,name))
    }
    cpSync('dist/public',join(dir,'dist/public'),{recursive:true})
    execFileSync(resolve('Deploy/node_modules/.bin/wrangler'),dryRun?['deploy','--dry-run']:['deploy'],{
      cwd,stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}})
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
}

function preflight() {
  clean()
  run('node',['Deploy/prepare.mjs',site])
  run('node',['--test','Deploy/tests/updates.test.mjs','Deploy/tests/seo.test.mjs','Deploy/tests/friend.test.mjs','Deploy/tests/alerts.test.mjs'])
  website(true)
}

function prepare() {
  assert(!existsSync(folder),'Choose a fresh release. Move a failed staging directory aside before retrying.')
  mkdirSync(assets,{recursive:true})
  buildMac(arg)
  run('Tools/MacDisk/build.sh',[join(folder,'check/Neko.app'),join(assets,diskName)])
  run('node',['Tools/package-phone.mjs',assets])
  const meta=JSON.parse(execFileSync('plutil',['-convert','json','-o','-','-'],{
    input:execFileSync('unzip',['-p',join(assets,simName),'Neko.app/Info.plist'])}))
  assert.equal(meta.CFBundleVersion,String(phoneBuild))
  assert.equal(meta.MinimumOSVersion,minimumOS)
  run('node',['Tools/site.mjs',assets,site],{NEKO_SITE:homepage,NEKO_REPO:repository,NEKO_RELEASE:downloadBase(version)})
  mkdirSync(feeds)
  copyFileSync(join(assets,'appcast.xml'),file('appcast.xml'))
  const phone={version,build:phoneBuild,minimumOS,appStoreID:process.env.NEKO_STORE_ID||null,testFlightCode:process.env.NEKO_TESTFLIGHT_CODE||null}
  writeFileSync(file('iphone.json'),JSON.stringify(phone,null,2)+'\n')
  validatePhone(readFileSync(file('iphone.json')),info)
  const source=buildSource(info,homepage,downloadBase(version),readFileSync(file(deviceName)),new Date().toISOString().slice(0,10))
  writeFileSync(file('altstore.json'),JSON.stringify(source,null,2)+'\n')
  writeFileSync(notes,releaseText+'\n')
  preflight()
  writeFileSync(receipt,JSON.stringify({immutable:true,rev,hashes:fileHashes(),config:sha256(readFileSync(join(site,'config.js')))},null,2))
  console.log('Prepared '+tag+' from '+rev+' in '+folder+'. Nothing published.')
}

async function publish() {
  assert(!arg)
  assert.equal(git('branch','--show-current'),'main')
  const origins=[repository,repository+'.git','git@github.com:'+repo+'.git']
  assert(origins.includes(git('remote','get-url','origin')),'Expected the official Neko checkout.')
  const {immutable,...prepared}=JSON.parse(read(receipt))
  assert(immutable===undefined||immutable===true,'Unexpected receipt format.')
  assert.deepEqual(prepared,{rev,hashes:fileHashes(),config:sha256(readFileSync(join(site,'config.js')))})
  assert.equal(read(notes).trim(),releaseText)
  preflight()
  const current=api('releases/latest')
  const latest=current.tag_name
  const legacyRetry=immutable===undefined&&latest===tag&&current.immutable===false
  const expected={tag,rev,notes:releaseText,hashes:prepared.hashes,legacyRetry}
  if(latest!==tag) {
    assert(immutable,'Prepare the release using the current publisher before creating a draft.')
    assert(numericVersion.test(latest.slice(1)) && latest.startsWith('v'))
    const fromTag=path=>Buffer.from(api('contents/'+path+'?ref='+latest).content,'base64').toString()
    const previous={version:latest.slice(1),build:Number(fromTag('Info.plist').match(/<key>CFBundleVersion<\/key>\s*<string>(\d+)/)?.[1]),
      phoneBuild:Number(fromTag('Phone.yml').match(/CURRENT_PROJECT_VERSION: (\d+)/)?.[1])}
    requireAdvance(info,previous)
    publishDraft({
      api,tagRevision,clean,
      // A tag lookup alone misses unpublished drafts. Paginate just the matching IDs.
      find:()=>github('releases?per_page=100','--paginate','--jq','.[] | select(.tag_name=="'+tag+'") | .id')
        .split(/\s+/).filter(Boolean).map(Number),
      create:()=>api('releases','-X','POST','-f','tag_name='+tag,'-f','target_commitish='+rev,
        '-f','name=Neko '+version,'-f','body='+releaseText,'-F','draft=true'),
      upload:missing=>run('gh',['release','upload',tag,'--repo','github.com/'+repo,...missing.map(file)]),
      publish:id=>api('releases/'+id,'-X','PATCH','-F','draft=false','-f','make_latest=true')
    },expected,latest)
  }
  inspectRelease(api('releases/tags/'+tag),expected)
  assert.equal(tagRevision(),rev,'Published tag differs from the reviewed revision.')
  assert.equal(api('releases/latest').tag_name,tag,'A newer release is already public')
  // A published asset must resolve anonymously before the website advertises it.
  for(const name of files) {
    const response=await fetch(downloadBase(version)+'/'+name,{method:'HEAD',signal:AbortSignal.timeout(20000)})
    assert(response.ok,'Not yet available: '+name+'. Rerun publish to retry.')
  }
  clean()
  requireMain(api,rev,expected)
  website(false)
  await checkPublicFeeds(prepared.hashes)
  console.log('Published and verified '+tag)
}

async function verify() {
  const remote=api('releases/latest')
  assert.equal(remote.tag_name,tag)
  const hashes=Object.fromEntries(remote.assets.map(a=>[a.name,a.digest?.replace(/^sha256:/,'')]))
  for(const name of files)assert.match(hashes[name],/^[0-9a-f]{64}$/)
  await checkPublicFeeds(hashes)
  const getFile=async name=>{
    const response=await fetch(downloadBase(version)+'/'+name,{signal:AbortSignal.timeout(120000)})
    assert.equal(response.status,200)
    const bytes=Buffer.from(await response.arrayBuffer())
    assert.equal(sha256(bytes),hashes[name])
    return bytes
  }
  validatePhone(await getFile('iphone.json'),info)
  validateSource(await getFile('altstore.json'),info,homepage,downloadBase(version),await getFile(deviceName))
  await getFile(diskName)
  validateMac(await getFile('appcast.xml'),await getFile(macName),info)
  console.log('Verified '+tag+' public feeds, download and signatures.')
}

clean()
if(action==='bump')bump(arg)
else if(action==='verify')await verify()
else {
  assert(releaseText.startsWith('# Neko '+version+'\n') && releaseText.includes('\n- '),'Add release notes first')
  if(action==='prepare')prepare()
  else await publish()
}
