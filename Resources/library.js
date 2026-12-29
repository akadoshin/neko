;(()=>{
  'use strict'
  const CR=globalThis.NekoCrunch
  const pathOK = item => item?.slug && /^[a-z0-9_.-]+$/i.test(item.slug) && /[a-z0-9]/i.test(item.slug)
  // Lists reference the edition already in My List. They never hold another
  // copy of a catalog row, its artwork or its playback URL.
  const limit=50,nameLimit=60
  const key=row=>(row.source||'jk')+':'+row.slug
  function normalize(name){
    if(typeof name!=='string')return ''
    const value=name.normalize('NFC').replace(/[\u00ad\u200b\u2060]/g,'')
      .replace(/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069\s]+/gu,' ').trim()
      .slice(0,nameLimit).replace(/[\ud800-\udbff]$/,'').trim()
    return /[^\p{Cf}\p{M}\s]/u.test(value)?value:''
  }
  const transferable=name=>!!name&&!/^neko1-/i.test(name)&&!globalThis.NekoTaste?.privateMessage?.(name)
  const uuid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/
  function newID(){
    if(globalThis.crypto.randomUUID)return globalThis.crypto.randomUUID()
    // WKWebView may not consider the local page a secure context.
    const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16))
    bytes[6]=(bytes[6]&15)|64
    bytes[8]=(bytes[8]&63)|128
    return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('')
  }
  function create(value){
    const name=normalize(value)
    return name?{id:newID(),name,keys:[]}:null
  }
  function restoreCollections(raw,saved,transfer=false){
    if(!Array.isArray(raw)||!raw.length)return []
    const allowed=new Set(saved.map(key)),seen=new Set(),result=[]
    for(const row of raw){
      if(typeof row?.id!=='string'||!uuid.test(row.id)||seen.has(row.id)||!Array.isArray(row.keys))continue
      const name=normalize(row.name)
      if(!name||transfer&&!transferable(name))continue
      const keys=[...new Set(row.keys.filter(k=>allowed.has(k)))]
      // An intentionally empty list can sync. A list containing only
      // private editions must not reveal its existence or name.
      if(transfer&&row.keys.length&&!keys.length)continue
      result.push({id:row.id,name,keys})
      seen.add(row.id)
      if(result.length===limit)break
    }
    return result
  }
  const collections=Object.freeze({limit,nameLimit,key,normalize,create,transferable,restore:restoreCollections})
  // Recent items retain the previous library format. Older items
  // share metadata per edition, with no limit on watched episodes.
  const recentCount=200
  function compact(rows){
    const titles=[],episodes=[],lookup=new Map()
    for(let i=recentCount;i<rows.length;i++){
      const {number,seconds,duration,completed,restart,dismissed,next,prev,seenAt,engaged,leftAt,following,...show}=rows[i]
      const key=JSON.stringify(show)
      if(!lookup.has(key)){lookup.set(key,titles.length);titles.push(show)}
      episodes.push([lookup.get(key),{number,seconds,duration,completed,restart,dismissed,next,prev,seenAt,engaged,leftAt,following}])
    }
    return {titles,episodes}
  }
  function restoreProgress(recent,archive){
    if(!Array.isArray(archive?.titles)||!Array.isArray(archive.episodes))return recent
    for(const pair of archive.episodes){
      if(!Array.isArray(pair)||pair.length!==2)continue
      const [id,episode]=pair
      if(!Number.isSafeInteger(id)||id<0||id>=archive.titles.length||!pathOK(archive.titles[id])||
         !episode||typeof episode!=='object'||Array.isArray(episode))continue
      const row={...archive.titles[id],...episode}
      if(pathOK(row))recent.push(row)
    }
    return recent
  }
  function restoreState(original={},jk={},hl={}) {
    const valid = rows => Array.isArray(rows)?rows.filter(pathOK):[]
    const combine = key =>{
      if(Array.isArray(original[key]))return valid(original[key])
      const a=valid(jk[key]), b=valid(hl[key]), merged=[]
      for(let i=0;i<Math.max(a.length,b.length);i++){
        if(a[i])merged.push({...a[i],source:'jk'})
        if(b[i])merged.push({...b[i],source:'hl'})
      }
      return merged
    }
    const saved=combine('saved')
    return {
      ...NekoCurator.stateFrom(original,pathOK),
      mikaAgent:original.mikaAgent!==false,
      mikaPresence:['companion','quiet'].includes(original.mikaPresence)?original.mikaPresence:'balanced',
      ...(globalThis.NekoMikaTasks?.restoreState(original)||{}),
      sharedProgress:Array.isArray(original.sharedProgress)?original.sharedProgress.filter(r=>r?.id&&pathOK(r.item)&&Array.isArray(r.intervals)).slice(-48):[],
      sharedBookmarks:Array.isArray(original.sharedBookmarks)?original.sharedBookmarks.filter(r=>r?.profile&&pathOK(r.item)&&
        (!globalThis.profileBook?.profiles||globalThis.profileBook.profiles.some(p=>p.id===r.profile))).slice(-32):[],
      journal:globalThis.NekoJournal?.restore(original.journal),
      premieres:globalThis.NekoPremieres?.restore(original.premieres)||[],
      premiereReady:Object.fromEntries(Object.entries(original.premiereReady||{}).filter(([key,at])=>
        /^(jk|av|tio):[\w.-]{1,180}$/.test(key)&&Number.isSafeInteger(at)&&at>0&&at<=Date.now()).slice(-500)),
      saved,collections:restoreCollections(original.collections,saved),
      history:restoreProgress(combine('history'),original.progressV1),
      exploreSaved:globalThis.NekoExplore?.restore(original.exploreSaved)||[],
      region:Object.hasOwn(CR.regions,original.region)?original.region:'CO',
      prioritizeCR:original.prioritizeCR!==false,
      pocketCurrency:typeof original.pocketCurrency==='string'&&/^[A-Z]{3}$/.test(original.pocketCurrency)&&original.pocketCurrency!=='JPY'?original.pocketCurrency:'',
      prefetch:original.prefetch!==false,
      checkInInterval:globalThis.NekoCheckIn?.normalize(original.checkInInterval),
      ratingsOnline:original.ratingsOnline!==false,
      autoNext:original.autoNext??(jk.autoNext!==false),
      autoNextHL:original.autoNextHL??(hl.autoNext===true),
      remember:original.remember??(jk.remember!==false),
      rememberHL:original.rememberHL??(!hl.historyVersion||hl.remember!==false),
      motion:original.motion??(jk.motion!==false), rotate:original.rotate??(jk.rotate!==false)
    }
  }

  function open(){
    const archive=globalThis.nekoImport||{}
    const state=restoreState(globalThis.initialState,archive.jk,archive.hl)
    const needsImport=[archive.jk,archive.hl].some(r=>r&&Object.keys(r).length>0)
    const hasProgress=()=>!!archive.hasProgress||[archive.jk,archive.hl].some(r=>Array.isArray(r?.history)&&r.history.length)
    let byNumber=null,older=null
    function episodes(n){
      if(!byNumber){
        byNumber=new Map()
        for(const row of state.history){
          const k=String(row.number)
          if(!byNumber.has(k))byNumber.set(k,[])
          byNumber.get(k).push(row)
        }
      }
      return byNumber.get(String(n))||[]
    }
    // Only an update to the episode already at the top of the history
    // can reuse the compacted portion. Rebuild it when saving preferences,
    // updating metadata, or revoking consent for learning.
    function replace(item,entry,sameShow){
      const n=String(item.number)
      const matches=h=>String(h.number)===n&&sameShow(h,item)
      if(entry&&state.history[0]&&matches(state.history[0])&&episodes(n).filter(matches).length===1){
        state.history[0]=entry
        byNumber.get(n)[0]=entry
        return true
      }
      state.history=state.history.filter(h=>!matches(h))
      if(entry)state.history.unshift(entry)
      byNumber=older=null
      return false
    }
    function encode(reuse=false){
      if(state.history.length<=recentCount)return JSON.stringify(state)
      if(!reuse||!older)older=compact(state.history)
      return JSON.stringify({...state,history:state.history.slice(0,recentCount),progressV1:older})
    }
    function clear(){
      byNumber=older=null
      globalThis.NekoMikaTasks?.clearProgress(state)
      if(state.journal)state.journal.pins=[]
      state.history=[]
      state.sharedProgress=[]
      state.sharedBookmarks=[]
      if(globalThis.initialState){globalThis.initialState.history=[];delete globalThis.initialState.progressV1}
      for(const source of [archive.jk,archive.hl])if(source)source.history=[]
      archive.hasProgress=false
    }
    return {state,needsImport,hasProgress,clear,episodes,replace,encode,reset(rows){state.history=rows;byNumber=older=null}}
  }
  globalThis.NekoLibrary=Object.freeze({open,pathOK,restoreState,collections,newID})
})()
