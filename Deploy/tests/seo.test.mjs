import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, mkdtempSync, rmSync, existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'
import {parse} from 'parse5'
import {renderPublicPages} from '../seo.mjs'

const site=fileURLToPath(new URL('../../Web/',import.meta.url))
const home=new URL('https://neko.example/')
const base=new URL('https://releases.example/v1/')
const settings={window:{}}
runInNewContext(readFileSync(join(site,'config.js'),'utf8'),settings,{timeout:500})
function build(t,googleVerification,coffee=''){
  const dest=mkdtempSync(join(tmpdir(),'neko-pages-'))
  t.after(()=>rmSync(dest,{recursive:true,force:true}))
  const cfg={...settings.window.NEKO_SITE,repository:'https://github.com/example/neko',googleVerification,coffee}
  renderPublicPages({site,dest,cfg,home,base})
  return name=>readFileSync(join(dest,name),'utf8')
}
function tags(html){
  const list=[]
  function visit(node){
    if(node.tagName)list.push({name:node.tagName,
      attrs:Object.fromEntries(node.attrs.map(a=>[a.name,a.value])),
      text:node.childNodes.find(n=>n.nodeName==='#text'&&n.value.trim())?.value.trim()})
    node.childNodes?.forEach(visit)
  }
  visit(parse(html,{scriptingEnabled:false}))
  return list
}

test('Bilingual HTML is discoverable and complete without running client JavaScript',t=>{
  const read=build(t)
  const sitemap=read('sitemap.xml')
  const titles=new Set(),descriptions=new Set()
  const routes=[
    ['index.html','/','es','/','/en/'],
    ['en/index.html','/en/','en','/','/en/'],
    ['proyecto.html','/proyecto','es','/proyecto','/en/project'],
    ['en/project.html','/en/project','en','/proyecto','/en/project']
  ]
  assert(read('robots.txt').includes('Sitemap: '+home.href+'sitemap.xml'))
  assert.deepEqual(new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1])),
    new Set(routes.map(([,path])=>new URL(path,home).href)))
  for(const [file,path,lang,es,en] of routes){
    const list=tags(read(file))
    const nodes=tag=>list.filter(n=>n.name===tag)
    const links=rel=>nodes('link').filter(n=>n.attrs.rel===rel).map(n=>n.attrs)
    const meta=key=>nodes('meta').find(n=>(n.attrs.name||n.attrs.property)===key)?.attrs.content
    assert.equal(nodes('html')[0].attrs.lang,lang==='es'?'es-CO':'en')
    assert.equal(nodes('h1').length,1)
    assert.equal(meta('google-site-verification'),undefined)
    assert(!meta('robots')?.includes('noindex'))
    assert.equal(meta('robots'),'max-image-preview:large')
    const canonical=new URL(path,home).href
    assert.deepEqual(links('canonical').map(n=>n.href),[canonical])
    const alternates=Object.fromEntries(links('alternate').map(n=>[n.hreflang,n.href]))
    assert.deepEqual(alternates,{en:new URL(en,home).href,es:new URL(es,home).href,'x-default':new URL(es,home).href})
    assert.equal(meta('og:url'),canonical)
    assert.equal(meta('og:locale'),lang==='es'?'es_CO':'en_US')
    assert.equal(meta('twitter:card'),'summary_large_image')
    for(const field of ['title','description','image','image:alt']){
      assert(meta('og:'+field))
      assert.equal(meta('twitter:'+field),meta('og:'+field))
    }
    const preview=locale=>new URL('/assets/share/'+(es==='/'?'home':'project')+'-'+locale+'.jpg',home)
    assert.equal(meta('og:image'),preview(lang).href)
    assert.equal(meta('og:image:type'),'image/jpeg')
    assert.equal(meta('og:image:width'),'1200')
    assert.equal(meta('og:image:height'),'630')
    for(const key of ['og:image','twitter:image']){
      const image=nodes('meta').find(n=>(n.attrs.name||n.attrs.property)===key)
      for(const locale of ['es','en'])assert.equal(image.attrs['data-'+locale+'-content'],preview(locale).href)
    }
    const bytes=readFileSync(join(site,preview(lang).pathname))
    assert.equal(bytes.readUInt16BE(0),0xffd8)
    assert(bytes.length<300*1024)
    const frame=bytes.indexOf(Buffer.from([0xff,0xc0]))
    assert(frame>0,'Expected a baseline JPEG preview')
    assert.equal(bytes.readUInt16BE(frame+5),630)
    assert.equal(bytes.readUInt16BE(frame+7),1200)
    assert(meta('description'))
    titles.add(nodes('title')[0].text)
    descriptions.add(meta('description'))
    const switches=nodes('a').filter(n=>n.attrs['data-lang'])
    assert.deepEqual(switches.map(n=>n.attrs.href),[es,en])
    assert.equal(switches.find(n=>n.attrs['aria-pressed']==='true').attrs['data-lang'],lang)
    for(const {attrs,text} of list){
      if(attrs['data-en'])assert.equal(text,attrs['data-'+lang]??text)
      if(attrs['data-page'])assert(attrs.href.startsWith(lang==='en'?'/en/':'/'))
      if(attrs['data-file'])assert(attrs.href.startsWith(base.href))
      for(const key of ['src','href','poster']){
        const value=attrs[key]
        if(!value||value.startsWith('#'))continue
        if(key==='href'&&value.startsWith('altstore:')){
          assert.equal(value,'altstore://source?url='+encodeURIComponent('https://neko.akadoshingames.co/updates/altstore.json'))
          continue
        }
        assert(/^(?:\/|https:)/.test(value),file+' has a relative URL: '+value)
        if(value.startsWith('/assets/'))assert(existsSync(join(site,value)),value)
      }
    }
    const data=nodes('script').find(n=>n.attrs.type==='application/ld+json')
    const graph=JSON.parse(data.text)['@graph']
    const page=graph.find(n=>n['@type'].endsWith('Page'))
    assert.equal(page.url,canonical)
    assert.equal(page.inLanguage,lang)
    assert.equal(page.primaryImageOfPage.url,preview(lang).href)
    assert.equal(page.primaryImageOfPage.caption,meta('og:image:alt'))
    assert.equal(page.primaryImageOfPage.width,1200)
    assert.equal(page.primaryImageOfPage.height,630)
    const app=graph.find(n=>n['@type']==='SoftwareApplication')
    if(es==='/'){
      assert(nodes('img').some(n=>n.attrs.src==='/assets/setup-'+lang+'.png'))
      assert.equal(app.offers.price,0)
      assert.equal(app.aggregateRating,undefined)
      assert.equal(app.review,undefined)
      assert.equal(app.downloadUrl,new URL(settings.window.NEKO_SITE.files.dmg,base).href)
      assert(app.screenshot.endsWith('/'+lang+'/home.webp'))
    }else{
      assert.equal(app,undefined)
      const source=graph.find(n=>n['@type']==='SoftwareSourceCode')
      assert.equal(page.mainEntity['@id'],source['@id'])
      assert.equal(source.codeRepository,'https://github.com/example/neko')
    }
  }
  assert.equal(titles.size,routes.length)
  assert.equal(descriptions.size,routes.length)
})

test('Both languages offer an honest fallback and support a hosted link without JavaScript',t=>{
  for(const coffee of ['','https://checkout.example.org/link']){
    const read=build(t,'',coffee)
    for(const page of ['index.html','en/index.html']){
      const nodes=tags(read(page))
      const action=nodes.find(n=>n.attrs.id==='give')
      const fallback=nodes.find(n=>n.attrs.id==='community-link')
      assert.equal(fallback.attrs.href,'https://github.com/example/neko')
      assert.equal('hidden' in fallback.attrs,!!coffee)
      assert.equal('hidden' in action.attrs,!coffee)
      assert.equal(action.attrs.href,coffee||undefined)
      assert.equal(action.attrs.rel,'noopener noreferrer')
      if(coffee)assert.equal(nodes.find(n=>n.name==='bdi').text,'checkout.example.org')
    }
  }
  for(const unsafe of ['javascript:alert(1)','http://example.org','https://user:pass@example.org']){
    assert.throws(()=>build(t,'',unsafe))
  }
})

test('Verification accepts only a Search Console token on home pages',t=>{
  const token='example_test_token_for_the_site'
  const read=build(t,token)
  for(const path of ['index.html','en/index.html']){
    const tagsWithToken=tags(read(path)).filter(n=>n.attrs.name==='google-site-verification')
    assert.deepEqual(tagsWithToken.map(n=>n.attrs.content),[token])
  }
  assert(!read('proyecto.html').includes(token))
  assert.throws(()=>build(t,'"><script>'),/verification token/)
})
