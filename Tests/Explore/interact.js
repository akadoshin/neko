const button=s=>{
  const control=d(s)
  if(!control||control.disabled||!control.getClientRects().length||control.closest('[inert]'))throw new Error('Inactive control '+s)
  return control
}
globalThis.qa={
  all:(s,el=document)=>[...el.querySelectorAll(s)],
  open:()=>d('.ne-panel')?.getBoundingClientRect().height>1,
  click(s){button(s).click()},
  input(s,value){
    const field=button(s)
    field.focus({preventScroll:true})
    field.value=String(value)
    for(const name of ['input','change'])field.dispatchEvent(new Event(name,{bubbles:true}))
  },
  genre(name,n=1){
    for(let i=0;i<n;i++)this.click('.ne-panel [data-genre="'+name+'"]')
  },
  field(name,value){this.input('.ne-panel [data-field="'+name+'"]',value)},
  dates(){this.field('from',2010);this.field('to',2025)},
  search(text){
    this.input('.ne-form .ne-query',text)
    d('.ne-form').requestSubmit()
  },
  pick(name,value){
    this.click('.ne-select .dropdown[aria-label^="'+name+'"]')
    const option=this.all('.menu .menu-item').find(el=>el.innerText.trim()===value)
    if(!option)throw new Error('Missing option '+value)
    option.click()
  },
  lower(){
    const panel=button('.ne-panel')
    const main=d('#main')
    const delta=panel.getBoundingClientRect().bottom-innerHeight+14
    if(delta>0)main.scrollBy({top:delta,behavior:'instant'})
  },
  legacyGenre(){
    this.click('.filters [aria-label^="Género"]')
    this.all('.menu .menu-item').find(el=>el.innerText.trim()==='Acción').click()
  }
}
