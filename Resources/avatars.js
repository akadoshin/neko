;(() => {
  'use strict'
  const colors=['#ff744a','#ff85b2','#b794ff','#71aaff','#4cdcc9','#a0dc65','#ffca56','#ff6579']
  const labels=['Neko','Mochi','Sombra','Rayo','Yuki','Miso','Kitsu','Mika']
  const ink='#1c1528',rice='#fff6e7',peach='#ff947f',sun='#ffce56',night='#302843'
  const p=(fill,d,w=0,stroke=ink)=>'<path fill="'+fill+'" d="'+d+'"'+(w?' stroke="'+stroke+'" stroke-width="'+w+'"':'')+'/>'
  const line=(d,w=3,c=ink)=>p('none',d,w,c)
  const oval=(x,y,rx,ry,c,w=0)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+c+'" stroke="'+ink+'" stroke-width="'+w+'"/>'
  const g=(body,transform)=>'<g transform="'+transform+'">'+body+'</g>'
  const both=body=>body+g(body,'translate(120 0) scale(-1 1)')
  const star=(x,y,r,c=rice)=>g(p(c,'M0-10Q1-1 10 0 1 1 0 10-1 1-10 0-1-1 0-10Z'),'translate('+x+' '+y+') scale('+(r/10)+')')
  const studs=(x,y)=>Array.from({length:4},(_,i)=>Array.from({length:4-i},(_,j)=>oval(x+i*5,y+j*5,1.85-i*.3,1.85-i*.3,ink)).join('')).join('')
  const base=a=>'<rect width="120" height="120" rx="22" fill="'+a+'"/>'+
    p('#fff4','M0 22Q1 1 22 0H74L0 63V49L33 20 0 44Z')+
    p('#18102724','M0 86 120 37V98Q119 119 98 120H22Q1 119 0 98Z')+
    '<g opacity=".23">'+studs(91,7)+g(studs(91,7),'rotate(180 60 60)')+'</g>'+
    p('#fff6','M0 70 36 53 0 77ZM120 78 89 90 120 84Z')
  const face=(d,coat,patterns='')=>p(coat,d)+patterns+line(d,3.8)
  const neck=(fur,a)=>p(fur,'M28 118Q31 94 49 89H71Q89 94 92 118Z',3.6)+
    p(a,'M30 91Q60 104 90 91L85 105Q61 115 35 105Z',3.5)
  const ears=c=>both(p(c,'M21 24 23 46 38 35Z'))
  const blush=both(oval(29,79,8,4,'#ff8878'))
  const nose=p(ink,'M55 72Q60 70 65 72Q63 77 60 77T55 72')
  const grin=(c=ink)=>line('M50 78Q52 85 60 79 68 85 70 78',3.2,c)
  const masks=[
    a=>neck(ink,a)+
      p(a,'M35 95 7 85 17 102 8 112 36 105Z',3)+line('M38 101Q51 108 71 104',2,rice)+
      face('M10 76 17 19Q18 12 25 16L46 29Q60 26 74 29L95 16Q102 12 103 19L110 76 101 79 108 83Q95 101 60 103 25 101 12 83L19 79Z',ink,
        p('#393249','M18 54 22 20 44 34Q60 29 75 34L96 21 74 40Q44 32 18 54')+
        both(p('#3b344d','M12 75 27 72 20 76 33 79 16 82Z')))+
      both(p(rice,'M24 54Q44 53 51 70 28 75 24 54')+p(a,'M32 56 41 60 44 69Q34 68 32 56'))+
      grin(rice)+star(88,38,13)+star(99,47,5,sun),
    a=>neck(rice,a)+
      face('M14 53 13 23Q13 12 23 17L44 31Q59 25 75 31L96 20Q105 16 104 27L103 55Q120 80 99 95 86 106 58 105 5 104 8 71Q8 61 14 53Z',rice,
        p('#f1d0c8','M9 72Q22 95 58 96T111 71Q112 104 59 105T9 72'))+
      ears(peach)+blush+
      oval(40,63,10,13,ink)+oval(40,69,6,5,'#9a6173')+oval(43,58,4,4,rice)+
      line('M70 66Q78 53 90 61M87 60 91 56',4.8)+
      p(ink,'M48 76Q53 79 60 75 67 79 71 76Q69 92 59 92 50 92 48 76')+
      p(peach,'M53 85Q60 81 66 85 60 95 53 85')+
      Array.from({length:5},(_,i)=>g(oval(86,22,7.8,10,a,2.6),'rotate('+i*72+' 86 32)')).join('')+oval(86,32,6,6,sun,2.6),
    a=>neck(night,a)+
      p(night,'M32 49 7 39 17 62 4 67 26 71Z',3)+
      face('M13 63 21 14 46 30 56 24 54 30Q63 26 77 31L98 13 106 60 112 80 101 79 108 86 74 105 42 104 12 86 20 79 9 80Z','#47365d',
        ears(ink)+p(ink,'M12 55H107L105 84H15Z'))+
      p(a,'M15 42Q60 35 104 42L107 56Q62 52 13 56Z',3.3)+
      p('#ffefc5','M63 33A11 11 0 1 0 73 47Q59 49 63 33Z',2.6)+
      both(p(sun,'M23 59 53 68Q32 79 23 59')+p(ink,'M33 61 42 63 39 72Z'))+
      p(night,'M18 82 60 73 102 82 88 98 61 107 34 98Z',3.6)+
      line('M30 86 59 80M34 91 48 88',2.6,a)+p(rice,'M87 69 76 84 82 82 77 91 93 75 86 76Z'),
    a=>neck('#39354b',a)+
      face('M14 60 18 18Q19 11 24 14L44 29Q66 21 76 31L97 16Q103 12 103 22L107 58 113 72 102 74 110 81Q95 104 58 102 20 101 10 78L17 76 9 70Z',rice,
        p('#dd7145','M15 57 18 15 46 29 60 26 49 54 32 70Z')+p('#39354b','M60 26 76 31 102 15 107 60 84 68 66 56Z'))+
      ears(ink)+p(a,'M36 23 23 43 33 41 26 54 48 33 38 35 45 23Z',2.6)+
      both(p(ink,'M11 49 58 53 52 71Q27 83 18 62Z',3)+
        p(a,'M20 53 49 56 30 65 36 58 24 59Z')+line('M40 54 27 65',2,rice))+
      line('M52 57H68',6)+line('M49 83Q64 90 75 79',3.6)+p(rice,'M65 86 71 83 70 91Z',2),
    a=>neck(rice,a)+
      face('M14 57 21 18Q22 10 27 15L45 28Q60 24 75 28L93 15Q98 11 99 18L106 57V82Q94 98 60 102 26 98 14 82Z','#ddf6f2',
        ears('#89a4be')+both(p('#93bbd6','M19 60 43 30 52 27 43 48 31 46 21 69Z')))+
      line('M13 74C10 10 110 10 107 74',9,ink)+line('M13 71C10 9 110 9 107 71',4,a)+
      both(p(a,'M9 58Q13 54 20 57L25 85Q20 92 12 87 5 82 6 69Z',3.7)+line('M14 64 17 79',4,rice))+
      both(line('M31 63Q38 53 47 65',4.4)+oval(35,74,6.8,3.6,peach))+
      p(ink,'M46 70Q60 75 74 70Q71 93 60 93T46 70Z')+
      p(peach,'M52 83Q60 79 68 83 61 97 52 83')+
      star(49,42,6,'#6994bd')+star(61,39,4,'#6994bd')+star(106,33,8),
    a=>neck('#dc8960',a)+
      face('M14 56Q15 20 23 20L43 34Q59 27 79 34L97 20Q105 22 106 56L113 72 105 74 109 83Q97 104 60 105T11 83L15 74 7 72Z','#f5bb75',
        ears('#b86b48')+both(p('#b46041','M12 60 29 65 10 67ZM12 78 29 76 16 86Z'))+
        p('#b46041','M40 33 50 51 52 31H58L64 49 70 32Z')+
        p(rice,'M25 90Q28 71 46 71T60 74Q76 66 87 76L98 94Q60 115 25 96Z'))+
      both(line('M26 63Q36 70 47 62',4.6))+nose+grin()+
      p('#acf3ff','M68 82 74 91Q76 100 69 100 63 99 65 92Z',2.4)+
      p(a,'M50 31Q45 10 77 7 84 33 50 31Z',3.4)+line('M46 37 67 18',3)+line('M64 20 71 20',1.8),
    a=>neck('#f1953e','#cc3c39')+oval(60,109,9,8,sun,2.5)+line('M54 108H66M60 109V115',2.2)+
      face('M12 58 15 12Q15 8 20 12L45 32 57 27 55 32 67 24 68 31 78 30 100 12Q105 8 105 14L108 58 114 72 105 71 111 81 99 80 104 88Q93 98 60 103 25 98 16 88L21 80 9 81 15 71 6 72Z','#fb953c',
        both(p('#963a37','M22 21 24 44 37 34Z'))+
        p(rice,'M11 65Q31 81 53 57L60 38 67 57Q89 81 109 65L105 71 111 81 99 80 104 88Q93 98 60 103 25 98 16 88L21 80 9 81 15 71Z'))+
      both(p(ink,'M21 49 31 55Q44 52 52 67 29 74 21 49Z')+p(a,'M33 58Q41 58 45 65 36 66 33 58')+
        p('#db4935','M18 69 39 76 23 75ZM23 78 43 80 30 84Z'))+
      p('#c43e34','M60 40 53 51 60 62 67 51Z')+nose+grin(),
    a=>neck('#353058',a)+
      face('M10 66 17 21Q18 14 23 18L44 31 57 22 56 28 73 25 76 31 96 17Q102 13 103 22L110 66 114 78 104 78 109 85 92 98 70 104H50L28 98 11 85 16 78 6 78Z',night,
        both(p('#8872ed','M20 21 23 47 39 34Z'))+p('#65539d','M11 63 42 34 56 26 49 39 74 29 69 41 84 36 108 66 75 46 49 48 27 52Z')+
        p(rice,'M13 78Q33 88 46 77 60 67 74 77 87 88 107 78L105 81 109 85 92 98 70 104H50L28 98 11 85Z'))+
      both(oval(38,62,14,15,ink)+oval(38,64,10,11,a)+star(38,61,10)+oval(33,69,1.7,1.7,rice)+
        p(a,'M19 85 27 79 24 87 33 81 30 88Z'))+
      g(grin(),'translate(0 4)')+star(60,44,14,sun)+star(60,44,7)+
      p('#fffdf7','M9 43Q0 22 55 17 105 12 114 30 116 35 107 40L107 36Q123 23 78 22 23 20 12 38Z',1.6)+
      star(83,18,12,sun)+star(83,18,6)+star(103,45,7,rice)
  ]
  function draw(avatar=0,color=0,size=40){
    const index=Number.isInteger(avatar)&&avatar>=0&&avatar<8?avatar:0
    const accent=Number.isInteger(color)&&color>=0&&color<8?colors[color]:colors[0]
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    for(const [k,v] of Object.entries({class:'neko-avatar',viewBox:'0 0 120 120',width:size,height:size,
      'aria-hidden':'true',focusable:'false','stroke-linejoin':'round','stroke-linecap':'round'}))svg.setAttribute(k,String(v))
    svg.innerHTML=base(accent)+masks[index](accent)
    return svg
  }
  globalThis.NekoAvatars={colors,labels,draw}
})()
