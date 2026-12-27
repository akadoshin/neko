import {readFileSync,writeFileSync,cpSync,existsSync,rmSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import {runInNewContext} from 'node:vm'
const dir=fileURLToPath(new URL('.',import.meta.url))
const site=resolve(process.argv[2]||'dist/web')
const dest=resolve(dir,'../dist/public')
const settings={window:{}}
runInNewContext(readFileSync(join(site,'config.js'),'utf8'),settings,{timeout:200})
const cfg=settings.window.NEKO_SITE
if(!cfg.website||!cfg.repository||!cfg.release)throw Error('Faltan las direcciones públicas de la web, el proyecto o las descargas.')
const home=new URL(cfg.website)
const base=new URL(cfg.release.replace(/\/?$/,'/'))
for(const u of [home,base,new URL(cfg.repository)]){
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('La dirección pública debe ser HTTPS.')
}
if(existsSync(dest)){
  if(!existsSync(join(dest,'.generated')))throw Error('El destino contiene archivos ajenos a esta herramienta.')
  rmSync(dest,{recursive:true})
}
mkdirSync(dest,{recursive:true})
for(const name of ['assets','neko.css','neko.js','LICENSE.txt','config.js'])cpSync(join(site,name),join(dest,name),{recursive:true})
cpSync(join(dir,'_headers'),join(dest,'_headers'))
for(const page of ['index.html','proyecto.html']){
  const path=page==='index.html'?'':'proyecto'
  const canonical=new URL(path,home).href
  const html=readFileSync(join(site,page),'utf8')
    .replaceAll('href="descargas/','href="'+base.href)
    .replace('content="assets/portada.webp"', 'content="'+new URL('assets/portada.webp',home).href+'"')
    .replace('</head>','<link rel="canonical" href="'+canonical+'">\n<meta property="og:url" content="'+canonical+'">\n</head>')
  writeFileSync(join(dest,page),html)
}
writeFileSync(join(dest,'robots.txt'),'User-agent: *\nAllow: /\nSitemap: '+new URL('sitemap.xml',home).href+'\n')
writeFileSync(join(dest,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['','proyecto'].map(n=>'<url><loc>'+new URL(n,home).href+'</loc></url>').join('')+'</urlset>')
writeFileSync(join(dest,'.assetsignore'),'.generated\n')
writeFileSync(join(dest,'.generated'),'Neko\n')
