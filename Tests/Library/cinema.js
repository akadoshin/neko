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
    if(!test())throw Error('Timed out · '+String(test))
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
        if(show.slug==='fallo'&&fail){fail=false;throw Error('Simulated network failure')}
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
    check('Franchise routes support other editions from a series',!!target,true)
    target.click()
    await ready(()=>q('.sheet[data-slug=dos] .chapter'))
    check('Edition shows a control to return to previous details',!!q('.detail-previous'),true)
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace',cancelable:true}))
    await ready(()=>q('.sheet[data-slug=tv] .nj-ribbon'))
    check('Back restores franchise access without looping',
      [document.activeElement===q('.nj-ribbon'),!!q('.detail-previous')],[true,false])
    await open('luz')
    check('A /pelicula/ link opens a poster without episodes',
      [!!q('.cinema-print'),play()?.innerText,hasEpisode(),!!played], [true,'Ver película',false,false])
    check('Movie details show alternate title, runtime and estimated finish',
      [q('.cinema-alias').textContent,q('.detail-runtime').textContent,!!q('.cinema-end')],['Daylight','1 h 46 min',true])
    check('Movie details fit 860 × 550',detailButtonsFit(),true)
    check('Movie recommendations available without tabs',!!q('.cinema-body .grid .hit'),true)
    click('.cinema-body .grid .hit')
    await ready(()=>q('.sheet[data-presentation=parts] .chapter'))
    check('Multipart movies show all parts without episodes',
      [[...document.querySelectorAll('.chapter-label')].map(n=>n.textContent),play()?.innerText,/episodio/i.test(q('.sheet').innerText)],
      [['Parte 1','Parte 2'],'Ver parte 1',false])
    click('.detail-previous')
    await ready(()=>q('.sheet[data-presentation=film] .cinema-seen'))
    check('Back from recommendations restores the original movie without reloading history',
      [q('.sheet').dataset.slug,!!q('.detail-previous')],['luz',false])
    play().click()
    await ready(()=>played)
    check('Movies block spurious neighbors and auto-advance',
      [played.item.presentation,played.item.next,played.item.prev,played.api.autoplay()],['film','','',false])
    played.api.progress(played.item,1200,6360)
    played.api.back()
    await ready(()=>q('.cinema-restart'))
    check('Back from movies preserves progress without phantom episodes',
      [hasEpisode(),play()?.innerText,q('.cinema-progress').textContent,q('.cinema-track').getAttribute('aria-valuenow')],
      [false,'Continuar','1 h 26 min restantes','19'])
    check('Quick access omits movie numbering',q('#resumeQuick').getAttribute('aria-label'),'Continuar · Luz del día')
    click('.cinema-seen')
    check('Watched movies can replay without preparing E2',[play()?.innerText,!!q('.cinema-restart'),q('#resumeQuick').title.includes('Luz del día')],['Volver a ver',false,false])
    click('.cinema-seen')
    check('Undoing watched status restores prior position',[play()?.innerText,stored().history[0].seconds],['Continuar',1200])
    play().click()
    await ready(()=>played)
    check('Continue restores saved seconds',played.api.resume(),1200)
    played.api.back()
    await ready(()=>q('.cinema-restart'))
    click('.cinema-restart')
    await ready(()=>played)
    check('Restart begins at zero without clearing progress before playback',[played.api.resume(),stored().history[0].seconds],[0,1200])
    played.api.progress(played.item,6360,6360)
    played.api.back()
    await ready(()=>q('.cinema-seen'))
    check('Completed movies offer playback from the start',[play()?.innerText,hasEpisode()],['Volver a ver',false])
    for(const key of ['ova','corto','emision','tv']){
      await open(key)
      const single=['ova','corto'].includes(key)
      check('Format layout '+key+' with one part',[q('.sheet').dataset.presentation,hasEpisode()],[single?'single':'series',!single])
    }
    await open('vacia')
    check('Movies without video cannot invent a first installment',[!!play(),hasEpisode(),!!q('.sheet .empty')],[false,false,true])
    await open('fallo')
    check('Movie errors offer retry without episodes',[!!q('.sheet .status button'),hasEpisode()],[true,false])
    click('.sheet .status button')
    await ready(()=>q('.cinema-seen'))
    check('Retry restores movie actions',play()?.innerText,'Ver película')
    nekoCommand('back')
    nekoCommand('home')
    nekoCommand('reload')
    await ready(()=>q('.issue-latest .hit[data-slug=luz]')&&q('.nh-why'))
    check('Home learns from completed movies without suggesting them as discoveries',
      [q('.homepage').dataset.engine,!!q('.slide[data-slug=luz], .nh-shelf .hit[data-slug=luz]')],['local',false])
    // Without learning the movie becomes the sole featured title again.
    const toggleLearning=()=>{
      nekoCommand('profile')
      click('.ns-flag[data-key=learning]')
      click('.ns-dismiss')
    }
    toggleLearning()
    await ready(()=>q('.slide[data-slug=luz] .white'))
    check('Home adapts cover actions and badges for titles without episodes',
      [q('.billboard .white')?.innerText,q('.billboard .dark')?.innerText,q('.issue-latest .tag')?.textContent],['Volver a ver','Ver ficha','Película'])
    toggleLearning()
    await ready(()=>q('.nh-why'))
    check('Reactivating learning restores suggestions and preserves watched movies',
      [stored().learning,q('.slide')?.dataset.slug!=='luz',stored().history[0]?.seconds],[true,true,6360])
  }finally{
    Catalog.adapters.clear()
    for(const [key,api] of adapters)Catalog.adapters.set(key,api)
    Catalog.reset()
  }
}
