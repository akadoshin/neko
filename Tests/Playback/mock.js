const testing=globalThis.testing=true
const errors=[]
const originalNow=performance.now.bind(performance)
let offset=0
Object.defineProperty(performance,'now',{value:()=>originalNow()+offset})
function tick(ms) {
    offset+=ms
    q('.np-episode').dispatchEvent(new Event('load'))
}
const q=(s,d=document)=>d?.querySelector(s)
const delay=t=>new Promise(resolve=>setTimeout(resolve,t))
window.addEventListener('error',ev=>errors.push(ev.message||'error'))
window.addEventListener('unhandledrejection',ev=>errors.push(String(ev.reason)))
Object.defineProperty(document,'hidden',{get:()=>Boolean(config.hidden)})
Object.defineProperty(navigator,'onLine',{get:()=>config.online!==false})
let clicks=[],hosts=[],seen=[],dispose,config={}
let transitions=[]
const states=new MutationObserver(mutations=>{
    for(const m of mutations){
        if(m.attributeName==='hidden'&&m.target.classList.contains('np-panel')&&m.target.hidden===false)transitions.push('settings')
        if(m.attributeName==='data-mode'&&[m.oldValue,m.target.dataset.mode].includes('external'))transitions.push('external')
    }
})
states.observe(document,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['hidden','data-mode']})
const setupMedia=(frame,name)=>{
    const doc=frame.contentDocument
    const v=doc.createElement('video')
    if(config.videoURL){
      v.playsInline=true
      v.muted=true
      v.src=config.videoURL
      doc.body.append(v)
      return
    }
    const loaded=config.stuck===name?0:4
    const value=val=>({value:val,writable:true,configurable:true})
    Object.defineProperties(v,{
        paused:value(true), readyState:value(loaded), currentTime:value(0), duration:value(1410), seeking:value(false), ended:value(false),
        videoHeight:value(name==='A'?720:1080),videoWidth:value(name==='A'?1280:1920),
        buffered:value({length:1,start:()=>0,end:()=>30}),
        pause:value(function(){this.paused=true;this.dispatchEvent(new Event('pause'))}),
        play:value(function(){this.paused=false;this.dispatchEvent(new Event('play'));if(loaded)this.dispatchEvent(new Event('playing'));return Promise.resolve()})
    })
    config.airVideo?.(v)
    v.dataset.host=name
    doc.body.append(v)
    seen.push(name)
}
let token=0
Object.defineProperty(crypto,'randomUUID',{value:()=>String(++token)})
globalThis.nekoHosts=['a.invalid','b.invalid','c.invalid']
function sendSynthetic(frame,type,changes={}){
  const host=frame.dataset.testHost
  const data={channel:'neko/video',token:frame.dataset.token,type,paused:false,ended:false,seeking:false,
              duration:1240,currentTime:18,volume:0,muted:true,readyState:4,buffered:36,
              videoHeight:host==='A'?720:1080,videoWidth:host==='A'?1280:1920,...changes}
  window.dispatchEvent(new MessageEvent('message',{source:frame.contentWindow,origin:'https://'+host.toLowerCase()+'.invalid',data}))
}
Object.defineProperty(HTMLIFrameElement.prototype,'src',{
    set(path){
      if(!this.matches('.np-episode,.neko-buffer'))throw Error('Unexpected frame')
      if(config.blankFrame){
        this.srcdoc='<!DOCTYPE html><body></body>'
        return
      }
      if(config.hl){
        const host=new URL(path).hostname.split('.')[0].toUpperCase()
        this.dataset.testHost=host
        this.dataset.token=String(token)
        hosts.push(host)
        if(hosts.length>6)throw Error('Second source loop')
        this.addEventListener('load',()=>{
            sendSynthetic(this,'connected')
            if(config.connectedOnly!==host){
              sendSynthetic(this,'playing')
              sendSynthetic(this,'screened')
            }
        },{once:true})
        this.srcdoc='<!DOCTYPE html><body></body>'
        return
      }
      this.setup=()=>{
        const doc=this.contentDocument
        const root=q('#video_box',doc)
        if(config.noNative){
          for(const item of doc.querySelectorAll('.servers,#deflang option[value="2"]'))item.remove()
        }
        if(config.onlyNativeA)q('.servers.lg_1:nth-of-type(2)',doc)?.remove()
        if(config.hasExternal)root.insertAdjacentHTML('beforebegin','<button class="servers mode_external lg_1">D</button>')
        if(config.duplicate)root.insertAdjacentHTML('beforebegin','<button class="servers mode_normal lg_1">B</button>')
        const use=(name)=>{
          hosts.push(name)
          for(const b of doc.querySelectorAll('.servers'))b.classList.toggle('active',b.textContent===name)
          const child=doc.createElement('iframe')
          child.className='player_conte'
          if(name==='D'&&config.lockExternal)Object.defineProperty(child,'contentDocument',{get:()=>null})
          else child.addEventListener('load',()=>setupMedia(child,name),{once:true})
          child.srcdoc='<!DOCTYPE html><body></body>'
          root.replaceChildren(child)
        }
        for(const button of doc.querySelectorAll('.servers'))button.onclick=()=>{
          const target=button.textContent
          clicks.push(target)
          if(clicks.length>6)throw Error('Selection loop')
          use(target)
        }
        if(config.handleLanguage)q('#deflang',doc).onchange=()=>use(q('#deflang',doc).value==='2'?'C':'A')
        if(config.defaultActive!==false)use(config.initial||'A')
      }
      this.srcdoc='<!DOCTYPE html><body><select id="deflang"><option value="1">Subtítulos</option><option value="2">Doblado</option></select><button class="servers mode_normal lg_1">A</button><button class="servers mode_normal lg_1">B</button><button class="servers mode_normal lg_2">C</button><div id="video_box"></div><script>window.frameElement.setup()<\/script></body>'
    }
})
const media=()=>q('video',q('#video_box iframe',q('.np-episode')?.contentDocument)?.contentDocument)
const mode=()=>q('.np-player')?.dataset.mode
const hidden=()=>q('.np-panel')?.hidden
const server=()=>q('.servers.active',q('.np-episode')?.contentDocument)?.textContent
const fail=()=>media().dispatchEvent(new Event('error'))
const options=()=>[...document.querySelectorAll('.np-choice')].map(n=>q('span',n)?.textContent)
const clickChoice=label=>{
    const b=[...document.querySelectorAll('.np-choice')].find(n=>q('span',n)?.textContent===label)
    if(!b)throw Error('Missing '+label+' entre '+options())
    b.click()
}
const run=(samples={},params={})=>{
  dispose?.()
  offset=0;config=params
  const book=globalThis.nekoRoutes=NekoRouting.book();if(config.priority)book.priority=config.priority
  const add=(name,height=720,load=4,wait=0,fail=false)=>book.record(config.hl?(config.source||'hl')+'/sub/'+name.toLowerCase()+'.invalid':'jk/'+(name==='C'?'2':'1')+'/'+name.toLowerCase(),{at:Date.now(),height,load,wait,play:28,fail})
  for(const [name,s] of Object.entries(samples))add(name,...s)
  clicks=[];hosts=[];seen=[];transitions=[]
  const item={...params.info,slug:'local',source:config.source||(config.hl?'hl':'jk'),number:String(config.number||3),title:params.info?.title||'Prueba local'}
  if(config.hl){
    const row=server=>({server,url:'https://'+server.toLowerCase()+'.invalid/embed/demo'})
    item.embeds=config.embeds||{SUB:[row('A'),row('B')],DUB:[row('C')]}
  }
  dispose=mountPlayer(params.transport?.host||q('#host'),item,{
    download:params.download,offlineURL:params.offlineURL,startPaused:params.startPaused,journal:params.journal,checkIn:params.checkIn,
    waitForRoom:params.waitForRoom,roomEnding:params.roomEnding,
    mini:()=>{document.body.classList.toggle('mini');window.dispatchEvent(new Event('neko-mini'))},
    protectStream:params.protectStream,pulse:params.pulse,finished:params.finished,duo:params.duo,duoAction:params.duoAction,cast:params.cast,nativeCast:params.nativeCast,tvLinks:params.tvLinks,tvAttach:params.tvAttach,tvRelease:params.tvRelease,tvChapter:params.tvChapter,tvCommit:params.tvCommit,cancelTVSearch:params.cancelTVSearch,tvClosed:params.tvClosed,tvDone:params.tvDone,airplay:params.airplay,
    transport:params.transport,failedPreparation:params.failedPreparation,park:params.park,prepare:params.prepare,discard:params.discard,fallback:config.fallback,openOriginal:config.openOriginal,resume:()=>params.resume||0,autoplay:()=>!!params.autoplay,metadata:doc=>params.metadata?.(item,doc),play:item=>params.dest=item,back:()=>{},details:item=>params.opened=item,progress:(_,seconds)=>params.report?.(seconds),icon:nekoIcon})
}
