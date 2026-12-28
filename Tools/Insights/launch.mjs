import {execFileSync} from 'node:child_process'
import {randomBytes,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const cwd=fileURLToPath(new URL('../../Deploy/',import.meta.url))
const {vars:{SITE,OWNER}}=JSON.parse(readFileSync(join(cwd,'console.jsonc'),'utf8'))
const command=(executable,args)=>execFileSync(executable,args,{
  cwd,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:40000,
  env:{...process.env,WRANGLER_SEND_METRICS:'false',NO_COLOR:'1'}
}).trim()

export function grant(localDirectory=null){
  if(!localDirectory){
    const owner=command('gh',['api','--hostname','github.com','user','--jq','.id'])
    if(owner!==OWNER)throw Error('GitHub account mismatch')
  }
  const ticket=randomBytes(32).toString('hex')
  const key=createHash('sha256').update(ticket).digest('hex')
  const scope=localDirectory?['--local','--persist-to',localDirectory]:['--remote']
  command(join(cwd,'node_modules/.bin/wrangler'),['kv','key','put','grant:'+key,
    JSON.stringify({owner:OWNER,until:Date.now()+180000}),'--ttl','210',
    '--binding','GRANTS','--config','console.jsonc',...scope])
  return {ticket,origin:localDirectory?'http://127.0.0.1:8873':SITE}
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  try{
    console.log('Preparando el acceso privado de Neko Insights…')
    const {ticket,origin}=grant()
    // The fragment is never sent to the server as a URL. The landing script
    // removes it from history before exchanging it exactly once over HTTPS.
    command('/usr/bin/open',[origin+'/enter#'+ticket])
    console.log('Panel abierto. Usa «Cerrar sesión» al terminar.')
  }catch{
    console.error('No se pudo abrir el panel. Revisa la conexión y las sesiones del titular en GitHub CLI y Wrangler.')
    process.exitCode=1
  }
}
