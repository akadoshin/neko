async function runAll(){
  const q=s=>document.querySelector(s)
  const all=s=>[...document.querySelectorAll(s)]
  const lines=[]
  const check=(label,ok,detail='')=>lines.push((ok?'OK ':'FAIL ')+label+(ok?'':' · '+String(detail)))
  const pause=(ms=85)=>new Promise(resolve=>setTimeout(resolve,ms))
  const stored=()=>JSON.parse(messages.filter(m=>m.action==='persist').at(-1)?.value||'{}')
  const choose=name=>all('.nh-scope').find(b=>b.textContent===name)
  const scopes=()=>all('.nh-scope').map(b=>b.textContent)
  const current=()=>q('.nh-scope[aria-pressed=true]')?.textContent
  const slug=()=>q('.slide:not(.out)')?.dataset.slug
  const why=()=>q('.slide:not(.out) .nh-why')
  const records=[...homeTitles,...NekoExplore.index(),...NekoStarters.rows()]
  const ids=()=>{
    const slugs=[]
    for(const strip of all('.nh-shelf .strip')){
      for(let i=0;i<strip.children.length;i++)slugs.push(strip.hitAt(i).dataset.slug)
    }
    const titles=all('.positions .dot').map(b=>b.querySelector('.nk-caption').textContent)
    return [...titles.map(title=>records.find(r=>r.title===title)?.slug),...slugs]
  }
  try{
    const invite=q('.nu-invite'),live=q('.nu-invite .nu-live'),more=q('.nu-invite summary')
    check('Content precedes the analytics invitation',invite.previousElementSibling.matches('.rail,.resumeZone')&&
      !!(q('.resumeZone').compareDocumentPosition(invite)&Node.DOCUMENT_POSITION_FOLLOWING))
    check('The live option starts collapsed and off',!live.offsetHeight&&!live.querySelector('input').checked)
    more.click()
    check('Analytics details reveal the optional live count',live.offsetHeight>0)
    live.click()
    more.click()
    check('Collapsing details never conceals an opt-in or submits it',live.offsetHeight>0&&!usageRequests.length)
    live.click()
    q('.nu-invite [data-usage=off]').click()
    await pause()
    check('Declining dismisses the invitation without sending any activity',!q('.nu-invite')&&usageRequests.join()==='off')
    check('Active profiles receive personalized picks without AI',current()==='Para Lina'&&q('.homepage').dataset.engine==='local'&&q('.nh-shelf'),scopes())
    check('Visible explanations identify local affinity and support VoiceOver',
      !!why()?.textContent.trim()&&why().getAttribute('aria-label')===why().title&&why().title.startsWith('Afinidad con tu perfil'),why()?.title)
    const picks=ids()
    check('Rows and covers omit duplicates, dismissals and avoided genres',
      picks.length>5&&new Set(picks).size===picks.length&&picks.every(s=>records.some(r=>r.slug===s&&!r.genres.includes('Terror'))&&s!=='bloqueado'),picks)
    check('Cards explain selection during keyboard navigation',
      all('.nh-shelf .hit').every(hit=>hit.getAttribute('aria-description')&&hit.getAttribute('aria-description')===hit.querySelector('.poster-why')?.textContent))
    check('Progress and My List genres complement explicit choices',choose('Música')&&choose('Deportes'),scopes())
    const initialScopes=scopes()
    const modes=all('.nh-lenses .nh-scope'),currentTab=q('.nh-lenses .nh-scope[aria-pressed=true]')
    const strip=q('.nh-lenses'),index=q('.nh-index')
    const mark=getComputedStyle(currentTab,'::after')
    check('An ink stroke marks the genre without a pill',
      mark.clipPath.startsWith('polygon')&&getComputedStyle(currentTab).boxShadow==='none'&&
      getComputedStyle(currentTab).backgroundColor==='rgba(0, 0, 0, 0)'&&modes.every(b=>b.querySelector('.glyph[aria-hidden=true]')))
    const signs=NekoTaste.genres.map(g=>nekoIcon(nekoGenreIcon(g)))
    check('Each genre has a unique symbol and accessible name',
      new Set(signs.map(s=>s.querySelector('path')?.getAttribute('d'))).size===NekoTaste.genres.length&&
      signs.every(s=>!s.classList.contains('glyph-info'))&&modes.every(b=>b.getAttribute('aria-label')===b.textContent))
    const key=(node,key)=>node.dispatchEvent(new KeyboardEvent('keydown',{key,cancelable:true,bubbles:true}))
    const inside=node=>{
      const r=node.getBoundingClientRect(),view=strip.getBoundingClientRect()
      return r.left>=view.left-1&&r.right<=view.right+1
    }
    index.style.maxWidth='224px'
    index.updateEdges()
    const arrows=index.querySelectorAll('.nh-step')
    const start=q('#main').scrollTop
    check('Navigation appears when the genre row narrows',arrows[0].offsetWidth>0&&arrows[0].disabled&&!arrows[1].disabled)
    arrows[1].click()
    check('Arrow scrolls the row without changing genre',strip.scrollLeft>0&&current()===initialScopes[0])
    currentTab.focus({preventScroll:true})
    key(currentTab,'End')
    check('End reveals the final genre without scrolling the page',document.activeElement===modes.at(-1)&&inside(modes.at(-1))&&q('#main').scrollTop===start)
    key(modes.at(-1),'Home')
    check('Home refocuses the first visible genre',document.activeElement===currentTab&&inside(currentTab)&&strip.scrollLeft<1)
    index.style.removeProperty('max-width')
    index.updateEdges()
    check('Arrows disappear when all genres fit',!arrows[0].offsetWidth&&!arrows[1].offsetWidth)
    choose('Deportes').click()
    await pause()
    check('Focus changes preserve other genres and order',
      JSON.stringify(initialScopes)===JSON.stringify(scopes()),[initialScopes,scopes()])
    if(choose('Música')){
      choose('Música').click()
      await pause()
      check('Direct genre switches bypass the mixed view',
        current()==='Música'&&choose('Deportes')&&ids().length>1&&ids().every(s=>records.some(r=>r.slug===s&&r.genres.includes('Música'))),scopes())
      choose('Deportes').click()
      await pause()
    }
    check('Genre focus updates hero and rows and preserves keyboard focus',
      current()==='Deportes'&&document.activeElement===choose('Deportes')&&ids().length>1&&
      ids().every(s=>records.some(r=>r.slug===s&&r.genres.includes('Deportes'))),ids())
    check('Genre focus retains Continue Watching and new releases',q('.resumeZone .hit')?.dataset.slug==='partido'&&!!q('.issue-latest .hit'))
    const selection=ids(),first=slug(),main=q('#main')
    main.scrollTop=350
    const offset=main.scrollTop
    nekoCommand('saved')
    await pause()
    check('My List preserves saved selection',!q('.homepage')&&!!q('.hit[data-slug=recital]'))
    nekoCommand('back')
    await pause()
    check('Back restores genre, position and active edition',current()==='Deportes'&&Math.abs(main.scrollTop-offset)<2&&
      offset>0&&first===slug()&&JSON.stringify(ids())===JSON.stringify(selection),[current(),main.scrollTop,offset,first,slug()])
    main.scrollTop=0
    q('.nh-adjust').click()
    const learn='.ns-flag[data-key=learning]'
    check('My Preferences opens the right profile',q('.ns-welcome h2')?.textContent==='Lina'&&q(learn)?.getAttribute('aria-checked')==='true')
    q(learn).click()
    q('.ns-dismiss').click()
    await pause()
    check('Disabling learning removes implicit interests and preserves stated ones',
      stored().learning===false&&!choose('Música')&&!choose('Deportes')&&choose('Romance')&&choose('Aventura')&&current()==='Para Lina',scopes())
    check('Disabling learning preserves progress without activity signals',
      q('.resumeZone .hit')?.dataset.slug==='partido'&&stored().history[0].seconds===419&&
      !('engaged' in stored().history[0])&&!('seenAt' in stored().history[0]))
    const rejected=slug()
    const dismiss=q('.nh-feedback[data-vote=dislikes]')
    dismiss.focus({preventScroll:true})
    dismiss.click()
    await pause()
    check('Dismiss immediately removes the edition and saves the decision',stored().dislikes[0]?.slug===rejected&&
      slug()!==rejected&&!ids().includes(rejected),[rejected,slug()])
    check('Keyboard dismissal returns focus to the hero without activating another vote',
      document.activeElement===q('.slide:not(.out) .actions .white'),document.activeElement?.className)
    const liked=slug()
    q('.nh-feedback[data-vote=likes]').click()
    await pause()
    check('Likes persist with activity learning disabled',
      stored().likes[0]?.slug===liked&&stored().learning===false&&!ids().includes(liked),[liked,slug()])
    check('Home activity stays within the queried profile',
      messages.filter(m=>m.action==='persist').every(m=>m.profileID==='girasol'))
    q('.nh-adjust').click()
    q('.ns-data[data-key=dislikes] summary').click()
    q('.ns-data[data-key=dislikes] .ns-icon').click()
    check('My Preferences can undo one dismissal independently',
      !stored().dislikes.some(r=>r.slug===rejected)&&stored().dislikes.some(r=>r.slug==='bloqueado')&&stored().likes[0]?.slug===liked)
    q('.ns-dismiss').click()
    await pause(300)
    check('Disabling AI and trends prevents model and external requests',
      !unexpected.length&&!platformQueries.length&&q('.homepage').dataset.engine==='local'&&!messages.some(m=>['provider','watchProvider'].includes(m.action)),unexpected)
    await accessChecks({check,pause,stored})
    check('Home flow runs without exceptions',!errors.length,errors)
  }catch(e){lines.push('FAIL '+e+' '+String(e.stack).split('\n')[0]+' '+errors)}
  return lines.join('\n')
}
