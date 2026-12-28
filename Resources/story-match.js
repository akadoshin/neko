;(()=>{
  'use strict'
  // Fuse ranks instead of summing cosines, lexical weights, and model outputs.
  // Each source gets one vote per edition.
  const list=x=>Array.isArray(x)?x:[]
  const key=s=>NekoPlatforms.name(s).key
  const normalizedTitle=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  const parent=(part,base)=>{
    const a=normalizedTitle(part.title),b=normalizedTitle(base.title)
    return b.length>=5&&part.year>base.year&&a.startsWith(b+' ')&&
      /^(?:0?[2-9]|ii|iii|iv|season|[2-9](?:nd|rd|th)|part|movie|final|cour|x2)\b/.test(a.slice(b.length+1))
  }
  const facets=id=>globalThis.NekoStorySearch?.doc(id)
  const valid=s=>typeof s==='string'&&s.length<=1000&&!!s.trim()&&!NekoTaste.privateMessage(s)&&!/[<>@]|www[.]|https?:/i.test(s)
  async function expand(text,format,year,call,live){
    if(!live()||!valid(text)||!globalThis.NekoStorySearch)return []
    try{
      const data=JSON.parse(await call('companion',JSON.stringify({mode:'expandPlot',message:text,options:[],genres:[],tastes:[],previous:''})))
      if(!live())return []
      if(data.status==='declined')return null
      return NekoStorySearch.search(data,format,year)
    }catch{return []}
  }
  // A weak lexical match may become a candidate if both local sentence
  // indexes support the same edition and the runner-up is clearly behind.
  async function semanticLead(text,format,call,live){
    if(!call||!live()||!valid(text))return
    try{
      const raw=await call('knowledge',JSON.stringify({op:'suggest',text,format,semantic:true}))
      if(!live())return
      const [first,second]=list(JSON.parse(raw).items)
      if(!first?.semantic||!['words','spanish','multilingual'].every(s=>list(first.signals).includes(s)))return
      if(!Number.isFinite(first.score)||second&&!(first.score>=1.15*second.score))return
      return first
    }catch{return}
  }
  async function neighbors(text,call,live){
    if(!live()||!valid(text))return []
    try{
      const r=JSON.parse(await call('knowledge',JSON.stringify({op:'plots',text})))
      const top=rows=>list(rows).filter(x=>Number.isSafeInteger(x?.id)&&x.id>0&&Number.isFinite(x.score)&&x.score>0).slice(0,48)
      return live()?{spanish:top(r.neighbors),cross:top(r.multilingual)}:[]
    }catch{return []}
  }
  function shortlist({hits,suggestions,dense,docs,year,format,english=[],cross=[],text=''}){
    const table=new Map()
    const add=(id,source,i)=>{
      const doc=docs.get(id)||facets(id)
      if(!doc||year&&doc.year!==year||format!=='any'&&doc.kind!==format)return
      let entry=table.get(id)
      if(!entry){
        entry={doc,hit:hits.find(h=>h.id===id),score:0}
        table.set(id,entry)
      }
      if(entry[source])return
      entry[source]=i+1
      const weight=source==='english'?Math.min(2.5,english[i].weight/11):source==='terms'?Math.min(1.8,hits[i].value/10):
        source==='cross'?1.35:source==='semantic'?0.95:1
      entry.score+=weight/(8+i)
      if(source==='english')entry.translation=english[i]
    }
    hits.slice(0,14).forEach((h,i)=>add(h.id,'terms',i))
    suggestions.forEach((batch,i)=>batch.forEach(d=>add(d.id,'proposal',i)))
    dense.forEach((d,i)=>add(d.id,'semantic',i))
    english.forEach((h,i)=>add(h.id,'english',i))
    cross.forEach((h,i)=>add(h.id,'cross',i))
    const normalized=text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    const parts=/\b(?:season|temporada|parte|secuela|cour)\b/.test(normalized)
    const decade=normalized.match(/\b(?:anos |los |de )((?:19|20)?\d0)(?:s|\b)/)
    const decadeText=normalized.match(/\b(sesent|setent|ochent|novent)(?:as?|er[ao]s?)\b/)
    const vintage=decade?+decade[1]:decadeText?1960+10*['sesent','setent','ochent','novent'].indexOf(decadeText[1]):0
    for(const entry of table.values()){
      const {doc}=entry
      const members=facets(doc.id)?.members
      // Audience size only breaks ties. Never draw a candidate from this column.
      if(members)entry.score*=Math.max(.46,Math.min(1.31,1+.22*Math.log10(members/70000)))
      const spinoff=/\b(?:season|part [2-9]|cour|final|returns|[2-9](?:nd|rd|th)|movie|ii|iii|iv|x2)\b| 0?[2-9]$|!!x2/i.test(doc.title)
      if(!year&&!parts&&spinoff)entry.score*=.71
      if(!year&&format==='any'&&doc.kind==='movie')entry.score*=.89
      const distance=vintage>=1000?doc.year-vintage:doc.year%100-vintage
      if(vintage&&!year&&(distance<0||distance>=10))entry.score*=.35
      entry.agreement=entry.proposal===1&&(entry.semantic<=4||entry.cross<=4||entry.english<=6)
      entry.sources=[entry.terms,entry.semantic,entry.cross,entry.english,entry.proposal].filter(Boolean).length
    }
    const ordered=[...table.values()].sort((a,b)=>b.score-a.score||a.doc.id-b.doc.id)
    // Keep a variety of sources when the first group shares only one word.
    const chosen=new Set(ordered.slice(0,4))
    for(const field of ['english','proposal','cross','semantic','terms']){
      const first=ordered.filter(x=>x[field]).sort((a,b)=>a[field]-b[field])
      for(const x of first.slice(0,1))chosen.add(x)
    }
    if(!parts&&!year){
      for(const x of ordered.slice(0,3)){
        const base=ordered.find(b=>parent(x.doc,b.doc))
        if(base)chosen.add(base)
      }
    }
    for(const x of ordered)if(chosen.size<8)chosen.add(x)
    return [...chosen].slice(0,8)
  }
  function evidence({doc,translation}){
    const row=facets(doc.id)
    const tags=row&&row.year===doc.year&&key(doc.title)===key(row.title)?row.tags:[]
    const terms=tags.length?row.words:[]
    const words=[...new Set([...list(translation?.words),...terms.slice(0,14),...list(doc.words).slice(0,18)])]
    return [doc.title,doc.year,doc.kind,tags.slice(0,9).join(', '),words.join(' ')]
      .filter(Boolean).join(' · ').slice(0,480)
  }
  async function judge({text,short,call,live,routing}){
    if(!live()||!valid(text)||!Array.isArray(short)||!short.length||short.length>8||routing?.status!=='ok'||routing.intent!=='identify'||routing.guessStatus==='declined')return
    const evidenceRows=short.map(evidence)
    if(evidenceRows.some(s=>!s||/[<>@]|https?:|www[.]/i.test(s)))return
    try{
      const result=JSON.parse(await call('companion',JSON.stringify({
        mode:'verifyPlot',message:text,evidence:evidenceRows,options:[],genres:[],tastes:[],previous:''
      })))
      if(!live())return
      if(result.id==='none')return {uncertain:true}
      if(typeof result.id!=='string'||!/^[1-8]$/.test(result.id)||!short[+result.id-1])return
      const selected=short[+result.id-1]
      const line=typeof result.reason==='string'?result.reason.trim():''
      const safe=line.length>=15&&line.length<=250&&!NekoTaste.privateMessage(line)&&
          !/[\n<>{}@#*%]|https?:|www[.]|\d{2,}/i.test(line)
      return {selected,reason:safe?line:''}
    }catch{return undefined}
  }
  // A hypothesis without an entry, an isolated word, or catalog order alone
  // is insufficient. Each group must support the edition we return.
  function pick({short,verdict,lead,confident,year,text,size=0}){
    const best=short[0]
    if(!best)return
    const agreement=short.find(x=>x.agreement)
    const corroborated=x=>!!x&&(x.agreement||x.hit?.strong||
      x.translation?.count>=3&&x.translation.weight>=15||
      x.english===1&&x.translation?.count>=2&&x.translation.weight>=15&&x.score>=(short[1]?.score||0)*1.28||
      x.sources>=2&&(x.hit?.hits>=2||x.translation?.count>=2&&x.translation.weight>=8||
        !!x.proposal&&(x.semantic||x.cross)||x.cross<=3&&x.terms<=10))
    const strong=corroborated(best)&&(best.sources>=3||best.translation?.weight>=17&&!!best.cross||best.translation?.weight>=19||best.proposal===1||
      best.cross<=3||best.hit?.value>=13)
    const proposed=verdict?.selected
    const current=short.find(x=>x.doc.id===lead?.doc.id)
    const shared=short.find(x=>x.semantic<=6&&x.cross<=6&&x.doc.kind==='movie'&&/\b(?:peli|movie|film|película|pelicula)\b/i.test(text))
    const certain=short.find(x=>x.proposal===1&&x.hit?.hits&&(x.semantic||x.cross||x.english))
    let result=agreement||certain||shared
    const literal=short.find(x=>x.english===1&&x.translation.weight>=18&&x.translation.count>=3)
    const runner=short.find(x=>x.english===2)
    if(!result&&literal&&(!runner||literal.translation.weight-runner.translation.weight>=4)&&
      literal.score>=best.score*.77&&(!best.translation||best.translation.weight<15)&&(!strong||!best.terms||best.terms>5)&&!best.proposal)result=literal
    const multiple=short.find(x=>x.hit?.hits>=3&&x.semantic<=8&&x.score>=best.score*.65)
    if(!result&&multiple&&!best.translation&&(!best.hit||best.hit.hits<2))result=multiple
    if(!result&&strong)result=best
    if(!result&&corroborated(proposed))result=proposed
    if(!result&&best.cross===1&&best.english<=10)result=best
    if(!result&&corroborated(best)&&!verdict?.uncertain)result=best
    if(!result&&current&&(lead?.hit.strong||lead?.suggested&&lead?.hit.hits>=2))result=current
    if(confident&&lead.hit.strong&&!agreement&&!certain&&result?.doc.id!==lead.doc.id)result=current
    if(size>=6&&result&&result!==shared&&!result.proposal&&!result.hit?.strong&&!confident){
      // Ask for another clue when many details remain unverified. Thematic
      // similarity from one channel is particularly misleading in long descriptions.
      const literal=Math.max(result.hit?.hits||0,result.translation?.count||0)
      if(literal<2||result.sources<2&&literal/size<.4||
          !result.translation&&result.cross>4&&literal/size<=1/3&&result.semantic<=4)return
    }
    if(!result||year||/\b(?:temporada|season|secuela|parte|cour)\b/i.test(text))return result
    const original=short.find(x=>{
      return parent(result.doc,x.doc)&&
        (x.hit?.hits>=2||x.translation?.count>=2||x.proposal||x.cross<=5)
    })
    return original||result
  }
  async function describe({text,selection,call,live}){
    const doc=selection?.doc
    if(!live()||!valid(text)||!doc?.slug||!doc?.words?.length||!valid(doc.title))return ''
    try{
      const data=JSON.parse(await call('companion',JSON.stringify({
        mode:'describePlot',message:text,evidence:[doc.title,doc.words.join(' ').slice(0,650)],options:[],genres:[],tastes:[],previous:''
      })))
      if(!live()||!valid(data.reason)||data.reason.length>200||!/[.?!]$/.test(data.reason)||/[#{}*\d]/.test(data.reason))return ''
      return explanation(selection,data.reason,text)
    }catch{return ''}
  }
  function explanation(row,reason,text){
    if(!reason||row.sources<2)return ''
    const tokens=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z]{4,}/g)||[]
    const known=new Set(tokens([row.doc.title,...list(row.doc.words),...list(row.hit?.labels)].join(' ')))
    const clues=new Set(tokens(text))
    const supported=new Set(tokens(reason).filter(t=>known.has(t)))
    const newWords=[...supported].filter(t=>!clues.has(t))
    const unverified=tokens(reason).filter(t=>!known.has(t)&&!clues.has(t))
    if(supported.size<2||!newWords.length||new Set(unverified).size>5)return ''
    if(unverified.some(t=>t.length>=7&&!/^(?:recuerd[ao]s?|coincide|coinciden|parece|historia|personaje|protagonista)$/.test(t)))return ''
    if((reason.replace(/^[¿¡]?[a-záéíóúñ]+\s+/i,'').match(/\b[A-ZÁÉÍÓÚ][a-záéíóú]{3,}/g)||[]).some(n=>!known.has(tokens(n)[0])))return ''
    return reason
  }
  globalThis.NekoStories=Object.freeze({pick,describe,explanation,shortlist,neighbors,semanticLead,judge,expand})
})()
