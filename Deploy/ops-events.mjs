// Never carry request URLs, identifiers, bodies, or WebSocket messages across
// the monitoring boundary. The grammar is shared by writers and storage.
export const eventNames=new Set([
  'aiReason','aiIdentify','aiEpisode','aiEditorial','aiAnswered','aiCached','aiQuota',
  'aiRate','aiUnavailable','aiInvalid','aiUnsupported','aiFallback',
  'friendLink','friendRequest','friendApprove','friendDecline','friendWithdraw','friendExpired',
  'watchGroup','watchSofa','watchInvite','watchAccept','watchDecline','watchExpired','watchPaired',
  'watchNext','watchReaction','directInvite','directAccept','directDecline','directExpired',
  'householdInvite','householdExpired','duoWaiting','duoPaired','duoExpired','sharedAdd',
  'sharedMatch','sharedSend','sharedPlan','accountCreated','accountDeleted','pairStarted',
  'pairJoined','pairApproved','pairDelivered','pairExpired'
])
const services=new Map([
  ['mika','mika'],['mika/usage','allowance'],['account','account'],['social','social'],
  ['duo/invite','invite'],['duo','duo'],['pair','pair'],['catalog','catalog'],
  ['catalog/affinities','catalog'],['catalog/licenses','catalog'],['trends','trends'],['calendar','calendar']
])
export const serviceNames=new Set([...services.values(),'friend'])
export const opsName='neko-operations-v1'
export const ops=env=>env.OPS.getByName(opsName)
export function validBatch(names,n){
  return Number.isInteger(n)&&n>0&&n<=100000&&Array.isArray(names)&&names.length>0&&
    names.length<=8&&new Set(names).size===names.length&&names.every(name=>eventNames.has(name))
}
const pending=new WeakMap()
function later(ctx,env,fn){
  try{
    if(!ctx?.waitUntil||!env?.OPS)return
    ctx.waitUntil(Promise.resolve().then(()=>fn(ops(env))).catch(()=>{
      console.warn('Operational counters unavailable')
    }))
  }catch{ /* Metrics never affect service availability. */ }
}
export function countEvent(ctx,env,event,n=1){
  const names=Array.isArray(event)?event:[event]
  if(!validBatch(names,n))return
  const request=pending.get(ctx)
  if(request&&n===1&&validBatch([...request,...names],1)){
    request.push(...names)
    return
  }
  later(ctx,env,store=>store.count(event,n))
}
export function observe(request,env,ctx){
  const path=new URL(request.url).pathname
  if(!path.startsWith('/v1/'))return
  const name=path.startsWith('/v1/friend/')?'friend':services.get(path.slice(4))
  if(!name)return
  const start=Date.now(),events=[]
  pending.set(ctx,events)
  return response=>{
    pending.delete(ctx)
    const ms=Math.max(0,Math.min(300000,Date.now()-start))
    const cache=response.headers.get('X-Neko-Cache')
    const status=response.status
    later(ctx,env,store=>store.request(name,status,ms,cache==='HIT'||cache==='MISS'?cache:null,events))
  }
}
