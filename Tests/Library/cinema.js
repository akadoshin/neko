globalThis.checkCinema=async function(){
  const adapters=new Map(Catalog.adapters)
  const film=(slug,type='Película',total=1)=>({...fake(slug),type,total,duration:'1 hr. 46 min.',studio:'Taller',genres:['Aventura'],
    title:'Luz del día',originalTitle:'Daylight',summary:'Una viajera y un gato cruzan la ciudad. '.repeat(10),id:slug})
  const movie={...film('luz'),related:[film('dos','Pelicula',2)]}
  const shows={
    luz:movie,dos:{...film('dos','Pelicula',2),title:'Dos mitades'},
    corto:film('corto','Especial'),ova:film('ova','OVA'),tv:film('tv','TV'),
    vacia:film('vacia','Película',0),fallo:film('fallo'),
    emision:{...film('emision','OVA'),status:'En emisión'}
  }
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const ready=async(test)=>{
    for(let i=0;i<80&&!test();i++)await pause(20)
    if(!test())throw Error('Tiempo agotado · '+String(test))
  }
  const play=()=>q('.sheet .detail-copy .white')
  const open=async slug=>{
    if(q('.backdrop')){nekoCommand('back');await wait()}
    submit('https://jkanime.net/'+slug+'/'+(slug==='luz'?'pelicula/':''))
    await ready(()=>q('.sheet')?.dataset.slug===slug&&!q('.sheet .busy'))
  }
  const hasEpisode=()=>!!q('.sheet .chapter, .sheet .episodes:not(.cinema-body), .sheet .ep-tools, .sheet .detail-toolbar')||
    !![...document.querySelectorAll('.sheet, .sheet [aria-label],.sheet [title]')].find(n=>/episodio|\bE1\b/i.test([n.innerText,n.title,n.getAttribute('aria-label')].join(' ')))
  let fail=true
  try{
    Catalog.adapters.clear()
    Catalog.adapters.set('jk',{
      home:async()=>({featured:[movie],recent:[movie],latest:[{...movie,number:'1'}]}),
      series:async slug=>shows[slug],
      list:async()=>({items:Object.values(shows),filters:{},page:1,pages:1}),
      episodes:async show=>{
        if(show.slug==='fallo'&&fail){fail=false;throw Error('Fallo de red simulado')}
        const rows=Array.from({length:show.total},(_,i)=>({...show,number:String(i+1),image:'data:,',next:'2'}))
        return {items:rows,total:rows.length,pages:1}
      }
    })
    Catalog.reset()
    shows.tv.seriesLinks=[shows.dos]
    await open('tv')
    await ready(()=>q('.sheet .nj-ribbon'))
    click('.nj-ribbon')
    const target=[...document.querySelectorAll('.nj-card')].find(n=>n.textContent.includes('Dos mitades'))
    check('Ruta de saga permite elegir otra edición desde una serie',!!target,true)
    target.click()
    await ready(()=>q('.sheet[data-slug=dos] .chapter'))
    check('La edición muestra el control para volver a la ficha anterior',!!q('.detail-previous'),true)
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace',cancelable:true}))
    await ready(()=>q('.sheet[data-slug=tv] .nj-ribbon'))
    check('Volver restaura el acceso a la saga sin crear un ciclo',
      [document.activeElement===q('.nj-ribbon'),!!q('.detail-previous')],[true,false])
    await open('luz')
    check('Un enlace /pelicula/ lleva a una ficha con póster y sin episodios',
      [!!q('.cinema-print'),play()?.innerText,hasEpisode(),!!played], [true,'Ver película',false,false])
    check('La ficha de cine usa el título alternativo, duración y fin aproximado',
      [q('.cinema-alias').textContent,q('.detail-runtime').textContent,!!q('.cinema-end')],['Daylight','1 h 46 min',true])
    check('La ficha de cine cabe en 860 × 550',detailButtonsFit(),true)
    check('Recomendaciones de cine disponibles sin pestañas',!!q('.cinema-body .grid .hit'),true)
    click('.cinema-body .grid .hit')
    await ready(()=>q('.sheet[data-presentation=parts] .chapter'))
    check('Una película en partes representa todas las piezas sin episodios',
      [[...document.querySelectorAll('.chapter-label')].map(n=>n.textContent),play()?.innerText,/episodio/i.test(q('.sheet').innerText)],
      [['Parte 1','Parte 2'],'Ver parte 1',false])
    click('.detail-previous')
    await ready(()=>q('.sheet[data-presentation=film] .cinema-seen'))
    check('Volver desde una recomendación restaura la película inicial sin recargar el historial',
      [q('.sheet').dataset.slug,!!q('.detail-previous')],['luz',false])
    play().click()
    await ready(()=>played)
    check('Una película bloquea cualquier vecino espurio y el avance automático',
      [played.item.presentation,played.item.next,played.item.prev,played.api.autoplay()],['film','','',false])
    played.api.progress(played.item,1200,6360)
    played.api.back()
    await ready(()=>q('.cinema-restart'))
    check('Volver de la película conserva el progreso y omite el episodio ficticio',
      [hasEpisode(),play()?.innerText,q('.cinema-progress').textContent,q('.cinema-track').getAttribute('aria-valuenow')],
      [false,'Continuar','1 h 26 min restantes','19'])
    check('El acceso rápido no numera las películas',q('#resumeQuick').getAttribute('aria-label'),'Continuar · Luz del día')
    click('.cinema-seen')
    check('Vista permite repetir sin preparar un E2',[play()?.innerText,!!q('.cinema-restart'),q('#resumeQuick').title.includes('Luz del día')],['Volver a ver',false,false])
    click('.cinema-seen')
    check('Deshacer vista restaura el punto anterior',[play()?.innerText,stored().history[0].seconds],['Continuar',1200])
    play().click()
    await ready(()=>played)
    check('Continuar recupera los segundos guardados',played.api.resume(),1200)
    played.api.back()
    await ready(()=>q('.cinema-restart'))
    click('.cinema-restart')
    await ready(()=>played)
    check('Empezar de nuevo inicia en cero sin borrar el progreso antes de reproducir',[played.api.resume(),stored().history[0].seconds],[0,1200])
    played.api.progress(played.item,6360,6360)
    played.api.back()
    await ready(()=>q('.cinema-seen'))
    check('Una película terminada vuelve a ofrecerla desde el inicio',[play()?.innerText,hasEpisode()],['Volver a ver',false])
    for(const key of ['ova','corto','emision','tv']){
      await open(key)
      const single=['ova','corto'].includes(key)
      check('Presentación del formato '+key+' con una pieza',[q('.sheet').dataset.presentation,hasEpisode()],[single?'single':'series',!single])
    }
    await open('vacia')
    check('Película sin vídeo no inventa una primera entrega',[!!play(),hasEpisode(),!!q('.sheet .empty')],[false,false,true])
    await open('fallo')
    check('Una película con error permite reintentar sin episodios',[!!q('.sheet .status button'),hasEpisode()],[true,false])
    click('.sheet .status button')
    await ready(()=>q('.cinema-seen'))
    check('Reintentar recupera la acción de cine',play()?.innerText,'Ver película')
    nekoCommand('back')
    nekoCommand('home')
    nekoCommand('reload')
    await ready(()=>q('.issue-latest .hit[data-slug=luz]')&&q('.nh-why'))
    check('Inicio aprende de una película terminada sin repetirla como descubrimiento',
      [q('.homepage').dataset.engine,!!q('.slide[data-slug=luz], .nh-shelf .hit[data-slug=luz]')],['local',false])
    // Sin aprendizaje, la única portada del catálogo vuelve a ser la película.
    const toggleLearning=()=>{
      nekoCommand('profile')
      click('.ns-flag[data-key=learning]')
      click('.ns-dismiss')
    }
    toggleLearning()
    await ready(()=>q('.slide[data-slug=luz] .white'))
    check('Inicio adapta acciones de portada y distintivos sin episodio',
      [q('.billboard .white')?.innerText,q('.billboard .dark')?.innerText,q('.issue-latest .tag')?.textContent],['Volver a ver','Ver ficha','Película'])
    toggleLearning()
    await ready(()=>q('.nh-why'))
    check('Reactivar aprendizaje restaura recomendaciones y conserva la película vista',
      [stored().learning,q('.slide')?.dataset.slug!=='luz',stored().history[0]?.seconds],[true,true,6360])
  }finally{
    Catalog.adapters.clear()
    for(const [key,api] of adapters)Catalog.adapters.set(key,api)
    Catalog.reset()
  }
}
