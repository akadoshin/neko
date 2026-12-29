;(() => {
  'use strict'

  function el(tag,cls,text){
    const node=document.createElement(tag)
    if(cls)node.className='npk-'+cls
    if(text!==undefined)node.textContent=text
    return node
  }
  function button(cls,label,run,...content){
    const b=el('button',cls)
    b.type='button'
    b.setAttribute('aria-label',label)
    b.append(...(content.length?content:[label]))
    b.onclick=run
    return b
  }
  function field(label,value,type='text'){
    const input=el('input','field')
    input.type=type
    input.setAttribute('aria-label',label)
    input.autocomplete='off'
    input.spellcheck=false
    input.value=value
    return input
  }
  function numeric(label,value,decimal=false){
    const input=field(label,value)
    input.inputMode=decimal?'decimal':'numeric'
    input.maxLength=26
    input.onfocus=()=>input.select()
    return input
  }
  function group(cls,...children){
    const box=el('div',cls)
    box.append(...children)
    return box
  }
  function output(){
    const node=el('output','result')
    node.setAttribute('aria-live','polite')
    return node
  }
  function fit(element,value){
    element.textContent=value
    element.dataset.scale=value.length>13?'xs':value.length>9?'sm':'lg'
  }
  const pad=n=>String(n).padStart(2,'0')

  globalThis.NekoPocket=({player,icon,label,playback,prefs,signal,onClose})=>{
    const core=NekoPocketCore,art=NekoPocketArt,en=!!globalThis.NekoLocale?.english
    const t=(es,eng)=>en?eng:es, locale=t('es-CO','en-US')
    const fmt=(n,options)=>n.toLocaleString(locale,options)
    const day=date=>date.toLocaleDateString(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
    const localTime=date=>date.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    const dialog=el('dialog','dialog')
    const content=el('div','content')
    const title=el('h2','title')
    title.id='npk-title'
    title.tabIndex=-1
    dialog.setAttribute('aria-labelledby',title.id)
    const close=()=>{if(dialog.open)dialog.close();leave()}
    const back=button('back',t('Volver','Back'),()=>show('home'),icon('right',20))
    const dismiss=button('dismiss',t('Cerrar','Close'),close,icon('close',18))
    const head=group('head',back,title,dismiss)
    dialog.append(head,content)
    const options=[
      ['yen',t('Cambio de yenes','Yen exchange'),t('Precios en tu moneda','Prices in your currency'),yen],
      ['words',t('¿Qué dijo?','What did they say?'),t('Expresiones en japonés','Japanese expressions'),words],
      ['time',t('Hora de Japón','Japan time'),t('De Tokio a tu hora local','From Tokyo to your local time'),clock],
      ['marathon',t('Mi maratón','My marathon'),t('Calcula a qué hora terminas','Plan your finish time'),marathon],
      ['numbers',t('Números en kanji','Kanji numbers'),t('Cómo se escriben y se leen','How to write and read them'),numbers],
      ['era',t('Calendario japonés','Japanese calendar'),t('Fechas y eras de Japón','Dates and eras in Japan'),calendar]
    ]
    const draft={currency:core.currency(prefs),amount:'1000',inverse:false,manual:{},number:'10000',count:3,gap:5}
    let screen,session,book,currencyPicked=false
    let viewportSession
    function fitKeyboard(){
      const viewport=globalThis.visualViewport
      if(!globalThis.nekoPhone||!viewport)return
      viewportSession=new AbortController()
      let frame=0
      function fit(){
        frame=0
        const keyboard=globalThis.nekoKeyboardVisible?.(viewport)??
          (Math.abs(viewport.scale-1)<.01&&Math.max(innerHeight-viewport.height,viewport.offsetTop)>80)
        player.toggleAttribute('data-pocket-keyboard',keyboard)
        if(!keyboard)return
        player.style.setProperty('--npk-top',Math.max(0,Math.round(viewport.offsetTop))+'px')
        player.style.setProperty('--npk-height',Math.round(viewport.height)+'px')
        const focus=document.activeElement
        if(!focus?.matches('input,select')||!content.contains(focus))return
        const field=focus.getBoundingClientRect(),area=content.getBoundingClientRect()
        if(field.top<area.top+6)content.scrollTop-=area.top-field.top+6
        else if(field.bottom>area.bottom-6)content.scrollTop+=field.bottom-area.bottom+6
      }
      function schedule(){if(!frame)frame=requestAnimationFrame(fit)}
      const {signal}=viewportSession
      for(const event of ['resize','scroll'])viewport.addEventListener(event,schedule,{signal})
      dialog.addEventListener('focusin',schedule,{signal})
      signal.addEventListener('abort',()=>{
        cancelAnimationFrame(frame)
        player.removeAttribute('data-pocket-keyboard')
        player.style.removeProperty('--npk-top')
        player.style.removeProperty('--npk-height')
      },{once:true})
      fit()
    }
    function leave(){
      viewportSession?.abort()
      session?.abort()
      session=null
      content.replaceChildren()
      dialog.remove()
      if(!signal.aborted)onClose()
    }
    function show(name){
      session?.abort()
      session=new AbortController()
      const current=session.signal,previous=screen
      screen=name
      dialog.dataset.screen=name
      const option=options.find(row=>row[0]===name)
      back.hidden=!option
      title.textContent=option?option[1]:label
      head.querySelector('.npk-art')?.remove()
      head.insertBefore(art(option?name:'pocket',option?39:61),title)
      const page=el('div','page')
      content.replaceChildren(page)
      content.scrollTop=0
      if(option)option[3](page,current)
      else{
        for(const [id,text,note] of options){
          const entry=button('entry',text,()=>show(id),art(id,id==='yen'?73:45),
            group('caption',el('strong','name',text),el('span','sub',note)),icon('right',17))
          entry.dataset.tool=id
          entry.setAttribute('aria-label',text+'. '+note)
          page.append(entry)
        }
      }
      if(dialog.open){
        const focus=!option&&previous?page.querySelector('[data-tool="'+previous+'"]'):null
        ;(focus||title).focus({preventScroll:true})
        if(focus)focus.scrollIntoView({block:'nearest'})
      }
    }
    function goBack(){
      if(screen==='home')close()
      else show('home')
    }
    dialog.oncancel=event=>{event.preventDefault();goBack()}
    dialog.onkeydown=event=>{
      event.stopPropagation()
      if(event.key==='Escape'&&!event.isComposing){
        event.preventDefault()
        if(!event.repeat)goBack()
      }
    }
    dialog.onclick=event=>{
      if(event.target!==dialog)return
      const box=dialog.getBoundingClientRect()
      if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)close()
    }
    signal.addEventListener('abort',()=>{if(dialog.open)close()},{once:true})
    function open(){
      if(signal.aborted||dialog.open)return
      screen=null
      player.append(dialog)
      show('home')
      dialog.showModal()
      fitKeyboard()
      title.focus({preventScroll:true})
    }

    function yen(page,current){
      const amount=numeric(t('Importe','Amount'),draft.amount,true)
      const from=el('span','unit'),to=el('span','unit'),total=output()
      const swap=button('swap',t('Invertir conversión','Swap currencies'),()=>{
        if(value!==null)amount.value=value<1e15?fmt(value,{useGrouping:false,maximumFractionDigits:8}):''
        draft.inverse=!draft.inverse
        update()
      },icon('order',21))
      const bill=group('ticket',group('money',from,amount),group('perforation',swap),group('money',to,total))
      const inc=group('actions')
      const currency=el('select','picker')
      currency.setAttribute('aria-label',t('Mi moneda','My currency'))
      const reload=button('action',t('Actualizar tasas','Refresh rates'),()=>load(true),icon('refresh',19))
      const row=group('pair',group('select',currency,icon('down',15)),reload)
      const rateLine=el('div','quote'),source=el('small','note')
      const manual=el('details','manual')
      const edit=el('summary','edit',t('Usar otra tasa','Use a custom rate'))
      edit.prepend(icon('nib',16))
      const manualName=el('span','sub')
      const custom=numeric(t('Valor de un yen','Value of one yen'),draft.manual[draft.currency]||'',true)
      manual.append(edit,group('pair',manualName,custom))
      const info=group('rate',rateLine,source)
      info.setAttribute('role','status')
      page.append(bill,inc,row,info,manual)
      let data,loading,value=null
      function fill(){
        const common=['COP','USD','EUR','MXN','PEN','CLP','ARS','GBP','BRL','CAD','AUD','KRW']
        const codes=[...new Set([draft.currency,...common,...Object.keys(data?.rates||{}).sort()])]
        const names=new Intl.DisplayNames(locale,{type:'currency'})
        currency.replaceChildren(...codes.map(code=>{
          const option=el('option','',code+' · '+names.of(code))
          option.value=code
          return option
        }))
        currency.value=draft.currency
      }
      function update(){
        const code=draft.currency,quote=data?.rates?.[code]
        const rate=manual.open?core.amount(custom.value,en):quote?.rate
        const valid=Number.isFinite(rate)&&rate>0
        const n=core.amount(amount.value,en)
        draft.amount=amount.value
        value=valid?core.convert(n,rate,draft.inverse):null
        from.textContent=draft.inverse?code:'JPY'
        to.textContent=draft.inverse?'JPY':code
        amount.setAttribute('aria-label',t('Importe en ','Amount in ')+from.textContent)
        amount.dataset.scale=amount.value.length>13?'xs':amount.value.length>9?'sm':'lg'
        const digits=draft.inverse?2:Math.max(2,new Intl.NumberFormat(locale,{style:'currency',currency:code}).resolvedOptions().maximumFractionDigits)
        fit(total,value===null?'—':value>0&&value<10**-digits?'< '+fmt(10**-digits):fmt(value,{maximumFractionDigits:digits}))
        const bad=n===null&&amount.value!==''
        amount.setAttribute('aria-invalid',String(bad))
        manualName.textContent='1 JPY = '+code
        rateLine.textContent=bad?t('Revisa el importe','Check the amount'):
          valid?'1 JPY = '+fmt(rate,{maximumSignificantDigits:7})+' '+code:
          manual.open?t('Escribe una tasa mayor que cero.','Enter a positive rate.'):
          loading?t('Consultando la tasa…','Getting the rate…'):t('Tasa no disponible','Rate unavailable')
        source.textContent=manual.open?t('Tasa manual · Solo para esta sesión','Custom rate · This session only'):
          quote?'Frankfurter · '+day(new Date(quote.date+'T12:00:00Z'))+(data.stale?t(' · Guardada',' · Cached'):''):
          loading?'':t('Actualiza o introduce la tasa manualmente.','Refresh or enter the rate manually.')
        swap.disabled=value===null||value>=1e15
        const sizes=draft.inverse?[1,10,100]:[100,1000,10000]
        if(inc.dataset.from!==from.textContent){
          inc.dataset.from=from.textContent
          inc.replaceChildren(...sizes.map(step=>button('action','+'+fmt(step),()=>{
            const before=core.amount(amount.value,en)??0
            amount.value=fmt(before+step,{useGrouping:false,maximumFractionDigits:8})
            update()
          })),button('action',t('Borrar','Clear'),()=>{amount.value='';update();amount.focus()},icon('clear',18)))
        }
      }
      async function load(refresh=false){
        if(loading)return
        loading=true
        reload.disabled=true
        update()
        let result
        try{result=await globalThis.webkit?.messageHandlers?.nekoPocket?.postMessage(refresh?'refresh':'rates')}catch{}
        if(current.aborted)return
        if(!currencyPicked&&!manual.open&&result?.currency)draft.currency=core.currency(prefs,result.currency)
        if(result&&Object.keys(result.rates||{}).length)data=result
        else if(data)data={...data,stale:true}
        loading=false
        reload.disabled=false
        fill()
        update()
      }
      amount.oninput=update
      currency.onchange=()=>{
        currencyPicked=true
        draft.currency=currency.value
        custom.value=draft.manual[draft.currency]||''
        if(!custom.value)manual.open=false
        update()
        prefs?.saveCurrency?.(draft.currency)
      }
      manual.ontoggle=()=>{if(!manual.open)delete draft.manual[draft.currency];update()}
      custom.oninput=()=>{draft.manual[draft.currency]=custom.value;update()}
      manual.open=!!custom.value
      fill()
      load()
    }

    function words(page){
      book??=NekoPocketJapanese(en)
      const input=field(t('Buscar una expresión','Search expressions'),'','search')
      input.placeholder=t('Busca «sugoi» o «genial»','Try “sugoi” or “amazing”')
      const list=el('div','entries')
      const clear=button('reset',t('Borrar','Clear'),()=>{input.value='';input.focus();refresh()},icon('close',15))
      const random=button('action',t('Sorpréndeme','Surprise me'),()=>{
        const pool=book.search('',category.value).filter(row=>row.id!==draft.word)
        const pick=pool[Math.floor(Math.random()*pool.length)]
        if(!pick)return
        draft.word=pick.id
        input.value=''
        refresh(pick)
      },icon('dice',21))
      const category=el('select','picker')
      category.setAttribute('aria-label',t('Categoría','Category'))
      for(const g of [{id:'',label:t('Todas las expresiones','All expressions')},...book.groups]){
        const option=el('option','',g.label)
        option.value=g.id
        category.append(option)
      }
      function refresh(pick){
        const rows=book.search(input.value,category.value)
        clear.hidden=!input.value
        list.replaceChildren()
        if(!rows.length)list.append(el('p','note',t('Prueba con otra palabra o categoría.','Try another word or category.')))
        if(pick)rows.unshift(rows.splice(rows.indexOf(pick),1)[0])
        for(const row of rows){
          const entry=el('details','word')
          const summary=el('summary','line')
          const jp=el('b','jp',row.jp)
          jp.lang='ja'
          summary.append(group('phrase',jp,el('small','roman',row.romaji)),el('span','meaning',row.meaning),icon('down',14))
          entry.append(summary,el('p','note',row.note))
          entry.open=row===pick
          list.append(entry)
        }
      }
      input.oninput=()=>refresh()
      category.onchange=()=>refresh()
      page.append(group('finder',icon('search',18),input,clear),group('pair',group('select',category,icon('down',16)),random),list)
      refresh()
    }

    function stepper(label,start,min,max,change,step=1,twoDigits=false){
      const input=numeric(label,twoDigits?pad(start):start)
      input.maxLength=String(max).length
      function adjust(delta){
        const n=Math.max(min,Math.min(max,(value()??start)+delta))
        input.value=twoDigits?pad(n):n
        update()
      }
      function value(){
        const n=Number(input.value)
        return /^\d+$/.test(input.value)&&n>=min&&n<=max?n:null
      }
      function update(){
        const n=value()
        input.setAttribute('aria-invalid',String(n===null))
        minus.disabled=n===min
        plus.disabled=n===max
        change()
      }
      const minus=button('adjust',t('Reducir ','Decrease ')+label,()=>adjust(-step),'−')
      const plus=button('adjust',t('Aumentar ','Increase ')+label,()=>adjust(step),'+')
      minus.disabled=start===min
      plus.disabled=start===max
      input.oninput=update
      input.onblur=()=>{if(twoDigits&&value()!==null)input.value=pad(value())}
      input.onkeydown=event=>{
        if(['ArrowUp','ArrowDown'].includes(event.key)){
          event.preventDefault()
          adjust(event.key==='ArrowUp'?step:-step)
        }
      }
      return {node:group('steps',minus,input,plus),value}
    }

    function clock(page,current){
      const live=group('pair'),now=button('action',t('Ahora','Now'),()=>reset())
      const date=field(t('Fecha en Japón','Date in Japan'),'','date')
      const result=output(),subtitle=el('span','detail'),next=el('p','note')
      const zone=Intl.DateTimeFormat().resolvedOptions().timeZone?.split('/').pop().replaceAll('_',' ')
      const local=group('print',el('span','small',zone||t('Hora local','Local time')),result,subtitle)
      let h,m
      function update(){
        const when=core.broadcast(date.value,h.value(),m.value())
        result.textContent=when?localTime(when):'—'
        subtitle.textContent=when?when.toLocaleDateString(locale,{weekday:'long',day:'numeric',month:'long',year:'numeric'}):t('Revisa la fecha y la hora.','Check the date and time.')
        next.textContent=when&&h.value()>=24?
          t('En Tokio es el día siguiente a las ','In Tokyo that’s the following day at ')+pad(h.value()-24)+':'+pad(m.value())+'.':
          t('Para los estrenos de madrugada puedes escribir horas como 25:30.','For late-night releases you can enter times like 25:30.')
      }
      function reset(){
        const tokyo=core.tokyoNow()
        date.value=tokyo.slice(0,10)
        h=stepper(t('Horas','Hours'),+tokyo.slice(11,13),0,47,update,1,true)
        m=stepper(t('Minutos','Minutes'),+tokyo.slice(14),0,59,update,1,true)
        live.replaceChildren(h.node,el('b','colon',':'),m.node)
        update()
      }
      date.onchange=update
      const tokyo=el('strong','tokyo')
      function tick(){tokyo.textContent=t('Tokio','Tokyo')+' · '+core.tokyoNow().slice(11)+' JST'}
      tick()
      const timer=setInterval(tick,15000)
      current.addEventListener('abort',()=>clearInterval(timer),{once:true})
      page.append(group('pair',tokyo,now),date,live,local,next)
      reset()
    }

    function marathon(page,current){
      const initial=playback(),movie=initial.standalone
      const result=output(),description=el('span','detail'),note=el('p','note')
      const count=stepper(t('Episodios','Episodes'),draft.count,1,99,update)
      const gap=stepper(t('Descanso en minutos','Break in minutes'),draft.gap,0,60,update,5)
      const minutes=stepper(t('Duración en minutos','Length in minutes'),movie?90:24,1,600,update)
      const manual=group('pair',el('span','caption',t('Duración (min)','Length (min)')),minutes.node)
      const progress=el('span','detail')
      page.append(group('print',el('span','small',t('Terminarías a las','You’d finish at')),result,description),manual)
      if(!movie)page.append(
        group('pair',el('span','caption',t('Episodios en total','Episodes in total')),count.node),
        group('pair',el('span','caption',t('Pausa entre episodios (min)','Break between episodes (min)')),gap.node))
      page.append(progress,note)
      function update(){
        const {duration,position,speed}=playback()
        manual.hidden=duration>0
        const length=duration||minutes.value()*60
        const episodes=movie?1:count.value(),pause=movie||episodes===1?0:gap.value()
        gap.node.parentNode?.toggleAttribute('hidden',episodes===1)
        if(!movie&&episodes)draft.count=episodes
        if(!movie&&episodes!==1&&pause!==null)draft.gap=pause
        const seconds=core.marathon({duration:length,position,speed,count:episodes,gap:pause})
        const finish=new Date(Date.now()+seconds*1000)
        const total=Math.ceil(seconds/60)
        result.textContent=seconds===null?'—':localTime(finish)
        description.textContent=seconds===null?t('Revisa los valores.','Check the values.'):
          (total>=60?Math.floor(total/60)+' h ':'')+total%60+' min · '+finish.toLocaleDateString(locale,{weekday:'short',day:'numeric',month:'short'})
        progress.textContent=(duration?t('Desde este punto','From here'):t('Duración estimada','Estimated length'))+
          ' · '+Math.round(length/60)+' min · '+fmt(speed)+'×'
        note.textContent=movie?t('El cálculo usa la velocidad del vídeo.','The estimate uses the video speed.'):
          t('Incluye el episodio actual. Los siguientes se estiman con la misma duración.','Includes this episode and assumes the others are the same length.')
      }
      update()
      const timer=setInterval(update,5000)
      current.addEventListener('abort',()=>clearInterval(timer),{once:true})
    }

    function numbers(page){
      const number=numeric(t('Número entero','Whole number'),draft.number)
      number.id='npk-number'
      const result=output(),reading=el('span','detail')
      result.lang='ja'
      const units=group('actions')
      for(const [unit,n] of [['千',1000],['万',10000],['億',100000000]]){
        units.append(button('action',unit+' · '+fmt(n),()=>{number.value=String(n);update()},el('b','jp',unit),el('small','',fmt(n))))
      }
      const send=button('cta',t('Convertir desde yenes','Convert from yen'),()=>{
        draft.amount=draft.number
        draft.inverse=false
        show('yen')
      },art('yen',31),t('Convertir desde yenes','Convert from yen'),icon('right',16))
      function update(){
        draft.number=number.value
        const text=core.numeral(core.amount(number.value,en))
        fit(result,text?.kanji||'—')
        reading.textContent=text?.reading||t('Escribe un entero de hasta 12 cifras.','Enter up to 12 whole digits.')
        send.disabled=!text
      }
      number.oninput=update
      const label=el('label','caption',t('Escribe un número','Enter a number'))
      label.htmlFor=number.id
      page.append(label,number,group('print',result,reading),units,send)
      update()
    }

    function calendar(page){
      const date=field(t('Fecha','Date'),core.tokyoNow().slice(0,10),'date')
      date.min='1873-01-01'
      date.max=core.tokyoNow().slice(0,10)
      const result=output(),name=el('span','detail')
      result.lang='ja'
      const explanation=el('p','note')
      function update(){
        const when=date.value<=date.max?core.era(date.value):null
        result.textContent=when?.jp||'—'
        name.textContent=when?when.name+' · '+t('año ','year ')+when.year:t('Elige una fecha desde 1873 hasta hoy.','Choose a date from 1873 through today.')
        explanation.textContent=when?t('En esta era, el primer año corresponde a ','The first year of this era corresponds to ')+
          (+date.value.slice(0,4)-when.year+1)+t('. Se escribe 元年 (gannen). La era puede cambiar a mitad del año.','. It’s written 元年 (gannen). An era can change midyear.'):''
      }
      date.id='npk-date'
      const label=el('label','caption',t('Fecha del calendario gregoriano','Gregorian date'))
      label.htmlFor=date.id
      const reverse=el('details','manual')
      const edit=el('summary','edit',t('Tengo el año japonés','I know the Japanese year'))
      edit.prepend(icon('order',17))
      const select=el('select','picker'),pick=group('pair'),western=el('output','year')
      select.setAttribute('aria-label',t('Era japonesa','Japanese era'))
      const eras=core.eras(date.max)
      for(const range of eras){
        const option=el('option','',range.name)
        option.value=range.name
        select.append(option)
      }
      function selectEra(){
        const range=eras[select.selectedIndex]
        const year=stepper(t('Año de la era','Era year'),range.min,range.min,range.max,render)
        function render(){
          const value=year.value()
          western.textContent=value===null?t('Elige un año del ','Choose a year from ')+range.min+' – '+range.max:
            range.jp+(value===1?'元':value)+'年   →   '+(range.start+value-1)
        }
        pick.replaceChildren(group('select',select,icon('down',15)),year.node)
        render()
      }
      if(eras.length)selectEra()
      select.onchange=selectEra
      reverse.append(edit,pick,western)
      reverse.hidden=!eras.length
      date.onchange=update
      page.append(label,date,group('print',result,name),explanation,reverse)
      update()
    }
    return {open,close:()=>{if(dialog.open)close()}}
  }
})()
