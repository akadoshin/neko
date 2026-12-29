// Inlined in the receiver's media closure. Stick to browser keys available
// without a packaged TV app. Every action also has a pointer target.
var remote=(function(){
  var t=text,scene=id('scene'),bar=id('commands'),drawer=id('drawer'),options=id('options')
  var view='opening',panel='',index=0,focus='toggle',items=[],model={},d={},signature='',faces='',hero=''
  var started=false,pending=null,receipt=0,lastNotice=0,preview=null,noticeTimer,hold=0,lastKey=0,quiet=false
  var track=id('track'),cursor=id('cursor'),pointing=false,drag=null,manualHide=false
  var heading=document.querySelector('h1'),chapter=id('chapter')
  track.setAttribute('aria-label',t('Posición del vídeo','Video position'))
  bar.setAttribute('aria-label',t('Controles de reproducción','Playback controls'))
  var labels=en?['Love','Laugh','Wow','Tears','Hug','Fire','Kiss','Blush','Sleepy','Nervous','Cool','Dizzy']:
    ['Me encanta','Risa','Sorpresa','Lágrimas','Abrazo','Fuego','Beso','Sonrojo','Sueño','Nervios','Genial','Mareo']
  var shapes={
    here:'<path d="m4 12 5 5L20 6"/>',
    later:'<path d="M3 9a9 9 0 1 1 0 6M3 4v5h5M12 7v5l3 2"/>',
    off:'<path d="M4 4 20 20M10 5c5-2 8 2 8 6l1 3M6 9v2c0 3-3 4-3 6h12M10 20q2 3 4 0"/>',
    play:'<path fill="currentColor" stroke="none" d="M7 3 22 12 4 21 3 20 5.4 4Z"/>',
    pause:'<path fill="currentColor" stroke="none" d="M6.5 4 12 3l-3 17-5.5 1zm9-1 5.5-1-3 17-5.5 1z"/>',
    back:'<path d="M3 9a9 9 0 1 1 0 6M3 4v5h5"/><path d="m7 11 2-1v5m4-5h3v5h-3z" stroke-width="1.45"/>',
    skip:'<path d="M21 9a9 9 0 1 0 0 6m0-11v5h-5"/><path d="m7 11 2-1v5m4-5h3v5h-3z" stroke-width="1.45"/>',
    next:'<path fill="currentColor" stroke="none" d="M3 5 16 12 3 19ZM18 4h3l-1 16h-3z"/>',
    replay:'<path d="M4 9a8.5 8.5 0 1 1 0 6M4 3v6h6"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/>',
    list:'<path d="M3 7h19l-2 14H1zM5 3h15M7 7 5 21m13-14-2 14"/><path d="m10 11 4 3-5 3z" fill="currentColor" stroke="none"/>',
    close:'<path d="M6 6 18 18M18 6 6 18"/>',
    screen:'<path d="M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5"/>'
  }
  function put(el,value){if(el.textContent!==value)el.textContent=value}
  function icon(name){
    var box=document.createElement('span')
    box.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">'+shapes[name]+'</svg>'
    return box.firstChild
  }
  function art(n){
    var image=document.createElement('img')
    image.alt='';image.src=artwork(n)
    return image
  }
  function format(value){
    var s=Math.max(0,Math.floor(value||0)),h=Math.floor(s/3600),m=Math.floor(s/60)%60
    return (h?h+':'+(m<10?'0':''):'')+m+':'+(s%60<10?'0':'')+s%60
  }
  function toast(message){
    clearTimeout(noticeTimer);put(id('notice'),message)
    noticeTimer=setTimeout(function(){put(id('notice'),'')},2400)
  }
  function avatar(a,c){
    try{return window.NekoAvatars.draw(a,c,140)}catch(e){return id('brand').firstChild.cloneNode()}
  }
  function people(){
    var a=model.avatar==null?7:model.avatar,c=model.color==null?0:model.color
    var sig=[a,c,model.guest,model.guestColor].join('/')
    if(faces===sig)return
    faces=sig
    var palette=window.NekoAvatars&&window.NekoAvatars.colors
    scene.style.setProperty('--accent',palette&&palette[c]||'#ff8258')
    ;['portraits','faces'].forEach(function(k){
      var el=id(k)
      el.textContent='';el.appendChild(avatar(a,c))
      if(model.guest!=null)el.appendChild(avatar(model.guest,model.guestColor))
    })
  }
  function wake(ms){
    showUntil=Date.now()+(ms||4700)
    manualHide=false;quiet=false;scene.classList.remove('quiet')
  }
  function hide(){
    if(focus!=='toggle')select('toggle')
    quiet=true
    scene.classList.add('quiet')
  }
  function paint(){
    var list=panel?options:bar
    var buttons=list.querySelectorAll('button')
    for(var i=0;i<buttons.length;i++){
      var on=buttons[i].getAttribute('data-action')===focus
      buttons[i].classList.toggle('focus',on)
      buttons[i].tabIndex=on?0:-1
    }
    track.classList.toggle('focus',focus==='timeline')
    track.tabIndex=focus==='timeline'?0:-1
    if(panel==='reactions')put(id('selected'),labels[index]||'')
  }
  function select(action){
    var timeline=focus==='timeline'||action==='timeline'
    if(action!=='timeline'){preview=null;pointing=false;cursor.hidden=true}
    focus=action
    if(action.indexOf('react-')===0)index=Number(action.slice(6))
    paint()
    if(timeline&&view==='playing')refreshClock()
  }
  function add(host,action,label,image,cls,small){
    var b=document.createElement('button')
    b.type='button';b.className='key '+(cls||'')
    b.setAttribute('data-action',action)
    b.setAttribute('aria-label',small?small+' · '+label:label)
    if(small){
      var sub=document.createElement('small'),title=document.createElement('strong')
      put(sub,small);put(title,label);b.appendChild(sub);b.appendChild(title)
      b.appendChild(icon(action==='current'?(v.paused?'pause':'play'):'next'))
      if(action==='current')b.setAttribute('aria-current','true')
    }else{
      if(image)b.appendChild(typeof image==='number'?art(image-1):icon(image))
      if(b.classList.contains('wide')){
        var text=document.createElement('span')
        put(text,label);b.appendChild(text)
      }
    }
    host.appendChild(b);items.push(action)
    return b
  }
  function episode(n){return n?t('Episodio ','Episode ')+n:''}
  function nextName(){
    if(model.vote&&model.mode==='paired')return (model.voted?t('Continuar juntos','Keep watching'):t('Seguir juntos','Continue together'))+'  '+(model.votes||0)+'/2'
    if(model.vote)return (model.voted?t('Retirar voto','Cancel vote'):t('Votar siguiente','Vote next'))+'  '+(model.votes||0)+'/'+(model.count||1)
    return t('Siguiente','Next')
  }
  function together(){return model.mode==='watch'||model.mode==='paired'}
  function canNext(){return model.hasNext&&(!together()||model.vote)}
  function build(){
    var state=[view,panel,v.paused,locked,model.hasPrevious,model.hasNext,model.next,model.previous,
      model.label,model.mode,model.reactions,model.vote,model.voted,model.votes,model.count].join('|')
    if(signature===state)return
    signature=state
    items=[];bar.textContent='';options.textContent=''
    drawer.hidden=!panel;scene.classList.toggle('expanded',!!panel)
    if(view==='opening'||view==='offline')return
    if(panel){
      var title=id('drawer-title')
      drawer.setAttribute('data-panel',panel)
      put(title,panel==='reactions'?t('Reacciones','Reactions'):t('Episodios','Episodes'))
      var current=document.createElement('span');current.id='selected';title.appendChild(current)
      if(panel==='reactions'){
        for(var i=0;i<labels.length;i++)add(options,'react-'+i,labels[i],i+1,'sticker')
      }else{
        if(model.hasPrevious)add(options,'previous',episode(model.previous)||t('Anterior','Previous'),null,'episode',model.previous?t('Anterior','Previous'):t('Reproducir','Play'))
        add(options,'current',model.label||t('En pantalla','On screen'),null,'episode',t('Volver al vídeo','Back to video'))
        if(model.hasNext){
          var next=add(options,'next',episode(model.next)||t('Siguiente','Next'),null,'episode',canNext()?(model.next||model.vote?nextName():t('Reproducir','Play')):model.mode==='watch'?t('Voten en los últimos 10 s','Vote in the last 10s'):t('Continuación en pareja','Watch together'))
          if(!canNext())next.setAttribute('aria-disabled','true')
        }
      }
      add(options,'dismiss',t('Cerrar','Close'),'close')
    }else if(view==='finished'){
      if(canNext())add(bar,'next',nextName(),'next','primary wide')
      if(!together())add(bar,'replay',t('Volver a ver','Replay'),'replay','wide')
    }else{
      var left=document.createElement('div'),right=document.createElement('div')
      left.className=right.className='set'
      bar.appendChild(left);bar.appendChild(right)
      add(left,'toggle',v.paused||locked?t('Reproducir','Play'):t('Pausar','Pause'),v.paused||locked?'play':'pause','primary wide')
      add(left,'back',t('Retroceder 10 segundos','Back 10 seconds'),'back')
      add(left,'skip',t('Adelantar 10 segundos','Forward 10 seconds'),'skip')
      if(canNext())add(left,'next',nextName(),'next','wide')
      if(model.reactions)add(right,'reactions',t('Reaccionar','React'),5,'wide')
      if(model.hasNext||model.hasPrevious)add(right,'episodes',t('Episodios','Episodes'),'list','wide')
      if(document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen)
        add(right,'screen',t('Pantalla completa','Full screen'),'screen')
    }
    if(items.indexOf(focus)<0&&focus!=='timeline')focus=items[0]||''
    paint()
  }
  function open(which){
    if(panel!==which)signature=''
    panel=which;preview=null;cursor.hidden=true;pointing=false;drag=null
    focus=panel==='episodes'?'current':panel?'react-'+index:'toggle'
    wake();build()
  }
  function transmit(action,value){
    if(pending||model.changing){toast(t('Un momento…','One moment…'));return}
    if(!d.remote){
      if(action==='pause')v.pause()
      else if(action==='play')play()
      else if(action==='seek')v.currentTime=value
      else if(action==='replay'){v.currentTime=0;play()}
      else toast(t('Opción no disponible','Unavailable'))
      return
    }
    pending=[receipt+1,action,value||0]
  }
  function jump(when){
    transmit('seek',Math.max(0,Math.min(Math.round(when),d.length+d.offset-1)))
    wake(2400)
  }
  function full(){
    var root=document.documentElement,fn=root.requestFullscreen||root.webkitRequestFullscreen
    try{
      var p=document.fullscreenElement||document.webkitFullscreenElement?
        (document.exitFullscreen||document.webkitExitFullscreen).call(document):fn.call(root)
      if(p&&p.catch)p.catch(function(){toast(t('El televisor controla la pantalla completa','Full screen is controlled by the TV'))})
    }catch(e){toast(t('Pantalla completa no disponible','Full screen unavailable'))}
  }
  function activate(action){
    wake()
    if(locked){locked=false;play();if(d.remote&&!d.play)transmit('play');return}
    if(action==='toggle'){transmit(v.paused?'play':'pause');if(v.paused)wake(1800)}
    else if(action==='back'||action==='skip')jump(d.offset+v.currentTime+(action==='back'?-10:10))
    else if(action==='timeline'){if(preview!=null)jump(preview);select('toggle')}
    else if(action==='screen')full()
    else if(action==='reactions'||action==='episodes')open(action)
    else if(action==='dismiss'||action==='current')open('')
    else if(action==='next'&&!canNext())toast(model.mode==='watch'?t('Voten en los últimos 10 segundos','Vote in the last 10 seconds'):t('La reproducción automática no está disponible','Autoplay unavailable'))
    else if(action==='next'||action==='previous'||action==='replay'){
      transmit(action);open('')
    }else if(action.indexOf('react-')===0){
      var n=Number(action.slice(6))
      transmit('react',n);open('');wake(900)
    }
  }
  // The Mac owns both the active viewing timer and the shared pause. The
  // receiver mirrors its countdown and returns one answer for this prompt.
  var check=id('checkIn'),choices=id('checkChoices'),question='',answered='',questionID=0
  var pausedCheck=false
  function closeCheck(){
    if(!question)return
    check.hidden=true;question=''
    scene.classList.remove('checking')
    if(view==='playing'&&!quiet){
      var previous=document.querySelector('#hud .key.focus')
      if(previous)previous.focus()
    }
  }
  function answer(choice){
    if(!question||pending||model.changing)return
    transmit('checkIn-'+choice,questionID)
    answered=question
    if(!pausedCheck&&(choice==='here'||choice==='later'||choice==='off'))hide()
    closeCheck()
  }
  function choice(value,label,image){
    var button=document.createElement('button')
    button.type='button'
    button.setAttribute('data-answer',value)
    button.appendChild(icon(image||value))
    button.appendChild(document.createTextNode(label))
    button.onclick=function(){answer(value)}
    choices.appendChild(button)
  }
  function checkUpdate(){
    var info=model.checkIn
    if(!info||!d.remote||!d.party||view!=='playing'||locked||drag!=null||pending||model.changing){
      if(!info)answered=''
      closeCheck();return
    }
    var stamp=info.id+'-'+info.phase
    if(stamp===answered)return
    if(stamp!==question){
      if(panel)open('')
      if(focus==='timeline')select('toggle')
      question=stamp;questionID=info.id;pausedCheck=info.phase==='paused'
      var shared=info.shared||model.mode==='sofa'
      var title=pausedCheck?t('En pausa','On pause'):
        t(shared?'¿Siguen despiertos?':'¿Sigues despierto?','Still awake?')
      put(id('checkTitle'),title)
      put(id('checkText'),pausedCheck?t('Seguimos cuando quieran.','Continue when you’re ready.'):
        t(shared?'Pausa en':'La sala se pausa en',shared?'Pausing in':'Room pauses in'))
      if(!id('checkArt').firstChild)id('checkArt').appendChild(art(8)) // duo-sleepy
      choices.textContent=''
      if(pausedCheck){
        choice('resume',t('Reanudar','Resume'),'play')
        choice('dismiss',t('Dejar en pausa','Stay paused'),'pause')
      }else{
        choice('here',t(shared?'Aquí estamos':'Sigo aquí',shared?'We’re here':'I’m here'))
        choice('later',t('10 min más','10 more min'))
        choice('pause',t(shared?'Pausar':'Pausar la sala',shared?'Pause':'Pause room'))
        choice('off',t('Silenciar esta sesión','Mute for this session'))
      }
      put(id('checkTime'),pausedCheck?'':format(info.seconds))
      scene.classList.add('checking');check.hidden=false
      choices.firstChild.focus()
    }
    if(!pausedCheck)put(id('checkTime'),format(info.seconds))
  }
  function checkKey(code,shift){
    var buttons=choices.children,count=buttons.length
    var current=Math.max(0,Array.prototype.indexOf.call(buttons,document.activeElement))
    if(code===27||code===8||code===10009)return answer(pausedCheck?'dismiss':'later')
    if(code===13||code===32)return buttons[current].click()
    if(code===415)return answer(pausedCheck?'resume':'here')
    if(code===19)return answer(pausedCheck?'dismiss':'pause')
    if(code===10252)return answer(pausedCheck?'resume':'pause')
    var step=(code===38||code===40)&&count>2?2:1
    if(code===37||code===38||shift)step=-step
    buttons[(current+step+count)%count].focus()
  }
  function pointer(e){
    var el=e.target
    while(el&&el!==document){
      if(el.getAttribute&&el.getAttribute('data-action'))return el.getAttribute('data-action')
      el=el.parentNode
    }
    return ''
  }
  // A preview never writes to the room clock. Commit only on OK or release.
  function aim(x){
    var r=track.getBoundingClientRect(),total=d.length+d.offset
    if(!r.width||!total)return
    pointing=true
    preview=Math.max(0,Math.min(total-1,Math.round((x-r.left)*total/r.width)))
    refreshClock()
  }
  // A captured pointer owns this gesture, including the click the browser can
  // produce after pointerup. A cancelled drag must never seek on that click.
  var captured=false,cancelled=false
  track.addEventListener('pointerdown',function(e){
    if(e.isPrimary){captured=false;cancelled=false}
    if(!track.setPointerCapture||e.button!==0||!e.isPrimary||locked)return
    try{track.setPointerCapture(e.pointerId)}catch(ignore){return}
    drag=e.pointerId;captured=true
    wake();select('timeline');aim(e.clientX)
  })
  track.addEventListener('pointermove',function(e){
    if(drag===e.pointerId&&!cancelled){wake();aim(e.clientX)}
  })
  track.addEventListener('pointerup',function(e){
    if(drag!==e.pointerId)return
    drag=null
    if(cancelled)return
    aim(e.clientX)
    activate('timeline')
  })
  function cancelDrag(e){
    if(drag===e.pointerId){drag=null;select('toggle')}
  }
  track.addEventListener('pointercancel',cancelDrag)
  track.addEventListener('lostpointercapture',cancelDrag)
  track.addEventListener('mouseleave',function(){
    if(pointing&&drag==null)select('toggle')
  })
  document.addEventListener('mousemove',function(e){
    if(question){
      var button=e.target
      while(button&&button.parentNode!==choices)button=button.parentNode
      if(button&&button!==document.activeElement)button.focus()
      return
    }
    if(view!=='playing'&&view!=='finished'||drag!=null)return
    wake()
    var action=pointer(e)
    if(action&&action!==focus)select(action)
    if(action==='timeline')aim(e.clientX)
  })
  document.addEventListener('click',function(e){
    if(question||check.contains(e.target))return
    if(view!=='playing'&&view!=='finished')return
    var action=pointer(e)
    e.preventDefault()
    if(locked){activate('toggle');return}
    if(!action){if(panel)open('');else wake();return}
    if(action==='timeline'&&e.detail){
      if(captured){captured=false;return}
      aim(e.clientX)
    }
    activate(action)
  })
  document.addEventListener('keydown',function(e){
    if(view!=='playing'&&view!=='finished')return
    var code=e.keyCode||({ArrowLeft:37,ArrowRight:39,ArrowUp:38,ArrowDown:40,Enter:13,Escape:27,Backspace:8,' ':32})[e.key]
    if([37,38,39,40,13,32,8,27,10009,415,19,10252,9].indexOf(code)<0)return
    if(question){e.preventDefault();if(!e.repeat)checkKey(code,e.shiftKey);return}
    if((code===8||code===27||code===10009)&&!panel&&focus!=='timeline'&&quiet)return
    e.preventDefault()
    var hidden=quiet,now=Date.now()
    if(e.repeat&&([37,39].indexOf(code)<0||now-lastKey<115))return
    lastKey=now;wake()
    if(drag!=null){
      if(code===27||code===8||code===10009){cancelled=true;select('toggle')}
      return
    }
    pointing=false
    if(code===9){
      var order=panel||view!=='playing'?items:['timeline'].concat(items)
      if(order.length){
        var to=order[(order.indexOf(focus)+(e.shiftKey?-1:1)+order.length)%order.length]
        select(to)
        document.querySelector('[data-action="'+to+'"]').focus()
      }
      return
    }
    if(code===27||code===8||code===10009){
      if(panel)open('')
      else if(focus==='timeline')select('toggle')
      else if(view==='playing'){manualHide=true;hide()}
      return
    }
    if(locked){activate('toggle');return}
    if(code===13)return activate(hidden?'toggle':focus)
    if(code===32||code===415||code===19||code===10252){
      if(view==='playing')transmit(code===415?'play':code===19?'pause':v.paused?'play':'pause')
      return
    }
    if(code===38||code===40){
      if(panel)return open('')
      if(view!=='playing')return
      if(code===38&&model.reactions)return open('reactions')
      if(code===40&&focus==='timeline')return select('toggle')
      select('timeline');return
    }
    var direction=code===37||e.shiftKey?-1:1
    if((hidden||focus==='timeline')&&view==='playing'&&!panel){
      select('timeline')
      hold=e.repeat?hold+1:0
      preview=Math.max(0,Math.min(d.length+d.offset-1,(preview==null?d.offset+v.currentTime:preview)+direction*(hold>8?30:10)))
      refreshClock();return
    }
    if(items.length)select(items[(items.indexOf(focus)+direction+items.length)%items.length])
  })
  function refreshClock(){
    var current=d.offset+(v.currentTime||0),total=d.length+d.offset
    if(!total||panel)return
    var pos=preview==null?current:preview
    var progress=Math.min(100,current/total*100)+'%',end=0
    // A seek can leave disjoint ranges. Only display contiguous data ahead.
    for(var i=0;i<v.buffered.length;i++){
      if(v.buffered.start(i)<=v.currentTime+.1&&v.buffered.end(i)>=v.currentTime)
        end=d.offset+v.buffered.end(i)
    }
    id('fill').style.width=progress;id('thumb').style.left=progress
    id('loaded').style.width=Math.min(100,end/total*100)+'%'
    put(id('time'),format(current));put(id('duration'),format(total))
    track.setAttribute('aria-valuemax',total)
    track.setAttribute('aria-valuenow',Math.min(total,Math.round(pos)))
    track.setAttribute('aria-valuetext',format(pos)+t(' de ',' of ')+format(total))
    cursor.hidden=preview==null
    if(preview!=null){
      var percent=100*preview/total
      cursor.style.left=percent+'%'
      var bubble=id('preview')
      put(bubble,format(pos))
      bubble.style.transform='translateX(-'+(percent<6?0:percent>94?100:50)+'%)'
    }
    put(id('remaining'),preview==null&&v.paused&&!locked?
        t('Quedan ','')+format(Math.max(0,total-current))+t('',' left'):'')
    var status=model.changing?t('Cargando…','Loading…'):d.waiting?t('Sincronizando…','Syncing…'):v.paused?t('En pausa','Paused'):''
    if(focus==='timeline')status=pointing?t('Elige un punto','Choose a point'):
      t('←  →  Avanzar o retroceder   ·   OK para saltar','←  →  Seek   ·   OK to confirm')
    put(id('state'),status)
  }
  function stage(name){
    if(view!==name){
      drag=null;pointing=false;cursor.hidden=true
      scene.classList.remove(view);view=name;scene.classList.add(name)
      panel='';preview=null;signature='';hero='';focus='toggle';wake()
    }
    if(view==='playing')return
    var title,subtitle,tag
    if(view==='offline'){
      tag=t('Hasta pronto','See you soon')
      title=t('Fin de la sesión','Session ended')
      subtitle=t('Para ver algo más, elige esta TV desde Neko en tu Mac.','To watch more, choose this TV in Neko on your Mac.')
    }else if(view==='finished'){
      tag=t('Reproducción completa','Playback complete')
      title=canNext()&&!model.vote?t('¿Uno más?','One more?'):t('Fin de la función','That’s a wrap')
      subtitle=canNext()?episode(model.next)||nextName():together()?t('Esperando a la sala…','Waiting for your room…'):d.title
    }else{
      tag=t('Tu sala de cine','Your cinema')
      title=t('Se apagan las luces','Lights down')
      subtitle=t('Preparando el vídeo…','Preparing video…')
    }
    var sig=title+subtitle
    if(hero!==sig){
      hero=sig
      put(id('eyebrow'),tag);put(document.querySelector('h2'),title);put(id('summary'),subtitle||'')
    }
  }
  function update(data){
    d=data;model=d.console||{}
    receipt=d.receipt||0
    if(pending&&receipt>=pending[0])pending=null
    if(lastNotice!==d.notice){
      lastNotice=d.notice
      if(d.message)answered=''
      if(d.message)toast(d.message==='chapter'?t('El episodio no está disponible','Episode unavailable'):t('No se pudo hacer eso ahora','That didn’t work. Try again.'))
    }
    if(panel==='reactions'&&!model.reactions)open('')
    if(panel==='episodes'&&!model.hasNext&&!model.hasPrevious)open('')
    people()
    if(version&&v.readyState>=2)started=true
    stage(finished()?'finished':!started&&!locked?'opening':'playing')
    scene.classList.toggle('party',!!d.party)
    var name=model.title||String(d.title||'Neko').replace(/^Neko\s*·\s*/,'')
    put(heading,view==='playing'?name:'')
    put(chapter,view==='playing'?model.label||'':'')
    if(view==='playing'){
      scene.classList.toggle('paused',v.paused&&!locked)
      put(id('mode'),d.party?t('Ver juntos','Watch together')+(model.count?'  ·  '+model.count:''):'')
      refreshClock()
      if(showUntil<Date.now()&&drag==null&&!locked&&!model.changing&&!d.waiting&&!v.paused){
        if(panel)open('')
        else hide()
      }else if(quiet&&(locked||v.paused&&!manualHide||d.waiting||model.changing))wake()
    }
    put(id('tip'),locked?t('Pulsa OK para reproducir','Press OK to play'):'')
    build()
    checkUpdate()
  }
  people();stage('opening')
  return {
    update:update,
    reset:function(){started=false;answered='';closeCheck();open('');pending=null;receipt=0;wake()},
    attach:function(fields){if(pending)fields.push(pending[0],pending[1],pending[2])},
    pending:function(){return !!pending},
    disconnect:function(){
      closeCheck();answered=''
      pending=null;model={};d={};put(id('tip'),'');put(id('notice'),'')
      put(heading,'');put(chapter,'');put(id('mode'),'');put(id('remaining'),'');people()
      id('badge').className='';stage('offline');build()
    }
  }
})()
