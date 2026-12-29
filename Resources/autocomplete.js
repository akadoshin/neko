;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const E=globalThis.NekoExplore,T=globalThis.NekoTaste
  const norm=s=>String(s??'').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  const id=r=>(r.source||'jk')+':'+r.slug
  const name=x=>norm(x).replaceAll(' ','')
  const items=x=>Array.isArray(x)?x:[]
  function safe(text){
    if(typeof text!=='string'||text.length>160||!name(text))return false
    if(/(?:[a-z]+:\/\/|www\.|(?:[\w-]+\.)+[a-z]{2,}(?:[/?#]|$)|[@\\]|[\u0000-\u001f])/i.test(text))return false
    const input=text.replace(/\b((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})\b/g,uiText('$1 a $2'))
    return !T.privateMessage(input)
  }
  function intent(text,rows=[]){
    const p=norm(text),words=p.split(' ')
    const exact=rows.some(({item,match,label})=>match==='exact'||match==='alias'&&name(label)===name(text)||name(item.title)===name(text))
    const strong=exact||rows.some(r=>['prefix','alias','contains','typo','studio'].includes(r.match))
    if(exact||p.length<3||strong&&/\b(?:19|20)\d\d$/.test(p))return {mode:'title',vectors:false}
    const cue=words.length>1&&T.identify(text)
    const plan=E.interpret(text)
    if(rows[0]?.match==='studio'&&name(rows[0].item.studio)===name(text))plan.studio=rows[0].item.studio
    const qualifiers=!!(plan.exclude||plan.from||plan.to||plan.score||plan.minEpisodes||plan.maxEpisodes||
      plan.maxMinutes||plan.air||plan.saved||plan.sort||plan.unseen)
    const combine=!!(qualifiers||plan.studio||plan.include||plan.themes||plan.format&&words.length===1)
    // An incidental theme match should not turn a scene recollection into a filter.
    const tags=new Set([...items(plan.themes),...items(plan.include)].flatMap(t=>norm(t).split(' ')))
    const clues=words.filter(w=>w.length>=4&&!tags.has(w)&&
      !/^(?:series?|animes?|peliculas?|pelis?|formato|generos?|temas?|quiero|busco|busca|ver|algo|alguna|sobre|para|cualquier|tipo|historias?|recomiendame|recomienda|mucho|tambien|como|enganch\w*|with|show|film|movie)$/.test(w))
    const narrative=cue||/\b(?:donde|recuerdo|trataba|trata de|protagonista|personajes?|que serie|que anime|en el que|en la que|olvide|looking for|where|story)\b/.test(p)||
      (!strong&&!qualifiers&&clues.length>=2&&(clues.length>=3||!!plan.themes))
    const filter=combine&&!cue&&(!narrative||qualifiers)
    const vectors=p.length>=4&&(!strong||narrative)&&!qualifiers&&(!filter||!!plan.themes)
    const mode=filter?'filter':!strong&&narrative?'story':'title'
    return {mode,vectors,plan:filter?plan:null}
  }

  // Run one inference at a time. New input replaces any request that has yet to start.
  function queue(run){
    let running=null,pending=null,generation=0
    const memory=new Map()
    function advance(){
      if(running||!pending)return
      const job=running=pending
      pending=null
      Promise.resolve().then(()=>run(job.text,job.format)).catch(()=>null).then(value=>{
        if(generation===job.generation&&value?.items?.length){
          if(memory.size>=12)memory.delete(memory.keys().next().value)
          memory.set(job.key,value)
        }
        job.complete(generation===job.generation?value:null)
        running=null;advance()
      })
    }
    function drop(){pending?.complete(null);pending=null}
    return {
      ask(text,format='any'){
        const key=format+'|'+norm(text)
        if(memory.has(key)){drop();return Promise.resolve(memory.get(key))}
        if(pending?.key===key)return pending.promise
        drop()
        if(running?.key===key&&running.generation===generation)return running.promise
        let complete
        const promise=new Promise(resolve=>{complete=resolve})
        pending={key,text,format,complete,promise,generation}
        advance()
        return promise
      },
      drop,
      reset(){generation++;drop();memory.clear()}
    }
  }
  // Only shared catalog IDs leave this function.
  // Apply exclusions, viewing history and preferences here.
  function related(seed,state,accept,limit=2){
    if(!state.assistantAI||!state.ratingsOnline||!seed||!T.allowed(seed))return []
    const graph=globalThis.NekoTypeahead?.graph
    if(!graph?.build)return []
    const rows=graph.related(seed)
    if(!rows.length)return []
    const omit=[seed,...items(state.dislikes),...items(state.likes),...items(state.saved)]
    if(state.learning!==false&&state.remember!==false)omit.push(...items(state.history))
    const used=T.createMatcher().index(omit.filter(r=>r?.slug&&r.title))
    const avoid=new Set(items(state.avoidGenres)),liked=new Set(items(state.genres))
    const families=new Set(omit.filter(r=>r?.title).map(T.family).filter(Boolean))
    const candidates=[]
    for(const [pos,item] of rows.entries()){
      if(!T.allowed(item)||T.upcoming(item)||used.has(item)||families.has(T.family(item))||
         items(item.genres).some(g=>avoid.has(g))||accept&&!accept(item))continue
      const match=items(item.genres).filter(g=>liked.has(g)).length
      candidates.push({item,score:Math.min(2,match)*1.4-pos})
    }
    const output=[]
    for(const {item} of candidates.sort((a,b)=>b.score-a.score)){
      const family=T.family(item)
      if(family&&families.has(family))continue
      if(family)families.add(family)
      output.push(item)
      if(output.length>=limit)break
    }
    return output
  }
  function create(api){
    const {el,icon,state,pic,cover}=api
    const panel=el('div','na-pop'),box=el('div','na-list'),foot=el('div','na-keys')
    const live=el('span','na-announce')
    panel.id='na-choices'
    panel.setAttribute('role','listbox')
    panel.setAttribute('aria-label',uiText('Sugerencias de búsqueda'))
    box.setAttribute('role','presentation')
    foot.setAttribute('aria-hidden','true')
    live.setAttribute('role','status')
    live.setAttribute('aria-live','polite')
    live.setAttribute('aria-atomic','true')
    panel.hidden=true
    const preview=el('div','na-preview')
    preview.setAttribute('aria-hidden','true')
    preview.hidden=true
    panel.append(box,foot,preview)
    document.body.append(panel,live)
    const vector=queue(api.suggest)
    let matcher,active=null,token=0,timer=0,selection=-1,model=null,raf=0
    const index=()=>matcher??=NekoTypeahead.create(E.index())
    const visible=()=>!!active&&!panel.hidden
    let loading=false,nextLoad=0
    const permitted=()=>state.ratingsOnline&&state.assistantAI&&!document.hidden&&!globalThis.nekoLimitPrefetch
    async function loadGraph(){
      const handler=globalThis.webkit?.messageHandlers?.trends
      const graph=globalThis.NekoTypeahead?.graph
      if(!graph||!handler||!permitted()||loading||Date.now()<nextLoad||globalThis.testing&&!globalThis.nekoTestCatalog)return
      const profileID=globalThis.profileBook?.active,session=globalThis.nekoSession
      if(!profileID||!session)return
      loading=true
      nextLoad=Date.now()+300000
      try{
        const raw=await handler.postMessage({value:'catalog',profileID,session})
        if(!permitted()||profileID!==globalThis.profileBook?.active||session!==globalThis.nekoSession)return
        if(typeof raw!=='string'||raw.length>1048576)return
        const data=JSON.parse(raw)
        if(graph.build===data?.build){nextLoad=Date.now()+21600000;return}
        if(!graph.install(data,E.index()))return
        nextLoad=Date.now()+21600000
        matcher?.prime(state)
        window.dispatchEvent(new Event('nekoCatalogReady'))
      }catch{}finally{loading=false}
    }
    setTimeout(loadGraph,220)
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadGraph()})
    function context(binding,text){
      const extra=binding.context?.()||{}
      return {state,live:[...api.sources(text),...items(extra.live)],accept:extra.accept}
    }
    function idle(){
      const groups=[]
      const used=new Set()
      function add(rows,label,reason,limit,symbol){
        let count=0
        for(const item of rows){
          if(!item?.slug||!T.allowed(item)||item.hidden||item.source==='official'||used.has(id(item)))continue
          used.add(id(item))
          groups.push({kind:'title',item,group:label,reason:reason(item),symbol})
          if(++count>=limit)return
        }
      }
      if(state.remember)add(api.continueRows(),uiText('Seguir viendo'),r=>r.number?uiText('Episodio ')+r.number:uiText('En progreso'),2,'history')
      if(state.saved.length)add(state.saved,uiText('Mi lista'),()=>'',Math.min(2,4-groups.length),'library')
      if(groups.length<4&&state.learning!==false){
        for(const seed of items(state.likes).slice(0,4)){
          const matches=related(seed,state,null,Math.min(2,4-groups.length))
          if(!matches.length)continue
          add(matches,uiText('Por tus gustos'),()=> uiText('Por «')+seed.title+'»',matches.length,'compass')
          break
        }
      }
      if(groups.length<4)add(api.discover(),uiText('Para descubrir'),()=>'',4-groups.length,'compass')
      return groups
    }
    function lookup(text,binding){
      const data=context(binding,text)
      const rows=index().suggest(text,data,7)
      const spec=intent(text,rows)
      return {text,data,spec,rows,semantic:[],status:spec.vectors&&api.enabled()?'pending':'off'}
    }
    function reason(row){
      const {item,label,match}=row
      if(match==='alias'&&label&&!name(item.title).includes(name(label)))return label
      if(match==='typo')return uiText('Nombre parecido')
      if(match==='studio')return item.studio
      return ''
    }
    function suggestRows(m){
      if(!m.text)return m.idle
      const opts=[]
      const {spec,rows,semantic,text}=m
      if(spec.plan){
        const tags=E.labels(spec.plan).map(t=>t.text)
        if(tags.length)opts.push({kind:'filter',title:uiText('Combinar en Explorar'),label:tags.join(' · '),symbol:'filter',group:uiText('Filtros sugeridos')})
      }
      const add=(row,kind)=>{
        if(opts.some(o=>o.item&&(id(o.item)===id(row.item)||Catalog.matches(o.item,row.item))))return
        const group=kind==='semantic'?uiText('Por la historia'):row.match==='typo'?uiText('Nombres parecidos'):row.match==='studio'?uiText('Estudio'):uiText('Títulos')
        const topics=items(row.item.themes).filter(g=>norm(text).includes(norm(g)))
        const entry={kind,group,item:row.item,reason:kind==='semantic'?topics.slice(0,2).join(' · '):reason(row)}
        opts.push(entry)
      }
      if(spec.mode==='story')semantic.slice(0,5).forEach(r=>add(r,'semantic'))
      rows.slice(0,spec.mode==='story'?2:5).forEach(r=>add(r,'title'))
      if(spec.mode!=='story')semantic.slice(0,4).forEach(r=>add(r,'semantic'))
      const result=opts.slice(0,7)
      if(spec.mode==='title'&&result.length<6&&rows.length&&
         (rows[0].match==='exact'||rows[0].match==='alias'&&name(rows[0].label)===name(text))){
        for(const item of related(rows[0].item,state,m.data.accept,2)){
          if(!result.some(o=>o.item&&T.same(o.item,item))){
            result.push({kind:'title',group:uiText('Historias afines'),item})
            if(result.length>=7)break
          }
        }
      }
      if(spec.mode==='story'||semantic.length&&!rows.length){
        if(semantic.length)result.push({kind:'story',title:uiText('Ver coincidencias por trama'),symbol:'related'})
        else if(m.status!=='pending')result.push({kind:'ask',title:uiText('Preguntar a Mika'),label:uiText('Buscar con más pistas en el chat'),symbol:'mascot'})
      }
      const narrow=!!m.data.accept&&!!active.widen
      const en=globalThis.NekoLocale?.english
      result.push({kind:'search',title:uiText('Buscar «')+text+'»',symbol:'search',
        label:narrow?(en?'With the current filters':'Con los filtros actuales'):''})
      if(narrow&&!rows.length&&!semantic.length&&spec.mode==='title'&&m.status!=='pending'){
        result.push({kind:'widen',title:en?'Search without filters':'Buscar sin filtros',symbol:'filter'})
      }
      return result
    }
    function optionName(option){
      return option.item?.title||option.title
    }
    function highlight(node,title,text){
      const start=text?title.toLocaleLowerCase().indexOf(text.toLocaleLowerCase()):-1
      if(start<0){node.textContent=title;return}
      node.append(title.slice(0,start),el('mark','',title.slice(start,start+text.length)),title.slice(start+text.length))
    }
    function buildOption(o,i){
      const row=el('div','na-option')
      row.id='na-choice-'+i
      row.dataset.kind=o.kind
      row.dataset.position=i
      row.setAttribute('role','option')
      const left=el('div','na-art'),body=el('div','na-copy'),name=el('strong')
      const item=o.item
      if(item){
        row.dataset.slug=item.slug
        row.dataset.source=item.source||'jk'
        left.append(icon('mascot',24))
        if(T.allowed(item)&&(cover(item)||item.image)){
          const image=pic(cover(item)||item.image,'',false)
          image.addEventListener('error',()=>image.remove(),{once:true})
          left.append(image)
        }
        highlight(name,item.title,model.text)
        const data=[item.year,api.format(item),o.reason||items(item.genres).slice(0,2).join(' · ')].filter(Boolean)
        body.append(name,el('small','',data.join(' · ')))
        if(api.saved(item))row.dataset.saved='true'
        const title=[item.title,...data].join(' · ')
        row.title=title
        row.setAttribute('aria-label',title+(row.dataset.saved?uiText(' · En Mi lista'):''))
        const {score,total,format}=E.describe(item)
        const facts=[score?uiText('Nota de referencia ')+score.toFixed(2).replace('.',globalThis.NekoLocale?.english?'.':',')+uiText(' de 10'):'',format!=='movie'&&total?total+' ep.':item.runtime]
        if(facts.some(Boolean))row.setAttribute('aria-description',facts.filter(Boolean).join('. '))
      }else{
        const face=o.kind==='ask'&&globalThis.NekoAvatars?.cameo?.(null,26)
        left.append(face||icon(o.symbol,20))
        name.textContent=o.title
        body.append(name)
        if(o.label)body.append(el('small','',o.label))
        row.title=[o.title,o.label].filter(Boolean).join(' · ')
      }
      const flag=item&&row.dataset.saved?'inList':item?'right':o.kind==='filter'?'glint':'right'
      row.append(left,body,icon(flag,17))
      row.setAttribute('aria-selected',String(selection===i))
      row.addEventListener('click',()=>choose(o))
      return row
    }
    function footer(){
      foot.replaceChildren()
      const hint=(key,text)=>{
        const span=el('span')
        span.append(el('kbd','',key),text)
        foot.append(span)
      }
      hint('↑ ↓',uiText('Elegir'))
      hint('↵',selection>=0&&model.options[selection]?.item?uiText('Abrir'):uiText('Buscar'))
      if(model.options.some(x=>x.item)&&model.text)hint('→',uiText('Completar'))
      hint('esc',uiText('Cerrar'))
    }
    let showcased=null,peekTimer
    const canShow=o=>o?.item&&T.allowed(o.item)&&!o.item.hidden
    function showcase(index){
      clearTimeout(peekTimer)
      if(!visible()||preview.hidden)return
      const option=[model.options[index],model.options[selection]].find(canShow)||model.options.find(canShow)
      if(!option||showcased===option)return
      showcased=option
      const item=option.item
      const info=E.describe(item)
      const entry=el('div','na-sheet')
      entry.title=uiText('Abrir ')+item.title
      entry.addEventListener('click',()=>choose(option))
      const existing=box.querySelector('#na-choice-'+model.options.indexOf(option)+' img')
      const print=el('div','na-print')
      print.append(icon('mascot',52))
      if(existing){
        const art=existing.cloneNode(false)
        art.alt=''
        art.addEventListener('error',()=>art.remove(),{once:true})
        print.append(art)
      }
      const title=el('strong',item.title.length>20?'na-long':'',item.title)
      const facts=el('div','na-data')
      if(info.score){
        const score=el('span','',info.score.toFixed(2).replace('.',globalThis.NekoLocale?.english?'.':','))
        score.prepend(icon('fullStar',14))
        facts.append(score)
      }
      const parts=[info.year||'',info.format!=='movie'&&info.total?info.total+' ep.':item.runtime]
      if(parts.some(Boolean))facts.append(el('small','',parts.filter(Boolean).join(' · ')))
      const descriptor=info.genres.slice(0,3).join(' · ')||item.studio||api.format(item)
      entry.append(print,title,facts)
      if(descriptor)entry.append(el('p','',descriptor))
      preview.replaceChildren(entry)
    }
    function position(){
      if(!visible())return
      const {input,anchor,local}=active
      const rect=anchor.getBoundingClientRect()
      if(!input.isConnected||!rect.width||rect.bottom<24||rect.top>innerHeight-28){close();return}
      const below=innerHeight-rect.bottom-18,above=rect.top-16
      const up=below<200&&above>below
      const split=innerWidth>=1000&&(up?above:below)>=340&&model.options.some(canShow)
      const column=local?Math.min(split?570:660,rect.width):Math.max(460,Math.min(555,innerWidth*.43))
      const width=Math.round(Math.min(innerWidth-32,column+(split?Math.min(255,innerWidth*.185):0)))
      const x=local?rect.left:rect.right-width+Math.min(78,Math.max(0,innerWidth-rect.right-25))
      preview.hidden=!split
      if(!split){showcased=null;preview.replaceChildren()}
      else showcase(selection)
      panel.style.setProperty('--na-room',Math.floor(up?above:below)+'px')
      panel.style.width=width+'px'
      panel.style.left=Math.round(Math.max(16,Math.min(x,innerWidth-width-16)))+'px'
      panel.style.maxHeight=Math.max(96,Math.min(580,up?above:below))+'px'
      panel.style.top=up?'auto':Math.round(rect.bottom+8)+'px'
      panel.style.bottom=up?Math.round(innerHeight-rect.top+8)+'px':'auto'
    }
    function reposition(){
      if(!visible()||raf)return
      raf=requestAnimationFrame(()=>{raf=0;position()})
    }
    function select(i){
      const n=model.options.length
      selection=(i+n)%n
      const node=box.querySelector('#na-choice-'+selection)
      for(const r of box.querySelectorAll('.na-option'))r.setAttribute('aria-selected',String(r===node))
      if(!node){active.input.removeAttribute('aria-activedescendant');return}
      active.input.setAttribute('aria-activedescendant',node.id)
      const rect=box.getBoundingClientRect(),target=node.getBoundingClientRect()
      if(target.bottom>rect.bottom-4)box.scrollTop+=target.bottom-rect.bottom+5
      if(target.top<rect.top+4)box.scrollTop-=rect.top-target.top+5
      showcase(selection)
      footer()
    }
    function page(direction){
      const rows=[...box.querySelectorAll('.na-option')]
      const bounds=box.getBoundingClientRect()
      const current=rows[selection]?.getBoundingClientRect()
      const target=current?current.top+direction*Math.max(current.height,box.clientHeight-current.height):
        direction>0?bounds.bottom-rows[0].offsetHeight:bounds.top
      let best=0,gap=Infinity
      for(const [i,row] of rows.entries()){
        const distance=Math.abs(row.getBoundingClientRect().top-target)
        if(distance<gap){gap=distance;best=i}
      }
      select(best)
    }
    function draw(){
      const {input,local}=active
      const scroll=model.options?box.scrollTop:0
      const old=model.options?.[selection]
      const key=r=>r.item?id(r.item):r.kind
      const opts=model.options=suggestRows(model)
      selection=old?opts.findIndex(o=>key(o)===key(old)):-1
      if(!opts.length){close();return}
      const fragment=document.createDocumentFragment()
      let lastGroup=''
      for(const [i,o] of opts.entries()){
        if(o.group&&o.group!==lastGroup){
          lastGroup=o.group
          const label=el('div','na-section',o.group)
          label.setAttribute('role','presentation')
          label.prepend(icon(o.symbol||({semantic:'related',filter:'filter'})[o.kind]||'deck',15))
          fragment.append(label)
        }
        fragment.append(buildOption(o,i))
      }
      if(model.status==='pending'){
        const loading=el('div','na-wait',uiText('Buscando por trama…'))
        loading.setAttribute('role','status')
        loading.prepend(globalThis.NekoAvatars?.mika?.(null,26,'search')||icon('search',18))
        fragment.append(loading)
      }
      box.replaceChildren(fragment)
      panel.dataset.vector=model.status
      panel.dataset.mode=local?'explore':'global'
      panel.hidden=false
      panel.setAttribute('aria-busy',String(model.status==='pending'))
      input.setAttribute('aria-expanded','true')
      input.removeAttribute('aria-activedescendant')
      live.textContent=opts.length+uiText(' opciones. Usa las flechas para elegir.')
      footer();position()
      box.scrollTop=scroll
      if(selection>=0)select(selection)
    }
    function close(){
      token++;clearTimeout(timer);cancelAnimationFrame(raf);raf=0
      vector.drop()
      active?.input.setAttribute('aria-expanded','false')
      active?.input.removeAttribute('aria-activedescendant')
      active=null;model=null;selection=-1
      panel.hidden=true
      clearTimeout(peekTimer)
      showcased=null
      preview.replaceChildren()
      box.replaceChildren()
      live.textContent=''
    }
    const valid=(binding,m,stamp)=>stamp===token&&active===binding&&model===m&&binding.input.isConnected&&
      binding.input.value.trim()===m.text&&api.ready()
    async function enrich(binding,m,stamp){
      if(m.status!=='pending')return
      if(!m.promise){
        const format=m.spec.plan?.format||T.identificationFormat(m.text)||'any'
        m.promise=vector.ask(m.text,format)
      }
      const result=await m.promise
      if(!valid(binding,m,stamp))return
      if(!api.enabled()){m.status='off';m.semantic=[];return}
      m.semantic=index().resolve(items(result?.items),m.data,16)
      m.status=result?.semantic&&m.semantic.length?'ok':'empty'
    }
    function update(binding){
      clearTimeout(timer)
      if(active&&active!==binding)close()
      const stamp=++token
      const text=binding.input.value.trim()
      if(binding.composing||!api.ready()||binding.disabled?.()||!text&&binding.local||text&&!safe(text)){
        close();return
      }
      if(!api.enabled())vector.reset()
      else vector.drop()
      selection=-1;active=binding
      const m=model=text?lookup(text,binding):{text,idle:idle(),status:'off'}
      draw()
      if(m.status==='pending')timer=setTimeout(async()=>{
        if(!valid(binding,m,stamp))return
        await enrich(binding,m,stamp)
        if(valid(binding,m,stamp))draw()
      },185)
    }
    async function submit(binding,kind=''){
      const text=binding.input.value.trim()
      const m=active===binding&&model?.text===text?model:null
      if(!m||!text||kind==='search'){
        close()
        binding.literal(text,kind==='search')
        return
      }
      if(kind==='filter'||!kind&&m.spec.mode==='filter'){
        close();binding.filter(text);return
      }
      if(kind==='story'||m.spec.mode==='story'||!m.rows.length&&(m.semantic.length||m.status==='pending')){
        const stamp=token
        clearTimeout(timer)
        await enrich(binding,m,stamp)
        if(!valid(binding,m,stamp))return
        close()
        if(m.semantic.length||m.spec.mode==='story'&&(T.identify(text)||text.split(/\s+/).length>=5)){
          api.story(text,m.semantic.map(x=>x.item))
          return
        }
      }
      close()
      binding.literal(text,false)
    }
    function choose(o){
      if(!active||!model.options.includes(o))return
      const binding=active,text=model.text
      if(o.item){
        close()
        api.open(o.item,binding.input)
      }else if(o.kind==='widen'){
        close();binding.widen(text)
      }else if(o.kind==='ask'){
        close();api.ask(text)
      }else submit(binding,o.kind)
    }
    function bind(input,config){
      const binding={input,...config,composing:false}
      const events=new AbortController(),opts={signal:events.signal}
      const on=(name,fn,capture=false)=>input.addEventListener(name,fn,{...opts,capture})
      input.setAttribute('role','combobox')
      input.setAttribute('aria-autocomplete','list')
      input.setAttribute('aria-controls',panel.id)
      input.setAttribute('aria-haspopup','listbox')
      input.setAttribute('aria-expanded','false')
      on('focus',()=>update(binding))
      on('click',()=>{if(active!==binding)update(binding)})
      on('blur',()=>{if(active===binding)close()})
      on('compositionstart',()=>{binding.composing=true;close()})
      on('compositionend',()=>{binding.composing=false;update(binding)})
      on('input',e=>{if(e.isComposing||binding.composing)close();else update(binding)})
      on('keydown',e=>{
        if(e.isComposing||binding.composing||e.keyCode===229||e.metaKey||e.altKey||e.ctrlKey)return
        if(active!==binding&&e.key==='ArrowDown')update(binding)
        if(active!==binding||!visible())return
        if(e.key==='Escape'){e.preventDefault();close();return}
        if(e.key==='Tab'){close();return}
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault()
          select(selection<0?(e.key==='ArrowDown'?0:model.options.length-1):selection+(e.key==='ArrowDown'?1:-1))
        }
        if((e.key==='PageDown'||e.key==='PageUp')&&!e.shiftKey){
          e.preventDefault()
          page(e.key==='PageDown'?1:-1)
        }
        if(e.key==='ArrowRight'&&input.selectionStart===input.value.length&&!e.shiftKey){
          const o=selection<0?model.options.find(x=>x.item):model.options[selection]
          if(!o?.item||!model.text)return
          e.preventDefault()
          input.value=optionName(o)
          input.dispatchEvent(new Event('input',{bubbles:true}))
          input.setSelectionRange(input.value.length,input.value.length)
        }
        if(e.key==='Enter'){
          e.preventDefault()
          if(selection>=0)choose(model.options[selection])
          else submit(binding)
        }
      },true)
      return {
        submit:()=>submit(binding),
        close:()=>{if(active===binding)close()},
        refresh:()=>{if(document.activeElement===input)update(binding)},
        destroy(){if(active===binding)close();events.abort()}
      }
    }
    box.addEventListener('pointerover',e=>{
      if(e.pointerType==='touch'||!visible()||preview.hidden)return
      const option=e.target.closest('.na-option')
      if(!option||option.contains(e.relatedTarget))return
      clearTimeout(peekTimer)
      peekTimer=setTimeout(()=>{
        if(option.isConnected)showcase(Number(option.dataset.position))
      },105)
    })
    box.addEventListener('pointerleave',()=>clearTimeout(peekTimer))
    box.addEventListener('scroll',()=>clearTimeout(peekTimer),{passive:true})
    panel.addEventListener('wheel',event=>{
      if(!visible()||event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||
         box.contains(event.target)||Math.abs(event.deltaY)<=Math.abs(event.deltaX)||box.scrollHeight<=box.clientHeight)return
      const unit=event.deltaMode===1?parseFloat(getComputedStyle(box).fontSize):event.deltaMode===2?box.clientHeight:1
      if((event.deltaY<0&&box.scrollTop<=0)||(event.deltaY>0&&box.scrollTop+box.clientHeight>=box.scrollHeight-1))return
      event.preventDefault()
      box.scrollTop+=event.deltaY*unit
    },{passive:false})
    panel.addEventListener('pointerleave',()=>showcase(selection))
    panel.addEventListener('mousedown',e=>{if(e.target.closest('.na-option,.na-sheet'))e.preventDefault()})
    document.addEventListener('pointerdown',e=>{if(active&&!panel.contains(e.target)&&!active.anchor.contains(e.target))close()},true)
    document.addEventListener('visibilitychange',()=>{if(document.hidden)close()})
    window.addEventListener('resize',reposition)
    api.root.addEventListener('scroll',()=>{if(active?.local)close()},{passive:true})
    return {bind,close,visible,reposition,prime(){loadGraph();index().prime(state)},reset(){close();vector.reset();loadGraph()},
      names:text=>safe(text)?index().suggest(text,context({},text),8):[]}
  }
  globalThis.NekoAutocomplete=Object.freeze({create,intent,safe,queue,related})
})()
