;(()=>{
  'use strict'

  const el=(tag,cls,...children)=>{
    const n=document.createElement(tag)
    if(cls)n.className='nmd-'+cls
    n.append(...children.filter(Boolean))
    return n
  }
  const box=(cls,...children)=>el('div',cls,...children)
  const label=(cls,value)=>el('span',cls,value)
  const list=v=>Array.isArray(v)?v:[]
  const same=(a,b)=>NekoMatchCatalog.same(a,b)
  const includes=(items,row)=>items.some(x=>same(x,row))
  const still=()=>document.documentElement.classList.contains('still')||matchMedia('(prefers-reduced-motion: reduce)').matches

  // A tap, vertical scroll, interrupted drag or return to the center is
  // never a vote. Keep native pinch zoom and vertical scrolling available.
  function swipe(card,act,disabled){
    let drag
    function reset(){
      drag=null
      card.classList.remove('nmd-held')
      for(const key of ['--dx','--tilt','--yes','--no'])card.style.removeProperty(key)
    }
    card.addEventListener('pointerdown',e=>{
      if(!e.isPrimary){reset();return}
      if(disabled()||e.button!==0||e.target.closest('button,a,select'))return
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,width:card.offsetWidth}
      card.setPointerCapture(e.pointerId)
    })
    card.addEventListener('pointermove',e=>{
      if(!drag||drag.id!==e.pointerId)return
      const x=e.clientX-drag.x,y=e.clientY-drag.y
      if(!drag.held){
        if(Math.max(Math.abs(x),Math.abs(y))<9)return
        if(Math.abs(y)>Math.abs(x)*.88){reset();return}
        drag.held=true
        card.classList.add('nmd-held')
      }
      const dx=Math.max(-drag.width,Math.min(drag.width,x))
      const tilt=dx/drag.width*12
      card.style.setProperty('--dx',(still()?0:dx)+'px')
      card.style.setProperty('--tilt',(still()?0:tilt)+'deg')
      card.style.setProperty('--yes',Math.min(1,Math.max(0,x/64)))
      card.style.setProperty('--no',Math.min(1,Math.max(0,-x/64)))
    })
    card.addEventListener('pointerup',e=>{
      if(!drag||drag.id!==e.pointerId)return
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y
      const distance=Math.abs(dx),speed=distance/Math.max(1,e.timeStamp-drag.at)
      const chosen=drag.held&&distance>Math.abs(dy)&&
        (distance>=Math.min(110,drag.width*.25)||distance>48&&speed>.55)
      if(chosen)act(dx>0)
      reset()
    })
    for(const key of ['pointercancel','lostpointercapture'])card.addEventListener(key,reset)
  }

  // Session state belongs to one navigation frame, never to global storage.
  // Only the authenticated list response can reveal an online match.
  function mount(options){
    const {root,scroller,me,partner,session:s,catalog,safe,icon,tr,genreName,portrait,poster,
      solo,runtime,vote,valid,select,exit,onAdd,blocked,avoid}=options
    let group=options.group
    const online=!!group,local=!online&&!!partner
    const running=()=>!disposed&&valid()
    const supported=()=>!online||Array.isArray(group.sparks)
    const rows=()=>list(group?.items).filter(safe)
    const likes=()=>[...rows().filter(r=>r.vote&&!r.archived),...list(group?.sparks).filter(safe)]
    const matches=()=>online?rows().filter(r=>r.match&&!r.archived):s.mutual
    const enriched=r=>NekoMatchCatalog.enrich(r,catalog,poster)
    const host=box('deck')
    const live=box('sr')
    live.setAttribute('role','status')
    live.setAttribute('aria-atomic','true')
    const notice=box('notice',icon('duoHeart',22),label('',''))
    notice.hidden=true
    notice.setAttribute('aria-hidden','true')
    const container=box('scene')
    const header=root.querySelector('.nsx-head')
    let busy=false,disposed=false,activeCard,announcement,front,deferred
    const btn=(cls,name,action,glyph='',size=20,hide=false)=>{
      const b=el('button',cls,glyph&&icon(glyph,size),!hide&&label('',name))
      b.type='button'
      b.setAttribute('aria-label',name)
      if(hide)b.title=name
      b.onclick=()=>{if(!busy&&running())action()}
      return b
    }
    function both(size){
      const pair=box('duet',portrait(me,size),icon('heart',size*.53),portrait(partner,size))
      pair.setAttribute('aria-hidden','true')
      return pair
    }
    function image(r,cls){
      const art=box(cls,icon('duo',72))
      const src=poster(r)
      if(src){
        const img=el('img','image')
        img.alt='';img.draggable=false;img.decoding='async'
        img.onerror=()=>img.remove()
        img.onload=()=>art.classList.add('nmd-loaded')
        img.src=src
        art.append(img)
      }
      return art
    }
    function batch(round){
      return NekoMatchCatalog.build({
        catalog:supported()?catalog:[],rows:rows(),sparks:group?.sparks,blocked,avoid,seen:s.seen,
        poster,self:me.id,peer:partner?.id,day:s.day,format:s.format,round,safe
      })
    }
    function deal(round=0,{shared,discover,nextRound}=batch(round)){
      // The first choice always comes from the shared list when possible.
      // Leave room for new titles. Unused list entries return next round.
      const take=discover.length?Math.max(4,12-discover.length):12
      const fromList=shared.slice(0,take)
      const cards=[...fromList,...discover.slice(0,12-fromList.length)]
      Object.assign(s,{cards,at:0,round,next:shared.length>take||cards.length<discover.length+fromList.length?round:nextRound,
        turn:0,history:[],mutual:[],first:[],panel:'play',show:null,peek:false})
    }
    if(!s.cards){
      const invite=options.invitation
      Object.assign(s,{day:invite?.day??Math.floor(Date.now()/86400000),format:invite?.format||'all',seen:[],pending:[]})
      deal(invite?.round||0)
    }else if(online&&s.at===s.cards.length&&s.panel==='play'&&!s.show){
      // Returning from the title picker may add an eligible shared card to
      // an exhausted hand. Keep the previous result when the picker closed
      // without adding anything, including its undo history.
      const next=batch(s.round)
      if(next.shared.length)deal(s.round,next)
    }
    // Keep the undo stack in lockstep with the dealt prefix. A deleted or
    // re-added list item has a different identity even with the same slug.
    function reconcile(){
      const all=rows(),already=likes()
      const before=s.cards.length
      const current=r=>{
        const row=all.find(x=>same(x,r))
        return !row?.archived&&(!r.key||row?.key===r.key)
      }
      const rest=s.cards.slice(s.at).filter(r=>current(r)&&!includes(already,r))
      s.history=s.history.filter(({item,yes})=>{
        if(current(item)&&includes(already,item)===yes)return true
        s.seen=s.seen.filter(x=>!same(x,item))
        return false
      })
      s.at=s.history.length
      s.cards=[...s.history.map(x=>x.item),...rest]
      return before!==s.cards.length
    }
    function prepare(){
      if(!online)return
      reconcile()
      const both=matches()
      s.pending=s.pending.filter(r=>includes(both,r))
      if(s.show&&!includes(both,s.show))s.show=null
      if(!s.show&&s.panel==='play')s.show=s.pending.shift()
    }
    const undoName=tr('Deshacer','Undo')
    const watchName=tr('Ver juntos','Watch together')
    const nextName=tr('Otra ronda','Another round')
    const passName=tr('Paso','Pass')
    const pickName=!partner?tr('Elegir','Choose'):tr('Me apunto','I’m in')
    const listName=tr('Mis votos','My picks')
    const backName=tr('Seguir eligiendo','Keep swiping')
    const continueName=()=>s.at<s.cards.length?backName:tr('Ver resultados','See results')
    const matchName=tr('¡Flechazo!','It’s a match!')
    const infoName=tr('Sobre este título','About this title')
    const bar=box('bar')
    header.insertBefore(bar,header.lastElementChild)
    header.insertBefore(notice,header.lastElementChild)
    scroller.append(host)
    host.append(live,container)
    function toolbar(){
      bar.replaceChildren()
      if(online&&s.panel!=='review'){
        const show=btn('mine',listName,()=>{s.panel='review';render()},'heart',18)
        const total=likes().length
        if(total){
          show.append(label('count',String(total)))
          show.setAttribute('aria-description',tr('Votos guardados · ','Saved picks · ')+total)
        }
        bar.append(show)
      }
      const completed=s.at>0&&s.at===s.cards.length
      if(s.panel!=='play'||s.show||local&&(s.turn||s.at)||completed&&s.format==='all')return
      const format=el('select','format')
      format.setAttribute('aria-label',tr('Formato','Format'))
      for(const [value,text] of [['all',tr('Todo','All')],['series',tr('Series','Series')],['movie',tr('Películas','Movies')]]){
        const option=el('option','',text)
        option.value=value;option.selected=value===s.format;format.append(option)
      }
      format.onchange=()=>{
        if(busy){format.value=s.format;return}
        s.format=format.value
        deal()
        render('select')
      }
      bar.prepend(box('filter',format,icon('down',13)))
    }
    function inviteState(button,sent){
      const text=sent?tr('Enviada','Sent'):tr('Invitar','Invite')
      button.replaceChildren(icon(sent?'check':'addFriend',18),label('',text))
      button.disabled=sent
      button.setAttribute('aria-label',(sent?tr('Invitación enviada a ','Invitation sent to '):tr('Invitar a la ronda a ','Invite to this round · '))+partner.name)
    }
    function invitation(){
      if(!online||!group.sparkInvites||options.invitation?.invited&&
        s.format===options.invitation.format&&s.round===options.invitation.round)return
      const b=btn('invite','',async()=>{
        lock(true,tr('Enviando…','Sending…'))
        const delivered=await options.invite(s)
        if(!running())return
        lock(false)
        if(delivered){
          inviteState(b,true)
          live.textContent=b.getAttribute('aria-label')
        }
      })
      inviteState(b,options.hasInvite(s))
      return b
    }
    function progress(){
      const name=partner?(local?(s.turn?partner:me).name:partner.name):tr('Para hoy','For today')
      const intro=online?tr('Con ','With '):local?tr('Turno de ','Turn for '):''
      const text=el('bdi','who',intro+name)
      const counter=label('count',String(s.at+1).padStart(2,'0')+' / '+String(s.cards.length).padStart(2,'0'))
      const rail=box('rail',...s.cards.map((_,i)=>el('i',i<s.at?'gone':i===s.at?'here':'todo')))
      rail.setAttribute('aria-hidden','true')
      return box('progress',online?both(28):local?portrait(s.turn?partner:me,30):icon('cinema',25),text,rail,counter,invitation())
    }
    const formatOf=r=>{
      const format=globalThis.NekoTaste?.format?.(r)
      if(format==='special')return tr('Especial','Special')
      if(format==='movie'||solo(r))return tr('Película','Movie')
      return tr('Serie','Series')
    }
    function facts(r){
      const length=runtime(r)
      return [r.year,length?length+' min':'',!solo(r)&&Number(r.total)>0?r.total+tr(' ep.',' eps'):''].filter(Boolean).join(' · ')
    }
    function heading(r,winner=false){
      const title=winner?el('strong','winner',r.title):el('h3','title',r.title)
      title.dataset.length=r.title.length>62?'long':r.title.length>28?'medium':'short'
      return title
    }
    const attribution=score=>String(score.label||'').replace(/(· )([a-z]+)( \d{4})$/u,
      (label,separator,month,year)=>separator+(globalThis.NekoLocale?.tag?.(month)||month)+year)
    function details(r){
      const number=Number(r.reception?.score)
      const rating=number>0&&number<=10?label('score',null):null
      if(rating){
        rating.append(icon('fullStar',17),number.toFixed(1))
        if(r.reception.label)rating.title=attribution(r.reception)
      }
      const source=r.key?tr('Nuestra lista','Our list'):tr('Catálogo','Catalog')
      const line=box('eyebrow',label('',formatOf(r)+'  /  '+source),rating)
      const genres=list(r.genres).slice(0,3).map(genreName).join('   ·   ')
      const about=btn('more',infoName,()=>{s.peek=true;render()},'info',18)
      return box('copy',line,heading(r),label('facts',facts(r)),genres&&label('genres',genres),about)
    }
    function showDetails(r){
      const text=el('section','about',box('edition',image(r,'thumb'),heading(r)))
      const fact=(name,value)=>{if(value)text.append(el('p','field',el('b','',name),label('',value)))}
      fact(tr('Formato','Format'),[formatOf(r),facts(r)].filter(Boolean).join(' · '))
      fact(tr('Estudio','Studio'),r.studio)
      fact(tr('Géneros','Genres'),list(r.genres).map(genreName).join(' · '))
      fact(tr('Temas','Themes'),list(r.themes).slice(0,5).map(genreName).join(' · '))
      if(r.reception?.score&&r.reception.label)fact(tr('Valoración','Rating'),Number(r.reception.score).toFixed(1)+'/10 · '+attribution(r.reception))
      if(typeof r.summary==='string')text.append(el('p','summary',r.summary))
      text.append(box('foot',btn('return',tr('Volver a la carta','Back to card'),()=>{s.peek=false;render('.nmd-more')},'right',16)))
      return text
    }
    function controls(){
      const redo=btn('undo',undoName,undo,'history',23,true)
      redo.disabled=!s.history.length
      const no=btn('pass',passName,()=>decide(false),'duoSleepy',32)
      const yes=btn('like',pickName,()=>decide(true),'duoHeart',34)
      no.prepend(icon('right',13))
      yes.append(icon('right',13))
      no.setAttribute('aria-keyshortcuts','ArrowLeft')
      yes.setAttribute('aria-keyshortcuts','ArrowRight')
      redo.setAttribute('aria-keyshortcuts','Control+z Meta+z')
      return box('actions',no,redo,yes)
    }
    function play(r){
      activeCard=r
      const frontImage=image(r,'cover')
      const stamp=(cls,text)=>el('strong',cls,text)
      front=box('card',frontImage,stamp('no',passName),stamp('yes',pickName))
      const fan=box('fan',el('i','sheet'),el('i','sheet'),front)
      const art=box('art',el('i','star'),el('i','star'),fan)
      art.setAttribute('aria-hidden','true')
      const stage=box('stage',art,s.peek?showDetails(r):details(r))
      if(!s.peek)swipe(stage,decide,()=>busy||!running())
      const next=s.cards[s.at+1]
      if(next&&poster(next)){
        const preload=new Image()
        preload.decoding='async';preload.src=poster(next)
      }
      const hint=local?tr('Turnos privados. Solo verán coincidencias.','Private turns. Only matches are shown.'):
        online?tr('Solo se comparten las coincidencias.','Only your matches are shared.'):
        tr('Desliza para elegir o usa los botones.','Swipe to choose or use the buttons.')
      return box('play',progress(),stage,!s.peek&&controls(),!s.peek&&box('hint',icon(partner?'eyeOff':'glint',15),label('',hint)))
    }
    function confetti(){
      const burst=box('burst')
      burst.setAttribute('aria-hidden','true')
      for(let i=0;i<18;i++){
        const bit=el('i','bit')
        bit.style.setProperty('--bearing',i*20+'deg')
        bit.style.setProperty('--range',65+(i%4)*19+'px')
        burst.append(bit)
      }
      return burst
    }
    function reveal(r){
      const names=box('names',el('bdi','',me.name),icon('heart',16),el('bdi','',partner.name))
      const award=box('award',confetti(),both(62))
      const poster=image(r,'prize')
      const text=box('result',award,names,el('h3','win',matchName),heading(r,true),
        btn('watch',watchName,()=>select(r),'duo',31),
        btn('more',continueName(),()=>{s.show=null;render()},'right',15))
      if(s.history.length&&same(r,s.history.at(-1).item))text.append(btn('retract',undoName,undo,'history',17))
      return box('reveal',poster,text)
    }
    // The illustration only uses visible profiles, never the other person's picks.
    function roundArt(people){
      const stack=box('souvenir')
      stack.setAttribute('aria-hidden','true')
      for(const [i,person] of people.entries()){
        const suit=i?'heart':'glint'
        stack.append(box('portrait',icon(suit,16),portrait(person,82),icon(suit,16)))
      }
      stack.append(icon('glint',28),icon('glint',20),icon('glint',12))
      return stack
    }
    function roundScene(people,title,summary,...buttons){
      const names=box('byline')
      for(const person of people){
        if(names.childElementCount)names.append(icon('glint',14))
        names.append(el('bdi','',person.name))
      }
      const copy=box('recap',names,el('h3','win',title),summary&&el('p','summary',summary),
        box('options',...buttons))
      return box('finish',box('ending',roundArt(people),copy))
    }
    function handoff(){
      const next=s.turn?me:partner
      return roundScene([next],tr('Pásale el turno','Pass it on'),
        el('span','',tr('Dale el dispositivo a ','Hand the device to '),el('bdi','',next.name),
          tr('. Tus votos quedan en secreto.','. Your picks stay private.')),
        btn('watch',tr('Empezar mi turno','Start my turn'),()=>{
          s.turn=1;s.at=0;s.panel='play';s.history=[];render()
        },'duo',27))
    }
    function reviewRow(item,matched){
      const row=enriched(item)
      const info=box('rowInfo',el('strong','',row.title),label('',facts(row)))
      const open=matched&&btn('open',watchName,()=>select(item),'duo',25)
      if(open)open.setAttribute('aria-label',watchName+' · '+item.title)
      const remove=online&&btn('undo',tr('Retirar voto','Withdraw'),()=>removePick(item),'history',16)
      if(remove)remove.setAttribute('aria-label',tr('Retirar mi voto de ','Remove my vote for ')+item.title)
      return box('row',image(row,'thumb'),info,box('choices',open,remove))
    }
    function newRound(){
      if(s.next!=null)return btn('return',nextName,()=>{deal(s.next);render()},'shuffle')
      if(online)return btn('return',tr('Añadir título','Add title'),onAdd,'plus')
      return btn('return',tr('Volver a elegir','Play again'),()=>{s.seen=[];deal();render()},'refresh')
    }
    function endControls(result){
      const done=btn('done',tr('Terminar','Done'),exit,'check',18)
      const last=s.history.length&&!local&&btn('more',undoName,undo,'history',18)
      if(last)last.title=tr('Deshacer el último voto','Undo the last pick')
      if(last||result.querySelector('.nmd-invite'))result.append(box('endTools',last,done))
      else result.querySelector('.nmd-options').append(done)
      return result
    }
    function finished(review){
      const wins=matches()
      const mine=online?likes().filter(r=>!r.match):[]
      const people=partner?[me,partner]:[me]
      if(!review&&!wins.length&&!s.cards.length){
        const filtered=s.format!=='all'
        const clear=()=>{s.format='all';s.seen=[];deal();render()}
        const message=filtered?tr('Prueba otro formato','Try another format'):
          online?tr('No quedan títulos por votar','No more titles to vote on'):tr('No hay títulos disponibles','No titles available')
        const reset=(filtered||s.seen.length)&&btn('return',filtered?tr('Mostrar todo','Show all'):tr('Volver a elegir','Play again'),clear,'refresh')
        const add=online&&btn(reset?'aside':'return',tr('Añadir título','Add title'),onAdd,'plus')
        const back=btn(reset||add?'done':'return',online?tr('Volver a la lista','Back to list'):tr('Volver','Back'),exit,'right')
        const result=roundScene(people,message,null,reset,add,!reset&&!add&&back)
        if(reset||add)result.append(box('endTools',back))
        return result
      }
      const returnToDeck=()=>btn('return',s.show?tr('Ver coincidencia','View match'):s.peek?
        tr('Volver a la ficha','Back to details'):continueName(),()=>{s.panel='play';render()},'right',16)
      if(!wins.length){
        if(review&&!mine.length)return roundScene([me],tr('Aún no has votado','No picks yet'),
          tr('Marca «Me apunto» en los animes que quieras ver.','Choose “I’m in” on the anime you want to watch.'),returnToDeck())
        if(!review){
          const title=online?tr('Aún no coinciden','No matches yet'):
            local?tr('Sin coincidencias','No matches yet'):tr('Fin de la ronda','Round complete')
          const summary=online?tr('Cuando elijan el mismo anime, se guardará en su lista compartida.',
            'When you both pick the same anime, it’ll go on your shared list.'):
            local?tr('Prueben de nuevo. Solo se muestran los títulos que elijan los dos.',
              'Try again. Only titles you both pick are revealed.'):null
          return endControls(roundScene(people,title,summary,newRound(),invitation()))
        }
      }
      // Shared matches and private votes belong to the list across rounds.
      const result=box('finish')
      const heading=box('collection',wins.length?both(36):portrait(me,40),
        el('h3','win',wins.length?tr('Coincidencias','Matches'):listName))
      if(!wins.length)heading.append(label('privacy',tr('Solo tú ves estos votos','Only you see these picks')))
      if(wins.length>1)heading.append(btn('lucky',tr('Que decida la suerte','Pick for us'),()=>{
        const choices=wins.filter(r=>!s.last||!same(r,s.last))
        s.show=s.last=choices[Math.floor(Math.random()*choices.length)]
        s.panel='play';render()
      },'dice',22))
      result.append(heading)
      for(const item of wins)result.append(reviewRow(item,true))
      if(review&&mine.length){
        if(wins.length)result.append(el('h4','private',icon('eyeOff',17),tr('Solo tú ves estos votos','Only you see these picks')))
        for(const item of mine)result.append(reviewRow(item,false))
      }
      if(review){
        result.append(box('reviewFoot',returnToDeck()))
        return result
      }
      result.append(box('options',newRound(),invitation()))
      return endControls(result)
    }
    function render(focus='',scroll=0){
      if(!running())return
      prepare()
      toolbar()
      activeCard=front=null
      let next
      if(s.panel==='handoff')next=handoff()
      else if(s.panel==='review')next=finished(true)
      else if(s.show)next=reveal(enriched(s.show))
      else if(s.at<s.cards.length)next=play(s.cards[s.at])
      else next=finished(false)
      container.replaceChildren(next)
      scroller.scrollTop=scroll
      const target=(focus&&root.querySelector(focus))||next.querySelector('h3')
      if(target){
        if(target.tagName==='H3')target.tabIndex=-1
        target.focus({preventScroll:true})
      }
      live.textContent=s.show&&s.panel==='play'?matchName+' '+s.show.title:activeCard?.title||''
    }
    function lock(value,message=tr('Guardando…','Saving…')){
      busy=value
      host.toggleAttribute('data-pending',value)
      container.toggleAttribute('inert',value)
      for(const field of bar.querySelectorAll('select'))field.disabled=value
      clearTimeout(announcement)
      if(!notice.hidden){notice.hidden=true;live.textContent=''}
      if(value)announcement=setTimeout(()=>{
        if(!running())return
        notice.lastElementChild.textContent=live.textContent=message
        notice.hidden=false
      },300)
      else if(deferred){
        // If a poll landed during the exit motion, reconcile it after the
        // local action settles. A newer write already includes the poll.
        const pending=deferred,prior=group
        deferred=null
        queueMicrotask(()=>{if(group===prior||pending.revision>group.revision)update(pending)})
      }
    }
    async function decide(yes){
      if(!running()||!activeCard||busy||s.peek)return
      const item=activeCard
      if(yes&&!partner){select(item);return}
      lock(true)
      // Preserve the artwork while a write is pending, including over slow
      // links. The card only leaves the deck after a successful response.
      const card=front
      card.classList.add(yes?'nmd-accept':'nmd-skip')
      if(online&&yes){
        const answer=await vote(item,true)
        if(!running())return
        if(!answer){
          card.classList.remove('nmd-accept')
          lock(false)
          container.querySelector('.nmd-like')?.focus({preventScroll:true})
          return
        }
        const before=matches()
        group=answer
        for(const row of matches()){
          if(same(row,item))s.show=row
          else if(!includes(before,row))s.pending.push(row)
        }
      }
      clearTimeout(announcement)
      const motion=still()?null:front.animate([
        {transform:getComputedStyle(front).transform},
        {transform:yes?'translate(116%,-14%) rotate(19deg)':'translate(-116%,-14%) rotate(-19deg)',opacity:0}
      ],{duration:205,fill:'forwards',easing:'cubic-bezier(.31,.05,.74,.37)'})
      if(motion)await motion.finished.catch(()=>{})
      if(!running())return
      lock(false)
      s.history.push({item,yes})
      if(!local||!s.turn)s.seen.push(item)
      s.at++
      if(local&&s.at===s.cards.length){
        if(!s.turn){
          s.first=s.history.filter(x=>x.yes).map(x=>x.item)
          s.panel='handoff'
        }else{
          s.mutual=s.history.filter(x=>x.yes&&includes(s.first,x.item)).map(x=>x.item)
          s.first=[];s.history=[]
          s.show=s.mutual.length===1?s.mutual[0]:null
        }
      }
      render()
    }
    async function removePick(item){
      const indexBefore=[...container.querySelectorAll('.nmd-choices .nmd-undo')].indexOf(document.activeElement)
      const scroll=scroller.scrollTop
      lock(true,tr('Retirando…','Withdrawing…'))
      const result=await vote(item,false)
      if(!running())return
      lock(false)
      if(!result)return
      group=result
      const index=s.history.findIndex(x=>same(x.item,item))
      if(index>=0){
        s.cards.splice(index,1)
        s.history.splice(index,1)
        s.at--
      }
      s.seen=s.seen.filter(x=>!same(x,item))
      if(!includes(s.cards.slice(s.at),item))s.cards.push(enriched(item))
      render('',scroll)
      if(indexBefore>=0){
        const remaining=container.querySelectorAll('.nmd-choices .nmd-undo')
        const target=remaining[Math.min(indexBefore,remaining.length-1)]||container.querySelector('.nmd-return')
        target?.focus({preventScroll:true})
      }
    }
    async function undo(){
      const action=s.history.at(-1)
      if(!running()||busy||!action||s.panel!=='play'||s.peek)return
      if(online&&action.yes){
        lock(true,tr('Deshaciendo…','Undoing…'))
        const result=await vote(action.item,false)
        if(!running())return
        lock(false)
        if(!result)return
        group=result
      }
      s.show=null
      s.history.pop()
      if(!local||!s.turn)s.seen=s.seen.filter(x=>!same(x,action.item))
      s.at--
      render()
    }
    function key(e){
      if(!running()||busy||e.repeat||e.isComposing||e.target.closest('input,select,textarea,[contenteditable]'))return
      if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&s.history.length){
        e.preventDefault();undo();return
      }
      if(!activeCard||s.peek||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault()
        decide(e.key==='ArrowRight')
      }
    }
    function update(result){
      if(!running()||!online)return
      if(busy){deferred=result;return}
      const previous=matches(),own=likes()
      group=result
      const wins=matches(),after=likes()
      for(const row of wins)if(!includes(previous,row))s.pending.push(row)
      const invalid=reconcile()
      const changed=(a,b)=>a.length!==b.length||a.some(row=>!includes(b,row))
      const refill=s.panel==='play'&&!s.cards.length&&rows().some(r=>!r.vote&&!r.archived)
      if(refill)deal()
      if(refill||s.pending.length||invalid||changed(previous,wins)||changed(own,after)){
        if(activeCard&&!same(s.cards[s.at],activeCard))s.peek=false
        render()
      }else{
        const control=container.querySelector('.nmd-invite')
        if(control){
          const sent=options.hasInvite(s)
          if(control.disabled!==sent)inviteState(control,sent)
        }
      }
    }
    function back(){
      if(s.panel==='review'){s.panel='play';render();return true}
      if(s.peek){s.peek=false;render('.nmd-more');return true}
      return false
    }
    function destroy(){
      disposed=true
      clearTimeout(announcement)
      notice.remove()
      bar.remove()
    }
    render()
    return {update,key,back,destroy}
  }
  globalThis.NekoMatchDeck=Object.freeze({mount})
})()
