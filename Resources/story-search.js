;(()=>{
  'use strict'
  // Términos desordenados. Cada palabra aporta una sola señal en cada obra.
  const token=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z]{2,}/g)||[]
  function stem(w){
    if(w.length<=3)return w
    const z=w.replace(/ies$/,'y').replace(/([^s])s$/,'$1').replace(/([sxzh])e$/,'$1')
    if(z.length<5)return z
    return z.replace(/(.{4})(?:er|or)$/,'$1').replace(/(.{3})(?:[ei]ng|ed)$/,'$1').replace(/(.)\1$/,'$1').replace(/e$/,'')
  }
  const common=new Set('of in if at to as by an on or so is be it he his up no go do me us we my tv re the and its than were with their from that she have her for one are who this his him another which even they about until anime title'.split(' '))
  const terms=s=>new Set(token(s).filter(w=>!common.has(w)).map(stem))
  let index,additional
  const key=name=>NekoPlatforms.name(name).key
  // Estas ediciones cuentan con identidades cruzadas y un espacio propio de ID.
  // La tabla de alias se abre aparte para evitar armar el índice de tramas al pedir un año.
  function supplement(){
    if(additional)return additional
    const rows=[],byName=new Map()
    for(const row of globalThis.NekoStorySupplement?.()||[]){
      if(!row||!Number.isSafeInteger(row.idMal)||row.idMal<=0||row.id!==1000000+row.idMal||
          !Number.isInteger(row.sources)||row.sources<2||!Number.isInteger(row.year)||row.year<1901||row.year>new Date().getFullYear()||
          !['series','movie'].includes(row.kind)||NekoTaste.format(row)!==row.kind||!NekoPlatforms.safe(row)||
          typeof row.title!=='string'||NekoTaste.privateMessage(row.title)||!Array.isArray(row.tags)||typeof row.words!=='string')continue
      rows.push(row)
      for(const k of new Set([row.title,...(row.aliases||[])].map(key))){
        if(!k||k.length<2)continue
        if(!byName.has(k))byName.set(k,[])
        byName.get(k).push(row)
      }
    }
    return additional={rows,byName}
  }
  function withEditions(base,name,format='any'){
    const primary=Array.isArray(base)?base:[]
    const verified=primary.filter(d=>d.sources>=2&&(d.anilist||d.idMal))
    if(!name||verified.some(d=>d.exact))return primary
    const requested=key(name)
    const candidates=supplement().byName.get(requested)||[]
    // Un alias del suplemento solo completa una búsqueda sin resolver. Cuando
    // el índice ya verificó un alias, únicamente gana un título principal.
    const found=candidates.filter(d=>(!format||format==='any'||format===d.kind)&&
      (!verified.length||key(d.title)===requested)&&
      !primary.some(p=>p.idMal&&p.idMal===d.idMal||p.anilist&&p.anilist===d.anilist))
    if(!found.length)return primary
    return [...found.map(({words,tags,members,...d})=>({...d,exact:key(d.title)===requested,
      totalMinutes:d.minutes&&d.episodes?d.minutes*d.episodes:0})),...primary]
  }
  function build(){
    const docs=new Map(),postings=new Map()
    const add=(id,word)=>{
      if(!postings.has(word))postings.set(word,[])
      postings.get(word).push(id)
    }
    const prior=new Map(globalThis.NekoStoryPrior?.()||[])
    const raw=new Map(globalThis.NekoStoryTerms?.()||[])
    const entries=Array.from(globalThis.NekoStoryTags?.()||[])
    for(const extra of supplement().rows){
      const {id,title,year,kind,tags,members,words}=extra
      entries.push([id,title,year,kind,tags])
      if(members)prior.set(id,members)
      raw.set(id,words)
    }
    for(const [id,title,year,kind,tags] of entries){
      const plot=terms(raw.get(id)||''),labels=terms(tags.join(' '))
      const words=new Set([...labels,...plot])
      const doc={id,title,year,kind,tags,words:[...plot],length:words.size,members:prior.get(id)}
      docs.set(id,doc)
      for(const word of words)add(id,word)
    }
    for(const row of docs.values())row.words.sort((a,b)=>postings.get(a).length-postings.get(b).length)
    return {docs,postings}
  }
  function search(query,format,year){
    if(!query?.plot||typeof query.plot!=='string'||typeof query.keywords!=='string'||query.plot.length>1200||query.keywords.length>600||
        /[@<>]|https?:|www[.]|\b(?:sk-|sess-)[\w-]{12,}|bearer\s+\S+|(?:api|secret|private)[_ -]?key\s*[=:]|(?:\d[\s.-]*){7}/i.test(query.plot+' '+query.keywords))return []
    const {docs,postings}=index??=build()
    const primary=terms(query.plot),expanded=terms(query.keywords||'')
    const matches=new Map()
    for(const word of new Set([...primary,...expanded])){
      const ids=postings.get(word)
      if(!ids?.length||ids.length>docs.size*.16)continue
      const idf=Math.log((docs.size+.5)/(ids.length+.5))
      const weight=idf*(primary.has(word)?1:.65)*(expanded.has(word)?1.24:1)
      for(const id of ids){
        const doc=docs.get(id)
        if(year&&year!==doc.year||format!=='any'&&doc.kind!==format)continue
        if(!matches.has(id))matches.set(id,{id,doc,total:0,count:0,words:[]})
        const hit=matches.get(id)
        hit.words.push(word)
        hit.count++
        hit.total+=weight*(doc.words.includes(word)?1:.76)
      }
    }
    // Una palabra compuesta solo aporta apoyo a una obra que ya tiene
    // coincidencias directas. Nunca introduce un candidato por sí misma.
    const compound=[...primary].filter(w=>expanded.has(w)&&w.length>=3)
    for(const hit of matches.values()){
      if(hit.count<2)continue
      for(const word of compound)if(!hit.words.includes(word)&&
        hit.doc.words.some(t=>t.length>=word.length+3&&(t.startsWith(word)||t.endsWith(word)))) {
        const df=postings.get(word)?.length||0
        hit.total+=.65*Math.min(6,Math.log((docs.size+1)/(df+1)))
      }
    }
    return [...matches.values()].map(h=>({...h,weight:h.total/(.88+.12*h.doc.length/48)}))
      .sort((a,b)=>b.weight-a.weight||b.count-a.count||a.id-b.id).slice(0,32)
  }
  globalThis.NekoStorySearch=Object.freeze({search,withEditions,doc:id=>(index??=build()).docs.get(id)})
})()
