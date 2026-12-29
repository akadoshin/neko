import {cookie,digest,parse,random} from './access.mjs'

export const callback='/auth/github/callback'
// https://github.com/.well-known/oauth-authorization-server/login/oauth
const issuer='https://github.com/login/oauth'
export function configured(env){
  return typeof env.GH_CLIENT_ID==='string'&&/^[a-zA-Z0-9_-]{8,128}$/.test(env.GH_CLIENT_ID)&&
    typeof env.GH_CLIENT_SECRET==='string'&&env.GH_CLIENT_SECRET.length>=20&&
    typeof env.GH_OWNER_ID==='string'&&/^[1-9]\d{0,15}$/.test(env.GH_OWNER_ID)&&
    typeof env.SITE==='string'&&env.SITE.startsWith('https://')&&new URL(env.SITE).origin===env.SITE
}
const proof=(state,verifier)=>digest(state+':'+verifier)
async function challenge(verifier){
  const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))
  return btoa(String.fromCharCode(...new Uint8Array(raw))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
export async function start(env,operator){
  if(!configured(env))return null
  const verifier=random(),state=random()
  const url=new URL(issuer+'/authorize')
  url.search=new URLSearchParams({client_id:env.GH_CLIENT_ID,redirect_uri:env.SITE+callback,
    state,code_challenge:await challenge(verifier),code_challenge_method:'S256',allow_signup:'false'})
  if(!await operator.begin(await proof(state,verifier)))return null
  return {location:url.href,verifier}
}

const api={'User-Agent':'Neko-Insights','Accept':'application/vnd.github+json'}
const options=()=>({redirect:'error',signal:AbortSignal.timeout(9000)})
async function githubUser(env,code,verifier,send){
  const response=await send(issuer+'/access_token',{
    ...options(),method:'POST',headers:{Accept:'application/json','User-Agent':api['User-Agent'],'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:env.GH_CLIENT_ID,client_secret:env.GH_CLIENT_SECRET,
      redirect_uri:env.SITE+callback,code,code_verifier:verifier})
  })
  if(!response.ok)return 'exchange'
  const result=await parse(response,16384)
  const token=result?.access_token
  if(result?.error==='bad_verification_code')return 'expired'
  if(result?.error||typeof token!=='string'||!token||result.token_type?.toLowerCase()!=='bearer')return 'invalid'
  try{
    const user=await send('https://api.github.com/user',{
      ...options(),headers:{...api,Authorization:'Bearer '+token}
    })
    if(!user.ok)return user.status===403||user.status===429?'limited':'profile'
    const account=await parse(user,65536)
    return account?.type==='User'&&Number.isSafeInteger(account.id)?account.id:'profile'
  }finally{
    // Discard the credential even on a failed identity lookup. Never retain a
    // refresh token or forward a GitHub token to the dashboard.
    try{
      await send('https://api.github.com/applications/'+env.GH_CLIENT_ID+'/token',{
        ...options(),method:'DELETE',headers:{...api,'Content-Type':'application/json',
          Authorization:'Basic '+btoa(env.GH_CLIENT_ID+':'+env.GH_CLIENT_SECRET)},
        body:JSON.stringify({access_token:token})
      })
    }catch{}
  }
}

export async function finish(env,sessions,request,sessionHash,send=fetch){
  if(!configured(env))return 'unavailable'
  const url=new URL(request.url),params=url.searchParams,verifier=cookie(request,true)
  const code=params.get('code'),state=params.get('state')
  if(request.method!=='GET'||url.origin!==env.SITE||url.pathname!==callback)return 'denied'
  if(!verifier)return 'browser'
  if(params.getAll('iss').length!==1||params.get('iss')!==issuer)return 'issuer'
  if(params.get('error')==='access_denied')return 'cancelled'
  // OAuth codes are opaque. Ignore provider extensions (RFC 6749 §4.1.2)
  // without forwarding them or accepting ambiguous credentials.
  if(params.has('error'))return 'providerError'
  if(params.getAll('state').length!==1||!/^[0-9a-f]{64}$/.test(state))return 'invalidState'
  if(params.getAll('code').length!==1||!code||!/^[\x20-\x7E]+$/.test(code))return 'invalidCallback'
  if(!sessions.consume(await proof(state,verifier),Date.now()))return 'restart'
  const id=await githubUser(env,code,verifier,send)
  if(typeof id==='string')return id
  return sessions.issue(id,sessionHash,Date.now())?'success':'denied'
}
