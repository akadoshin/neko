// Offline layout test. No chat response or inference is simulated.
const fs=require('fs'), {webkit}=require(process.env.NEKO_PLAYWRIGHT||'playwright'),assert=require('node:assert/strict')
process.chdir(require('path').resolve(__dirname,'..'))
const read=f=>fs.readFileSync(f,'utf8')
const fixture=read('Tests/Library/Test.swift')
const array=part=>JSON.parse(fixture.split(part)[1].split('].map')[0]+']')
async function layout(browser,width,height,language,phone){
 const phonebase='iPhone/Web/'
 const css=array('let css=try ').map(n=>read('Resources/'+n))
 const files=array('let bundle=').map(n=>read('Resources/'+n+'.js'))
 const setup=[`globalThis.nekoLanguage='${language}';globalThis.nekoPhone=${phone}`,read('Tests/Library/mock.js'),read('Resources/locale.js'),read('Tests/Library/mock-home.js'),`
 globalThis.companionStatus='unavailable';Object.assign(initialState,{assistantAI:true,assistantCloud:true,onboardingDone:true,saved:homeTitles.slice(2),history:[remembered]})
 JKCatalog.series=async slug=>({...fake(slug),...NekoExplore.index().find(it=>it.slug===slug),...homeTitles.find(it=>it.slug===slug),runtime:'23 min'})
 `]
 if(phone){
  for(let file of ['phone','catalogMobile','studioMobile','videoMobile'])css.push(read(phonebase+file+'.css'))
  for(let file of ['phone','catalogMobile'])files.push(read(phonebase+file+'.js'))
 }
 const content=read('Resources/shell.html').replace(/<meta http-equiv=[^>]+>/,'').replaceAll('{{brand}}',()=>read('Resources/lockup.svg')).replace('{{css}}',()=>css.join('\n')+'\n@font-face{font-family:"Neko Display";font-style:italic;font-weight:900;src:url(data:font/woff2;base64,'+fs.readFileSync('Web/assets/barlow.woff2','base64')+')}').replace('</body>',()=>'<script>'+setup.concat(files).join('\n;\n')+'</script></body>')
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
 page.setDefaultTimeout(9500)
 const errors=[]
 page.on('pageerror',e=>errors.push(String(e)))
 await page.route('**/*',r=>r.abort())
 try{
   await page.setContent(content,{waitUntil:'domcontentloaded'})
   await page.waitForSelector('#askMika',{state:'attached'})
   await page.evaluate(()=>{document.querySelector('#splash')?.remove();document.querySelector('#askMika').click()})
   await page.locator('.ns-examples button').first().click()
   const root=page.locator('.ma-plan[open]')
   await root.locator('.ma-proof').waitFor()
   const minutes=root.locator('input[type=number]')
   await minutes.fill('48')
   await root.locator('.ma-track i:nth-child(2)').waitFor()
   assert.equal(await root.locator('.ma-track i').count(),2)
   await minutes.fill('22')
   await minutes.fill('1501')
   await page.waitForTimeout(450)
   assert.equal(await root.locator('.ma-primary').count(),0)
   await minutes.fill('48')
   await root.locator('.ma-track').waitFor()
   assert.equal(await root.evaluate(r=>r.scrollWidth<=r.clientWidth+1),true)
   await root.locator('summary').click()
   await root.locator('.ma-tools .ma-link').nth(1).click()
   await page.locator('.nmt-dialog[open]').waitFor()
   await page.keyboard.press('Escape')
   await page.waitForSelector('.nmt-dialog[open]',{state:'hidden'})
   assert.equal(await page.locator('.ns-studio').count(),1)
   await page.locator('.ns-examples button').first().click()
   await root.locator('.ma-proof').waitFor()
   await root.locator('.ma-strip select').first().selectOption('list')
   await root.locator('.ma-primary').click()
   await page.locator('.nc-dialog[open]').waitFor()
   assert.equal(await page.locator('.ma-plan[open]').count(),0)
   assert.deepEqual(errors,[])
   console.log('PASS',language,width,height)
 }finally{await page.close()}
}
;(async()=>{
 const browser=await webkit.launch({executablePath:process.env.NEKO_WEBKIT})
 try{
   for(const spec of [[1080,790,'es',false],[390,844,'en',true],[320,568,'es',true],[667,375,'en',true]])await layout(browser,...spec)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
