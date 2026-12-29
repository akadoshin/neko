;(() => {
  'use strict'

  const ink='#191321', plum='#433457', cream='#fff6e6', orange='#ff7944', pink='#ff7192', gold='#ffda68'
  const path=(fill,d,width=0,stroke=ink)=>
    '<path fill="'+fill+'" d="'+d+'"'+(width?' stroke="'+stroke+'" stroke-width="'+width+'"':'')+'/>'
  const line=(d,width=3,color=ink)=>path('none',d,width,color)
  const at=(x,y,angle,art)=>'<g transform="translate('+x+' '+y+') rotate('+angle+')">'+art+'</g>'
  const part=(name,art)=>'<g class="nwb-'+name+'">'+art+'</g>'
  const shine=(x,y,r,color=gold)=>at(x,y,0,part('spark','<g transform="scale('+r/10+')">'+
    path(color,'M0-11Q1-1.5 10 0Q1 1.5 0 11Q-1.5 1-10 0Q-1.5-1 0-11Z')+'</g>'))
  const heart=path(pink,'M0 12C-7 6-14 2-13-5C-12-12-4-13 0-7C5-14 13-11 13-5C14 1 8 6 0 12Z',3)+
    line('M-9-4Q-9-7-6-7',2.6,cream)
  const grin=path(ink,'M-9 13Q0 16 9 13C9 29-9 29-9 13Z')+
    path(pink,'M-5 20Q0 17 5 20Q0 25-5 20Z')
  const smile=path(ink,'M-5 13Q-6 11 0 11Q6 11 5 13L1 17Q0 18-1 17Z')
  function cat(light,wave){
    const fill=light?cream:orange
    const head=path(fill,'M-41-3Q-39-21-32-38Q-30-42-26-39Q-15-33-9-26Q0-28 10-26Q17-34 27-39Q31-41 33-36Q40-19 41-2Q44 4 44 7L34 9L43 12L41 18L32 17L38 22C22 40-21 41-38 22L-31 17L-41 18L-43 12L-34 9L-44 7Q-44 2-41-3Z',4)+
      path(light?'#f3d4c3':'#e95536','M-34 23Q-2 39 35 22Q1 46-34 23Z')+
      path(light?'#ffadad':'#e95439','M-34-15L-29-32L-18-23Q-29-21-34-15ZM34-15L29-32L18-23Q29-21 34-15Z')
    const happy=path(ink,'M7 6C8-6 25-9 29 4Q30 9 25 6Q18-1 11 7Q7 10 7 6Z')
    const eyes=light?happy+'<g transform="scale(-1 1)">'+happy+'</g>'+
      line('M-30 11L-28 16M-24 10L-22 15M22 15L24 10M28 16L30 11',3,pink):
      shine(-17,2,15,cream)+happy
    return head+eyes+(wave?grin:smile)
  }
  const table=path(plum,'M29 88L210 86L226 100Q228 105 217 106L21 109Q12 108 16 102Z',4)+
    line('M24 100L33 92H57M190 90H208L218 99',2,'#9176b4')+
    line('M32 115L174 112M183 112H204',2.4,'#86658f')
  const remote=at(119,98,-10,
    path('#a98adb','M-21-7H17Q21-7 22-3L25 5Q25 9 21 9H-18Q-23 9-23 5L-25-3Q-26-7-21-7Z',3.4)+
    path(plum,'M-21 4H22L23 6H-20Z')+
    line('M-18-1H-15',4,pink)+line('M-7-1H-5M2-1H4M11-1H13',3,ink))
  const paw=path(cream,'M-11 6C-16-2-8-10 0-9Q12-9 12 2C12 8 7 10-4 10Q-10 10-11 6Z',3.6)+
    line('M-4 8V4M3 8V4',2.1)
  function mug(light){
    const fill=light?gold:pink
    return '<g transform="scale('+(light?1:-1)+' 1)">'+
      line('M14-9C30-15 29 8 16 7',9)+line('M14-9C30-15 29 8 16 7',3,fill)+
      path(fill,'M-17-15H17L15 5Q14 15 1 15H-2Q-15 15-16 4Z',3.5)+
      path(light?'#ffa04b':'#e54b71','M-13 0Q-10 10 10 9Q-10 17-13 0Z')+
      path(ink,'M0 7C-16-4-5-10 0-5C6-10 15-3 0 7Z')+
      part('steam',line('M15-22C23-26 20-32 24-38',3.6,cream))+'</g>'
  }
  const wavePaw=part('paw',
    path(orange,'M-5 19L-17-6C-20-14-15-19-10-17C-10-25 1-26 3-19C10-25 17-18 14-11C21-11 23-2 18 3L14 19Z',4)+
    path(cream,'M-8-8C-10-13-16-11-13-5C-10-1-6-4-8-8ZM-1-10C4-10 3-19-2-18C-6-17-6-10-1-10ZM11-12C8-16 3-9 6-6C9-4 13-9 11-12ZM-4-2Q1-6 5-2C20 12-13 16-4-2Z'))
  function pair(wave){
    const pose=wave?at(41,75,-22,wavePaw)+line('M22 35L16 25M17 47L7 44',4,gold):
      at(50,90,-4,mug(false))
    return (wave?'':shine(11,52,8))+shine(28,18,6,cream)+shine(219,32,12)+shine(231,43,5,cream)+
      at(79,51,wave?-4:8,cat(false,wave))+at(161,52,-8,cat(true,wave))+
      at(121,17,wave?12:-8,heart)+shine(134,10,5,cream)+
      table+(wave?path(orange,'M38 74Q49 110 80 100L91 85L62 81Z',4):'')+remote+at(85,94,6,paw)+at(154,93,-3,paw)+pose+at(190,89,4,mug(true))
  }
  const cup=line('M14 14Q10 10 15 5M25 13Q21 9 26 4',4,cream)+
    line('M34 23Q46 19 44 29Q43 35 34 35',5,gold)+
    path(gold,'M3 18H37L35 35Q34 45 20 45Q6 45 5 35Z',2.5)+
    path(ink,'M20 39C3 27 15 21 20 27C26 21 36 28 20 39Z')
  globalThis.NekoWatchBreakArt=(mode='tea',width=140)=>{
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    const single=mode==='cup'
    svg.setAttribute('class','nwb-art')
    svg.setAttribute('aria-hidden','true')
    svg.setAttribute('focusable','false')
    svg.setAttribute('width',width)
    svg.setAttribute('height',single?width:width/2)
    svg.setAttribute('viewBox',single?'0 0 48 48':'0 0 240 120')
    svg.setAttribute('stroke-linecap','round')
    svg.setAttribute('stroke-linejoin','round')
    svg.innerHTML=single?cup:pair(mode==='wave')
    return svg
  }
})()
