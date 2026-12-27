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
  check('Initial cards respond to unsaved genre choices',
    [current.length,genres().every(tags=>tags.includes('Deportes')||tags.includes('Romance')),
     genres().some(tags=>tags.includes('Deportes')),genres().some(tags=>tags.includes('Romance'))],[5,true,true,true])
  const first=q('.nw-card')
  click('.nw-card')
  check('A like retains the card and reveals related titles',
    [first===q('.nw-card'),first.getAttribute('aria-pressed'),q('.nw-mode[data-mode="related"]').hidden],[true,'true',false])
  click('.nw-mode[data-mode="related"]')
  const similar=rows()
  check('Related titles share signals and exclude the favorite itself',
    [similar.length>0,similar.some(x=>x.slug===current[0])],[true,false])
  click('.nw-another')
  check('Alternate picks exclude the previous batch',rows().some(x=>similar.some(r=>r.slug===x.slug)),false)
  click('.nw-selected')
  check('Favorites show draft state',[rows().length,rows()[0]?.slug],[1,current[0]])
  click('.nw-card')
  check('Removing the last like returns to favorites control',
    [rows().length,document.activeElement===q('.nw-selected')],[0,true])
  click('.nw-return')
  const input=q('.nw-search-input')
  input.value='Haikyuu'
  input.dispatchEvent(new Event('input'))
  check('Typeahead finds a local entry',rows()[0].slug,'haikyuu')
  click('.nw-card')
  click('.nw-return')
  input.value='Blue Lock'
  input.dispatchEvent(new Event('input'))
  click('.nw-card')
  click('.nw-next')
  const hint=q('.nw-accept')
  check('Preferences explains a genre shared by both favorites',!!hint&&q('.nw-tip').innerText.includes('2'),true)
  if(hint){
    hint.click()
    check('Questionnaire suggestions support undo',q('.nw-accept').innerText,'Deshacer')
    click('.nw-accept')
  }
  click('.nw-format[data-format="series"]')
  click('.nw-avoid[data-genre="Terror"]')
  click('.nw-next')
  check('Summary includes profile reasons and fits small screens',
    [document.querySelectorAll('.nw-sample').length,q('.nw-stage').scrollHeight<=q('.nw-stage').clientHeight+1],[3,true])
  check('Onboarding changes stay private to draft',stored(),initial)
  click('.nw-edit')
  select('Romance')
  click('.nw-next')
  check('Editing from summary recalculates picks',q('.nw-preview').textContent.toLowerCase().includes('deportes'),true)
  click('.nw-skip')
  check('Cancel restores all profile fields',[stored().likes,stored().genres,stored().avoidGenres,stored().preferredFormat],
    [initial.likes,initial.genres,initial.avoidGenres,initial.preferredFormat])
}
