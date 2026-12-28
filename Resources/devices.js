;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  function connect(api,{action,hint}){
    const {el,btn,icon,state}=api
    // The short code only locates the exchange. The native layer retains the
    // private ticket and account key, including while the user picks a profile.
    function devicePair({body,account,copy,profile,exit,seed,command,row}){
      const trusted=account.status.linked
      const expired=copy('That code expired. Start again on the new device.','El código venció. Vuelve a empezar en el dispositivo nuevo.')
      const back=()=>command(uiText('Cancelar'),exit,'close','nj-quiet')
      let done=false,session=false,waiting=false,timer=0,tick=0,phase='',attempts=0
      const stop=()=>{
        clearTimeout(timer);clearInterval(tick)
        if(session)account.pair('pairCancel').catch(()=>{})
        session=false
      }
      function screen(title,subtitle){
        body.replaceChildren()
        const h=el('strong','',title)
        h.tabIndex=-1
        body.append(h,hint(subtitle))
        body.closest('.nj-body').scrollTop=0
        h.focus({preventScroll:true})
      }
      function fail(message){
        stop()
        screen(copy('Device not connected','Dispositivo sin conectar'),message||expired)
        row(command(uiText('Reintentar'),start,'refresh','nj-primary'),back())
      }
      function entry(){
        const note=copy('On the new device, open My account & devices and select Connect this device.','En el equipo nuevo abre Mi cuenta y dispositivos y elige Conectar este dispositivo.')
        screen(copy('Connect another device','Conectar otro dispositivo'),note)
        const field=el('input','nj-file nj-pair-entry')
        field.autocomplete='off';field.spellcheck=false;field.maxLength=80;field.autocapitalize='characters'
        field.placeholder=copy('8 characters or link','8 caracteres o enlace')
        field.setAttribute('aria-label',field.placeholder)
        field.value=seed||''
        const msg=hint('')
        msg.setAttribute('role','alert')
        function read(raw){
          const key=raw.trim().replace(/^neko-pocket:\/\/pair\//i,'').replace(/[- ]/g,'').toUpperCase()
          const valid=/^[0-9A-HJKMNP-TV-Z]{8}$/.test(key)
          field.setAttribute('aria-invalid',String(!valid))
          msg.textContent=valid?'':copy('Check the device code. It has 8 characters.','Revisa el código de dispositivo. Tiene 8 caracteres.')
          if(valid)field.value=key.slice(0,4)+' '+key.slice(4)
          return valid?key:''
        }
        body.append(field,msg)
        const submit=command(copy('Compare numbers','Comparar números'),()=>{
          const code=read(field.value)
          if(code)run('pairJoin',{code})
          else field.focus()
        },'platforms','nj-primary')
        field.oninput=()=>{field.removeAttribute('aria-invalid');msg.textContent=''}
        field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()}
        if(seed)read(seed)
        const buttons=[submit]
        if(globalThis.nekoTogether?.scanQR)buttons.push(command(copy('Read QR from image','Leer QR de una imagen'),async()=>{
          try{
            const text=await globalThis.nekoTogether.scanQR()
            if(!done&&text)read(text)
          }catch{msg.textContent=copy('Could not read the QR. Enter the code instead.','No pude leer el QR. Escribe el código.')}
        },'eye'))
        row(...buttons,back())
        field.focus()
      }
      function pick(members){
        const name=profile().name
        if(members.length&&members.every(m=>m.localProfileID)){
          screen(copy('Already on this device','Ya están en este equipo'),
            copy('Choose a profile from the profile picker to switch libraries.','Para cambiar de biblioteca, abre el selector de perfiles y elige el tuyo.'))
          row(back())
          return
        }
        screen(copy('Whose profile goes here?','¿Qué perfil quieres aquí?'),
          copy('Only the one you choose will appear. Add others later on a shared device.','Solo se añadirá el que elijas. Si compartes el equipo, podrás añadir más después.'))
        const list=el('div','nj-household')
        for(const m of members){
          const tile=el('button','nj-member'),caption=el('span')
          caption.append(el('b','',m.name),el('small','',m.localProfileID?copy('Already on this device','Ya está en este equipo'):copy('Choose profile','Elegir perfil')))
          tile.append(NekoAvatars.draw(m.avatar,m.color,48),caption,icon('right',17))
          tile.disabled=!!m.localProfileID
          tile.onclick=()=>{
            const used=['saved','likes','dislikes','history','genres','avoidGenres'].some(k=>state[k]?.length)||state.journal.pins?.length
            screen(copy('Sync “'+m.name+'” here?','¿Sincronizar «'+m.name+'» aquí?'),
              used?copy('Your local profile “'+name+'” has data. Lists will merge and the latest progress wins. If it belongs to someone else, cancel and create a separate local profile first.',
              'El perfil local «'+name+'» tiene datos. Se unirán las listas y se conservará el avance más reciente. Si es de otra persona, cancela y crea otro perfil local primero.'):
              copy('Your list, preferences and progress will sync with this device.','Tu lista, preferencias y avance se sincronizarán en este dispositivo.'))
            row(command(used?uiText('Vincular y combinar'):copy('Sync this profile','Sincronizar este perfil'),async()=>{
              await account.run('pairSelect',{memberID:m.id})
              if(!done&&!account.status.linked&&['pairExpired','pairMismatch'].includes(account.status.code))fail(account.status.message)
            },'check','nj-primary'),command(uiText('Volver'),()=>pick(members),'left'),back())
          }
          list.append(tile)
        }
        body.append(list)
        row(back())
      }
      function draw(r){
        if(r.pairState===phase)return
        phase=r.pairState
        if(phase==='choose'){
          clearInterval(tick)
          tick=setInterval(()=>{if(Date.now()>=r.expiresAt&&!account.status.busy)fail(expired)},1000)
          pick(r.members)
          return
        }
        if(phase==='approved'){
          session=false
          clearInterval(tick)
          screen(copy('Device approved','Dispositivo autorizado'),copy('Choose your profile on the new device to finish.','Para terminar, elige tu perfil en el dispositivo nuevo.'))
          row(command(copy('Done','Listo'),()=>{exit();account.run('status')},'check','nj-primary'))
          return
        }
        const code=el('output','nj-pair-code')
        if(phase==='waiting'&&!trusted){
          const link='neko-pocket://pair/'+r.code
          screen(copy('Use your connected device','Usa tu equipo conectado'),
            copy('Scan with its camera, or enter this code under My account & devices → Connect another device.','Escanea con su cámara o escribe el código en Mi cuenta y dispositivos → Conectar otro dispositivo.'))
          const group=el('div','nj-pair-ticket'),qr=el('div','nj-pair-qr'),details=el('div')
          code.textContent=r.code.slice(0,4)+' '+r.code.slice(4)
          const message=hint(copy('For your own devices only','Solo para tus dispositivos'))
          message.setAttribute('role','status')
          const share=command(copy('Copy link','Copiar enlace'),async()=>{
            try{await navigator.clipboard.writeText(link);message.textContent=copy('Link copied','Enlace copiado')}
            catch{
              const field=el('input','nj-file')
              field.value=link;field.readOnly=true
              field.setAttribute('aria-label',copy('Device link','Enlace de dispositivo'))
              share.replaceWith(field);field.focus();field.select()
              message.textContent=copy('Select Copy.','Elige Copiar.')
            }
          },'deck')
          details.append(code,message,share)
          group.append(qr,details);body.append(group)
          globalThis.nekoTogether?.showQR(link,qr,copy('Connect device','Conectar dispositivo'))
        }else if(phase==='checking'){
          screen(copy('Compare both screens','Compara ambas pantallas'),trusted?
            copy('Approve only your own device, with the same six digits. It will have access to the entire account, including all profiles.','Autoriza solo un equipo tuyo con los mismos seis dígitos. Tendrá acceso a toda la cuenta, incluidos los demás perfiles.'):
            copy('Confirm these digits on your other device. If they differ, cancel.','Confirma estos dígitos en tu otro equipo. Si son distintos, cancela.'))
          code.textContent=r.digits.slice(0,3)+' '+r.digits.slice(3)
          body.append(code)
        }else if(phase==='waiting'){
          screen(copy('Waiting for the other screen','Esperando la otra pantalla'),copy('Keep Neko open on both devices.','Mantén Neko abierto en ambos dispositivos.'))
        }else{fail(expired);return}
        const time=el('span','nj-pair-time')
        const update=()=>{
          const left=Math.ceil((r.expiresAt-Date.now())/1000)
          if(left<=0){if(!waiting)fail(expired);return}
          time.textContent=copy('Expires in ','Vence en ')+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')
        }
        clearInterval(tick)
        tick=setInterval(update,1000);update()
        body.append(time)
        if(phase==='checking'&&trusted){
          row(command(copy('Numbers match · Approve','Coinciden · Autorizar'),()=>run('pairApprove',{digits:r.digits,confirm:true}),'check','nj-primary'),back())
        }else row(back())
      }
      async function run(action,fields){
        if(done||waiting)return
        if(action==='pairPoll'&&account.status.busy){timer=setTimeout(poll,1600);return}
        waiting=true;session=true
        if(action!=='pairPoll'){
          screen(copy('Connecting…','Conectando…'),copy('Keep Neko open on both devices.','Mantén Neko abierto en ambos dispositivos.'))
          if(action!=='pairApprove')row(back())
        }
        try{
          const r=await account.pair(action,fields)
          if(done)return
          attempts=0
          draw(r)
          if(phase==='waiting'||(phase==='checking'&&!trusted))timer=setTimeout(poll,1900)
        }catch(e){
          if(done)return
          if(e.code==='busy'&&attempts++<4)timer=setTimeout(()=>run(action,fields),1500)
          else if(action==='pairPoll'&&e.code==='offline'&&attempts++<3)timer=setTimeout(poll,3000*attempts)
          else fail(e.message)
        }finally{waiting=false}
      }
      function poll(){
        if(done)return
        if(document.hidden)timer=setTimeout(poll,2200)
        else run('pairPoll')
      }
      function start(){
        phase='';attempts=0
        if(trusted)entry()
        else run('pairStart')
      }
      start()
      return ()=>{done=true;stop()}
    }
    function accountPanel(container,options={}){
      const account=api.account?.()
      if(!account)return
      const section=el('section','nj-account'),title=el('h3'),status=hint(''),body=el('div','nj-account-options')
      const label=el('span'),art=el('span','nj-emblem')
      art.setAttribute('aria-hidden','true')
      art.append(icon('platforms',32),icon('glint',17))
      const local=id=>globalThis.profileBook?.profiles?.find(p=>p.id===id)
      const profile=()=>local(globalThis.profileBook?.active)
      const copy=(en,es)=>globalThis.NekoLocale?.english?en:es
      const access=copy('Your recovery key unlocks all profiles. Keep it private.','Tu clave de recuperación da acceso a todos los perfiles. Guárdala en privado.')
      let stopPair,initial=options.code
      const feature=(name,description,glyph,fn)=>{
        const link=command(name,fn,glyph,'nj-choice')
        link.querySelector('span').append(el('small','',description))
        link.append(icon('right',17))
        body.append(link)
      }
      let credentials=null,roster=null,selected=null,feedback='',revision=0,timeout=0
      function forget(){
        credentials=roster=selected=null
        clearTimeout(timeout)
        revision++
      }
      async function browse(fields={},note=''){
        const token=++revision
        const found=await account.run('members',fields)
        if(!alive||token!==revision||document.hidden)return
        if(!found){
          const owner=local(fields.source)
          if(owner&&account.status.code==='locked')status.textContent=copy(
            'Switch to “'+owner.name+'” and unlock sync there first.',
            'Cambia al perfil «'+owner.name+'» y desbloquea la sincronización allí primero.')
          return
        }
        credentials=fields
        roster=found
        feedback=note
        selected=null
        clearTimeout(timeout)
        if(fields.key)timeout=setTimeout(()=>render('',false),90000)
        render(found.household?'members':'combine')
      }
      title.append(art,label)
      status.setAttribute('role','status')
      section.setAttribute('aria-label',uiText('Cuenta Neko'))
      section.append(title,status,body)
      container.append(section)
      let previous='',expiry=0,mode='',alive=true
      const command=(name,fn,glyph,style='')=>{
        const n=action(name,()=>{if(!account.status.busy)fn()},glyph)
        if(style)n.classList.add(style)
        return n
      }
      const row=(...buttons)=>{
        const r=el('div','nj-actions')
        r.append(...buttons)
        body.append(r)
      }
      const hide=()=>{
        stopPair?.();stopPair=null
        clearTimeout(expiry)
        for(const field of body.querySelectorAll('input,textarea'))field.value=''
      }
      const render=(page='',focus=true)=>{
        hide()
        if(!['members','combine','add','new'].includes(page))forget()
        mode=page
        body.replaceChildren()
        const accountState=account.status
        const cancel=command(uiText('Volver'),()=>render(),'close')
        const name=profile()?.name||uiText('este perfil')
        const about=uiText('Se cifran la lista, gustos, filtros sin texto y ajustes de catálogo y avance de «')+name+'».'
        const rememberText=!state.remember?uiText(' Historial y escenas en pausa.'):
          uiText(' También progreso, escenas y aperturas.')+(state.learning?uiText(' Mika recuerda lo que dejas pendiente.'):uiText(' El aprendizaje está desactivado aquí.'))
        if(accountState.locked&&accountState.linked){
          body.append(hint(copy('Neko needs the account key saved in Keychain to resume syncing. Your local library is still available.',
            'Para volver a sincronizar, Neko necesita la clave de tu cuenta guardada en el llavero. Puedes seguir usando tu biblioteca local.')))
          if(!globalThis.nekoPhone)body.append(hint(copy('macOS may ask for your login password in a system window.',
            'macOS puede pedirte la contraseña de inicio de sesión en una ventana del sistema.')))
          row(command(copy('Unlock and sync','Desbloquear y sincronizar'),()=>account.run('unlock'),'shield','nj-primary'))
        }else if(!accountState.ready){
          if(accountState.code)row(command(uiText('Reintentar'),()=>account.run('status'),'refresh'))
        }else if(page==='device'){
          stopPair=devicePair({body,account,copy,profile,exit:()=>render(),seed:initial,command,row})
          initial=null
          return
        }else if(page==='link'){
          body.append(el('strong','',copy('Find your profiles','Encuentra tus perfiles')),hint(access))
          const input=el('input','nj-file')
          input.type='password'
          input.autocapitalize='none';input.autocomplete='off';input.spellcheck=false
          input.setAttribute('autocorrect','off')
          input.placeholder=uiText('Pega la clave de tu otro equipo')
          input.setAttribute('aria-label',uiText('Clave de recuperación'))
          input.maxLength=96
          body.append(input)
          const submit=command(copy('See profiles','Ver perfiles'),()=>{
            const key=input.value.trim()
            if(!/^neko1-[\w-]{43}$/.test(key)){
              input.setAttribute('aria-invalid','true')
              status.textContent=uiText('Introduce la clave completa que empieza por neko1-.')
              input.setCustomValidity(status.textContent)
              input.reportValidity()
              input.focus()
              return
            }
            input.value=''
            browse({key})
          },'user','nj-primary')
          input.oninput=()=>{input.setCustomValidity('');input.removeAttribute('aria-invalid')}
          input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()}
          row(submit,cancel)
        }else if(['create','add','upgrade'].includes(page)){
          const create=page==='create',upgrade=page==='upgrade'
          const title=create?uiText('Crear cuenta'):upgrade?copy('Enable shared profiles','Activar perfiles compartidos'):copy('Add a separate profile','Añadir un perfil independiente')
          body.append(el('strong','',title),hint(about+rememberText))
          if(create)body.append(hint(uiText('Guarda una copia privada de la clave del llavero. Sin ella ni un equipo conectado no podrás recuperar la cuenta.')))
          body.append(hint(uiText('Los cambios y borrados llegan a todos tus equipos. Chats, vídeos, claves, permisos y títulos para adultos quedan fuera.')))
          const input=el('input','nj-file')
          input.value=name;input.maxLength=24;input.autocomplete='off'
          const caption=copy('Name on this account','Nombre en la cuenta')
          input.setAttribute('aria-label',caption)
          body.append(hint(caption),input)
          const submit=command(create?uiText('Crear y sincronizar'):title,()=>{
            if(!input.value.trim()){input.focus();return}
            account.run(create?'create':upgrade?'household':'addMember',{...credentials,name:input.value.trim()})
          },'check','nj-primary')
          input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()}
          row(submit,cancel)
        }else if(page==='new'){
          body.append(el('strong','',copy('A profile for someone else','Un perfil para otra persona')),
            hint(copy('This adds an empty library to this account and this device. For someone with their own account, use Friends.','Añade una biblioteca vacía a esta cuenta y a este equipo. Para alguien con su propia cuenta, usa Amigos.')))
          const input=el('input','nj-file')
          input.placeholder=uiText('Nombre')
          input.setAttribute('aria-label',input.placeholder)
          input.autocomplete='off';input.maxLength=24
          const faces=el('div','nj-faces')
          const labels=NekoAvatars.labels
          const available=labels.findIndex((_,index)=>!roster.members.some(m=>m.avatar===index))
          let avatar=available<0?roster.members.length%labels.length:available
          const pick=index=>{
            avatar=index
            Array.from(faces.children).forEach((face,i)=>face.setAttribute('aria-pressed',String(i===avatar)))
          }
          labels.forEach((label,i)=>{
            const face=btn('nj-face',label,()=>pick(i),'',0,false)
            face.append(NekoAvatars.draw(i,i,40))
            faces.append(face)
          })
          pick(avatar)
          body.append(input,faces)
          const submit=command(uiText('Crear perfil'),async()=>{
            const name=input.value.trim()
            if(!name){input.focus();return}
            const result=await account.run('createMember',{name,avatar,color:avatar})
            if(!result||!alive||mode!=='new')return
            if(result.skipped)browse({},copy('Created on your account. Select the profile to add it here.','Creado en tu cuenta. Selecciona el perfil para añadirlo aquí.'))
            else browse({},copy('Profile created. You’re still using ','Perfil creado. Sigues usando ')+profile().name+'.')
          },'plus','nj-primary')
          input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit.click()}
          row(submit,command(uiText('Volver'),()=>render('members'),'close'))
        }else if(page==='members'){
          const linked=accountState.linked
          body.append(el('strong','',linked?copy('Profiles on this account','Perfiles de la cuenta'):copy('Which profile is yours?','¿Cuál es tu perfil?')))
          body.append(hint(linked?copy('Only add people who use this device. Each profile has its own list, history and friends.','Añade solo a quienes usen este equipo. Cada perfil tiene su lista, historial y amigos.'):
            copy('Choose yours to sync it, or add a new one to keep your lists and progress separate.','Elige el tuyo para sincronizarlo o añade uno nuevo para mantener las listas y el progreso por separado.')))
          if(feedback){
            const result=hint(feedback)
            result.setAttribute('role','status')
            body.append(result)
          }
          const list=el('div','nj-household')
          for(const member of roster.members){
            const own=member.id===accountState.memberID,here=local(member.localProfileID)
            const clickable=!here&&!own
            const tile=el(clickable?'button':'div','nj-member')
            if(own)tile.setAttribute('aria-current','true')
            if(clickable)tile.onclick=async()=>{
              if(account.status.busy)return
              if(!linked){selected=member;render('combine');return}
              const result=await account.run('importMembers',{memberIDs:[member.id]})
              if(result&&alive&&mode==='members')browse({},result.added?
                copy(member.name+' is now in the profile picker.',member.name+' ya aparece en el selector de perfiles.'):
                copy('Check the profile limit or a duplicate name.','Revisa el límite de perfiles o si hay un nombre repetido.'))
            }
            const caption=el('span')
            const status=el('small','',own?copy('Active profile','Perfil activo'):here?
              copy('On this device','En este equipo')+(here.name===member.name?'':' · '+here.name):linked?copy('Add to this device','Añadir a este equipo'):copy('Use this profile','Usar este perfil'))
            if(own||here||linked)status.prepend(icon(own?'check':here?'platforms':'cloudShelf',15))
            caption.append(el('b','',member.name),status)
            tile.append(NekoAvatars.draw(member.avatar,member.color,50),caption)
            if(clickable)tile.append(icon(linked?'plus':'right',17))
            list.append(tile)
          }
          body.append(list)
          if(linked){
            if(roster.members.filter(m=>!m.localProfileID).length>1)row(command(copy('Add all to this device','Añadir todos a este equipo'),async()=>{
              const result=await account.run('importMembers')
              if(result&&alive&&mode==='members')browse({},copy('Added ','Añadidos ')+result.added+(result.skipped?copy(' · Skipped ',' · Omitidos ')+result.skipped:''))
            },'platforms'))
            const member=roster.member
            if(member&&['name','color','avatar'].some(k=>profile()?.[k]!==member[k])){
              row(command(copy('Use my local name and avatar','Usar mi nombre y avatar locales'),async()=>{
                const result=await account.run('updateMember',{rosterRevision:roster.rosterRevision})
                if(result&&alive&&mode==='members')browse({},copy('Profile updated','Perfil actualizado'))
              },'user'))
            }
            if(roster.members.length<8&&globalThis.profileBook.profiles.length<8){
              row(command(uiText('Crear perfil'),()=>render('new'),'plus'),cancel)
            }else row(cancel)
          }else{
            if(roster.members.length<8)row(command(copy('Add my own profile','Añadir mi propio perfil'),()=>render('add'),'plus','nj-primary'),cancel)
            else row(cancel)
          }
        }else if(page==='combine'){
          const target=selected?selected.name:copy('the original profile','el perfil original')
          body.append(el('strong','',copy('Sync “'+name+'” with “'+target+'”?','¿Sincronizar «'+name+'» con «'+target+'»?')),
            hint(uiText('Se unirán las listas y se usarán los ajustes de la cuenta y el progreso más reciente.')),hint(access))
          if(!selected)body.append(hint(copy('To keep your data separate, enable shared profiles on the original device first.','Para mantener tus datos separados, activa los perfiles compartidos en el dispositivo original primero.')))
          row(command(uiText('Vincular y combinar'),()=>account.run(selected?'selectMember':'link',
            {...credentials,...(selected?{memberID:selected.id}:{})}),'check','nj-primary'),
            command(uiText('Volver'),()=>render(selected?'members':''),'close'))
        }else if(page==='erase'||page==='unlink'){
          const erase=page==='erase'
          body.append(el('strong','',erase?uiText('¿Eliminar la cuenta de todos tus equipos?'):uiText('¿Desconectar «')+name+'»?'),
            hint(erase?uiText('La copia de la nube se borrará definitivamente y la clave dejará de funcionar. Las bibliotecas locales se conservan.'):copy('Your local library and other profiles stay on this device. Keep a copy of your key.','La biblioteca local y los otros perfiles seguirán en este equipo. Conserva una copia de la clave.')))
          if(erase)body.append(hint(copy('This erases all profiles on this account, including other people’s data.','Se borrarán todos los perfiles de la cuenta, incluidos los datos de otras personas.')))
          row(cancel,command(erase?uiText('Eliminar definitivamente'):copy('Disconnect this profile','Desconectar este perfil'),()=>account.run(page,{confirm:true,all:erase}),'clear','nj-danger'))
        }else if(page==='reveal'){
          body.append(hint(access+copy(' Hidden after 45 seconds.',' Se ocultará en 45 segundos.')))
          const field=el('textarea','nj-file nj-secret')
          field.rows=globalThis.nekoPhone||window.innerWidth<560?3:2
          field.readOnly=true;field.autocomplete='off';field.spellcheck=false
          field.setAttribute('aria-label',uiText('Clave privada de recuperación'))
          field.onclick=()=>field.select()
          body.append(field)
          if(!globalThis.nekoPhone)body.append(hint(uiText('El portapapeles universal del Mac puede compartir la clave con tus otros equipos.')))
          row(command(uiText('Copiar clave'),()=>account.run('copy'),'deck','nj-primary'),command(uiText('Ocultar'),()=>render(),'eyeOff'))
          account.run('reveal').then(key=>{
            if(!alive||!field.isConnected||mode!=='reveal'||document.hidden)return
            if(!key){render();return}
            field.value=key
            expiry=setTimeout(()=>render('',false),45000)
            field.focus();field.select()
          })
        }else if(page==='manage'&&accountState.linked){
          body.append(el('strong','',copy('Sync and recovery','Sincronización y recuperación')),hint(about+rememberText),hint(access))
          row(command(uiText('Sincronizar ahora'),()=>account.run('sync'),'refresh'),
            command(uiText('Ver clave privada'),()=>render('reveal'),'eye'))
          row(command(uiText('Desconectar'),()=>render('unlink'),'platforms','nj-quiet'),
            command(uiText('Eliminar cuenta'),()=>render('erase'),'clear','nj-quiet'))
          row(cancel)
        }else{
          if(accountState.linked){
            feature(copy('Connect another device','Conectar otro dispositivo'),
              copy('Enter the code from your new Mac or iPhone.','Escribe el código de tu nuevo Mac o iPhone.'),'platforms',()=>render('device'))
            feature(accountState.household?copy('Profiles on this account','Perfiles de la cuenta'):copy('Enable shared profiles','Activar perfiles compartidos'),
              copy('Choose who appears on this device.','Elige quién aparece en este equipo.'),'user',()=>accountState.household?browse():render('upgrade'))
          }else{
            if(initial){
              body.append(hint(copy('Open the link on a device that is already synced.','Abre el enlace en un equipo que ya esté sincronizado.')))
              initial=null
            }
            feature(copy('Connect this device','Conectar este dispositivo'),
              copy('Already use Neko sync? Bring your profile with a QR or code.','¿Ya sincronizas en otro equipo? Trae tu perfil con un QR o código.'),'platforms',()=>render('device'))
            for(const source of accountState.sources||[]){
              const owner=local(source)
              if(owner)feature(copy('Use '+owner.name+'’s account','Usar la cuenta de '+owner.name),
                copy('Choose a profile or create a separate library.','Elige un perfil o crea una biblioteca independiente.'),'user',()=>browse({source}))
            }
            feature(copy('Create my account','Crear mi cuenta'),
              copy('Sync this profile for the first time. No email or password.','Sincroniza este perfil por primera vez. Sin correo ni contraseña.'),'cloudShelf',()=>render('create'))
          }
          if(globalThis.nekoTogether?.people)feature(copy('Friends','Amigos'),
            copy('Different accounts? Share lists and watch together.','¿Cuentas distintas? Compartan listas y vean juntos.'),'duo',()=>{
              section.closest('dialog').close();globalThis.nekoTogether.people()
            })
          row(accountState.linked?command(copy('Sync and recovery','Sincronización y recuperación'),()=>render('manage'),'shield','nj-quiet'):
            command(copy('Use a recovery key','Usar clave de recuperación'),()=>render('link'),'shield','nj-quiet'))
        }
        if(!page&&accountState.cleanupPending){
          body.append(hint(copy('Your local profiles were disconnected. Some unused keys are still in Keychain. Removing them may require system approval.',
            'Los perfiles se desvincularon de este dispositivo. Quedan claves sin uso en el llavero. El sistema puede pedir permiso para eliminarlas.')))
          row(command(copy('Remove unused keys','Eliminar claves sin uso'),()=>account.run('cleanupKeys',{confirm:true}),'clear','nj-quiet'))
        }
        if(focus){
          const prompt=body.querySelector('strong')
          if(prompt)prompt.tabIndex=-1
          ;(prompt||body.querySelector('button'))?.focus({preventScroll:true})
          section.scrollIntoView({block:'start',behavior:'instant'})
        }
      }
      const update=info=>{
        const position=[info.ready,info.linked,info.locked,info.household,info.memberID,info.sources,!!info.cleanupPending,!info.ready&&!!info.code].join('-')
        const last=info.updated?new Date(info.updated).toLocaleString(globalThis.NekoLocale?.english?'en-US':'es-CO',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):''
        section.dataset.linked=String(info.linked)
        label.textContent=profile()?.name||'Neko'
        const portrait=profile()
        if(portrait&&art.dataset.avatar!==portrait.avatar+'/'+portrait.color){
          art.dataset.avatar=portrait.avatar+'/'+portrait.color
          art.replaceChildren(NekoAvatars.draw(portrait.avatar,portrait.color,43))
        }
        status.classList.toggle('nj-error',!!info.code)
        status.textContent=info.busy?(mode==='reveal'||info.locked&&info.linked?uiText('Accediendo al llavero…'):uiText('Actualizando…')):info.message||
          (info.locked&&info.linked?copy('Sync paused','Sincronización en pausa'):
            info.linked?(last?uiText('Última sincronización · ')+last:uiText('Primera sincronización pendiente')):uiText('Solo en este equipo'))
        if(previous!==position){
          const keepFocus=body.contains(document.activeElement)
          previous=position
          render(initial&&info.ready&&info.linked?'device':'',keepFocus)
        }
        for(const button of body.querySelectorAll('button'))button.setAttribute('aria-disabled',String(info.busy))
      }
      const off=account.subscribe(update)
      const conceal=()=>{if(mode==='reveal'||credentials?.key&&document.hidden)render('',false);else if(mode==='link'&&document.hidden)hide()}
      document.addEventListener('visibilitychange',conceal)
      window.addEventListener('blur',conceal)
      return ()=>{
        alive=false;hide();forget();off()
        document.removeEventListener('visibilitychange',conceal)
        window.removeEventListener('blur',conceal)
      }
    }
    return accountPanel
  }
  globalThis.NekoDevices=Object.freeze({connect})
})()
