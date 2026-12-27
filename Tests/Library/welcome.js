globalThis.checkWelcome=async function(){
  const initial=stored()
  const rows=()=>Array.from(document.querySelectorAll('.nw-card'),n=>n.item)
  const genres=()=>rows().map(row=>row.genres)
  const select=(key)=>click('.nw-tag[data-genre="'+key+'"]')
  click('.nr-interview')
  select('Acción')
  select('Deportes')
  select('Romance')
  click('.nw-next')
  const current=rows().map(r=>r.slug)
  check('Las primeras tarjetas responden a los géneros elegidos antes de guardarlos',
    [current.length,genres().every(tags=>tags.includes('Deportes')||tags.includes('Romance')),
     genres().some(tags=>tags.includes('Deportes')),genres().some(tags=>tags.includes('Romance'))],[5,true,true,true])
  const first=q('.nw-card')
  click('.nw-card')
  check('Un corazón conserva la tarjeta y revela Afines',
    [first===q('.nw-card'),first.getAttribute('aria-pressed'),q('.nw-mode[data-mode="related"]').hidden],[true,'true',false])
  click('.nw-mode[data-mode="related"]')
  const similar=rows()
  check('Los títulos afines comparten señales y excluyen el propio favorito',
    [similar.length>0,similar.some(x=>x.slug===current[0])],[true,false])
  click('.nw-another')
  check('Ver otros no repite la tanda anterior',rows().some(x=>similar.some(r=>r.slug===x.slug)),false)
  click('.nw-selected')
  check('Tus favoritos muestra el borrador',[rows().length,rows()[0]?.slug],[1,current[0]])
  click('.nw-card')
  check('Quitar el último corazón vuelve al control de favoritos',
    [rows().length,document.activeElement===q('.nw-selected')],[0,true])
  click('.nw-return')
  const input=q('.nw-search-input')
  input.value='Haikyuu'
  input.dispatchEvent(new Event('input'))
  check('La búsqueda mientras escribes encuentra una ficha local',rows()[0].slug,'haikyuu')
  click('.nw-card')
  click('.nw-return')
  input.value='Blue Lock'
  input.dispatchEvent(new Event('input'))
  click('.nw-card')
  click('.nw-next')
  const hint=q('.nw-accept')
  check('Preferencias explica un género compartido por los dos favoritos',!!hint&&q('.nw-tip').innerText.includes('2'),true)
  if(hint){
    hint.click()
    check('La sugerencia del cuestionario se puede deshacer',q('.nw-accept').innerText,'Deshacer')
    click('.nw-accept')
  }
  click('.nw-format[data-format="series"]')
  click('.nw-avoid[data-genre="Terror"]')
  click('.nw-next')
  check('El resumen muestra motivos del perfil y cabe en una pantalla pequeña',
    [document.querySelectorAll('.nw-sample').length,q('.nw-stage').scrollHeight<=q('.nw-stage').clientHeight+1],[3,true])
  check('Los cambios del recorrido aún son privados del borrador',stored(),initial)
  click('.nw-edit')
  select('Romance')
  click('.nw-next')
  check('Editar desde el resumen recalcula la selección',q('.nw-preview').textContent.toLowerCase().includes('deportes'),true)
  click('.nw-skip')
  check('Cancelar restaura todos los campos del perfil',[stored().likes,stored().genres,stored().avoidGenres,stored().preferredFormat],
    [initial.likes,initial.genres,initial.avoidGenres,initial.preferredFormat])
}
