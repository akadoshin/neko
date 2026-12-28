import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,renameSync} from 'node:fs'
import {dirname,resolve,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {connectivity,validateOperations} from './operations.mjs'
import {render} from './render.mjs'
import {dateLabel,localDay,counters} from '../../Deploy/usage-wire.mjs'

const deploy=fileURLToPath(new URL('../../Deploy/',import.meta.url))
function readPrivate(key,binding,config){
  const raw=execFileSync(join(deploy,'node_modules/.bin/wrangler'),
    ['kv','key','get',key,'--binding',binding,'--config',config,'--remote','--text'],
    {encoding:'utf8',timeout:60000,cwd:deploy,stdio:['ignore','pipe','pipe'],
     env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_LOG:'log',NO_COLOR:'1'}})
  return JSON.parse(raw)
}

export const readSummary=()=>readPrivate('summary-v1','REPORTS','stats.jsonc')
export const readOperations=()=>readPrivate('operations-v1','OPS_REPORTS','api.jsonc')

export function assetCounts(releases){
  const result=[]
  for(const release of releases){
    const version=release.tag_name?.match(/^v(\d{1,3}\.\d{1,3}(?:\.\d{1,3})?)$/)?.[1]
    if(!version||release.draft||release.prerelease)continue
    const count=suffix=>{
      const n=release.assets.find(a=>a.name==='Neko-'+version+'-'+suffix)?.download_count??0
      if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid GitHub count')
      return n
    }
    result.push({version,date:dateLabel(localDay(Date.parse(release.published_at))),
      mac:count('Mac.dmg'),iphone:count('iPhone.ipa'),updates:count('Mac.zip')})
  }
  return result.sort((a,b)=>b.date.localeCompare(a.date)||b.version.localeCompare(a.version,'en',{numeric:true}))
}
export async function downloads(){
  const items=new Map()
  for(let page=1;page<=100;page++){
    const r=await fetch('https://api.github.com/repos/akadoshin/neko/releases?per_page=100&page='+page,{
      headers:{Accept:'application/vnd.github+json','User-Agent':'Neko-Insights'},signal:AbortSignal.timeout(20000),redirect:'error'
    })
    if(!r.ok)throw Error('GitHub unavailable')
    const releases=await r.json()
    for(const release of releases)items.set(release.tag_name,release)
    if(releases.length<100)return assetCounts(items.values())
  }
  throw Error('Release list exceeded pagination limit')
}
export function validate(summary,now=Date.now()){
  const age=now-Date.parse(summary.generatedAt)
  const fields=[...counters,'installs','reporting','activated','fresh','active']
  const numeric=v=>Number.isSafeInteger(v)&&v>=0
  const rows=[...summary.daily,...summary.versions,...summary.platforms,
    ...[1,7,30,90].map(n=>summary.periods[n]),...[1,7,30].map(n=>summary.previous[n])]
  if(!Number.isFinite(age)||age< -300000||age>3*3600000||summary.zone!=='America/Bogota'||
    summary.today!==dateLabel(localDay(now))||summary.daily.length!==30||
    summary.daily.some((r,i)=>r.day!==dateLabel(localDay(now)-29+i))||
    !rows.every(row=>fields.every(k=>numeric(row[k])))||
    ![1,7,30].every((n,i)=>{const r=summary.retention[i];return r.days===n&&numeric(r.returned)&&numeric(r.eligible)&&r.returned<=r.eligible})||
    !['atRisk','lapsed','reactivated'].every(k=>numeric(summary.dormant[k])))
    throw Error('Incomplete or outdated counter snapshot')
  return summary
}
export async function build(target){
  const file=resolve(target)
  if(!file.endsWith('.html'))throw Error('Expected an HTML destination')
  let summary,report
  try{summary=validate(readSummary())}catch{console.error('Application snapshot unavailable.')}
  try{report=validateOperations(readOperations())}catch{console.error('Operations snapshot unavailable.')}
  if(!summary&&!report)throw Error('No current private snapshots')
  const [files,live]=await Promise.all([
    downloads().catch(()=>{console.error('GitHub download counts unavailable.');return null}),
    connectivity(process.env.NEKO_INSIGHTS_SOURCES!=='0')
  ])
  const operations={...report,...live}
  const html=render({...summary,unavailable:!summary,downloads:files,operations})
  mkdirSync(dirname(file),{recursive:true,mode:0o700})
  const tmp=file+'.'+process.pid+'.tmp'
  writeFileSync(tmp,html,{flag:'wx',mode:0o600})
  renameSync(tmp,file)
  console.log(file)
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  try{await build(process.argv[2]||join(deploy,'../dist/private/Neko.html'))}
  catch(e){
    console.error('Could not refresh the private Neko report. Check the Cloudflare login, connection and latest snapshot. The previous file was left untouched.')
    process.exitCode=1
  }
}
