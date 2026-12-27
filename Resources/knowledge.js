;(()=>{
  'use strict'
  const T=NekoTaste
  const list=v=>Array.isArray(v)?v:[]
  const key=t=>String(t||'').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const eligible=item=>T.allowed(item)&&!item.hidden&&item.source!=='official'&&NekoPlatforms.safe(item)&&!T.upcoming(item)
  const inScope=(item,doc,reference=false)=>{
    if(!reference&&!eligible(item)||!doc?.title||item.year&&doc.year&&Number(item.year)!==Number(doc.year))return false
    const a=NekoPlatforms.describe(item),b=NekoPlatforms.describe(doc)
    return !(a.kind&&b.kind&&a.kind!==b.kind)&&a.part===b.part&&a.season===b.season
  }
  const merge=(item,doc,reference=false)=>{
    if(!inScope(item,doc,reference))return item
    const extra=list(doc.themes).filter(t=>T.themes.includes(t))
    const genres=[...new Set([...list(item.genres),...list(doc.genres).map(T.genre).filter(Boolean)])]
    const sports=[...new Set([...list(item.sports),...list(doc.sports).filter(s=>T.sports.includes(s))])]
    const tragic=doc.tragic===true||list(doc.terms).includes('drama triste y tragedia')
    return {...item,genres,...(sports.length?{sports}:{}),...(tragic?{tragic:true}:{}),themes:[...new Set([...list(item.themes),...extra])],
      runtime:item.runtime||item.duration||(+doc.minutes>0?doc.minutes+' min':undefined),
      studio:item.studio||list(doc.studios)[0]}
  }
  const motif=message=>{
    const selected=T.plan(message).sports
    return selected?.length===1?selected[0]:undefined
  }
  const evident=(item,name)=>T.sportsOf(item).includes(name)
  async function reconcile(aliases,direct,live){
    if(!aliases.length||!live())return direct
    const variants=new Set(aliases.flatMap(item=>[...list(item.synonyms),item.title]).map(key))
    let count=0
    const rows=await Promise.all(direct.map(async item=>{
      if(item.year||!eligible(item)||!variants.has(key(item.title))||count>=4)return item
      count++
      let timer
      try{
        const timeout=new Promise(done=>{timer=setTimeout(()=>done(null),2600)})
        const show=await Promise.race([timeout,Catalog.series(item.slug,item.source)])
        if(!live()||!show||item.slug!==show.slug||item.source!==show.source||!eligible(show))return item
        return {...item,year:show.year||item.year,type:show.type||item.type,genres:show.genres||item.genres}
      }catch{return item}finally{clearTimeout(timer)}
    }))
    return live()?Catalog.merge([aliases,rows]):[]
  }
  // Catálogo mutable de la sesión. Los identificadores de fuente no se fusionan aquí.
  function liveIndex(state){
    const docs=new Map(),postings=new Map()
    const stop=new Set('para quiero busca como algo anime sobre tengo película pelicula serie nada ver donde unas unos genero esta'.split(' '))
    const tokenize=text=>[...new Set(String(text||'').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
      .split(/[^\p{L}\p{N}]+/u).filter(t=>t.length>=3&&t.length<48&&!stop.has(t)))].slice(0,120)
    const remove=id=>{
      const doc=docs.get(id)
      if(!doc)return
      for(const term of doc.terms){
        const ids=postings.get(term)
        ids.delete(id)
        if(!ids.size)postings.delete(term)
      }
      docs.delete(id)
    }
    function add(rows){
      if(!state.learning)return
      for(const item of rows){
        if(!item?.slug)continue
        const id=(item.source||'jk')+':'+item.slug
        if(!eligible(item)||T.privateMessage(item.title)){remove(id);continue}
        const known=docs.get(id)?.card
        const previous=known&&key(item.title)===key(known.title)&&(!item.year||!known.year||Number(item.year)===Number(known.year))?known:null
        remove(id)
        const {source,slug,title}=item
        const {image,poster,type,year,studio,status}=Object.fromEntries(['image','poster','type','year','studio','status'].map(k=>[k,item[k]||previous?.[k]]))
        const genres=list(item.genres).length?item.genres.slice(0,14):previous?.genres||[]
        const summary=T.privateMessage(item.summary)?'':String(item.summary||previous?.summary||'').slice(0,900)
        const refreshed=Boolean(item.summary||list(item.indexTerms).length||list(item.themes).length)
        const themes=[...new Set([...T.subjects({...item,summary}),...(refreshed?[]:list(previous?.themes))])]
        const sports=[...new Set([...T.sportsOf({...item,summary}),...(refreshed?[]:list(previous?.sports))])]
        const aliases=[...new Set([...list(item.synonyms),...list(item.aliases),...list(previous?.aliases)])].filter(s=>typeof s==='string'&&!T.privateMessage(s)).slice(0,6)
        const runtime=item.runtime||item.duration||previous?.runtime
        const card={source,slug,title,image,poster,type,year,studio,status,genres,themes,sports,aliases,summary,runtime}
        if(item.tragic===true||!refreshed&&previous?.tragic)card.tragic=true
        const terms=tokenize([title,...aliases,...genres,...themes,...sports,studio,summary].join(' '))
        docs.set(id,{terms,card})
        for(const term of terms){
          if(!postings.has(term))postings.set(term,new Set())
          postings.get(term).add(id)
        }
        if(docs.size>512)remove(docs.keys().next().value)
      }
    }
    function search(text){
      if(!state.learning||!text||T.privateMessage(text))return []
      const scores=new Map()
      for(const term of tokenize(text)){
        const ids=postings.get(term)
        if(!ids)continue
        const weight=1+Math.log((1+docs.size)/(1+ids.size))
        for(const id of ids)scores.set(id,(scores.get(id)||0)+weight)
      }
      return [...scores].sort((a,b)=>b[1]-a[1]).slice(0,24).map(([id])=>docs.get(id).card)
    }
    return {add,search,values:()=>state.learning?[...docs.values()].map(r=>r.card):[],clear(){docs.clear();postings.clear()},get size(){return docs.size}}
  }
  function create({call,state,busy}){
    if(globalThis.testing&&!globalThis.nekoTestKnowledge)return null
    const documents=new Map(),recent=liveIndex(state)
    const request=async data=>{
      if(busy?.())return {}
      try{return JSON.parse(await call('knowledge',JSON.stringify(data)))||{}}catch{return {}}
    }
    async function learn(rows,live=()=>true,reference=false){
      const accept=reference?row=>row?.title&&NekoPlatforms.safe(row)&&!T.upcoming(row):eligible
      const unique=[...new Set(rows.filter(accept).map(r=>r.title).filter(s=>s.length<=160&&!T.privateMessage(s)&&!documents.has(s)))]
      for(let i=0;i<Math.min(288,unique.length)&&live()&&!busy?.();i+=96){
        const names=unique.slice(i,i+96)
        const data=await request({op:'lookup',names})
        if(!live()||!Array.isArray(data.items))return
        for(const name of names)documents.set(name,null)
        for(const doc of data.items){
          const name=names[doc.at]
          if(name&&key(name)===key(doc.title))documents.set(name,doc)
        }
        while(documents.size>1200)documents.delete(documents.keys().next().value)
      }
    }
    async function metadata(rows,live){
      await learn(rows,live,true)
      return rows.map(x=>merge(x,documents.get(x.title),true))
    }
    function decorate(item){
      const doc=documents.get(item.title)
      return doc?merge(item,doc):item
    }
    function valid(doc){
      return doc?.title&&doc.title.length<=100&&doc.year>=1900&&doc.year<=new Date().getFullYear()&&
        !T.privateMessage(doc.title)&&!/[<>@/\\#=?]/.test(doc.title)&&NekoPlatforms.safe(doc)
    }
    async function find(text,plan,home,live){
      const reference=plan.intent==='similar'&&plan.query===text
      const literal=plan.intent==='search'||reference
      if(plan.impossible||!text||!live()||T.privateMessage(text)||busy?.())return []
      // La referencia puede ser una serie aunque se pidan películas parecidas.
      const format=reference?'any':plan.format||'any',minutes=reference?0:plan.minutes||0
      const alternatives=!literal&&(plan.anyGenre&&list(plan.genres).length>1?plan.genres:
        !plan.allThemes&&list(plan.themes).length>1?plan.themes:
        list(plan.sports).length>1?plan.sports:null)
      const cues=alternatives?alternatives.slice(0,4).filter(s=>T.genres.includes(s)||T.themes.includes(s)||T.sports.includes(s)):[text]
      const batches=[]
      for(const cue of cues){
        const answer=await request({op:literal?'titles':'search',text:cue,format,minutes,semantic:!literal&&state.assistantAI})
        if(!live()||busy?.())return []
        batches.push(list(answer.items))
      }
      const seen=new Set(),references=[]
      // Intercalar las alternativas permite que cada una llegue a la verificación de disponibilidad.
      const max=Math.min(32,Math.max(0,...batches.map(group=>group.length)))
      for(let i=0;i<max;i++)for(const group of batches){
        const doc=group[i]
        if(!valid(doc)||literal&&!doc.exact)continue
        if(format!=='any'&&format!==T.format(doc))continue
        if(minutes&&doc.minutes>minutes)continue
        if(!literal&&!T.matches({...doc,indexTerms:doc.terms,runtime:doc.minutes},plan,state))continue
        const id=key(doc.title)+'|'+doc.year+'|'+doc.type
        if(!id||seen.has(id))continue
        seen.add(id)
        const synonyms=[...list(doc.aliases)]
        if(literal&&!synonyms.includes(text))synonyms.push(text)
        references.push({...doc,synonyms,position:references.length+1})
      }
      if(!references.length)return []
      function annotate(row,doc){
        const result=merge(row,doc)
        if(result===row)return
        if(literal)result.synonyms=[...new Set([...list(row.synonyms),text])]
        result.indexTerms=doc.terms
        result.indexFocus=doc.focus
        result.indexRank=doc.position
        result.indexType=literal?'alias':doc.semantic?'semantic':'topics'
        return result
      }
      const known=home.filter(eligible)
      const local=known.map(row=>{
        const doc=NekoPlatforms.match(row,references)
        if(doc&&row.year&&doc.year===Number(row.year))return annotate(row,doc)
      }).filter(Boolean)
      if(local.length>=4||literal&&local.length)return local
      // Nunca crear una ficha a partir de un resultado vectorial. Se comprueba título, ficha y episodios.
      const targets=references.filter(doc=>!local.some(r=>r.indexRank===doc.position)&&
        (literal||![...state.dislikes,...state.likes,...(state.learning&&state.remember?state.history:[])]
          .some(r=>eligible(r)&&r.year&&Number(r.year)===doc.year&&NekoPlatforms.match(r,[doc]))))
      if(!targets.length||!live()||busy?.())return local
      let timer,expired=false
      const active=()=>!expired&&live()&&!busy?.()
      const stop=new Promise(resolve=>{timer=setTimeout(()=>{expired=true;resolve([])},literal?4200:4500)})
      try{
        const results=await Promise.race([stop,NekoPlatforms.inCatalog(targets.slice(0,3),[],literal?text:'',Catalog,active)])
        if(!live())return []
        for(const row of results){
          const {platformMatch:doc,...show}=row
          if(!doc||!show.year||Number(show.year)!==doc.year||!inScope(show,doc))continue
          const enriched=annotate(show,doc)
          if(enriched)local.push(enriched)
        }
      }catch{}finally{clearTimeout(timer);expired=true}
      return local
    }
    function suggest(text,format='any'){
      if(!state.assistantAI||!text||text.length>160||T.privateMessage(text))return Promise.resolve(null)
      return request({op:'suggest',text,format,semantic:true})
    }
    return {learn,metadata,decorate,find,suggest,motif,evident,reconcile,recent,status:()=>request({op:'status'})}
  }
  globalThis.NekoKnowledge=Object.freeze({create,merge,inScope,liveIndex})
})()
