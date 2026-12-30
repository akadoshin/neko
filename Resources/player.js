(() => {
  'use strict';
  const uiText=globalThis.NekoLocale?.text??(value=>value)

  const decimal = value => String(value).replace('.', globalThis.NekoLocale?.english ? '.' : ',');
  const speedLabel = rate => decimal(rate) + '×';

  const mediaStyle = [
    'html, body, body *:has(video[data-neko-media]) { position:fixed!important; inset:0!important; width:100vw!important; height:100vh!important; min-width:0!important; min-height:0!important; max-width:none!important; max-height:none!important; transform:none!important; padding:0!important; margin:0!important; border:0!important; overflow:hidden!important; background:#000!important; display:block!important; opacity:1!important; visibility:visible!important }',
    'body *:not(:has(video[data-neko-media])):not(video[data-neko-media]):not(source):not(track) { visibility:hidden!important; opacity:0!important; clip-path:inset(100%)!important; pointer-events:none!important }',
    'body *::after, body *::before, video[data-neko-media]::-webkit-media-controls { display:none!important }',
    'video[data-neko-media] { display:block!important; position:fixed!important; inset:0!important; width:100%!important; height:100%!important; max-width:none!important; max-height:none!important; border:0!important; background:#000!important; object-fit:contain!important; transform:none!important; visibility:visible!important; opacity:1!important; z-index:2147483647!important }'
  ].join('\n');

  function node(type, cls, text) {
    const el = document.createElement(type);
    if (cls) el.className = 'np-' + cls;
    if (text) el.textContent = text;
    return el;
  }

  const clamp = (v, max = 1) => Math.min(max, Math.max(0, v));
  function time(seconds) {
    const s = Math.max(0, Math.trunc(Number.isFinite(seconds) ? seconds : 0));
    const pad = n => String(n).padStart(2, '0');
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60);
  }

  function access(frame) {
    try { return frame?.contentDocument || null; }
    catch { return null; }
  }

  // The end of the contiguous range can advance in very small increments.
  // A progress event, a new range beyond a gap or a clock tick alone is
  // insufficient evidence that the requested frame is arriving.
  function transferMonitor(now) {
    let edge=0,received=-Infinity;
    return {
      reset(){edge=0;received=-Infinity},
      observe(position,ahead){
        if(ahead>0&&position+ahead>edge+.04){
          edge=position+ahead;
          received=now();
        }
      },
      get recent(){return now()-received<4000},
      filling(elapsedMs,seconds){
        return elapsedMs<36000&&seconds>0&&seconds<4&&this.recent;
      }
    };
  }

  // At the end of a segment a missing timestamp can strand WebKit even
  // with the next segment in memory. Require both sides of a tiny gap.
  function bufferedLanding(media,speed){
    try{
      const at=media.currentTime, ranges=media.buffered;
      for(let i=1;i<ranges.length;i++){
        const edge=ranges.end(i-1), start=ranges.start(i), end=ranges.end(i);
        if(start<=at)continue;
        if(Math.abs(edge-at)<=.04&&start>edge&&start-edge<=.2&&start-at<=.2&&
           end-start>=speed&&end<=media.duration+.1)return start+.015;
        break;
      }
    }catch{} // The underlying document can disappear during navigation.
    return null;
  }

  // Hysteresis keeps background transfers from restarting on every packet.
  function prioritizeStream(active,level,ahead,remaining,speed){
    const reserve=level==='slow'?(active?18:8):level==='fast'?(active?8:3):(active?12:4);
    return ahead+.05<Math.min(Math.max(0,remaining),reserve*speed);
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={transferMonitor,prioritizeStream};

  function playerLabel(item, format=NekoCinema.format(item)) {
    if (!item) return '';
    if(item.source==='local'&&format==='single')return uiText('Vídeo local');
    const year = NekoCinema.solo(format) && /^[12]\d{3}$/.test(String(item.year)) ? ' · ' + item.year : '';
    return (NekoCinema.part(item) || NekoCinema.title(item, format)) + year;
  }
  globalThis.nekoPlayerLabel = playerLabel;
  function loadingLabel(format, resume=false) {
    if (format === 'film') return resume ? uiText('Retomando la película…') : uiText('Cargando película…');
    if (format === 'parts') return resume ? uiText('Retomando la parte…') : uiText('Cargando parte…');
    if (format === 'series') return resume ? uiText('Retomando el episodio…') : uiText('Cargando episodio…');
    return resume ? uiText('Retomando la reproducción…') : uiText('Cargando vídeo…');
  }
  globalThis.nekoLoader = (icon, item) => {
    const loading = node('div', 'loading');
    loading.setAttribute('role', 'status');
    const format = NekoCinema.format(item);
    loading.append(icon('loading', 80), node('span', '', loadingLabel(!item?.number && format==='series' ? '' : format)));
    return loading;
  };
  const playback = {volume:globalThis.testing ? 0 : 1, muted:!!globalThis.testing, speed:1};
  globalThis.nekoPlaybackSpeed = () => playback.speed;
  const rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const reactions = new Map([
    ['heart', ['duoHeart', uiText('Corazón')]], ['laugh', ['duoLaugh', uiText('Risa')]],
    ['wow', ['duoWow', uiText('Asombro')]], ['cry', ['duoCry', uiText('Llanto')]],
    ['hug', ['duoHug', uiText('Abrazo')]], ['fire', ['duoFire', uiText('Fuego')]],
    ['kiss', ['duoKiss', uiText('Un beso')]], ['blush', ['duoBlush', uiText('Me sonrojé')]],
    ['sleepy', ['duoSleepy', uiText('Tengo sueño')]], ['nervous', ['duoNervous', uiText('¡Qué nervios!')]],
    ['cool', ['duoCool', uiText('¡Qué estilo!')]], ['dizzy', ['duoDizzy', uiText('Me mareé')]]
  ]);
  let jkLanguage='';
  // Localize track labels for display only. Native option values and detection stay unchanged.
  function trackLabel(text) {
    const label=text.trim()
      .replace(/\bJapon[eé]s\b/i,'Japonés')
      .replace(/\bEspa[nñ]ol\b/i,'Español');
    const subtitle=label.match(/^(.+?)\s+Sub(?:\.|t[ií]tulos)?\s+(?:en\s+)?Español$/i);
    return subtitle ? audioName(subtitle[1]) + uiText(' · Subtítulos en español') : audioName(label);
  }
  function audioName(label) {
    if(!globalThis.NekoLocale?.english)return label;
    if(/^(?:audio\s+)?(?:español\s+)?latino(?:americano)?$/i.test(label))return uiText('Latino');
    if(/^subt[ií]tulos$/i.test(label))return uiText('Subtítulos');
    if(/^castellano$/i.test(label))return uiText('Castellano');
    if(/^doblado$/i.test(label))return uiText('Doblado');
    if(/^subtitulado$/i.test(label))return uiText('Subtitulado');
    if(label==='Japonés'||label==='Español')return uiText(label);
    return label;
  }
  function jkTrack(option){
    const label=option?.text||'';
    if(!option||/sub[.t]/i.test(label))return 'SUB';
    if(/latino/i.test(label))return 'LAT';
    if(/doblado|dub|castellano/i.test(label))return 'DUB';
    return option.value==='1'?'SUB':null;
  }
  // The player may belong to a nested document. The message adapter
  // is not a media element and must never receive this request.
  function canRouteMedia(media){
    const Video=media?.ownerDocument?.defaultView?.HTMLVideoElement;
    if(!Video || !(media instanceof Video) || !media.isConnected || media.disableRemotePlayback ||
      media.webkitWirelessVideoPlaybackDisabled || media.hasAttribute('disableremoteplayback') ||
      media.getAttribute('x-webkit-airplay')?.toLowerCase()==='deny')return false;
    if(typeof media.webkitShowPlaybackTargetPicker!=='function' && typeof media.remote?.prompt!=='function')return false;
    // With MSE, the receiver cannot open a blob: URL on its own.
    const link=value=>/^https?:\/\//i.test(value||'');
    return link(media.currentSrc||media.src) || [...media.querySelectorAll('source[src]')].some(s=>link(s.src));
  }

  // Use the same illustrated receiver in the device picker and TV handoff.
  function receiverArt(icon){
    const screen=node('span','receiver-art');
    screen.setAttribute('aria-hidden','true');
    const glass=node('span','receiver-glass');
    glass.append(icon('mascot',38));
    screen.append(glass,node('i'),node('i'));
    return screen;
  }

  function outputPicker({api,btn,icon,player,watch,showUI}){
    const phone=globalThis.nekoPhone;
    const en=globalThis.NekoLocale?.english;
    const label=uiText(phone?'Transmitir':'Transmitir (⌘⇧T)');
    const onTV=()=>document.body.classList.contains('neko-tv');
    const trigger=btn('cast',label,'sendScreen',()=>(onTV()||api.nativeCast)?api.cast?.():open(),23);
    const triggerLabel=node('span','cast-label');
    trigger.append(triggerLabel);
    if(!phone)trigger.setAttribute('aria-keyshortcuts','Meta+Shift+T');
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.hidden=!api.cast;
    if(api.nativeCast){
      let intent;
      const warm=()=>{clearTimeout(intent);intent=setTimeout(()=>{if(trigger.isConnected)api.tvIntent?.()},170)};
      for(const event of ['pointerenter','focus'])trigger.addEventListener(event,warm);
      for(const event of ['pointerleave','blur'])trigger.addEventListener(event,()=>clearTimeout(intent));
    }
    const box=node('dialog','outputs');
    box.id='np-output-options';
    box.setAttribute('aria-label',uiText('Transmitir'));
    trigger.setAttribute('aria-controls',box.id);
    trigger.setAttribute('aria-expanded','false');
    const header=node('div','output-header');
    const heading=node('strong','',uiText('Transmitir'));
    header.append(receiverArt(icon),heading,btn('output-close',uiText('Cerrar destinos'),'close',()=>close(),18));
    const makeOption=(cls,title,glyph,action,hint)=>{
      const option=btn(cls,title,glyph,action,26);
      const description=node('span','output-copy');
      description.append(node('strong','',title),node('small','',hint));
      option.removeAttribute('aria-label');
      option.removeAttribute('title');
      option.append(description);
      return option;
    };
    const send=makeOption('airplay','AirPlay','airScreen',choose,uiText('Elegir un dispositivo compatible'));
    const destination=send.querySelector('small');
    const handset=globalThis.nekoTablet?'iPad':'iPhone';
    destination.setAttribute('role','status');
    const native=makeOption('outputs-more',uiText('Más pantallas'),phone?'volume':'platforms',()=>{
      close();
      api.cast?.();
    },uiText('Abrir las opciones de Neko'));
    send.append(icon('right',14));
    native.append(icon('right',14));
    box.append(header,send,native);
    player.append(box);
    let media=null, active=false, compatible=false, availability=null,attempt=0;

    function updateStatus(){
      box.dataset.route=active?'active':availability==='available'?'ready':'idle';
      destination.textContent=active?(globalThis.nekoPhone?uiText('Elige este iPhone para volver').replace('iPhone',handset):uiText('Elige este Mac para volver')):
        availability==='available'?uiText('Hay receptores disponibles'):
        availability==='not-available'?(en?'No TVs found. Check Wi-Fi.':'No se detecta una TV. Revisa el wifi.'):uiText('Elegir un dispositivo compatible');
      send.querySelector('strong').textContent=active?uiText('AirPlay en uso'):'AirPlay';
    }
    function updateLabel(){
      const remote=onTV();
      triggerLabel.textContent=remote?(en?'Remote':'Mando'):active?'AirPlay':uiText('Transmitir');
      trigger.title=remote?uiText('Mando de reproducción (⌘⇧T)'):active?
        (phone?(en?'Change AirPlay destination':'Cambiar destino de AirPlay'):uiText('Cambiar destino de AirPlay (⌘⇧T)')):label;
      trigger.setAttribute('aria-label',trigger.title);
    }
    updateLabel();
    watch(window,'neko-full',updateLabel);
    function check(){
      const value=media?.webkitCurrentPlaybackTargetIsWireless===true || media?.remote?.state==='connected';
      const supported=value || (player.dataset.mode==='media' && !!canRouteMedia(media));
      if(active===value && supported===compatible)return;
      const routeChanged=active!==value;
      active=value;
      compatible=supported;
      player.classList.toggle('np-air-output',active);
      updateLabel();
      updateStatus();
      api.airplay?.(active,compatible);
      if(routeChanged||!compatible)close();
    }
    function availabilityChanged(event){
      availability=event.availability;
      updateStatus();
    }
    function bind(element,signal){
      if(!api.cast || !element?.ownerDocument)return;
      media=element;
      for(const type of ['webkitcurrentplaybacktargetiswirelesschanged','loadedmetadata','emptied','canplay'])media.addEventListener(type,check,{signal});
      media.remote?.addEventListener('connect',check,{signal});
      media.remote?.addEventListener('disconnect',check,{signal});
      check();
    }
    function release(){
      close();
      media=null;
      availability=null;
      check();
    }
    function close(){
      if(!box.open)return;
      attempt++;
      send.removeAttribute('aria-busy');
      media?.removeEventListener('webkitplaybacktargetavailabilitychanged',availabilityChanged);
      box.close();
      trigger.setAttribute('aria-expanded','false');
      trigger.focus({preventScroll:true});
      showUI();
    }
    function open(){
      if(!api.cast)return;
      check();
      if(box.open){close();return}
      if(!media || !compatible){api.cast();return}
      availability=null;
      updateStatus();
      box.showModal();
      trigger.setAttribute('aria-expanded','true');
      send.focus({preventScroll:true});
      media.addEventListener('webkitplaybacktargetavailabilitychanged',availabilityChanged);
      showUI();
    }
    function choose(){
      const current=media;
      if(!box.open || !current || send.hasAttribute('aria-busy'))return;
      if(!active && !canRouteMedia(current)){close();api.cast?.();return}
      const ticket=++attempt;
      updateStatus();
      const rejected=error=>{
        if(ticket!==attempt || media!==current || !box.open)return;
        send.removeAttribute('aria-busy');
        if(['NotAllowedError','AbortError'].includes(error?.name)){close();return}
        box.dataset.route='error';
        destination.textContent=phone?(en?'Couldn’t connect. Try '+handset+' output.':'No se pudo conectar. Prueba Salida del '+handset+'.'):
          uiText('No se pudo conectar. Prueba Más pantallas.');
      };
      // Send the request during the same user gesture.
      try{
        if(typeof current.webkitShowPlaybackTargetPicker==='function'){
          current.webkitShowPlaybackTargetPicker();
        }else{
          send.setAttribute('aria-busy','true');
          current.remote.prompt().then(()=>{if(ticket===attempt&&media===current)close()},rejected);
        }
      }catch(error){rejected(error)}
    }
    watch(box,'cancel',e=>{e.preventDefault();close()});
    watch(box,'click',e=>{
      if(e.target!==box)return;
      const r=box.getBoundingClientRect();
      if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)close();
    });
    return {trigger,bind,check,open,close,release,get opened(){return box.open},get active(){return active}};
  }

  globalThis.mountPlayer = (host, item, api) => {
    const lifecycle = new AbortController();
    const listeners = {signal: lifecycle.signal};
    const watch = (el, event, fn) => el.addEventListener(event, fn, listeners);
    const icon = (name, size = 26) => api.icon(name, size);
    const format = NekoCinema.format(item);
    const standalone = NekoCinema.solo(format);
    const parts = format === 'parts';
    const previousLabel = parts ? uiText('Parte anterior') : uiText('Episodio anterior');
    const nextLabel = parts ? uiText('Siguiente parte') : uiText('Siguiente episodio');
    const label = playerLabel(item, format);
    const offline=item.source==='local'||api.offlineURL!=null;
    const saveLabel=offline?uiText('Abrir descargas'):uiText('Descargar para ver sin conexión');
    const staged=offline?null:api.transport;
    const limits=offline?null:NekoStandby.bounds(item,api.owner);
    const gateFor=media=>media?.ownerDocument?.defaultView?.NekoFrameGate;
    const wrong=media=>!offline&&(NekoStandby.wrong(media,limits)||
      media&&media===video&&gateFor(media)?.allowed(media)===false);
    let invalid=false,changingFrom=null;
    const rejectedMedia=new WeakSet();
    if(staged)NekoStandby.display(staged);
    const player = staged?.stage||node('section', 'player');
    player.dataset.format = format;
    player.tabIndex = -1;
    player.setAttribute('aria-label',offline?uiText('Reproductor sin conexión'):uiText('Reproductor'));
    const frame = staged?.frame||node(offline?'video':'iframe', 'episode');
    // The iframe is a decoder, never a surface for links or provider controls.
    frame.inert = !offline;
    delete frame.dataset.verified;
    if(!offline)frame.allow = 'autoplay; fullscreen; picture-in-picture';
    frame.tabIndex = -1;
    const poster = node('img', 'poster');
    poster.alt = '';
    if(!offline)try {
      const src = new URL(api.art || item.image || item.poster);
      if (!['hl','ht'].includes(item.source) && src.protocol==='https:' && ['jkanime.net','cdn.jkdesa.com','cdn.animeav1.com','tioanime.com'].includes(src.hostname)) poster.src=src.href;
    } catch {}
    watch(poster, 'error', () => poster.remove());

    let disposed = false, video = null, mediaEvents = null, mediaCSS = null;
    let stream = null, mode = '', started = false, paused = true, waiting = false;
    let episode = null, previousDocument = null, opened = false;
    let {volume, muted, speed} = playback;
    let stallTimer;
    let resume = Math.max(0, Number(api.resume(item)) || 0), checkpoint=resume;
    let dragging = false, lastProgress = -1, lastReport = 0;
    let idleTimer = 0, flashTimer = 0, probeTimer = 0, waitTimer = 0, retryTimer = 0;
    let cancelled=false,notifying=false;
    const notice=nekoAdvance({player,icon,next:()=>item.next,parts,cancel:cancelAdvance});
    let optionsKey = '', deadline = 0, isFull = false;
    const duration = () => Number.isFinite(video?.duration) && video.duration > 0 ? video.duration : 0;

    const mini=()=>document.body.classList.contains('mini');
    const together=()=>document.body.classList.contains('neko-duo');
    let lastPulse=null, bufferingMedia=false, protectedStream, holdUntil=0, holdTimer, refillPoint=null;
    let reminder;
    let lastPhoneAlign=-Infinity;
    let slowSeekTimer=0, rateTimer=0, initialSync=null, pausedTarget=null, settleUntil=0;
    // Clock corrections are temporary. Never persist a fraction as the user's
    // chosen speed, send it as a control, or carry it across media changes.
    function normalRate(){
      if(!rateTimer)return;
      clearTimeout(rateTimer);
      rateTimer=0;
      if(video&&video.playbackRate!==speed)video.playbackRate=speed;
    }
    function alignClock(target,stop,force){
      pausedTarget=null;
      // On iOS a seek at HAVE_METADATA can leave currentTime pinned to the
      // target even as frames advance. Wait for the first playable sample.
      if(!started&&video.readyState<2&&!video.seeking){
        initialSync={target,stop,force:true};
        return;
      }
      initialSync=null;
      const delta=target-video.currentTime;
      const offset=Math.abs(delta);
      if(stop||force||offset>=1.15){
        normalRate();
        // An echoed seek can otherwise restart the same range request while
        // WebKit is still decoding the first frame at the requested position.
        if(offset>.075&&(!video.seeking||force&&offset>.35)){
          // A new timeline invalidates the correction cooldown for the old one.
          lastPhoneAlign=-Infinity;
          seek(target);
          if(!stop&&offset>=1.15)settleUntil=performance.now()+2500;
        }
        else if(stop&&video.seeking&&offset>.075)pausedTarget=target;
        return;
      }
      // Changing the audio rate can stall iOS playback long enough to
      // amplify small clock errors. Keep 1x and align within a loaded
      // range. Budget at most half the observed lag for decoder wake-up,
      // bounded by the deadband, and never overshoot the end of the buffer.
      const phone=globalThis.nekoPhone&&speed===1&&!externalSource;
      const now=performance.now();
      const catchUp=phone&&offset>.2&&now-lastPhoneAlign>2500;
      const lead=catchUp&&delta>0?Math.min(.2,delta/2):0;
      if((catchUp||!phone&&offset>.4&&now<settleUntil)&&!video.paused&&!video.seeking&&
         !bufferingMedia&&video.readyState>=3&&
         metrics.ahead(video,Math.min(video.currentTime,target))>=offset+lead+.2*speed){
        normalRate();
        if(phone)lastPhoneAlign=now;
        seek(target+lead);
        return;
      }
      if(phone){normalRate();return}
      // Switching out of 1x can itself stall WebKit's audio pipeline. Use a
      // wider entry threshold than the exit threshold to avoid repeated ramps.
      if(video.paused||video.seeking||bufferingMedia||video.readyState<3||offset<(rateTimer ? .075 : .2)){
        normalRate();
        return;
      }
      const adjusted=Math.max(.5,Math.min(2,speed*(delta>0?1.05:.95)));
      if(video.playbackRate!==adjusted)video.playbackRate=adjusted;
      clearTimeout(rateTimer);
      rateTimer=setTimeout(normalRate,Math.min(1800,1000*offset/(speed*.05)));
    }
    function monitorSeek(media){
      clearTimeout(slowSeekTimer);
      if(!together()||media.paused||!media.seeking)return;
      slowSeekTimer=setTimeout(()=>{
        if(!disposed&&media===video&&mode==='media'&&together()&&!media.paused&&media.seeking)
          setWaiting(true,true);
      },240);
    }
    function pulse(immediate=false){
      if(disposed||tvSession?.held||!mode||(!api.pulse&&!api.protectStream&&!reminder))return;
      const now=performance.now(),total=duration();
      const stopped=mode==='ended'||mode==='error'||!video||!!(video.paused||video.ended);
      const seconds=Number.isFinite(video?.currentTime)?video.currentTime:resume;
      const stalled=mode==='media'&&!stopped&&bufferingMedia;
      const seeking=!!video?.seeking,readyState=Number(video?.readyState)||0;
      const ahead=video?metrics.ahead(video):0;
      if(rateTimer&&(stopped||seeking||stalled||!together()))normalRate();
      // A room pauses its participants to refill. Give playback priority
      // during that pause, but release it on a deliberate long pause.
      const holding=mode==='media'&&stopped&&video&&!video.ended&&together();
      if(holding&&!holdUntil){
        holdUntil=now+18000;
        holdTimer=setTimeout(()=>pulse(),18050);
      }else if(!holding&&holdUntil){
        clearTimeout(holdTimer);
        holdUntil=0;
      }
      const protectStream=!offline&&(mode==='loading'||mode==='media'&&(!stopped||holding&&now<holdUntil)&&
        (stalled||seeking||readyState<3||prioritizeStream(protectedStream,attempt.delivery?.level,ahead,total-seconds,speed)));
      if(protectedStream!==protectStream){
        protectedStream=protectStream;
        api.protectStream?.(protectStream);
      }
      if(!api.pulse&&!reminder)return;
      // The final progress event can land within the heartbeat interval.
      // Deliver a transition across the room's playable threshold immediately.
      const reserve=Math.min(.8*speed,Math.max(0,total-seconds));
      const inRoom=mode==='media'&&together();
      const refilled=inRoom&&lastPulse&&lastPulse.ahead+.05<reserve&&ahead+.05>=reserve;
      // WebKit can advance frames before it publishes the new TimeRanges.
      // Match DuoRoom's motion check instead of waiting a full heartbeat.
      if(!inRoom||stopped||stalled||seeking||ahead+.05>=reserve)refillPoint=null;
      else if(lastPulse?.seeking||lastPulse?.waiting)refillPoint=seconds;
      else if(refillPoint!==null&&seconds-refillPoint>.2){
        refillPoint=null;
        immediate=true;
      }
      if(!immediate&&!refilled&&lastPulse&&now-lastPulse.at<1000&&lastPulse.mode===mode&&lastPulse.paused===stopped&&
        lastPulse.speed===speed&&lastPulse.duration===total&&lastPulse.waiting===stalled&&
        lastPulse.seeking===seeking&&lastPulse.readyState===readyState)return;
      const state={mode,paused:stopped,speed,duration:total,seconds,waiting:stalled,seeking,readyState,ahead};
      lastPulse={at:now,...state};
      globalThis.NekoMikaWatch?.pulse(api.owner||item,state);
      reminder?.refresh();
      api.pulse?.(state);
    }
    const externalSource=!offline&&['hl','av','tio','ht'].includes(item.source);
    const languageKey=offline?'local':externalSource?item.source:'jk';
    const router=globalThis.nekoRoutes, metrics=globalThis.NekoRouting;
    const prefetch=offline?null:metrics.prefetchGuard();
    const visited=new Set(), frameByDocument=new WeakMap();
    let linkedFrames=new WeakSet(), streamEvents=new AbortController();
    // Avoid charging the server for overlapping device outages and WebKit suspension.
    const disconnected=()=>!offline&&navigator.onLine===false;
    let suspendedAt=null, suspendedTime=0;
    function updateClock(){
      if(document.hidden||disconnected())suspendedAt??=performance.now();
      else if(suspendedAt!==null){
        suspendedTime+=performance.now()-suspendedAt;
        suspendedAt=null;
      }
    }
    updateClock();
    const activeTime=()=>(suspendedAt??performance.now())-suspendedTime;
    const transfer=transferMonitor(activeTime);
    let attempt=metrics.attempt(activeTime), currentKey='', completed=false, prepared=!!staged;
    let switching=0, ranked=false, metadataDoc=null, lastPaint=-Infinity;
    let languageReady=false, selectingKey='', stalledSince=0, settingsTrigger=null;
    let deferredError=false, retryOnline=false, keepPaused=api.startPaused===true, delegating=false;
    const seconds=n=>decimal(n.toFixed(1))+' s';
    player.dataset.source=languageKey;
    const variants=[];
    if(externalSource){
      for (const [lang, entries] of Object.entries(item.embeds||{})) {
        const unique=metrics.entries(item.source,lang,entries);
        if(unique.length)variants.push({lang,entries:unique});
      }
      frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
      frame.referrerPolicy='strict-origin-when-cross-origin';
    }
    const requested=offline?'':item.preferredLanguage||router.trackFor(item.source);
    let variant=Math.max(0,variants.findIndex(row=>row.lang===requested));
    let selectedServer=0, origin='', generation='', adapter=null, embedded=false, screening=false;
    const sendControl=(type,value,extra)=>{
      if(!disposed && origin)frame.contentWindow?.postMessage({channel:'neko/control',token:generation,type,value,
        ...(type==='hello'?limits:extra)},origin);
    };
    // Only the native Mac picker can request a source in the isolated client world.
    // A reply belongs to a specific frame generation, element and player lifetime.
    let tvRequest=null,tvSession=null;
    function startupDuration(){
      const owner=api.owner||item;
      const minutes=Catalog.runtimeMinutes?.(owner.runtime)||Catalog.runtimeMinutes?.(owner.duration);
      if(minutes)return minutes*60;
      return Number.isFinite(owner.duration)&&owner.duration>=60&&owner.duration<=36000?owner.duration:0;
    }
    function finishTV(candidate){
      const req=tvRequest;
      if(!req)return;
      if(candidate&&!['direct','library'].includes(candidate.reason)&&!req.search&&api.tvLinks&&!offline){
        const track=externalSource?variants[variant]?.lang:jkTrack(available().language?.selectedOptions[0]);
        const expected=req.early||duration();
        const {signal}=req.search=new AbortController();
        clearTimeout(req.timer);
        req.timer=setTimeout(()=>{if(req===tvRequest)finishTV(null)},28500);
        (async()=>{
          const exclude=externalSource&&!req.early?variants[variant]?.entries[selectedServer]?.url:null;
          const links=await api.tvLinks(track,signal,exclude);
          return NekoStandby.tvEdition(links,expected,signal);
        })().catch(()=>null).then(copy=>{if(req===tvRequest)finishTV(copy)});
        return;
      }
      tvRequest=null;
      req.search?.abort();
      clearTimeout(req.timer);
      if(together()&&candidate?.expected&&duration()&&Math.abs(candidate.expected-duration())>3){
        req.resolve(null);
        return;
      }
      if(req.early&&!disposed&&!delegating&&!output.active&&candidate?.reason==='direct'&&
         req.generation===generation&&!invalid&&candidate.expected>checkpoint){
        tvSession={id:req.id,early:true,total:candidate.expected,held:false};
        req.resolve({...candidate,seconds:Math.floor(checkpoint)});
        return;
      }
      if(disposed||delegating||invalid||mode!=='media'||!video||video!==req.element||
         generation!==req.generation||!duration()||wrong(video)||
         !['direct','library'].includes(candidate?.reason)){
        req.resolve(null);
        return;
      }
      tvSession={id:req.id,element:video,generation,total:candidate.expected||duration(),held:false};
      req.resolve({url:candidate.url||'',reason:candidate.reason,expected:candidate.expected||duration(),seconds:Math.floor(video.currentTime)});
    }
    function tvControl(action,id,at){
      if(action==='release'&&tvRequest?.id===id){finishTV(null);return true}
      if(action==='warm'&&(globalThis.nekoLimitPrefetch||!NekoRouting.canPrefetch()||mode!=='media'))return null;
      if(action==='source'||action==='warm'){
        const early=!offline&&api.tvLinks&&!invalid&&['loading','error'].includes(mode)?startupDuration():0;
        if(tvRequest||tvSession?.held||disposed||delegating||(!early&&(mode!=='media'||!video))||output.active)return null;
        return new Promise(resolve=>{
          const nonce=crypto.randomUUID();
          tvRequest={id,nonce,resolve,generation,element:video,early,timer:setTimeout(()=>finishTV(null),2800)};
          if(early)return finishTV({reason:'waiting'});
          if(offline)return finishTV({reason:'library'});
          if(externalSource){
            if(!origin||adapter!==video)return finishTV(null);
            sendControl('tvSource',nonce);
          }else{
            const reader=video.ownerDocument?.defaultView?.nekoSaveCandidate||globalThis.nekoSaveCandidate;
            finishTV(reader?.current(video,true));
          }
        });
      }
      if(action==='catalog'&&tvSession?.held&&tvSession.id===id){api.back();return true}
      if(action==='browse'){
        if(!tvSession?.held||disposed)return false;
        const detached=tvSession;
        let total=detached.total,proposed=null,closed=false;
        const language=externalSource?variants[variant]?.lang:jkTrack(available().language?.selectedOptions[0]);
        tvSession=null;
        // The element can be disposed. Only this profile's progress and resume
        // callbacks remain addressable, with the native session identifier.
        const detachedControl=(command,key,seconds)=>{
          if(closed||key!==detached.id)return null;
          if(command==='next'||command==='previous'){
            return api.tvChapter?.(command,language,total).then(result=>{proposed=result;return result})??null;
          }
          if(command==='cancelChapter'){api.cancelTVSearch?.();proposed=null;return true}
          if(command==='commit'){
            if(!proposed||!api.tvCommit?.())return false;
            total=proposed.expected;proposed=null;return true;
          }
          if(!['sync','release','resume'].includes(command))return null;
          if(Number.isFinite(seconds)&&seconds>=0){
            if(api.tvProgress)api.tvProgress(Math.min(seconds,total),total);
            else api.progress(item,Math.min(seconds,total),total);
          }
          if(command!=='sync'){
            closed=true;
            if(globalThis.nekoTVControl===detachedControl)delete globalThis.nekoTVControl;
            api.cancelTVSearch?.();
            api.tvRelease?.(key,command==='resume');
            api.tvDone?.(command==='resume',seconds);
          }
          return true;
        };
        globalThis.nekoTVControl=detachedControl;
        return true;
      }
      if(tvSession?.id!==id)return null;
      const session=tvSession;
      if(action==='hold'&&session.held)return null;
      if(action==='hold'){
        if(!session.early&&(disposed||delegating||invalid||mode!=='media'||!video||video!==session.element||generation!==session.generation||!duration()))return null;
        if(together()&&!session.early&&Math.abs(session.total-duration())>3)return null;
        api.tvAttach?.(id);
      }
      if(action==='release'||action==='resume'){
        tvSession=null;
        if(session.held)api.tvRelease?.(id,action==='resume');
        setHandoff(false);
      }
      if(session.early&&!disposed&&!delegating&&!output.active){
        if(action==='hold'){
          session.wasPlaying=!!video&&!video.paused;
          session.held=true;
          setHandoff(true);
          setPaused(true);
          return Math.floor(checkpoint);
        }
        if(action==='sync'&&session.held&&Number.isFinite(at)&&at>=0){
          api.progress(item,Math.min(at,session.total),session.total);
          // The remote started first. Close the waiting screen once the TV confirms playback.
          api.back();
          return true;
        }
        if(session.held&&(action==='resume'||session.wasPlaying))setPaused(false);
        return true;
      }
      if(disposed||delegating||invalid||mode!=='media'||!video||video!==session.element||
         generation!==session.generation||!duration())return null;
      if(action==='hold'){
        session.wasPlaying=!video.paused;
        session.held=true;
        setHandoff(true);
        setPaused(true);
        return Math.max(0,Math.floor(video.currentTime));
      }
      if(!session.held)return null;
      if(action==='sync'&&Number.isFinite(at)&&at>=0&&at<=duration()+1){
        confirmHandoff();
        checkpoint=lastProgress=Math.min(at,duration());
        api.progress(item,checkpoint,duration());
      }
      if(action==='release'||action==='resume'){
        if(Number.isFinite(at)&&at>=0){
          seek(Math.min(at,duration()));
          api.progress(item,Math.min(at,duration()),duration());
        }
        if((at===-1&&session.wasPlaying)||action==='resume')setPaused(false);
      }
      return true;
    }
    if(api.nativeCast)globalThis.nekoTVControl=tvControl;
    let pendingDownload=null;
    function cancelDownload(){
      clearTimeout(pendingDownload?.timer);
      pendingDownload=null;
    }
    function deliverDownload(candidate,automatic){
      if(candidate.reason==='direct'){
        const expectedSeconds=duration();
        if(!expectedSeconds||invalid||wrong(video)){
          if(!automatic)api.download({url:'',reason:'waiting',height:0});
          return;
        }
        candidate={...candidate,expectedSeconds};
      }
      api.download(automatic?{...candidate,automatic:true}:candidate);
    }
    function download(automatic=false){
      automatic=automatic===true;
      if(disposed||delegating||pendingDownload||!api.download)return;
      if(opened&&!automatic)openSettings(false,true);
      if(disposed||delegating)return;
      const notify=reason=>!automatic&&api.download({url:'',reason,height:0});
      if(offline)return notify('library');
      if(invalid||wrong(video))return notify('waiting');
      if(mode!=='media'||!video)return notify('waiting');
      if(externalSource){
        if(!origin||!generation||adapter!==video)return notify('proxy');
        const nonce=crypto.randomUUID();
        const timer=setTimeout(()=>{
          cancelDownload();
          if(!disposed&&!delegating)notify('proxy');
        },1800);
        pendingDownload={nonce,timer,generation,automatic};
        sendControl('download',nonce);
        return;
      }
      const reader=video.ownerDocument?.defaultView?.nekoSaveCandidate||globalThis.nekoSaveCandidate;
      if(!reader)return notify('proxy');
      deliverDownload(reader.current(video),automatic);
    }
    function remoteLoad() {
      const entry=variants[variant]?.entries[selectedServer];
      if (!entry) {failed();return}
      embedded=screening=false;
      adapter=null;
      origin=new URL(entry.url).origin;
      generation=crypto.randomUUID();
      delete player.dataset.connected;
      frame.src=entry.url;
    }
    // The viewer reports timing only. Never treat a gap in the
    // download as playable or request the file URL.
    function proxy(snapshot){
      const instance=new EventTarget();
      const local={...snapshot};
      let ranges=[],seekId=0;
      const write=(key,value)=>{
        local[key]=value;
        if(key==='currentTime'){
          instance.seeking=true;
          sendControl(key,value,{seekId:++seekId});
        }else sendControl(key,value);
      };
      for (const field of ['volume','muted','currentTime','playbackRate']) {
        Object.defineProperty(instance,field,{get:()=>local[field],set:v=>write(field,v)});
      }
      Object.assign(instance,{
        play(){sendControl('play')},pause(){sendControl('pause')},
        getVideoPlaybackQuality:()=>({droppedVideoFrames:local.dropped,totalVideoFrames:local.frames}),
        buffered:{get length(){return ranges.length},start:i=>ranges[i][0],end:i=>ranges[i][1]},
        receive(state){
          if(state.seekId!==undefined&&state.seekId!==seekId)return;
          for(const key of ['duration','paused','ended','seeking','readyState','videoHeight','videoWidth']) instance[key]=state[key];
          for(const key of ['volume','muted','currentTime','frames','dropped'])local[key]=state[key];
          const spans=Array.isArray(state.ranges)?state.ranges.slice(0,12):[[state.currentTime,state.buffered]];
          const next=[];
          for(const span of spans){
            if(!Array.isArray(span))continue;
            const [a,b]=span;
            if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||a>=b||b>state.duration+.5||a<(next.at(-1)?.[1]||0))continue;
            next.push([a,Math.min(b,state.duration)]);
          }
          if(next.length||!state.seeking)ranges=next;
          instance.dispatchEvent(new Event(state.type));
        }
      });
      instance.receive(snapshot);
      return instance;
    }
    if(externalSource){
      watch(window,'message',e=>{
        const info=e.data;
        if(disposed || delegating || !generation || e.source!==frame.contentWindow || e.origin!==origin ||
           info?.channel!=='neko/video')return;
        if(info.type==='ready'){
          if(!player.dataset.connected&&mode==='loading')sendControl('hello');
          return;
        }
        if(info.token!==generation)return;
        if(info.type==='tvSource'){
          if(tvRequest&&tvRequest.generation===generation&&info.nonce===tvRequest.nonce&&adapter===video)
            finishTV(globalThis.nekoSaveCandidate.checked(info,true));
          return;
        }
        if(info.type==='download'){
          if(!pendingDownload||pendingDownload.generation!==generation||info.nonce!==pendingDownload.nonce||
             !video||adapter!==video||mode!=='media')return;
          const {automatic}=pendingDownload;
          cancelDownload();
          deliverDownload(globalThis.nekoSaveCandidate.checked(info),automatic);
          return;
        }
        if(info.type==='connected'){
          player.dataset.connected='yes';
          return;
        }
        if(info.type==='error'){if(info.reason==='mismatch')rejectMovie();else failed();return}
        if(!['screened','play','pause','playing','timeupdate','progress','canplay','loadedmetadata','durationchange','waiting','seeking','seeked','volumechange','ended'].includes(info.type))return;
        if(![info.duration,info.currentTime,info.volume,info.readyState,info.buffered].every(Number.isFinite) ||
          info.duration<=0||info.currentTime<0||info.currentTime>info.duration+1)return;
        if(mode==='error'||mode==='ended'||invalid)return;
        if(wrong(info)){rejectMovie();return}
        if(info.duration<limits.minDuration||info.duration>limits.maxDuration)return;
        if(!adapter){
          if(info.ended||info.readyState<1)return;
          // Do not reveal the embed on load, a connection or even its first
          // playing event. Wait for the isolated viewer to confirm the skin
          // and the exact media grant for this frame generation.
          if(!screening){
            if(info.type==='screened')return;
            screening=true;
            sendControl('skin',mediaStyle);
            return;
          }
          if(info.type!=='screened')return;
          adapter=proxy(info);
          bind(adapter);
          player.focus({preventScroll:true});
        } else if(video===adapter)adapter.receive(info);
      });
    }

    function btn(cls, label, glyph, action, size = 26) {
      const b = node('button', cls);
      b.classList.add('np-button');
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.title = label;
      if (glyph) b.append(icon(glyph, size));
      watch(b, 'click', action);
      return b;
    }

    function changeIcon(button, name, label, size = 26) {
      if (button.title === label) return;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.replaceChildren(icon(name, size));
    }

    function slider(cls, label, max, step) {
      const input = node('input', cls);
      input.type = 'range';
      input.min = 0;
      input.max = max;
      input.step = step;
      input.value = 0;
      input.setAttribute('aria-label', label);
      return input;
    }

    function playEpisode(number) {
      if (standalone || !number || String(number)===String(item.number) || disposed) return;
      stopAdvance();
      const {prev,next,embeds,episodeId,preferredLanguage,...series}=item;
      api.play({ ...series, number });
    }

    const shade = node('div', 'shade');
    const top = node('div', 'top');
    const goBack = btn('back', uiText('Volver'), 'back', () => api.back(), 23);
    const title = node('div', 'title');
    title.append(node('span', '', label), node('strong', '', item.title));
    const detailsLabel = offline ? uiText('Descargas') : standalone ? uiText('Ficha') : parts ? uiText('Partes') : uiText('Episodios');
    const openDetails=offline?(api.download?download:()=>api.back()):()=>api.details(item);
    const detailsAction = offline ? uiText('Abrir descargas') : standalone ? uiText('Ver ficha') :
      parts ? uiText('Ver partes') : uiText('Ver episodios');
    const details = btn('details', detailsAction,
      offline?'download':standalone || parts ? 'cinema' : 'episodes',openDetails,20);
    details.append(node('span', '', detailsLabel));
    const gear = btn('settings', uiText('Ajustes de reproducción'), 'gear', () => openSettings(!opened,true,gear), 22);
    top.append(goBack, title);
    if(externalSource && !standalone){
      if (item.prev)top.append(btn('outside-prev',previousLabel,'prev',()=>playEpisode(item.prev),19));
      if (item.next)top.append(btn('outside-next',nextLabel,'next',()=>playEpisode(item.next),19));
    }
    const quality=btn('quality',uiText('Calidad y conexión (I)'),offline?'check':'signal',()=>openSettings(!opened,true,quality),18);
    const qualityText=node('span','','Auto');
    quality.append(qualityText);
    const output=outputPicker({api,btn,icon,player,watch,showUI});
    top.append(quality);
    if(!offline&&api.download){
      const save=btn('save',saveLabel,'download',download,22);
      if(!globalThis.nekoPhone)save.append(node('span','wide-label',uiText('Descargar')));
      top.append(save);
    }
    top.append(details,output.trigger,gear);
    if(externalSource){
      top.append(btn('outside-full',uiText('Pantalla completa'),'fullscreen',fullscreen,22));
    }

    const miniLabel=uiText('Ventana miniatura (⌘⇧M)');
    const toggleMini=()=>api.mini?.();
    const openMini=btn('mini',miniLabel,'miniVideo',toggleMini,24);
    const outsideMini=btn('outside-mini',miniLabel,'miniVideo',toggleMini,22);
    for(const entry of [openMini,outsideMini]){
      entry.hidden=!api.mini;
      entry.setAttribute('aria-keyshortcuts','Meta+Shift+M');
    }
    function duoButton(cls,size) {
      const entry=btn(cls,uiText('Ver juntos (⌘⇧J)'),'duo',()=>api.duo?.(),size);
      entry.hidden=!api.duo;
      if(!globalThis.nekoPhone&&cls==='duo')entry.append(node('span','wide-label',uiText('Ver juntos')));
      entry.setAttribute('aria-keyshortcuts','Meta+Shift+J');
      return entry;
    }
    top.append(duoButton('outside-duo',23), outsideMini);

    const bottom = node('div', 'bottom');
    const track = node('div', 'track');
    const progress = slider('progress', uiText('Posición del vídeo'), 1, 0.1);
    const preview = node('span', 'preview');
    const destination = node('strong');
    const distance = node('small');
    preview.setAttribute('aria-hidden', 'true');
    preview.append(destination, distance);
    let dragOrigin = 0;
    const clock = node('span', 'time', '0:00');
    const endTime = node('span', 'duration', ' / 0:00');
    const controls = node('div', 'controls');
    const toggle = btn('play', uiText('Reproducir (espacio)'), 'play', togglePlay, 22);
    const rewind = btn('rewind', uiText('Retroceder 10 segundos (J)'), 'back10', () => skip(-10), 29);
    const fast = btn('forward', uiText('Avanzar 10 segundos (L)'), 'forward10', () => skip(10), 29);
    const audio = node('div', 'audio');
    const silence = btn('mute', uiText('Silenciar (M)'), 'volume', toggleMute, 23);
    const level = slider('volume', uiText('Volumen'), 1, 0.01);
    const prev = standalone ? null : btn('prev', previousLabel + ' (P)', 'prev', () => playEpisode(item.prev), 22);
    const next = standalone ? null : btn('next', nextLabel + ' (N)', 'next', () => playEpisode(item.next), 19);
    next?.prepend(node('span', '', uiText('Siguiente')));
    const rate = btn('rate', uiText('Velocidad de reproducción'), 'speed', () => openSettings(true,true,rate),19);
    const rateLabel = node('span');
    rate.append(rateLabel);
    function showRate() {
      const label=speedLabel(speed);
      rateLabel.textContent=label;
      rate.classList.toggle('np-modified',speed!==1);
      rate.title=uiText('Velocidad de reproducción · ')+label;
      rate.setAttribute('aria-label', rate.title);
    }
    showRate();
    const full = btn('fullscreen', uiText('Pantalla completa (F)'), 'fullscreen', fullscreen);
    audio.append(silence, level);
    track.append(progress, preview);
    controls.append(toggle, rewind, fast, audio, clock, endTime, node('div', 'spacer'));
    const estimate = standalone ? node('span','estimate') : null;
    const ending = standalone ? node('span','') : null;
    if (standalone) {
      estimate.hidden = true;
      estimate.append(icon('clock',17),ending);
      controls.append(estimate);
    } else controls.append(prev,next);
    function updateChapter(){
      if (!standalone) {
        prev.hidden=!item.prev;
        next.hidden=!item.next;
        const following = next.querySelector('span');
        following.textContent = parts ? uiText('Parte') : uiText('Episodio');
        if (item.next) {
          following.append(node('b','target',String(item.next)));
          next.setAttribute('aria-label',nextLabel+' · '+item.next+' (N)');
        }
      }
      title.lastChild.textContent=item.title;
      title.lastChild.title=item.title;
      frame.title=[item.title,label].filter(Boolean).join(' · ');
    }
    updateChapter();
    controls.append(rate, duoButton('duo',26), openMini, full);
    bottom.append(track, controls);

    const center = node('div', 'center');
    const bigPlay = btn('big', uiText('Reproducir'), 'play', togglePlay, 32);
    const loading = host.querySelector('.np-intro .np-loading') || nekoLoader(icon, item);
    const loadText=loading.querySelector('span');
    const buffering = node('div', 'buffering');
    buffering.setAttribute('role', 'status');
    buffering.setAttribute('aria-label', uiText('Cargando vídeo'));
    const stalledText=node('span','interruption',uiText('Recuperando la reproducción…'));
    stalledText.hidden=true;
    buffering.append(icon('loading',48),stalledText);
    const message = node('div', 'message');
    message.setAttribute('aria-live', 'polite');
    const flashBox = node('div', 'flash');
    const panel = node('section', 'panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-label', uiText('Ajustes de reproducción'));
    panel.hidden = true;
    panel.id='np-playback-options';
    for (const trigger of [gear,quality,rate]){
      trigger.setAttribute('aria-haspopup','dialog');
      trigger.setAttribute('aria-controls',panel.id);
      trigger.setAttribute('aria-expanded','false');
    }
    const panelHead = node('div', 'panel-head');
    const closePanel = btn('close', uiText('Cerrar ajustes'), 'close', () => openSettings(false, true), 20);
    const panelTitle=node('strong', '', uiText('Reproducción'));
    panelTitle.prepend(icon('filter',21));
    panelHead.append(panelTitle, closePanel);
    const options = node('div', 'options');
    const health=node('div','health');
    const gauge=(name,label)=>{
      const box=node('div','stat');
      const value=node('strong','','—');
      box.append(icon(name,16),node('small','',label),value);
      health.append(box);
      return value;
    };
    const resolution=gauge('quality',uiText('Resolución'));
    const latency=gauge('clock',uiText('Arranque'));
    const buffer=gauge('buffer',uiText('Búfer'));
    const cuts=gauge('signal',uiText('Cortes'));
    panel.append(panelHead);
    if(api.download){
      const save=btn('download',saveLabel,'download',download,20);
      save.append(node('span','',saveLabel),icon('right',15));
      panel.append(save);
    }
    const notes=api.journal?.mount({panel,player,seek:t=>seek(t,true),time:()=>video?.currentTime||0,duration,close:()=>openSettings(false,true),offline});
    let openPocket,pocket;
    if(globalThis.NekoPocket){
      const label=globalThis.NekoLocale?.english?'Neko Pocket':'Bolsillo de Neko';
      openPocket=()=>{
        if(disposed||document.querySelector('dialog[open]'))return;
        if(opened)openSettings(false,true);
        pocket??=globalThis.NekoPocket({player,icon,label,prefs:api.pocket,signal:lifecycle.signal,
          playback:()=>({position:video?.currentTime||0,duration:duration(),speed,standalone}),
          onClose:()=>{if(!disposed){showUI();(gear.offsetWidth?gear:player).focus({preventScroll:true})}}});
        pocket.open();
      };
      const launch=btn('pocket',label,null,openPocket);
      launch.setAttribute('aria-haspopup','dialog');
      launch.setAttribute('aria-keyshortcuts','B');
      launch.append(NekoPocketArt('pocket',26),node('span','',label));
      if(!globalThis.nekoPhone)launch.append(node('kbd','pocket-key','B'));
      launch.append(icon('right',15));
      panel.append(launch);
    }
    let checkButton;
    if(api.checkIn){
      const label=globalThis.NekoLocale?.english?'Sleep check-ins':'Avisos de sueño';
      checkButton=btn('check-in',label,'duoSleepy',()=>{
        openSettings(false,true);
        api.checkIn()?.settings();
      },22);
      checkButton.setAttribute('aria-haspopup','dialog');
      checkButton.append(node('span','',label),icon('right',15));
      panel.append(checkButton);
    }
    let autoRequested=false;
    panel.append(health, options);
    center.append(loading, buffering, bigPlay, message, flashBox);
    if(!staged)player.append(frame);
    const stickers=node('div','reactions');
    stickers.setAttribute('role','log');
    stickers.setAttribute('aria-label',uiText('Reacciones'));
    const expiry=new Map();
    function removeSticker(sticker){
      clearTimeout(expiry.get(sticker));
      expiry.delete(sticker);
      sticker.remove();
    }
    lifecycle.signal.addEventListener('abort',()=>expiry.forEach((_,sticker)=>removeSticker(sticker)),{once:true});
    watch(window,'neko-duo-reaction',event=>{
      if(disposed||delegating||!together()||!reactions.has(event.detail))return;
      const [glyph,label]=reactions.get(event.detail);
      const sticker=node('span','reaction');
      sticker.dataset.reaction=event.detail;
      sticker.setAttribute('role','img');
      sticker.setAttribute('aria-label',label);
      sticker.append(icon(glyph,32));
      if(event.combo&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        sticker.classList.add('np-pair');
        sticker.append(icon('duoHug',27));
      }
      if(stickers.childElementCount>=3)removeSticker(stickers.firstElementChild);
      stickers.append(sticker);
      expiry.set(sticker,setTimeout(()=>removeSticker(sticker),2200));
    });
    player.append(poster, shade, center, top, bottom, stickers, panel);
    if(!staged)host.replaceChildren(player);

    const guide=notes?.guide&&globalThis.NekoAvatars?mountGuide(notes.guide):null;
    if(globalThis.NekoMikaWatch?.reminder?.(api.owner||item))reminder=mountReminder(api.owner||item);

    function mountReminder(owner){
      const watchPlan=globalThis.NekoMikaWatch,en=globalThis.NekoLocale?.english;
      const dock=node('div','reminder-slot'),row=node('div','reminder'),left=node('span');
      const extend=btn('later',en?'Add 5 minutes':'Sumar 5 minutos',null,()=>{
        const timer=watchPlan.reminder(owner);
        if(timer&&watchPlan.remind(owner,timer.minutes+5))refresh();
      });
      extend.append(node('span','','+5 min'));
      const cancel=btn('cancel-reminder',en?'Cancel reminder':'Cancelar aviso',null,()=>{
        const target=guide?.open?top.querySelector('.np-mika'):closePanel;
        watchPlan.cancelReminder(owner);
        refresh();
        target?.focus({preventScroll:true});
      });
      cancel.append(node('span','',en?'Cancel':'Quitar'));
      row.append(icon('clock',18),left,extend,cancel);
      dock.append(row);
      panelHead.after(dock);
      const cue=node('div','reminder-cue'),text=node('span');
      text.setAttribute('role','status');
      const pause=btn('reminder-pause',en?'Pause':'Pausar','pause',()=>{
        if(!isolated())return;
        hide();
        setPaused(true,true);
        showUI();
      },17);
      pause.append(node('span','',pause.title));
      const keep=btn('reminder-continue',en?'Keep watching':'Seguir viendo',null,()=>hide());
      keep.append(node('span','',en?'Continue':'Seguir'));
      const face=globalThis.NekoAvatars?.mika(null,34);
      cue.append(face||icon('clock',24),text,pause,keep);
      cue.hidden=true;
      player.append(cue);
      let timeout;
      const isolated=()=>!disposed&&watchPlan.active(owner)&&!together()&&!globalThis.nekoTogether?.active?.()&&!output.active&&
        !document.body.classList.contains('neko-tv')&&!tvSession&&!tvRequest;
      function hide(){
        clearTimeout(timeout);
        if(cue.contains(document.activeElement))player.focus({preventScroll:true});
        cue.hidden=true;
        player.classList.remove('np-reminded');
      }
      function refresh(){
        const solo=isolated();
        if(!solo)watchPlan.cancelReminder(owner);
        const timer=watchPlan.reminder(owner);
        const watching=solo&&started&&mode==='media'&&!mini()&&!opened&&!output.opened&&!guide?.open&&
          !document.hidden&&!document.querySelector('dialog[open]')&&openMini.getAttribute('aria-pressed')!=='true'&&
          video&&!video.paused&&!video.ended&&!video.seeking&&!waiting;
        if(!watching&&!cue.hidden)hide();
        row.hidden=!timer;
        player.classList.toggle('np-timed',!!timer);
        if(!timer)return;
        left.textContent=timer.remaining?(en?'Reminder in ':'Aviso en ')+time(timer.remaining):(en?'Time’s up':'Se cumplió el tiempo');
        extend.disabled=timer.minutes>1435;
        if(!watching||timer.remaining||!watchPlan.cancelReminder(owner))return;
        row.hidden=true;
        player.classList.remove('np-timed');
        player.classList.add('np-reminded');
        cue.hidden=false;
        if(face)NekoAvatars.react(face,'curious');
        text.textContent=en?timer.minutes+' min watched':'Llevas '+timer.minutes+' min';
        timeout=setTimeout(()=>{if(!cue.matches(':focus-within'))hide()},12000);
      }
      watch(cue,'focusout',()=>queueMicrotask(()=>{if(!cue.matches(':focus-within'))hide()}));
      watch(document,'visibilitychange',refresh);
      const activity=new MutationObserver(refresh);
      activity.observe(document.body,{attributes:true,attributeFilter:['class']});
      activity.observe(player,{attributes:true,attributeFilter:['class']});
      activity.observe(openMini,{attributes:true,attributeFilter:['aria-pressed']});
      lifecycle.signal.addEventListener('abort',()=>{activity.disconnect();clearTimeout(timeout)},{once:true});
      refresh();
      return {refresh,place:before=>before?before.before(row):dock.append(row)};
    }

    function mountGuide(context) {
      const en=globalThis.NekoLocale?.english;
      const face=NekoAvatars.mika(null,32);
      const label=en?'Mika · Playback help':'Mika · Ayuda de reproducción';
      const dismiss=en?'Close Mika':'Cerrar Mika';
      const trigger=btn('mika',label,null,toggleGuide);
      trigger.append(face,node('span','mika-label',en?'Need a hand?':'¿Te ayudo?'));
      if(globalThis.nekoPhone)trigger.append(icon('close',16));
      trigger.setAttribute('aria-keyshortcuts','Meta+J');
      trigger.setAttribute('aria-expanded','false');
      trigger.hidden=true;
      top.append(trigger);
      const box=node('section','guide'),scene=node('div','guide-scene'),stamp=node('strong');
      box.hidden=true;
      box.id='np-mika-guide';
      box.tabIndex=-1;
      box.setAttribute('aria-label',trigger.title);
      trigger.setAttribute('aria-controls',box.id);
      const header=node('div','guide-head');
      header.append(stamp,btn('guide-close',dismiss,'close',()=>close(true),17));
      const replay=btn('guide-action',en?'Replay the last 10 seconds':'Repetir los últimos 10 segundos','back10',()=>{
        if(!live())return;
        close(true);
        skip(-10);
        setPaused(false,true);
      },21);
      replay.append(node('span','',en?'Replay 10 s':'Repetir 10 s'));
      const mark=btn('guide-action',en?'Save scene':'Guardar escena','bookmark',()=>{
        if(!live()||!context.mark())return;
        NekoAvatars.react(face,'happy');
        mark.disabled=true;
        mark.lastElementChild.textContent=en?'Saved':'Guardada';
        mark.setAttribute('aria-label',mark.lastElementChild.textContent);
      },18);
      mark.append(node('span','',mark.title));
      mark.setAttribute('aria-live','polite');
      box.append(header,scene);
      top.after(box);

      let request=null,hinted=false,expanded=false;
      const allowed=()=>!disposed&&mode==='media'&&started&&video&&!video.ended&&duration()>0&&
        !invalid&&!waiting&&!opened&&!mini()&&!document.hidden&&!together()&&!output.active&&!output.opened&&
        !tvRequest&&!tvSession&&!globalThis.nekoTogether?.active?.()&&!document.body.classList.contains('neko-tv')&&
        openMini.getAttribute('aria-pressed')!=='true'&&!document.querySelector('dialog[open],.nci-overlay')&&
        globalThis.nekoMikaPresence?.allowed()&&!globalThis.nekoMikaPresence.visible&&context.allowed();
      const live=()=>!box.hidden&&video?.paused&&!player.classList.contains('np-idle')&&allowed();
      function viewport() {
        const view=window.visualViewport;
        if(!view||box.hidden||!globalThis.nekoPhone)return;
        const keyboard=view.scale===1&&innerHeight-view.height>100;
        box.classList.toggle('np-typing',keyboard);
        if(!keyboard)return;
        box.style.setProperty('--np-keyboard-y',view.offsetTop+'px');
        box.style.setProperty('--np-keyboard-height',view.height+'px');
        if(box.contains(document.activeElement))document.activeElement.scrollIntoView({block:'nearest'});
      }
      function close(restore=false) {
        request=null;
        if(box.hidden)return;
        box.hidden=true;
        player.classList.remove('np-guiding');
        trigger.setAttribute('aria-expanded','false');
        trigger.setAttribute('aria-label',trigger.title=label);
        reminder?.place();
        scene.replaceChildren();
        if(restore&&!trigger.hidden)trigger.focus({preventScroll:true});
        NekoAvatars.react(face,'idle');
      }
      function open() {
        request=null;
        hinted=true;
        showUI();
        box.hidden=false;
        player.classList.add('np-guiding');
        trigger.setAttribute('aria-expanded','true');
        trigger.setAttribute('aria-label',trigger.title=dismiss);
        reminder?.place(scene);
        stamp.textContent='Mika · '+time(video.currentTime);
        mark.disabled=false;
        mark.lastElementChild.textContent=mark.title;
        mark.setAttribute('aria-label',mark.title);
        replay.disabled=video.currentTime<1;
        context.scene(scene,{
          get open(){return live()},
          close(){
            close(true);
            const text=en?'Stopping after this episode':'Pausa al terminar el episodio';
            if(api.notice)api.notice(text);
            else{
              flashBox.setAttribute('role','status');
              flash('clock',text,2300);
            }
          }
        });
        let tools=scene.querySelector('.ma-tools');
        if(!tools){tools=node('div');tools.className='ma-tools';scene.append(tools)}
        tools.prepend(replay,mark);
        box.scrollTop=0;
        box.focus({preventScroll:true});
        viewport();
        NekoAvatars.react(face,'listen');
      }
      function update() {
        const visible=allowed();
        trigger.hidden=!visible;
        const pending=request?.media===video&&request?.until>performance.now();
        const shown=visible&&!player.classList.contains('np-idle');
        if(!shown||!video.paused&&!pending)close();
        const pausedHere=shown&&video.paused;
        if(pausedHere&&pending)open();
        const level=globalThis.nekoMikaPresence?.mode();
        face.toggleAttribute('data-quiet',!pausedHere||level==='quiet');
        if(!video?.paused&&level==='companion')hinted=false;
        const hint=!!(pausedHere&&!pending&&box.hidden&&level!=='quiet'&&video.currentTime>1&&(expanded||!hinted));
        if(hint&&!expanded){hinted=true;NekoAvatars.react(face,'curious')}
        if(!pausedHere&&expanded)NekoAvatars.react(face,'idle');
        expanded=hint;
        trigger.classList.toggle('np-mika-hint',hint);
      }
      function toggleGuide() {
        if(!box.hidden){close(true);return}
        if(!allowed())return;
        showUI();
        // Providers may acknowledge a pause asynchronously. Never attach an
        // answer to a different decoder or open over a still-playing scene.
        request={media:video,until:performance.now()+1500};
        if(!video.paused)setPaused(true,true);
        update();
      }
      watch(window,'neko-mika-player',toggleGuide);
      watch(document,'visibilitychange',update);
      if(globalThis.nekoPhone&&window.visualViewport){
        watch(window.visualViewport,'resize',viewport);
        watch(window.visualViewport,'scroll',viewport);
      }
      const outside=event=>{
        if(!trigger.contains(event.target)&&!box.contains(event.target))close();
      };
      watch(player,'pointerdown',outside);
      watch(player,'focusin',outside);
      const changes=new MutationObserver(update);
      changes.observe(document.body,{attributes:true,attributeFilter:['class']});
      changes.observe(player,{attributes:true,attributeFilter:['class','data-mode']});
      changes.observe(openMini,{attributes:true,attributeFilter:['aria-pressed']});
      changes.observe(document.documentElement,{attributes:true,subtree:true,attributeFilter:['open']});
      const replies=new MutationObserver(()=>{
        if(!live())return;
        const busy=scene.querySelector('[aria-busy=true]');
        NekoAvatars.react(face,busy?'think':'listen');
        scene.querySelector('[aria-live=polite]:not(button):not(:empty)')?.scrollIntoView({block:'nearest'});
      });
      replies.observe(scene,{attributes:true,attributeFilter:['aria-busy'],subtree:true});
      lifecycle.signal.addEventListener('abort',()=>{changes.disconnect();replies.disconnect();close()},{once:true});
      return {update,close,get open(){return !box.hidden}};
    }

    // The local decoder is parked during a TV handoff. Only the native
    // remote owns transport until that session is released.
    let handoff;
    function setHandoff(held){
      player.classList.toggle('np-tv-remote',held);
      if(!held){
        const restore=handoff?.contains(document.activeElement);
        handoff?.remove();
        handoff=null;
        if(restore&&!disposed)output.trigger.focus({preventScroll:true});
        return;
      }
      output.close();
      if(opened)openSettings(false);
      stopAdvance();
      showUI();
      const en=globalThis.NekoLocale?.english;
      handoff=node('section','handoff');
      handoff.setAttribute('aria-label','Neko TV');
      const title=node('h2','',en?'Connecting to TV…':'Conectando con la TV…');
      title.setAttribute('role','status');
      const text=node('p','',en?'You can browse while Neko sends the video.':'Puedes explorar el catálogo mientras Neko envía el vídeo.');
      const choices=actions(en?'Open remote':'Abrir mando','sendScreen',()=>api.cast?.(),
        en?'Browse':'Explorar','catalog',()=>api.back());
      handoff.append(receiverArt(icon),title,text,choices);
      player.append(handoff);
      choices.firstElementChild.focus({preventScroll:true});
    }
    function confirmHandoff(){
      if(!handoff||handoff.classList.contains('np-connected'))return;
      handoff.classList.add('np-connected');
      handoff.querySelector('h2').textContent=globalThis.NekoLocale?.english?'On your TV':'En tu TV';
      handoff.querySelector('p').textContent=globalThis.NekoLocale?.english?
        'Open the remote to control playback or return to this Mac.':'Con el mando puedes controlar el vídeo o volver a este Mac.';
    }

    function showUI() {
      if (disposed) return;
      clearTimeout(idleTimer);
      player.classList.remove('np-idle');
      if (!opened && !output.opened && mode === 'media' && !paused && !dragging && !(globalThis.nekoPhone&&waiting)) {
        idleTimer = setTimeout(() => {
          const hold=globalThis.nekoPhone?'button:focus-visible, input:focus-visible':
            'button:focus-visible, input:focus-visible, .np-controls:hover, .np-track:hover, .np-top button:hover';
          if(!player.querySelector(hold)){
            player.classList.add('np-idle');
          }
        }, 2600);
      }
    }

    function setMode(value) {
      if(value!=='media'){output.close();cancelDownload()}
      if(value==='loading'&&disconnected()){
        loadText.textContent=uiText('Parece que no tienes conexión.');
        if(!video)retryOnline=true;
      }
      clearTimeout(stallTimer);
      if (value === 'loading') stallTimer = setTimeout(()=>{
        if (!disposed && mode==='loading'&&!disconnected())loadText.textContent=uiText('Esperando el vídeo…');
      }, 8500);
      mode = value;
      pulse();
      paintMetrics(true);
      if (value !== 'media') {pocket?.close();stopAdvance()}
      player.dataset.mode = value;
      output.check();
      frame.tabIndex = -1;
      if (mode !== 'media') player.classList.remove('np-wait');
      showUI();
    }

    function refreshPlayback() {
      paused = !video || video.paused || video.ended;
      if(video)pulse();
      player.classList.toggle('np-paused', paused);
      updateEstimate();
      changeIcon(toggle, paused ? 'play' : 'pause', paused ? uiText('Reproducir (espacio)') : uiText('Pausar (espacio)'), 22);
      showUI();
      guide?.update();
    }

    function setWaiting(value,fromMedia=false) {
      const stalled=value&&(fromMedia||bufferingMedia);
      if(stalled!==bufferingMedia){
        bufferingMedia=stalled;
        pulse();
      }
      if(waiting===value)return;
      waiting = value;
      guide?.update();
      clearTimeout(waitTimer);
      if (value) {
        if(mode==='media'){
          suspendPrefetch(true);
          stopAdvance();
          if(globalThis.nekoPhone)clearTimeout(idleTimer);
        }
        if(disconnected()){
          stalledText.textContent=uiText('Parece que no tienes conexión.');
          stalledText.hidden=false;
        }
        if(mode!=='loading')deadline=activeTime()+42000;
        else if(!deadline)deadline=activeTime()+28000;
        stalledSince=activeTime();
        stalledAt=video?.currentTime??0;
        waitTimer = setTimeout(() => {
          if(disposed||mode!=='media'||!waiting)return;
          player.classList.add('np-wait');
          // Brief stalls can start and end between polls.
          if(attempt.interruptionBudget)checkDelay();
        }, 360);
      } else {
        player.classList.remove('np-wait');
        stalledText.hidden=true;
        stalledSince=0;
        if(globalThis.nekoPhone&&mode==='media'&&!player.classList.contains('np-idle'))showUI();
      }
    }

    function flash(glyph, text, ms=650) {
      flashBox.replaceChildren(icon(glyph, 32));
      if (text) flashBox.append(node('span', '', text));
      flashBox.classList.add('np-visible');
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => flashBox.classList.remove('np-visible'), ms);
    }

    function openSettings(value, restoreFocus = false, trigger=gear) {
      if(value)output.close();
      opened = value;
      player.classList.toggle('np-adjusting', opened);
      for (const entry of [gear,quality,rate])entry.setAttribute('aria-expanded',String(value));
      const restore=restoreFocus || panel.contains(document.activeElement);
      top.inert=value;
      center.inert=value;
      frame.inert=!offline||value;
      bottom.inert=value;
      panel.hidden = !value;
      if (value) {
        settingsTrigger=trigger;
        if(checkButton)checkButton.hidden=!api.checkIn()?.active();
        stopAdvance();
        paintMetrics(true);
        refreshSettings();
        panel.scrollTop = 0;
        // Jump to the setting the viewer asked for. On short displays the
        // shortcuts above the playback controls can fill the entire panel.
        const section=trigger===rate?'speed':trigger===quality?'priority':'';
        const selected=section&&options.querySelector('[data-group="'+section+'"] [aria-pressed=true]');
        (selected||closePanel).focus({preventScroll:true});
        if(trigger===quality)health.scrollIntoView({block:'nearest',behavior:'instant'});
        if(selected)selected.closest('.np-group').scrollIntoView({block:'nearest',behavior:'instant'});
      } else if (restore) {
        (settingsTrigger?.offsetWidth ? settingsTrigger : gear).focus({ preventScroll: true });
      }
      if(!value)resumeRecovery();
      showUI();
    }

    function available() {
      if(offline)return {servers:[],language:null};
      if (externalSource) {
        const servers=variants[variant]?.entries||[];
        return {servers,language:null};
      }
      return NekoStandby.servers(episode);
    }

    function candidates({servers,language}=available()){
      if(externalSource)return servers.map(({key},index)=>({
        key,index,series:item.slug,native:true,active:index===selectedServer,
        click:()=>{selectedServer=index;remoteLoad()}
      }));
      return NekoStandby.candidates(item,{servers,language});
    }
    function paintMetrics(force=false){
      if(!force&&performance.now()-lastPaint<450)return;
      lastPaint=performance.now();
      const s=attempt.sample(video),format=s.height?s.height+'p':'—';
      quality.hidden=mode!=='media';
      qualityText.textContent=offline?uiText('Sin conexión'):s.height?format:'Auto';
      quality.classList.toggle('strained',attempt.delay>=1.5);
      quality.title=offline?uiText('Sin conexión · ')+format+uiText(' · Reproducción (I)'):[uiText('Automático'),format,uiText('Calidad y conexión (I)')].join(' · ');
      quality.setAttribute('aria-label',quality.title);
      resolution.textContent=format;
      latency.textContent=attempt.loading?'—':seconds(s.load);
      buffer.textContent=video?seconds(metrics.ahead(video)/speed):'—';
      buffer.title=uiText('Tiempo disponible a ')+decimal(speed)+uiText('× sin recibir más datos');
      cuts.textContent=attempt.loading?'—':String(attempt.cuts);
      cuts.title=uiText('Tiempo en espera · ')+seconds(s.wait);
      health.hidden=false;
    }
    function endAttempt(fail=false){
      if(completed||!currentKey)return;
      const sample=attempt.sample(video,fail);
      if(fail||sample.play>=3){
        completed=true;
        if(prepared)sample.prepared=true;
        router.record(currentKey,sample,item.slug);
      }
    }
    function identify(row){
      if(!row)return;
      currentKey=row.key;
      visited.add(row.key);
    }
    function firstChoice(rows){
      const ordered=router.automatic(rows,item);
      return ordered.find(row=>!api.failedPreparation?.has(row.key))||ordered[0];
    }
    function chooseInitial(rows){
      if(!rows.length||episode?.readyState==='loading')return false;
      const active=rows.find(row=>row.active);
      if(selectingKey&&active?.key===selectingKey)selectingKey='';
      if(active&&!selectingKey)identify(active);
      if(ranked||started||opened||!attempt.loading)return false;
      const best=firstChoice(rows);
      if(!best){
        if(active&&router.rejected(active.key,item)){rejectMovie();return true}
        return false;
      }
      if(!active&&episode?.querySelector('#video_box iframe')&&best===rows[0]){
        if(!currentKey)identify(best);
        return false;
      }
      if(active&&rows.length===1)return false;
      ranked=true;
      if(best.key===active?.key)return false;
      if(active)visited.delete(active.key);
      changeSource(best.click,best);
      return true;
    }
    function recover(provenOnly=false,budget=Infinity,untried=false){
      if(disposed||mode==='error'||mode==='ended'||opened||!currentKey)return false;
      if(document.hidden||navigator.onLine===false)return false;
      const minHeight=Number.isFinite(budget)&&router.priority==='quality'?metrics.heightOf(video):0;
      // On the first session, if loading stalls without data, try only another
      // native copy in the same language and keep the last available fallback.
      if(untried&&(router.read(currentKey)||keepPaused||together()))return false;
      const rows=candidates();
      const best=router.replacement(untried?rows.filter(row=>!router.read(row.key)):rows,visited,provenOnly,item,{budget,minHeight});
      if(!best)return false;
      endAttempt(true);
      if(!provenOnly&&!untried&&externalSource&&api.preferOther?.(variants[variant].lang,visited)&&fallback())return true;
      switching++;
      ranked=true;
      changeSource(best.click,best);
      return true;
    }
    function fallback(){
      if(!api.fallback||opened||disposed||document.hidden||navigator.onLine===false)return false;
      const lang=externalSource?variants[variant]?.lang:jkTrack(available().language?.selectedOptions[0]);
      if(!lang)return false;
      delegating=!!api.fallback(invalid?checkpoint:pendingJump??explicitSeek?.target??(video?.currentTime||checkpoint),keepPaused,lang);
      return delegating;
    }
    let progressAt=0,observedPosition=-1,seekSince=null,explicitSeek=null;
    let stalledAt=0,lastLanding=null;
    const grace=(smooth,auto,quality)=>router.priority==='smooth'?smooth:router.priority==='quality'?quality:auto;
    let pendingJump=null,jumpTimer=0,jumpStart=0,lastSkip=-Infinity;
    const displayedTime=()=>pendingJump??explicitSeek?.target??(video?.currentTime||0);
    // A decoder can report the old playhead until its byte-range request
    // settles. In particular, an old position ahead of a rewind is not an
    // acknowledgment. Only trust progress on the requested side of the jump.
    function settleSeek(media){
      if(!explicitSeek||media.seeking)return;
      const {target,from}=explicitSeek;
      if(Math.abs(media.currentTime-target)<.25||media.currentTime>=target&&
        (from<=target||media.currentTime<from-.25))explicitSeek=null;
    }
    // A short forward jump can land just beyond a sequential download.
    // Keep this evidence separate from playable bytes at the destination.
    function nearbyEdge(media,target){
      const from=media.currentTime,edge=from+metrics.ahead(media,from);
      return edge>from+.05&&target>edge&&target-edge<=4?edge:null;
    }
    let bufferPaint='';
    function observeTransfer(){
      if(!video||offline)return;
      const target=explicitSeek?.target??video.currentTime;
      transfer.observe(target,metrics.ahead(video,target));
      if(explicitSeek?.edge!=null){
        const request=explicitSeek,edge=request.from+metrics.ahead(video,request.from);
        if(edge>request.edge+.04&&edge<target){
          request.edge=edge;
          request.arrived=activeTime();
        }
      }
    }
    function checkDelay(){
      if(tvRequest?.early||tvSession?.early)return;
      paintMetrics();
      if(waiting&&mode==='media'&&!paused&&!dragging&&stalledText.hidden&&stalledSince&&activeTime()-stalledSince>4500){
        stalledText.hidden=false;
        if(globalThis.nekoPhone)showUI();
      }
      if(document.hidden||disconnected()||mode==='ended'||mode==='error'||deferredError||opened||output.active){
        progressAt=0;
        seekSince=null;
        return;
      }
      observeTransfer();
      const ahead=video?metrics.ahead(video,explicitSeek?.target??video.currentTime)/speed:0;
      if(mode==='media'&&!offline&&video&&!video.paused&&!dragging&&pendingJump===null){
        const stalledFor=activeTime()-(seekSince??(waiting?stalledSince:0));
        // Only extend a live, adjacent range, never a distant download.
        // A trickle still has a hard cutoff below the decoder deadline.
        const approaching=explicitSeek?.arrived!=null&&activeTime()-explicitSeek.arrived<2400&&
          activeTime()-explicitSeek.at<grace(10000,12500,15500);
        // One small correction per freeze. Never shift a shared, external
        // or user-selected timeline or seek through an actual empty range.
        if(started&&waiting&&stalledFor>=1500&&!externalSource&&!tvRequest&&!tvSession&&
          !together()&&!keepPaused&&!video.seeking&&!video.ended&&!explicitSeek&&lastLanding===null&&
          Math.abs(video.currentTime-stalledAt)<.02&&duration()-video.currentTime>2){
          const target=bufferedLanding(video,speed);
          if(target!==null){
            lastLanding=target;
            try{video.currentTime=target;return}catch{}
          }
        }
        // While data is arriving, honor the normal timeout. Switch early only
        // when another route has already demonstrated faster startup.
        if((seekSince!==null||waiting&&stalledSince)&&stalledFor>5500&&ahead<.35&&
          !approaching&&!transfer.recent&&recover(true,stalledFor/1000))return;
        if(explicitSeek&&!approaching){
          const request=explicitSeek,elapsed=activeTime()-request.at;
          const limit=grace(6500,8000,11000);
          if(!video.seeking&&!waiting&&video.readyState>=2)settleSeek(video);
          // Some viewers drop a currentTime assignment without dispatching
          // seeking. Retry once, only when the decoder is idle. An actual
          // transfer keeps the original request and its bounded deadline.
          if(explicitSeek&&!video.seeking&&!waiting&&!together()&&!tvRequest&&!tvSession){
            if(elapsed>=limit){
              explicitSeek=null;
              syncTimeline();
              report(true);
              flash('clock',globalThis.NekoLocale?.english?'Could not seek to that point':'No se pudo saltar a ese punto',2400);
            }else if(elapsed>=1500&&!request.retried&&!transfer.recent&&!externalSource){
              request.retried=true;
              try{video.currentTime=request.target;return}catch{}
            }
          }else if(explicitSeek&&!ahead&&elapsed>=limit&&!transfer.recent&&recover(false,Infinity,true))return;
        }
        const budget=attempt.interruptionBudget;
        if(budget&&!approaching&&waiting&&!video.seeking&&!switching&&ahead<.35&&
          duration()-video.currentTime>budget*speed&&recover(true,budget))return;
      }
      if(mode==='media'&&video?.seeking&&!video.paused&&!dragging){
        seekSince??=activeTime();
        const elapsed=activeTime()-seekSince;
        if(elapsed>18000&&!transfer.filling(elapsed,ahead)){seekSince=null;failed();return}
      }else seekSince=null;
      if(mode==='media'&&video&&!video.paused&&!video.seeking&&!dragging){
        const now=activeTime();
        if(!progressAt||Math.abs(video.currentTime-observedPosition)>.05){
          observedPosition=video.currentTime;
          progressAt=now;
        }else if(now-progressAt>14000&&!transfer.filling(now-progressAt,ahead)){
          failed();
          return;
        }
      }else progressAt=0;
      const filling=transfer.filling(mode==='loading'?attempt.elapsed*1000:activeTime()-stalledSince,ahead);
      if((mode==='loading'||waiting&&!paused&&!video?.seeking&&!dragging)&&activeTime()>deadline&&!filling){
        failed();
        return;
      }
      if(mode==='loading'&&attempt.loading){
        if(filling)return;
        if(externalSource){
          const host=variants[variant]?.entries[selectedServer]?.host;
          const signal=player.dataset.connected;
          const limit=metrics.preferredHost(host)?19:['av','tio'].includes(item.source)?10:22;
          if(attempt.elapsed>(signal?limit:embedded?4:9)){
            failed();
            return;
          }
        }
        // A known faster copy can recover a completely silent startup.
        // Unmeasured alternatives retain the longer cold-start allowance.
        if(!video&&!offline&&!externalSource&&!keepPaused&&!transfer.recent&&
           attempt.elapsed>=grace(7,9,12)&&attempt.elapsed<=14&&recover(true,attempt.elapsed))return;
        if(attempt.elapsed>24)recover();
        else if(attempt.elapsed>14){
          if(recover(true))return;
          if(!offline&&attempt.elapsed>=grace(14,16,20)&&(!video||video.readyState<2&&
            !metrics.ahead(video))&&!transfer.recent)recover(false,Infinity,true);
        }
      }
      else if(mode==='media'&&!filling&&attempt.delay>4&&!video?.seeking&&!video?.paused&&!dragging){
        if(attempt.delay>19)failed();
        else if(attempt.delay>10)recover(true);
        else if(attempt.repeated&&metrics.ahead(video)/speed<1)recover(true,attempt.delay);
      }
    }

    function refreshSettings() {
      if (!opened) return;
      const {language}=available();
      const langs=Array.from(language?.options||[]);
      const key=JSON.stringify([mode,speed,variant,!offline&&router.priority,language?.value,langs.map(a=>a.text)]);
      if (key === optionsKey) return;
      optionsKey = key;
      const previous=player.getRootNode().activeElement;
      const focusName = options.contains(previous) && previous.title;
      const focusGroup = previous?.closest?.('.np-group')?.dataset.group;
      const choices = [];
      const group = (name, title, rows) => {
        if (!rows.length) return;
        const box = node('section', 'group');
        box.dataset.group = name;
        box.setAttribute('aria-label', title);
        const heading = node('h3','');
        heading.append(icon(({language:'languages',speed:'speed',priority:'signal'})[name],17),node('span','',title));
        box.append(heading);
        const wrap = node('div', 'choices');
        if (name==='language' && rows.length===2 && rows.every(r=>r[0].length<19)) wrap.classList.add('np-pair');
        for (const [label, active, action, glyph] of rows) {
          const choice = btn('choice', label, null, action);
          choice.setAttribute('aria-pressed', String(active));
          if (name !== 'speed') choice.append(icon(glyph||(active?'check':'subtitles'), 15));
          choice.append(node('span', '', label));
          wrap.append(choice);
        }
        box.append(wrap);
        choices.push(box);
      };
      if(!offline)group('priority',uiText('Prioridad'),[
        ['Auto','auto','glint'],[uiText('Calidad'),'quality','quality'],[uiText('Fluidez'),'smooth','motion']
      ].map(([label,v,glyph])=>[label,router.priority===v,()=>{
        if(router.priority===v)return;
        api.discard?.();
        router.priority=v;
        refreshSettings();
      },glyph]));
      if (externalSource && variants.length>1) group('language',uiText('Idioma'),variants.map((row,index)=>[
        ({SUB:uiText('Subtitulado'),LAT:uiText('Latino'),DUB:uiText('Doblado'),EN:uiText('Inglés'),RAW:uiText('Original sin subtítulos')})[row.lang]||row.lang,index===variant,
        ()=>{
          if(index===variant)return;
          api.discard?.();
          router.setTrack(languageKey,row.lang);
          if(['av','tio'].includes(item.source))jkLanguage='';
          resetSelection();
          changeSource(()=>{variant=index;selectRemote()});
        }
      ]));
      if(langs.length>1)group('language', uiText('Idioma'), langs.map(lang => [
        trackLabel(lang.text),
        lang.selected, () => {
          if (lang.selected) return;
          api.discard?.();
          jkLanguage=lang.value;
          router.setTrack('jk',jkTrack(lang));
          resetSelection();
          changeSource(() => {
            language.value = lang.value;
            language.dispatchEvent(new Event('change', { bubbles: true }));
            const first = available().servers;
            if (!first.some(a => a.classList.contains('active'))) first[0]?.click();
          });
        }
      ]));
      if (mode === 'media') group('speed', uiText('Velocidad'), rates.map(rate =>
        [speedLabel(rate), speed === rate, () => {
          if(rate!==speed)duoAction('rate',{speed:rate});
          setRate(rate);
        }]));
      const summary=node('div','route-summary');
      const label=node('span','',offline?uiText('Archivo local'):uiText('Conexión'));
      label.prepend(icon(offline?'download':'signal',16));
      summary.append(label,node('strong','',offline?uiText('Sin conexión'):mode==='error'?uiText('Interrumpida'):mode==='loading'?uiText('Conectando…'):uiText('Automática')));
      choices.push(summary);
      if(!offline)choices.push(node('p','help',({
        auto:uiText('Neko equilibra resolución, tiempo de inicio y estabilidad.'),
        smooth:uiText('Neko prioriza empezar pronto y evitar interrupciones.'),
        quality:uiText('Neko busca la mayor resolución estable.')
      })[router.priority]+uiText(' La preferencia se aplica en la próxima conexión.')));
      options.replaceChildren(...choices);
      if (focusName) {
        const replacement=[...options.querySelectorAll('button')].find(b =>
          b.title===focusName&&b.closest('.np-group').dataset.group===focusGroup);
        (replacement||closePanel).focus({preventScroll:true});
      }
    }

    // Adjust the finish time on seek, pause, or playback speed change.
    // Update it with the video instead of running another timer.
    let estimateKey = '';
    function updateEstimate(at = video?.currentTime) {
      if (!estimate) return;
      const total = duration();
      const remaining = (total - at) / speed;
      const hide = !(remaining > 0);
      if (estimate.hidden !== hide) estimate.hidden = hide;
      if (estimate.hidden) return;
      const now = Date.now();
      const minute = Math.floor((now + remaining * 1000) / 60000);
      const mins = Math.max(1, Math.round(remaining / 60));
      const key = paused ? 'pause' + mins : [minute, Math.floor(now / 60000), speed].join('/');
      if (estimateKey === key) return;
      estimateKey = key;
      if (paused) {
        estimate.removeAttribute('title');
        ending.textContent = mins === 1 ? uiText('Queda 1 min') : uiText('Quedan {minutes} min').replace('{minutes}', String(mins));
      } else {
        const timing = NekoCinema.timing(item, {duration:total, seconds:at}, false, speed, new Date(now));
        if (!timing) { estimate.hidden = true; estimateKey = ''; return; }
        estimate.title = uiText('Hora aproximada a ') + decimal(speed) + uiText('×, sin pausas');
        ending.textContent = uiText('Termina ') + (timing.tomorrow ? uiText('mañana ') : '') + uiText('a las ') + timing.end;
      }
    }
    function bufferTrack(media,total){
      if(!total)return 'none';
      const stops=[];
      try{
        const ranges=media.buffered;
        for(let i=0;i<ranges.length&&i<48;i++){
          const start=100*clamp(ranges.start(i)/total),end=100*clamp(ranges.end(i)/total);
          if(end>start)stops.push('transparent '+start+'%,#ffffff62 '+start+'% '+end+'%,transparent '+end+'%');
        }
      }catch{return 'none'}
      return stops.length?'linear-gradient(to right,'+stops.join(',')+')':'none';
    }
    function syncTimeline() {
      if(notes&&mode==='media'&&video&&!invalid&&!wrong(video)){
        notes.update(video.currentTime);
        if(!autoRequested&&!offline&&!video.paused&&!video.seeking&&!opened&&!waiting&&!dragging&&pendingJump===null&&
          metrics.canPrefetch()&&video.readyState>=3&&video.currentTime>=8&&notes.auto()&&
          metrics.ahead(video)+.05>=Math.min(duration()-video.currentTime,
            (attempt.delivery?.level==='slow'?Infinity:together()?36:attempt.cuts?28:15)*speed)){
          autoRequested=true;
          download(true);
        }
      }
      if (!video || dragging || invalid) return;
      const total = duration();
      const t = clamp(displayedTime(), total);
      updateEstimate(t);
      clock.textContent = time(t);
      endTime.textContent = ' / ' + time(total);
      progress.max = total || 1;
      progress.disabled = !total;
      progress.value = t;
      progress.setAttribute('aria-valuetext', time(t) + uiText(' de ') + time(total));
      progress.style.setProperty('--np-fill', (total ? 100 * t / total : 0) + '%');
      const paint=bufferTrack(video,total);
      if(bufferPaint!==paint){
        bufferPaint=paint;
        progress.style.setProperty('--np-ranges',paint);
      }
    }

    function report(force = false, manualSeek = false) {
      if(tvSession?.held)return;
      const total = duration();
      if (invalid || wrong(video) || pendingJump!==null || (!started && !manualSeek) || !total || !video || (!force && video.seeking) || !Number.isFinite(video.currentTime)) return;
      const at = video.ended ? total : explicitSeek?.target??video.currentTime;
      if(at<=0)return;
      checkpoint=video.ended?0:at;
      if (at === lastProgress || (!force && Date.now() - lastReport < 4500)) return;
      lastReport = Date.now();
      lastProgress = at;
      api.progress(item, at, total);
    }

    function duoAction(type,changes={}) {
      if(!api.duoAction||!together()||disposed||delegating||!video||mode!=='media')return;
      const seconds=clamp(video.currentTime||0,duration());
      api.duoAction({type,seconds,speed,paused:!!video.paused,...changes});
    }

    function setRate(rate) {
      normalRate();
      playback.speed = speed = rate;
      if (video) video.playbackRate = speed;
      pulse();
      showRate();
      paintMetrics(true);
      trackNext();
      updateEstimate();
      if(opened)refreshSettings();
    }

    function clearJump(){
      clearTimeout(jumpTimer);
      pendingJump=null;
    }
    function flushJump(){
      const target=pendingJump;
      clearJump();
      if(target!==null&&video&&!disposed&&!delegating&&mode==='media')seek(target,true);
    }
    function positionMedia(dest,track){
      const media=video;
      explicitSeek=track&&!offline&&!output.active&&!together()?
        {at:activeTime(),target:dest,from:media.currentTime,edge:nearbyEdge(media,dest)}:null;
      try{media.currentTime=dest}catch{if(video===media)failed();return false}
      if(video!==media||disposed||invalid||mode==='error')return false;
      if(video.seeking&&!video.paused)seekSince=activeTime();
      else if(metrics.ahead(video,dest)>0)settleSeek(video);
      return true;
    }
    function seek(at,local=false) {
      if(guide?.open)guide.close();
      settleUntil=0;
      pausedTarget=null;
      clearJump();
      if (!video || !duration()) return;
      const dest = clamp(at, duration());
      // Close the actual interval before replacing currentTime. Otherwise a
      // rewind can lose up to one heartbeat on each viewer's profile.
      if(together()&&!video.paused&&!video.seeking&&!bufferingMedia&&lastPulse&&
        video.currentTime>lastPulse.seconds+.05)pulse(true);
      if(local)duoAction('seek',{seconds:dest});
      seekSince=null;
      suspendPrefetch();
      progressAt=0;
      transfer.reset();
      attempt.seek(true);
      if(!positionMedia(dest,local&&!video.paused))return;
      syncTimeline();
      if(dest===0){
        checkpoint=resume=0;
        if(lastProgress!==0)api.progress(item,0,duration());
        lastProgress=0;
        lastReport=0;
      }else report(true,local);
    }

    function skip(change) {
      if (!video || !duration()) return;
      const now=performance.now(),dest=clamp(displayedTime()+change,duration());
      const local=metrics.ahead(video,dest)>=Math.min(.25,duration()-dest);
      // Avoid aborting a download on each tap. The clock follows taps
      // immediately and WebKit receives the final target in the burst.
      if(!offline&&!together()&&!video.paused&&!output.active&&!local){
        if(pendingJump===null)jumpStart=now;
        pendingJump=dest;
        clearTimeout(jumpTimer);
        suspendPrefetch();
        stopAdvance();
        syncTimeline();
        const interval=now-lastSkip;
        const settle=interval<350?Math.min(155,Math.max(75,interval*1.7+15)):105;
        // Give a nearby range one progress interval to finish before
        // asking WebKit to replace it. The burst deadline never moves.
        const delay=change>0&&!waiting&&!video.seeking&&nearbyEdge(video,dest)!==null?320:settle;
        jumpTimer=setTimeout(flushJump,Math.max(0,Math.min(delay,440-(now-jumpStart))));
      }else seek(dest,true);
      lastSkip=now;
      flash(change > 0 ? 'forward10' : 'back10');
      showUI();
    }

    function syncVolume() {
      if (video) {
        playback.muted = muted = video.muted;
        playback.volume = volume = video.volume;
      }
      const silent = muted || volume === 0;
      changeIcon(silence, silent ? 'mute' : 'volume', silent ? uiText('Activar sonido (M)') : uiText('Silenciar (M)'), 23);
      level.value = silent ? 0 : volume;
      const pct = Math.round(Number(level.value) * 100) + '%';
      level.style.setProperty('--np-fill', pct);
      level.setAttribute('aria-valuetext', pct);
    }

    function setVolume(amount) {
      if (!video) return;
      video.volume = clamp(amount);
      video.muted = video.volume === 0;
      syncVolume();
      showUI();
    }

    function toggleMute() {
      if (!video) return;
      if (!volume) setVolume(0.65);
      else video.muted = !video.muted;
      syncVolume();
      showUI();
    }

    function updateFull(value) {
      isFull = value;
      const ext=top.querySelector('.np-outside-full');
      if(ext) changeIcon(ext,isFull?'exitfull':'fullscreen',isFull?uiText('Salir de pantalla completa'):uiText('Pantalla completa'),22);
      changeIcon(full, isFull ? 'exitfull' : 'fullscreen', isFull ? uiText('Salir de pantalla completa (F)') : uiText('Pantalla completa (F)'));
    }

    function updateCancelShortcut(){
      const stop=player.querySelector('.np-countdown .np-cancel');
      if(!stop)return;
      if(mini())stop.removeAttribute('aria-keyshortcuts');
      else stop.setAttribute('aria-keyshortcuts','Escape');
      stop.title=uiText('Cancelar reproducción automática')+(mini()?'':' (Esc)');
    }
    function sizeHeading(){
      const short=mini() && innerWidth<440 && !standalone;
      const text=mini()&&offline&&standalone?'Local':short?NekoCinema.part(item,true):label;
      if(title.firstChild.textContent!==text)title.firstChild.textContent=text;
    }
    function updateMini(){
      const small=mini();
      sizeHeading();
      if(opened)openSettings(false);
      output.close();
      updateCancelShortcut();
      changeIcon(outsideMini,small?'expandVideo':'miniVideo',small?uiText('Volver a la ventana normal (Esc)'):miniLabel,22);
      outsideMini.setAttribute('aria-keyshortcuts',small?'Escape Meta+Shift+M':'Meta+Shift+M');
      const active=player.getRootNode().activeElement;
      if(active&&player.contains(active)&&!active.offsetWidth)player.focus({preventScroll:true});
      showUI();
    }

    function checkFull() {
      sizeHeading();
      updateFull(!!document.fullscreenElement || document.body.classList.contains("full"));
    }

    function fullscreen() {
      if(mini()){toggleMini();return}
      updateFull(!isFull);
      api.fullscreen();
      showUI();
    }

    function gestureStart(requiresGesture=false) {
      if(!requiresGesture&&(!duration()||video.readyState<2))return;
      clearTimeout(retryTimer);
      setWaiting(false);
      setMode('media');
      refreshPlayback();
    }

    function requestPlay() {
      const target = video;
      if (!target || disposed) return;
      if(wrong(target)){rejectMovie(target);return}
      keepPaused=false;
      if (target.ended) target.currentTime = 0;
      setWaiting(true);
      const rejected = error => {
        if (disposed || target !== video || !target.paused || mode === 'error') return;
        if (target.error || error?.name === 'NotSupportedError') failed();
        else gestureStart(error?.name==='NotAllowedError');
      };
      try { target.play()?.catch(rejected); }
      catch (err) { rejected(err); }
    }

    function setPaused(stop,local=false) {
      flushJump();
      if(local)duoAction(stop?'pause':'play',{paused:stop});
      if(local&&!stop&&api.waitForRoom?.())return;
      keepPaused=stop;
      if(stop){
        if(video&&!video.paused)video.pause();
      }else if(video?.paused||video?.ended)requestPlay();
    }

    function togglePlay() {
      if(tvSession?.held){api.cast?.();return}
      if (!video || mode !== 'media') return;
      setPaused(!video.paused&&!video.ended,true);
      showUI();
    }

    function actions(label, glyph, action, alternative, otherGlyph, otherAction) {
      const row = node('div', 'actions');
      const main = btn('primary', label, glyph, action, 20);
      main.append(node('span', '', label));
      row.append(main);
      if (alternative) {
        const secondary = btn('secondary', alternative, otherGlyph, otherAction, 18);
        secondary.append(node('span','',alternative));
        row.append(secondary);
      }
      return row;
    }

    function suspendPrefetch(risk=false){
      if(prefetch?.reset(risk))api.discard?.(true);
    }
    function stopAdvance(){
      notifying=false;
      notice.hide();
    }
    function cancelAdvance(){
      cancelled=true;
      prefetch?.reset();
      if(!offline)api.discard?.();
      stopAdvance();
    }
    function trackNext(){
      if(tvSession?.held||!video||!started||standalone||!item.next||cancelled||!api.autoplay()||document.hidden||dragging||mode!=='media'){
        suspendPrefetch();
        stopAdvance();
        return;
      }
      const left=(duration()-video.currentTime)/speed;
      if(!(left>0)||video.ended)return;
      if(video.seeking||video.paused||waiting||pendingJump!==null||left>60){
        suspendPrefetch(waiting);
        stopAdvance();
        return;
      }
      if(opened&&!prefetch?.active){stopAdvance();return}
      let ready=false;
      if(offline)ready=true;
      else if(!metrics.canPrefetch())suspendPrefetch();
      else{
        const decision=prefetch.update({left,ahead:metrics.ahead(video)/speed,
          speed,ready:video.readyState>=3,cuts:attempt.cuts,delivery:attempt.delivery});
        if(decision.release)api.discard?.(true);
        if(decision.action!=='idle'&&!opened)ready=api.prepare?.(item.next,decision.action==='video');
      }
      if(opened){stopAdvance();return}
      const visible=notifying;
      notifying=left<=6;
      if(notifying){
        notice.update(left,!!ready);
        if(!visible){pocket?.close();updateCancelShortcut()}
      }else notice.hide();
    }

    function finish() {
      if (disposed || !video || mode === 'ended') return;
      if(wrong(video)){rejectMovie(video);return}
      attempt.pause();
      endAttempt();
      report(true);
      setWaiting(false);
      const following = !standalone && item.next;
      const plan=globalThis.NekoMikaWatch;
      const owner=api.owner||item;
      const limitReached=following&&plan?.active(owner)&&!plan.allows(owner);
      const canAdvance = following && !limitReached && !cancelled && !opened && api.autoplay() && !document.hidden;
      stopAdvance();
      setMode('ended');
      api.finished?.();
      if(canAdvance){playEpisode(following);return}
      if(!offline)api.discard?.();
      openSettings(false);
      const replay = () => {
        if(api.sharedReplay?.())return;
        seek(0);
        setMode('media');
        player.focus({preventScroll:true});
        duoAction('play',{paused:false,seconds:0});
        requestPlay();
      };
      const finale = node('div', 'finale');
      const heading = following ? nextLabel : item.source==='local'&&format==='single' ? uiText('Fin del vídeo') : format==='film' || parts ? uiText('Fin de la película') :
        standalone ? ({OVA:uiText('Fin de la OVA'), ONA:uiText('Fin de la ONA'), [uiText('Corto')]:uiText('Fin del corto')})[NekoCinema.title(item,format)] || uiText('Fin del especial') :
        uiText('Fin del episodio');
      const titleText=limitReached?(globalThis.NekoLocale?.english?'Plan finished':'Fin del plan'):heading;
      const kicker = node('h2', 'kicker', titleText);
      kicker.prepend(icon(following&&!limitReached ? 'next' : 'check', 21));
      finale.append(kicker);
      const credits = limitReached || standalone || (parts && !following);
      if (credits) {
        finale.classList.add('np-credits');
        const emblem = node('div','emblem');
        emblem.setAttribute('aria-hidden','true');
        emblem.append(icon('mascot',46));
        finale.prepend(emblem);
      } else {
        const number = String(following || item.number);
        kicker.setAttribute('aria-label', heading + ' ' + number);
        const numeral = node('strong', 'number', number.padStart(2, '0'));
        numeral.setAttribute('aria-hidden', 'true');
        numeral.style.setProperty('--np-digits', Math.max(2, number.length));
        finale.append(numeral);
      }
      const series = node('p', 'series', item.title);
      series.title = item.title;
      if (series.textContent.length > 45) series.classList.add('np-long');
      const group=!offline&&api.roomEnding?.(limitReached?null:following);
      const row = group ? actions(group.label,group.icon,group.run,
        group.guest?'':uiText('Volver a ver'),'refresh',replay) : limitReached?
        actions(uiText('Volver'),'back',()=>api.back(),nextLabel,'next',()=>{plan.clear();playEpisode(following)}) : actions(following ? uiText('Ver ahora') : offline ? uiText('Descargas') : credits ? uiText('Volver a la ficha') : uiText('Ver episodios'),
        following ? 'play' : offline ? 'download' : credits ? 'cinema' : 'episodes',
        following ? ()=>playEpisode(following) : openDetails,
        parts ? uiText('Repetir parte') : uiText('Volver a ver'), 'refresh', replay);
      finale.append(series, row);
      message.replaceChildren(finale);
      row.querySelector('.np-primary').focus({preventScroll:true});
    }

    function rejectMovie(media){
      if(disposed||delegating||invalid||mode==='error')return;
      invalid=true;
      delete frame.dataset.verified;
      if(media)rejectedMedia.add(media);
      if(currentKey){
        router.reject(currentKey,item);
        // Reject this copy if the asset is wrong. That says nothing about bandwidth.
        completed=true;
      }
      if(video)unbind();
      if(media&&!externalSource){
        gateFor(media)?.revoke(media);
        if(!media.muted)media.muted=true;
        if(!media.paused)media.pause();
      }
      failed();
    }
    function failed() {
      if(tvRequest?.early||tvSession?.early)return;
      if (mode === 'error' || mode === 'ended' || disposed || delegating) return;
      if(offline){
        if(opened)openSettings(false);
        unbind();
        setMode('error');
        message.replaceChildren(icon('download',37),node('h2','',uiText('No se pudo abrir la copia')),
          node('p','',uiText('Comprueba que el archivo siga disponible en Descargas.')),
          actions(uiText('Volver'),'back',()=>api.back(),api.download?uiText('Descargas'):'','download',download));
        message.querySelector('.np-primary').focus({preventScroll:true});
        return;
      }
      api.discard?.();
      retryOnline=disconnected()&&!invalid&&!!(video||currentKey||mode==='loading');
      if(opened||document.hidden){
        deferredError=true;
        clearTimeout(retryTimer);
        return;
      }
      deferredError=false;
      if(recover())return;
      if(navigator.onLine!==false)endAttempt(true);
      if(fallback())return;
      clearTimeout(retryTimer);
      setWaiting(false);
      setMode('error');
      video?.pause();
      if(!video){
        if(externalSource){
          generation=origin='';
          frame.removeAttribute('src');
        }else if(stream&&!access(stream))stream.removeAttribute('src');
      }
      message.replaceChildren(icon('signal',37),node('h2', '', uiText('No se pudo reproducir')),
        node('p', '', navigator.onLine===false?uiText('Parece que no tienes conexión.'):invalid?uiText('El vídeo disponible no coincide con la ficha. Se conservó tu posición.'):uiText('Vuelve a intentarlo en unos instantes.')),
        actions(uiText('Reintentar'), 'refresh', loadEpisode, variants.length>1||available().language?.options.length>1?uiText('Ajustes'):'', 'gear', e => openSettings(true,true,e.currentTarget)));
      message.querySelector('.np-primary')?.focus({preventScroll:true});
    }

    function unbind(binding=false) {
      if(!binding)releaseStream();
      lastLanding=null;
      if(!binding||!tvRequest?.early)finishTV(null);
      if(tvSession&&(!binding||!tvSession.early)) {
        const id=tvSession.id;
        tvSession=null;
        setHandoff(false);
        api.tvRelease?.(id,false);
        api.tvClosed?.(id);
      }
      normalRate();
      settleUntil=0;
      initialSync=null;
      pausedTarget=null;
      clearTimeout(slowSeekTimer);
      if(pendingJump!==null&&!invalid&&video&&duration()){
        checkpoint=pendingJump;
        if(lastProgress!==checkpoint&&!delegating)api.progress(item,checkpoint,duration());
      }
      cancelDownload();
      seekSince=null;
      if(!disposed)suspendPrefetch();
      clearTimeout(retryTimer);
      setWaiting(false);
      mediaEvents?.abort();
      output.release();
      delete frame.dataset.verified;
      mediaCSS?.remove();
      mediaCSS = null;
      mediaEvents = null;
      if (video) {
        report(true);
        resume=checkpoint;
        video.pause();
        if(offline){video.removeAttribute('src');video.load()}
        else if(!externalSource){
          gateFor(video)?.revoke(video);
          video.removeAttribute('data-neko-media');
        }
      }
      clearJump();
      explicitSeek=null;
      transfer.reset();
      started = false;
      video = null;
      dragging = false;
      track.classList.remove('np-dragging');
      refreshPlayback();
    }

    function bind(media) {
      if (media === video || disposed || invalid) return;
      if(wrong(media)){rejectMovie(media);return}
      retryOnline=false;
      unbind(true);
      video = media;
      const doc = video.ownerDocument;
      if(!offline&&!externalSource){
        if(!gateFor(media)?.allow(media,target=>{
          if(target===video&&!disposed)rejectMovie(target);
        })){rejectMovie(media);return}
        mediaCSS = doc.createElement('style');
        mediaCSS.textContent = mediaStyle;
        video.setAttribute('data-neko-media', '');
        (doc.head || doc.documentElement).append(mediaCSS);
        video.controls = false;
        video.playsInline = true;
        if(metrics.canPrefetch()&&video.preload!=='auto')video.preload='auto';
      }
      if(!offline)frame.dataset.verified='yes';
      video.volume = volume;
      video.muted = muted;
      video.playbackRate = speed;
      mediaEvents = new AbortController();
      output.bind(media,mediaEvents.signal);
      const on = (name, fn) => media.addEventListener(name, event=>{
        if(media!==video||invalid||!offline&&!externalSource&&!inStream(media.ownerDocument))return;
        if(wrong(media)){rejectMovie(media);return}
        fn(event);
      }, {signal: mediaEvents.signal});
      let lastTime=media.currentTime;
      const prepare = () => {
        if(media!==video||!duration())return;
        if(wrong(media)){rejectMovie(media);return}
        if (resume > 0 && video.readyState >= 1) {
          const at = resume < duration() - 0.5 ? resume : 0;
          resume = 0;
          // Protect the saved checkpoint until the decoder lands, just as
          // for a manual jump. A stale zero must not restart the next copy.
          if((!staged||Math.abs(at-video.currentTime)>1.1)&&!positionMedia(at,at>0&&!keepPaused))return;
          lastTime=at;
        }
        syncTimeline();
        if(keepPaused&&mode==='loading'&&media.readyState>=1)gestureStart(true);
      };
      const applyInitialSync=()=>{
        if(initialSync&&media===video&&media.readyState>=2){
          const {target,stop,force}=initialSync;
          initialSync=null;
          if(together()&&mode==='media')alignClock(target,stop,force);
        }
      };
      const mediaReady=()=>{applyInitialSync();pulse()};
      const playing = () => {
        if(mode==='error'||deferredError)return;
        prepare();
        if(video!==media||invalid)return;
        applyInitialSync();
        if(keepPaused){if(!media.paused)media.pause();return}
        if(!started&&!media.seeking&&globalThis.NekoMikaWatch?.admit(api.owner||item,{
          seconds:media.currentTime,duration:duration(),speed})===false){
          keepPaused=true;
          media.pause();
          gestureStart(true);
          duoAction('pause',{paused:true});
          const text=globalThis.NekoLocale?.english?'This episode now exceeds your time. Press play to continue.':
            'Ya no cabe en tu tiempo. Pulsa reproducir para continuar.';
          if(api.notice)api.notice(text);
          else{
            flashBox.setAttribute('role','status');
            flash('clock',text,4000);
          }
          return;
        }
        if(media.seeking&&bufferingMedia&&together())return;
        if(!media.seeking)attempt.play();
        started = true;
        setWaiting(false);
        clearTimeout(retryTimer);
        if (mode !== 'media') setMode('media');
        refreshPlayback();
        trackNext();
      };
      on('loadedmetadata', prepare);
      on('durationchange', prepare);
      on('playing', playing);
      on('play', () => {monitorSeek(media);refreshPlayback()});
      on('loadeddata', mediaReady);
      on('canplay', mediaReady);
      on('pause', () => {
        seekSince=null;
        settleSeek(media);
        if(!media.ended&&media.currentTime<media.duration){suspendPrefetch();stopAdvance()}
        attempt.pause();
        report(true);
        setWaiting(false);
        refreshPlayback();
      });
      on('timeupdate', () => {
        // WebKit may resume decoding at HAVE_CURRENT_DATA without issuing
        // another playing event. Require real motion, excluding seek jumps.
        const delta=media.currentTime-lastTime;
        const moving=started&&waiting&&media.readyState===2&&delta>0&&delta<1.5*speed&&
          media.currentTime-stalledAt>.15;
        const advancing=delta>0&&!media.paused&&!media.seeking&&(media.readyState>=3||moving);
        lastTime=media.currentTime;
        if(advancing&&!document.hidden){
          if(lastLanding!==null&&Math.abs(media.currentTime-lastLanding)>.5)lastLanding=null;
          settleSeek(media);
          if(!started||waiting)playing();
          else attempt.play();
          if(!offline&&video===media)attempt.observe?.(media,speed,currentKey);
        }
        if(opened)paintMetrics();
        pulse();
        trackNext();
        syncTimeline();
        report();
      });
      on('seeking',()=>{
        transfer.reset();
        monitorSeek(media);
        seekSince=media.paused||dragging||opened||document.hidden?null:activeTime();
        suspendPrefetch();
        stopAdvance();
        stalledAt=lastTime=media.currentTime;
        attempt.seek();
        pulse();
      });
      on('seeked', () => {
        // A pause followed immediately by a small scrub can arrive while
        // WebKit is still landing the pause. Apply the latest position once.
        if(pausedTarget!==null&&!media.seeking){
          const at=pausedTarget;
          pausedTarget=null;
          if(together()&&media.paused&&Math.abs(at-media.currentTime)>.075){
            seek(at);
            if(media.seeking)return;
          }
        }
        clearTimeout(slowSeekTimer);
        seekSince=null;
        stalledAt=lastTime=media.currentTime;
        settleSeek(media);
        const usable=media.readyState>=3&&(offline||metrics.ahead(media)>.1);
        if(started&&!media.paused&&usable)attempt.play();
        // A quick seek can publish its new frame before its range. Keep a
        // real wait, but avoid creating one solely from stale TimeRanges.
        if(media.paused||usable||together()&&!bufferingMedia&&media.readyState>=3)setWaiting(false);
        else if(started)setWaiting(true,true);
        pulse(true);
        trackNext();
        syncTimeline();
        report(true);
      });
      on('progress', () => {
        if(pendingJump!==null&&!media.seeking&&metrics.ahead(media,pendingJump)>=.25){
          flushJump();
          if(media!==video)return;
        }
        observeTransfer();
        if(together()&&(media.paused||refillPoint!==null))pulse();
        syncTimeline();
      });
      on('waiting', () => {
        if(media.paused||media.ended)return;
        // attempt.seek() suspends the timer until playback resumes. If playback
        // stalls again after advancing, count the interruption from that point.
        if(!media.seeking&&!document.hidden)attempt.waiting();
        if(!media.seeking||!together())setWaiting(true,true);
      });
      on('resize',()=>paintMetrics(true));
      on('volumechange', syncVolume);
      on('ended', finish);
      on('error', failed);
      syncVolume();
      prepare();
      if(video!==media||invalid)return;
      pulse();
      if (keepPaused) {
        if(!media.paused)media.pause();
      }else if (!video.paused && video.readyState >= 3) playing();
      else {
        setWaiting(true);
        if (video.paused) requestPlay();
        retryTimer = setTimeout(() => {
          if (video === media && media.paused && !media.error && mode === 'loading') gestureStart();
        }, 1600);
      }
      if (media.error) failed();
    }

    function resetSelection(){
      visited.clear();
      switching=0;
      ranked=false;
    }
    function selectRemote(){
      const rows=candidates();
      const best=firstChoice(rows);
      if(!best){origin=generation='';invalid=rows.some(row=>router.rejected(row.key,item));failed();return}
      identify(best);selectedServer=best.index;
      remoteLoad();
    }
    function changeSource(fn,row=null) {
      retryOnline=false;
      deferredError=false;
      endAttempt();
      openSettings(false);
      changingFrom=!externalSource?video:null;
      unbind();
      invalid=false;
      stream = null;
      currentKey='';
      progressAt=0;
      observedPosition=-1;
      selectingKey=externalSource?'':row?.key||'';
      completed=false;
      prepared=false;
      attempt=metrics.attempt(activeTime);
      if(row)identify(row);
      loadText.textContent=switching?uiText('Recuperando la reproducción…'):loadingLabel(format, resume>0);
      setMode('loading');
      deadline = activeTime() + 28000;
      fn();
      player.focus({preventScroll: true});
      checkFrame();
    }

    function loadLocal(){
      setMode('loading');
      if(typeof api.offlineURL!=='string'||!/^neko-media:\/\/video\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:mp4|mov|m4v)$/.test(api.offlineURL)){
        failed();
        return;
      }
      frame.playsInline=true;
      frame.preload='auto';
      frame.src=api.offlineURL;
      bind(frame);
      player.focus({preventScroll:true});
    }

    function loadEpisode() {
      if (disposed) return;
      resetSelection();
      languageReady=false;
      if (!/^[a-z0-9._-]+$/i.test(item.slug) || !/[a-z0-9]/i.test(item.slug) || !/^\d+(\.\d+)?$/.test(String(item.number))) {
        failed();
        return;
      }
      if(externalSource){
        changeSource(selectRemote);
        return;
      }
      previousDocument = access(frame);
      episode = null;
      changeSource(() => {
        frame.src = 'https://jkanime.net/' + item.slug + '/' + item.number + '/';
      });
    }

    // Disconnected frame documents can still deliver media events. Tie
    // listeners to the active stream and verify the chain at delivery time.
    function releaseStream(){
      streamEvents.abort();
      linkedFrames=new WeakSet();
      if(!disposed)streamEvents=new AbortController();
    }
    function inStream(doc){
      for(let depth=0;doc&&depth<4;depth++){
        const parent=frameByDocument.get(doc);
        if(!parent?.isConnected||access(parent)!==doc)return false;
        if(parent===stream)return parent.ownerDocument===access(frame);
        doc=parent.ownerDocument;
      }
      return false;
    }
    function watchFrame(el){
      if(!el||linkedFrames.has(el))return;
      linkedFrames.add(el);
      el.addEventListener('load',checkFrame,{signal:streamEvents.signal});
    }
    // Some viewers append their media after the iframe load event. Capture
    // non-bubbling media events and retain polling for silent replacements.
    function watchStartup(doc){
      if(linkedFrames.has(doc)||!doc.addEventListener)return;
      linkedFrames.add(doc);
      const probe=event=>{
        if(event.target?.tagName==='VIDEO'&&!video&&mode==='loading'&&!disposed&&!delegating&&inStream(doc))checkFrame();
      };
      const options={capture:true,signal:streamEvents.signal};
      doc.addEventListener('loadstart',probe,options);
      doc.addEventListener('loadedmetadata',probe,options);
      doc.addEventListener('error',event=>{
        if(video||disposed||delegating||mode!=='loading'||event.target?.tagName!=='VIDEO')return;
        if(inStream(doc)&&NekoStandby.choose(doc,limits)===event.target)failed();
      },options);
    }
    function checkFrame() {
      if (offline||disposed||delegating||mode==='error') return;
      clearTimeout(probeTimer);
      if(externalSource){
        checkDelay();
        if(disposed||delegating||mode==='error')return;
        refreshSettings();
        clearTimeout(probeTimer);
        probeTimer=setTimeout(checkFrame,950);
        return;
      }
      const doc = access(frame);
      if (doc !== previousDocument && doc?.readyState!=='loading' && doc?.querySelector('#video_box')) {
        previousDocument = null;
        episode = doc;
        if(NekoStandby.wrongEpisode(doc,item)){
          if(!invalid){invalid=true;failed()}
          return;
        }
        if(metadataDoc!==doc&&doc.readyState!=='loading'){
          metadataDoc=doc;
          try{api.metadata?.(doc);updateChapter()}catch{}
        }
        if(!languageReady&&!started&&doc.readyState!=='loading'){
          const language=doc.querySelector('#deflang');
          const desired=router.trackFor('jk');
          const requestedTrack=Array.from(language?.options||[]).find(option=>jkTrack(option)===desired);
          const last=(!item.preferredLanguage&&jkLanguage)||requestedTrack?.value||(item.preferredLanguage==='SUB'?'1':jkLanguage);
          languageReady=true;
          if(last&&language&&language.value!==last&&Array.from(language.options).some(o=>o.value===last)){
            language.value=last;
            language.dispatchEvent(new Event('change',{bubbles:true}));
            ranked=false;
            visited.clear();
          }
        }
        if(chooseInitial(candidates()))return;
        const child = doc.querySelector('#video_box iframe.player_conte')||doc.querySelector('#video_box iframe');
        if (stream !== child) {
          if (stream) {
            unbind();
            if(mode!=='loading'){
              setMode('loading');
              deadline = activeTime() + 28000;
            }
          }
          stream = child;
        }
        let current = child;
        let movie = null;
        let external = false;
        for (let depth = 0; current && depth < 4; depth++) {
          watchFrame(current);
          const inside = access(current);
          if (!inside) {
            external = true;
            break;
          }
          frameByDocument.set(inside,current);
          movie = NekoStandby.choose(inside,limits);
          if (movie) break;
          if(!video)watchStartup(inside);
          current = inside.querySelector('iframe[src]:not([src="about:blank"]):not([hidden])');
        }
        if(movie&&movie!==video&&(changingFrom===movie||rejectedMedia.has(movie))){
          // Switching servers may take time to replace the previous iframe.
          if(attempt.elapsed>4){failed();return}
        }else if(movie&&(movie.ownerDocument.readyState!=='loading'||movie.readyState)){
          changingFrom=null;
          if(wrong(movie)){rejectMovie(movie);return}
          if(movie!==video){
            if(movie.error){failed();return}
            if(NekoStandby.measured(movie,limits))bind(movie);
            else{
              watchStartup(movie.ownerDocument);
              if(!movie.muted)movie.muted=true;
              if(movie.preload!=='auto')movie.preload='auto';
            }
          }
        }
        else if (external && attempt.elapsed>2.5&&!opened){
          failed();
          return;
        }
      }
      if(mode==='error')return;
      checkDelay();
      if(disposed||delegating||mode==='error')return;
      refreshSettings();
      clearTimeout(probeTimer);
      probeTimer = setTimeout(checkFrame,mode==='loading'&&!video?145:waiting||opened?650:1800);
    }

    function showPosition(event) {
      if (!duration()) return;
      const rect = progress.getBoundingClientRect();
      if (!rect.width) return;
      // The native slider’s effective range starts at the center of its thumb.
      const thumb = parseFloat(getComputedStyle(progress).getPropertyValue('--np-knob')) || 0;
      const span = Math.max(1,rect.width-thumb);
      const part = clamp((event.clientX - rect.left - thumb/2) / span);
      const position=part*duration();
      destination.textContent=time(position);
      const offset=Math.round(position-(dragging ? dragOrigin : displayedTime()));
      distance.textContent=offset ? (offset>0?'+':'−')+time(Math.abs(offset)) : '';
      const x=part*span+thumb/2;
      const limit=mini()?Math.min(72,rect.width/2):72;
      preview.style.left = Math.min(rect.width-limit, Math.max(limit,x)) + 'px';
      track.style.setProperty('--np-position',Math.round(x)+'px');
    }

    function commitPosition(){
      const target=Number(progress.value);
      if(video&&Math.abs(target-displayedTime())>.001)seek(target,true);
    }
    watch(progress, 'pointermove', showPosition);
    watch(progress, 'pointerdown', e => {
      clearJump();
      dragOrigin=displayedTime();
      dragging = true;
      track.classList.add('np-dragging');
      showPosition(e);
      showUI();
    });
    watch(progress, 'input', () => {
      clock.textContent = time(Number(progress.value));
      updateEstimate(Number(progress.value));
      progress.style.setProperty('--np-fill', 100 * progress.value / progress.max + '%');
      progress.setAttribute('aria-valuetext', clock.textContent + uiText(' de ') + time(duration()));
      if (!dragging) commitPosition();
    });
    watch(progress, 'change', () => {
      dragging = false;
      track.classList.remove('np-dragging');
      commitPosition();
      showUI();
    });
    watch(window, 'pointerup', () => {
      if (dragging) {
        dragging = false;
        track.classList.remove('np-dragging');
        commitPosition();
        showUI();
      }
    });
    watch(window, 'pointercancel', () => {
      dragging = false;
      track.classList.remove('np-dragging');
      syncTimeline();
      showUI();
    });
    watch(level, 'input', () => setVolume(Number(level.value)));
    // Touch has no hover. Keep the controls visible between touch-down
    // and click, even if the idle timer would otherwise hide the target.
    watch(player,'pointerdown',event=>{
      if(event.target.closest?.('button,input'))showUI();
    });
    watch(player, 'pointermove', showUI);
    watch(player, 'focusin', showUI);
    watch(player, 'focusout', showUI);
    watch(player, 'pointerleave', () => { if (!player.classList.contains('np-idle')) showUI() });
    watch(player, 'click', e => {
      const path = e.composedPath();
      if (path.includes(panel) || path.includes(message) || path.some(n=>n?.tagName==='BUTTON'||n?.tagName==='DIALOG')) return;
      if (opened) {
        openSettings(false,true);
        return;
      }
      if (e.target === player || e.target === shade || e.target === center) togglePlay();
    });
    watch(window, 'resize', checkFull);
    watch(window, 'neko-full', checkFull);
    watch(window, 'neko-mini', updateMini);
    watch(window,'neko-download',download);
    watch(window,'neko-cast',()=>{
      if(disposed||delegating||!api.cast||output.opened)return;
      if(tvSession?.held){api.cast();return}
      if(opened)openSettings(false);
      if(!disposed&&!delegating)output.open();
    });
    watch(window,'neko-sync',event=>{
      if(disposed||delegating||tvSession?.held||!video)return;
      // A pending invitation may pause the current video. Only a paired
      // session can seek, change speed or resume the decoder.
      if(!together()){
        if(event.detail?.paused===true&&event.detail.waiting===true&&api.waitForRoom?.())setPaused(true);
        return;
      }
      if(dragging||!duration())return;
      const {seconds,paused:stop,speed:rate,force}=event.detail||{};
      if(!Number.isFinite(seconds)||seconds<0||typeof stop!=='boolean'||
         typeof force!=='boolean'||!rates.includes(rate))return;
      if(mode==='ended'&&seconds<duration()-.4){
        message.replaceChildren();
        setMode('media');
      }
      if(mode!=='media')return;
      const target=clamp(seconds,duration());
      // A paused room clock can arrive during the last partial frame. The
      // normal drift tolerance must not leave this decoder short of ended.
      if(stop&&seconds>=duration()&&video.currentTime>=duration()-.4&&!video.seeking){
        if(!video.ended)video.currentTime=duration();
        finish();
        return;
      }
      if(rate!==speed)setRate(rate);
      alignClock(target,stop,force);
      setPaused(stop);
      if(stop)pulse();
    });
    watch(window, 'neko-transport', event=>{
      if(disposed||delegating||tvSession?.held)return;
      const command=event.detail;
      if(command==='play'&&mode==='media'&&video){
        setPaused(false,true);
        return;
      }
      if(command==='pause'){
        if(mode!=='media'&&mode!=='loading')return;
        setPaused(true,true);
        return;
      }
      if(command==='next'||command==='previous'){
        playEpisode(command==='next'?item.next:item.prev);
        return;
      }
      if(mode!=='media'||!video)return;
      if(command==='toggle')togglePlay();
      else if(command==='forward')skip(10);
      else if(command==='rewind')skip(-10);
    });
    if(!offline)watch(frame, 'load', ()=>{
      if(externalSource && origin && !disposed && !embedded && mode==='loading') {
        embedded=true;
        sendControl('hello');
      }
      checkFrame();
    });
    watch(window,'neko-network-policy',trackNext);
    watch(window, 'pagehide', () => {report(true);endAttempt()});
    function resumeRecovery(){
      if(document.hidden||opened||disposed||delegating||mode==='ended')return;
      if(retryOnline&&!disconnected()){
        retryOnline=deferredError=false;
        loadEpisode();
      }else if(deferredError)failed();
    }
    function networkChanged(){
      updateClock();
      if(offline||disposed||delegating||mode==='ended')return;
      if(disconnected()){
        suspendPrefetch(true);
        if(mode==='loading'){
          loadText.textContent=uiText('Parece que no tienes conexión.');
          if(!video)retryOnline=true;
        }
        stalledText.textContent=uiText('Parece que no tienes conexión.');
        if(waiting)stalledText.hidden=false;
        return;
      }
      stalledText.textContent=uiText('Recuperando la reproducción…');
      if(mode==='loading')loadText.textContent=loadingLabel(format,resume>0);
      if(document.hidden||opened)return;
      // A terminal transport error needs a fresh element. If WebKit still
      // has a usable stream, keep its buffered ranges and the user's pause.
      if(retryOnline||deferredError)resumeRecovery();
      else if(mode!=='error')checkFrame();
    }
    watch(window,'offline',networkChanged);
    watch(window,'online',networkChanged);
    watch(document, 'visibilitychange', () => {
      updateClock();
      if (document.hidden){
        prefetch?.reset();
        progressAt=0;
        if(notifying)cancelAdvance();else stopAdvance();
        attempt.pause();
        return;
      }
      if(deferredError||retryOnline)resumeRecovery();
      else if(started&&video&&!video.paused&&!video.seeking&&video.readyState>=3)attempt.play();
    });
    window.addEventListener('keydown', event => {
      if (disposed || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
      if (document.querySelector('dialog[open]:not(.np-outputs)')) return;
      const key = event.key.toLowerCase();
      const target = event.composedPath()[0];
      if(key==='escape'&&guide?.open){
        event.preventDefault();
        event.stopImmediatePropagation();
        if(!event.repeat)guide.close(true);
        return;
      }
      if (target?.closest?.('.njw-dock,.njw-invite,.nci-overlay')) return;
      if(key==='escape'&&!opened&&!output.opened){
        const card=document.querySelector('.nci-overlay');
        if(card){
          event.preventDefault();
          event.stopImmediatePropagation();
          if(!event.repeat)card.querySelector('.nci-back:not([hidden]),.nci-secondary')?.click();
          return;
        }
      }
      if(tvSession?.held){
        if(key==='escape'){
          event.preventDefault();
          event.stopImmediatePropagation();
          if(!event.repeat)api.back();
        }
        return;
      }
      if(output.opened){
        if(key==='escape'){
          event.preventDefault();
          event.stopImmediatePropagation();
          output.close();
        }
        return;
      }
      if (target?.isContentEditable || target?.matches?.('textarea, select, input:not([type=range])')) return;
      if(key==='b'&&!event.repeat&&openPocket&&!document.querySelector('.nci-overlay')){event.preventDefault();openPocket();return}
      if(key==='i'&&!event.repeat){event.preventDefault();openSettings(!opened,true,quality);return}
      const keys = [' ', 'k', 'm', 'f', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'j', 'l'];
      if (key === 'tab') {
        if(opened) {
          const choices=Array.from(panel.querySelectorAll('button, summary')).filter(n=>n.offsetWidth&&!n.disabled&&!n.closest('details:not([open]) .np-choices'));
          if (target===choices.at(-1) && !event.shiftKey) {event.preventDefault();closePanel.focus();}
          if (target===closePanel && event.shiftKey) {event.preventDefault();choices.at(-1)?.focus();}
        }
        showUI();return;
      }
      if (opened && target?.nodeType===1 && options.contains(target) && ['arrowleft','arrowright','arrowup','arrowdown','home','end'].includes(key)){
        const group=target.closest('.np-choices');
        if (!group) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const items=Array.from(group.querySelectorAll('button:not(:disabled)'));
        const delta=(key==='arrowleft'||key==='arrowup') ? -1 : 1;
        const i=key==='home' ? 0 : key==='end' ? items.length-1 :
          (items.indexOf(target)+delta+items.length)%items.length;
        items[i]?.focus();
        return;
      }
      if (opened && (key.startsWith('arrow') || ['n','p','j','l'].includes(key))) return;
      if (key === ' ' && target?.matches('button:focus-visible,summary')) return;
      if (target?.tagName === 'INPUT' && key.startsWith('arrow')) return;
      if (standalone && (key === 'n' || key === 'p')) return;
      if (!['escape', 'n', 'p'].includes(key) && !(mode === 'media' && keys.includes(key))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      showUI();
      if (event.repeat && !key.startsWith('arrow')) return;
      if (key === 'escape') {
        if (opened) openSettings(false, true);
        else if (mini()) toggleMini();
        else if (notifying) cancelAdvance();
        else if (isFull) fullscreen();
        else api.back();
      } else if (key === 'n') playEpisode(item.next);
      else if (key === 'p') playEpisode(item.prev);
      else if (key === ' ' || key === 'k') togglePlay();
      else if (key === 'f') fullscreen();
      else if (key === 'm') toggleMute();
      else if (key === 'j' || key === 'arrowleft') skip(-10);
      else if (key === 'l' || key === 'arrowright') skip(10);
      else {
        setVolume((muted ? 0 : volume) + (key === 'arrowup' ? 0.05 : -0.05));
        flash(muted ? 'mute' : 'volume', Math.round(volume * 100) + '%');
      }
    }, {capture: true, signal: lifecycle.signal});
    checkFull();
    updateMini();
    if(offline)loadLocal();
    else if(!staged)loadEpisode();
    else{
      deadline=activeTime()+28000;
      currentKey=staged.key||'';
      if(currentKey)visited.add(currentKey);
      ranked=!!currentKey;
      languageReady=ranked;
      setMode('loading');
      if(staged.remote){
        variant=variants.findIndex(row=>row.lang===staged.remote.lang);
        selectedServer=variants[variant]?.entries.findIndex(row=>row.url===staged.remote.url)??-1;
        if(variant<0||selectedServer<0){
          variant=selectedServer=0;
          loadEpisode();
        }else{
          embedded=false;
          origin=new URL(staged.remote.url).origin;
          generation=crypto.randomUUID();
          delete player.dataset.connected;
          sendControl('hello');
          checkFrame();
        }
      }else checkFrame();
    }

    if(globalThis.nekoPhone){
      globalThis.NekoPhoneVideo?.attach(player, () => video, showUI, lifecycle.signal, api.notice);
    }
    return (retain=false) => {
      if (disposed) return false;
      endAttempt();
      let transport=null,position=0;
      if(retain&&!offline&&!invalid&&!wrong(video)&&pendingJump===null&&!output.active&&mode==='media'&&started&&!delegating&&video&&!video.ended&&!video.seeking&&
         video.currentTime>=2&&duration()-video.currentTime>12&&!document.hidden&&!video.error&&!deferredError){
        position=video.currentTime;
        const remote=externalSource&&adapter===video?{lang:variants[variant].lang,url:frame.src}:null;
        if(remote||!externalSource&&video.isConnected){
          transport={host,stage:player,frame,key:currentKey,remote,media:remote?null:video};
          if(remote)sendControl('hold');
        }
      }
      disposed = true;
      finishTV(null);
      if(globalThis.nekoTVControl===tvControl)delete globalThis.nekoTVControl;
      lifecycle.abort();
      clearTimeout(idleTimer);
      clearTimeout(stallTimer);
      clearTimeout(flashTimer);
      clearTimeout(probeTimer);
      clearTimeout(holdTimer);
      stopAdvance();
      unbind();
      if(transport&&api.park?.(transport,position))return true;
      frame.remove();
      player.remove();
      return false;
    };
  };
})();
