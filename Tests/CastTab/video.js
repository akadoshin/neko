'use strict'
// Fuente de prueba en memoria. No se abre el selector de ventanas.
const canvas=document.createElement('canvas')
canvas.width=320
canvas.height=180
const ctx=canvas.getContext('2d')
const fixture=canvas.captureStream(0)
const track=fixture.getVideoTracks()[0]
let surface='window'
const originalSettings=track.getSettings.bind(track)
track.getSettings=()=>({...originalSettings(),displaySurface:surface})
Object.defineProperty(navigator,'mediaDevices',{value:{getDisplayMedia:async()=>fixture}})
// PRUEBAS
;(async()=>{
  const output=document.createElement('output')
  output.id='testResult'
  let n=0
  const ok=(b,msg)=>{if(!b)throw Error(msg);n++}
  const el=id=>document.getElementById(id)
  const frame=async()=>{
    ctx.fillStyle='#ff784c'
    ctx.fillRect(0,0,320,180)
    track.requestFrame()
    await new Promise(r=>setTimeout(r,30))
  }
  try{
    el('pick').click()
    const v=el('picture')
    for(let i=0; i<65&&(v.hidden||v.readyState<2); i++)await frame()
    ok(!v.hidden&&v.srcObject===fixture,'renderizado de MediaStream local')
    ok(v.videoWidth===320&&v.videoHeight===180&&!v.paused&&v.muted,'imagen real sin audio')
    el('clean').click()
    await frame()
    ok(v.clientWidth===innerWidth&&v.clientHeight===innerHeight,'reproducción sin controles')
    surface='monitor'
    await new Promise(r=>setTimeout(r,1150))
    ok(v.srcObject===null&&v.hidden&&track.readyState==='ended','interrupción si cambia la superficie')
    output.textContent='OK '+n+' · MediaStream de lienzo local'
  }catch(e){output.textContent='FALLO '+e.message}
  track.stop()
  document.body.replaceChildren(output)
})()
