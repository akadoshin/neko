import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'

export const sourcePath='updates/altstore.json'
const icon='assets/neko-app.png'
const defaults=()=>{
  const yml=readFileSync(new URL('../Phone.yml',import.meta.url),'utf8')
  const bundle=yml.match(/NEKO_PHONE_ID: ([\w.-]+)/)?.[1]
  assert(bundle)
  const plist=readFileSync(new URL('../iPhone/Info.plist',import.meta.url),'utf8')
  const privacy=Object.fromEntries([...plist.matchAll(/<key>(\w+UsageDescription)<\/key>\s*<string>([^<]+)<\/string>/g)].map(match=>[match[1],match[2]]))
  assert(privacy.NSLocalNetworkUsageDescription)
  return {bundle,privacy}
}

export function buildSource(info,home,release,ipa,date) {
  const {bundle,privacy}=defaults()
  assert(/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date)))
  const version={
    version:info.version,buildVersion:String(info.phoneBuild),date,
    minOSVersion:info.minimumOS,downloadURL:release+'/Neko-'+info.version+'-iPhone.ipa',
    size:ipa.length,sha256:createHash('sha256').update(ipa).digest('hex')
  }
  const app={
    name:'Neko',bundleIdentifier:bundle,developerName:'Akadoshin',category:'entertainment',
    subtitle:'Anime · Mac & iPhone',
    localizedDescription:'Descubre anime, guarda tu progreso y mira en compañía. Incluye fuentes para adultos.\n\nDiscover anime, track your progress and watch together. Includes adult sources.',
    iconURL:home+icon,tintColor:'#FF8047',
    screenshots:['home','profiles','together'].map(name=>home+'assets/screens/10.16.0/es/ios-'+name+'.webp'),
    versions:[version],appPermissions:{entitlements:[],privacy}
  }
  return {name:'Neko',identifier:'co.akadoshingames.neko',website:home,sourceURL:home+sourcePath,
    iconURL:home+icon,tintColor:app.tintColor,nsfw:true,featuredApps:[bundle],apps:[app],news:[]}
}

export function validateSource(bytes,info,home,release,ipa) {
  assert(ipa.length>0 && bytes.length<65536)
  const data=JSON.parse(bytes)
  assert.deepEqual(data,buildSource(info,home,release,ipa,data.apps[0].versions[0].date))
}
