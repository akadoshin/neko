;(()=>{
  'use strict'
  const array=value=>Array.isArray(value)?value:[]
  const clean=value=>typeof value==='string'?value.trim().slice(0,240):''
  const key=row=>(row.source||'jk')+':'+row.slug
  const usable=row=>row&&row.slug&&clean(row.title)&&!row.hidden&&row.source!=='official'&&row.source!=='index'
  const safe=row=>globalThis.NekoPlatforms?.safe(row)??(!['ht','hl'].includes(row.source)&&!row.isAdult&&!row.adult)
  const fold=s=>clean(s).normalize('NFKC').toLowerCase()
    .replace(/[\u3041-\u3096]/g,c=>String.fromCharCode(c.charCodeAt(0)+96))
    .replace(/ō/g,'ou').replace(/ū/g,'uu').normalize('NFD').replace(/([a-z])\p{M}+/gu,'$1').normalize('NFC')
    .replace(/×/g,'x').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
    .replace(/\b(\d+)(?:st|nd|rd|th|a|da|ra|ta)? (?:season|temporada)\b/g,'$1')
    .replace(/\b(?:temporada|season|t|s) ?(\d+)\b/g,'$1')
  const compact=s=>s.replaceAll(' ','')
  const romaji=s=>s.replace(/ou|oo/g,'o').replace(/uu/g,'u')
  const format=s=>({tv:'series',serie:'series',series:'series',anime:'series',tvanime:'series',tvshort:'series',movie:'movie',pelicula:'movie',film:'movie',especial:'special',special:'special',tvspecial:'special',ova:'ova',ona:'ona'})[compact(fold(s))]
  const aliases=r=>[r.title,r.originalTitle,...array(r.aliases),...array(r.synonyms)]
  // Prefiltro necesario, nunca suficiente. Un bit por clase de carácter conserva
  // las transposiciones, el romaji y los candidatos con una o dos ediciones.
  function mask(text){
    let bits=0
    for(let i=0;i<text.length;i++)bits|=1<<(text.charCodeAt(i)&31)
    return bits
  }
  function entry(item){
    const names=[],unique=new Set()
    for(const title of aliases(item)){
      if(!title||typeof title!=='string'||/^(?:n\/a|none|null|unknown)$/i.test(title.trim())&&title!==item.title)continue
      const words=fold(title),text=compact(words)
      if(!text||unique.has(text))continue
      unique.add(text)
      names.push({text,words,label:title,roman:romaji(text),bits:mask(text)})
    }
    const studio=fold(item.studio)
    const sequel=/\b(?:\d+(?:nd|rd|th) season|(?:season|part|cour|temporada) [2-9]\d*|final season)\b/i.test(item.title)
    const bits=names.reduce((bits,n)=>bits|n.bits,mask(studio))
    return {item,names,bits,studio,studioKey:compact(studio),kind:format(item.format||item.type),public:safe(item),sequel}
  }

  // El servidor aporta referencias entre ediciones y nombres, jamás URLs ni
  // fichas ejecutables. Solo se enlazan las entradas presentes en este cliente.
  let graphRows=new Map(),graphBuild=''
  const graph=Object.freeze({
    get build(){return graphBuild},
    install(value,rows){
      if(value?.version!==1||!/^[a-f0-9]{16}$/.test(value.build)||!Array.isArray(value.rows)||
         !value.rows.length||value.rows.length>8000||!Array.isArray(rows))return false
      const directory=new Map(rows.filter(r=>usable(r)&&r.source==='jk'&&safe(r)).map(r=>[r.slug,r]))
      const table=new Map(),seen=new Set(),source=value.rows
      for(const row of source){
        if(!Array.isArray(row)||row.length!==5)return false
        const [slug,year,extras,links,semantic]=row
        if(typeof slug!=='string'||!/^[a-z0-9][a-z0-9._-]{0,155}$/.test(slug)||seen.has(slug)||
           !Number.isInteger(year)||year<1900||year>2100||!Array.isArray(extras)||extras.length>5||
           !Array.isArray(links)||links.length>8||links.length!==new Set(links).size||
           links.some(i=>!Number.isInteger(i)||i<0||i>=source.length||source[i]===row)||
           !Number.isInteger(semantic)||semantic<0||semantic>links.length)return false
        seen.add(slug)
        const item=directory.get(slug)
        if(!item||+item.year!==year)continue
        const names=extras.filter(a=>typeof a==='string'&&a.length<=160&&
          !/[\p{Cc}\p{Cf}<>@\\]|https?:|www\.|\b(?:hentai|nsfw|porno?|xxx)\b/iu.test(a)&&
          !globalThis.NekoTaste?.privateMessage(a))
        table.set(slug,{item,links,extras:names})
      }
      if(!table.size)return false
      for(const record of table.values()){
        record.links=record.links.map(i=>table.get(source[i][0])?.item).filter(Boolean)
      }
      graphRows=table
      graphBuild=value.build
      return true
    },
    related(item){
      if(!item||!safe(item)||(item.source||'jk')!=='jk')return []
      const info=graphRows.get(item.slug)
      if(!info||item.year&&+info.item.year!==+item.year)return []
      const kind=format(item.format||item.type)
      if(kind&&kind!==format(info.item.type))return []
      return info.links.slice()
    }
  })

  // Distancia acotada al prefijo. El intercambio de dos letras contiguas cuesta una edición.
  function near(a,b,room,i=0,j=0){
    while(i<a.length&&a[i]===b[j]){i++;j++}
    if(i===a.length)return true
    if(!room)return false
    if(j===b.length)return a.length-i<=room
    return a[i+1]===b[j]&&a[i]===b[j+1]&&near(a,b,room-1,i+2,j+2)||
      near(a,b,room-1,i+1,j+1)||near(a,b,room-1,i+1,j)||near(a,b,room-1,i,j+1)
  }
  function fits(record,q){
    let absent=q.required&~record.bits
    if(absent&&q.edits)absent&=absent-1
    if(absent&&q.edits>1)absent&=absent-1
    return !absent
  }
  function lexical(record,q){
    let best=0,match='',label=''
    const {term,words,roman,parts,edits}=q,n=term.length
    for(let i=0;i<record.names.length;i++){
      const name=record.names[i]
      if(!fits(name,q))continue
      const x=name.text
      const offset=x.indexOf(term)
      const alias=i!==0
      let strength=0,kind=alias?'alias':'contains'
      if(offset===0){
        strength=x.length===n?(alias?116:120):(alias?99:105)+5*n/x.length
        if(!alias)kind=x.length===n?'exact':'prefix'
      }else if(n>=3&&name.roman.startsWith(roman)){
        strength=(name.roman===roman?112:98)-(alias?2:0)
        if(!alias)kind='prefix'
      }else if(n>=2&&name.words.includes(' '+words)){
        strength=(alias?87:93)+4*n/x.length
      }else if(n>=3&&offset>0){
        strength=(alias?72:77)+4*n/x.length
      }else if(parts&&x.length>=n&&parts.every(p=>name.words.startsWith(p)||name.words.includes(' '+p))){
        strength=(alias?80:84)+4*n/x.length
      }else if(best<66&&edits&&x.length>=n-edits&&
        (x.length<=2*n||name.words[n]===' '||name.words[n-1]===' '||name.words[n+1]===' ')&&
        (x[0]===term[0]||x[1]===term[0]||x[0]===term[1]||x.length===n)&&near(term,x,edits)){
        kind='typo'
        strength=53+(alias?0:1)+(n===x.length?12:8*Math.min(n,x.length)/Math.max(n,x.length))
      }
      if(strength>best){
        best=strength;match=kind;label=name.label
        if(best===120)break
      }
    }
    if(n>=3&&best<70&&record.studioKey.includes(term)){
      best=record.studioKey===term?70:67
      match='studio';label=record.item.studio
    }
    if(match==='alias'&&record.names[0]?.text.includes(term))best+=2
    if((match==='alias'||match==='prefix')&&record.sequel&&!q.number)best-=1
    return best>0?{item:record.item,match,label:label===record.item.title?'':label,score:best}:null
  }

  // Las señales personales solo desempatan. Se reconstruyen al consultar el perfil activo.
  function affinity(state={}){
    const weights=new Map(),genres=new Set(array(state.genres)),avoid=new Set(array(state.avoidGenres))
    function weigh(rows,weight){
      for(const item of array(rows))if(usable(item)&&safe(item))weights.set(key(item),weight)
    }
    if(state.learning!==false){
      if(state.remember!==false)weigh(state.history,.6)
      weigh(state.saved,1)
    }
    weigh(state.likes,1.5)
    weigh(state.dislikes,-2)
    return ({item,public:allowed})=>{
      if(!allowed)return 0
      let score=weights.get(key(item))||0
      if(array(item.genres).some(g=>genres.has(g)))score+=.25
      if(array(item.genres).some(g=>avoid.has(g)))score-=.5
      return score+Math.min(10,Number(item.reception?.score)||0)/20
    }
  }
  function finish(candidates,limit){
    const count=Math.max(0,Math.min(40,Math.floor(limit)||0))
    if(!count)return []
    const sorted=[...candidates.values()]
    const short=sorted.slice(0,count*4)
    if(!globalThis.Catalog?.merge||short.every(x=>x.item.source==='jk'))return short.slice(0,count)
    return Catalog.merge([short.map(x=>x.item)],false,false).slice(0,count).map(item=>({...candidates.get(key(item)),item}))
  }
  function create(indexRows){
    const base=new Map(),plots=new Map(),editions=new Set()
    for(const row of array(indexRows))if(usable(row)){
      const record=entry(row)
      base.set(key(row),record)
      editions.add([record.names[0]?.text,row.year,record.kind].join(':'))
    }
    for(const [id,title,year,kind,slug] of globalThis.NekoPlotWords?.()||[]){
      if(!Number.isInteger(id)||!title||!/^[a-z0-9][a-z0-9._-]*$/i.test(slug)||!year)continue
      const route='jk:'+slug,name=compact(fold(title))
      if(!base.has(route)){
        // El catálogo nuevo prevalece cuando una ruta de la instantánea antigua cambió.
        const edition=[name,year,kind].join(':')
        if(editions.has(edition))continue
        editions.add(edition)
        const type=kind==='movie'?'Película':'Serie'
        base.set(route,entry({source:'jk',slug,title,year:String(year),type}))
      }
      const record=base.get(route)
      if(record.public&&Number(record.item.year)===year&&record.kind===kind&&record.names.some(n=>n.text===name))plots.set(id,{record,name})
    }
    let revision='',expanded=null
    function records(state){
      if(!graphBuild||!state?.ratingsOnline||!state.assistantAI)return base
      if(revision!==graphBuild){
        expanded=new Map(base)
        for(const {item,extras} of graphRows.values()){
          if(!extras.length)continue
          const id=key(item),prior=base.get(id)
          if(!prior?.public||prior.item.title!==item.title||+prior.item.year!==+item.year)continue
          const extra=entry({title:item.title,aliases:extras})
          expanded.set(id,{...prior,names:prior.names.concat(extra.names.slice(1)),bits:prior.bits|extra.bits})
        }
        revision=graphBuild
      }
      return expanded
    }
    function current(live,source=base){
      const records=new Map()
      for(const row of array(live)){
        if(!usable(row)||records.has(key(row)))continue
        const prior=source.get(key(row))
        if(!prior){records.set(key(row),entry(row));continue}
        const old=prior.item
        const kind=format(row.format||row.type)
        if((old.year&&row.year&&Number(old.year)!==Number(row.year))||(kind&&prior.kind&&kind!==prior.kind)){
          records.set(key(row),entry(row))
          continue
        }
        const item={...old,...row}
        for(const field of ['year','studio','type','genres','aliases','reception','total','runtime'])if(!item[field]||Array.isArray(item[field])&&!item[field].length)item[field]=old[field]
        const extra=old.studio!==item.studio||kind&&!prior.kind||old.title!==row.title||row.originalTitle||row.synonyms?.length||row.aliases?.length&&row.aliases!==old.aliases
        records.set(key(row),extra?entry({...item,aliases:[...prior.names.slice(1).map(n=>n.label),...array(item.aliases),old.title]}):{...prior,item,public:safe(item)})
      }
      return records
    }
    function suggest(text,context={},limit=8){
      const raw=clean(text)
      if(!raw||globalThis.NekoTaste?.privateMessage(raw)||/[@\\]|:\/{2}|^www\.|\b[\w-]+\.(?:net|com|tv|org)\b/i.test(raw))return []
      const words=fold(raw),term=compact(words)
      if(!term)return []
      const terms=words.split(' ')
      const parts=terms.length>=2&&terms.length<=5&&terms.every(p=>p.length>=2)?terms:null
      const edits=term.length>=4&&term.length<=40&&/^[a-z]+$/.test(term)?(term.length>9?2:1):0
      const q={words,term,roman:romaji(term),parts,edits,number:/\d/.test(term)}
      const dated=words.match(/^(.+) ((?:19|20)\d{2})$/)
      const stem=dated&&compact(dated[1])
      const source=records(context.state)
      const bias=affinity(context.state),live=current(context.live,source)
      q.required=mask(stem?romaji(stem):q.roman)
      const results=[]
      const visit=record=>{
        if(!fits(record,q))return
        let hit=lexical(record,q)
        if(dated){
          if(String(record.item.year)===dated[2]){
            const alt=lexical(record,{words:dated[1],term:stem,roman:romaji(stem),edits:0})
            if(alt&&(!hit||alt.score>hit.score))hit=alt
          }else if(hit&&!record.names[0]?.text.includes(dated[2]))return
        }
        if(!hit||!record.public&&(term.length<3||['typo','studio'].includes(hit.match))||context.accept&&!context.accept(hit.item))return
        hit.score+=bias(record)
        results.push(hit)
      }
      for(const [id,record] of source)visit(live.get(id)||record)
      for(const [id,record] of live)if(!base.has(id))visit(record)
      results.sort((a,b)=>b.score-a.score)
      const threshold=results[0]?.score>=111?90:results[0]?.score>=70?66:results[0]?.score>=64?62:0
      const head=new Map()
      for(const hit of results){
        if(hit.score<threshold)break
        head.set(key(hit.item),hit)
        if(head.size>=Math.max(1,limit)*4)break
      }
      return finish(head,limit)
    }

    // Una idea semántica solo se puede abrir con una edición verificable del catálogo.
    let lookup
    function index(map,record){
      if(!record.public)return
      for(const {text} of record.names){
        if(!map.has(text))map.set(text,[])
        map.get(text).push(record)
      }
    }
    function resolve(docs,context={},limit=6){
      if(!array(docs).length)return []
      if(!lookup){
        lookup=new Map()
        for(const record of base.values())index(lookup,record)
      }
      const live=current(context.live),links=new Map()
      for(const record of live.values())index(links,record)
      const found=new Map()
      for(const doc of docs){
        if(!clean(doc?.title)||!safe(doc)||!Number(doc.year))continue
        const primary=compact(fold(doc.title)),kind=format(doc.type||doc.format)
        if(!primary||!kind)continue
        const plot=plots.get(Number(doc.id)),hits=new Map()
        const consider=(record,strength)=>{
          const id=key(record.item)
          if(live.has(id))record=live.get(id)
          if(!record.public||Number(record.item.year)!==Number(doc.year)||record.kind!==kind) return
          if(context.accept&&!context.accept(record.item))return
          const old=hits.get(id)
          if(!old||strength>old.strength)hits.set(id,{record,strength})
        }
        if(plot?.name===primary)consider(plot.record,10)
        for(const name of aliases(doc)){
          const term=compact(fold(name))
          if(!term||term!==primary&&term.length<3)continue
          for(const map of [links,lookup]){
            for(const record of map.get(term)||[]){
              const main=record.names[0]?.text===term
              if(main&&term===primary)consider(record,8)
              else if(main||term===primary&&term.length>=3)consider(record,6)
            }
          }
        }
        const ranked=[...hits.values()].sort((a,b)=>b.strength-a.strength)
        if(!ranked.length)continue
        const best=ranked[0],item=best.record.item
        if(ranked.some(other=>other!==best&&other.strength===best.strength&&!globalThis.Catalog?.matches(item,other.record.item)))continue
        const id=key(item)
        if(!found.has(id))found.set(id,{item,match:'semantic',label:item.title===doc.title?'':doc.title,score:Number(doc.score)||0})
      }
      return finish(found,limit)
    }
    return {suggest,resolve,prime:state=>{records(state)}}
  }
  globalThis.NekoTypeahead=Object.freeze({create,graph})
})()
