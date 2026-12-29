// One clock per viewing profile. A companion remote never owns a second clock.
// No polling, sleep inference, progress writes or presence messages.
;(()=>{
  'use strict'
  const durations=[0,15,30,45,60,90]
  const normalize=value=>durations.includes(value)?value:45
  function connect({state,en,icon,persist,current,transport}){
    let key=null,shared=false,muted=false,interval=normalize(state.checkInInterval)
    let remaining=interval*60,phase='',grace=0,sequence=Date.now()
    let anchor=null,edition=null,tv=false,pendingAt=0,visible=null,ui=null
    const view=()=>ui??=NekoCheckInUI({en,icon,configure,respond})
    function show(next=null){
      if(visible?.phase===next?.phase&&visible?.seconds===next?.seconds&&visible?.id===next?.id)return
      visible=next
      if(next||ui)view().render(next)
    }
    function display(){
      show({phase,id:sequence,shared,interval,seconds:Math.ceil(grace)})
    }
    function suspend(){
      anchor=null
      show()
    }
    function reset(minutes=interval){
      phase='';remaining=minutes*60;grace=0
      suspend()
    }
    function session(identity,oneScreen=false){
      if(key===identity)return
      ui?.destroy()
      key=identity;shared=oneScreen;edition=null;muted=false
      reset()
    }
    function configure(minutes,silence){
      if(!current()||!durations.includes(minutes))return
      const changed=interval!==minutes
      const next=!!(minutes&&key&&silence)
      if(!changed&&muted===next)return
      interval=minutes;muted=next
      reset()
      if(changed){state.checkInInterval=minutes;persist()}
    }
    function settings(){
      if(current())view().settings({interval,muted,active:!!key,
        remaining:!key||muted||!interval?null:Math.ceil(remaining)})
    }
    function pause(now){
      // An observed pause, not a timer, authorizes the resume button.
      phase='pending';pendingAt=now;grace=0
      suspend()
      if(!transport(true,tv))reset(1)
    }
    function respond(id,value){
      if(!current()||!key||!visible||id!==visible.id)return false
      if(phase==='asking'){
        if(value==='pause')pause(performance.now())
        else if(value==='off')configure(interval,true)
        else if(value==='here'||value==='later')reset(value==='later'?10:interval)
        else return false
      }else if(phase==='paused'&&(value==='resume'||value==='dismiss')){
        reset()
        if(value==='resume')transport(false,tv)
      }else return false
      return true
    }
    function pulse(sample,playing,now=performance.now()){
      if(!key||!interval||muted)return
      if(!current()||!sample||sample.privateVideo||sample.mode!=='media'||
        !Number.isFinite(sample.seconds)||!Number.isFinite(sample.duration)||sample.seconds<0||
        sample.seconds>=sample.duration||sample.seeking||sample.waiting||sample.readyState<2){
        suspend();return
      }
      if(edition!==playing||tv!==!!sample.tv){
        // Keep accumulated viewing time across episodes, never a transport
        // request or an actionable response from the previous screen.
        if(phase==='paused'||phase==='pending')reset()
        else if(phase==='asking'){grace=60;sequence++}
        suspend()
        edition=playing;tv=!!sample.tv
      }
      if(sample.paused){
        anchor=null
        if(phase==='pending'){phase='paused';sequence++}
        if(phase==='paused')display()
        else if(phase==='asking')reset()
        return
      }
      if(phase==='pending'){
        // A rejected command must not repeatedly interrupt a shared room.
        if(now-pendingAt>8000)reset(1)
        return
      }
      if(phase==='paused')reset()
      const step=NekoSharedProgress.movement(anchor,sample,now)
      anchor=step.point
      if(!step.elapsed)return
      if(phase==='asking'){
        grace=Math.max(0,grace-step.elapsed)
        if(grace<=0){pause(now);return}
      }else{
        remaining=Math.max(0,remaining-step.elapsed)
        // Don't cover credits, a vote or the transition to the next episode.
        const rate=Number.isFinite(sample.speed)?Math.max(1,Math.min(4,sample.speed)):1
        if(remaining>0||sample.duration-sample.seconds<=Math.min(70*rate,sample.duration*.15))return
        phase='asking';sequence++;grace=60
      }
      display()
    }
    return {active:()=>!!key,session,settings,pulse,respond,suspend,status:()=>visible,
      destroy(){session(null);ui?.destroy();ui=null}}
  }
  globalThis.NekoCheckIn={connect,normalize}
})()
