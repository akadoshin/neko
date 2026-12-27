// Un solo dibujo para SwiftUI, el reproductor de WebKit y el sitio público.
// Regenerar con «node Tools/duo-art.mjs». La prueba --check no escribe archivos.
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
    ['FFDA52','M67 42 Q58 32 64 24 L70 33 Q83 21 85 15 Q95 25 91 39 L103 31 L96 42 Z']]
}
const shapes={duo:emblem,...Object.fromEntries(Object.entries(reactions).map(([k,d])=>['duo-'+k,d]))}
const paths=(parts,width,height=width)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">\n'+parts.map(([c,d])=>'  <path fill="#'+c+'" d="'+d+'"/>').join('\n')+'\n</svg>\n'
const save=(file,content)=>{
  if(process.argv.includes('--check')){
    if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==content)throw Error('Desactualizado: '+file)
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
const strokes=/(    \/\/ TRAZOS\n)[\s\S]*?(    \/\/ FIN)/
if(!strokes.test(swift))throw Error('Faltan los delimitadores en '+sw)
save(sw,swift.replace(strokes,'$1'+block+'\n$2'))
const glyph=Object.entries(shapes).map(([k,d])=>{
  const scale=k==='duo'?24/256:24/160
  return '    '+k.replace(/-([a-z])/g,(_,m)=>m.toUpperCase())+':[\n'+d.map(([c,p])=>"      {tone:'#"+c+"',d:'"+point(p,12,12,scale,0,false,k==='duo'?128:80,k==='duo'?84:80)+"'}").join(',\n')+'\n    ],'
}).join('\n')
for(const js of ['Resources/icons.js','Web/assets/glyphs.js']){
  const source=fs.readFileSync(js,'utf8')
  const where=/    duo:\[[\s\S]*?\n    miniVideo:/
  if(!where.test(source))throw Error('Falta el grupo dúo en '+js)
  save(js,source.replace(where,glyph+'\n    miniVideo:'))
}
