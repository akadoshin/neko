const requests=[]
Object.defineProperty(HTMLImageElement.prototype,'src',{set(url){requests.push(url);this.setAttribute('data-inert',url)},get(){return this.getAttribute('data-inert')||''}})
const railItem=(name,n)=>({...fake(name+'-'+n),image:name+'-'+n+'.jpg',poster:name+'-'+n+'.jpg',number:'1'})
const seriesRows=(name,n=120)=>Array.from({length:n},(_,i)=>railItem(name,i))
initialState.history=seriesRows('history',66).map(entry=>({...entry,seconds:42,duration:1260,next:'2'}))
initialState.prioritizeCR=false
JKCatalog.home=async()=>({featured:seriesRows('hero',3),latest:seriesRows('latest'),top:seriesRows('top',12),recent:seriesRows('recent'),ovas:seriesRows('ovas'),donghua:seriesRows('donghua')})
HLCatalog.home=async()=>({featured:[],latest:[],recent:[]})
