// Run with Node, Playwright and ffmpeg. All media is generated locally.
// Intercept the whole origin so catalog and video requests cannot leave this test.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const {webkit,chromium}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8')
const bundle=read('Tests/Library/Test.swift')
const files=key=>JSON.parse(bundle.match(new RegExp('let '+key+'=(?:try )?(\\[.*?\\])\\.map'))[1])
const mobile=['phone','catalogMobile','studioMobile','videoMobile']
const origin='https://jkanime.net'
const video=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=320x180:r=5:d=42','-an','-c:v','libx264','-pix_fmt','yuv420p','-f','mp4','-movflags','frag_keyframe+empty_moov','pipe:1'])
const data=Buffer.from(video)
const setup=(phone,lang)=>{
  const css=files('css').map(f=>read('Resources/'+f))
  if(phone)css.push(...mobile.map(f=>read('iPhone/Web/'+f+'.css')))
  const scripts=[read('Tests/Library/mock.js'),read('Tests/Library/mock-home.js'),
    "globalThis.nekoSession='catalog-check';globalThis.nekoPhone="+phone+";globalThis.nekoLanguage='"+lang+"';globalThis.nekoLanguageChoice=nekoLanguage;",
    "Object.assign(initialState,{prefetch:false,history:[{...sample('serie',2,600),runtime:'1 min'}]});",
    read('Resources/locale.js'),...files('bundle').map(f=>read('Resources/'+f+'.js'))]
  if(phone)scripts.push(...mobile.map(f=>read('iPhone/Web/'+f+'.js')))
  const html=read('Resources/shell.html').replace('{{css}}',()=>css.join('\n')).replaceAll('{{brand}}',()=>read('Resources/lockup.svg'))
    .replace("script-src 'none'","script-src 'unsafe-inline'").replace("connect-src 'self'","connect-src 'none'")
    .replace('{{images}}','').replace('{{frames}}',"'self' https://viewer.invalid").replace('</body>',()=>'<script>'+scripts.join('\n;\n')
    .replace('  function details(item,','  globalThis.openDetail=details;globalThis.readHistory=()=>JSON.stringify(state.history);\n  function details(item,')+
    ';globalThis.openExample=(name="serie")=>openDetail({...fake(name),runtime:"1 min"});globalThis.sent=messages;globalThis.errors=errors;</script></body>')
  return html
}
async function run(browser,width,lang){
  const phone=width<600
  const p=await browser.newPage({viewport:{width,height:810},hasTouch:phone})
  p.setDefaultTimeout(4800)
  const failures=[]
  p.on('pageerror',e=>failures.push(e.message))
  await p.addInitScript({content:"globalThis.nekoHosts=['viewer.invalid'];"+['guard','remote'].map(f=>read('Resources/'+f+'.js')).join('\n;\n')})
  const html=setup(phone,lang)
  await p.route('**/*',async r=>{
    const url=new URL(r.request().url())
    const page=body=>r.fulfill({contentType:'text/html',body})
    if(url.origin==='https://viewer.invalid'&&url.pathname==='/embed/scene'){
      return page('<video muted preload="metadata" playsinline src="'+origin+'/media.mp4"></video>')
    }
    if(url.origin!==origin)return r.abort()
    if(url.pathname==='/')return page(html)
    const ep=url.pathname.match(/^\/(serie|movie)\/(\d+)\/$/)
    if(ep)return page('<div id="video_box"><iframe src="/view/'+ep[2]+'"></iframe></div>')
    if(url.pathname.startsWith('/view/')){
      if(url.pathname==='/view/8')return page('<p>Waiting</p>')
      return page('<video '+(url.pathname==='/view/6'?'controlslist="nodownload" ':'')+'muted playsinline preload="metadata" src="/media.mp4"></video>')
    }
    if(url.pathname==='/media.mp4'){
      const range=r.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/)
      const a=range?+range[1]:0,b=Math.min(data.length-1,range?.[2]?+range[2]:data.length-1)
      return r.fulfill({contentType:'video/mp4',body:data.subarray(a,b+1),status:range?206:200,
        headers:{'Accept-Ranges':'bytes',...(range?{'Content-Range':'bytes '+a+'-'+b+'/'+data.length}:{})}})
    }
    return r.abort()
  })
  const activate=selector=>phone?p.locator(selector).tap():p.locator(selector).click()
  const chapter=n=>'.nd-episode-download[data-number="'+n+'"]'
  const proposed=()=>p.evaluate(()=>sent.filter(m=>m.action==='detailDownload').map(m=>m.value))
  const hero='.nd-title-download'
  try{
    await p.goto(origin+'/')
    await p.evaluate(()=>{
      const series=Catalog.openIndexed
      Catalog.openIndexed=async item=>({...await series(item),runtime:'1 min',...(item.slug==='movie'?{type:'Película',total:1}:{})})
      const episodes=Catalog.episodes
      Catalog.episodes=async(item,n)=>item.slug==='movie'?{total:1,pages:1,items:[{...item,number:'1'}]}:episodes(item,n)
      openExample()
    })
    await p.waitForSelector(hero)
    const history=await p.evaluate(()=>readHistory())
    const checkLayout=async name=>{
      assert(await p.locator('.detail-copy .actions').evaluate(node=>[...node.children,node].every(button=>
        button.scrollWidth<=button.clientWidth+1&&button.getBoundingClientRect().right<=innerWidth+1)),name+' controls overflow')
      if(process.env.NEKO_DOWNLOAD_SCREENS)await p.screenshot({path:path.join(process.env.NEKO_DOWNLOAD_SCREENS,name+width+'.png')})
    }
    await checkLayout('series')
    assert.equal(await p.getAttribute(hero,'data-number'),'3')
    await activate(hero)
    await p.waitForFunction(()=>sent.some(m=>m.action==='detailDownload'))
    const [proposal]=await proposed()
    assert.equal(proposal.number,'3')
    assert.equal(proposal.source,'jk')
    assert.equal(proposal.url,origin+'/media.mp4')
    assert(Math.abs(proposal.expectedSeconds-42)<1)
    await activate(chapter(4))
    await p.waitForFunction(()=>sent.filter(m=>m.action==='detailDownload').length===2)
    assert.equal((await proposed())[1].number,'4')
    await activate(chapter(6))
    await p.waitForFunction(()=>document.querySelector('.nd-episode-download[data-number="6"]').dataset.status==='available')
    assert.match(await p.innerText('#notice'),/no permite|doesn’t allow/)
    await activate(chapter(8))
    await p.waitForSelector('iframe.neko-buffer',{state:'attached'})
    await activate(chapter(8))
    assert.equal(await p.locator('iframe.neko-buffer').count(),0)
    await p.evaluate(()=>nekoOffline({kind:'jobs',jobs:[{source:'jk',slug:'serie',number:'3',status:'loading'}]}))
    assert.equal(await p.getAttribute(hero,'data-status'),'loading')
    await p.evaluate(()=>nekoOffline({kind:'index',items:[{id:'clip',source:'jk',slug:'serie',number:'3',duration:42}]}))
    assert.equal(await p.getAttribute(hero,'data-status'),'saved')
    await activate(hero)
    assert(await p.evaluate(()=>sent.some(m=>m.action==='downloads')))
    assert.equal((await proposed()).length,2)
    assert.equal(await p.evaluate(()=>readHistory()),history)
    await activate(chapter(8))
    await p.waitForSelector('iframe.neko-buffer',{state:'attached'})
    await p.evaluate(()=>openExample('movie'))
    assert.equal(await p.locator('iframe.neko-buffer').count(),0)
    await p.waitForSelector('.sheet.cinema '+hero)
    await checkLayout('film')
    await activate(hero)
    await p.waitForFunction(()=>sent.filter(m=>m.action==='detailDownload').length===3)
    assert.equal((await proposed())[2].presentation,'film')
    const external=await p.evaluate(async()=>{
      const row={slug:'outside',number:'1',source:'av',type:'Serie',runtime:'1 min'}
      Catalog.episode=async()=>({...row,embeds:{SUB:[{url:'https://viewer.invalid/embed/scene'}]}})
      Catalog.backups=async()=>[]
      const candidate=await NekoStandby.download(row,new AbortController().signal)
      return candidate?.url
    })
    assert.equal(external,origin+'/media.mp4')
    assert.equal(await p.evaluate(()=>sent.some(m=>m.action==='screen'&&m.value==='player'||m.action==='automaticDownload')),false)
    assert.equal(await p.locator('.playerHost, iframe').count(),0)
    assert.deepEqual(failures,[])
    assert.deepEqual(await p.evaluate(()=>errors),[])
    console.log('OK',width,lang,'episode selection, pending/cancel, protected, queue, saved, movie, history')
  }catch(e){
    console.error('Failure at',width,lang,failures,await p.evaluate(()=>[globalThis.errors,document.querySelector('.detail-copy')?.innerText,document.querySelector('#notice')?.innerText,document.querySelector('.sheet-main')?.innerText.slice(0,70),globalThis.sent?.slice(-2).map(m=>m.action)]))
    throw e
  }finally{await p.close()}
}
;(async()=>{
  const browser=process.env.NEKO_DOWNLOAD_CHROME?await chromium.launch({channel:'chrome'}):await webkit.launch({executablePath:process.env.NEKO_WEBKIT})
  try{for(const [width,lang] of [[1200,'es'],[390,'en'],[320,'es']])await run(browser,width,lang)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
