async function runAll(){
  const results=[]
  const q=s=>document.querySelector(s)
  const click=s=>q(s).click()
  const wait=()=>new Promise(resolve=>setTimeout(resolve,40))
  const count=action=>access.calls.filter(value=>value===action).length
  const check=(label,condition)=>results.push((condition?'OK ':'FAIL ')+label)
  const quota=()=>q('.ns-quota').dataset.status
  const lookup=()=>click('.ns-quota-action')
  const optIn=()=>click('.ns-flag[data-key=assistantCloud]')
  await wait()
  nekoCommand('profile')
  optIn()
  optIn()
  await wait()
  check('Opening a linked profile and changing online preferences only reads account status',
    access.calls.join(',')==='status'&&quota()==='locked'&&q('.ns-sync-paused'))
  click('.ns-sync-paused')
  check('A paused profile opens a contextual account action without unlocking',
    q('.nj-account[data-linked=true] .nj-primary')&&!count('unlock'))
  click('.nj-account .nj-primary')
  await wait()
  check('Refusing access preserves the link and retry action',
    q('.nj-account[data-linked=true] .nj-primary')&&q('.nj-account [role=status]').textContent==='Access paused'&&count('unlock')===1)
  access.denied=false
  click('.nj-account .nj-primary')
  await wait()
  check('A user-approved retry restores sync and Friends',q('.nj-choice')&&count('unlock')===2&&count('social')>0)
  click('.nj-close')
  await wait()
  nekoCommand('profile')
  optIn()
  optIn()
  await wait()
  check('Returning to a connected profile does not fetch a quota',quota()==='idle'&&!count('usage')&&!q('.ns-sync-paused'))
  const devices=q('.ns-cover .ns-account-link')
  check('Account and devices is visible on the active profile when synchronization resumes',
    devices?.offsetWidth>0&&devices.getAttribute('aria-label')===devices.textContent)
  access.locked=access.denied=true
  lookup()
  lookup()
  await wait()
  check('A locked quota check requests no interactive access or duplicate reads',
    quota()==='locked'&&count('usage')===1&&count('unlock')===2&&q('.ns-sync-paused'))
  check('Pausing sync updates the same control without losing the account destination',
    devices===q('.ns-sync-paused')&&devices.getAttribute('aria-label')===devices.textContent)
  lookup()
  await wait()
  check('Declining from the quota panel does not retry or erase the linked profile',
    quota()==='locked'&&count('usage')===1&&count('unlock')===3&&q('.ns-sync-paused'))
  access.denied=false
  lookup()
  await wait()
  check('Unlock checks the quota once and updates profile status',
    quota()==='ready'&&count('usage')===2&&count('unlock')===4&&!q('.ns-sync-paused')&&!q('.ns-ink-meter').hidden)
  click('.ns-dismiss')
  access.locked=true
  nekoTogether.people()
  await wait()
  const polls=count('social')
  window.dispatchEvent(new Event('online'))
  await wait()
  check('A locked Friends request shows the route to account settings and suspends polling',
    !!q('.nsx-line .nsx-route')&&count('social')===polls&&count('unlock')===4)
  click('.nsx-line .nsx-route')
  await wait()
  check('Friends waits for manual approval even for an already linked profile',q('.nj-account .nj-primary')&&count('unlock')===4)
  click('.nj-account .nj-primary')
  await wait()
  check('Friends reopens and refreshes after unlock',q('.nsx-social[open]')&&count('social')>polls&&!q('.nj-account'))
  check('No unhandled errors',!errors.length)
  return results.join('\n')
}
