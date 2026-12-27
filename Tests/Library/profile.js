globalThis.checkProfile=async function(){
  const format=value=>'.ns-format[data-format="'+value+'"]'
  const mode=key=>'.ns-mode[data-mode="'+key+'"]'
  const chip='.ns-chip[data-genre="Drama"]'
  const snapshot=()=>[stored().genres,stored().avoidGenres,stored().preferredFormat]
  const initial=snapshot()
  const pressed=selector=>q(selector).getAttribute('aria-pressed')
  {
    const flags=[...document.querySelectorAll('.ns-flag')]
    const exit=q('.ns-dismiss').getBoundingClientRect()
    check('Profile close button leaves switches unobstructed while scrolling',flags.length>0&&flags.every(b=>
      b.getBoundingClientRect().right<=exit.left&&document.getElementById(b.getAttribute('aria-describedby'))===b.querySelector('small')),true)
  }
  check('Panel shows current format and both genre groups',
    [pressed(format('any')),pressed(mode('genres')),pressed(mode('avoidGenres'))],['true','true','false'])
  click(format('movie'))
  check('Direct format change updates profile and explains priority',
    [stored().preferredFormat,pressed(format('movie')),q('.ns-overview p').textContent.includes('películas')],['movie','true',true])
  click('.ns-undo')
  check('Undo restores format and refocuses the control',
    [snapshot(),document.activeElement===q(format('movie'))],[initial,true])
  click(mode('avoidGenres'))
  click(chip)
  check('Avoided genres persist separately from favorites',[...snapshot(),pressed(chip)],[[],['Drama'],'any','true'])
  click(mode('genres'))
  check('Group toggles preserve state and warn of possible transfers',
    [pressed(chip),q(chip).getAttribute('aria-label').includes('Evitar'),stored().avoidGenres],['false',true,['Drama']])
  click(chip)
  check('Genres move between groups without duplication',snapshot(),[['Drama'],[],'any'])
  click('.ns-undo')
  check('Undoing a transfer restores both groups',snapshot(),[[],['Drama'],'any'])
  click(mode('avoidGenres'))
  click(chip)
  click(mode('genres'))
  check('Settings fit the panel and preserve initial selection',
    [snapshot(),q('.ns-pane').scrollWidth<=q('.ns-pane').clientWidth+1],[initial,true])
  click('.ns-link[data-tab="chat"]')
  const draft='Quiero una serie para el fin de semana'
  const settled=async()=>{
    for(let n=0;n<40&&q('.ns-studio.thinking');n++)await wait()
    await wait()
  }
  check('Mika explains online model use beside the input before sending',
    [q('.ns-input').getAttribute('aria-describedby'),q('.ns-disclosure small')?.textContent.includes('OpenAI o Anthropic')],
    ['ns-online-notice',true])
  q('.ns-input').value=draft
  click('.ns-disclosure button')
  check('Local mode preserves draft without sending',
    [stored().assistantCloud,q('.ns-input').value,!!q('.ns-question'),!!q('.ns-disclosure')],[false,draft,false,false])
  click('.ns-link[data-tab="profile"]')
  check('Disabling cloud hides quota and offers no API key settings',
    [q('.ns-quota')?.hidden,!!q('.ns-connect-api')],[true,false])
  click('.ns-flag[data-key="assistantCloud"]')
  click('.ns-link[data-tab="chat"]')
  check('Reactivating displays privacy notice before next send',
    [stored().assistantCloud,!!q('.ns-disclosure'),q('.ns-input').value],[true,true,draft])
  click('.ns-prompts button')
  click('.ns-link[data-tab="chat"]')
  check('Reopening Mika and typing during replies preserves question and draft',
    [!!q('.ns-studio.thinking'),q('.ns-input').value,press('.ns-input','Enter')],[true,draft,false])
  await settled()
  click('.ns-dismiss')
  nekoCommand('mika')
  check('Reopening retains draft in memory and focuses history',
    [q('.ns-input').value,q('.ns-feed').tabIndex],[draft,0])
  for(let i=0;i<3;i++){
    q('.ns-input').value='Busca «serie»'
    q('.ns-form').requestSubmit()
    await settled()
  }
  const feed=q('.ns-feed')
  click('.ns-prompts button')
  feed.scrollTop=18
  await settled()
  check('Incoming replies respect reading position and offer return to latest message',
    [Math.abs(feed.scrollTop-18)<2,q('.ns-latest').hidden],[true,false])
  click('.ns-latest')
  check('Returning to latest focuses history and reveals response start',
    [q('.ns-latest').hidden,feed.scrollTop>18,document.activeElement===feed],[true,true,true])
  click('.ns-chat-head .ns-icon')
  click('.ns-confirm .ns-danger')
  click('.ns-link[data-tab="profile"]')
}
