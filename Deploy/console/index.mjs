import {DurableObject} from 'cloudflare:workers'
import resources from '../../dist/operator/resources.json'
import {renderCore,renderBody} from '../../Tools/Insights/render-core.mjs'
import {Sessions,random,digest,cookie,sessionCookie,validLogin,validAction,parse,exact,safeWrite} from './access.mjs'
import {login} from './login.mjs'
import {ActionLog} from './actions.mjs'
import {csv} from './csv.mjs'

const asset=name=>'/assets/'+name
const headers={
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
  'X-Robots-Tag':'noindex, nofollow, noarchive, nosnippet','Cache-Control':'private, no-store',
  'Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()'
}
const json=(data,status=200,extra={})=>Response.json(data,{status,headers:{...headers,...extra}})
const fail=(status=401,message='Sesión no disponible.')=>json({ok:false,message},status)
const html=(body,policy)=>new Response(body,{headers:{...headers,'Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':policy+"; frame-ancestors 'none'"}})
function signIn(){
  const page=login()
  return html(page.html,page.policy)
}
const reads=new Set(['/','/partial','/export.csv'])
const writes=new Set(['/session','/action','/logout'])

export class OperatorConsole extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    this.sessions=new Sessions(ctx.storage)
    this.actions=new ActionLog(ctx.storage.kv,env)
  }
  async exchange(hash,session){
    return this.sessions.exchange(this.env.GRANTS,this.env.OWNER,hash,session,Date.now())
  }
  signedIn(hash){return this.sessions.authorized(hash,Date.now())}
  async use(hash,path,input){
    if(!this.sessions.authorized(hash,Date.now()))return null
    if(path==='/logout'){this.sessions.revoke(hash);return true}
    if(path==='/action')return this.actions.run(input)
    if(!reads.has(path))return null
    const [summary,snapshot,downloads]=await Promise.all([
      this.env.ACTIVITY.current().catch(()=>null),this.env.API.current().catch(()=>null),this.actions.releases()
    ])
    if(!snapshot&&!summary)throw Error('No data')
    const sources=this.ctx.storage.kv.get('sources')||[]
    const operations={...snapshot,sources,checks:snapshot?.checks??[]}
    return {downloads,downloadedAt:this.ctx.storage.kv.get('downloads')?.at??0,
      ...summary,operations,unavailable:!summary,history:this.actions.history()}
  }
}

async function handle(request,env){
  const url=new URL(request.url),path=url.pathname
  if(url.origin!==env.SITE||url.search||request.headers.has('Upgrade'))return fail(404)
  if(request.method==='GET'&&path.startsWith('/assets/')){
    const file=path.slice(8)
    if(!Object.hasOwn(resources.assets,file))return fail(404)
    const bytes=Uint8Array.from(atob(resources.assets[file].split(',')[1]),c=>c.charCodeAt(0))
    return new Response(bytes,{headers:{...headers,'Content-Type':'image/svg+xml','Cache-Control':'private, max-age=1800'}})
  }
  if(request.method==='GET'&&path==='/enter')return signIn()
  if(!reads.has(path)&&!writes.has(path))return fail(404)
  if(writes.has(path)?!safeWrite(request,env.SITE):request.method!=='GET')return fail(403)
  const key=request.headers.get('CF-Connecting-IP')||'local'
  if(path==='/session'){
    if(!(await env.AUTH_LIMIT.limit({key})).success)return fail(429)
    const data=await parse(request)
    if(!validLogin(data))return fail(400)
    const secret=random()
    const [ticket,session]=await Promise.all([digest(data.ticket),digest(secret)])
    if(!(await env.CONSOLE.getByName('owner').exchange(ticket,session)))return fail()
    return json({ok:true},200,{'Set-Cookie':sessionCookie(secret)})
  }
  const secret=cookie(request)
  if(!secret)return path==='/'?signIn():fail()
  if(!(await env.READ_LIMIT.limit({key})).success)return fail(429,'Demasiadas solicitudes. Intenta de nuevo en un minuto.')
  const operator=env.CONSOLE.getByName('owner'),hash=await digest(secret)
  // Check access before reading an assisted publication. The object checks
  // the session again after the upload in case it expired in the meantime.
  if(path==='/action'&&!await operator.signedIn(hash))return fail()
  const input=writes.has(path)?await parse(request,path==='/action'?262144:1024):null
  if(path==='/action'&&!validAction(input)||path==='/logout'&&!exact(input,[]))return fail(400,'Solicitud inválida.')
  const data=await operator.use(hash,path,input)
  if(!data)return path==='/'?signIn():fail()
  if(path==='/logout')return json({ok:true},200,{'Set-Cookie':sessionCookie('',0),'Clear-Site-Data':'"cache", "storage"'})
  if(path==='/action')return json({ok:data.ok,message:data.message},data.status)
  if(path==='/export.csv')return new Response(csv(data),{headers:{...headers,'Content-Type':'text/csv; charset=utf-8',
    'Content-Disposition':'attachment; filename="Neko-Insights-'+new Date().toISOString().slice(0,10)+'.csv"'}})
  if(path==='/partial')return new Response(renderBody(data,asset,true),{headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}})
  return html(renderCore(data,{...resources,asset},true),resources.policy)
}
export default {
  async fetch(request,env){
    try{return await handle(request,env)}
    catch{return fail(503,'No se pudo contactar con el servicio. Inténtalo de nuevo.')}
  }
}
