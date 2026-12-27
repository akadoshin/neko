async function newsChecks(){
  const q=s=>document.querySelector(s)
  const all=s=>[...document.querySelectorAll(s)]
  const delay=()=>new Promise(resolve=>setTimeout(resolve,250))
  const checks=[]
  const test=(label,valid)=>checks.push((valid?'OK ':'FAIL ')+label)
  const press=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
  const active=()=>q('.releases .tab.active')?.dataset.section
  try{
    nekoCommand('news')
    await delay()
    const choices=all('.nl-choice')
    test('Five new release sections appear',all('.releases .tab').length===5)
    test('The new releases grid mounts nearby cards only',all('.nl-feed .tile').length<60&&q('.nl-feed .tile')?.getAttribute('aria-setsize')==='120')
    test('New release highlights feature distinct families',choices.length>1)
    if(choices.length>1){
      const heading=q('.nl-feature h2').textContent
      choices[0].focus()
      press('ArrowRight')
      test('Keyboard highlight switching',document.activeElement===choices[1]&&heading!==q('.nl-feature h2').textContent)
      test('A single check follows the selected release when artwork is unavailable',
        choices.every((option,index)=>option.getAttribute('aria-pressed')===String(index===1)&&
          option.querySelectorAll('.glyph-check').length===(index===1?1:0))&&
          getComputedStyle(choices[1].querySelector('.glyph-check')).display!=='none')
    }
    q('.tab[data-section=recent]').click()
    q('.tab[data-section=recent]').focus()
    press('ArrowRight')
    test('Top preserves catalog order and rank',active()==='top'&&q('.nl-feed .tile')?.getAttribute('aria-posinset')==='1'&&q('.nl-feed .hit').dataset.slug==='top-0')
    q('.tab[data-section=ovas]').click()
    test('Sections retain episode links',active()==='ovas'&&q('.nl-feed .hit').dataset.number==='1')
    test('The category bar fits the window',q('#main').scrollWidth<=q('#main').clientWidth+2&&new Set(all('.releases .tab').map(n=>n.offsetTop)).size===1)
    const original=JKCatalog.home
    JKCatalog.home=HLCatalog.home=async()=>{throw Error('offline')}
    q('.nl-reload').click()
    await delay()
    test('Offline dates are labeled as index years',active()==='archive'&&!!q('.nl-notice')&&!!q('.nl-feed .tile'))
    test('Local views avoid claiming current rankings or episodes',!q('.tab[data-section=latest],.tab[data-section=top]'))
    HLCatalog.home=async()=>({latest:[{...fake('privada','hl'),number:'2'}]})
    q('.nl-reload').click()
    await delay()
    q('.tab[data-section=latest]').click()
    test('Partial refreshes retain episodes separately from local recommendations',q('.nl-feed .hit').dataset.slug==='privada'&&!!q('.tab[data-section=archive]')&&!!q('.nl-feature')&&!q('.nl-feature').textContent.includes('privada'))
    JKCatalog.home=original
    q('.nl-reload').click()
    await delay()
    test('Refresh restores online episodes',active()==='latest'&&!q('.nl-notice'))
    test('No JavaScript errors',!errors.length)
  }catch(e){checks.push('FAIL '+e)}
  return checks.join('\n')
}
