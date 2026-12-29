globalThis.profileBook={active:'girasol',profiles:[
  {id:'main',name:'Otro perfil',avatar:1,color:0},
  {id:'girasol',name:'Lina',avatar:3,color:1}
]}
globalThis.companionStatus='available'
globalThis.nekoAnalyticsChoice='ask'
const usageRequests=[]
webkit.messageHandlers.nekoUsage={postMessage:async({value})=>{
  usageRequests.push(value)
  if(value==='off')globalThis.nekoAnalyticsChoice='off'
  return globalThis.nekoAnalyticsChoice
}}
const unexpected=[]
for(const name of ['homePlan','companion','secondOpinion','trends']){
  webkit.messageHandlers[name]={postMessage:({value})=>{
    // The panel checks local credential availability only when My Preferences opens.
    if(name==='secondOpinion'&&value==='legacy')return 'false'
    unexpected.push(name)
    throw Error('Privacy test forbids querying '+name)
  }}
}
const entry=(slug,...genres)=>({...fake(slug),genres})
const remembered={...sample('partido',1,419),genres:['Deportes'],seenAt:Date.now(),engaged:410}
Object.assign(initialState,{
  assistantAI:false,learning:true,remember:true,ratingsOnline:false,prioritizeCR:false,
  genres:['Romance','Aventura'],avoidGenres:['Terror'],onboardingDone:true,
  saved:[entry('recital','Música')],history:[remembered],dislikes:[entry('bloqueado','Romance')]
})
const homeTitles=[
  entry('bloqueado','Romance'),entry('sustos','Terror','Aventura'),
  entry('banda','Música','Romance'),entry('dueto','Música','Aventura'),
  entry('estadio','Deportes','Romance'),entry('travesia','Deportes','Aventura'),
  entry('remontada','Deportes','Aventura'),entry('jugada','Deportes','Romance'),
  entry('cartas','Romance'),entry('mar','Aventura')
]
JKCatalog.home=async()=>({
  featured:homeTitles,latest:homeTitles.map(row=>({...row,number:'1'})),recent:homeTitles
})
