globalThis.testing=true
const messages=[],errors=[]
window.addEventListener('error',e=>errors.push(String(e.message)))
window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)))
globalThis.webkit={messageHandlers:{neko:{postMessage:m=>messages.push(m)}}}
globalThis.nekoSeriesCO=[{
  slug:'serie',title:'serie',aliases:[],year:2024,season:1,format:'TV',
  url:'https://www.crunchyroll.com/series/ABCDEF123/serie',
  sourceURL:'https://www.justwatch.com/co/serie/serie/temporada-1',
  checked:new Date().toISOString().slice(0,10)
}]
const remoteTitle='Orbit Zero'
const remoteURL='https://www.crunchyroll.com/series/GXYZABC01/orbit-zero'
const linkedTitle=(id,title,url)=>({
  id,title:{romaji:title,english:title},format:'TV',startDate:{year:2024},seasonYear:2024,
  isAdult:false,episodes:18,synonyms:[],coverImage:{large:'data:,'},streamingEpisodes:[],
  externalLinks:[{site:'Crunchyroll',type:'STREAMING',url}]
})
const remoteSeries=linkedTitle(8922,remoteTitle,remoteURL)
const localSeries=linkedTitle(8921,'serie',nekoSeriesCO[0].url)
const platformQueries=[]
webkit.messageHandlers.platforms={postMessage:async title=>{
  platformQueries.push(title)
  const media=title==='serie'?[localSeries]:title===remoteTitle?[remoteSeries]:[]
  return JSON.stringify({data:{Page:{media}}})
}}
globalThis.nekoLoader=()=>document.createElement('div')
globalThis.nekoPlayerLabel=item=>NekoCinema.part(item)
globalThis.clearCatalog=()=>Catalog.reset()
const sequence=Array.from({length:18},(_,i)=>String(i+1))
const gaps=sequence.slice(0,16).concat('22','28')
const fake=(slug,source='jk')=>({
  slug,source,id:'1',title:slug,summary:'',genres:[],type:'Serie',status:'Concluido',
  year:'2024',poster:'data:,',image:'data:,',total:18,
  entries:source==='hl'?gaps.map(number=>({number})):undefined
})
const sample=(slug,n,seconds=10)=>({...fake(slug),number:String(n),next:String(n+1),seconds,duration:600})
const alias={slug:'anilist-1',source:'official',id:'1',title:'serie',year:2024,type:'Serie'}
const secondAlias={...alias,slug:'anilist-2',id:'2',title:'otra'}
const anotherSeason={...alias,slug:'anilist-3',id:'3',title:'otra 2nd Season'}
globalThis.nekoImport={}
globalThis.initialState={
  saved:[alias,secondAlias,{...fake('otra'),number:'4'},anotherSeason],
  history:[sample('serie',2,600),sample('serie',1),sample('otra',1,600),sample('tercera',3,331),sample('tercera',2,120)],
  autoNext:true,autoNextHL:false,remember:true,rememberHL:true,motion:false,rotate:false
}
let releaseSlow
const slowResponse=new Promise(resolve=>{releaseSlow=resolve})
function adapter(source) {
  const recent=(source==='jk'?['serie','otra','tercera']:['lista']).map(slug=>fake(slug,source))
  return {
    home:async()=>({featured:recent,latest:recent.map(s=>({...s,number:'1'})),recent}),
    list:async()=>({items:recent,filters:{},page:1,pages:1}),
    series:async slug=>{
      if(slug==='lenta')await slowResponse
      return fake(slug,source)
    },
    episodes:async(show,index=1)=>{
      const all=source==='jk'?sequence:gaps
      const items=all.slice((index-1)*16,index*16).map(number=>({...show,number}))
      return {items,total:all.length,pages:2}
    },
    episode:async()=>{throw Error('Sin vídeo')}
  }
}
globalThis.JKCatalog=adapter('jk')
globalThis.HLCatalog=adapter('hl')
let played=null
globalThis.mountPlayer=(host,item,api)=>{
  played={item,api}
  return ()=>{played=null}
}
