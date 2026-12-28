import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,renameSync} from 'node:fs'
import {dirname,resolve,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {connectivity,validateOperations} from './operations.mjs'
import {render} from './render.mjs'
import {validate,downloads} from './data.mjs'
export {validate,downloads,assetCounts} from './data.mjs'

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
