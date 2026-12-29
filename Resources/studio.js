;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const A=NekoAvatars,T=NekoTaste
  const defaultBook={active:'main',profiles:[{id:'main',name:uiText('Mi perfil'),avatar:0,color:0}]}
  function create(api){
    const {el,btn,icon,state,pack,persist,pic,cover,saved,toggle,overlays,bar,main,quick}=api
    let book=globalThis.profileBook||defaultBook
    const copy=(es,en)=>globalThis.NekoLocale?.english?en:es
    const primaryID=()=>book.primary||'main'
    const profile=()=>book.profiles.find(row=>row.id===book.active)||book.profiles[0]
    const call=(key,value)=>Promise.resolve().then(()=>window.webkit.messageHandlers[key].postMessage({
      profileID:book.active,session:globalThis.nekoSession,value
    }))
    const radar=NekoRadar.create({state,data:api.data,call,update:api.updateRadar})
    const knowledge=globalThis.NekoKnowledge?.create({call,state,busy:api.busy})
    const brain=NekoCurator.create({...api,call,radar,knowledge,
      saveSelection:item=>{
        if(!T.allowed(item))return null
        if(saved(item))return 'already'
        toggle(item)
        if(!saved(item))return null
        dirty=true
        for(const button of document.querySelectorAll('.ns-save'))button.update?.()
        return 'saved'
      },
      direct:async request=>JSON.parse(await call('companion',JSON.stringify(request)))})
    const chatEnabled=brain.available
    let welcome=null
    function introduce(again=false){
      if(welcome||locked||!again&&state.onboardingDone)return
      minimize()
      if(layer)close()
      api.prepare()
      main.inert=bar.inert=true
      const finish=result=>{
        welcome=null
        main.inert=bar.inert=false
        state.onboardingDone=true
        if(result){
          state.genres=result.genres
          state.avoidGenres=result.avoid
          state.preferredFormat=result.format
          state.likes=result.likes.filter(T.allowed).slice(0,200)
          state.dislikes=state.dislikes.filter(item=>!state.likes.some(l=>T.same(l,item)))
          brain.forget()
          dirty=true
        }
        persist();flush()
        if(again)open('profile')
        else profileButton.focus({preventScroll:true})
        if(result){
          api.notice(uiText('Guardado en ')+profile().name)
          if(!again&&state.likes.length){
            const n=job
            const live=()=>n===job&&!layer&&!welcome&&!api.busy()
            brain.enrich(live).then(()=>{if(live())api.changed()}).catch(()=>{})
          }
        }
        api.timeline()
      }
      welcome=NekoWelcome.open({...api,profile:profile(),revisiting:again,call,finish,radar,knowledge,preview:brain.top})
      api.timeline()
    }
    const avatar=(p,size,play=false)=>A.draw(p.avatar,p.color,size,play)
    const mika=(size,mood)=>A.mika(profile().color,size,mood)
    const profileButton=document.querySelector('#profile')
    const askButton=document.querySelector('#askMika')
    const iconButton=(name,fn,glyph,size=18,cls='')=>btn('ns-icon '+cls,name,fn,glyph,size,false)
    const up=(b,on)=>b.setAttribute('aria-pressed',String(on))
    let layer,dialog,pane,sidebar,tab,priorFocus,editing,locked=false,job=0,draft='',dirty=false
    let editFromList=false
    let thread=state.rememberChat?state.conversation.slice():[]
    function brand(){
      const p=profile()
      document.documentElement.style.setProperty('--accent',A.colors[p.color])
      profileButton.replaceChildren(avatar(p,37),icon('gear',15))
      profileButton.setAttribute('aria-label',p.name+uiText(' · Perfil y preferencias'))
      const badge=A.cameo(p.color,26)
      const trail=el('i','mp-orbit')
      trail.setAttribute('aria-hidden','true')
      askButton.replaceChildren(badge,el('span','','Mika'),trail)
      askButton.onpointerenter=e=>{if(e.pointerType==='mouse')A.react(badge,'wink')}
      askButton.title=uiText('Preguntar a Mika (⌘J)')
      askButton.setAttribute('aria-label',askButton.title)
      globalThis.nekoMikaPresence?.refresh()
    }
    function header(node){
      const p=profile()
      const row=btn('ns-settings-user',p.name+uiText(' · Perfil y preferencias'),()=>open('profile'),'',0,false)
      const info=el('span')
      info.append(el('strong','',p.name),el('small','',uiText('Mi perfil y mis gustos')))
      row.append(avatar(p,44),info,icon('right',17))
      row.title=p.name+uiText(' · Perfil y preferencias')
      node.append(row)
      const actions=el('div','ns-settings-links')
      actions.append(btn('',uiText('Perfiles'),()=>open('manage'),'viewers',17),btn('','Mika',()=>open('chat'),'glint',17))
      node.append(actions)
    }
    function side(){
      const offset=sidebar.querySelector('.ns-switches')?.scrollTop||0
      sidebar.replaceChildren()
      const p=profile()
      const card=el('div','ns-id')
      const info=el('div')
      info.append(el('small','',uiText('Perfil activo')),el('strong','',p.name))
      info.title=p.name
      card.append(avatar(p,45),info)
      const links=el('div','ns-nav')
      links.setAttribute('role','group')
      links.setAttribute('aria-label',uiText('Secciones del perfil'))
      NekoWelcome.navigate(links)
      for(const [key,title,glyph] of [['profile',uiText('Mi perfil'),'user'],['chat','Mika','glint'],['manage',uiText('Perfiles'),'viewers']]){
        const entry=btn('ns-link',title,()=>{
          if(key!==tab)go(key)
          else if(tab==='chat')input.focus({preventScroll:true})
          else pane.scrollTop=0
        },glyph,20)
        entry.dataset.tab=key
        if(tab===key||key==='manage'&&tab==='edit')entry.setAttribute('aria-current','page')
        if(key==='chat'&&chatEnabled())entry.append(el('small','',uiText('IA')))
        links.append(entry)
      }
      const group=el('div','ns-switches')
      group.setAttribute('role','group')
      group.setAttribute('aria-label',uiText('Cambiar de perfil'))
      NekoWelcome.navigate(group)
      const others=book.profiles.filter(row=>row.id!==book.active)
      if(others.length)group.append(el('small','ns-eyebrow',uiText('Cambiar a')))
      for(const row of others){
        const b=btn('ns-switch',row.name,()=>change({action:'switch',id:row.id}))
        b.dataset.id=row.id
        b.title=row.name
        b.prepend(avatar(row,30));group.append(b)
      }
      if(book.profiles.length<8)group.append(btn('ns-switch ns-add',uiText('Crear perfil'),()=>go('edit'),'plus',19))
      const bottom=btn('ns-link ns-prefs',uiText('Preferencias'),()=>{close();api.preferences()},'gear',19)
      sidebar.append(card,links)
      // The full chooser already lists every profile and its create action.
      if(tab!=='manage'&&tab!=='edit')sidebar.append(group)
      sidebar.append(bottom)
      group.scrollTop=offset
    }
    const profileTitle=(copy,small,title,detail)=>{
      copy.append(el('div','ns-eyebrow',small),el('h2','',title))
      if(detail)copy.append(el('p','ns-muted',detail))
    }
    let insight,stopAccount
    function cancel(){
      stopAccount?.()
      stopAccount=null
      ++job
      if(chatDialog===dialog)detachChat()
    }
    function open(to='profile',message='',reference=null){
      if(locked||welcome)return
      if(to==='chat'&&globalThis.nekoMikaPresence?.chat){
        if(layer)close()
        openCompanion(message,reference)
        return
      }
      if(globalThis.nekoMikaPresence?.visible)globalThis.nekoMikaPresence.minimize()
      minimize()
      if(!layer){
        priorFocus=document.activeElement
        api.prepare()
        layer=el('div','ns-shade')
        dialog=el('section','ns-studio')
        dialog.setAttribute('role','dialog')
        dialog.setAttribute('aria-modal','true')
        sidebar=el('aside','ns-side')
        pane=el('div','ns-pane')
        const exit=iconButton(uiText('Cerrar panel'),()=>close(),'close',18,'ns-dismiss')
        dialog.append(sidebar,pane,exit)
        layer.append(dialog)
        layer.onmousedown=e=>{if(e.target===layer)close()}
        overlays.append(layer)
        main.inert=bar.inert=true
        api.timeline()
      }
      go(to)
      if(message&&to==='chat')startMessage(message,reference)
    }
    function close(){
      if(!layer||locked)return
      if(tab==='chat'&&state.rememberChat)keepDraft()
      cancel()
      layer.remove()
      layer=dialog=sidebar=pane=null
      main.inert=bar.inert=false
      if(!companion&&!state.rememberChat)forgetTemporary()
      flush()
      const trigger=priorFocus?.isConnected&&priorFocus!==document.body?priorFocus:tab==='chat'?askButton:profileButton
      trigger?.focus({preventScroll:true})
      api.timeline()
    }
    function go(to,person=null){
      if(!layer||locked)return
      if(to==='chat'&&globalThis.nekoMikaPresence?.chat){open(to);return}
      if(tab==='chat'&&pane.querySelector('.ns-input'))keepDraft()
      cancel()
      editFromList=to==='edit'&&tab==='manage'
      tab=to;editing=person
      delete dialog.dataset.review
      dialog.dataset.page=to
      dialog.setAttribute('aria-label',({profile:uiText('Mi perfil'),chat:uiText('Mika · Asistente'),manage:uiText('Administrar perfiles'),edit:person?uiText('Editar perfil'):uiText('Crear perfil')})[to])
      side()
      pane.removeAttribute('style')
      pane.replaceChildren()
      pane.scrollTop=0
      if(to==='profile')dashboard()
      if(to==='manage')manage()
      if(to==='edit')editor(person)
      if(to==='chat')mountChat(dialog,pane)
      const focus=pane.querySelector('input')||sidebar.querySelector('[aria-current=page]')
      focus?.focus({preventScroll:true})
    }
    function key(e){
      if(e.isComposing||e.defaultPrevented)return
      if(e.key==='Escape'){
        e.preventDefault()
        const cancel=pane.querySelector('.ns-confirm .ns-quiet,.ns-removal .ns-quiet')
        if(cancel)cancel.click()
        else back()
      }else NekoWelcome.moveFocus(dialog,e)
    }
    function back(){
      if(!layer||locked)return
      if(dialog.classList.contains('thinking')){stop();return}
      if(dialog.dataset.review){pane.querySelector('.ns-removal .ns-quiet')?.click();return}
      if(tab==='edit')go(!editFromList&&editing?.id===book.active?'profile':'manage')
      else if(tab==='profile'&&pane.querySelector('.ns-edit-genres[aria-expanded=true]'))pane.querySelector('.ns-edit-genres').click()
      else if(tab==='manage'&&pane.querySelector('.ns-house-actions [aria-pressed=true]'))pane.querySelector('.ns-house-actions [aria-pressed=true]').click()
      else close()
    }
    async function change(data,after){
      if(locked||!layer)return
      if(['switch','reset','delete','create'].includes(data.action))resetChat()
      locked=true
      dialog.inert=true
      dialog.setAttribute('aria-busy','true')
      const old=book.active
      try{
        book=JSON.parse(await call('profiles',JSON.stringify({...data,active:old})))
        if(book.active!==old){
          layer.classList.add('ns-leaving')
          return
        }
        globalThis.profileBook=book
        locked=false
        brand()
        dirty=true
        dialog.inert=false
        if(['reset','delete'].includes(data.action))window.dispatchEvent(new Event('nekoProfilesRemoved'))
        if(after)after()
        else if(['startup','primary'].includes(data.action)){
          go('manage')
          const target=data.action==='primary'?'.ns-set-main':'.ns-startup [aria-pressed=true]'
          pane.querySelector(target)?.focus()
        }else go(!editFromList&&data.id===book.active?'profile':'manage')
        const tip=pane.querySelector('.ns-chooser [role=status]')
        if(tip){
          if(data.action==='primary')tip.textContent=copy('Al abrir Neko en este dispositivo se iniciará el perfil de ','When Neko starts on this device, it will open the profile of ')+book.profiles.find(row=>row.id===primaryID()).name+'.'
          if(data.action==='reset')tip.textContent=copy('Perfil restablecido. Podrás configurarlo al entrar.','Profile reset. Set it up the next time you use it.')
          if(data.action==='delete')tip.textContent=copy('Perfil eliminado de este dispositivo.','Profile deleted from this device.')
        }
      }catch(error){
        locked=false
        const msg=pane.querySelector('.ns-error')||el('div','ns-error')
        msg.setAttribute('role','alert')
        msg.textContent=String(error?.message||error||uiText('No se pudo guardar el perfil.')).replace(/^Error:\s*/,'')
        if(!msg.parentNode)pane.prepend(msg)
        dialog.inert=false
        pane.querySelector('.ns-removal .ns-quiet,.ns-name,.ns-switch,.ns-face')?.focus({preventScroll:true})
        msg.scrollIntoView({block:'nearest'})
      }finally{
        if(dialog&&!locked){dialog.inert=false;dialog.removeAttribute('aria-busy')}
      }
    }
    function manage(){
      const wrap=el('div','ns-chooser')
      const heading=el('h2','')
      heading.id='ns-who'
      const grid=NekoWelcome.navigate(el('div','ns-people'))
      grid.setAttribute('role','group')
      grid.setAttribute('aria-labelledby',heading.id)
      const actions=el('div','ns-house-actions')
      actions.setAttribute('role','group')
      actions.setAttribute('aria-label',uiText('Administrar perfiles'))
      let mode='view'
      function selectMode(next,event){
        mode=next===mode?'view':next
        paint()
        if(mode==='view')event.currentTarget.focus()
        else if(!event.detail)grid.querySelector('.ns-face')?.focus()
        else if(heading.getBoundingClientRect().top<pane.getBoundingClientRect().top)heading.scrollIntoView({block:'start'})
      }
      const edit=btn('ns-edit-mode','',event=>selectMode('edit',event))
      const select=btn('ns-set-main','',event=>selectMode('primary',event))
      actions.append(edit)
      if(book.profiles.length>1)actions.append(select)
      const settings=el('div','ns-house-settings')
      if(api.openAccount){
        const label=copy('Mi cuenta y dispositivos','My account & devices')
        const account=btn('ns-house-sync',label,()=>{close();api.openAccount()},'linkedDevices',21)
        const name=profile().name
        account.setAttribute('aria-label',label+' · '+name)
        account.append(el('small','',name),icon('right',15))
        settings.append(account)
      }
      const choices=book.profiles.map(row=>{
        const own=row.id===book.active
        const pick=btn('ns-face',row.name,()=>{
          if(mode==='edit')go('edit',row)
          else if(mode==='primary')change({action:'primary',id:row.id})
          else if(own)go('profile')
          else change({action:'switch',id:row.id})
        })
        pick.style.setProperty('--person',A.colors[row.color])
        pick.dataset.id=row.id
        const portrait=el('i','ns-portrait')
        portrait.append(avatar(row,112,own))
        const badge=el('i','ns-badge')
        portrait.append(badge)
        pick.prepend(portrait)
        const caption=el('small')
        pick.append(caption)
        grid.append(pick)
        return {pick,badge,caption,row,own}
      })
      if(choices.length<8){
        const add=btn('ns-create',uiText('Crear perfil'),()=>go('edit'))
        const ink=el('i','ns-portrait')
        ink.append(icon('plus',34))
        add.prepend(ink)
        grid.append(add)
      }
      const tip=el('p','ns-muted')
      tip.setAttribute('role','status')
      const options=el('div','ns-startup')
      const launch=copy('Al abrir Neko','When Neko opens')
      options.setAttribute('role','group')
      options.setAttribute('aria-label',launch)
      const prompt=el('strong','',launch)
      prompt.prepend(icon('home',20))
      options.append(prompt)
      for(const pinned of [true,false]){
        const choice=btn(pinned?'ns-start-main':'ns-start-last',pinned?copy('Principal','Primary'):copy('Último usado','Last used'),()=>{
          if(pinned!==!!book.openPrimary)change({action:'startup',openPrimary:pinned})
        },pinned?'fullStar':'history',15)
        up(choice,pinned===!!book.openPrimary)
        options.append(choice)
      }
      const reset=btn('ns-reset-device',copy('Restablecer Neko en este dispositivo','Reset Neko on this device'),()=>review('resetDevice',null,reset),'refresh',16)
      settings.append(options,reset)
      function paint(){
        const choosing=mode==='primary',modifying=mode==='edit'
        grid.classList.toggle('ns-modifying',modifying)
        const add=grid.querySelector('.ns-create')
        if(add)add.hidden=choosing
        edit.hidden=choosing
        select.hidden=modifying
        settings.hidden=mode!=='view'
        options.hidden=choices.length<2
        reset.hidden=mode!=='view'
        heading.textContent=choosing?copy('¿Cuál será el principal?','Set primary profile'):modifying?copy('¿A quién quieres editar?','Edit a profile'):copy('¿Quién va a ver anime?','Who’s watching?')
        tip.textContent=choosing?copy('Elige un perfil para abrirlo al iniciar Neko en este dispositivo. Seguirás usando tu perfil actual.','Choose a profile to open when Neko starts on this device. You’ll stay in your current profile for now.'):
          modifying?copy('Elige un perfil para editarlo, restablecerlo o eliminarlo.','Choose a profile to edit, reset or delete.'):
          copy('Cualquiera que use este dispositivo puede cambiar de perfil.','Anyone using this device can switch profiles.')
        for(const [button,active,title,glyph] of [[edit,modifying,copy('Editar perfiles','Edit profiles'),'profilePen'],[select,choosing,copy('Cambiar principal','Change primary'),'profileStar']]){
          const label=active?(choosing?uiText('Cancelar'):copy('Listo','Done')):title
          button.setAttribute('aria-label',label)
          up(button,active)
          button.replaceChildren(icon(active?(choosing?'close':'check'):glyph,active?18:24),el('span','',label))
        }
        for(const {pick,badge,caption,row,own} of choices){
          const main=row.id===primaryID()
          const action=choosing?copy('Hacer principal','Make primary'):modifying?uiText('Editar perfil'):own?uiText('Mi perfil'):uiText('Cambiar perfil')
          const note=[main&&copy('Principal','Primary'),own&&uiText('En uso')].filter(Boolean).join(' · ')
          pick.title=[action,row.name,note].filter(Boolean).join(' · ')
          pick.setAttribute('aria-label',pick.title)
          if(own)pick.setAttribute('aria-current','true')
          pick.toggleAttribute('data-primary',main)
          badge.hidden=!modifying&&!own
          badge.replaceChildren(icon(modifying?'nib':'check',18))
          caption.replaceChildren(...(main?[icon('fullStar',13),copy('Principal','Primary')]:[note]))
        }
      }
      paint()
      wrap.append(heading,grid,actions,tip,settings)
      pane.append(wrap)
    }

    // Present the exact scope before constructing a destructive bridge request.
    // Keep an in-progress edit intact if the user returns to it.
    function review(action,person,trigger){
      const all=action==='resetDevice',remove=action==='delete'
      const view=el('section','ns-removal')
      const title=all?copy('¿Restablecer Neko?','Reset Neko?'):
        remove?copy('¿Eliminar este perfil?','Delete this profile?'):copy('¿Restablecer este perfil?','Reset this profile?')
      const previous=dialog.getAttribute('aria-label')
      const offset=pane.scrollTop
      const content=[...pane.childNodes]
      const cancel=btn('ns-quiet',uiText('Cancelar'),()=>{
        pane.replaceChildren(...content)
        pane.scrollTop=offset
        dialog.setAttribute('aria-label',previous)
        delete dialog.dataset.review
        trigger.focus({preventScroll:true})
      })
      dialog.dataset.review=action
      dialog.setAttribute('aria-label',title)
      const subject=el('div','ns-reset-subject')
      if(all){
        const group=el('div','ns-reset-faces')
        for(const row of book.profiles)group.append(avatar(row,35))
        subject.append(group,el('strong','',book.profiles.map(row=>row.name).join(' · ')))
      }else subject.append(avatar(person,40),el('strong','',person.name))
      profileTitle(view,copy('Solo en este dispositivo','Only on this device'),title)
      view.append(subject)
      const losses=all?copy('Se borrarán todos los perfiles, sus listas, historial, gustos, chats, descargas y ajustes locales. Neko volverá a la configuración inicial.','All profiles, lists, history, preferences, chats, downloads and local settings will be removed. Neko will return to initial setup.'):
        copy('Se borrarán la lista, el historial, los gustos, el chat, las descargas y los ajustes locales de este perfil.','This profile’s list, history, preferences, chat, downloads and local settings will be removed.')
      const statement=el('p','',losses)
      if(!all&&!remove)statement.append(' '+copy('Conservarás su nombre, avatar y color.','Its name, avatar and color will stay the same.'))
      if(remove&&person.id===book.active)statement.append(' '+copy('Pasarás al perfil principal.','You’ll switch to the primary profile.'))
      const notice=el('div','ns-reset-warning')
      notice.append(icon('shield',20),el('p','',copy('Las cuentas en la nube se conservan. Se desconectarán los perfiles afectados. Antes de continuar, guarda sus claves de recuperación o comprueba que tienes acceso en otro dispositivo.','Cloud accounts are preserved. Affected profiles will be disconnected. Before continuing, save their recovery keys or make sure you have access on another device.')))
      view.append(statement,notice)
      const message=el('div','ns-error')
      message.setAttribute('role','alert')
      const controls=el('div','ns-actions')
      const keyword=copy('BORRAR','RESET')
      const field=el('input','ns-name')
      const confirm=btn('ns-danger ns-confirm-reset',all?copy('Borrar y reiniciar','Erase and restart'):remove?uiText('Eliminar perfil'):copy('Restablecer perfil','Reset profile'),()=>{
        if(all&&field.value.trim()!==keyword)return
        change(all?{action,ids:book.profiles.map(row=>row.id),confirm:true,confirmation:'RESET'}:{action,id:person.id,confirm:true})
      },all||remove?'clear':'refresh',17)
      if(all){
        const label=el('label','ns-reset-label',copy('Escribe BORRAR para confirmar. Esta acción es irreversible.','Type RESET to confirm. This action cannot be undone.'))
        field.id=label.htmlFor='ns-reset-word'
        field.autocomplete='off'
        field.autocapitalize='characters'
        field.spellcheck=false
        field.setAttribute('enterkeyhint','done')
        field.setAttribute('autocorrect','off')
        confirm.disabled=true
        field.oninput=()=>{confirm.disabled=field.value.trim()!==keyword}
        view.append(label,field)
      }else view.append(el('p','ns-muted',copy('Esta acción es irreversible. Los otros perfiles se conservarán.','This action cannot be undone. Other profiles will be preserved.')))
      controls.append(cancel,confirm)
      view.append(message,controls)
      pane.replaceChildren(view)
      pane.scrollTop=0
      view.tabIndex=-1
      view.focus({preventScroll:true})
    }
    const createdLabel=person=>person?.created?uiText('Perfil creado el ')+person.created.split('-').reverse().join('/'):''
    function editor(person){
      const owner=person?.id===book.active
      const available=A.labels.findIndex((_,i)=>!book.profiles.some(p=>p.avatar===i))
      let avatarIndex=person?.avatar??Math.max(0,available),color=person?.color??A.defaultColor(avatarIndex)
      const title=person?uiText('Editar perfil'):uiText('Crear perfil')
      profileTitle(pane,createdLabel(person)||uiText('Perfiles'),title)
      const form=el('form','ns-editor')
      form.noValidate=true
      const line=el('div','ns-fields')
      const preview=btn('ns-preview','',()=>{avatars.reveal();showPreview(true)},'',0,false)
      const field=el('div','ns-name-field')
      const label=el('label','',uiText('Nombre'))
      const input=el('input','ns-name')
      input.id=label.htmlFor='ns-profile-name'
      input.type='text';input.autocomplete='off';input.value=person?.name||'';input.placeholder=uiText('¿Cómo te llamas?')
      input.maxLength=24;input.required=true
      field.append(label,input);line.append(preview,field)
      const showPreview=play=>{
        const name=A.labels[avatarIndex]
        preview.title=copy('Ver a ','Show ')+name
        preview.setAttribute('aria-label',preview.title)
        const badge=el('span','nv-badge')
        badge.append(icon('glint',17))
        preview.replaceChildren(A.draw(avatarIndex,color,84,play),badge)
      }
      const avatars=A.picker({el,btn,initial:avatarIndex,color,select:i=>{
        avatarIndex=i
        showPreview(true)
      }})
      const colors=NekoWelcome.navigate(el('div','ns-colors'))
      colors.setAttribute('role','group')
      colors.setAttribute('aria-label',uiText('Color de Neko'))
      const paint=()=>{
        pane.style.setProperty('--accent',A.colors[color])
        showPreview(true)
        for(const [i,b] of [...colors.children].entries()){
          up(b,i===color);b.replaceChildren()
          if(i===color)b.append(icon('check',18))
        }
      }
      const tones=[uiText('Naranja'),uiText('Rosa'),uiText('Violeta'),uiText('Azul'),uiText('Turquesa'),uiText('Verde'),uiText('Dorado'),'Coral']
      A.colors.forEach((hex,i)=>{
        const tone=btn('',tones[i],()=>{color=i;avatars.recolor(i);paint()},'',0,false)
        tone.style.setProperty('--tone',hex)
        colors.append(tone)
      })
      paint()
      const error=el('span','ns-error')
      error.id='ns-name-error'
      error.setAttribute('role','alert')
      field.append(error)
      input.setAttribute('aria-describedby',error.id)
      input.oninput=()=>{
        if(!input.value.trim())return
        input.removeAttribute('aria-invalid')
        error.textContent=''
      }
      const actions=el('div','ns-actions')
      const save=btn('ns-primary',person?uiText('Guardar cambios'):uiText('Crear y entrar'),()=>{},'check',18)
      save.type='submit'
      actions.append(btn('ns-quiet',uiText('Cancelar'),()=>go(owner&&!editFromList?'profile':'manage')),save)
      form.onsubmit=e=>{
        e.preventDefault()
        const name=input.value.trim()
        if(!name){
          input.setAttribute('aria-invalid','true')
          error.textContent=uiText('Escribe un nombre para este perfil.')
          input.focus()
          return
        }
        change({action:person?'edit':'create',id:person?.id,name,avatar:avatarIndex,color})
      }
      form.append(line,avatars.root,el('h3','',uiText('Color de Neko')),colors,actions)
      pane.append(form)
      if(!person)return
      const tools=el('section','ns-local-tools')
      function drawTools(){
        const main=person.id===primaryID()
        const row=el('div','ns-local-actions')
        const note=el('p','ns-muted')
        const reset=btn('ns-reset-profile',copy('Restablecer perfil','Reset profile'),()=>review('reset',person,reset),'refresh',16)
        if(!main){
          const make=btn('ns-make-primary',copy('Hacer principal','Make primary'),()=>change({action:'primary',id:person.id},()=>{
            drawTools()
            tools.querySelector('.ns-current-primary').focus({preventScroll:true})
          }),'fullStar',16)
          const remove=btn('ns-delete-profile',uiText('Eliminar perfil'),()=>review('delete',person,remove),'clear',16)
          row.append(make,reset,remove)
          note.textContent=copy('Si eliges este perfil como principal, se abrirá al iniciar Neko en este dispositivo.','Making this profile primary opens it when Neko starts on this device.')
        }else{
          const current=el('span','ns-current-primary')
          current.tabIndex=-1
          current.append(icon('fullStar',16),copy('Perfil principal','Primary profile'))
          row.append(current,reset)
          note.textContent=book.profiles.length>1?copy('Para eliminarlo, ve a Perfiles y elige otro en «Cambiar principal».','To delete it, go to Profiles and choose another under “Change primary”.'):
            copy('Puedes empezar de cero con este perfil o crear otro en Perfiles.','Start fresh with this profile or create another in Profiles.')
        }
        tools.replaceChildren(row,note)
      }
      drawTools()
      pane.append(tools)
    }
    function flush(){
      if(!dirty)return
      dirty=false
      api.changed()
    }
    function vote(item,key){
      const active=state[key].some(row=>T.same(item,row))
      for(const list of ['likes','dislikes'])state[list]=state[list].filter(row=>!T.same(item,row))
      if(!active){
        state[key].unshift(pack(item))
        state[key].length=Math.min(state[key].length,200)
      }
      dirty=true
      persist()
      for(const n of document.querySelectorAll('.ns-vote'))n.update?.()
    }
    function voteButton(item,key,compact=false){
      const name=key==='likes'?uiText('Me gusta'):uiText('No me interesa')
      const b=btn('ns-vote '+(compact?'ns-icon':''),name,()=>{
        vote(item,key)
        if(b.closest('.ns-answer')&&state[key].some(row=>T.same(item,row)))
          acknowledge(b,key==='likes'?'love':'wink')
      },key==='likes'?'heart':'eyeOff',17,!compact)
      b.dataset.vote=key
      b.update=()=>{
        const active=state[key].some(row=>T.same(row,item))
        up(b,active)
        const label=active?uiText('Quitar «')+name+'»':name
        b.title=label
        b.setAttribute('aria-label',label+' · '+item.title)
      }
      b.update()
      return b
    }
    function opinions(item,reviews){
      const line=el('div','ns-opinions')
      const similar=btn('ns-similar',uiText('Más como este'),()=>api.similar(item),'similar',18)
      similar.append(el('span','ns-short',uiText('Similares')))
      line.append(voteButton(item,'likes'),voteButton(item,'dislikes'),similar)
      const analyze=btn('nr-read',uiText('Análisis de Mika'),()=>{
        if(line.reader){
          line.reader.cancel()
          line.reader=null
          analyze.removeAttribute('aria-controls')
          analyze.setAttribute('aria-expanded','false')
          return
        }
        analyze.setAttribute('aria-expanded','true')
        line.reader=NekoRadar.reader({el,icon,item,reviews,line,radar,state,call,persist,accent:profile().color})
        analyze.setAttribute('aria-controls',line.reader.id)
        if(api.agent?.enabled()&&globalThis.NekoMikaGoals.safe(item)){
          document.getElementById(line.reader.id)?.querySelector('.nr-content')?.append(btn('ma-link',copy('Planear con Mika','Plan with Mika'),()=>api.agent.open({},item),'clock',16))
        }
      },'glint',17)
      analyze.setAttribute('aria-expanded','false')
      analyze.append(el('span','ns-short','Mika'),icon('down',12))
      line.append(analyze)
      return line
    }

    function dashboard(){
      const p=profile()
      const title=el('div','ns-cover')
      const info=el('div','ns-welcome')
      const created=createdLabel(p)
      const actions=el('div','ns-profile-actions')
      actions.append(btn('ns-outline',uiText('Editar perfil'),()=>go('edit',p),'nib',17),
        btn('nr-interview',uiText('Configurar con Mika'),()=>introduce(true),'glint',16))
      const caption=el('span','ns-eyebrow',created||uiText('En este Mac'))
      info.append(caption,el('h2','',p.name),actions)
      const badge=el('div','ns-crest')
      badge.setAttribute('aria-hidden','true')
      badge.append(avatar(p,212))
      title.append(avatar(p,106,true),info,badge)
      const stats=el('div','ns-stats')
      const summary=el('div','ns-overview')
      const reason=el('p')
      reason.setAttribute('role','status')
      const explore=btn('ns-more',uiText('Ver sugerencias'),()=>open('chat',uiText('Recomiéndame algo según mis gustos')),'right',16)
      const paused=new Set()
      const formats={any:uiText('Ambos'),series:uiText('Series'),movie:uiText('Películas')}
      const preferences=[
        {key:'genres',label:uiText('Priorizar'),heading:uiText('Favoritos'),glyph:'heart'},
        {key:'avoidGenres',label:uiText('Evitar'),heading:uiText('Evitar'),glyph:'eyeOff'}
      ]
      let last=null,tip=null
      const undo=btn('ns-undo',uiText('Deshacer'),()=>{
        if(!last)return
        const {before,trigger}=last
        Object.assign(state,before)
        last=null
        save()
        const target=trigger?.offsetWidth?trigger:edit
        target.focus({preventScroll:true})
        target.scrollIntoView({block:'nearest'})
      },'back',16)
      const accept=btn('ns-apply',uiText('Aplicar sugerencia'),()=>{
        if(!tip)return
        const {key,value}=tip
        const trigger=key==='genres'?edit:formatChoices.querySelector('[data-format="'+value+'"]')
        apply(key,value,trigger)
        undo.focus({preventScroll:true})
      },'plus',16)
      const formatRow=el('div','ns-row-title ns-formats')
      const formatChoices=NekoWelcome.navigate(el('div','ns-segment'))
      formatChoices.setAttribute('role','group')
      formatChoices.setAttribute('aria-label',uiText('Formato favorito'))
      for(const [value,label] of Object.entries(formats)){
        const choose=btn('ns-format',label,()=>apply('preferredFormat',value,choose))
        choose.dataset.format=value
        formatChoices.append(choose)
      }
      formatRow.append(el('h3','',uiText('Formato favorito')),formatChoices)

      const genres=el('section','ns-genres')
      const header=el('div','ns-row-title')
      const overview=el('div','ns-genre-summary')
      const editor=el('div','ns-genre-editor')
      editor.id='ns-genre-editor'
      editor.hidden=true
      const edit=btn('ns-edit-genres',uiText('Editar géneros'),()=>{
        const show=editor.hidden
        editor.hidden=!show
        overview.hidden=show
        edit.setAttribute('aria-expanded',String(show))
        const label=show?uiText('Hecho'):uiText('Editar géneros')
        edit.setAttribute('aria-label',label)
        edit.replaceChildren(icon(show?'check':'nib',16),el('span','',label))
        placeUndo()
        if(!show)edit.focus({preventScroll:true})
        if(show&&summary.getBoundingClientRect().bottom>pane.getBoundingClientRect().bottom)
          header.scrollIntoView({block:'start'})
        else header.scrollIntoView({block:'nearest'})
      },'nib',16)
      edit.setAttribute('aria-controls',editor.id)
      edit.setAttribute('aria-expanded','false')
      header.append(el('h3','',uiText('Mis géneros')),edit)
      const help=el('p','ns-genre-help',uiText('Vuelve a pulsar una opción para quitarla.'))
      help.id='ns-genre-help'
      const tags=NekoWelcome.navigate(el('div','ns-tags'))
      tags.setAttribute('role','group')
      tags.setAttribute('aria-label',uiText('Mis géneros'))
      tags.setAttribute('aria-describedby',help.id)
      const names=[...T.genres].sort((a,b)=>uiText(a).localeCompare(uiText(b),globalThis.NekoLocale?.language||'es'))
      const split=Math.ceil(names.length/2)
      for(const group of [names.slice(0,split),names.slice(split)]){
        const column=el('div','ns-genre-column')
        const headings=el('div','ns-genre-head')
        headings.setAttribute('aria-hidden','true')
        for(const {label} of preferences)headings.append(el('span','',label))
        column.append(headings)
        for(const g of group){
          const row=el('div','ns-genre-row')
          row.append(el('span','',uiText(g)))
          for(const {key,label,glyph} of preferences){
            const button=btn('ns-genre-choice',label+' '+uiText(g),()=>apply(key,g,button),glyph,18,false)
            button.dataset.genre=g
            button.dataset.key=key
            row.append(button)
          }
          column.append(row)
        }
        tags.append(column)
      }
      editor.append(help,tags)
      summary.append(reason,accept,explore)
      genres.append(header,overview,editor,summary)
      pane.append(title,stats,formatRow,genres)

      function placeUndo(){
        if(!last){undo.remove();return}
        const next=editor.hidden?explore:edit
        if(undo.nextElementSibling!==next)next.before(undo)
      }
      function choices(){
        for(const b of formatChoices.children)up(b,b.dataset.format===state.preferredFormat)
        for(const b of tags.querySelectorAll('button')){
          const {genre,key}=b.dataset
          const active=state[key].includes(genre)
          up(b,active)
          b.title=active?uiText('Quitar ')+uiText(genre):b.getAttribute('aria-label')
        }
        overview.replaceChildren()
        if(!state.genres.length&&!state.avoidGenres.length){
          overview.append(el('p','ns-genre-empty',uiText('Elige qué géneros quieres ver más y cuáles prefieres evitar.')))
          return
        }
        for(const {key,heading,glyph} of preferences){
          const row=el('div','ns-genre-line')
          row.dataset.key=key
          const label=el('strong')
          label.append(icon(glyph,17),el('span','',heading))
          const list=names.filter(g=>state[key].includes(g)).map(uiText)
          row.append(label,el('p',list.length?'':'ns-genre-empty',list.join(', ')||uiText('Sin preferencias')))
          overview.append(row)
        }
      }
      function apply(key,value,trigger){
        if(key==='preferredFormat'&&state.preferredFormat===value)return
        const patch=NekoSignals.change(state,key,value)
        if(!patch)return
        const before=Object.fromEntries(Object.keys(patch).map(k=>[k,state[k]]))
        const format=key==='preferredFormat'
        paused.add(format?'format':value)
        let message
        if(format)message=value==='any'?uiText('Series y películas tienen la misma prioridad.'):uiText('Mika dará prioridad a las ')+formats[value].toLowerCase()+'.'
        else if(patch[key].includes(value))message=key==='genres'?uiText('Añadiste ')+uiText(value)+uiText(' a tus géneros.'):uiText('Mika evitará ')+uiText(value).toLowerCase()+uiText(' en las sugerencias.')
        else message=key==='genres'?uiText('Quitaste ')+uiText(value)+uiText(' de tus géneros.'):uiText('Mika puede volver a sugerirte ')+uiText(value).toLowerCase()+'.'
        last={before,trigger,message}
        Object.assign(state,patch)
        save()
      }
      function save(){
        dirty=true
        persist()
        update()
      }
      function update(){
        const analysis=T.analyze(state)
        stats.replaceChildren()
        for(const [key,text,glyph] of [['saved',uiText('En mi lista'),'library'],['finished',uiText('Finalizados'),'check'],['inProgress',uiText('En curso'),'history'],['likes',uiText('Me gustan'),'heart']]){
          const stat=el('div','ns-stat')
          stat.append(icon(glyph,15),el('b','',String(analysis[key])),el('span','',text))
          stats.append(stat)
        }
        stats.title=uiText('Anime · Finalizados incluye episodios y películas del historial')
        choices()
        tip=last?null:NekoSignals.suggest(state,{analysis,paused,decorate:knowledge?.decorate})
        if(tip){
          accept.querySelector('span').textContent=tip.action
          accept.setAttribute('aria-label',tip.action)
        }
        reason.textContent=last?.message||tip?.reason||uiText('Guardado automático')
        const hidingSuggestion=!tip&&document.activeElement===accept
        accept.hidden=!tip
        placeUndo()
        if(hidingSuggestion)(last?undo:explore).focus({preventScroll:true})
      }
      update()
      const turn=job
      const learning=state.learning
      const live=()=>layer&&job===turn&&state.learning===learning
      if(state.learning||state.likes.length)brain.enrich(live).then(()=>{if(live())update()}).catch(()=>{})
      const signals=el('div','ns-signals')
      const refresh=()=>{
        const expanded=new Set([...signals.querySelectorAll('details[open]')].map(el=>el.dataset.key))
        signals.replaceChildren()
        for(const [key,heading] of [['likes',uiText('Me gustan')],['dislikes',uiText('No me interesan')]]){
          const records=state[key]
          if(!records.length)continue
          const group=el('details','ns-data')
          group.open=expanded.has(key)
          const head=el('summary')
          head.append(icon(key==='likes'?'heart':'eyeOff',16),el('span','',heading+' · '+records.length),icon('down',15))
          group.append(head)
          for(const item of records){
            const line=el('div','ns-data-row')
            line.append(btn('ns-title',item.title,()=>show(item)),iconButton(uiText('Quitar ')+item.title,()=>{
              const index=records.indexOf(item)
              vote(item,key);refresh();update()
              const remaining=signals.querySelectorAll('[data-key="'+key+'"] .ns-icon')
              const target=remaining[Math.min(index,remaining.length-1)]||signals.querySelector('summary')||controls.querySelector('button')
              target?.focus()
            },'remove'))
            group.append(line)
          }
          group.dataset.key=key
          signals.append(group)
        }
      }
      refresh()
      const controls=el('div','ns-controls')
      controls.append(el('h3','',uiText('Mika y mi privacidad')))
      let tasksButton
      const flag=(key,label,note)=>{
        const b=btn('ns-flag',label,()=>{
          state[key]=!state[key]
          if(['assistantAI','assistantCloud','mikaAgent','learning','rememberChat'].includes(key)){
            resetChat()
            api.agent?.reset()
          }
          b.setAttribute('aria-checked',String(state[key]))
          if(key==='rememberChat'){thread=[];draft='';draftReference=null;state.conversation=[];brain.forget();dirty=true}
          if(key==='learning'){
            if(!state.learning)knowledge?.recent.clear()
            if(!state.learning)for(const row of state.history){delete row.leftAt;delete row.seenAt;delete row.engaged}
            dirty=true;brain.forget();update()
          }
          if(key==='assistantAI'||key==='assistantCloud'){informed.delete(book.active);brain.forget();dirty=true}
          if(key==='assistantAI'){
            if(!state.assistantAI){radar.forget();call('knowledge','release').catch(()=>{})}
            const label=controls.querySelector('.ns-reference small')
            if(label)knowledge.status().then(report=>{
              if(report.info&&label.isConnected)label.textContent=label.textContent.replace(/^[^·]+/,state.assistantAI&&report.semantic?uiText('Nombres, temas y búsqueda semántica '):uiText('Nombres y temas '))
            })
          }
          persist()
          if(key==='assistantAI'||key==='assistantCloud')resetQuota()
          if(tasksButton)tasksButton.hidden=!api.agent.enabled()
          side()
          globalThis.nekoMikaPresence?.refresh()
        })
        const hint=el('small','',note)
        hint.id='ns-hint-'+key
        b.setAttribute('aria-describedby',hint.id)
        b.querySelector('span').append(hint)
        b.dataset.key=key
        b.append(el('i'))
        b.setAttribute('role','switch')
        b.setAttribute('aria-checked',String(state[key]))
        controls.append(b)
      }
      flag('learning',uiText('Aprender de mi actividad'),uiText('Usa Mi lista, lo que terminas y los inicios que dejas pendientes. Al apagarlo se borran las señales de abandono.'))
      flag('assistantAI',uiText('Usar IA en Mika'),uiText('Activa la personalización y el chat. Apple Intelligence puede revisar preguntas en este dispositivo y ayudar con el inicio y la búsqueda.'))
      const onlineNotice=uiText('Mika consulta a OpenAI o Anthropic con tu pregunta y fichas públicas. Para acciones privadas, solo envía el tipo de acción.')
      flag('assistantCloud',uiText('Chat y análisis en línea'),onlineNotice)
      if(api.agent){
        flag('mikaAgent',copy('Planes y encargos','Plans and tasks'),copy('Prepara sesiones y recordatorios. Tú confirmas cada cambio.','Prepare sessions and reminders. You approve each change.'))
        globalThis.nekoMikaPresence?.preferences(controls)
        tasksButton=btn('ma-link',copy('Mis encargos','My tasks'),()=>api.tasks.manage(),'clock',17)
        tasksButton.hidden=!api.agent.enabled()
        controls.append(tasksButton)
      }
      const usage=el('div','ns-quota')
      const meter=el('div','ns-ink-meter')
      const pending=el('div','ns-quota-label')
      const scope=el('small','')
      const refreshQuota=btn('ns-quiet ns-quota-action','',updateQuota)
      meter.setAttribute('aria-hidden','true')
      pending.id='ns-quota-label'
      pending.setAttribute('role','status')
      pending.setAttribute('aria-atomic','true')
      refreshQuota.setAttribute('aria-describedby',pending.id)
      usage.append(pending,meter,refreshQuota)
      controls.append(usage)
      let revision=0
      function quotaAction(label,name,glyph){
        refreshQuota.replaceChildren(icon(glyph,17),el('span','',label))
        refreshQuota.setAttribute('aria-label',name)
        refreshQuota.removeAttribute('aria-disabled')
      }
      function lockedQuota(denied=false){
        usage.dataset.status='locked'
        scope.textContent=denied?uiText('El acceso sigue en pausa. Puedes volver a intentarlo.'):
          uiText('Para consultar el cupo, Neko necesita acceder a su clave en el llavero.')
        pending.replaceChildren(el('strong','',uiText('Cupo de Mika')),scope)
        quotaAction(uiText('Desbloquear'),uiText('Desbloquear y consultar cupo de Mika'),'shield')
      }
      function resetQuota(){
        revision++
        const paused=!state.assistantAI&&state.assistantCloud
        controls.querySelector('#ns-hint-assistantCloud').textContent=paused?
          copy('En pausa hasta que actives «Usar IA en Mika». ','Paused until you enable “Use AI in Mika”. ')+onlineNotice:onlineNotice
        usage.hidden=!chatEnabled()
        meter.hidden=true
        if(usage.hidden)return
        if(api.account?.()?.status.locked)return lockedQuota()
        usage.dataset.status='idle'
        pending.textContent=uiText('Cupo de Mika')
        quotaAction(uiText('Consultar'),uiText('Consultar cupo de Mika'),'refresh')
      }
      async function updateQuota(){
        if(usage.hidden||usage.dataset.status==='loading')return
        const ticket=++revision
        const current=()=>revision===ticket&&usage.isConnected
        const unlock=usage.dataset.status==='locked'
        const account=api.account?.()
        refreshQuota.setAttribute('aria-disabled','true')
        meter.hidden=true
        usage.dataset.status='loading'
        if(unlock){
          pending.textContent=uiText('Accediendo al llavero…')
          const granted=await account?.run('unlock')
          if(!current())return
          if(!granted)return lockedQuota(true)
        }
        pending.textContent=uiText('Consultando el cupo de Mika…')
        const result=await call('secondOpinion','usage').then(JSON.parse).catch(()=>null)
        if(!current())return
        if(result?.error==='locked'||result?.code==='locked'){
          account?.pauseForUnlock?.()
          return lockedQuota()
        }
        quotaAction(uiText('Actualizar'),uiText('Actualizar cupo de Mika'),'refresh')
        const quota=NekoMika.quota(result)
        if(!quota){
          usage.dataset.status='error'
          pending.textContent=NekoMika.cloudMessage(result?.code)||uiText('No pude consultar el cupo. Inténtalo de nuevo.')
          return
        }
        usage.dataset.status=quota.fraction===0?'empty':quota.available?'ready':'paused'
        const label=quota.available||!quota.fraction?quota.label:uiText('Análisis en línea en pausa · ')+quota.label
        scope.textContent=quota.hint
        pending.replaceChildren(el('strong','',label),scope)
        meter.style.setProperty('--remaining',quota.fraction*100+'%')
        meter.hidden=false
      }
      flag('rememberChat',uiText('Guardar conversación'),uiText('Conserva los últimos 12 intercambios en el perfil. Al apagarlo se elimina la copia guardada.'))
      controls.append(el('p','ns-muted',uiText('Actividad y sugerencias de anime. Se excluyen las fichas +18. Al buscar o filtrar, los catálogos reciben el título o los filtros.')))
      async function legacyKeys(){
        const legacy=await call('secondOpinion','legacy').catch(()=>null)
        if(legacy!=='true'||!controls.isConnected)return
        const note=el('small','',globalThis.nekoPhone?uiText('Mika ya no usa las claves guardadas en este perfil.'):uiText('Mika ya no usa las claves guardadas en este Mac. Se borrarán para todos los perfiles.'))
        note.setAttribute('role','status')
        const forget=btn('ns-outline ns-forget-api',uiText('Borrar claves antiguas'),async()=>{
          forget.disabled=true
          try{
            if(await call('secondOpinion','forget')!=='true')throw Error()
            radar.forgetReadings?.()
            brain.forget()
            forget.remove()
            note.textContent=uiText('Se borraron las claves antiguas. Tus análisis en línea siguen con la misma configuración.')
          }catch{
            forget.disabled=false
            note.textContent=uiText('No se pudieron borrar las claves. Vuelve a intentarlo.')
          }
        },'remove',16)
        const actions=el('div','ns-api-session')
        actions.append(forget,note)
        controls.insertBefore(actions,controls.querySelector('.ns-reference'))
      }
      if(knowledge){
        const local=el('div','ns-reference')
        const version=el('small','',uiText('Leyendo índice local…'))
        local.append(icon('library',21),version)
        controls.append(local)
        knowledge.status().then(report=>{
          if(!local.isConnected)return
          const info=report.info
          if(!info){version.textContent=uiText('Índice local no disponible. Las búsquedas en los catálogos siguen activas.');return}
          const count=Number(info.cards).toLocaleString(globalThis.NekoLocale?.english?'en-US':'es-CO')
          const label=state.assistantAI&&report.semantic?uiText('Nombres, temas y búsqueda semántica'):uiText('Nombres y temas')
          const date=info.date.split('-').reverse().join('/')
          version.textContent=label+' · '+count+uiText(' fichas de referencia en este Mac. Base de manami-project del ')+date+uiText('. La disponibilidad se comprueba en los catálogos.')
          local.title=uiText('Anime Offline Database · ODbL 1.0 y DbCL 1.0')
        })
      }
      pane.append(signals,controls)
      resetQuota()
      const account=api.account?.()
      if(account&&api.openAccount){
        const link=btn('ns-eyebrow ns-account-link','',()=>{close();api.openAccount()})
        caption.replaceWith(link)
        stopAccount=account.subscribe(status=>{
          const locked=status.linked&&status.locked
          const label=locked?uiText('Sincronización en pausa'):copy('Cuenta y dispositivos','Account & devices')
          if(link.getAttribute('aria-label')===label)return
          link.classList.toggle('ns-sync-paused',!!locked)
          link.title=created||label
          link.setAttribute('aria-label',label)
          link.replaceChildren(icon(locked?'shield':'linkedDevices',16),el('span','',label),icon('right',14))
        })
      }
      legacyKeys()
    }
    function show(item){
      const from=tab
      close()
      api.details(item,from)
    }
    function result(row){
      const {item,reason}=row
      const card=el('article','ns-pick')
      const face=btn('ns-open',uiText('Ver ficha de ')+item.title,()=>{
        leaveChat()
        api.details(item,'chat')
      },'',0,false)
      const label=el('span')
      label.append(el('strong','',item.title))
      const type=({tv:uiText('Serie'),pelicula:uiText('Película'),ova:'OVA'})[item.type?.toLowerCase()]||uiText(item.type)
      const meta=[type,item.year,item.runtime].filter(Boolean).join(' · ')
      if(meta)label.append(el('small','',meta))
      label.append(el('span','ns-reason',reason))
      face.append(pic(cover(item)||item.image,'',true),label)
      const actions=el('div','ns-pick-actions')
      const save=iconButton('',()=>{
        toggle(item);dirty=true;refresh()
        if(saved(item))acknowledge(save,'happy')
      },'addList')
      function refresh(){
        const yes=saved(item)
        save.title=(yes?uiText('Quitar de Mi lista'):uiText('Añadir a Mi lista'))+' · '+item.title
        save.setAttribute('aria-label',save.title)
        save.replaceChildren(icon(yes?'inList':'addList',19))
        up(save,yes)
      }
      save.update=refresh
      save.classList.add('ns-save')
      refresh()
      actions.append(save,voteButton(item,'likes',true),voteButton(item,'dislikes',true),
        iconButton(uiText('Más como ')+item.title,()=>send(uiText('Algo como ')+item.title,item),'related'))
      card.append(face,actions)
      return card
    }
    // Browsing and profile screens can change independently while a turn is in flight.
    let chatDialog,chatPane,owner,companion=false,chatJob=0,returnFocus,chatFocus,readingAnchor,selection
    let feed,input,submit,waiting,clear,latest,draftReference,contextLine,draftContext
    const presence=()=>globalThis.nekoMikaPresence
    const visible=()=>companion&&!!chatDialog&&!chatDialog.hidden
    const busy=()=>chatDialog?.classList.contains('thinking')
    function identity(firstMember){
      const account=api.account?.()?.status
      return JSON.stringify([book.active,globalThis.profileBook?.active,globalThis.nekoSession,
        firstMember??account?.memberID,!!account?.locked,state.assistantAI,state.assistantCloud,state.rememberChat,
        state.learning,state.mikaAgent])
    }
    function initialMember(member){
      const account=api.account?.()?.status
      if(account&&!account.ready&&!account.locked&&!account.memberID&&owner===identity())owner=identity(member)
    }
    function mountChat(root,body){
      chatDialog=root
      chatPane=body
      owner=identity()
      chat()
    }
    function openCompanion(message,reference){
      if(owner&&owner!==identity())resetChat()
      if(!visible())returnFocus=document.activeElement
      if(!companion){
        companion=true
        const root=el('div','ns-studio ns-companion')
        root.dataset.page='chat'
        root.setAttribute('role','region')
        root.setAttribute('aria-label',uiText('Mika · Asistente'))
        const body=el('div','ns-pane')
        root.append(body)
        mountChat(root,body)
      }
      chatDialog.hidden=false
      if(presence().chat({node:chatDialog,minimize,end:endChat})===false)return
      presence().chatStatus(busy()?'thinking':'idle')
      if(readingAnchor){
        restoreReading(readingAnchor)
        readingAnchor=null
      }else revealLatest()
      for(const b of chatPane.querySelectorAll('.ns-save,.ns-vote'))b.update?.()
      const target=!message&&chatFocus?.isConnected&&!chatFocus.disabled?chatFocus:input
      chatFocus=null
      if(!globalThis.nekoPhone)target.focus({preventScroll:true})
      if(!message&&selection&&input.value)input.setSelectionRange(...selection)
      selection=null
      if(message)startMessage(message,reference)
      else if(reference&&!input.value){
        draftContext=captureContext(reference)
        paintContext()
      }
    }
    function startMessage(message,reference){
      if(busy()||chatEnabled()&&chatPane.querySelector('.ns-disclosure')){
        if(input.value&&input.value!==message){
          api.notice(copy('Envía o borra tu borrador antes de empezar otra pregunta.','Send or clear your draft before starting another question.'))
          return
        }
        restoreQuestion(message,reference,captureContext(reference))
      }else send(message,reference,false,captureContext(reference))
    }
    function minimize(){
      if(!visible())return
      readingAnchor=readingPosition()
      chatFocus=chatDialog.contains(document.activeElement)?document.activeElement:null
      if(chatFocus?.closest('.ns-minimize,.ns-end'))chatFocus=input
      selection=input.value?[input.selectionStart,input.selectionEnd,input.selectionDirection]:null
      if(T.privateMessage(input.value)){
        input.value=''
        clearContext()
      }
      chatDialog.hidden=true
      presence()?.hideChat()
      if(chatFocus&&returnFocus?.isConnected&&!globalThis.nekoPhone)returnFocus.focus({preventScroll:true})
      returnFocus=null
      flush()
    }
    function leaveChat(){
      if(companion)minimize()
      else close()
    }
    function cancelChat(){
      ++chatJob
      insight?.close()
      insight=null
      if(busy())call('secondOpinion','stop').catch(()=>{})
      chatDialog?.classList.remove('thinking')
      if(companion)presence()?.chatStatus('idle')
    }
    function detachChat(){
      cancelChat()
      owner=chatDialog=chatPane=feed=input=submit=waiting=clear=latest=contextLine=null
      chatFocus=returnFocus=readingAnchor=draftContext=selection=null
      companion=false
    }
    function forgetTemporary(){
      thread=[]
      draft=''
      draftReference=null
      brain.forget()
    }
    function endChat(){
      if(!companion)return
      minimize()
      chatDialog.remove()
      detachChat()
      presence()?.hideChat()
      draft=''
      draftReference=null
      if(!state.rememberChat){
        forgetTemporary()
        api.agent?.forget()
      }
    }
    function resetChat(){
      endChat()
      informed.delete(book.active)
      forgetTemporary()
      if(state.rememberChat)thread=state.conversation.slice()
    }
    function redrawChat(focus=true){
      if(!companion){go('chat');return}
      keepDraft()
      chatPane.replaceChildren()
      mountChat(chatDialog,chatPane)
      if(focus&&visible()&&!globalThis.nekoPhone)input.focus({preventScroll:true})
    }
    function captureContext(item=null){
      item??=presence()?.reference?.()
      const reference=item&&T.allowed(item)&&globalThis.NekoMikaGoals?.safe(item)?item:null
      return {scope:presence()?.scope?.()??null,reference}
    }
    function paintContext(){
      if(!contextLine)return
      const item=input.nekoReference?.reference||draftContext?.reference
      const scope=draftContext?.scope
      contextLine.hidden=!item&&!scope
      const label=item?.title||(scope?copy('Estos resultados','These results'):'')
      contextLine.querySelector('span').textContent=label
      contextLine.title=label
      const help=[chatPane.querySelector('.ns-disclosure small')?.id,label?'ns-draft-context':null].filter(Boolean)
      if(help.length)input.setAttribute('aria-describedby',help.join(' '))
      else input.removeAttribute('aria-describedby')
    }
    function clearContext(){
      draftContext=null
      delete input.nekoReference
      paintContext()
    }
    function keepDraft(){
      draft=T.privateMessage(input.value)?'':input.value
      draftReference=draft&&input.nekoReference?.message===draft?input.nekoReference:null
    }
    function greeting(size){
      const face=mika(size)
      const name=copy('Saludar a Mika','Say hi to Mika')
      const button=btn('ns-greet',name,()=>{
        const gesture=A.greet(face)
        if(!gesture)return
        const reply={
          wink:copy('¡Hola!','Hi!'),love:copy('¡Me encanta!','Love it!'),happy:copy('¡Sí!','Yay!'),
          curious:copy('¿Dime?','Yes?'),sleep:'Zzz…'
        }[gesture]
        bubble.textContent=reply
      },'',0,false)
      const bubble=el('span','ns-speech')
      bubble.setAttribute('role','status')
      button.append(face,bubble)
      return button
    }
    function attention(){
      if(!chatPane||busy())return
      const face=feed.querySelector('.ns-night .nv-mika')||chatPane.querySelector('.ns-chat-head .nv-mika')
      A.react(face,input.value.trim()&&document.activeElement===input?'listen':'idle')
    }
    function acknowledge(control,mood){
      const face=control.closest('.ns-answer')?.querySelector('.ns-speaker .nv-mika')
      if(!face)return
      const frame=feed.getBoundingClientRect(),rect=face.getBoundingClientRect()
      A.react(rect.top>=frame.top&&rect.bottom<=frame.bottom?face:chatPane.querySelector('.ns-chat-head .nv-mika'),mood)
    }
    function replyMood(turn){
      if(turn.pendingRating||turn.plan?.needsGenres)return 'curious'
      if(turn.route==='save'||turn.route==='taste')return 'love'
      if(turn.route==='guide')return 'wink'
      if(turn.items?.length)return 'happy'
      return 'curious'
    }
    const informed=new Set()
    function status(){
      if(companion){
        if(!chatEnabled())return copy('Solo catálogo','Catalog only')
        if(api.account?.()?.status.locked)return copy('En pausa','Paused')
        return state.rememberChat?copy('Chat en línea','Online chat'):copy('Temporal','Temporary')
      }
      if(!chatEnabled())return uiText('Solo catálogo · Chat desactivado')
      if(api.account?.()?.status.locked)return uiText('Chat en pausa · Cuenta bloqueada')
      return uiText('Chat con OpenAI o Anthropic')
    }
    function setChatEnabled(enable){
      if(busy())return
      if(enable)state.assistantAI=true
      api.agent?.reset()
      cancelChat()
      clearContext()
      state.assistantCloud=enable
      informed.delete(book.active)
      dirty=true
      brain.forget()
      persist()
      redrawChat()
      presence()?.refresh()
    }
    // Draw it when opening an empty conversation. Neko supplies the silhouettes.
    function skyline(){
      const skyline=document.createElementNS('http://www.w3.org/2000/svg','svg')
      for(const [k,v] of Object.entries({class:'ns-skyline',viewBox:'0 0 640 170',preserveAspectRatio:'xMidYMid slice','aria-hidden':'true',focusable:'false'}))skyline.setAttribute(k,v)
      skyline.innerHTML=`
        <path fill="currentColor" opacity=".24" d="M0 115V57h23v39h7V75h32V54h31v40h25V70h9V49h25v42h18V78h42v22h39V75h19v23h80v-1h70V74h41V56h19v32h11V65h16v24h13V53h38v36h12V67h51V38h42v101H0Z"/>
        <path fill="#262335" d="M0 148V79h18V62h6v17h9v19h10v-9h18v26h27V83h6V64h27v38h40v17h8V77h10v-8h19v40h28V95h19v29h89v-15h81V88h20v14h35V71h36v53h20V87h31v8h26V71h11v-9h6v9h10v31h39v45H0Z"/>
        <path fill="none" stroke="currentColor" opacity=".95" stroke-width="2" stroke-dasharray="4 5 1 7 3 9" d="M2 86h30m-30 7h30m63-21h22m-22 7h22m55 6h26m-26 8h26m-26 9h26m278-23h24m-24 6h24m-24 6h24m87-13h30m-30 6h30"/>
        <path fill="#15141b" d="M0 108h15V93h21v21h22v-7h40v22h29V87h23v41h27v-15h26v13h33v11h32v-19h47v20h73v-22h19v9h36v-17h41v22h31v-18h19V83h34v34h27V98h18V83h34v89H0Z"/>
        <g stroke="#15141b" fill="none" stroke-linecap="round">
          <path stroke-width="4" d="M48 142 54 26m-16 8 31 2m-28 8 25 2M592 146l-6-99m-19 8 35-2m-32 11 31-2"/>
          <path stroke-width="1.6" d="M-12 16Q93 92 224 56M-12 28Q112 93 218 75M464 68Q567 87 656 20M460 83Q566 107 657 28M136 86V59m-7 3h15m404 27V42m-8 7h17"/>
        </g>
        <path fill="#ffdb93" d="M22 102h5v4h-5zm43 13h4v4h-4zm121 6h8v3h-8zm-43-19h4v5h-4zm305 14h3v6h-3zm9 0h3v6h-3zm91-24h6v3h-6zm-10 10h6v3h-6zm-20 20h8v3h-8zm101-30h9v3h-9z"/>
        <path class="ns-star" fill="#ffecaf" d="M232 35q2 12 11 13-9 1-11 13-1-12-11-13 10-1 11-13m173-13q1 7 8 9-7 1-8 9-1-8-8-9 7-2 8-9M435 43q1 5 5 6-4 1-5 6-1-5-5-6 4-1 5-6"/>
        <path fill="#fff8eb" d="m242 20 45-8-46 11zm145 39 56-21-53 24zm-182 8 23-3-23 6z"/>`
      return skyline
    }
    // The orbit is a local preview. Only the explicit plan button starts the agent.
    function timePreview(hero,scene,action){
      const rail=el('label','mp-duration')
      const slider=el('input')
      Object.assign(slider,{type:'range',min:'0',max:'180',step:'5',value:'0'})
      const title=copy('Tiempo disponible','Time available')
      slider.setAttribute('aria-label',title)
      const label=el('span','',title)
      const value=el('b')
      const track=el('span','mp-track')
      track.append(slider)
      rail.append(label,value,track)
      const original=action.querySelector('span').textContent
      const time=new Intl.DateTimeFormat(globalThis.NekoLocale?.english?'en':'es',{hour:'numeric',minute:'2-digit'})
      const preview=()=>{
        const n=slider.valueAsNumber
        const ratio=n/Number(slider.max)
        const until=new Date(Date.now()+n*60000)
        const duration=n?n+' min':copy('Flexible','Flexible')
        const when=n?copy('Hasta las ','Until ')+time.format(until):title
        hero.style.setProperty('--mp-portion',String(ratio))
        hero.style.setProperty('--mp-rise',Math.sin(Math.PI*ratio)*-28+'px')
        scene.dataset.light=until.getHours()<6||until.getHours()>=20?'night':until.getHours()>=17?'sunset':'day'
        action.querySelector('span').textContent=n?copy('Armar mi plan','Build my plan'):original
        action.setAttribute('aria-label',action.querySelector('span').textContent+(n?' · '+duration:''))
        label.textContent=when
        value.textContent=duration
        slider.setAttribute('aria-valuetext',n?duration+', '+when:duration)
      }
      slider.onfocus=slider.oninput=preview
      slider.addEventListener('mp-clock',preview)
      slider.onchange=()=>{if(slider.valueAsNumber&&!input.value)A.react(scene.querySelector('.nv-mika'),'wink')}
      slider.onkeydown=e=>{
        if(e.key==='Enter'){e.preventDefault();action.click()}
      }
      preview()
      hero.append(rail)
      return ()=>slider.valueAsNumber
    }
    function horizon(scene){
      const sky=el('div','mp-sky')
      sky.setAttribute('aria-hidden','true')
      sky.innerHTML=`<svg viewBox="0 0 420 172" preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke="currentColor">
          <path d="M-12 124 Q185 -51 432 82" opacity=".4" stroke-dasharray="1 5"/>
          <path d="M-12 131 Q182 -43 432 86" opacity=".22"/>
          <ellipse cx="210" cy="88" rx="157" ry="35" transform="rotate(-13 210 88)" opacity=".65"/>
          <path d="M40 118l52-19 -26 11m237-47 77-27-26 11" stroke-width="2"/>
        </g>
        <path fill="currentColor" d="M75 62l2 7 7 2-7 2-2 7-2-7-7-2 7-2Zm263 10 3 8 8 2-8 2-3 9-2-9-8-2 8-2Z"/>
        <path class="mp-meteor" fill="#fff6d9" d="m288 53 101-37-99 40-11 11 5-10-12-2 13-2 1-9Z"/>
      </svg><i></i>`
      scene.prepend(sky)
    }
    function chat(){
      const p=profile()
      const header=el('div','ns-chat-head')
      const text=el('div')
      text.append(el('h2','','Mika'),el('small','',status()))
      if(companion&&chatEnabled())text.title=uiText('Chat con OpenAI o Anthropic')
      clear=iconButton(uiText('Borrar conversación'),()=>{
        const confirm=el('div','ns-confirm')
        confirm.setAttribute('role','group')
        confirm.setAttribute('aria-label',uiText('Borrar conversación'))
        confirm.addEventListener('keydown',event=>{
          if(event.key!=='Escape'||event.isComposing)return
          event.preventDefault()
          confirm.querySelector('.ns-quiet').click()
        })
        confirm.append(el('span','',uiText('¿Borrar la conversación de este perfil?')),
          btn('ns-quiet',uiText('Cancelar'),()=>{confirm.remove();clear.hidden=false;clear.focus()}),
          btn('ns-danger',uiText('Borrar'),()=>{
            cancelChat()
            api.agent?.forget()
            forgetTemporary()
            clearContext()
            state.conversation=[]
            input.value=''
            dirty=true
            persist()
            redrawChat()
          }))
        clear.hidden=true
        header.after(confirm)
        confirm.querySelector('button').focus()
      },'clear')
      const privacy=btn('ns-chat-privacy',copy('Privacidad','Privacy'),()=>{
        open('profile')
        const heading=pane.querySelector('.ns-controls h3')
        heading.tabIndex=0
        heading.addEventListener('blur',()=>heading.removeAttribute('tabindex'),{once:true})
        heading.focus({preventScroll:true})
        heading.scrollIntoView({block:'start'})
      },'shield',17)
      privacy.title=uiText('Mika y mi privacidad')
      header.append(greeting(companion?36:42),text,privacy,clear)
      if(companion){
        const hide=iconButton(copy('Minimizar chat','Minimize chat'),minimize,'remove',18,'ns-minimize')
        const finish=iconButton(state.rememberChat?copy('Finalizar chat','End chat'):
          copy('Finalizar y borrar el chat temporal','End and clear temporary chat'),endChat,'close',17,'ns-end')
        header.append(hide,finish)
        for(const b of [clear,hide,finish])b.title=b.getAttribute('aria-label')
      }
      feed=el('div','ns-feed')
      feed.tabIndex=0
      feed.setAttribute('role','log')
      feed.setAttribute('aria-label',uiText('Conversación con Mika'))
      feed.setAttribute('aria-live','polite')
      const composer=el('form','ns-form')
      input=el('input','ns-input')
      input.placeholder=chatEnabled()?uiText('¿Qué te gustaría ver?'):
        globalThis.nekoPhone?copy('Buscar anime','Search anime'):uiText('Buscar en el catálogo')
      input.addEventListener('focus',attention)
      input.addEventListener('input',()=>{
        if(chatEnabled()&&globalThis.companionStatus==='available')call('companion','prewarmPreflight').catch(()=>{})
      },{once:true})
      input.addEventListener('blur',attention)
      input.addEventListener('input',attention)
      input.addEventListener('input',()=>{
        if(!input.value.trim()){clearContext();return}
        if(input.nekoReference?.message!==input.value)delete input.nekoReference
        draftContext??=captureContext()
        paintContext()
      })
      input.setAttribute('aria-label',uiText('Preguntar a Mika'))
      input.autocomplete='off';input.maxLength=420;input.value=draft
      if(draftReference)input.nekoReference=draftReference
      submit=iconButton(uiText('Enviar mensaje'),()=>{},'right',21,'ns-send')
      submit.type='submit'
      composer.append(input,submit)
      input.onkeydown=e=>{
        if(e.key==='Enter'&&!e.isComposing&&busy())e.preventDefault()
      }
      composer.onsubmit=e=>{
        e.preventDefault()
        if(busy())stop()
        else send(input.value,input.nekoReference?.message===input.value?input.nekoReference.reference:null,true)
      }
      const dock=el('div','ns-dock')
      latest=btn('ns-latest',uiText('Volver al último mensaje'),()=>{
        feed.focus({preventScroll:true})
        revealLatest()
      },'down',16)
      latest.title=latest.getAttribute('aria-label')
      latest.hidden=true
      feed.addEventListener('scroll',updateLatest,{passive:true})
      const shortcuts=NekoWelcome.navigate(el('div','ns-prompts'))
      for(const [label,q,glyph] of [[uiText('Para mí'),uiText('Recomiéndame algo según mis gustos'),'glint'],[uiText('Mis gustos'),uiText('Analiza mis gustos'),'heart'],
         [uiText('Mi lista'),uiText('¿Qué tengo en mi lista?'),'library'],[uiText('Continuar'),uiText('¿Qué puedo seguir viendo?'),'history'],[uiText('Tendencias'),uiText('¿Qué está en tendencia?'),'bolt']]){
        shortcuts.append(btn('',label,()=>send(q),glyph,15))
      }
      if(thread.length&&api.agent?.enabled()){
        shortcuts.lastElementChild?.remove()
        shortcuts.prepend(btn('',copy('Planear','Plan'),()=>api.agent.resume(),'clock',15))
      }
      const hint=el('small','ns-hint',state.rememberChat?uiText('Últimos 12 intercambios guardados en este perfil. Mika puede equivocarse.'):
        companion?copy('Chat temporal · Se borra al finalizar','Temporary chat · Cleared when you end it'):uiText('Conversación temporal. Se borra al cerrar el panel.'))
      dock.append(latest,shortcuts)
      if(companion){
        contextLine=el('div','ns-chat-context')
        const remove=iconButton(copy('Quitar contexto','Remove context'),()=>{
          clearContext()
          draftContext={reference:null,scope:null}
          input.focus({preventScroll:true})
        },'close',14)
        remove.title=remove.getAttribute('aria-label')
        const label=el('span')
        label.id='ns-draft-context'
        contextLine.append(icon('deck',16),label,remove)
        dock.append(contextLine)
      }
      dock.append(composer)
      if(!chatEnabled()||!informed.has(book.active)){
        const enable=!chatEnabled()
        const disclosure=el('div','ns-disclosure')
        const note=el('small','',enable?
          uiText('Al activar la IA y el chat, Neko enviará tus preguntas y fichas públicas a OpenAI o Anthropic.'):
          uiText('Mika consulta a OpenAI o Anthropic con tu pregunta y fichas públicas. Para acciones privadas, solo envía el tipo de acción.'))
        note.id='ns-online-notice'
        input.setAttribute('aria-describedby',note.id)
        const action=btn('',enable?uiText('Activar chat'):uiText('Solo catálogo'),()=>setChatEnabled(enable),enable?'glint':'library',14)
        action.title=enable?uiText('Activar la IA y los análisis en línea para este perfil'):uiText('Desactivar los análisis en línea para este perfil')
        action.setAttribute('aria-describedby',note.id)
        disclosure.append(note,action)
        dock.append(disclosure)
      }
      dock.append(hint)
      chatPane.append(header,feed,dock)
      paintContext()
      clear.disabled=!thread.length
      if(!thread.length){
        const hero=el('div','ns-hello')
        const scene=el('div','ns-night')
        scene.append(skyline(),greeting(110))
        if(companion)horizon(scene)
        hero.append(scene,el('h2','',(globalThis.NekoLocale?.unnamed(p.name)??(p.name==='Mi perfil'))?uiText('¿Qué vemos hoy?'):uiText('¿Qué vemos, ')+p.name+'?'))
        const examples=NekoWelcome.navigate(el('div','ns-examples'))
        const ideas=brain.examples()
        if(api.agent?.enabled()){
          let duration=()=>0
          const b=btn('mp-plan-now',copy('Planear esta noche','Plan tonight'),()=>{
            const minutes=duration()
            if(minutes)api.agent.open({minutes},presence()?.reference()||undefined)
            else api.agent.resume()
          },'clock',17)
          b.append(icon('right',16))
          if(companion)duration=timePreview(hero,scene,b)
          examples.append(b)
        }
        for(const question of api.agent?.enabled()?ideas.slice(1):ideas){
          const b=btn('',question,()=>send(question))
          b.append(icon('right',16))
          const request=T.plan(question)
          const glyph=({trending:'bolt',search:'search',similar:'related',taste:'heart',saved:'library',continue:'history'})[request.intent]
          b.prepend(request.genres?.length?NekoWelcome.emblem(request.genres[0]):icon(glyph||'glint',16))
          examples.append(b)
        }
        hero.append(examples)
        feed.append(hero)
      }else{
        for(const t of thread){question(t.question);answer(t)}
        revealLatest()
      }
    }
    function updateLatest(){
      if(!feed||chatDialog.hidden)return
      const last=feed.lastElementChild
      latest.hidden=!last?.previousElementSibling||last.offsetTop<feed.scrollTop+feed.clientHeight-30
    }
    function revealLatest(){
      if(chatDialog.hidden)return
      const last=feed.lastElementChild
      const question=last?.previousElementSibling
      if(question)feed.scrollTop=Math.max(question.offsetTop-12,last.offsetTop-feed.clientHeight/3)
      updateLatest()
    }
    function readingPosition(){
      if(chatDialog.hidden)return readingAnchor
      if(feed.scrollHeight-feed.clientHeight-feed.scrollTop<=32)return null
      const node=[...feed.children].find(n=>n.offsetTop+n.offsetHeight>feed.scrollTop)
      return node&&{node,offset:node.offsetTop-feed.scrollTop}
    }
    function restoreReading(anchor){
      if(anchor?.node?.isConnected){
        feed.scrollTop=anchor.node.offsetTop-anchor.offset
        updateLatest()
      }else revealLatest()
    }
    function question(value){
      const q=el('div','ns-question',value)
      feed.append(q)
      return q
    }
    function routeExplanation(route,remote){
      switch(route.status){
        case 'dialogue':return route.redacted?uiText('El modelo solo recibió el tipo de acción. Neko usó los datos de tu perfil en este dispositivo.'):
          uiText('Mika usó tu pregunta y las referencias públicas disponibles.')
        case 'disabled':return uiText('El chat estaba desactivado. Neko usó las herramientas del catálogo.')
        case 'episode':return remote?uiText('Solo se usó la sinopsis del episodio indicado, verificada en MyAnimeList a través de Tenrai.'):
          uiText('Usé el progreso guardado para continuar.')
        // Older conversations retain their original attribution.
        case 'ok':return uiText('Apple Intelligence interpretó tu pregunta en este dispositivo.')
        case 'declined':return uiText('Apple Intelligence declinó esta consulta. Mika usó los datos locales sin reenviarla a otro modelo.')
        case 'failed':return uiText('El modelo local no completó la consulta.')
        case 'unavailable':return uiText('Apple Intelligence no estaba disponible para esta consulta.')
      }
    }
    function answer(t,fresh=false){
      const turn=el('div','ns-answer')
      if(fresh)turn.classList.add('mp-new')
      turn.dataset.engine=t.engine||'catalog'
      turn.dataset.route=t.route||t.plan?.intent||'chat'
      turn.dataset.orchestrated=String(!!t.orchestrated)
      const signature=el('div','ns-speaker')
      const meta=el('small','ns-context',({recap:uiText('Sin spoilers'),guide:uiText('Guía de Neko'),identify:uiText('Por tus pistas'),facts:uiText('Datos de la ficha'),ratings:uiText('Valoraciones'),compare:uiText('Cara a cara'),related:uiText('En la misma línea'),save:uiText('Mi lista'),profile:uiText('Para ti'),focus:uiText('Tu elección'),
        history:uiText('Historial'),saved:uiText('Mi lista'),continue:uiText('Retomar'),trending:uiText('En tendencia'),taste:uiText('Tus gustos'),similar:uiText('Para descubrir'),agent:'Plan'})[t.route]||'')
      if(!t.routing)signature.title=t.engine==='apple'?uiText('Interpretado con Apple Intelligence'):uiText('Selección por datos del catálogo')
      const speaker=mika(30,fresh?replyMood(t):'idle')
      speaker.dataset.quiet=''
      signature.append(speaker,el('strong','','Mika'))
      if(meta.textContent)signature.append(meta)
      const label=({semantic:uiText('Búsqueda semántica'),alias:uiText('Alias local'),topics:uiText('Índice local')})[t.evidence]
      if(label){
        const marker=el('small','ns-evidence',label)
        marker.title=uiText('La selección incluye una coincidencia del índice de referencia de Neko.')
        signature.append(marker)
      }
      feed.querySelector('.mk-compare-now')?.remove()
      feed.querySelector('.mk-follow')?.remove()
      insight?.close();insight=null
      if(t.items.length>1&&!['compare','ratings','facts'].includes(t.layout)&&!t.items.some(r=>r.item.source==='index')){
        const action=btn('mk-compare-now',uiText('Comparar'),()=>send(uiText('Compara estas opciones')),'deck',16)
        action.title=uiText('Comparar estas opciones')
        signature.append(action)
      }
      const response=el('p','',t.answer)
      turn.append(signature,response)
      const route=t.routing
      if(route){
        const dialogue=route.status==='dialogue'
        if(dialogue&&route.answerSource)turn.dataset.answerSource=route.answerSource
        if(dialogue&&route.match)turn.dataset.match=route.match
        const remote=!!route.version&&(!dialogue||route.managed===true)&&(route.used==='openai'||route.used==='anthropic')
        const apple=route.status==='ok'
        const name=remote?(route.used==='openai'?'OpenAI':'Anthropic'):apple?'Apple Intelligence':uiText('Solo catálogo')
        const info=el('div','ns-route-info')
        const model=remote?name+' · '+route.version:''
        const explanation=routeExplanation(route,remote)
        const trace=({reviewed:uiText('Contrasté las obras candidatas con tu descripción usando el modelo local.'),converged:uiText('La propuesta del modelo coincide con el significado de la sinopsis.'),translated:uiText('Encontré una coincidencia al consultar sinopsis en inglés.'),supported:uiText('Las pistas del catálogo respaldan la propuesta del modelo.'),index:uiText('La coincidencia proviene del índice local.'),unverified:uiText('No se mostró la propuesta del modelo porque faltaba confirmación.'),uncertain:uiText('No había suficientes pistas para identificar una obra.')})[route.match]
        const source=({guide:uiText('Usé los ajustes disponibles en esta versión de Neko.'),identify:trace||uiText('Contrasté tu descripción con las pistas, los títulos y las ediciones del índice local.'),facts:uiText('Los datos proceden del índice de Neko.'),ratings:uiText('Neko calculó las notas con las fuentes indicadas.'),continue:uiText('Usé el progreso guardado en este perfil.'),saved:uiText('Consulté tu lista.'),search:uiText('Busqué las fichas en el catálogo.')})[t.route]
        let outcome=''
        if(!remote)outcome=NekoMika.cloudMessage(route.cloud)
        else if(route.cached)outcome=uiText('Se recuperó el análisis guardado.')
        else if(route.status==='episode')outcome=uiText('El historial se quedó en este dispositivo.')
        else if(!dialogue)outcome=uiText('Mika usó tu pregunta y las referencias públicas disponibles.')
        info.append(el('strong','',model||(apple?'Apple Intelligence':uiText('Mika · Catálogo'))),el('span','',[explanation,source,route.cross?uiText('También comparé el significado de tus pistas con las sinopsis mediante un índice multilingüe local.'):'',t.premises?.length?uiText('Consulté la sinopsis de ')+t.premises.join(uiText(' y '))+'.':'',outcome].filter(Boolean).join(' ')))
        info.hidden=true
        const origin=dialogue&&route.answerSource
        const caption=origin==='catalog'?uiText('Datos de Neko'):origin==='mixed'?name+' + Neko':name
        if(origin==='catalog')info.append(el('span','',uiText('El modelo participó en la consulta. Neko generó el texto que ves.')))
        if(origin==='mixed')info.append(el('span','',uiText('La respuesta combina texto del modelo y datos de Neko.')))
        const toggle=btn('ns-route',caption,()=>{
          info.hidden=!info.hidden
          toggle.setAttribute('aria-expanded',String(!info.hidden))
        },remote?'glint':'signal',14)
        toggle.setAttribute('aria-expanded','false')
        toggle.setAttribute('aria-label',caption+uiText(' · Cómo respondió Mika'))
        toggle.title=model||uiText('Cómo respondió Mika')
        turn.dataset.inference=route.used||route.status
        if(remote)Object.assign(turn.dataset,{managed:String(route.managed===true),model:route.version,cached:String(route.cached===true),redacted:String(route.redacted===true)})
        if(remote&&route.tokensIn&&route.tokensOut){
          info.append(el('small','ns-context',route.tokensIn+uiText(' tokens de entrada · ')+route.tokensOut+uiText(' de salida')))
        }
        signature.append(toggle)
        signature.title=[explanation,model,source,outcome].filter(Boolean).join(' ')
        signature.after(info)
        if(t.insight&&remote)turn.append(el('p','ns-analysis',t.insight))
        if(route.cloud&&outcome&&!remote)turn.append(el('small','ns-context',outcome))
      }
      const guide=globalThis.NekoGuide?.render({turn:t,el,btn,icon,state,open:destination=>{
        if(['friends','sharedLists','saved','rooms'].includes(destination)){leaveChat();api.openGuide?.(destination)}
        else if(destination==='settings'){leaveChat();api.preferences()}
        else if(['profile','manage'].includes(destination)){
          const key=globalThis.NekoGuide.resolve(t.question)?.key
          open(destination)
          if(key){
            const target=pane.querySelector('.ns-flag[data-key="'+key+'"]')
            target?.focus({preventScroll:true})
            target?.scrollIntoView({block:'center'})
          }
        }
      }})
      const scene=api.agent?.render(t)||guide||globalThis.NekoScenes?.render({turn:t,el,icon,result,continuing:api.continuing,pic,
        onPace:preview=>{response.textContent=preview||t.answer},
        searchTitle:item=>{if(globalThis.NekoFacts?.validIndex(item))send(uiText('Busca «')+item.title+'»')},
        play:api.play?item=>{leaveChat();api.play(item)}:undefined})
      if(scene)turn.append(scene)
      else if(t.items.length&&t.layout!=='facts'){
        const gallery=el('div','ns-picks')
        for(const row of t.items)gallery.append(result(row))
        turn.append(gallery)
      }
      if(t.layout==='facts'&&t.facts&&t.items.length){
        const next=el('div','mk-follow')
        const first=t.items[0]
        if(t.items.length===1&&first.episodes>1&&!t.facts.byDay&&T.format(first.item)==='series'&&['episodes','totalMinutes'].includes(t.facts.metric))
          next.append(btn('ns-quiet',uiText('Planear maratón'),()=>send(uiText('¿Y si veo 2 episodios al día?')),'year',15))
        if(first.episodes>1&&first.minutes&&t.facts.metric==='episodes'&&!t.facts.byDay)next.append(btn('ns-quiet',uiText('Tiempo total'),()=>send(uiText('¿Cuánto tardaría en ver la primera completa?')),'clock',15))
        if(t.facts.mode==='rank'&&t.facts.origin==='jp')next.append(btn('ns-quiet',uiText('Todos los orígenes'),()=>send(uiText('¿Y contando todos los orígenes?')),'deck',15))
        if(next.childElementCount)turn.append(next)
      }else if(t.layout==='ratings'&&t.pendingRating?.labels?.length){
        const next=el('div','mk-follow')
        t.pendingRating.labels.forEach((title,i)=>{
          const label=[uiText('La primera'),uiText('La segunda'),uiText('La tercera'),uiText('La cuarta')][i]
          const choice=btn('ns-quiet',label,()=>send(label),'fullStar',15)
          choice.title=label+' · '+title
          choice.setAttribute('aria-label',choice.title)
          next.append(choice)
        })
        turn.append(next)
      }else if(t.layout==='ratings'&&t.plan?.needsGenres){
        const next=el('div','mk-follow')
        next.append(btn('ns-quiet',uiText('Elegir mis géneros'),()=>open('profile'),'glint',15))
        turn.append(next)
      }else if(t.layout==='ratings'&&t.ratings){
        const next=el('div','mk-follow')
        if(t.ratings.mode==='top'&&t.ratings.byGenre&&t.items.length){
          const films=t.plan?.format==='movie'
          next.append(btn('ns-quiet',films?uiText('Ver series'):uiText('Ver películas'),()=>send(films?uiText('¿Y en series?'):uiText('¿Y en películas?')),'deck',15),
            btn('ns-quiet',uiText('Nota de la primera'),()=>send(uiText('¿Cómo calculaste la nota de la primera?')),'signal',15))
        }
        if(t.ratings.mode==='higher'&&t.ratings.tied>0)
          next.append(btn('ns-quiet',uiText('Ver empates'),()=>send(uiText('¿Cuáles empatan?')),'fullStar',15))
        if(t.ratings.reference&&t.ratings.mode!=='reviews')
          next.append(btn('ns-quiet',uiText('Analizar reseñas'),()=>send(uiText('¿Qué dicen las reseñas?')),'deck',15))
        if(t.ratings.reference?.sources?.length&&!t.ratings.explained&&t.ratings.mode!=='reviews')
          next.append(btn('ns-quiet',uiText('Cómo se calcula'),()=>send(uiText('¿Cómo calculaste esa nota?')),'signal',15))
        if(t.ratings.mode==='reviews'&&!t.lens)
          next.append(btn('ns-quiet',uiText('¿Encaja conmigo?'),()=>send(uiText('¿Encaja conmigo según las reseñas?')),'glint',15))
        if(t.items.length>=2&&t.ratings.mode!=='affinity')
          next.append(btn('ns-quiet',t.ratings.byGenre?uiText('Ordenar por afinidad'):uiText('Según mis gustos'),()=>send(uiText('¿Cuál de estas me gustaría más según mis gustos?')),'glint',15))
        if(next.childElementCount)turn.append(next)
      }else if(t.route==='identify'){
        const next=el('div','mk-follow')
        if(t.items.length>1)next.append(btn('ns-quiet',uiText('Comparar episodios'),()=>send(uiText('¿Cuántos episodios tiene cada una?')),'episodes',15))
        else if(t.items.length&&T.format(t.items[0].item)==='series')next.append(btn('ns-quiet',uiText('¿Cuántos episodios?'),()=>send(uiText('¿Cuántos episodios tiene?')),'episodes',15))
        next.append(btn('ns-quiet',uiText('Añadir una pista'),()=>{clearContext();input.value=uiText('Otra pista: ');input.focus();input.setSelectionRange(input.value.length,input.value.length)},'search',15))
        turn.append(next)
      }else if(!t.items.length&&t.layout==='empty'&&!['skip','hello','chat','guide','agent'].includes(t.route)){
        const next=el('div','mk-follow')
        next.append(btn('ns-quiet',uiText('Ajustar búsqueda'),()=>{clearContext();input.value=t.question;input.focus();input.select()},'search',15))
        next.append(btn('ns-quiet',uiText('Probar con mis gustos'),()=>send(uiText('Recomiéndame algo según mis gustos')),'glint',15))
        turn.append(next)
      }else if(t.items.length&&t.route!=='recap'){
        const next=el('div','mk-follow')
        if(t.layout==='focus'||t.layout==='compare'||t.items.length===1&&t.plan?.intent==='search'){
          // A comparison without a winner has no single title to analyze.
          const item=t.layout==='compare'?(t.unmatched?null:t.items[t.selected]?.item):t.items[0].item
          if(item&&item.source!=='official'&&T.allowed(item)&&NekoRadar.insight){
            insight=NekoRadar.insight({el,icon,item,resolve:()=>brain.detail(item),call,line:turn,state,radar,chat:true})
            if(insight)next.append(insight.node)
          }
        }else if(['recommend','similar','taste'].includes(t.plan?.intent)){
          next.append(btn('ns-quiet',uiText('¿Por qué la primera?'),()=>send(uiText('¿Por qué la primera?')),'glint',15))
          next.append(btn('ns-quiet',uiText('Dame otras'),()=>send(uiText('Dame otras')),'related',15))
        }
        if(next.childElementCount)turn.append(next)
      }
      feed.append(turn)
      turn.querySelectorAll('.ns-pick').forEach((node,i)=>node.style.setProperty('--slot',Math.min(4,i)))
    }
    function thinking(on){
      chatDialog.classList.toggle('thinking',on)
      const greeting=chatPane.querySelector('.ns-chat-head .ns-greet')
      greeting.disabled=on
      if(on)A.react(greeting.firstElementChild,'idle')
      else attention()
      submit.replaceChildren(icon(on?'close':'right',21))
      submit.title=on?uiText('Detener respuesta'):uiText('Enviar mensaje')
      submit.setAttribute('aria-label',submit.title)
      clear.disabled=on||!feed.querySelector('.ns-question')
      for(const n of chatPane.querySelectorAll('.ns-chat-privacy,.ns-prompts button,.ns-disclosure button,.mk-compare-now,.mk-follow>.ns-quiet'))n.disabled=on
      const deepen=chatPane.querySelector('.mk-follow .nr-deepen')
      if(deepen&&!chatPane.querySelector('.mk-follow .nr-cloud-reading'))deepen.disabled=on
    }
    function restoreQuestion(message,reference,context){
      if(input.value)return
      input.value=message
      draftContext=context
      if(reference)input.nekoReference={message,reference}
      else delete input.nekoReference
      paintContext()
    }
    function stop(){
      const focus=chatDialog.contains(document.activeElement)
      cancelChat()
      waiting?.remove()
      const q=feed.lastElementChild
      if(q?.classList.contains('ns-question')){
        restoreQuestion(q.textContent,waiting?.nekoReference,waiting?.nekoContext)
        q.remove()
      }
      waiting=null
      thinking(false)
      if(!thread.length){redrawChat(focus);return}
      updateLatest()
      if(focus&&!chatDialog.hidden&&!globalThis.nekoPhone)input.focus({preventScroll:true})
    }
    function serviceError(t,message,reference,typed,context){
      if(typed)restoreQuestion(message,reference,context)
      const code=t.routing?.cloud
      if(code==='locked'){
        api.account?.()?.pauseForUnlock?.()
        // The lock observer can synchronously tear down the conversation.
        if(!chatPane)return
        chatPane.querySelector('.ns-chat-head small').textContent=status()
      }
      const failed=el('div','ns-answer')
      failed.dataset.transient='true'
      failed.dataset.engine='unavailable'
      const speaker=el('div','ns-speaker')
      const edit=['invalid','offTopic','unsafe','unsupported'].includes(code)
      speaker.append(mika(30,edit?'curious':'oops'),el('strong','','Mika'),el('small','ns-context',edit?uiText('Ajustar pregunta'):uiText('Chat en pausa')))
      const actions=el('div','mk-follow')
      if(edit){
        actions.append(btn('ns-quiet',uiText('Editar pregunta'),()=>{
          clearContext()
          input.value=''
          restoreQuestion(message,reference,context)
          input.focus()
          input.select()
        },'nib',15))
      }else if(code==='locked'||code==='quota'){
        actions.append(btn('ns-quiet',uiText('Cupo de Mika'),()=>{
          open('profile')
          pane.querySelector('.ns-quota-action')?.focus()
        },code==='locked'?'shield':'signal',15))
      }else if(code==='unauthorized'&&api.openAccount){
        actions.append(btn('ns-quiet',uiText('Mi cuenta y dispositivos'),()=>{leaveChat();api.openAccount()},'shield',15))
      }else{
        actions.append(btn('ns-quiet',uiText('Reintentar'),()=>send(message,reference,typed&&input.value.trim()===message,context),'refresh',15))
      }
      const catalog=btn('ns-quiet',uiText('Solo catálogo'),()=>setChatEnabled(false),'library',15)
      catalog.title=uiText('Desactivar los análisis en línea para este perfil')
      if(!edit)actions.append(catalog)
      failed.append(speaker,el('p','',t.answer),actions)
      feed.append(failed)
    }
    async function send(raw,reference=null,typed=false,context=null){
      const text=String(raw||'').trim().slice(0,420)
      if(!text||locked||!chatPane||chatDialog.hidden||busy())return
      if(owner!==identity()){resetChat();return}
      if(chatPane.querySelector('.nr-cloud-controls[aria-busy=true]')){api.notice(uiText('Puedes cancelar la lectura antes de seguir.'));return}
      if(T.privateMessage(text)){
        api.notice(uiText('Para proteger tus datos, escribe solo el título o tus preferencias.'))
        input.focus()
        A.react(feed.querySelector('.ns-night .nv-mika')||chatPane.querySelector('.ns-chat-head .nv-mika'),'oops')
        return
      }
      globalThis.NekoUsage?.hit('mika')
      // Follow-up buttons refer to the previous answer, even when the user has
      // navigated to a different title in the meantime.
      context??=typed?draftContext??captureContext():{scope:null,reference:null}
      if(typed){input.value=draft='';draftReference=null;clearContext()}
      const disclosure=chatPane.querySelector('.ns-disclosure')
      if(chatEnabled()&&disclosure){
        informed.add(book.active)
        disclosure.remove()
        input.removeAttribute('aria-describedby')
        paintContext()
      }
      const n=++chatJob
      const live=()=>chatJob===n&&owner===identity()
      thinking(true)
      if(companion)presence().chatStatus('thinking')
      feed.querySelector('.ns-hello')?.remove()
      // A failed request is visible only until the next submission.
      const failed=feed.querySelector('.ns-answer[data-transient]')
      if(failed){
        failed.previousElementSibling?.remove()
        failed.remove()
      }
      question(text)
      waiting=el('div','ns-wait')
      waiting.nekoReference=reference
      waiting.nekoContext=context
      const lookup=!!globalThis.NekoScoreboard?.parse(text,thread.at(-1))
      const message=el('span','ns-thought',lookup?uiText('Revisando la referencia…'):uiText('Leyendo tu pregunta…'))
      waiting.setAttribute('aria-atomic','true')
      const actor=mika(58,lookup?'search':'think')
      waiting.append(actor,message)
      if(companion){
        const trail=el('span','mp-trace')
        trail.setAttribute('aria-hidden','true')
        trail.append(el('i'),el('i'),el('i'))
        waiting.append(trail)
      }
      feed.append(waiting)
      feed.scrollTop=feed.scrollHeight
      updateLatest()
      if(globalThis.nekoPhone)input.blur()
      else input.focus({preventScroll:true})
      try{
        const turn=await brain.ask(text,thread,live,(label,stage)=>{
          if(!live())return
          waiting.dataset.step=stage==='search'?'search':'think'
          A.react(actor,stage==='search'?'search':'think')
          if(message.textContent!==label)message.textContent=label
        },reference,context)
        if(!live())return
        if(!turn)throw new Error(uiText('Consulta no válida'))
        const reading=readingPosition()
        waiting.remove()
        if(turn.transient)serviceError(turn,text,reference,typed,context)
        else{
          if(turn.items.length&&['taste','similar','recommend'].includes(turn.plan.intent))dirty=true
          thread.push(turn)
          if(thread.length>12){
            thread.shift()
            feed.firstElementChild?.remove()
            feed.firstElementChild?.remove()
          }
          if(state.rememberChat){state.conversation=thread.filter(t=>t.route!=='agent');persist()}
          answer(turn,true)
        }
        if(!live())return
        if(!chatDialog.hidden)restoreReading(reading)
        if(companion)presence().chatStatus(turn.transient?'error':'ready')
      }catch{
        if(live()){
          stop()
          if(companion)presence().chatStatus('error')
          A.react(feed.querySelector('.ns-night .nv-mika')||chatPane.querySelector('.ns-chat-head .nv-mika'),'oops')
          api.notice(uiText('No pude completar la consulta. Inténtalo de nuevo.'))
        }
      }finally{
        if(live()){
          waiting=null
          thinking(false)
        }
        else if(chatJob===n)resetChat()
      }
    }
    brand()
    return {brand,header,open,close,key,back,opinions,vote,flush,top:brain.top,profile,radar,knowledge,introduce,
      minimize,endChat,resetChat,initialMember,get chatOpen(){return visible()},
      get welcome(){return welcome},get active(){return !!layer||!!welcome}}
  }
  globalThis.NekoStudio={create}
})()
