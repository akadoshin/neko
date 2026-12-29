globalThis.checkProfile=async function(){
  const format=value=>'.ns-format[data-format="'+value+'"]'
  const edit='.ns-edit-genres',summary='.ns-genre-summary'
  const choice=(genre,key='genres')=>'.ns-tags button[data-genre="'+genre+'"][data-key="'+key+'"]'
  const pick=choice('Drama'),avoid=choice('Drama','avoidGenres')
  const counts=()=>['genres','avoidGenres'].map(key=>
    document.querySelectorAll('.ns-tags button[data-key="'+key+'"][aria-pressed=true]').length)
  const line=key=>q(summary+' [data-key="'+key+'"] p')?.textContent
  const panel=()=>[q(edit).getAttribute('aria-expanded'),!!q('.ns-tags')?.offsetWidth,!!q(summary)?.offsetWidth]
  const fits=selector=>[...document.querySelectorAll(selector)].every(n=>n.scrollWidth<=n.clientWidth+1)
  const snapshot=()=>[stored().genres,stored().avoidGenres,stored().preferredFormat]
  const initial=snapshot()
  const pressed=selector=>q(selector).getAttribute('aria-pressed')
  {
    const flags=[...document.querySelectorAll('.ns-flag')]
    const exit=q('.ns-dismiss').getBoundingClientRect()
    check('Profile close button leaves switches unobstructed while scrolling',flags.length>0&&flags.every(b=>
      b.getBoundingClientRect().right<=exit.left&&document.getElementById(b.getAttribute('aria-describedby'))===b.querySelector('small')),true)
  }
  check('Profile starts with a compact empty state and a collapsed genre editor',
    [pressed(format('any')),panel(),q(summary).children.length,!!q(summary+' .ns-genre-empty')?.textContent],
    ['true',['false',false,true],1,true])
  click(format('movie'))
  check('Direct format change updates profile and explains priority',
    [stored().preferredFormat,pressed(format('movie')),q('.ns-overview p').textContent.includes('películas')],['movie','true',true])
  click('.ns-undo')
  check('Undo restores format and refocuses the control',
    [snapshot(),document.activeElement===q(format('movie'))],[initial,true])
  click(edit)
  const all=[...document.querySelectorAll('.ns-tags button')]
  check('Expanded editor exposes two named independent actions per genre',
    [panel(),document.getElementById(q(edit).getAttribute('aria-controls'))?.contains(q('.ns-tags')),
      all.length,counts(),NekoTaste.genres.every(g=>[choice(g),choice(g,'avoidGenres')].every(s=>
        q(s)?.offsetWidth&&q(s).getAttribute('aria-label')?.includes(g)&&pressed(s)==='false'))],
    [['true',true,false],true,NekoTaste.genres.length*2,[0,0],true])
  check('Genre actions have distinct labels and long names fit without clipping',
    [q(pick).getAttribute('aria-label'),q(avoid).getAttribute('aria-label'),
      fits('.ns-pane,.ns-tags,.ns-genre-row,.ns-genre-row>span')],['Priorizar Drama','Evitar Drama',true])
  q(pick).focus({preventScroll:true})
  press(pick,'ArrowRight')
  check('Arrow navigation reaches Avoid without changing the library',
    [document.activeElement===q(avoid),snapshot()],[true,initial])
  click(avoid)
  check('Avoided genres persist separately from favorites',
    [snapshot(),pressed(pick),pressed(avoid),counts()],[[[],['Drama'],'any'],'false','true',[0,1]])
  check('Undo stays with the editor while scrolling',!!q('.ns-row-title .ns-undo')?.offsetWidth,true)
  click(pick)
  check('One action moves a genre between lists without duplication',
    [snapshot(),pressed(pick),pressed(avoid),counts()],[[['Drama'],[],'any'],'true','false',[1,0]])
  click('.ns-undo')
  check('Undoing a transfer restores both lists and refocuses the action',
    [snapshot(),counts(),document.activeElement===q(pick)],[[[],['Drama'],'any'],[0,1],true])
  click(choice('Recuentos de la vida'))
  click(choice('Ciencia ficción'))
  check('Every selection contributes to exactly one count',counts(),[2,1])
  click(edit)
  check('Closing shows both lists with readable localized titles and keeps focus on Edit',
    [panel(),line('genres'),line('avoidGenres'),document.activeElement===q(edit),
      fits('.ns-pane,.ns-genre-summary,.ns-genre-line,.ns-genre-line p')],
    [['false',false,true],'Ciencia ficción, Recuentos de la vida','Drama',true,true])
  click('.ns-undo')
  check('Undo from the summary focuses the visible control and updates only the affected list',
    [document.activeElement===q(edit),line('genres'),line('avoidGenres')],[true,'Recuentos de la vida','Drama'])
  click(edit)
  check('Reopening recovers both preferences and the undone choice stays neutral',
    [counts(),pressed(avoid),pressed(choice('Recuentos de la vida')),pressed(choice('Ciencia ficción'))],
    [[1,1],'true','true','false'])
  click(avoid)
  click(choice('Recuentos de la vida'))
  check('Repeating each selected action returns it to neutral',counts(),[0,0])
  press(avoid,'Escape')
  check('Escape returns to the profile and keeps undo accessible',
    [panel(),document.activeElement===q(edit),!!q('.ns-overview .ns-undo')?.offsetWidth],
    [['false',false,true],true,true])
  check('Settings fit the panel and preserve initial selection',
    [snapshot(),fits('.ns-pane'),q(summary).children.length],[initial,true,1])
  check('Chat access and history help point to separate controls in both languages',
    ['¿Cómo activo el chat de Mika?','How do I enable chat?','¿Cómo borro el historial del chat?','How do I clear my chat history?']
      .map(question=>NekoGuide.resolve(question)?.key),['assistantCloud','assistantCloud','rememberChat','rememberChat'])
  click('.ns-link[data-tab="chat"]')
  const draft='Quiero una serie para el fin de semana'
  const settled=async()=>{
    for(let n=0;n<40&&q('.ns-studio.thinking');n++)await wait()
    await wait()
  }
  check('Mika explains online model use beside the input before sending',
    [q('.ns-input').getAttribute('aria-describedby'),q('.ns-disclosure small')?.textContent.includes('OpenAI o Anthropic'),
     q('.ns-chat-head small').textContent,!!q('.ns-shade'),q('.ns-companion')?.getAttribute('role')],
     ['ns-online-notice',true,'Chat en línea',false,'region'])
  const mood=host=>q(host+' .nv-mika')?.dataset.mood
  click('.ns-night .ns-greet')
  check('Greeting Mika changes her expression without posting a message',
    [mood('.ns-night'),!!q('.ns-question')],['wink',false])
  q('.ns-input').focus()
  q('.ns-input').value=draft
  q('.ns-input').dispatchEvent(new Event('input'))
  check('Typing takes precedence over the previous greeting',mood('.ns-night'),'listen')
  click('.ns-disclosure button')
  check('Local mode preserves draft without sending',
    [stored().assistantCloud,q('.ns-input').value,!!q('.ns-question'),q('.ns-disclosure button')?.textContent],
    [false,draft,false,'Activar chat'])
  click('.ns-chat-privacy')
  check('Chat privacy opens the profile controls with keyboard focus and keeps the draft local',
    [document.activeElement===q('.ns-controls h3'),q('.ns-controls h3').textContent,stored().conversation.length],
    [true,'Mika y mi privacidad',0])
  press('.ns-controls h3','Tab')
  check('Tab from the privacy shortcut moves to the first setting',document.activeElement===q('.ns-flag[data-key="learning"]'),true)
  check('Disabling cloud hides quota and offers no API key settings',
    [q('.ns-quota')?.hidden,!!q('.ns-connect-api')],[true,false])
  click('.ns-flag[data-key="assistantCloud"]')
  check('Online analysis opt-in does not read the quota until requested',
    [q('.ns-quota')?.dataset.status,q('.ns-quota-action')?.getAttribute('aria-label')],['idle','Consultar cupo de Mika'])
  click('.ns-link[data-tab="chat"]')
  check('Reactivating displays a new privacy notice without reusing the catalog draft',
    [stored().assistantCloud,!!q('.ns-disclosure'),q('.ns-input').value],[true,true,''])
  q('.ns-input').value=draft
  q('.ns-input').dispatchEvent(new Event('input'))
  click('.ns-prompts button')
  check('The privacy jump cannot interrupt an active reply',q('.ns-chat-privacy').disabled,true)
  check('Mika shows a single live activity with readable progress',
    [['think','search'].includes(mood('.ns-wait')),!!q('.ns-thought')?.textContent,
     !!q('.ns-wait :is(.ns-sound,.glyph-loading)'),q('.ns-chat-head .ns-greet')?.disabled],
    [true,true,false,true])
  click('.ns-minimize')
  check('Minimizing leaves the reply active and the library interactive',
    [q('.ns-companion').hidden,q('#askMika').dataset.mika,q('#main').inert],[true,'thinking',false])
  nekoCommand('mika')
  check('Reopening Mika and typing during replies preserves question and draft',
    [!!q('.ns-studio.thinking'),q('.ns-input').value,press('.ns-input','Enter')],[true,draft,false])
  await settled()
  check('The completed response releases the chat controls',
    [!!q('.ns-wait'),q('.ns-chat-head .ns-greet')?.disabled,q('.ns-chat-privacy').disabled],[false,false,false])
  // This offline test harness has no provider bridge. It must never get a synthetic response.
  check('A missing provider cannot turn into a catalog answer',
    [q('.ns-answer')?.dataset.transient,!!q('.ns-route'),q('.ns-input').value,stored().conversation.length],
    ['true',false,draft,0])
  q('.ns-form').requestSubmit()
  await settled()
  check('Failed questions retain the draft and one unsaved error',
    [q('.ns-input').value,stored().conversation.length,document.querySelectorAll('.ns-question').length,
     document.querySelectorAll('.ns-answer[data-transient]').length,!!q('.ns-answer .mk-follow button')],
    [draft,0,1,1,true])
  click('.ns-answer[data-transient] .mk-follow button')
  await settled()
  check('Retrying replaces the failed attempt without overwriting the draft or changing consent',
    [q('.ns-input').value,stored().assistantCloud,document.querySelectorAll('.ns-question').length,stored().conversation.length],
    [draft,true,1,0])
  click('.ns-minimize')
  nekoCommand('mika')
  check('Reopening retains the draft and one retryable error in memory',
    [q('.ns-input').value,q('.ns-feed').tabIndex,!!q('.ns-answer[data-transient]')],[draft,0,true])
  click('.ns-chat-privacy')
  click('.ns-flag[data-key="assistantAI"]')
  click('.ns-flag[data-key="assistantCloud"]')
  click('.ns-link[data-tab="chat"]')
  check('A profile with both permissions off shows explicit consent',
    [stored().assistantAI,stored().assistantCloud,q('.ns-disclosure button').textContent,
     q('.ns-disclosure small').textContent.includes('OpenAI o Anthropic')],[false,false,'Activar chat',true])
  q('.ns-input').value=draft
  q('.ns-input').dispatchEvent(new Event('input'))
  click('.ns-disclosure button')
  check('Enabling chat grants both permissions without posting the draft',
    [stored().assistantAI,stored().assistantCloud,q('.ns-input').value,!!q('.ns-question')],[true,true,draft,false])
  click('.ns-disclosure button')
  for(let i=0;i<3;i++){
    q('.ns-input').value='Busca «serie»'
    q('.ns-form').requestSubmit()
    await settled()
  }
  check('Local catalog tools stay available without silently opting in',
    [stored().assistantCloud,stored().conversation.length,q('.ns-answer')?.dataset.engine,
     q('.ns-disclosure button')?.textContent],[false,3,'catalog','Activar chat'])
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
  click('.ns-chat-privacy')
}
