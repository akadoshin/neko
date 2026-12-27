globalThis.checkLists=async function(){
  const main=q('#main')
  const adapters=new Map(Catalog.adapters)
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const until=async(test,ms=2200)=>{
    const end=performance.now()+ms
    while(!test()&&performance.now()<end)await pause(24)
    return !!test()
  }
  const numbers=()=>[...document.querySelectorAll('.grid .tile')].map(n=>Number(n.dataset.index))
  const requests=[],chapters=[]
  let slow,retry=true
  const entry=i=>({...fake('titulo-'+i),id:String(i+1),title:'Título '+i})
  const batch=(start,end)=>Array.from({length:end-start},(_,i)=>entry(start+i))
  const query=async args=>{
    const p=args.p||1
    const filters={letra:[{label:'Inicial',value:''},{label:'A',value:'a'}]}
    requests.push([p,args.letra||'',args.q||''])
    if(args.q)return {page:1,pages:1,items:[entry(8123)],filters:{}}
    if(args.letra)return {page:1,pages:1,items:[entry(995)],filters}
    if(p===2&&retry){retry=false;throw Error('Fallo transitorio')}
    if(p===3)await new Promise(resolve=>{slow=resolve})
    return {page:p,pages:3,items:batch(p===1?0:(p-1)*72-1,p*72),filters}
  }
  const series=async slug=>({...fake(slug),title:'Una serie larga',total:1000})
  const episodes=async(show,page)=>{
    chapters.push(page)
    const start=(page-1)*16+1
    const items=Array.from({length:Math.min(16,1001-start)},(_,i)=>({...show,number:String(i+start)}))
    return {items,total:1000,pages:63}
  }
  try{
    nekoCommand('back')
    await wait()
    Catalog.adapters.clear()
    Catalog.adapters.set('jk',{list:query,series,episodes})
    Catalog.reset()
    nekoCommand('browse')
    await until(()=>q('.discovery .grid .hit'))
    await pause(110)
    check('Al abrir Explorar solo se pide la primera tanda',requests,[[1,'','']])
    check('El catálogo monta solo una ventana de tarjetas y carece de paginador',numbers().length>0&&numbers().length<42&&!q('.pagination'),true)
    const first=q('.grid .tile')
    const grid=q('.discovery .grid')
    check('El catálogo ofrece la posición de la tarjeta al lector de pantalla',first?.getAttribute('aria-posinset'),'1')
    const initialHeight=main.scrollHeight
    main.scrollTop=initialHeight
    for(let i=0;i<10;i++)main.dispatchEvent(new Event('scroll'))
    await until(()=>q('.feed-retry'))
    const position=main.scrollTop
    check('Un fallo no borra la lista ni repite peticiones',[!!q('.feed-retry'),numbers().at(-1),requests.length],[true,71,2])
    check('Las tarjetas muy alejadas se desmontan',first.isConnected,false)
    click('.feed-retry')
    await until(()=>main.scrollHeight>initialHeight+500)
    await pause(55)
    check('Reintento en el mismo tramo sin salto de lectura',[requests.map(a=>a[0]),Math.abs(main.scrollTop-position)<2],[[1,2,2],true])
    check('Se conserva la cuadrícula original al añadir contenido',grid===q('.discovery .grid'),true)
    check('El resultado repetido en el límite se omite',!!q('.grid .tile[data-index="72"] .hit[data-slug="titulo-72"]'),true)
    const anchor=()=>[...document.querySelectorAll('.grid .tile')].find(n=>n.getBoundingClientRect().top>=85)
    const mark=anchor(),slug=mark?.querySelector('.hit').dataset.slug,top=mark?.getBoundingClientRect().top
    mark.querySelector('.hit').click()
    await until(()=>q('.sheet .chapter'))
    nekoCommand('back')
    await wait()
    check('Volver de la ficha conserva el foco y la posición de lectura',
      [document.activeElement?.dataset.slug,Math.abs(anchor().getBoundingClientRect().top-top)<2],[slug,true])
    // Esperar el recálculo de NekoGrid tras cada ResizeObserver. Un retardo
    // fijo puede guardar la posición de la cuadrícula de cuatro columnas.
    const gridHeight=grid.style.height
    grid.style.width='82%'
    grid.style.gridTemplateColumns='repeat(4,minmax(0,1fr))'
    const resized=await until(()=>grid.style.height!==gridHeight)
    const retained=q('.discovery [data-slug="'+slug+'"]')
    check('Cambiar el ancho mantiene la serie a la vista',resized&&!!retained&&retained.getBoundingClientRect().top<main.clientHeight&&retained.getBoundingClientRect().bottom>70,true)
    grid.style.removeProperty('width')
    grid.style.removeProperty('grid-template-columns')
    const restored=await until(()=>grid.style.height===gridHeight)
    main.scrollTop=position
    const atMark=()=>anchor()?.querySelector('.hit')?.dataset.slug===slug&&Math.abs(main.scrollTop-position)<2
    const ready=await until(atMark)
    submit('otra prueba')
    await until(()=>q('.results .hit'))
    nekoCommand('back')
    await until(()=>q('.discovery .hit')&&atMark())
    check('Salir de la búsqueda repone la lista sin traer los tramos anteriores',
      [restored,ready,anchor()?.querySelector('.hit')?.dataset.slug,Math.abs(main.scrollTop-position)<2,requests.filter(x=>!x[2]).length],[true,true,slug,true,3])
    anchor().querySelector('.hit').click()
    await until(()=>q('.sheet .chapter'))
    nekoCommand('reload')
    await until(()=>q('.sheet .chapter'))
    nekoCommand('back')
    await wait()
    main.scrollTop=main.scrollHeight
    check('Actualizar una ficha conserva la carga continua de la lista de fondo',await until(()=>!!slow),true)
    click('.filters .dropdown')
    click('.menu-item:nth-child(2)')
    await until(()=>q('.grid .hit[data-slug="titulo-995"]'))
    slow?.()
    await pause(100)
    check('Una respuesta antigua no mezcla títulos tras filtrar',[cardIds('.grid'),main.scrollTop],[['jk:titulo-995'],0])
    check('Se detiene al llegar al último resultado',requests.filter(x=>x[1]==='a').length,1)
    Catalog.reset()
    chapters.length=0
    submit('https://jkanime.net/serie-larga/923/')
    await until(()=>q('.chapter.jumped[data-number="923"]'))
    check('El salto alto llega directamente al E923 sin descargar los 922 anteriores',
       [q('.chapter.jumped')?.dataset.number,chapters.includes(58),chapters.length<7,!chapters.some(n=>n>2&&n<55)],['923',true,true,true])
    check('La serie larga limita sus tarjetas y mantiene el total accesible',[
      document.querySelectorAll('.chapter-wrap').length<50,q('.chapter.jumped')?.parentNode.getAttribute('aria-setsize'),!!q('.ep-arrow,.ep-footer,.ep-page,.ep-tools .dropdown')
    ],[true,'1000',false])
    const modal=q('.backdrop')
    modal.scrollTop=modal.scrollHeight
    await until(()=>q('.chapter[data-number="1000"]'))
    const end=[...document.querySelectorAll('.chapter')].map(n=>+n.dataset.number)
    check('El scroll llega al último episodio sin duplicados y con orden ascendente',
      [end.at(-1),end.every((n,i)=>!i||n>end[i-1])],[1000,true])
    modal.scrollTop=0
    await until(()=>q('.chapter[data-number="1"]'))
    check('Volver al inicio libera las tarjetas del extremo opuesto',!!q('.chapter[data-number="1000"]'),false)
    nekoCommand('back')
    await wait()
    let release,finish
    const pending=source=>({list:()=>new Promise(resolve=>{
      const done=()=>resolve({page:1,pages:1,items:[fake('tarde-'+source,source)],filters:{}})
      if(source==='hl')release=done
      else finish=done
    })})
    Catalog.adapters.set('hl',pending('hl'))
    Catalog.adapters.set('av',pending('av'))
    Catalog.adapters.set('jk',{list:async()=>({page:1,pages:1,items:batch(0,72),filters:{}})})
    Catalog.reset()
    submit('mezcla con demoras')
    await until(()=>q('.results .hit[data-slug="titulo-0"]'))
    release()
    check('Un catálogo tardío se integra en las primeras filas sin esperar al final',
      await until(()=>q('.results .hit[data-source=hl]')&&cardIds('.grid').indexOf('hl:tarde-hl')===3),true)
    main.scrollTop=Math.floor(main.scrollHeight/2)
    await pause(90)
    const visible=cardIds('.grid'),offset=main.scrollTop
    finish()
    await until(()=>q('.results .tile')?.getAttribute('aria-setsize')==='74')
    check('Otra respuesta tardía no mueve la lectura al desplazarse',
      [cardIds('.grid'),main.scrollTop,q('.results .tile')?.getAttribute('aria-setsize')],[visible,offset,'74'])
    nekoCommand('back')
    await wait()
    Catalog.adapters.clear()
    release=null
    Catalog.adapters.set('jk',{list:async({p=1})=>({page:p,pages:2,items:p===1?batch(0,2):batch(2,74),filters:{}})})
    Catalog.adapters.set('hl',pending('hl'))
    Catalog.reset()
    nekoCommand('browse')
    const filled=await until(()=>q('.discovery')?.local?.length===74)
    release?.()
    await until(()=>q('.discovery')?.local?.length===75)
    check('Una primera página corta conserva la mezcla al autocompletar la pantalla',
      [filled,cardIds('.grid').indexOf('hl:tarde-hl')],[true,3])
    nekoCommand('back')
  }finally{
    slow?.()
    Catalog.adapters.clear()
    for(const [key,api] of adapters)Catalog.adapters.set(key,api)
    Catalog.reset()
  }
}
