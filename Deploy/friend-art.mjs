// Render the fixed set of public avatar/color combinations at build time.
// No names, invitation handles, profile uploads or per-visit rendering jobs.
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {runInNewContext} from 'node:vm'
import sharp from 'sharp'

function avatars(){
  const document={createElementNS:()=>({setAttribute(){}})}
  const context={document}
  runInNewContext(readFileSync(new URL('../Resources/avatars.js',import.meta.url),'utf8'),context,{timeout:1000})
  return context.NekoAvatars
}
const sticker=(body,x,y,scale,angle)=>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${body}</g>`
const star=(x,y,s,fill='#fff6e7')=>sticker(`<path fill="${fill}" d="M0-46Q5-5 36 0 5 6 0 46-7 5-36 0-5-6 0-46Z"/>`,x,y,s,15)
const rays=Array.from({length:24},(_,i)=>
  `<path transform="rotate(${15*i})" d="M0 0L-60 -800H60Z"/>`).join('')
const motionLines=Array.from({length:32},(_,i)=>
  `<path transform="rotate(${11.25*i})" d="M0 -${360+(i%5)*38}L-6 -800H6Z"/>`).join('')
function illustration(avatar,color,logo,duo){
  const paper='#fff5df',ink='#161521'
  const portrait=`<rect x="-3" y="1" width="126" height="126" rx="26" fill="${ink}" stroke="${ink}" stroke-width="6"/>
    <rect x="-3" y="-3" width="126" height="126" rx="26" fill="${paper}" stroke="${ink}" stroke-width="2.5"/>
    <g stroke-linejoin="round" stroke-linecap="round">${avatar}</g>`
  return `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="2.4" fill="${ink}"/></pattern>
      <radialGradient id="light"><stop stop-color="#fff9d6"/><stop offset="1" stop-color="${color}"/></radialGradient>
    </defs>
    <rect width="1200" height="630" fill="${ink}"/>
    <path fill="${color}" d="M0 0H1200V349L1140 362 1176 341 1032 397 1200 372V399L0 593V570L190 512 0 542Z"/>
    <path fill="url(#light)" d="M0 0H1200V348L0 539Z"/>
    <g transform="translate(600 299)" fill="${ink}" opacity=".12">${rays}</g>
    <path fill="url(#dots)" opacity=".26" d="M0 0H390L0 560ZM1200 0H925L816 388 1200 324Z"/>
    <path fill="${color}" opacity=".36" d="M1200 630V426L766 630ZM0 630H310L603 530Z"/>
    <g transform="translate(600 290)" fill="${paper}" opacity=".78">${motionLines}</g>
    ${sticker(portrait,377,87,3.3,-7)}
    ${sticker('<path fill="'+paper+'" stroke="'+ink+'" stroke-width="9" d="M8 58Q10 0 95 0H180Q248 0 248 65V92Q248 162 170 162H104L55 193 62 158Q6 145 8 91Z"/><g transform="translate(24 11) scale(.8)">'+duo+'</g>',762,84,.89,10)}
    ${star(324,183,1.28)}${star(272,235,.56)}${star(360,352,.66,ink)}${star(862,345,.88)}${star(899,308,.38)}
    <path d="M393 480 819 447 795 464 842 458 783 570 808 574 368 596 403 575 349 582Z" fill="${ink}"/>
    ${sticker(logo,456,488,.55,-4)}
  </svg>`
}

export async function buildFriendArt(assets){
  const art=avatars()
  const folder=join(assets,'friend')
  mkdirSync(folder,{recursive:true})
  const vector=name=>readFileSync(join(assets,name+'.svg'),'utf8').replace(/^.*?<svg[^>]*>/,'').replace(/<\/svg>\s*$/,'')
  const logo=vector('lockup'),duo=vector('duo')
  for(const [avatar] of art.labels.entries()){
    await Promise.all(art.colors.map((accent,color)=>{
      const body=art.draw(avatar,color).innerHTML
      return sharp(Buffer.from(illustration(body,accent,logo,duo)))
        .jpeg({quality:86}).toFile(join(folder,avatar+'-'+color+'.jpg'))
    }))
  }
}
