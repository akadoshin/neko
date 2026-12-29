;(()=>{
  'use strict'
  const tr=(es,en)=>globalThis.NekoLocale?.english?en:es
  const searchKey=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
  const titleCount=n=>n+(n===1?tr(' título',' title'):tr(' títulos',' titles'))
  const organize=tr('Organizar','Organize')
  const createLabel=tr('Crear lista','Create list')
  const shared=tr('Listas compartidas','Shared lists')
  const removeLabel=tr('Quitar de Mi lista','Remove from My List')
  const savedLabel=tr('Mi lista','My List')
  function connect({state,btn,el,icon,pack,pic,cover,sameShow,notice,commit,pool}){
    const {key,limit,normalize,nameLimit,create,transferable}=NekoLibrary.collections
    const listFor=id=>state.collections.find(c=>c.id===id)
    const savedRow=item=>state.saved.find(row=>sameShow(row,item))
    const remap=(rows,replacement)=>{
      const keys=new Set(rows.map(key))
      for(const c of state.collections){
        if(c.keys.some(k=>keys.has(k)))
          c.keys=[...new Set(c.keys.map(k=>keys.has(k)?replacement&&key(replacement):k).filter(Boolean))]
      }
    }
    let dialog
    const close=()=>dialog?.close()
    function sheet(label,description,glyph='library'){
      close()
      const root=el('dialog','nc-dialog')
      dialog=root
      root.setAttribute('aria-labelledby','nc-title')
      const top=el('header'),copy=el('div'),title=el('h2','',label)
      title.id='nc-title'
      copy.append(title)
      if(description)copy.append(el('p','',description))
      const cancel=btn('nc-x',tr('Cerrar','Close'),close,'close',20,false)
      top.append(icon(glyph,32),copy,cancel)
      const body=el('div','nc-body'),foot=el('footer')
      root.append(top,body,foot)
      const revealSearch=()=>{
        const search=body.querySelector('.nc-search:focus-within')
        if(!search||!root.classList.contains('nc-keyboard'))return
        body.scrollTop+=search.getBoundingClientRect().top-body.getBoundingClientRect().top-6
      }
      body.addEventListener('focusin',revealSearch)
      const resize=event=>{
        const v=window.visualViewport
        if(v&&globalThis.nekoPhone&&v.scale===1){
          root.style.setProperty('--nc-height',v.height+'px')
          root.style.setProperty('--nc-top',v.offsetTop+'px')
          root.classList.toggle('nc-keyboard',v.height<window.innerHeight-90)
          root.classList.toggle('nc-short',v.height<235)
          if(event?.type==='resize')revealSearch()
        }
      }
      const vv=window.visualViewport
      function cleanup(){
        vv?.removeEventListener('resize',resize)
        vv?.removeEventListener('scroll',resize)
        if(dialog===root)dialog=null
        root.remove()
      }
      root.addEventListener('close',cleanup,{once:true})
      root.addEventListener('keydown',event=>event.stopPropagation())
      root.addEventListener('click',e=>{
        if(e.target!==root)return
        const r=root.getBoundingClientRect()
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()
      })
      return {body,foot,open:target=>{
        if(target)target.autofocus=true
        vv?.addEventListener('resize',resize)
        vv?.addEventListener('scroll',resize)
        resize()
        document.body.append(root)
        root.showModal()
      }}
    }
    const primary=(text,run,glyph='check')=>btn('nc-primary',text,run,glyph,19)
    const action=(text,run,glyph)=>btn('nc-action',text,run,glyph,19)
    function confirm(label,explanation,accept,run){
      const {body,foot,open}=sheet(label,'','alert')
      body.append(el('p','nc-explain',explanation))
      const cancel=action(tr('Cancelar','Cancel'),close,'close')
      const ok=primary(accept,()=>{close();run()},'clear')
      ok.classList.add('nc-danger')
      foot.append(cancel,ok)
      open(cancel)
    }
    function remove(item,run){
      const keys=new Set(state.saved.filter(r=>sameShow(r,item)).map(key))
      const n=state.collections.filter(c=>c.keys.some(k=>keys.has(k))).length
      if(!n)return run()
      confirm(tr('¿Quitar de Mi lista?','Remove from My List?'),
        tr('«'+item.title+'» también saldrá de tus listas personales. Las compartidas se mantendrán igual.',
          '“'+item.title+'” will also leave your personal lists. Shared lists will stay the same.'),
        tr('Quitar','Remove'),run)
    }
    function remember(row){
      const old=savedRow(row)
      if(old)return key(old)
      const entry=pack(row)
      state.saved.unshift(entry)
      globalThis.NekoUsage?.hit('saves')
      return key(entry)
    }
    const shareButton=row=>btn('nt-share nc-share',tr('Lista compartida','Shared list'),()=>{
      close()
      globalThis.nekoTogether?.lists(row)
    },'viewers',19)
    function checkButton(label,sub,glyph,on,select){
      const b=btn('nc-option',label,()=>select(b),glyph,21)
      b.setAttribute('aria-pressed',String(on))
      if(sub)b.querySelector('span').append(el('small','',sub))
      const tick=el('i','nc-tick')
      tick.append(icon('check',16))
      b.append(tick)
      return b
    }
    function choose(row){
      const entry=savedRow(row)
      const chosen=new Set(state.collections.filter(c=>entry&&c.keys.includes(key(entry))).map(c=>c.id))
      const {body,foot,open}=sheet(tr('Guardar en','Save to'),row.title,'addList')
      const hint=tr('Todo lo que guardas aparece aquí.','Everything you save appears here.')
      const base=checkButton(savedLabel,hint,'library',true,()=>{})
      base.disabled=true
      body.append(base)
      for(const c of state.collections){
        body.append(checkButton(c.name,titleCount(c.keys.length),'folder',chosen.has(c.id),b=>{
          if(chosen.has(c.id))chosen.delete(c.id)
          else chosen.add(c.id)
          b.setAttribute('aria-pressed',String(chosen.has(c.id)))
        }))
      }
      const add=action(createLabel,()=>edit(null,row,chosen),'plus')
      add.classList.add('nc-new')
      body.append(add)
      if(globalThis.nekoTogether?.allowed(row))body.append(shareButton(row))
      if(entry)foot.append(action(removeLabel,()=>remove(row,()=>{
        remap(state.saved.filter(r=>sameShow(r,row)))
        state.saved=state.saved.filter(r=>!sameShow(r,row))
        close();commit()
        notice(tr('Se quitó de Mi lista','Removed from My List'))
      }),'remove'))
      const done=primary(entry?tr('Listo','Done'):tr('Guardar','Save'),()=>{
        apply(row,chosen)
        close();commit()
        notice(entry?tr('Listas actualizadas','Lists updated'):tr('Añadido a Mi lista','Added to My List'))
      })
      foot.append(done)
      open(done)
    }
    function apply(row,chosen){
      const id=remember(row)
      for(const c of state.collections){
        if(chosen.has(c.id)){
          if(!c.keys.includes(id))c.keys.push(id)
        }else c.keys=c.keys.filter(k=>k!==id)
      }
    }
    function edit(original=null,row=null,chosen=null,draft=null){
      if(!original&&state.collections.length>=limit){
        const message=tr('Ya tienes '+limit+' listas. Edita una existente.','You have '+limit+' lists. Edit an existing one.')
        if(!dialog?.open)notice(message)
        else dialog.querySelector('.nc-new').replaceWith(el('p','nc-hint',message))
        return
      }
      const label=original?tr('Editar lista','Edit list'):createLabel
      const {body,foot,open}=sheet(label,row?row.title:tr('Solo para este perfil','Only for this profile'),'folder')
      const name=el('input','nc-name')
      name.type='text';name.maxLength=nameLimit;name.autocomplete='off'
      name.value=original?.name||draft?.name?.slice(0,nameLimit)||''
      name.placeholder=tr('Ej. Para el fin de semana','e.g. Weekend picks')
      const field=el('label','nc-field',tr('Nombre de la lista','List name'))
      field.append(name)
      const hint=el('p','nc-hint')
      hint.setAttribute('role','status')
      body.append(field,hint)
      const picks=new Map()
      for(const item of draft?.items||[]){
        if(!NekoTaste.allowed(item)||!transferable(item.title))continue
        const current=savedRow(item)||item
        picks.set(key(current),current)
      }
      if(original){
        const saved=new Map(state.saved.map(r=>[key(r),r]))
        for(const k of original.keys)if(saved.has(k))picks.set(k,saved.get(k))
      }
      if(row)picks.set(key(savedRow(row)||row),row)
      const done=primary(original?tr('Guardar cambios','Save changes'):createLabel,()=>{
        if(!validate())return
        const c=original||create(name.value)
        if(!original)state.collections.unshift(c)
        else c.name=normalize(name.value)
        c.keys=[...new Set([...picks.values()].map(remember))]
        if(row){chosen.add(c.id);apply(row,chosen)}
        const message=row?tr('Guardado en «'+c.name+'»','Saved to “'+c.name+'”'):
          original?tr('Lista actualizada','List updated'):tr('Lista creada','List created')
        close()
        const inline=!row&&!c.keys.length
        commit(row?undefined:c.id,inline?message:'')
        if(!inline)notice(message)
      },original?'check':'plus')
      function validate(){
        const value=normalize(name.value)
        const duplicate=state.collections.some(c=>c!==original&&searchKey(c.name)===searchKey(value))
        done.disabled=!value||duplicate
        name.setAttribute('aria-invalid',String(duplicate))
        hint.textContent=duplicate?tr('Ya tienes una lista con ese nombre.','This list name is already in use.'):
          value&&!transferable(value)?tr('Con este nombre se guardará solo en este dispositivo.','With this name the list will stay on this device.'):''
        return !done.disabled
      }
      name.oninput=validate
      name.onkeydown=e=>{
        if(e.key==='Enter'&&!e.isComposing){e.preventDefault();done.click()}
      }
      validate()
      if(!row)picker(body,picks)
      if(original)foot.append(action(tr('Eliminar lista','Delete list'),()=>{
        confirm(tr('¿Eliminar la lista?','Delete list?'),
          tr('Se eliminará «'+original.name+'». Conservarás todos los títulos en Mi lista.',
             '“'+original.name+'” will be deleted. Your titles will stay in My List.'),
          tr('Eliminar','Delete'),()=>{
            state.collections=state.collections.filter(c=>c!==original)
            commit('')
            notice(tr('Lista eliminada','List deleted'))
          })
      },'clear'))
      foot.append(done)
      open(!original&&!globalThis.nekoPhone?name:null)
    }
    function picker(body,picks){
      const info=el('div','nc-select')
      const count=el('strong')
      const update=()=>{count.textContent=titleCount(picks.size)}
      update()
      info.append(el('b','',tr('Añadir títulos','Add titles')),count)
      const label=el('div','nc-search')
      const search=el('input')
      search.type='search';search.autocomplete='off'
      search.placeholder=tr('Buscar en guardados y catálogo','Search saved titles and catalog')
      search.setAttribute('aria-label',search.placeholder)
      const clear=btn('nf-clear',tr('Borrar búsqueda','Clear search'),()=>{
        search.value=''
        render()
        search.focus({preventScroll:true})
      },'close',17,false)
      label.append(icon('search',19),search,clear)
      label.onclick=e=>{if(!e.target.closest('button,input'))search.focus()}
      const rows=el('div','nc-entries')
      body.append(info,label,rows)
      const source=new Map()
      const indexed=new Set()
      for(const item of [...picks.values(),...state.saved,...pool()]){
        const id=key(item)
        if(!item.title||indexed.has(id))continue
        indexed.add(id)
        for(const other of item.editions||[])indexed.add(other)
        source.set(id,{item,text:searchKey([item.title,...(item.aliases||[])].join(' '))})
      }
      const render=()=>{
        clear.hidden=!search.value
        rows.replaceChildren()
        const terms=searchKey(search.value).split(/\s+/)
        const matches=[...source].filter(([,r])=>terms.every(t=>r.text.includes(t)))
        if(!matches.length)rows.append(el('p','nc-explain',source.size?
          tr('Sin resultados. Prueba con otro nombre.','No matches. Try a different name.'):
          tr('Guarda esta lista y añade títulos desde sus fichas.','Save this list and add titles from their details.')))
        let next=0
        function batch(){
          const start=next
          for(const [id,{item}] of matches.slice(start,start+32)){
            const b=checkButton(item.title,[item.type,item.year].filter(Boolean).join(' · '),'',picks.has(id),b=>{
              if(picks.has(id))picks.delete(id)
              else picks.set(id,item)
              b.setAttribute('aria-pressed',String(picks.has(id)))
              update()
            })
            const art=el('span','nc-art')
            art.append(icon('cinema',18),pic(cover(item)))
            b.prepend(art)
            rows.append(b);next++
          }
          if(next<matches.length){
            const more=action(tr('Mostrar más','Show more'),()=>{
              more.remove();batch();rows.children[start+32]?.focus({preventScroll:true})
            },'down')
            rows.append(more)
          }
        }
        batch()
      }
      search.oninput=render
      render()
    }
    function mount(page,items,current,select,downloads,journal){
      const commands=el('div','nc-commands')
      commands.setAttribute('role','group')
      commands.setAttribute('aria-label',tr('Organizar Mi lista','Manage My List'))
      const add=primary(createLabel,()=>edit(),'plus')
      add.classList.add('nc-create')
      commands.append(add)
      if(globalThis.nekoTogether?.lists){
        const friends=action(shared,()=>globalThis.nekoTogether.lists(),'duo')
        friends.classList.add('nc-shared')
        commands.append(friends)
      }
      commands.append(downloads)
      if(journal)commands.append(journal)
      page.append(commands)
      const active=listFor(current)
      if(!state.collections.length)return items
      const group=el('div','nc-group')
      const all=tr('Todo lo guardado','All saved')
      const options=[null,...state.collections]
      function pick(){
        const {body,foot,open}=sheet(tr('Mis listas','My lists'),tr('Solo para este perfil','Only for this profile'))
        let focus
        for(const c of options){
          const current=(active||null)===c
          const b=checkButton(c?.name||all,titleCount(c?c.keys.length:items.length),c?'folder':'library',current,()=>{
            close()
            if(!current)select(c?.id||'')
          })
          if(current)focus=b
          body.append(b)
        }
        foot.append(primary(createLabel,()=>edit(),'plus'))
        open(focus)
      }
      const switcher=action(active?.name||all,pick,active?'folder':'library')
      switcher.classList.add('nc-switcher')
      if(!globalThis.nekoPhone)switcher.setAttribute('aria-haspopup','dialog')
      switcher.append(icon('down',16))
      group.append(switcher)
      if(active)group.append(action(tr('Editar lista','Edit list'),()=>edit(active),'profilePen'))
      page.append(group)
      if(!active)return items
      const order=new Map(active.keys.map((k,i)=>[k,i]))
      return items.filter(item=>order.has(key(item))).sort((a,b)=>order.get(key(a))-order.get(key(b)))
    }
    return {mount,choose,remap,remove,edit,listFor,shareButton,close,active:()=>!!dialog?.open,
      draft:(items,name)=>edit(null,null,null,{items,name}),
      organizeButton:item=>btn('circle save added nc-organize',organize+' · '+item.title,()=>choose(item),'list',19,false)}
  }
  globalThis.NekoCollections=Object.freeze({connect})
})()
