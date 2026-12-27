;(()=>{
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const views=Object.freeze({search:'index',saved:'shelf',trending:'pulse',similar:'connections'})
  const text=s=>typeof s==='string'?s.trim():''
  const symbols={index:'catalog',shelf:'bookmark',pulse:'flame',connections:'deck'}
  function decorate({kind,turn,items,el,icon,shell,grid}){
    if(!Object.hasOwn(views,kind)||shell.dataset.view)return
    const cards=Array.from(grid.children)
    if(!cards.length||cards.length!==items.length)return
    const view=views[kind]
    shell.dataset.view=view
    const query=text(turn.plan?.query)
    cards.forEach((card,i)=>{
      const row=items[i],face=card.querySelector('.ns-open')
      const label=face.querySelector('strong'),reason=face.querySelector('.ns-reason')
      if(card.classList.contains('mk-spot')){
        card.classList.remove('mk-spot')
        face.querySelector('.mk-label')?.remove()
      }
      // Preserve the original image, privacy controls and lazy loading.
      const image=face.querySelector('img')
      const cover=el('span','mk-jacket')
      cover.setAttribute('aria-hidden','true')
      cover.append(icon(symbols[view],view==='index'?16:22))
      if(image)cover.append(image)
      face.prepend(cover)
      if(view==='index'){
        const exact=text(row.reason)===uiText('Coincide con tu búsqueda')
        const number=el('span','mk-index-no',String(i+1).padStart(2,'0'))
        number.setAttribute('aria-hidden','true')
        const ordinal=uiText('Resultado ')+(i+1)+uiText(' de ')+cards.length
        card.setAttribute('aria-label',ordinal+(exact?uiText(' · Coincide con tu búsqueda'):''))
        if(exact){
          card.dataset.match='exact'
          const match=el('span','mk-index-match')
          match.append(icon('search',13),el('span','',uiText('Coincidencia exacta')))
          label.before(match)
        }
        card.prepend(number)
      }else if(view==='connections'){
        const note=text(reason?.textContent)
        const glyph=note.startsWith(uiText('Del mismo estudio que'))?'studio':
          note.startsWith(uiText('Comparte el tema «'))?'genre':'related'
        const link=el('span','mk-branch')
        link.setAttribute('aria-hidden','true')
        link.append(icon(glyph,14))
        // Omit a repeated title only when the response already identifies the same reference.
        if(query&&text(turn.answer).includes(query)&&note.startsWith(uiText('Comparte '))&&note.endsWith(uiText(' con ')+query)){
          reason.textContent=note.slice(0,-(uiText(' con ')+query).length)
        }
        if(note)reason.prepend(link)
      }else if(view==='pulse'){
        // Mika's personalized order is independent of AniList rankings.
        const rank=row.trendRank
        const marker=el('span','mk-trend-rank')
        if(Number.isInteger(rank)&&rank>=1&&rank<=24){
          const position=uiText('Puesto ')+rank+uiText(' en la lista de tendencias de AniList')
          card.dataset.rank=String(rank)
          marker.textContent='#'+rank
          face.title=[face.title,position].filter(Boolean).join(' · ')
          face.setAttribute('aria-description',[position,face.getAttribute('aria-description')].filter(Boolean).join('. '))
        }else marker.append(icon('flame',16))
        cover.append(marker)
      }
    })
  }
  globalThis.NekoDiscovery=Object.freeze({decorate})
})()
