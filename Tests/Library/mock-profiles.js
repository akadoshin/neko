// This isolated WebView posts exclusively to its in-memory profile bridge.
globalThis.profileBook={active:'main',profiles:[{id:'main',name:'Nori',avatar:2,color:4},{id:'another',name:'Sora',avatar:6,color:3}]}
globalThis.nekoSession='chooser'
initialState.onboardingDone=true
const profileCalls=[]
let rejectProfileRequest=false
webkit.messageHandlers.profiles={postMessage:async({value})=>{
  const message=JSON.parse(value)
  profileCalls.push(message)
  if(rejectProfileRequest)throw Error('Profile changed')
  const current=globalThis.profileBook
  const {action,id,openPrimary}=message
  if(action==='primary')return JSON.stringify({...current,primary:id,openPrimary:true})
  if(action==='startup')return JSON.stringify({...current,openPrimary})
  if(action==='delete')return JSON.stringify({...current,active:id===current.active?current.primary:current.active,
    profiles:current.profiles.filter(item=>item.id!==id)})
  if(action==='reset')return JSON.stringify({...current,active:id===current.active?'fresh':current.active,
    profiles:current.profiles.map(item=>item.id===id?{...item,id:'fresh'}:item)})
  if(action==='resetDevice')return JSON.stringify({active:'new',profiles:[{id:'new',name:'Neko'}]})
  throw Error('Unexpected profile action')
}}
