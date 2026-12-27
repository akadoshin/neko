async function newsChecks(){
  const q=s=>document.querySelector(s)
  const all=s=>[...document.querySelectorAll(s)]
  const delay=()=>new Promise(resolve=>setTimeout(resolve,250))
  const checks=[]
  const test=(label,valid)=>checks.push((valid?'OK ':'FALLO ')+label)
  const press=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
  const active=()=>q('.releases .tab.active')?.dataset.section
  try{
    nekoCommand('news')
    await delay()
    const choices=all('.nl-choice')
    test('Se muestran cinco secciones de novedades',all('.releases .tab').length===5)
    test('La cuadrícula de novedades solo monta las tarjetas cercanas',all('.nl-feed .tile').length<60&&q('.nl-feed .tile')?.getAttribute('aria-setsize')==='120')
    test('La portada de novedades muestra distintas familias',choices.length>1)
    if(choices.length>1){
      const heading=q('.nl-feature h2').textContent
      choices[0].focus()
      press('ArrowRight')
      test('Cambio de destacado con teclado',document.activeElement===choices[1]&&heading!==q('.nl-feature h2').textContent)
    }
    q('.tab[data-section=recent]').click()
    q('.tab[data-section=recent]').focus()
    press('ArrowRight')
    test('La sección Top conserva el orden y los puestos del catálogo',active()==='top'&&q('.nl-feed .tile')?.getAttribute('aria-posinset')==='1'&&q('.nl-feed .hit').dataset.slug==='top-0')
    q('.tab[data-section=ovas]').click()
    test('Cada sección mantiene su enlace al episodio',active()==='ovas'&&q('.nl-feed .hit').dataset.number==='1')
    test('La barra de categorías cabe en la ventana',q('#main').scrollWidth<=q('#main').clientWidth+2&&new Set(all('.releases .tab').map(n=>n.offsetTop)).size===1)
    const original=JKCatalog.home
    JKCatalog.home=HLCatalog.home=async()=>{throw Error('offline')}
    q('.nl-reload').click()
    await delay()
    test('Sin conexión se identifican las fechas como años del índice',active()==='archive'&&!!q('.nl-notice')&&!!q('.nl-feed .tile'))
    test('La vista local no anuncia clasificaciones ni episodios de hoy',!q('.tab[data-section=latest],.tab[data-section=top]'))
    HLCatalog.home=async()=>({latest:[{...fake('privada','hl'),number:'2'}]})
    q('.nl-reload').click()
    await delay()
    q('.tab[data-section=latest]').click()
    test('Una actualización parcial conserva cada episodio y separa las recomendaciones locales',q('.nl-feed .hit').dataset.slug==='privada'&&!!q('.tab[data-section=archive]')&&!!q('.nl-feature')&&!q('.nl-feature').textContent.includes('privada'))
    JKCatalog.home=original
    q('.nl-reload').click()
    await delay()
    test('Al actualizar vuelven los episodios en línea',active()==='latest'&&!q('.nl-notice'))
    test('No hay errores de JavaScript',!errors.length)
  }catch(e){checks.push('FALLO '+e)}
  return checks.join('\n')
}
