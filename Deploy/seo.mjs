// Render every public URL at build time. The offline archive keeps its relative links.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {parse, serialize, defaultTreeAdapter as tree} from 'parse5'

const pages={
  home:{source:'index.html', es:'/', en:'/en/'},
  project:{source:'proyecto.html', es:'/proyecto', en:'/en/project'}
}
const locales=['es','en']
const translations={label:'aria-label',alt:'alt',title:'title',content:'content'}
const get=(el,name)=>el.attrs.find(a=>a.name===name)?.value
function set(el,name,value){
  const attr=el.attrs.find(a=>a.name===name)
  if(value===undefined)el.attrs=el.attrs.filter(a=>a.name!==name)
  else if(attr)attr.value=value
  else el.attrs.push({name,value})
}
function elements(root){
  const all=[]
  function visit(node){
    if(node.tagName)all.push(node)
    node.childNodes?.forEach(visit)
  }
  visit(root)
  return all
}

// Match the text-node bindings in Web/neko.js. Preserve icons, child elements,
// whitespace and the Spanish originals for switching language without reloading.
function translate(el,lang){
  const en=get(el,'data-en')
  if(en!==undefined){
    const node=el.childNodes.find(n=>n.nodeName==='#text'&&n.value.trim())
    if(!node)throw Error('Missing text for translation: '+en)
    const es=node.value.trim()
    if(lang==='en'||el.tagName==='title')set(el,'data-es',es)
    if(lang==='en')node.value=node.value.replace(es,()=>en)
  }
  for(const [suffix,name] of Object.entries(translations)){
    const value=get(el,'data-en-'+suffix)
    if(value===undefined)continue
    if(lang==='en'||el.tagName==='meta')set(el,'data-es-'+suffix,get(el,name))
    if(lang==='en')set(el,name,value)
  }
}
function publicLinks(el,page,lang,cfg,downloads){
  if(get(el,'id')==='community-link'&&cfg.repository){
    set(el,'href',cfg.repository)
    set(el,'target','_blank')
    set(el,'rel','noopener noreferrer')
    const label=el.childNodes.find(node=>node.tagName==='span')
    set(label,'data-en','Star on GitHub')
    label.childNodes[0].value='Dar una estrella'
  }
  if(cfg.coffee && (get(el,'data-funding')!==undefined||get(el,'data-community')!==undefined)){
    const destination=new URL(cfg.coffee)
    if(destination.protocol!=='https:'||destination.username||destination.password)throw Error('Invalid contribution URL')
    set(el,'hidden',get(el,'data-community')!==undefined?'':undefined)
    if(get(el,'id')==='give')set(el,'href',destination.href)
    if(get(el,'id')==='support-host'){
      const host=el.childNodes.find(node=>node.tagName==='bdi')
      tree.insertText(host,destination.hostname==='github.com'?'GitHub Sponsors':destination.hostname)
    }
  }
  if(lang==='en' && get(el,'src')==='assets/setup-es.png')set(el,'src','assets/setup-en.png')
  const other=get(el,'data-lang')
  if(other&&locales.includes(other)){
    el.tagName=el.nodeName='a'
    set(el,'type',undefined)
    set(el,'role','button')
    set(el,'aria-pressed',String(lang===other))
    set(el,'hreflang',other)
    set(el,'href',page[other])
    return
  }
  if(get(el,'class')?.split(/\s+/).includes('language'))set(el,'hidden',undefined)
  if(get(el,'data-github')!==undefined||get(el,'data-issues')!==undefined){
    const issues=get(el,'data-issues')!==undefined
    set(el,'href',cfg.repository.replace(/\/$/,'')+(issues?'/issues/new/choose':''))
    set(el,'hidden',undefined)
  }
  const file=get(el,'data-file')
  if(file)set(el,'href',new URL(cfg.files[file],downloads).href)
  const size=get(el,'data-size')
  if(size&&cfg.sizes?.[size]&&!el.childNodes.length)tree.insertText(el,cfg.sizes[size])
  for(const attr of el.attrs){
    if(!['href','src','srcset','imagesrcset','poster'].includes(attr.name))continue
    for(const [key,target] of Object.entries(pages)){
      if(attr.value===target.source||attr.value.startsWith(target.source+'#')){
        set(el,'data-page',key)
        attr.value=target[lang]+attr.value.slice(target.source.length)
      }
    }
    attr.value=attr.value.replace(/(^|,\s*)(?=assets\/|(?:config\.js|neko\.css|neko\.js|LICENSE\.txt)$)/g,'$1/')
    if(lang==='en')attr.value=attr.value.replace('https://support.apple.com/es-co/','https://support.apple.com/en-us/')
      .replace(/(\/assets\/screens\/[^/]+\/)es\//,'$1en/')
  }
}
function metadata(head,nodes,page,lang,cfg,home,downloads){
  const url=path=>new URL(path,home).href
  const canonical=url(page[lang])
  const append=(tag,attrs)=>{
    const el=tree.createElement(tag,head.namespaceURI,Object.entries(attrs).map(([name,value])=>({name,value})))
    tree.appendChild(head,el)
    tree.insertText(head,'\n')
    return el
  }
  const meta=name=>nodes.find(n=>n.tagName==='meta'&&(get(n,'property')||get(n,'name'))===name)
  const copy=name=>get(meta(name),'content')
  const title=nodes.find(el=>el.tagName==='title').childNodes[0].value
  // The in-page language switch restores data attributes, even on first load.
  // Resolve those paths as well as the one read by non-JavaScript crawlers.
  const card=meta('og:image')
  for(const name of ['content','data-es-content','data-en-content']){
    const path=get(card,name)
    if(!path)throw Error('Missing preview image for '+page.source+' ('+name+')')
    set(card,name,url(path))
  }
  const image=copy('og:image')
  append('meta',{name:'robots',content:'max-image-preview:large'})
  append('link',{rel:'canonical',href:canonical})
  for(const hreflang of [...locales,'x-default']){
    append('link',{rel:'alternate',hreflang,href:url(page[hreflang]??page.es)})
  }
  if(cfg.googleVerification&&page===pages.home){
    if(!/^[A-Za-z0-9_-]{20,128}$/.test(cfg.googleVerification))throw Error('Invalid site verification token')
    append('meta',{name:'google-site-verification',content:cfg.googleVerification})
  }
  append('meta',{property:'og:url',content:canonical})
  append('meta',{property:'og:site_name',content:'Neko'})
  append('meta',{name:'twitter:card',content:'summary_large_image'})
  for(const field of ['image','image:alt','title','description']){
    const original=meta('og:'+field)
    const attrs=Object.fromEntries(original.attrs.filter(a=>a.name!=='property').map(a=>[a.name,a.value]))
    append('meta',{name:'twitter:'+field,...attrs})
  }
  const site={'@type':'WebSite','@id':url('/#website'),name:'Neko',url:home.href,inLanguage:locales}
  const document={'@type':page===pages.home?'WebPage':'AboutPage','@id':canonical+'#page',url:canonical,
    name:title,description:copy('description'),inLanguage:lang,isPartOf:{'@id':site['@id']},image,
    primaryImageOfPage:{'@type':'ImageObject',url:image,encodingFormat:copy('og:image:type'),
      width:Number(copy('og:image:width')),height:Number(copy('og:image:height')),caption:copy('og:image:alt')}}
  const graph=[site,document]
  if(page===pages.home){
    const app={'@type':'SoftwareApplication','@id':url('/#app'),name:'Neko',url:canonical,
      description:document.description,image,applicationCategory:'EntertainmentApplication',
      operatingSystem:['macOS 14 or later (Apple Silicon)','iOS 17 or later (personal signing)'],
      inLanguage:locales,isAccessibleForFree:true,license:url('/LICENSE.txt'),
      offers:{'@type':'Offer',price:0,priceCurrency:'USD',url:canonical+'#descargas'},
      downloadUrl:new URL(cfg.files.dmg||cfg.files.mac,downloads).href,sameAs:cfg.repository}
    const version=cfg.files.mac.match(/^Neko-([\d.]+)-Mac\.zip$/)?.[1]
    if(version)app.softwareVersion=version
    const shot=nodes.find(n=>n.tagName==='img'&&get(n,'src')?.startsWith('/assets/screens/'))
    if(shot)app.screenshot=url(get(shot,'src'))
    document.mainEntity={'@id':app['@id']}
    graph.push(app)
  }else{
    const source={'@type':'SoftwareSourceCode','@id':url('/#source'),name:'Neko',
      codeRepository:cfg.repository,license:url('/LICENSE.txt'),programmingLanguage:['Swift','JavaScript'],
      targetProduct:{'@id':url('/#app')}}
    document.mainEntity={'@id':source['@id']}
    document.about={'@id':url('/#app')}
    graph.push(source)
  }
  const json=JSON.stringify({'@context':'https://schema.org','@graph':graph}).replaceAll('<','\\u003c')
  tree.insertText(append('script',{type:'application/ld+json'}),json)
}
export function renderPublicPages({site,dest,cfg,home,base}){
  if(home.pathname!=='/')throw Error('Serve the Worker from the site root')
  const urls=[]
  for(const page of Object.values(pages)){
    const source=readFileSync(join(site,page.source),'utf8')
    for(const lang of locales){
      const doc=parse(source,{scriptingEnabled:false})
      const nodes=elements(doc)
      const html=nodes.find(el=>el.tagName==='html')
      set(html,'lang',lang==='en'?'en':'es-CO')
      set(html,'data-site-lang',lang)
      for(const el of nodes){
        translate(el,lang)
        publicLinks(el,page,lang,cfg,base)
      }
      metadata(nodes.find(el=>el.tagName==='head'),nodes,page,lang,cfg,home,base)
      const path=page[lang]
      const file=path.endsWith('/')?path+'index.html':path+'.html'
      mkdirSync(join(dest,file,'..'),{recursive:true})
      writeFileSync(join(dest,file),serialize(doc))
      urls.push(new URL(path,home).href)
    }
  }
  writeFileSync(join(dest,'robots.txt'),'User-agent: *\nAllow: /\nSitemap: '+new URL('sitemap.xml',home).href+'\n')
  writeFileSync(join(dest,'sitemap.xml'),[
    '<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(url=>'  <url><loc>'+url+'</loc></url>'),'</urlset>',''
  ].join('\n'))
}
