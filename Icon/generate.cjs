// En este directorio, instala @resvg/resvg-js@2.6.2 con npm antes de regenerar los iconos.
const fs = require('node:fs')
const {execFileSync} = require('node:child_process')
const {Resvg} = require('@resvg/resvg-js')
process.chdir(__dirname)
const tmp=fs.mkdtempSync('render-')
const set=tmp+'/Neko.iconset'
const draw=(svg,size,file)=>{
  const image=new Resvg(fs.readFileSync(svg+'.svg'),{fitTo:{mode:'width',value:size}}).render()
  fs.writeFileSync(file,image.asPng())
}
try {
  fs.mkdirSync(set)
  for (const n of [16,32,128,256,512]) for (const ratio of [1,2]){
    draw(n*ratio<=32?'Small':'Mac',n*ratio,set+'/icon_'+n+'x'+n+(ratio===2?'@2x':'')+'.png')
  }
  execFileSync('/usr/bin/iconutil',['-c','icns',set,'-o','../Resources/Neko.icns'])
  draw('Phone',1024,tmp+'/phone.png')
  execFileSync('/usr/bin/xcrun',['pngcrush','-q','-c','2',tmp+'/phone.png','../iPhone/Assets.xcassets/AppIcon.appiconset/Neko.png'])
} finally {fs.rmSync(tmp,{recursive:true,force:true})}
