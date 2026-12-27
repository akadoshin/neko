// El espía delega en el catálogo real. Solo cuenta solicitudes, nunca guarda las cadenas.
const tally={feed:0,list:0}
for(const method of Object.keys(tally)){
  const original=Catalog[method]
  Catalog[method]=function(...args){
    if(args[0]?.q)tally[method]++
    return original.apply(this,args)
  }
}
const shown=node=>!!node?.getClientRects().length&&getComputedStyle(node).visibility!=='hidden'
const query=selector=>{
  const field=d(selector)
  if(!shown(field)||field.closest('[inert]')||field.disabled)throw Error('Campo inactivo '+selector)
  return field
}
const nodes=(selector,el=document)=>[...el.querySelectorAll(selector)]
globalThis.qa={
  tally,nodes,shown,
  current:'#query',
  pop(){return nodes('.na-pop').find(shown)},
  all(){return this.pop()?nodes('[role=option].na-option',this.pop()).filter(shown):[]},
  has(value){return this.all().some(n=>n.dataset.slug===value)},
  kind(value){return this.all().some(n=>n.dataset.kind===value)},
  hasImage(){return this.all().some(n=>n.querySelector('img')?.naturalWidth>0)},
  field(){return query(this.current)},
  focus(selector){
    this.current=selector
    this.field().focus({preventScroll:true})
  },
  input(text,selector='#query',composing=false){
    this.focus(selector)
    const field=this.field()
    field.value=text
    field.setSelectionRange(text.length,text.length)
    field.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:composing,inputType:'insertText',data:text}))
  },
  key(key,composing=false){
    this.field().dispatchEvent(new KeyboardEvent('keydown',{key,isComposing:composing,bubbles:true,cancelable:true}))
  },
  wheel(deltaY,ctrlKey=false){
    const pop=this.pop()
    pop.style.maxHeight=innerHeight<660?'300px':'410px'
    const target=pop.querySelector('.na-preview:not([hidden])')||pop.querySelector('.na-keys')
    return target.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY,ctrlKey}))
  },
  composition(begin,word){
    this.field().dispatchEvent(new CompositionEvent(begin?'compositionstart':'compositionend',{bubbles:true,data:word}))
    this.input(word,this.current,begin)
  },
  click(value){
    const option=this.all().find(n=>n.dataset.kind===value||n.dataset.slug===value)
    if(!option)throw Error('No se encontró la opción '+value)
    option.scrollIntoView({behavior:'instant',block:'nearest'})
    option.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}))
    option.click()
  },
  clear(){
    const b=query('#clear')
    b.click()
  },
  async verifyVector(text){
    const result=JSON.parse(await webkit.messageHandlers.knowledge.postMessage({
      profileID:profileBook.active,session:nekoSession,
      value:JSON.stringify({op:'suggest',semantic:true,text})
    }))
    const rows=result.items||[]
    this.vector=rows.slice(0,3).map(({title,year,signals,semantic})=>({title,year,signals,semantic}))
  }
}
