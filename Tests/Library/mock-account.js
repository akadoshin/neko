// Replace only the native account and analysis bridges. No Keychain or network access.
globalThis.profileBook={active:'main',profiles:[{id:'main',name:'Mochi',avatar:2,color:0}]}
globalThis.nekoSession='test'
Object.assign(initialState,{onboardingDone:true,assistantAI:true,assistantCloud:true,learning:false,ratingsOnline:false})
const access={locked:true,denied:true,calls:[]}
webkit.messageHandlers.nekoAccount={postMessage:async({action,body})=>{
  if(action==='social'&&body.op==='localRead')return {ok:true,rows:[]}
  access.calls.push(action)
  if(action==='unlock'){
    if(access.denied)return {ok:false,code:'locked',message:'Access paused'}
    access.locked=false
  }
  if(action==='status'||action==='unlock')return {ok:true,linked:true,locked:access.locked}
  if(action==='social')return access.locked?{ok:false,error:'locked'}:{ok:true,contacts:[]}
  if(action==='pull')return {ok:false,code:'offline',message:'Offline'}
  throw Error('Unexpected account action '+action)
}}
webkit.messageHandlers.secondOpinion={postMessage:async({value})=>{
  if(value==='usage'){
    access.calls.push('usage')
    return JSON.stringify(access.locked?{error:'locked'}:{limit:4,remaining:3,resetAt:1800000000,linked:true,available:true})
  }
  return value==='legacy'?'false':'{}'
}}
