// Opt-in only. Use the application UI and native transport with a temporary guest.
// The static library fixture isolates navigation from external streaming services.
const assert=require('node:assert/strict')
const {spawn,execFile}=require('node:child_process')
const {createInterface}=require('node:readline')
const {promisify}=require('node:util')
const {webkit}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const read=file=>require('node:fs').readFileSync(file,'utf8')
const suite=read('Tests/Library/Test.swift')
const resources=part=>JSON.parse(suite.split(part)[1].split('].map')[0]+']')
// Include the complete production retrieval pipeline (plot index, facts, reviews and identity).
const production=JSON.parse(read('Sources/Browser.swift').split('var script = try ')[1].split('].map')[0]+']')
const native=process.argv[2]
assert(native&&process.argv[3]==='--live-ui','Run Tests/MikaLive.command --live-ui')
const client=spawn(native,['--live-ui'],{stdio:['pipe','pipe','inherit']})
const lines=createInterface({input:client.stdout})[Symbol.asyncIterator]()
const engines=new Set()
async function test(browser,language,phone,cases){
  const css=resources('let css=try ').map(name=>read('Resources/'+name))
  const scripts=[
    'globalThis.nekoLanguage='+JSON.stringify(language)+';globalThis.nekoPhone='+phone,
    read('Tests/Library/mock.js'),read('Resources/locale.js'),read('Resources/icons.js'),
    "Object.assign(initialState,{assistantAI:true,assistantCloud:true,onboardingDone:true,rememberChat:false,motion:true,learning:true,genres:['Comedia']})",
    "const show={...fake('barakamon'),title:'Barakamon',year:'2014',genres:['Comedia'],summary:'Un calígrafo se muda a una isla donde una niña y sus vecinos cambian su manera de entender el arte.'}",
    "initialState.saved=[show];JKCatalog.series=async slug=>slug===show.slug?show:fake(slug)",
    "webkit.messageHandlers.secondOpinion={postMessage:m=>runMika(m.value)}",
    "webkit.messageHandlers.knowledge={postMessage:m=>knowledge(m.value)}",
    ...production.slice(production.indexOf('catalog.js')).filter(name=>!['account.js','devices.js','usage.js','colombia.js','player.js'].includes(name)).map(name=>read('Resources/'+name))
  ]
  if(phone){
    for(const n of ['phone','catalogMobile','studioMobile','videoMobile'])css.push(read('iPhone/Web/'+n+'.css'))
    for(const n of ['phone','catalogMobile','studioMobile'])scripts.push(read('iPhone/Web/'+n+'.js'))
  }
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1200,height:800},hasTouch:phone})
  const errors=[]
  const reports=[]
  page.setDefaultTimeout(40000)
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await page.route('**/*',r=>r.abort())
  await page.exposeFunction('knowledge',async input=>{
    if(input==='release')return
    return (await promisify(execFile)(native,['--knowledge',input],{maxBuffer:4*1024*1024})).stdout
  })
  await page.exposeFunction('runMika',async input=>{
    const request=JSON.parse(input)
    assert.equal(request.mode,'dialogue')
    client.stdin.write(JSON.stringify({language,input})+'\n')
    const {value}=await lines.next()
    const r=JSON.parse(value)
    console.log(language,request.hint,r.http,r.model||r.code,r.intent,r.tokensIn,r.tokensOut,r.remaining)
    reports.push({...r,request})
    return value
  })
  try{
    await page.setContent(read('Resources/shell.html').replace(/<meta http-equiv=[^>]+>/,'')
      .replaceAll('{{brand}}',()=>read('Resources/lockup.svg')).replace('{{css}}',()=>css.join('\n'))
      .replace('</body>',()=>'<script>'+scripts.join('\n;\n')+'</script></body>'),{waitUntil:'domcontentloaded'})
    await page.evaluate(()=>document.querySelector('#splash')?.remove())
    assert.deepEqual(errors,[])
    await page.locator('#askMika').click()
    const ask=page.locator('.ns-input')
    for(const [message,pattern,context] of cases){
      const count=reports.length
      if(context==='story'){
        await page.locator('.ns-minimize').click()
        await page.locator('.tile .hit').first().click()
        await page.locator('.mp-title').click()
      }
      await ask.fill(message)
      if(context)assert.match(await page.locator('.ns-chat-context').innerText(),/Barakamon/)
      await page.locator('.ns-send').click()
      if(!count){
        await page.locator('.ns-minimize').click()
        await page.evaluate(()=>nekoCommand('saved'))
        await page.locator('#askMika:is([data-mika=ready],[data-mika=error])').waitFor()
        await page.locator('#askMika').click()
      }
      await page.locator('.ns-answer').nth(count).waitFor()
      const response=page.locator('.ns-answer').nth(count)
      const text=await response.innerText()
      console.log(text.slice(0,230))
      if(process.env.NEKO_MIKA_SHOTS){
        await page.waitForTimeout(480)
        await page.screenshot({path:process.env.NEKO_MIKA_SHOTS+'/'+language+'-'+count+'.png'})
      }
      assert.equal(reports.length,count+1)
      const r=reports[count]
      assert.equal(r.http,200)
      if(context==='story')assert.match(JSON.stringify(r.request.evidence),/Barakamon/)
      if(context==='fit'){
        assert.deepEqual(r.request.evidence,[])
        assert.equal(r.request.question,'')
      }
      assert(!r.code&&r.cached===false&&r.tokensIn>0&&r.tokensOut>0)
      const provider=await response.locator('.ns-route-info strong').textContent()
      assert.match(provider,/OpenAI|Anthropic/)
      assert(provider.includes(r.model))
      engines.add(provider.trim())
      assert.match(text,pattern)
      assert.deepEqual(errors,[])
    }
    await page.locator('.ns-end').click()
  }finally{await page.close()}
}
;(async()=>{
  const browser=await webkit.launch({executablePath:process.env.NEKO_WEBKIT||undefined})
  try{
    await test(browser,'es',false,[
      ['Hay una serie de dos hermanos que son alquimistas, ¿cómo se llama?',/alchemist|alquimista/i],
      ['Tengo 45 minutos, prepara un plan para ver anime de aventura.',/plan|45 min/i],
      ['¿De qué trata?',/isla|cal[ií]graf/i,'story'],
      ['¿Va con mis gustos?',/comedia/i,'fit']
    ])
    await test(browser,'en',true,[
      ['Explain how Frieren uses the passage of time to explore friendship without spoilers.',/time|friend|memory/i],
      ['What is the anime about an isolated girl discovering another world through the internet?',/lain/i]
    ])
    console.log('Verified provider labels:',[...engines])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>client.stdin.end())
