;(()=>{
  'use strict'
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
      // Conservar la imagen original con sus controles de privacidad y carga diferida.
      const image=face.querySelector('img')
      const cover=el('span','mk-jacket')
      cover.setAttribute('aria-hidden','true')
      cover.append(icon(symbols[view],view==='index'?16:22))
      if(image)cover.append(image)
      face.prepend(cover)
      if(view==='index'){
        const exact=text(row.reason)==='Coincide con tu búsqueda'
        const number=el('span','mk-index-no',String(i+1).padStart(2,'0'))
        number.setAttribute('aria-hidden','true')
        const ordinal='Resultado '+(i+1)+' de '+cards.length
        card.setAttribute('aria-label',ordinal+(exact?' · Coincide con tu búsqueda':''))
        if(exact){
          card.dataset.match='exact'
          const match=el('span','mk-index-match')
          match.append(icon('search',13),el('span','','Coincidencia exacta'))
          label.before(match)
        }
        card.prepend(number)
      }else if(view==='connections'){
        const note=text(reason?.textContent)
        const glyph=/^Del mismo estudio/.test(note)?'studio':/^Comparte el tema/.test(note)?'genre':'related'
        const link=el('span','mk-branch')
        link.setAttribute('aria-hidden','true')
        link.append(icon(glyph,16))
        card.prepend(link)
        // Solo omitir un título repetido si la respuesta ya identifica la misma referencia.
        if(query&&text(turn.answer).includes(query)&&note.startsWith('Comparte ')&&note.endsWith(' con '+query)){
          reason.textContent=note.slice(0,-(' con '+query).length)
        }
      }else if(view==='pulse'){
        // El orden personalizado de Mika no equivale a una posición en AniList.
        const rank=row.trendRank
        const marker=el('span','mk-trend-rank')
        if(Number.isInteger(rank)&&rank>=1&&rank<=24){
          const position='Puesto '+rank+' en la lista de tendencias de AniList'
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
