;(() => {
  'use strict'
  const colors=['#ff744a','#ff85b2','#b794ff','#71aaff','#4cdcc9','#a0dc65','#ffca56','#ff6579']
  const collections=[
    {es:'Originales',en:'Originals',names:['Neko','Mochi','Sombra','Rayo','Yuki','Miso','Kitsu','Mika']},
    {es:'Fantasía',en:'Fantasy',names:['Rune','Oni','Umi','Haku','Kumo','Vesper','Sol','Mori']},
    {es:'Café',en:'Café',names:['Panko','Ichigo','Boba','Latte','Matcha','Melon','Purin','Toast']}
  ]
  const labels=collections.flatMap(set=>set.names)
  const defaultColor=index=>index%colors.length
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
  const motion=(part,body)=>'<g class="nv-'+part+'">'+body+'</g>'
  const spark=(...args)=>motion('charm',star(...args))
  const mikaEye=a=>oval(38,62,14,15,ink)+oval(38,64,10,11,a)+star(38,61,10)+oval(33,69,1.7,1.7,rice)
  const masks=[
    a=>neck(ink,a)+
      p(a,'M35 95 7 85 17 102 8 112 36 105Z',3)+line('M38 101Q51 108 71 104',2,rice)+
      face('M10 76 17 19Q18 12 25 16L46 29Q60 26 74 29L95 16Q102 12 103 19L110 76 101 79 108 83Q95 101 60 103 25 101 12 83L19 79Z',ink,
        p('#393249','M18 54 22 20 44 34Q60 29 75 34L96 21 74 40Q44 32 18 54')+
        both(p('#3b344d','M12 75 27 72 20 76 33 79 16 82Z')))+
      motion('eyes',both(p(rice,'M24 54Q44 53 51 70 28 75 24 54')+p(a,'M32 56 41 60 44 69Q34 68 32 56')))+
      grin(rice)+motion('charm',star(88,38,13)+star(99,47,5,sun)),
    a=>neck(rice,a)+
      face('M14 53 13 23Q13 12 23 17L44 31Q59 25 75 31L96 20Q105 16 104 27L103 55Q120 80 99 95 86 106 58 105 5 104 8 71Q8 61 14 53Z',rice,
        p('#f1d0c8','M9 72Q22 95 58 96T111 71Q112 104 59 105T9 72'))+
      ears(peach)+blush+
      motion('eyes',oval(40,63,10,13,ink)+oval(40,69,6,5,'#9a6173')+oval(43,58,4,4,rice)+
      line('M70 66Q78 53 90 61M87 60 91 56',4.8))+
      p(ink,'M48 76Q53 79 60 75 67 79 71 76Q69 92 59 92 50 92 48 76')+
      p(peach,'M53 85Q60 81 66 85 60 95 53 85')+
      motion('orbit',Array.from({length:5},(_,i)=>g(oval(86,22,7.8,10,a,2.6),'rotate('+i*72+' 86 32)')).join('')+oval(86,32,6,6,sun,2.6)),
    a=>neck(night,a)+
      p(night,'M32 49 7 39 17 62 4 67 26 71Z',3)+
      face('M13 63 21 14 46 30 56 24 54 30Q63 26 77 31L98 13 106 60 112 80 101 79 108 86 74 105 42 104 12 86 20 79 9 80Z','#47365d',
        ears(ink)+p(ink,'M12 55H107L105 84H15Z'))+
      p(a,'M15 42Q60 35 104 42L107 56Q62 52 13 56Z',3.3)+
      p('#ffefc5','M63 33A11 11 0 1 0 73 47Q59 49 63 33Z',2.6)+
      motion('eyes',both(p(sun,'M23 59 53 68Q32 79 23 59')+p(ink,'M33 61 42 63 39 72Z')))+
      p(night,'M18 82 60 73 102 82 88 98 61 107 34 98Z',3.6)+
      line('M30 86 59 80M34 91 48 88',2.6,a)+motion('charm',p(rice,'M87 69 76 84 82 82 77 91 93 75 86 76Z')),
    a=>neck('#39354b',a)+
      face('M14 60 18 18Q19 11 24 14L44 29Q66 21 76 31L97 16Q103 12 103 22L107 58 113 72 102 74 110 81Q95 104 58 102 20 101 10 78L17 76 9 70Z',rice,
        p('#dd7145','M15 57 18 15 46 29 60 26 49 54 32 70Z')+p('#39354b','M60 26 76 31 102 15 107 60 84 68 66 56Z'))+
      ears(ink)+motion('charm',p(a,'M36 23 23 43 33 41 26 54 48 33 38 35 45 23Z',2.6))+
      motion('swing',both(p(ink,'M11 49 58 53 52 71Q27 83 18 62Z',3)+
        p(a,'M20 53 49 56 30 65 36 58 24 59Z')+line('M40 54 27 65',2,rice))+
      line('M52 57H68',6))+line('M49 83Q64 90 75 79',3.6)+p(rice,'M65 86 71 83 70 91Z',2),
    a=>neck(rice,a)+
      face('M14 57 21 18Q22 10 27 15L45 28Q60 24 75 28L93 15Q98 11 99 18L106 57V82Q94 98 60 102 26 98 14 82Z','#ddf6f2',
        ears('#89a4be')+both(p('#93bbd6','M19 60 43 30 52 27 43 48 31 46 21 69Z')))+
      line('M13 74C10 10 110 10 107 74',9,ink)+line('M13 71C10 9 110 9 107 71',4,a)+
      motion('beat',both(p(a,'M9 58Q13 54 20 57L25 85Q20 92 12 87 5 82 6 69Z',3.7)+line('M14 64 17 79',4,rice)))+
      both(line('M31 63Q38 53 47 65',4.4)+oval(35,74,6.8,3.6,peach))+
      p(ink,'M46 70Q60 75 74 70Q71 93 60 93T46 70Z')+
      p(peach,'M52 83Q60 79 68 83 61 97 52 83')+
      star(49,42,6,'#6994bd')+star(61,39,4,'#6994bd')+motion('charm',star(106,33,8)),
    a=>neck('#dc8960',a)+
      face('M14 56Q15 20 23 20L43 34Q59 27 79 34L97 20Q105 22 106 56L113 72 105 74 109 83Q97 104 60 105T11 83L15 74 7 72Z','#f5bb75',
        ears('#b86b48')+both(p('#b46041','M12 60 29 65 10 67ZM12 78 29 76 16 86Z'))+
        p('#b46041','M40 33 50 51 52 31H58L64 49 70 32Z')+
        p(rice,'M25 90Q28 71 46 71T60 74Q76 66 87 76L98 94Q60 115 25 96Z'))+
      both(line('M26 63Q36 70 47 62',4.6))+nose+grin()+
      motion('beat',p('#acf3ff','M68 82 74 91Q76 100 69 100 63 99 65 92Z',2.4))+
      motion('swing',p(a,'M50 31Q45 10 77 7 84 33 50 31Z',3.4)+line('M46 37 67 18',3)+line('M64 20 71 20',1.8)),
    a=>neck('#f1953e','#cc3c39')+motion('swing',oval(60,109,9,8,sun,2.5)+line('M54 108H66M60 109V115',2.2))+
      face('M12 58 15 12Q15 8 20 12L45 32 57 27 55 32 67 24 68 31 78 30 100 12Q105 8 105 14L108 58 114 72 105 71 111 81 99 80 104 88Q93 98 60 103 25 98 16 88L21 80 9 81 15 71 6 72Z','#fb953c',
        both(p('#963a37','M22 21 24 44 37 34Z'))+
        p(rice,'M11 65Q31 81 53 57L60 38 67 57Q89 81 109 65L105 71 111 81 99 80 104 88Q93 98 60 103 25 98 16 88L21 80 9 81 15 71Z'))+
      motion('eyes',both(p(ink,'M21 49 31 55Q44 52 52 67 29 74 21 49Z')+p(a,'M33 58Q41 58 45 65 36 66 33 58')))+
      both(p('#db4935','M18 69 39 76 23 75ZM23 78 43 80 30 84Z'))+
      p('#c43e34','M60 40 53 51 60 62 67 51Z')+nose+grin(),
    a=>neck('#353058',a)+
      face('M10 66 17 21Q18 14 23 18L44 31 57 22 56 28 73 25 76 31 96 17Q102 13 103 22L110 66 114 78 104 78 109 85 92 98 70 104H50L28 98 11 85 16 78 6 78Z',night,
        both(p('#8872ed','M20 21 23 47 39 34Z'))+p('#65539d','M11 63 42 34 56 26 49 39 74 29 69 41 84 36 108 66 75 46 49 48 27 52Z')+
        p(rice,'M13 78Q33 88 46 77 60 67 74 77 87 88 107 78L105 81 109 85 92 98 70 104H50L28 98 11 85Z'))+
      motion('eyes',both(mikaEye(a)))+
      both(p(a,'M19 85 27 79 24 87 33 81 30 88Z'))+
      motion('smile',g(grin(),'translate(0 4)'))+star(60,44,14,sun)+star(60,44,7)+
      p('#fffdf7','M9 43Q0 22 55 17 105 12 114 30 116 35 107 40L107 36Q123 23 78 22 23 20 12 38Z',1.6)+
      motion('orbitStar',star(83,18,12,sun)+star(83,18,6))+spark(103,45,7,rice),
    a=>neck('#473273',a)+
      face('M14 59 16 30 43 38Q60 32 78 38L101 28 106 62Q120 86 99 95 59 116 20 95 2 84 14 59Z',rice,
        p('#edc9da','M11 80Q28 105 67 97 100 93 110 72 112 102 60 105 14 104 11 80'))+
      blush+motion('eyes',oval(39,67,9,12,ink)+oval(39,72,5,4,'#9570df')+oval(42,63,3.5,3.5,rice)+
        line('M72 69Q80 58 91 65L94 61',4.4))+g(grin(),'translate(0 4)')+
      motion('swing',p('#493779','M25 45 49 13 84 5Q91 4 93 11L98 23 79 17 91 44Z',3.6)+
        p('#9271db','M41 29 51 15 75 10 57 18 66 17Z')+
        p(a,'M34 31Q65 23 87 33L90 44 27 45Z',3)+
        p(night,'M4 53Q5 43 47 37 101 31 115 47 119 53 106 54 63 48 14 60 2 62 4 53Z',3.6)+
        line('M11 51Q22 45 49 42',2,'#af8aea')+
        p(sun,'M72 22A14 14 0 1 0 86 40Q68 40 72 22Z',2.4))+
      spark(87,29,7)+motion('charm',star(17,23,10,sun)+star(19,20,4)),
    a=>neck(night,a)+
      face('M11 65 7 24Q7 20 13 22L39 33 55 24 54 30 68 21 65 29 81 32 108 21Q113 19 112 26L109 64 115 77 105 75 112 85 97 84Q91 99 61 106 28 100 22 85L8 86 15 75 4 77Z','#e74b42',
        both(p('#632439','M14 30 18 54 33 39Z M11 66 29 77 13 74 19 81 37 84 21 56Z'))+
        p('#ff8e54','M32 42 57 34 52 47 72 33 85 43 66 41 60 55 55 42Z'))+
      both(p(sun,'M26 43Q18 27 30 6 33 23 47 32T26 43Z',3.4)+line('M27 29 36 26M30 36 42 32',2.2,'#ba5b38'))+
      motion('eyes',both(p(ink,'M19 48 54 60Q49 76 32 68 23 63 19 48')+p(sun,'M29 56 48 62Q35 70 29 56')+p(ink,'M35 57 42 59 38 65Z')))+
      p(ink,'M35 77Q61 85 86 76 79 96 60 96 44 96 35 77Z')+
      p('#ff8878','M46 88Q63 82 75 87 61 100 46 88')+both(p(rice,'M40 79 51 81 47 90Z',2))+
      motion('beat',p(a,'M54 46Q39 33 58 13L59 26Q70 15 66 7 90 30 62 46Z',2.8)+p(rice,'M57 41Q53 35 60 30L61 36 68 29Q67 39 57 41')),
    a=>neck('#3481a6',a)+
      both(p('#60f6ed','M28 57 4 46 9 61 2 65 16 87 34 74Z',3.4)+line('M10 55 20 65M10 68 18 71',2.2,'#2288aa'))+
      face('M17 57 20 17Q20 12 26 16L46 29Q61 24 75 29L95 16Q100 13 100 20L104 59Q120 99 60 105 2 100 17 57Z','#367cbc',
        ears('#7dffef')+p('#c0fff1','M15 67Q26 86 43 76L60 60 77 76Q94 85 105 67 110 102 60 105 7 101 15 67')+
        both(line('M20 82 31 86M24 89 34 92',2.6,'#328bbd')))+
      motion('eyes',both(oval(37,60,13,15,ink)+oval(37,65,9,8,'#48cfd6')+oval(37,60,7,8,ink)+oval(33,55,4,4,rice)+oval(42,64,2,2,rice)))+
      g(grin(),'translate(0 4)')+motion('swing',p(a,'M54 39Q26 36 41 23 38 33 54 27 39 12 60 6 80 12 67 27 82 33 80 22 94 36 66 39Z',3.2)+oval(60,36,9,9,'#ffdcad',3)+oval(57,33,3,3,rice))+
      motion('beat',oval(11,33,7,7,'#b9f4ff',2.4)+oval(9,31,2,2,rice)+oval(106,12,4,4,rice,2.2)+star(89,44,7)),
    a=>neck('#bf464d',a)+
      face('M10 62 17 13Q18 9 23 12L45 28Q60 24 75 28L97 12Q102 9 103 13L110 62 113 77 104 76 109 83 76 102 60 105 44 102 11 83 16 76 7 77Z',rice,
        ears('#c44155')+both(p('#dd3f40','M16 51 33 43 43 47 32 49 23 58Z M13 66 36 74 15 72Z M18 79 41 81 26 85Z')))+
      line('M15 41Q55 26 105 41',4,'#af3237')+
      motion('eyes',p(ink,'M20 54Q43 48 54 64 29 73 20 54')+p(sun,'M30 57Q42 56 47 63 31 65 30 57')+p(ink,'M34 55 41 56 37 65Z')+
        line('M70 63Q79 52 96 54',4))+
      nose+grin()+motion('swing',g(p('#ffdb9b','M67 30H93V72L81 81 67 72Z',3)+
        line('M73 44H87M80 39V58M73 53H87M73 53 87 67M87 53 73 67',2.9,'#be3341')+oval(80,30,5,5,sun,2.7),'translate(2 -2) rotate(5 80 30)'))+
      motion('charm',p(a,'M60 19 50 33 60 48 70 33Z',2.8)+star(60,33,7))+spark(101,74,7,sun),
    a=>neck('#44457c',a)+
      face('M14 60 10 19Q10 15 16 17L44 32H78L104 17Q110 15 110 21L106 59 114 68 108 70Q120 90 90 98 58 112 29 98 1 92 12 70L6 69Z','#64578d',
        both(p('#e9c6fd','M17 25 21 47 36 35Z'))+p('#e7ddff','M11 79Q26 85 40 76 60 63 79 76 99 85 109 79 108 103 60 105 11 100 11 79'))+
      motion('eyes',both(line('M25 60 44 68 27 72',4.2)))+blush+oval(60,83,6,8,ink)+oval(60,86,4,3,peach)+
      motion('beat',p(rice,'M29 50C9 39 24 19 39 25 40 5 65-2 76 18 92 12 99 26 95 33 113 49 88 60 79 51 70 57 54 56 49 49Q39 55 29 50Z',3.6)+
        p('#c4c0ee','M24 38Q35 49 49 39 57 53 78 43 88 51 99 40 99 56 79 49 64 57 49 47 32 54 24 38'))+
      motion('charm',p(sun,'M57 22 77 22 63 39 76 38 48 71 55 49 44 50Z',3))+spark(18,43,9,sun)+spark(103,58,8),
    a=>neck(night,a)+
      both(p('#bc305b','M38 83 4 76 23 110 55 116Z',3.5)+p(night,'M36 26Q11 3 3 20L9 40 19 35 22 49 40 45Z',3.5)+
        p('#b65580','M8 22Q23 22 29 36L19 30 14 34Z'))+
      face('M16 65 23 16Q24 12 30 16L46 30Q60 25 74 30L90 16Q96 12 97 17L104 64Q121 89 88 98L60 107 32 98Q0 89 16 65Z','#ede3fc',
        p(night,'M16 65 23 16 46 30Q60 25 74 30L96 15 104 65Q84 31 60 57 36 31 16 65')+
        both(p('#f880a0','M28 23 31 39 40 34Z')))+
      motion('eyes',both(p(ink,'M21 52Q34 56 49 56L48 66C40 78 24 73 21 52')+oval(36,63,7,7,'#dc3950')+oval(36,61,3,5,ink)+oval(32,60,2,2,rice)))+
      blush+line('M44 79Q60 87 76 79',3.6)+both(p(rice,'M46 80 55 82 51 92Z',2.5))+
      motion('swing',both(p('#ac2958','M60 108 41 99 41 117Z',3))+oval(60,108,7,7,a,3))+
      motion('charm',star(62,39,10,a)+star(62,39,5))+spark(97,81,7,sun),
    a=>neck('#bb4729',a)+
      face('M9 58 3 37 19 40 17 17 42 26 60 10 78 26 103 17 101 40 117 37 110 58 118 67 105 78 112 94 87 94 86 108 72 103 60 116 48 103 34 108 33 94 8 94 15 78 2 67Z','#e5552b',
        both(p(sun,'M7 42 24 51 17 55 25 65Z M10 68 30 70 18 75Z M16 89 28 78 34 86Z M24 25 43 37 29 45Z'))) +
      face('M20 65 27 28 45 40Q60 34 75 40L93 28 100 65Q110 95 60 102 10 95 20 65Z','#ffb84d',
        p(rice,'M21 78Q40 81 60 63 80 81 99 78 93 98 60 102 26 98 21 78'))+
      motion('eyes',both(line('M30 66Q36 54 45 64',4.5)))+blush+
      p(ink,'M45 74Q60 80 75 74 72 93 60 93 48 93 45 74')+p('#f7696a','M51 85Q60 79 69 85 61 96 51 85')+
      motion('beat',p(sun,'M36 15 50 24 60 5 70 24 84 15 79 41Q60 36 41 41Z',3.6)+p('#ec4b48','M60 18 54 28 60 35 66 28Z',2))+
      spark(83,16,10)+spark(37,16,7)+spark(103,79,7),
    a=>neck('#367866',a)+
      motion('swing',both(line('M41 42Q16 34 15 14M29 33 31 9',6)+line('M41 42Q16 34 15 14M29 33 31 9',2.3,'#efb25c')+
        p('#57d99d','M19 32Q5 33 4 19 20 20 19 32Z',2.6)))+
      face('M14 64 8 34Q7 30 12 31L39 39Q60 24 81 39L108 31Q113 30 112 34L106 64Q117 87 96 95 59 117 24 95 3 87 14 64Z','#7ad6ae',
        both(p('#246355','M15 37 21 56 32 43Z'))+p('#fff3c9','M14 68Q35 44 60 67 85 44 106 68 115 101 60 105 5 101 14 68'))+
      motion('eyes',both(oval(38,68,8,11,ink)+oval(36,64,3,3,rice)))+blush+g(nose+grin(),'translate(0 6)')+
      motion('beat',p('#258468','M60 42Q37 39 43 16 61 20 60 42 60 12 83 9 89 36 60 42Z',3.4)+line('M60 40 74 20M59 39 49 25',3,'#b2f563')+
        p(a,'M60 25Q71 21 71 33 82 40 69 45 63 58 57 47 42 54 46 40 34 28 51 32 51 22 60 25Z',2.8)+oval(58,38,6,6,sun,2.3)),
    a=>neck(night,a)+
      face('M13 64 14 23Q15 15 22 19L45 35H75L98 19Q106 15 106 24L108 63 114 74 106 75 111 84Q95 105 60 105T9 84L14 75 6 74Z',rice,
        both(p('#ff9964','M20 29 22 51 35 41ZM11 73 27 73 12 79Z')))+
      motion('swing',g(p('#ff774b','M20 35Q21 9 57 9 99 8 101 35Q64 44 20 35Z',3.7)+
        line('M27 22Q39 22 44 36M37 14Q50 16 53 31M73 13Q71 29 86 36M84 16Q83 26 96 33',4,'#ffe2a8')+
        p(night,'M51 9Q60 7 70 9L70 39H50Z',3)+line('M55 15H62',2.5,'#8581a3'),'rotate(-8 60 27)'))+
      motion('eyes',both(p(ink,'M23 51 50 61 49 66 26 69 39 62Z')))+
      both(oval(29,78,7,4,peach))+p(ink,'M38 76Q60 83 82 76 79 98 60 98T38 76')+
      p(rice,'M44 81Q60 85 76 81L73 86H47Z')+p('#ff8379','M50 92Q60 84 70 92 60 98 50 92')+
      spark(12,50,8)+spark(108,44,6,sun),
    a=>neck('#fc7799',a)+
      face('M13 51 18 21Q20 14 26 18L45 34Q60 29 76 34L95 18Q102 14 103 22L107 51Q121 73 105 90 87 107 60 106T15 90Q0 73 13 51Z','#ffb9bd',
        both(p('#cf4767','M24 26 22 45 38 38Z'))+p(rice,'M11 81Q18 72 35 75 49 78 60 68 71 78 86 75 101 72 109 81Q97 106 60 106T11 81'))+
      p(rice,'M30 38Q29 28 43 26 41 15 54 17 63 7 76 16 87 16 87 29 99 37 89 45 81 50 72 43 60 55 49 43 35 51 30 38Z',3)+
      motion('swing',g(p('#f83960','M46 21Q45 11 61 11T76 22Q74 31 60 40 48 32 46 21Z',3)+
        p('#71ba65','M48 8 58 10 63 4 66 11 76 9 69 17 61 14 54 18Z',2.6)+line('M54 22l1 2M66 21v2M60 29v1',2.7,rice),'rotate(14 60 24)'))+
      both(motion('heart',p('#e33a51','M24 60C22 52 32 48 37 56 42 48 52 52 50 60Q49 67 37 74 24 67 24 60',2.8)+oval(31,57,2.6,2.1,rice)))+
      blush+p(ink,'M49 78Q60 83 71 78 70 94 60 94T49 78')+oval(60,89,6,3,peach),
    a=>neck('#8471b9',a)+
      face('M14 53 12 18Q12 10 19 14L43 30 74 30 99 17Q105 13 105 21L106 54 112 69 105 74 110 82Q94 106 60 106T10 82L15 74 8 69Z','#b89be6',
        p('#8465b2','M11 76Q26 92 60 92T109 76Q105 105 60 106T11 76')+ears(night))+
      motion('beat',p(a,'M70 30 79 5 91 8 82 34Z',3.4)+line('M79 11 86 21M76 21 83 31',3.2,rice))+
      motion('swing',p('#e5d0ff','M23 42Q25 21 60 21T97 42Z',3.4)+
        p(rice,'M19 37Q60 33 101 37L100 46H20Z',3.4)+line('M39 31 51 27',3,rice))+
      motion('eyes',both(oval(36,64,12,13,ink)+oval(34,59,5,5,rice)+oval(40,68,2.5,2.5,'#78fce2')))+
      blush+oval(60,76,6,8,ink)+oval(60,79,3.6,2.5,'#f389b6')+
      both(motion('beat',oval(27,87,4.3,4.3,ink)+oval(51,91,4,4,ink))+oval(39,94,5.6,5.6,ink))+motion('beat',oval(61,98,5,5,ink)),
    a=>neck('#815052',a)+
      face('M12 63 15 18Q16 10 23 15L45 30Q60 24 76 30L96 15Q103 10 104 18L108 63 113 72 106 74 111 82Q91 102 60 102T9 82L14 74 7 72Z','#c28157',
        p('#754544','M14 44 17 16 44 31 57 27Q51 59 13 63Z M68 28 77 30 103 15 106 51Q81 53 68 28Z')+
        both(p('#ffb47c','M22 24 22 42 36 35Z'))+p(rice,'M12 77Q34 83 60 61 83 84 108 77L91 95H30Z'))+
      both(oval(36,60,17,16,'#ffe9be',4)+line('M25 51 30 48',3,rice))+line('M53 58Q60 54 67 58',4)+
      motion('eyes',both(line('M28 58Q36 65 44 58',4)))+
      motion('beat',line('M61 83Q54 76 60 72T60 62',3.2,'#fff9'))+
      motion('sip',line('M85 89Q106 85 99 101 97 106 84 106',8)+line('M85 89Q106 85 99 101 97 106 84 106',2.6,rice)+
        p(a,'M30 88Q60 93 90 88L84 110Q66 118 36 110Z',3.5)+oval(60,87,30,7,'#603744',3.4)+
        p(rice,'M48 86Q49 83 60 86 71 83 72 86 72 88 60 91 48 88 48 86')+star(60,103,8)+
      both(oval(30,100,10,10,'#ffe6bf',3.4)+line('M28 105 27 102M33 105 32 102',2.2))),
    a=>neck('#223d45',a)+
      face('M11 63 19 17Q21 10 28 17L44 31Q60 27 76 31L98 15Q105 12 104 22L108 63 114 73 107 73 112 83Q89 105 60 104T8 83L13 73 6 73Z','#bbe396',
        both(p('#458974','M15 55 22 17 48 31 32 49ZM10 71 28 78 11 78ZM16 86 33 84 24 92Z')+p('#fff0c8','M25 25 23 40 35 34Z')))+
      motion('swing',g(line('M19 36H106',4)+oval(33,36,12,12,'#f98f98',3.3)+oval(57,36,12,12,rice,3.3)+oval(81,36,12,12,'#739f4c',3.3)+
        line('M27 33 30 30M51 33 54 30M75 33 78 30',3.3,'#fffa'),'rotate(-14 60 36)'))+
      motion('eyes',both(p(ink,'M21 59 52 60 45 65Q41 78 31 70L28 65Z')+oval(35,64,2.4,2.4,rice)))+
      nose+line('M46 81Q54 88 60 81 70 89 79 79',3.8)+p(rice,'M66 85 74 83 72 91Z',2.2)+
      motion('charm',star(97,44,10)+star(108,38,4,sun)),
    a=>neck('#d33553',a)+
      face('M14 55 17 14Q18 9 25 13L47 29 59 21 58 29 75 28 96 13Q103 9 104 16L106 55 112 67 104 68 111 78Q99 101 60 102T9 78L16 68 8 67Z','#a1ebcf',
        both(p('#25645e','M16 47 20 12 47 29 32 42ZM13 55 27 65 10 61ZM13 72 25 69 14 79Z')+p('#ff8c80','M25 22 26 35 36 31Z'))+
        p('#32846d','M40 26 47 29 58 25 54 44 49 33 43 40ZM61 28 77 26 70 40 65 34 61 47Z'))+
      motion('eyes',both(line('M27 58Q37 42 48 58',5)))+both(oval(29,67,7,4,'#ff7777'))+
      motion('bite',p('#3a9760','M14 81 60 67 106 81Q98 112 60 112T14 81Z',3.7)+
        p('#fff2b7','M17 81 60 67 103 81Q95 104 60 104T17 81Z')+
        p('#ff4656','M20 80 60 68 100 80Q91 99 60 99T20 80Z')+
        both(p(ink,'M39 79Q45 88 39 87 33 86 39 79ZM50 85Q55 92 50 93 45 92 50 85Z'))+
        both(oval(16,84,9,10,'#cff6cb',3)+line('M16 80 20 81M15 85 20 86',2.2))),
    a=>neck('#da8255',a)+
      face('M13 62 16 27Q16 19 23 24L41 35H80L98 24Q105 19 105 27L107 62Q122 85 99 99 85 107 60 107T21 99Q-2 85 13 62Z','#ffe6a1',
        both(p('#ff9261','M21 30 20 50 29 37Z'))+p('#efac56','M9 76Q21 97 60 97T111 76Q112 107 60 107T9 76Z'))+
      p('#ffd265','M27 43 34 19Q60 13 86 19L93 43Z',3.2)+
      p('#924539','M26 42 34 18Q60 11 86 18L94 44Q90 54 82 49L79 43Q71 51 61 44 56 43 55 51T44 50L42 44Q33 50 26 42Z',3.2)+
      line('M37 24 48 22',3,'#ffac6b')+
      motion('swing',line('M64 21Q64 8 77 4',3)+oval(63,19,11,11,'#ff4054',3.2)+oval(59,16,3,3,rice))+
      motion('eyes',both(oval(37,68,7,11,ink)+oval(39,63,2.5,3,rice)))+blush+
      motion('beat',p('#ff8379','M54 81H66Q68 94 60 94T54 81Z',2.8))+grin(),
    a=>neck(ink,a)+
      face('M17 55C-2 38 12 14 32 14Q60 0 88 14C108 14 122 38 103 55L106 94Q106 109 92 109H28Q14 109 14 94Z','#d8874f',
        p('#ffe2a6','M24 51C9 39 17 21 35 21Q60 9 85 21C103 21 111 39 96 51L99 95Q99 102 91 102H29Q21 102 21 95Z'))+
      face('M28 62 30 35Q30 29 37 33L51 44H69L84 33Q90 29 90 36L92 62 98 76 92 76 96 82Q84 99 60 98T24 82L28 76 22 76Z',night,
        both(p('#cb8579','M36 39 38 52 45 47Z')))+
      motion('eyes',oval(44,66,8,10,a)+oval(47,62,3,3,rice)+line('M70 68Q76 59 83 66',4,rice))+
      grin(rice)+both(line('M30 76 37 74M31 81 37 79',2.4,peach))+
      motion('swing',g(p(sun,'M47 21H73V41H47Z',3)+line('M52 34V26H66',3,rice),'rotate(-14 60 31)'))+
      spark(91,30,9)+spark(21,55,6)
  ]
  function draw(avatar=0,color,size=40,play=false){
    const index=Number.isInteger(avatar)&&avatar>=0&&avatar<masks.length?avatar:0
    const accent=colors[Number.isInteger(color)&&color>=0&&color<colors.length?color:defaultColor(index)]
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    for(const [k,v] of Object.entries({class:'neko-avatar',viewBox:'0 0 120 120',width:size,height:size,
      'aria-hidden':'true',focusable:'false','stroke-linejoin':'round','stroke-linecap':'round'}))svg.setAttribute(k,String(v))
    svg.innerHTML=base(accent)+motion('cat',masks[index](accent))
    if(play&&!document.documentElement.classList.contains('still')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      svg.classList.add('nv-live')
      svg.addEventListener('animationend',()=>svg.classList.remove('nv-live'),{once:true})
    }
    return svg
  }

  // The assistant and profile #7 share the same drawing. Only assistant instances
  // have a movable gaze, mouth and props. No gesture state goes into a profile.
  const actors=new WeakMap()
  const paw=(x,y,angle=0,pads=false)=>g(
    p(rice,'M-11 14V-3Q-11-13-5-10Q0-16 5-10Q12-12 12-2L10 15Z',3)+
    (pads?oval(0,3,6,4,'#ff8197')+[-6,0,6].map(dx=>oval(dx,dx?-3:-6,2,2,peach)).join(''):
      line('M-5-9v4M5-9v4',2)),
    'translate('+x+' '+y+') rotate('+angle+')')
  const heart=p('#ff6f93','M0-6C-14-21-25-1 0 14 25-1 14-21 0-6Z',2.3)+oval(-7,-6,3,1.7,rice)
  const lens=motion('lens',line('M96 78l14 17',10)+line('M96 78l14 17',5,sun)+
    oval(84,62,21,21,'#9af4ff47',4)+line('M69 58Q72 47 82 47M73 70l4-4',3.5,'#ffffff')+
    star(101,48,9,sun)+paw(98,103,-21))
  const gleam=motion('gleam',star(13,29,10,sun)+star(104,21,10,rice)+star(111,36,6,sun))
  const smile=p(ink,'M49 81Q60 84 71 81Q69 96 60 96Q51 96 49 81Z')+oval(60,91,6,3,'#ff8890')
  const closed=line('M26 65Q37 49 49 65',5.3,rice)
  const expressions={
    idle:{},
    listen:{prop:motion('attention',p(sun,'M4 42l11 4-1 3L2 48Zm6-12 8 10-2 2L5 35Z',1.6))},
    think:{mouth:line('M54 84Q58 81 63 84',3.3),prop:motion('chin',paw(78,104,-23))},
    search:{prop:lens,mouth:oval(59,86,4,4,ink)},
    happy:{eyes:both(closed),mouth:smile,prop:motion('cheer',both(paw(22,103,-12,true)))+gleam},
    wink:{right:closed,prop:motion('wave',paw(96,95,20,true))+gleam},
    love:{eyes:both(g(heart,'translate(38 63) scale(.94)')),mouth:smile,
      prop:motion('gift',g(heart,'translate(60 105) scale(1.26)')+both(paw(37,112,36)))+gleam},
    curious:{mouth:oval(60,86,4,4,ink),
      prop:motion('question',line('M91 25c1-13 23-12 21 0-1 6-11 6-11 13',9)+
        line('M91 25c1-13 23-12 21 0-1 6-11 6-11 13',4,sun)+oval(101,46,3.7,3.7,sun,2))},
    oops:{eyes:both(line('M26 59l19 6-17 6',4,rice)),mouth:line('M51 88Q60 81 69 88',3.6),
      prop:motion('drop',p('#87defa','M105 35Q88 54 104 57Q119 56 105 35Z',2.7)+oval(102,51,2,2,rice))},
    sleep:{eyes:both(line('M27 63Q37 74 48 63',4.3,rice)),mouth:oval(60,85,4,3.7,ink),
      prop:motion('snooze',line('M87 33h10L86 45h11M97 12h15L96 26h15',7)+line('M87 33h10L86 45h11M97 12h15L96 26h15',3,rice))}
  }
  function mika(color,size=42,mood='idle'){
    if(color==null){
      const book=globalThis.profileBook
      color=book?.profiles?.find(p=>p.id===book.active)?.color
    }
    const svg=draw(7,color,size)
    svg.classList.add('nv-mika')
    const eyes=svg.querySelector('.nv-eyes'),mouth=svg.querySelector('.nv-smile')
    const props=document.createElementNS(svg.namespaceURI,'g')
    svg.append(props)
    actors.set(svg,{eyes,mouth,props,open:eyes.innerHTML,left:mikaEye(svg.firstElementChild.getAttribute('fill')),
      grin:mouth.innerHTML,step:0,rest:'idle'})
    react(svg,mood)
    return svg
  }
  function cameo(color,size){
    const face=mika(color,size)
    face.dataset.quiet=''
    return face
  }
  function react(svg,mood){
    const actor=actors.get(svg)
    if(!actor||!Object.hasOwn(expressions,mood))return
    clearTimeout(actor.timer)
    const sustained=['idle','listen','think','search'].includes(mood)
    if(sustained){
      actor.rest=mood==='listen'?'listen':'idle'
      if(svg.dataset.mood===mood)return
    }
    const {eyes,right,mouth,prop}=expressions[mood]
    if(mood!=='idle'||svg.dataset.mood){
      actor.eyes.innerHTML=right?actor.left+g(right,'translate(120 0) scale(-1 1)'):eyes||actor.open
      actor.mouth.innerHTML=mouth||actor.grin
      actor.props.innerHTML=prop||''
    }
    svg.dataset.mood=mood
    if(!sustained)actor.timer=setTimeout(()=>react(svg,actor.rest),mood==='sleep'?2200:1550)
  }
  function greet(svg){
    const actor=actors.get(svg)
    if(!actor||['think','search'].includes(svg.dataset.mood))return
    const reactions=['wink','love','happy','curious','sleep']
    const mood=reactions[actor.step++%reactions.length]
    react(svg,mood)
    return mood
  }

  // Browsing another collection never changes the draft. Only a pick or a roll does.
  function picker({el,btn,initial,color,select,compact=false}){
    const en=globalThis.NekoLocale?.english
    const language=en?'en':'es'
    const root=el('div','nv-picker')
    const bar=el('div','nv-bar')
    const group=(cls,label)=>{
      const node=el('div',cls)
      node.setAttribute('role','group')
      node.setAttribute('aria-label',label)
      globalThis.NekoWelcome?.navigate(node)
      return node
    }
    const nav=group('nv-sets',en?'Avatar collections':'Colecciones de avatares')
    const grid=group(compact?'nj-faces':'ns-avatars','Avatar')
    const current=el('span','nv-current')
    current.setAttribute('role','status')
    let selected=labels[initial]?initial:0,tone=color,shown
    const collectionOf=i=>collections.findIndex(set=>set.names.includes(labels[i]))
    const mark=()=>{
      for(const face of grid.children)face.setAttribute('aria-pressed',String(Number(face.dataset.avatar)===selected))
      current.textContent=labels[selected]
    }
    const image=(i,play=false)=>draw(i,tone,compact?40:52,play)
    const pick=i=>{
      selected=i
      browse(collectionOf(i))
      mark()
      const face=grid.querySelector('[data-avatar="'+i+'"]')
      face.querySelector('svg').replaceWith(image(i,true))
      select(i)
    }
    function browse(index){
      if(shown===index)return
      shown=index
      Array.from(nav.children).forEach((item,i)=>item.setAttribute('aria-pressed',String(i===index)))
      const collection=collections[index]
      grid.setAttribute('aria-label','Avatar · '+collection[language])
      grid.replaceChildren(...collection.names.map(name=>{
        const i=labels.indexOf(name)
        const face=btn(compact?'nj-face':'',name,()=>pick(i),'',0,false)
        face.dataset.avatar=i
        face.append(image(i))
        if(!compact)face.append(el('span','nv-name',name))
        return face
      }))
      mark()
    }
    collections.forEach((set,i)=>nav.append(btn('nv-set',set[language],()=>browse(i))))
    const roll=btn('nv-roll',en?'Random avatar':'Avatar al azar',()=>{
      pick((selected+1+Math.floor(Math.random()*(labels.length-1)))%labels.length)
    },'dice',22,false)
    bar.append(nav,roll)
    root.append(bar,grid,current)
    browse(collectionOf(selected))
    return {root,reveal:()=>browse(collectionOf(selected)),recolor:value=>{
      tone=value
      for(const face of grid.children)face.querySelector('svg').replaceWith(image(Number(face.dataset.avatar)))
    }}
  }
  globalThis.NekoAvatars={colors,labels,defaultColor,draw,picker,mika,cameo,react,greet}
})()
