import {statSync,readFileSync,writeFileSync,cpSync,existsSync,rmSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import {runInNewContext} from 'node:vm'
const dir=fileURLToPath(new URL('.',import.meta.url))
const site=resolve(process.argv[2]||'dist/web')
const dest=resolve(dir,'../dist/public')
const settings={window:{}}
runInNewContext(readFileSync(join(site,'config.js'),'utf8'),settings,{timeout:200})
const cfg=settings.window.NEKO_SITE
if(!cfg.website||!cfg.repository||!cfg.release)throw Error('Provide public URLs for the site, repository, and downloads.')
const home=new URL(cfg.website)
const base=new URL(cfg.release.replace(/\/?$/,'/'))
for(const u of [home,base,new URL(cfg.repository)]){
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Public URLs must use HTTPS.')
}
if(existsSync(dest)){
  if(!existsSync(join(dest,'.generated')))throw Error('The destination contains files that this tool did not generate.')
  rmSync(dest,{recursive:true})
}
mkdirSync(dest,{recursive:true})
for(const name of ['assets','neko.css','neko.js','LICENSE.txt','config.js'])cpSync(join(site,name),join(dest,name),{recursive:true})
// The asset binding can omit Content-Length inside the Worker, even when
// the outer HTTP response sets it. Keep the seekable size next to the file.
const films=['es','en'].map(lang=>{
  const path='/assets/mac/'+lang+'.mp4'
  return path+'\n  X-Video-Bytes: '+statSync(join(dest,path)).size
})
writeFileSync(join(dest,'_headers'),readFileSync(join(dir,'_headers'),'utf8')+'\n'+films.join('\n\n')+'\n')
for(const page of ['index.html','proyecto.html']){
  const path=page==='index.html'?'':'proyecto'
  const canonical=new URL(path,home).href
  const html=readFileSync(join(site,page),'utf8')
    .replaceAll('href="descargas/','href="'+base.href)
    .replace('content="assets/cover.webp"', 'content="'+new URL('assets/cover.webp',home).href+'"')
    .replace('</head>','<link rel="canonical" href="'+canonical+'">\n<meta property="og:url" content="'+canonical+'">\n</head>')
  writeFileSync(join(dest,page),html)
}
writeFileSync(join(dest,'robots.txt'),'User-agent: *\nAllow: /\nSitemap: '+new URL('sitemap.xml',home).href+'\n')
writeFileSync(join(dest,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['','proyecto'].map(n=>'<url><loc>'+new URL(n,home).href+'</loc></url>').join('')+'</urlset>')
writeFileSync(join(dest,'.assetsignore'),'.generated\n')
writeFileSync(join(dest,'.generated'),'Neko\n')
