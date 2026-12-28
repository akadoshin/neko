;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const T=NekoTaste
  const list=v=>Array.isArray(v)?v:[]
  const labels={movie:uiText('películas'),series:'series'}
  const genres=row=>new Set(list(row.genres).map(T.genre).filter(Boolean))
  const eligible=row=>T.allowed(row)&&!row.hidden&&!T.upcoming(row)&&!T.privateMessage(row.title)&&
    !/\b(?:hentai|adultos?|porn[oó]|xxx)\b|\+\s*18\b/i.test(row.title)
  const finished=row=>!row.restart&&!row.dismissed&&(row.completed===true||
    row.duration>0&&row.seconds>=Math.max(row.duration-12,row.duration*.85))

  // Taste seeds already handle duplicates, dismissals, and permissions.
  // Preserve provenance by reference without storing a second history.
  function suggest(state,{analysis=T.analyze(state),paused=new Set(),decorate=row=>row}={}){
    const liked=new Set(list(state.likes))
    const saved=new Set(state.learning===false?[]:list(state.saved))
    const excluded=new Set([...list(state.genres),...list(state.avoidGenres),...list(analysis.cooled)].map(T.genre))
    const support=new Map()
    const formats={movie:[],series:[]}
    let known=0
    for(const row of analysis.seeds){
      if(!eligible(row))continue
      const type=liked.has(row)?'like':state.learning===false?'':saved.has(row)?'saved':
        state.remember!==false&&finished(row)?'finished':''
      if(!type)continue
      const card=decorate(row)
      if(!eligible(card))continue
      const tags=genres(card)
      if([...tags].some(g=>list(state.avoidGenres).includes(g)))continue
      const kind=T.format(card)
      if(Object.hasOwn(formats,kind)){formats[kind].push(type);known++}
      for(const tag of tags){
        if(excluded.has(tag)||paused.has(tag))continue
        if(!support.has(tag))support.set(tag,[])
        support.get(tag).push(type)
      }
    }
    function strength(types){
      let likes=0,ends=0
      for(const type of types){
        if(type==='like')likes++
        if(type==='finished')ends++
      }
      const weight=types.length+likes*2+ends
      return {likes,weight,clear:likes>=2||types.length>=3&&weight>=5}
    }
    let best=null
    for(const [tag,types] of support){
      const {likes,weight,clear}=strength(types)
      if(!clear||best&&best.weight>=weight)continue
      const source=likes>=2?likes+uiText(' de tus favoritos'):types.length+uiText(' títulos de tu perfil')
      best={key:'genres',value:tag,weight,action:uiText('Añadir ')+uiText(tag),
        reason:source+uiText(' comparten el género «')+uiText(tag)+'».'}
    }
    if(best)return best
    if(known<3||paused.has('format')||['series','movie'].includes(state.preferredFormat))return null
    for(const [kind,types] of Object.entries(formats)){
      if(types.length<3||types.length/known<.75||!strength(types).clear)continue
      const format=labels[kind]
      return {key:'preferredFormat',value:kind,action:uiText('Priorizar ')+format,
        reason:uiText('Entre tus series y películas, ')+types.length+uiText(' de ')+known+uiText(' son ')+format+'.'}
    }
    return null
  }
  function change(state,key,value){
    if(key==='preferredFormat')return ['movie','series','any'].includes(value)?{preferredFormat:value}:null
    if(!['genres','avoidGenres'].includes(key)||!T.genres.includes(value))return null
    const other=key==='genres'?'avoidGenres':'genres'
    const active=list(state[key])
    return {[key]:active.includes(value)?active.filter(g=>g!==value):[...active,value],
      [other]:list(state[other]).filter(g=>g!==value)}
  }
  globalThis.NekoSignals=Object.freeze({suggest,change})
})()
