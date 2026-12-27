;(() => {
  'use strict'
  const T=NekoTaste
  const list=value=>Array.isArray(value)?value:[]
  const canonical=values=>[...new Set(list(values).map(T.genre).filter(Boolean))]
  const formats={any:'Ambos',series:'Series',movie:'Películas'}
  const formatOf=value=>Object.hasOwn(formats,value)?value:'any'
  const compact=value=>String(value||'').normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const restricted=value=>T.privateMessage(value)||/\b(?:hentai|adultos?|porn[oó]|xxx)\b|\+\s*18\b/i.test(value)
  const queryOK=value=>value.length<=80&&compact(value).length>=2&&!restricted(value)&&
    !/[\\/@#=<>?\n\r]|www\.|\.(?:net|com|co|org)\b/i.test(value)&&value.split(/\s+/).length<=12
  const visible=row=>T.allowed(row)&&!T.upcoming(row)&&!row.hidden&&!restricted(row.title)
  const serial=(a,b)=>T.same(a,b)||!!globalThis.Catalog?.equivalent?.(a,b)
  function unique(rows,limit){
    const result=[]
    for(const row of rows){
      if(visible(row)&&!result.some(item=>serial(item,row)))result.push(row)
      if(result.length>=limit)break
    }
    return result
  }
  function draft(state){
    const genres=canonical(state.genres)
    return {genres,avoid:canonical(state.avoidGenres).filter(g=>!genres.includes(g)),
      likes:list(state.likes).filter(T.allowed),format:formatOf(state.preferredFormat)}
  }
  function choose(data,key,g){
    const other=key==='genres'?'avoid':'genres'
    data[key]=data[key].includes(g)?data[key].filter(x=>x!==g):[...data[key],g]
    data[other]=data[other].filter(x=>x!==g)
  }
  function interpret(text,model){
    const norm=text.replace(/\b(?:odio|detesto|no soporto|descarta|sin ganas de)\b/gi,'sin')
    const local=T.plan(norm)
    const absent=local.avoid
    const custom=/\b(?:no|evit\w*|sin|nada|menos|excepto|ni)\b/i.test(norm)?canonical(model?.avoid):[]
    const avoid=[...new Set([...absent,...custom])].filter(g=>!local.genres.includes(g))
    // El perfil guarda géneros. Conserva el tema específico en las búsquedas.
    const themes=list(local.themes).map(t=>({Magia:'Fantasía',Investigación:'Misterio'})[t]).filter(Boolean)
    const genres=canonical([...themes,...local.genres,...list(model?.genres)]).filter(g=>!avoid.includes(g))
    if(local.bothFormats)return {genres,avoid,format:'any',bothFormats:true}
    const format=local.format!=='any'?local.format:formatOf(model?.format)
    return {genres,avoid,format}
  }
  function apply(data,selection){
    for(const k of ['genres','avoid'])for(const g of selection[k]){
      if(!data[k].includes(g))choose(data,k,g)
    }
    if(selection.format!=='any'||selection.bothFormats)data.format=selection.format
  }
  // Los dos selectores comparten los mismos dibujos y las mismas teclas de navegación.
  function emblem(name){
    const svg=globalThis.nekoIcon(globalThis.nekoGenreIcon(name),18)
    svg.classList.add('nw-emblem')
    return svg
  }
  function navigate(group){
    group.addEventListener('keydown',e=>{
      if(e.metaKey||e.ctrlKey||e.altKey||!e.target.matches('button'))return
      const all=[...group.querySelectorAll('button:enabled')].filter(n=>n.offsetWidth)
      const index=all.indexOf(e.target)
      if(index<0)return
      let next=all[({ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:all.length-1})[e.key]]
      if(['ArrowUp','ArrowDown'].includes(e.key)){
        const dir=e.key==='ArrowUp'?-1:1
        const {offsetTop:y,offsetLeft:x,offsetWidth:w}=e.target
        const cost=n=>Math.abs(n.offsetTop-y)*1000+Math.abs(n.offsetLeft+n.offsetWidth/2-x-w/2)
        next=all.filter(n=>(n.offsetTop-y)*dir>10).sort((a,b)=>cost(a)-cost(b))[0]
      }
      if(next){e.preventDefault();next.focus()}
    })
    return group
  }
  function open(api){
    const {el,btn,icon,pack,pic,cover,state,profile,call,overlays,finish}=api
    const data=draft(state)
    const hasAI=()=>!!state.assistantAI&&globalThis.companionStatus==='available'
    const shade=el('div','nw-shade')
    const dialog=el('section','nw-dialog')
    dialog.setAttribute('role','dialog')
    dialog.setAttribute('aria-modal','true')
    dialog.setAttribute('aria-labelledby','nw-title')
    const top=el('header','nw-head')
    const greeting=el('div','nw-intro')
    const who=el('div','nw-who')
    const bar=el('div','nw-track')
    const stage=el('div','nw-stage')
    const response=el('div','nw-status')
    const footer=el('footer','nw-footer')
    const steps=['Géneros','Favoritos','Preferencias','Resumen']
    let step=0,done=false,revision=0,pending=false,timeout=null,proceed=null,reference=''
    const prior=document.activeElement
    const progress=el('span','nw-progress')
    response.setAttribute('role','status')
    response.setAttribute('aria-live','polite')
    const mika=NekoAvatars.draw(7,profile.color,64)
    who.append(el('strong','','Mika'),progress)
    bar.setAttribute('role','group')
    bar.setAttribute('aria-label','Pasos de tu selección')
    steps.forEach((name,i)=>{
      const stop=btn('',name,()=>{if(i<step&&!pending)show(i,step===3)},'',0,false)
      stop.append(el('b','',String(i+1).padStart(2,'0')),el('span','',name))
      bar.append(stop)
    })
    greeting.append(mika,who)
    const skip=btn('nw-skip','Omitir',()=>close(),'close',16)
    top.append(greeting,bar,skip)
    dialog.append(top,stage,response,footer)
    dialog.addEventListener('keydown',key)
    shade.append(dialog)
    overlays.append(shade)
    function key(e){
      if(e.isComposing||e.defaultPrevented)return
      e.stopPropagation()
      if(e.key==='Escape'){e.preventDefault();close();return}
      if(e.key!=='Tab')return
      const nodes=[...dialog.querySelectorAll('button:enabled,input:enabled')].filter(n=>n.offsetWidth)
      const i=nodes.indexOf(document.activeElement)
      if(nodes.length&&(i===-1||e.shiftKey&&i===0||!e.shiftKey&&i===nodes.length-1)){
        e.preventDefault()
        nodes[e.shiftKey?nodes.length-1:0].focus()
      }
    }
    let prepared=false
    function abort(){
      revision++
      if(pending||prepared)Promise.resolve().then(()=>call('companion','stop')).catch(()=>{})
      prepared=false
      pending=false
      if(timeout){timeout();timeout=null}
    }
    function close(accept=false){
      if(done)return
      done=true
      abort()
      shade.remove()
      finish(accept===true?data:null)
      if(prior?.isConnected&&document.activeElement===document.body)prior.focus({preventScroll:true})
    }
    function timed(work,ms){
      return new Promise(resolve=>{
        let settled=false
        const finish=value=>{
          if(settled)return
          settled=true
          clearTimeout(timer)
          if(timeout===cancel)timeout=null
          resolve(value)
        }
        const cancel=()=>finish(null)
        const timer=setTimeout(cancel,ms)
        timeout=cancel
        Promise.resolve().then(work).then(finish,cancel)
      })
    }
    function pressed(button,on){button.setAttribute('aria-pressed',String(on))}
    function status(text,mark='glint'){
      response.replaceChildren()
      if(text)response.append(icon(mark,16),el('span','',text))
    }
    function show(to,edit=false){
      if(done)return
      abort()
      dialog.dataset.direction=to<step?'back':'forward'
      step=to
      proceed=null
      stage.scrollTop=0
      dialog.dataset.step=String(step)
      progress.textContent='Paso '+(step+1)+' de '+steps.length
      ;[...bar.children].forEach((dot,i)=>{
        dot.className=i<step?'is-past':i===step?'is-now':''
        dot.disabled=i>=step
        if(i===step)dot.setAttribute('aria-current','step')
        else dot.removeAttribute('aria-current')
      })
      const sheet=el('div','nw-sheet')
      stage.replaceChildren(sheet)
      footer.replaceChildren()
      status('')
      if(step>0||edit){
        footer.append(btn('nw-back',edit?'Volver al resumen':'Atrás',()=>show(edit?3:step-1),'right',16))
      }else{
        const welcome=el('span','nw-private','Solo se guardan tus elecciones.')
        welcome.prepend(icon('shield',15))
        footer.append(welcome)
      }
      const next=btn('nw-next'+(step===3?' nw-save':''),step===3?'Guardar mis gustos':edit?'Revisar cambios':'Continuar',()=>{
        if(proceed)proceed()
        else if(step===3)close(true)
        else advance()
      },step===3?'check':'right',17)
      footer.append(next)
      const title=(question,hint)=>{
        const heading=el('h2','',question)
        heading.id='nw-title';heading.tabIndex=-1
        sheet.append(heading,el('p','nw-hint',hint))
      }
      const advance=()=>show(edit?3:step+1)
      if(step===0)interests(sheet,title,next,advance)
      if(step===1)favorites(sheet,title)
      if(step===2)preferences(sheet,title)
      if(step===3)review(sheet,title)
      sheet.querySelector('h2').focus({preventScroll:true})
    }
    function tags(key,changed=()=>{}){
      const group=navigate(el('div','nw-tags'))
      group.setAttribute('role','group')
      group.setAttribute('aria-label',key==='genres'?'Géneros favoritos':'Géneros que prefiero evitar')
      for(const g of T.genres){
        const button=btn(key==='genres'?'nw-tag':'nw-avoid',g,()=>{
          choose(data,key,g)
          pressed(button,data[key].includes(g))
          status('');changed()
        },key==='genres'?'check':'eyeOff',15)
        button.prepend(emblem(g))
        button.dataset.genre=g
        pressed(button,data[key].includes(g))
        group.append(button)
      }
      return group
    }
    function entry(mode,label,placeholder,action){
      const form=el('form','nw-entry')
      const input=el('input',mode==='prompt'?'nw-prompt':'nw-search-input')
      const send=btn(mode==='prompt'?'nw-interpret':'nw-search-go',label,()=>{},mode==='prompt'?'glint':'search',16)
      input.autocomplete='off'
      input.spellcheck=false
      if(mode==='prompt')input.addEventListener('input',()=>{
        if(!pending&&!prepared&&hasAI()&&input.value.trim()&&!restricted(input.value)){
          prepared=true
          call('companion','prewarm').catch(()=>{})
        }
      })
      input.maxLength=mode==='prompt'?280:80
      input.placeholder=placeholder
      input.setAttribute('aria-label',mode==='prompt'?'Cuéntale a Mika qué te gusta':'Buscar una serie o película por título')
      send.type='submit'
      form.onsubmit=e=>{e.preventDefault();action()}
      form.append(input,send)
      return {form,input,send}
    }
    function interests(sheet,title,next,advance){
      const name=profile.name&&profile.name!=='Mi perfil'?', '+profile.name:''
      title('¿Qué historias te atrapan'+name+'?','Elige los géneros que más disfrutas o cuéntamelo con tus palabras.')
      const guide=()=>{
        const hint=sheet.querySelector('.nw-hint')
        hint.setAttribute('aria-live','polite')
        const selected=data.genres.length
        hint.textContent=!selected?'Elige los géneros que más disfrutas o cuéntamelo con tus palabras.':
          selected===1?'En Favoritos te mostraré títulos de '+data.genres[0].toLowerCase()+'. Puedes elegir más géneros.':
          'Combinaré tus '+selected+' géneros en Favoritos. También puedes decirme qué prefieres evitar.'
        input.placeholder=selected?'Prefiero series y quiero evitar el terror':'Me gustan las series de magia y aventuras, sin terror'
      }
      let group=tags('genres',guide)
      const note=el('div','nw-note')
      note.append(el('strong','','Cuéntale a Mika'),el('small','',hasAI()?'IA local · Apple Intelligence':'Análisis en este Mac'))
      const {form,input,send}=entry('prompt','Interpretar','Me gustan las series de magia y aventuras, sin terror',()=>analyze())
      sheet.append(group,note,form)
      guide()
      const ready=()=>{
        send.disabled=!input.value.trim()&&!pending
        next.disabled=pending
        group.inert=pending
        form.setAttribute('aria-busy',String(pending))
        send.querySelector('span').textContent=pending?'Detener':'Interpretar'
        send.setAttribute('aria-label',pending?'Detener análisis':'Interpretar')
        input.readOnly=pending
      }
      input.oninput=()=>{status('');ready()}
      ready()
      proceed=()=>input.value.trim()?analyze(true):advance()
      const analyze=async(thenNext=false)=>{
        if(pending){
          abort();ready();status('Análisis detenido. Puedes elegir géneros arriba.');return
        }
        const message=input.value.trim()
        if(!message)return
        if(restricted(message)){
          status('Escribe solo tus gustos de anime, sin datos personales ni contenido para adultos.','alert')
          input.focus()
          return
        }
        const job=++revision
        let model=null
        if(hasAI()){
          pending=true;ready()
          status('Mika está interpretando tus gustos en este Mac…','spinner')
          const inputData={message,previous:'',genres:T.genres,tastes:[],options:[]}
          model=await timed(async()=>JSON.parse(await call('companion',JSON.stringify(inputData))),16000)
          if(job!==revision||done)return
          if(!model)Promise.resolve().then(()=>call('companion','stop')).catch(()=>{})
          pending=false;ready()
        }
        const selection=interpret(message,model)
        const hint=T.plan(message).query
        reference=hint&&queryOK(hint)?hint:''
        const updates=[]
        if(reference)updates.push('Puedes buscar «'+reference+'» en Favoritos')
        if(selection.genres.length)updates.push(selection.genres.join(', '))
        if(selection.avoid.length)updates.push('Evitar '+selection.avoid.join(', '))
        if(selection.format!=='any'||selection.bothFormats)updates.push(formats[selection.format])
        if(!updates.length){
          status('No encontré un género ni un formato. Elige arriba o prueba «aventura sin terror».','info')
          if(thenNext){input.value='';ready()}
          input.focus();input.select()
          return
        }
        apply(data,selection)
        const fresh=tags('genres',guide)
        group.replaceWith(fresh);group=fresh
        guide()
        input.value='';ready()
        if(thenNext){advance();return}
        status((model?'IA local':'Mika')+' · '+updates.join(' · '))
        next.focus({preventScroll:true})
      }
    }
    function favorites(sheet,title){
      const S=NekoShortlist
      let inventory=S.collect(api)
      const seen=new Set()
      let mode='mix',view='suggestions',page=[],pool=[],touched=false
      const liked=row=>data.likes.some(item=>serial(row,item))
      const caption=()=>{
        const words=data.genres.slice(0,3).map(x=>x.toLowerCase())
        return words.length?'Empiezo por '+new Intl.ListFormat('es').format(words)+'. Marca los que te encantan.':
          'Elige los que recomendarías. Con cada corazón afino la próxima selección.'
      }
      title('¿Cuáles volverías a ver?',caption())
      const {form,input,send}=entry('search','Buscar','Busca otra serie o película',()=>search())
      const gallery=navigate(el('div','nw-gallery'))
      const selected=btn('nw-selected','Favoritos',()=>view==='likes'?suggest():showList(data.likes,'likes'),'heart',16)
      const toolbar=el('div','nw-toolbar')
      const choices=el('div','nw-choices')
      choices.setAttribute('role','group')
      choices.setAttribute('aria-label','Sugerencias para tus favoritos')
      const another=btn('nw-another','Ver otros',()=>suggest(mode,true),'shuffle',16)
      const options=[
        ['mix','Para ti','glint'],['related','Afines','related'],['trends','Tendencia','flame'],['popular','Populares','rank']
      ].map(([id,label,glyph])=>{
        const button=btn('nw-mode',label,()=>suggest(id),glyph,15)
        button.dataset.mode=id
        choices.append(button)
        return button
      })
      const info=el('span','nw-list-title')
      const back=btn('nw-return','Ver sugerencias',()=>suggest(),'back',15)
      toolbar.append(choices,info,another,back)
      form.append(selected)
      sheet.append(form,toolbar,gallery)
      const setLabel=(button,label)=>{
        button.querySelector('span').textContent=label
        button.setAttribute('aria-label',label)
      }
      function refresh(){
        pressed(selected,view==='likes')
        setLabel(selected,'Favoritos · '+data.likes.length)
        for(const b of gallery.querySelectorAll('.nw-card'))pressed(b,liked(b.item))
        const normal=view==='suggestions'
        for(const n of [another,choices])n.hidden=!normal
        for(const n of [back,info])n.hidden=normal
        if(!normal){
          info.textContent=view==='likes'?'Tus favoritos':page.length===1?'1 coincidencia':page.length+' coincidencias'
          return
        }
        for(const b of options){
          const id=b.dataset.mode
          b.hidden=(id==='related'&&!data.likes.length)||(id==='trends'&&!inventory.some(r=>r.trendRank>0&&r.trendRank<=24))||
            (id==='popular'&&!inventory.some(r=>r.directoryRank||r.homeRank))
          pressed(b,mode===id)
        }
        const more=pool.some(r=>!seen.has(r.family))
        setLabel(another,more?'Ver otros':'Volver al inicio')
        another.hidden=!more&&seen.size<=5
      }
      function toggleCard(button,row){
        touched=true
        if(liked(row)){
          data.likes=data.likes.filter(item=>!serial(item,row))
          if(view==='likes'){
            const index=[...gallery.children].indexOf(button)
            showList(data.likes,'likes')
            ;(gallery.children[index]?.closest('button')||gallery.querySelector('.nw-card:last-child')||selected).focus()
            return
          }
        }else{
          if(data.likes.length>=200){status('Tienes 200 favoritos. Quita uno para añadir otro.','alert');return}
          data.likes.unshift(pack({...row,number:''}))
        }
        if(mode==='related'&&!data.likes.length&&view==='suggestions')mode='mix'
        refresh()
        status('')
        const hint=sheet.querySelector('.nw-hint')
        hint.setAttribute('aria-live','polite')
        hint.textContent=liked(row)?(view==='suggestions'?'Guardado en esta selección. Pulsa «Afines» para ver títulos parecidos.':'Añadido a esta selección. Puedes volver a las sugerencias.'):caption()
      }
      function draw(empty){
        const fragment=document.createDocumentFragment()
        for(const {item:row,subtitle,trend,watched} of page){
          const button=btn('nw-card',row.title,()=>toggleCard(button,row),'',0,false)
          const art=el('span','nw-art')
          art.append(icon('cinema',28),pic(cover(row)||row.image,'',true,row.image),icon('heart',17))
          const note=subtitle||[({series:'Serie',movie:'Película'})[T.format(row)],row.year].filter(Boolean).join(' · ')
          if(trend&&view==='suggestions'){
            const hot=el('span','nw-trend','#'+row.trendRank)
            hot.prepend(icon('flame',12))
            art.append(hot)
          }
          const reason=el('small','nw-reason',note)
          if(watched)reason.prepend(icon('history',12))
          button.setAttribute('aria-description',[note,trend?'Tendencia '+row.trendRank:''].filter(Boolean).join(' · '))
          button.title=[row.title,note,trend?'Tendencia mundial · '+row.trendRank:''].filter(Boolean).join(' · ')
          button.style.setProperty('--slot',String(Math.min(fragment.childElementCount,4)))
          button.item=row
          button.append(art,el('span','nw-name',row.title),reason)
          fragment.append(button)
        }
        if(!page.length)fragment.append(el('p','nw-empty',empty||'Prueba otro grupo o busca un título por nombre.'))
        gallery.replaceChildren(fragment)
        refresh()
      }
      function suggest(id='mix',advance=false){
        touched=true
        abort();status('');input.value='';send.disabled=false
        view='suggestions'
        mode=id
        pool=S.rank(inventory,data,state,mode)
        if(!advance||!pool.some(r=>!seen.has(r.family)))seen.clear()
        page=S.choose(pool,seen)
        for(const r of page)seen.add(r.family)
        draw(mode==='trends'?'Ahora mismo no hay tendencias con estos filtros. Prueba «Para ti».':
          mode==='related'?'No encontré suficientes coincidencias con tus favoritos. Prueba «Para ti».':'')
        if(advance&&another.hidden)options.find(b=>b.dataset.mode===mode)?.focus({preventScroll:true})
        const hint=sheet.querySelector('.nw-hint')
        hint.setAttribute('aria-live','polite')
        hint.textContent=mode==='related'?'Busco géneros, temas y estudios en común con tus favoritos.':
          mode==='trends'?'Tendencias mundiales de AniList, ordenadas según tus gustos.':
          mode==='popular'?'Títulos destacados del directorio y de la portada, adaptados a tu selección.':
          advance&&page.length?'Otra selección para ti. Empieza con «'+page[0].item.title+'».':caption()
        if(mode==='mix'&&data.genres.length&&page.length&&!page.some(r=>r.hits.length))status('No encontré esos géneros con los filtros actuales. Estas son otras opciones.','info')

      }
      function showList(rows,kind,message=''){
        touched=true
        abort();status('');send.disabled=false
        view=kind
        if(kind==='likes')input.value=''
        sheet.querySelector('.nw-hint').textContent=kind==='likes'?'Puedes quitar cualquier corazón antes de guardar.':'Marca las series o películas que volverías a ver.'
        page=rows.filter(S.safe).map(item=>({item}))
        draw(kind==='likes'?'Todavía no has marcado favoritos.':message)
      }
      function localMatches(q){
        const needle=compact(q)
        const matches=row=>[row.title,...list(row.synonyms),...list(row.aliases)].some(n=>compact(n).includes(needle))
        return unique([...data.likes,...inventory].filter(matches),30)
      }
      const byTitle=q=>(a,b)=>Number(compact(b.title)===compact(q))-Number(compact(a.title)===compact(q))
      input.oninput=()=>{
        touched=true
        abort();send.disabled=false;status('')
        const q=input.value.trim()
        if(!q){suggest();return}
        if(queryOK(q))showList(localMatches(q).sort(byTitle(q)).slice(0,10),'search','Pulsa Buscar para consultar el catálogo completo.')
        else showList([],'search','Escribe un título de al menos dos caracteres.')
      }
      async function search(){
        const q=input.value.trim()
        if(!q){suggest();return}
        if(!queryOK(q)){
          status('Escribe solo un título de al menos dos caracteres, sin enlaces ni datos personales.','alert')
          input.focus()
          return
        }
        if(send.disabled)return
        touched=true
        const job=++revision
        send.disabled=true
        status('Buscando en el catálogo…','spinner')
        const live=()=>!done&&job===revision
        const result=await timed(async()=>{
          const direct=Promise.resolve().then(()=>Catalog.list({q},'anime')).catch(()=>null)
          const alternate=api.knowledge?.find(q,{intent:'search',format:'any'},inventory,live).catch(()=>[])||[]
          const [page,hits]=await Promise.all([direct,alternate])
          if(!live())return null
          const found=list(page?.items).filter(S.safe)
          const rows=hits.length?await api.knowledge.reconcile(hits,found,live):found
          return {rows,online:!!page||!!hits.length}
        },7000)
        if(!live())return
        const joined=unique([...(result?.rows||[]),...localMatches(q)],32)
        const rows=joined.map(item=>api.knowledge?.decorate(item)||item).sort(byTitle(q)).slice(0,24)
        showList(rows,'search',result?.online?'No encontré coincidencias. Prueba con el título original.':'El catálogo no respondió. Inténtalo de nuevo.')
        if(!result?.online&&rows.length)status('El catálogo no respondió. Te muestro las coincidencias locales.','info')
      }
      if(reference){
        input.value=reference
        const matches=localMatches(reference).sort(byTitle(reference))
        if(matches.length)showList(matches,'search')
        else{suggest();input.value=reference}
        status(matches.length?'Marca el título si está entre tus favoritos.':'Pulsa Buscar para consultar «'+reference+'».','search')
        reference=''
      }else{
        suggest()
        touched=false
      }
      // La llegada tardía de las tendencias nunca sustituye una tarjeta bajo el puntero.
      if(state.ratingsOnline&&api.radar&&(!globalThis.testing||globalThis.nekoTestRadar)){
        api.radar.load().then(()=>{
          if(done||!sheet.isConnected||!api.radar.trends().length)return
          inventory=S.collect(api)
          if(!touched&&!gallery.matches(':hover')&&!gallery.contains(document.activeElement)&&!stage.scrollTop)suggest()
          else refresh()
        }).catch(()=>{})
      }
    }
    function preferences(sheet,title){
      const favorite=data.likes[0]?.title
      const likeFormats=data.likes.map(T.format)
      const count=type=>likeFormats.filter(value=>value===type).length
      const preferred=count('movie')>count('series')?'movie':'series'
      const similar=count(preferred)>1&&count(preferred)/data.likes.length>.6?
        (count(preferred)===data.likes.length?'Tus '+data.likes.length+' favoritos':count(preferred)+' de tus '+data.likes.length+' favoritos')+' son '+formats[preferred].toLowerCase()+'. ':
        favorite&&favorite.length<40?'Ya tengo «'+favorite+'» como referencia. ':''
      const selected=data.genres.find(g=>g.length<16)
      const prompt=selected&&data.genres.length===1?'¿Series o películas de '+selected.toLowerCase()+'?':'¿Series, películas o ambas?'
      title(prompt,similar+'Puedo dar más peso al formato que prefieras.')
      const options=navigate(el('div','nw-formats'))
      options.setAttribute('role','group')
      options.setAttribute('aria-label','Formato preferido')
      for(const [value,label] of Object.entries(formats)){
        const button=btn('nw-format',label,()=>{
          data.format=value
          for(const b of options.children)pressed(b,b.dataset.format===value)
        },{series:'episodes',movie:'cinema',any:'deck'}[value],22)
        button.dataset.format=value
        pressed(button,data.format===value)
        options.append(button)
      }
      const advice=el('div','nw-tip')
      let inferred=''
      const offer=()=>{
        const tip=NekoSignals.suggest({...state,genres:data.genres,avoidGenres:data.avoid,preferredFormat:data.format,likes:data.likes})
        advice.hidden=true
        if(!inferred&&tip?.key!=='genres')return
        const value=inferred||tip.value
        const action=btn('nw-accept',inferred?'Deshacer':'Añadir '+value,()=>{
          choose(data,'genres',value)
          inferred=inferred?'':value
          offer()
          advice.querySelector('button')?.focus({preventScroll:true})
        },inferred?'back':'plus',15)
        advice.replaceChildren(icon('glint',18),el('span','',inferred?inferred+' se incluirá al guardar.':tip.reason),action)
        advice.hidden=false
      }
      const avoid=tags('avoid',()=>{
        if(!data.genres.includes(inferred))inferred=''
        offer()
      })
      sheet.append(options,advice,el('h3','','¿Algún género que prefieras evitar?'),avoid)
      offer()
    }
    function review(sheet,title){
      title('¿Lo dejamos así?','Puedes ajustar estas preferencias en Mi perfil cuando quieras.')
      const rows=el('div','nw-summary')
      function row(index,glyph,label,value){
        const edit=btn('nw-edit','Editar '+label,()=>show(index,true),'',0,false)
        const copy=el('span','nw-copy')
        copy.append(el('strong','',label),el('span','',value))
        edit.append(icon(glyph,20),copy,icon('right',16))
        rows.append(edit)
      }
      row(0,'genre','Géneros',data.genres.join(', ')||'Sin preferencias')
      const likes=data.likes.slice(0,3).map(row=>row.title).join(' · ')
      row(1,'heart','Favoritos · '+data.likes.length,likes+(data.likes.length>3?' y '+(data.likes.length-3)+' más':'')||'Por descubrir')
      row(2,'cinema','Formato',data.format==='any'?'Series y películas':formats[data.format])
      row(2,'eyeOff','Prefiero evitar',data.avoid.join(', ')||'Ningún género')
      sheet.append(rows)
      const picks=api.preview({genres:data.genres,avoidGenres:data.avoid,likes:data.likes,preferredFormat:data.format}).slice(0,3)
      if(picks.length){
        const preview=el('div','nw-preview')
        for(const item of picks){
          const reason=item.recommendationReason
          const card=el('div','nw-sample')
          const copy=el('div')
          copy.append(el('strong','',item.title),el('small','',reason||formats[T.format(item)]||'Del catálogo'))
          card.title=item.title+(reason?' · '+reason:'')
          card.append(pic(cover(item)||item.image,'',true,item.image),copy)
          preview.append(card)
        }
        sheet.append(el('h3','nw-preview-title','Podrías empezar con'),preview)
      }
      status('Los cambios se aplican solo a «'+profile.name+'».','user')
    }
    show(0)
    return {close:()=>close(),key}
  }
  globalThis.NekoWelcome=Object.freeze({open,emblem,navigate})
  if(typeof module!=='undefined'&&module.exports)module.exports={draft,choose,apply,interpret,visible,queryOK,unique}
})()
