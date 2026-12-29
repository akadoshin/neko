// The disposable profile starts with motion and rotation disabled. Toggle
// each option through its actual switch. WebKit resolves system preferences.
async function accessChecks({check,pause,stored}){
  const q=(s,n=document)=>n.querySelector(s)
  const all=(s,n=document)=>[...n.querySelectorAll(s)]
  const active=()=>document.activeElement
  const label=n=>(n.getAttribute('aria-label')||n.textContent).trim()
  const press=(key,shiftKey=false)=>{
    const event=new KeyboardEvent('keydown',{key,shiftKey,bubbles:true,cancelable:true})
    active().dispatchEvent(event)
    return event.defaultPrevented
  }
  const focus=n=>n.focus({preventScroll:true})
  const visible=n=>n?.offsetWidth>0&&getComputedStyle(n).visibility==='visible'
  const actions=n=>all('button:not(:disabled),input:not(:disabled),select:not(:disabled)',n).filter(visible)
  const still=()=>document.documentElement.classList.contains('still')
  const motion=()=>q('.settings [role=switch][data-key=motion]')
  const rotate=()=>q('.settings [role=switch][data-key=rotate]')
  const hero=()=>q('.billboard')
  const preview=()=>all('.positions button',hero())
  const control=()=>q('.pause-slides',hero())
  const current=()=>preview().find(n=>n.getAttribute('aria-current')==='true')
  const slug=()=>q('.slide:not(.out)',hero()).dataset.slug
  const system=matchMedia('(prefers-reduced-motion: reduce)').matches
  const main=q('#main')
  const ongoing=root=>root.getAnimations({subtree:true}).filter(animation=>
    ['running','paused'].includes(animation.playState)&&animation.effect.getComputedTiming().endTime>10)
  const modal=()=>q('.sheet[role=dialog]')
  const quick=()=>q('.nh-show .nh-quick')
  function wrap(layer){
    const buttons=actions(layer),first=buttons[0],last=buttons.at(-1)
    focus(first)
    const backwards=press('Tab',true)&&active()===last
    const forwards=press('Tab')&&active()===first
    return backwards&&forwards
  }
  main.scrollTop=0
  await pause()
  check('Disabled animation hides automatic pause and retains thumbnails',
    still()&&!visible(control())&&!ongoing(hero()).length&&preview().length>1&&preview().every(visible))
  check('All visible hero controls have names and one current highlight',
    actions(hero()).every(n=>!!label(n))&&preview().filter(n=>n.getAttribute('aria-current')==='true').length===1)
  const initial=current(),cover=slug()
  focus(initial)
  check('The column supports vertical arrows, Home and End',
    press('End')&&active()===preview().at(-1)&&press('Home')&&active()===initial&&
    press('ArrowDown')&&active()===preview()[1]&&press('ArrowUp')&&active()===initial)
  check('Column labels and accessible names identify the same title',
    preview().every(n=>label(n)==='En portada · '+q('.nk-caption',n)?.textContent))
  focus(initial)
  check('Right arrow updates scene and focus without relying on animation',
    press('ArrowRight')&&active()===current()&&current()!==initial&&slug()!==cover)
  check('Left arrow restores the cover without scrolling',
    press('ArrowLeft')&&active()===initial&&slug()===cover&&!main.scrollTop)
  await pause()
  check('Manual changes clear previous scenes and long transitions',
    all('.slide',hero()).length===1&&!ongoing(hero()).length)
  nekoCommand('settings')
  check('Preferences takes focus and exposes animation and rotation status',
    q('.settings').contains(active())&&motion().getAttribute('aria-checked')==='false'&&rotate().getAttribute('aria-checked')==='false')
  check('Tab and Shift-Tab stay inside Preferences',wrap(q('.settings')))
  const marks=[nekoIcon('loading',20),nekoIcon('loading',80)]
  const motionNames=n=>ongoing(n).map(a=>a.animationName)
  document.body.append(...marks)
  check('Large and inline loading marks are decorative, static with animations off and have no focus targets',
    marks.every(n=>n.getAttribute('aria-hidden')==='true'&&n.getAttribute('focusable')==='false'&&!ongoing(n).length))
  rotate().click()
  check('Highlight rotation respects disabled motion',
    stored().rotate===true&&still()&&!visible(control())&&!ongoing(hero()).length)
  motion().click()
  check('Animations honor system Reduce Motion',
    stored().motion===true&&motion().getAttribute('aria-checked')==='true'&&still()===system&&visible(control())===!system)
  check('Both sizes follow Reduce Motion and reserve the extra sparkle for large marks',
    marks.every(n=>system?!ongoing(n).length:motionNames(n).includes('nkHop')&&motionNames(n).includes('nkBlink'))&&
    !q('.nk-gleam',marks[0])&&!!q('.nk-gleam',marks[1]))
  marks.forEach(n=>n.remove())
  press('Escape')
  check('Escape closes Preferences and returns focus to profile',
    !q('.settings')&&active()===q('#profile')&&active().getAttribute('aria-expanded')==='false')
  if(!system){
    focus(control())
    const before=label(control())
    control().click()
    check('Pause stops rotation and updates the control name',
      !stored().rotate&&label(control())!==before&&active()===control()&&!ongoing(q('.positions',hero())).length)
    control().click()
    check('Resume restores rotation and retains focus',
      stored().rotate&&label(control())===before&&active()===control())
  }
  nekoCommand('settings')
  motion().click()
  await pause()
  check('Disabling animation cancels active rotation',
    !stored().motion&&stored().rotate&&still()&&!visible(control())&&!ongoing(hero()).length)
  rotate().click()
  press('Escape')
  await pause(120)
  const strip=q('.nh-shelf .strip')
  main.scrollTop+=strip.getBoundingClientRect().top-105
  await pause(180)
  const start=strip.hitAt(0)
  focus(start)
  const offset=main.scrollTop
  check('Down arrow opens quick view without a pointer',press('ArrowDown')&&quick()?.contains(active()))
  check('Every quick action has a name and accepts focus',
    actions(quick()).every(n=>label(n))&&actions(q('.tile-actions',quick())).length===5&&
    actions(q('.tile-actions',quick())).every(n=>n.tabIndex===0)&&
    actions(quick()).filter(n=>n.tabIndex<0).every(n=>n.matches('.nh-jacket,.nh-quick-title')))
  await pause()
  check('Quick view respects motion preferences',!ongoing(quick()).length)
  const save=q('.save',quick())
  const saved=()=>save.getAttribute('aria-pressed')
  const original=saved(),action=label(save)
  focus(save)
  save.click()
  await pause()
  check('My List toggles and announces the reverse action without losing focus',
    active()===save&&saved()===String(original==='false')&&label(save)!==action)
  save.click()
  await pause()
  check('Undo restores the original button and keeps details open',
    active()===save&&quick()?.contains(save)&&saved()===original&&label(save)===action)
  check('Escape returns to the poster without leaving Home or moving the row',
    press('Escape')&&!quick()&&active()===start&&Math.abs(main.scrollTop-offset)<2)
  press('ArrowRight')
  const next=active()
  check('Right arrow reaches the second card',next===strip.hitAt(1))
  press('ArrowDown')
  check('Up arrow returns from actions to the right title',
    quick()?.contains(active())&&press('ArrowUp')&&active()===next)
  press('ArrowDown')
  const open=actions(q('.tile-actions',quick())).at(-1)
  focus(open)
  open.click()
  const chapter=number=>q('.sheet[role=dialog] .chapter[data-number="'+number+'"]')
  for(let i=0;i<80&&!chapter(sequence[0]);i++)await pause(25)
  check('Expanded details replace quick view and retain the edition',
    !quick()&&modal()?.dataset.slug===next.dataset.slug&&modal().getAttribute('aria-modal')==='true'&&!!label(modal()))
  check('Opening details moves focus inside and blocks background controls',
    main.inert&&q('#bar').inert&&modal()?.contains(active()))
  // Tab at the last mounted row can legitimately load another virtual page.
  // Navigate to the actual final episode before checking both wrap directions.
  const firstChapter=chapter(sequence[0]),lastNumber=sequence.at(-1)
  if(firstChapter)focus(firstChapter)
  const jumped=!!firstChapter&&press('End')
  for(let i=0;i<80&&jumped&&!chapter(lastNumber);i++)await pause(25)
  check('End focuses the final episode across virtual pages',
    jumped&&active()===chapter(lastNumber))
  check('Details trap focus and block background controls',
    main.inert&&q('#bar').inert&&!!chapter(lastNumber)&&wrap(modal()))
  press('Escape')
  await pause(110)
  check('Escape from expanded quick view refocuses the original poster',
    !modal()&&!main.inert&&!q('#bar').inert&&active()===next&&Math.abs(main.scrollTop-offset)<2)
  focus(q('nav [data-route=home]'))
  next.closest('.tile').dispatchEvent(new PointerEvent('pointerenter',{pointerType:'mouse'}))
  await pause(460)
  check('Hovering another poster opens quick view without stealing focus',
    !!quick()&&active()===q('nav [data-route=home]'))
  const wheel=(target,params)=>{
    const event=new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:165,clientY:218,...params})
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  const hover=(tile,type,x=165)=>tile.dispatchEvent(new PointerEvent(type,{pointerType:'mouse',clientX:x,clientY:218}))
  const card=next.closest('.tile'),base=strip.scrollLeft,top=main.scrollTop
  check('Pinching preserves the card and page position',
    !wheel(q('.nh-jacket',quick()),{deltaY:16,ctrlKey:true})&&quick()&&main.scrollTop===top)
  focus(q('.save',quick()))
  check('Scrolling over Save refocuses the poster and moves the row immediately',
    wheel(active(),{deltaX:8,deltaY:2})&&!quick()&&active()===next&&strip.scrollLeft===base+8&&main.scrollTop===top)
  await pause(80)
  hover(card,'pointerenter')
  await pause(380)
  check('A stationary pointer cannot reopen quick view when scrolling stops',!quick())
  hover(card,'pointermove',178)
  await pause(370)
  check('Pointer movement on the same cover reopens quick view',!!quick())
  check('Scrolling over text moves to the next row without moving the carousel',
    wheel(q('.nh-quick-title',quick()),{deltaX:-4,deltaY:112})&&!quick()&&main.scrollTop===top+112&&strip.scrollLeft===base+8)
  await pause(80)
  card.showQuick()
  check('Reverse scrolling over the cover returns upward',
    wheel(q('.nh-jacket',quick()),{deltaY:-112})&&!quick()&&main.scrollTop===top)
  card.showQuick()
  check('Shift-wheel scrolls horizontally',
    wheel(quick(),{deltaY:48,shiftKey:true})&&!quick()&&strip.scrollLeft===base+56)
  card.showQuick()
  check('Line-based scrolling respects text scale',
    wheel(quick(),{deltaX:1,deltaMode:1})&&!quick()&&strip.scrollLeft>base+60)
  card.showQuick()
  check('Page-based scrolling uses the actual reading area height',
    wheel(quick(),{deltaY:1,deltaMode:2})&&!quick()&&main.scrollTop===top+main.clientHeight)
  main.scrollTop=top
  strip.scrollLeft=base
  focus(q('nav [data-route=home]'))
  hover(card,'pointerenter',210)
  check('Scrolling outside quick view stays native',!wheel(next,{deltaX:4}))
  await pause(380)
  check('Gestures cancel pending quick views',!quick())
  hover(next,'pointerdown',210)
  hover(card,'pointerenter',210)
  await pause(380)
  check('A card moving under a click leaves Undo accessible',!quick())
  hover(card,'pointermove',221)
  await pause(380)
  check('Moving the pointer intentionally restores previews',!!quick())
  nekoCommand('settings')
  check('Preferences shortcut closes quick view even after mouse activation',
    !quick()&&q('.settings')?.contains(active()))
  press('Escape')
  check('Escape from Preferences returns to profile without overlapping layers',
    !q('.settings')&&!quick()&&active()===q('#profile'))
  check('Restore test preferences without playback or inference',
    !stored().motion&&!stored().rotate&&!played&&!unexpected.length)
}
