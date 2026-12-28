async function runAll(){
  const results=[]
  const q=s=>document.querySelector(s)
  const click=s=>q(s).click()
  const wait=()=>new Promise(resolve=>setTimeout(resolve,32))
  const check=(title,value)=>results.push((value?'OK ':'FAIL ')+title)
  const submit=async selector=>{click(selector);await wait()}
  let refreshes=0
  window.addEventListener('nekoProfilesRemoved',()=>refreshes++)
  await wait()
  nekoCommand('profile')
  click('.ns-link[data-tab=manage]')
  check('Existing installations show primary and last used separately',
    q('[data-primary]').dataset.id==='main'&&q('.ns-start-last[aria-pressed=true]'))
  const edit=q('.ns-edit-mode'),primary=q('.ns-set-main'),account=q('.ns-house-sync')
  check('Profile actions have equally sized touch targets',
    edit.offsetHeight>=44&&primary.offsetHeight>=44&&edit.offsetWidth>=44&&primary.offsetWidth>=44&&
    Math.abs(edit.offsetWidth-primary.offsetWidth)<=1&&Math.abs(edit.offsetHeight-primary.offsetHeight)<=1)
  if(account)check('Account navigation is separate from profile actions',
    !account.closest('.ns-house-actions')&&account.getClientRects().length>0)
  for(const [mode,button] of [['edit',edit],['primary',primary]]){
    button.focus()
    button.click()
    check('Keyboard entry focuses the first profile in '+mode+' mode',
      document.activeElement===q('.ns-face')&&button.getAttribute('aria-pressed')==='true')
    if(account)check('Account navigation is hidden in '+mode+' mode',!account.getClientRects().length)
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))
    await wait()
    check('Escape exits '+mode+' mode without writing and restores focus',
      document.activeElement===button&&button.getAttribute('aria-pressed')==='false'&&profileCalls.length===0)
    if(account)check('Account navigation returns after '+mode+' mode',account.getClientRects().length>0)
  }
  click('.ns-set-main')
  check('Choosing a primary profile hides Create and reset controls',q('.ns-create').hidden&&q('.ns-reset-device').hidden)
  await submit('.ns-face[data-id=another]')
  check('Set primary without switching the active profile',
    profileCalls.length===1&&profileCalls[0].action==='primary'&&q('[data-primary]').dataset.id==='another'&&
    q('.ns-face[aria-current]').dataset.id==='main'&&q('.ns-start-main[aria-pressed=true]'))
  await submit('.ns-start-last')
  check('Starting with the last profile keeps the preferred one',
    profileCalls.at(-1).openPrimary===false&&q('.ns-start-last[aria-pressed=true]')&&q('[data-primary]').dataset.id==='another')
  click('.ns-edit-mode')
  click('.ns-face[data-id=another]')
  check('Primary can reset without removing its profile',!q('.ns-delete-profile')&&q('.ns-reset-profile'))
  click('.ns-editor .ns-quiet')
  click('.ns-edit-mode')
  click('.ns-face[data-id=main]')
  q('.ns-name').value='Draft'
  click('.ns-delete-profile')
  check('Former primary can be deleted after review',q('[data-review=delete]')&&profileCalls.length===2)
  click('.ns-removal .ns-quiet')
  check('Cancel retains draft and focus',q('.ns-name').value==='Draft'&&document.activeElement===q('.ns-delete-profile'))
  await submit('.ns-make-primary')
  check('Editor can set primary without saving a draft name',
    q('.ns-current-primary')&&q('.ns-name').value==='Draft'&&profileBook.profiles[0].name==='Nori')
  click('.ns-editor .ns-quiet')
  click('.ns-edit-mode')
  click('.ns-face[data-id=another]')
  click('.ns-reset-profile')
  check('Single-profile reset requires explicit approval',profileCalls.length===3&&q('[data-review=reset]'))
  await submit('.ns-confirm-reset')
  check('Reset targets one profile and refreshes account sources',
    profileCalls.at(-1).id==='another'&&profileCalls.at(-1).confirm===true&&refreshes===1&&q('.ns-face[data-id=fresh]'))
  click('.ns-edit-mode')
  click('.ns-face[data-id=fresh]')
  click('.ns-delete-profile')
  await submit('.ns-confirm-reset')
  check('After deletion, the last profile remains editable and full reset stays available',
    profileCalls.at(-1).id==='fresh'&&profileCalls.at(-1).confirm===true&&refreshes===2&&!q('.ns-set-main')&&q('.ns-startup').hidden&&q('.ns-reset-device'))
  click('.ns-reset-device')
  const encode=text=>{
    const word=q('#ns-reset-word')
    word.value=text
    word.dispatchEvent(new Event('input'))
  }
  for(const attempt of ['','reset','BORRA']){
    encode(attempt)
    click('.ns-confirm-reset')
    check('Incorrect phrase blocked ('+attempt+')',q('.ns-confirm-reset').disabled&&profileCalls.length===5)
  }
  encode(NekoLocale.english?'RESET':'BORRAR')
  rejectProfileRequest=true
  await submit('.ns-confirm-reset')
  const last=profileCalls.at(-1)
  check('Full reset includes exact visible IDs and canonical approval',last.action==='resetDevice'&&last.confirm===true&&
    last.confirmation==='RESET'&&JSON.stringify(last.ids)==='["main"]')
  check('Rejected request leaves access to the review',q('.ns-removal .ns-error').textContent==='Profile changed'&&
    !q('.ns-studio').inert&&!q('.ns-leaving'))
  click('.ns-removal .ns-quiet')
  click('.ns-reset-device')
  check('Reopening review requires fresh confirmation',q('.ns-confirm-reset').disabled&&!q('#ns-reset-word').value)
  rejectProfileRequest=false
  encode(NekoLocale.english?'RESET':'BORRAR')
  await submit('.ns-confirm-reset')
  check('Full reset waits for native reload',q('.ns-leaving')&&profileCalls.length===7)
  check('No JavaScript errors',!errors.length)
  return results.join('\n')
}
