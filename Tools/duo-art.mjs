// SwiftUI, the WebKit player, and the public website share one drawing.
// Regenerate with "node Tools/duo-art.mjs". Pass --check to verify without writing files.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const ink='191621',paper='FFF6E6',orange='FF7140',pink='FF7192',mist='68E3CC'
const face='M10 76 C11 52 19 16 26 9 Q29 6 34 9 C44 14 58 26 65 35 Q80 32 96 35 C103 26 119 13 129 8 Q134 6 136 11 C141 23 149 52 150 77 Q155 87 154 94 L131 97 L153 103 Q152 109 149 114 L128 111 L143 121 C131 136 107 146 80 146 C52 146 30 137 17 121 L32 111 L11 114 Q8 110 7 103 L28 97 L6 94 Q6 85 10 76 Z'
const eye='M55 48 C58 68 63 75 81 79 C63 83 58 90 55 109 C51 90 46 83 28 79 C46 75 51 68 55 48 Z'
const wink='M92 87 C96 72 111 64 126 73 Q132 77 128 80 C113 79 104 84 96 91 Q89 95 92 87 Z'
const nose='M73 104 Q71 100 76 100 Q82 99 88 100 Q93 101 90 105 L84 112 Q81 115 78 111 Z'
const blush='M27 94 L33 94 L30 106 L24 106 Z M37 94 L43 94 L40 106 L34 106 Z'
const heart='M80 108 C65 96 51 86 51 72 C51 56 70 50 80 65 C91 50 109 57 109 72 C109 85 97 95 80 108 Z'
const point=(d,x=80,y=80,k=1,a=0,mirror=false,ox=80,oy=80)=>{
  const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180),r=n=>+n.toFixed(2)
  return d.replace(/(-?[\d.]+) (-?[\d.]+)/g,(_,u,v)=>{
    const px=(u-ox)*k*(mirror?-1:1),py=(v-oy)*k
    return [r(x+px*c-py*s),r(y+py*c+px*s)].join(' ')
  })
}
const both=d=>d+' '+point(d,80,80,1,0,true)
const cat=(color)=>[[ink,point(face,80,80,1.056)],[color,face]]
const eyePair=(d,t=ink)=>[t,both(d)]
const bundle=(parts,...args)=>parts.map(([color,d])=>[color,point(d,...args)])
const emblem=[
  ...bundle([...cat(orange),[paper,eye],[ink,wink+' '+nose]],71,95,.86,9),
  ...bundle([...cat(paper),[ink,both(wink)+' '+nose],[pink,both(blush)]],185,95,.86,-9),
  [pink,point(heart,128,27,.91,6)],
  [paper,point(eye,159,23,.32,-7)],[orange,point(eye,92,18,.24,10)]
]
const arched='M30 76 Q47 48 63 75 Q65 81 59 81 Q46 71 34 81 Q29 82 30 76 Z'
const reactions={
  heart:[...cat('FF99AF'),eyePair(point(heart,49,76,.86,-10),'A2124D'),
    [ink,'M67 104 Q80 110 93 104 C93 130 67 130 67 104 Z']],
  laugh:[...cat('FFD359'),eyePair('M32 68 L37 58 L68 74 L68 82 L34 91 L32 81 L51 77 Z'),
    [ink,'M48 97 Q80 105 112 97 C105 142 56 142 48 97 Z'],
    [pink,'M64 119 Q79 108 96 119 Q80 134 64 119 Z']],
  wow:[...cat('BA9AFF'),eyePair(point(eye,54,75,.92),ink),[paper,both(point(eye,54,75,.64))],
    [ink,'M68 114 C68 93 92 93 92 114 C92 135 68 135 68 114 Z']],
  cry:[...cat('89CDFE'),eyePair('M27 80 Q49 78 62 60 L69 68 L65 75 Q54 91 31 90 Z'),
    [ink,'M61 119 C65 95 95 95 99 119 Q82 112 61 119 Z'],
    [paper,both('M37 91 L54 87 L54 142 C50 155 36 154 37 141 Z')]],
  hug:[...cat(mist),eyePair(arched),[ink,point(nose,80,64,.82)], [ink,point(heart,80,120,1.27)],
    [pink,point(heart,80,120,1.07)],
    [ink,both('M15 122 C15 92 64 103 64 128 C64 153 16 141 15 122 Z')],
    [paper,both('M21 121 C21 100 59 110 58 127 C58 144 22 134 21 121 Z')]],
  fire:[...cat(orange),eyePair('M25 56 L72 78 Q61 110 33 84 Z'),
    eyePair('M32 68 L63 81 Q47 95 32 68 Z',paper),
    [ink,'M62 99 L82 108 L99 98 Q85 142 62 99 Z'],
    [ink,'M63 46 Q46 32 64 12 L70 24 Q81 16 81 2 Q99 11 98 28 L108 19 Q116 36 98 47 Z'],
    ['FFDA52','M67 42 Q58 32 64 24 L70 33 Q83 21 85 15 Q95 25 91 39 L103 31 L96 42 Z']],
  kiss:[...cat('FFB485'),[ink,arched+' '+wink],
    [ink,'M68 91 Q91 85 91 99 Q91 104 86 106 Q98 118 72 125 L68 117 Q86 111 69 108 L69 103 Q88 96 67 99 Z'],
    [ink,point(heart,125,113,.94,-16)],[pink,point(heart,125,113,.7,-16)]],
  blush:[...cat('FFC6CE'),eyePair('M32 64 Q46 83 63 66 L67 74 Q47 98 26 72 Z'),
    ['EA4877',both('M20 94 L28 91 L24 108 L16 110 Z M34 91 L42 88 L37 107 L29 110 Z M47 88 L55 87 L51 104 L43 107 Z')],
    [ink,'M60 103 Q80 120 100 103 L104 110 Q80 135 56 111 Z']],
  sleepy:[...cat('B8BCFF'),eyePair('M25 72 Q46 94 69 73 L68 84 Q47 104 22 81 Z'),
    [ink,'M71 113 C71 95 89 95 89 113 C89 131 71 131 71 113 Z'],
    [ink,'M79 10 L119 5 L120 14 L101 35 L122 33 L123 43 L82 48 L81 39 L100 18 L80 21 Z'],
    [paper,'M69 5 L109 1 L110 10 L91 31 L112 29 L113 39 L72 44 L71 35 L90 14 L70 16 Z']],
  nervous:[...cat('93E6EF'),eyePair('M33 54 L65 63 L62 71 L30 62 Z M43 83 C43 70 58 70 58 83 C58 96 43 96 43 83 Z'),
    [ink,'M47 114 L60 98 L75 108 L89 98 L104 108 L110 103 L116 110 L105 121 L90 110 L76 121 L62 110 L54 120 Z'],
    [ink,'M129 25 C125 43 108 53 108 67 C108 92 149 94 149 67 C149 54 136 43 129 25 Z'],
    [paper,'M129 43 C126 51 115 60 115 67 C115 84 142 84 142 67 C142 60 134 53 129 43 Z']],
  cool:[...cat('FBD263'),[ink,'M13 60 L147 60 L146 72 L138 74 C136 110 92 106 88 75 L72 75 C66 107 23 109 22 74 L14 72 Z'],
    [paper,'M40 68 L51 68 L36 87 L31 80 Z M105 68 L116 68 L100 87 L95 80 Z'],
    [ink,'M60 109 Q91 116 108 99 Q99 130 62 118 Z'],[paper,point(eye,138,62,.62)]],
  dizzy:[...cat('C8E28E'),eyePair('M69 90 C54 115 17 101 22 73 C25 48 66 46 69 73 C72 93 39 100 39 78 L48 78 C48 86 62 83 60 74 C58 59 34 60 32 75 C29 93 52 103 63 85 Z'),
    [ink,'M63 118 Q81 90 98 118 L94 124 Q80 112 66 124 Z']]
}
const shapes={duo:emblem,...Object.fromEntries(Object.entries(reactions).map(([k,d])=>['duo-'+k,d]))}
const keys=Object.keys(reactions)
const native=fs.readFileSync('Sources/DuoRoom.swift','utf8').match(/enum DuoReaction:[^{]+\{\s*case ([\w, ]+)/)
if(native?.[1].replaceAll(' ','')!==keys.join(','))throw Error('Duo reaction order differs from the native catalog')
const player=fs.readFileSync('Resources/player.js','utf8')
const playerKeys=Array.from(player.slice(player.indexOf('const reactions = new Map(')).split(']);')[0].matchAll(/\['(\w+)', \['duo(\w+)'/g),([,key,glyph])=>{
  if(glyph!==key[0].toUpperCase()+key.slice(1))throw Error('Wrong glyph for '+key)
  return key
})
if(playerKeys.join(',')!==keys.join(','))throw Error('Duo reaction order differs from the player catalog')
const paths=(parts,width,height=width)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">\n'+parts.map(([c,d])=>'  <path fill="#'+c+'" d="'+d+'"/>').join('\n')+'\n</svg>\n'
const save=(file,content)=>{
  if(process.argv.includes('--check')){
    if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==content)throw Error('Out of date: '+file)
  }else fs.writeFileSync(file,content)
}
for(const [name,data] of Object.entries(shapes)){
  const icon=name==='duo'?paths(data,256,168):paths(data,160)
  save('Resources/'+name+'.svg',icon)
  save('Web/assets/'+name+'.svg',icon)
}
const swiftPath=d=>d.replace(/([MLCQZ])([ 0-9.-]*)/g,(_,c,n)=>n.trim()+' '+(c==='Z'?'h':c.toLowerCase())+' ').replace(/\s+/g,' ').trim()
const block=Object.entries(shapes).map(([name,data])=>'    static let '+name.replace('duo-','')+' = [\n'+data.map(([c,d])=>'        Layer(0x'+c+', "'+swiftPath(d)+'")').join(',\n')+'\n    ]').join('\n')
const sw='Sources/DuoArt.swift'
const swift=fs.readFileSync(sw,'utf8')
const strokes=/(    \/\/ STROKES\n)[\s\S]*?(    \/\/ END)/
if(!strokes.test(swift))throw Error('Missing markers in '+sw)
save(sw,swift.replace(strokes,'$1'+block+'\n$2'))
const glyph=Object.entries(shapes).map(([k,d])=>{
  const scale=k==='duo'?24/256:24/160
  return '    '+k.replace(/-([a-z])/g,(_,m)=>m.toUpperCase())+':[\n'+d.map(([c,p])=>"      {tone:'#"+c+"',d:'"+point(p,12,12,scale,0,false,k==='duo'?128:80,k==='duo'?84:80)+"'}").join(',\n')+'\n    ],'
}).join('\n')
for(const js of ['Resources/icons.js','Web/assets/glyphs.js']){
  const source=fs.readFileSync(js,'utf8')
  const where=/    duo:\[[\s\S]*?\n    miniVideo:/
  if(!where.test(source))throw Error('Missing duo group in '+js)
  save(js,source.replace(where,glyph+'\n    miniVideo:'))
}
