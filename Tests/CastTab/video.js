'use strict'
// In-memory test source. The window picker stays closed.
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
// TESTS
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
    ok(!v.hidden&&v.srcObject===fixture,'local MediaStream rendering')
    ok(v.videoWidth===320&&v.videoHeight===180&&!v.paused&&v.muted,'real image without audio')
    el('clean').click()
    await frame()
    ok(v.clientWidth===innerWidth&&v.clientHeight===innerHeight,'playback without controls')
    surface='monitor'
    await new Promise(r=>setTimeout(r,1150))
    ok(v.srcObject===null&&v.hidden&&track.readyState==='ended','interruption if the surface changes')
    output.textContent='OK '+n+' · Local canvas MediaStream'
  }catch(e){output.textContent='FAIL '+e.message}
  track.stop()
  document.body.replaceChildren(output)
})()
