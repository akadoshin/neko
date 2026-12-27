;(()=>{
  'use strict'
  let index
  const fold=s=>s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()
  function open(){
    if(index)return index
    if(typeof globalThis.NekoClueData!=='function')return
    const [docs,raw]=globalThis.NekoClueData()
    const facets=raw.map(([label,pattern,ids])=>{
      const literal=pattern.replace(/\([^()]*\)/g,'#').split('|').filter(w=>/^[a-z]{6,}s?\??$/.test(w))
        .flatMap(w=>w.endsWith('s?')?[w.slice(0,-2),w.slice(0,-1)]:[w])
      const idf=Math.log((docs.length+1)/(1+ids.length))
      return {label:label.replace(/\*$/,''),rare:label.endsWith('*'),ids,literal,
        weight:Math.min(5,Math.max(1,(idf-.9)*.82)),test:new RegExp('\\b(?:'+pattern+')\\b','g')}
    })
    return index={docs,facets}
  }
  // Distancia de una inserción, pérdida, sustitución o transposición adyacente.
  function near(a,b){
    if(Math.abs(a.length-b.length)>1)return false
    let i=0
    while(i<a.length&&a[i]===b[i])i++
    if(a.length>b.length)return a.slice(i+1)===b.slice(i)
    if(a.length<b.length)return b.slice(i+1)===a.slice(i)
    return a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&b[i]===a[i+1]&&a.slice(i+2)===b.slice(i+2)
  }
  // El mismo alcance de negación se aplica a etiquetas y palabras de trama.
  // «No recuerdo» no elimina la pista que viene después de «recuerdo».
  const exclusion=/(?:^| )(?:sin|excepto|menos|no(?: era| eran| son| es| hay| tiene)?|not|without) (?:un |una |los |las |el |la |the |a |an )?$/
  const excluded=(q,i)=>exclusion.test(q.slice(0,i))
  function detect(q,facets){
    const matches=[],used=new Set()
    for(const f of facets){
      for(const hit of q.matchAll(f.test)){
        const i=hit.index
        hit[0].split(' ').forEach(word=>used.add(word))
        if(excluded(q,i))continue
        const end=i+hit[0].length
        if(matches.some(m=>m.start<=i&&m.end>=end))continue
        matches.push({f,start:i,end,weight:f.weight})
        break
      }
    }
    for(const token of q.matchAll(/[a-z0-9]+/g)){
      const w=token[0]
      if(w.length<6||w.length>23||used.has(w)||excluded(q,token.index))continue
      used.add(w)
      const possible=facets.filter(f=>f.literal.some(t=>near(w,t)))
      if(possible.length!==1||matches.some(m=>m.f===possible[0]))continue
      const f=possible[0]
      matches.push({f,weight:f.weight*.87})
    }
    return matches.filter(a=>!matches.some(b=>a!==b&&a.start>=b.start&&a.end<=b.end)).slice(0,14)
  }
  function rank(text,format='any',year=0,wanted=0){
    if(typeof text!=='string'||!text.trim()||text.length>1000||globalThis.NekoTaste?.privateMessage(text)||
       /@|https?:|www\.|\bsk-[\w-]+|\d{7,}/i.test(text))return []
    const store=open()
    if(!store)return []
    const {docs,facets}=store
    const q=fold(text).replace(/\bte suena\b/g,' '),hits=detect(q,facets)
    const scores=new Map()
    const total=hits.reduce((sum,h)=>sum+h.weight,0)
    for(const {f,weight} of hits){
      for(const code of f.ids){
        const i=code>>2
        const [id,title,y,movie,quality]=docs[i]
        if(wanted&&id!==wanted||year&&+year!==y||format==='movie'&&!movie||format==='series'&&movie)continue
        const row=scores.get(i)||{id,title,year:y,labels:[],score:0,prior:quality,rare:false}
        row.labels.push(f.label)
        row.score+=weight+Math.min(.38,.185*(code&3))
        if(f.rare&&weight===f.weight)row.rare=true
        scores.set(i,row)
      }
    }
    const found=[]
    for(const {id,title,year,labels,score,prior,rare} of scores.values()){
      const strong=(rare&&labels.length>=2||score>=5.6&&labels.length>=2)&&score>=.78*total
      const literal=labels.length>=2?fold(title).split(' ').filter(t=>t.length>1):[]
      const direct=literal.length>1&&literal.some((t,i)=>i&&t.length+literal[i-1].length>6&&(' '+q+' ').includes(' '+literal[i-1]+' '+t+' '))
      const value=score+.45*(labels.length-1)+Math.min(.92,prior/1000)+(direct ? .9 : 0)
      found.push({id,title,year,labels,score:Math.round(value*100)/100,strong})
    }
    return found.sort((a,b)=>b.score-a.score||a.id-b.id)
  }
  // El cruce con las sinopsis reutiliza una sola detección, incluso cuando
  // una obra no entra entre los diez primeros resultados por etiquetas.
  function select(text,format,year,ids=[]){
    const wanted=new Set(ids)
    return rank(text,format,year).filter((row,i)=>i<10||wanted.has(row.id))
  }
  globalThis.NekoClues=Object.freeze({
    select,excluded,
    search:(text,format,year)=>rank(text,format,year).slice(0,10),
    match:(text,id)=>Number.isInteger(+id)&&+id>0?rank(text,'any',0,+id)[0]:undefined
  })
})()
