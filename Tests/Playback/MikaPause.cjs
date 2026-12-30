// Decode a generated, silent H.264 video inside the player’s nested WebKit frame.
// No remote media, AI responses or account credentials are used by this UI test.
const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const {webkit}=require(process.env.NEKO_PLAYWRIGHT || 'playwright')
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8')
const styles=JSON.parse(read('Tests/Playback/Test.swift').match(/let css=try (\[.*?\]).map/)[1])
const code=['Tests/Playback/mock.js',...['locale','catalog','routing','icons','cinema','advance','standby','mika-policy','taste','avatars',
  'mikaWatch','mikaGoals','mikaAgent','journal','player'].map(name=>'Resources/'+name+'.js')].map(read).join('\n;\n')
const css=[...styles,'journal.css','mikaAgent.css'].map(name=>read('Resources/'+name)).join('\n')
const mobile=['phone','catalogMobile','studioMobile','videoMobile'].map(name=>read('iPhone/Web/'+name+'.css')).join('\n')
const app=read('Resources/app.js')
const elements=app.slice(app.indexOf('  const el ='),app.indexOf('  const isHL ='))
const video=execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc=size=256x144:rate=8:duration=130',
  '-an','-c:v','libx264','-g','8','-pix_fmt','yuv420p','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],
  {maxBuffer:4*1024*1024}).toString('base64')

function install(base64) {
  const videoURL=URL.createObjectURL(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'video/mp4'}))
  globalThis.nekoSession='test'
  globalThis.profileBook={active:'one'}
  globalThis.level='balanced'
  globalThis.nekoMikaPresence={allowed:()=>true,mode:()=>level}
  const row={source:'jk',slug:'local',type:'series',title:'Journey to the coast',number:'3',prev:'2',next:'4'}
  const state=globalThis.preferences={assistantAI:true,history:['1','2'].map(number=>({...row,number,completed:true}))}
  const api={el,btn,icon,state,remember:()=>true,persist(){},completed:r=>r.completed}
  const agent=NekoMikaAgent.connect(api)
  const journal=NekoJournal.connect({...api,agent})
  globalThis.start=(changes={})=>{
    const info={...row,...changes}
    run({},{info,videoURL,resume:15,cast(){},duo(){},download(){},journal:journal.playback(info)})
  }
  globalThis.startTimer=()=>{
    const plan=NekoMikaWatch.plan({item:{...row,durationSeconds:130},count:1})
    if(!NekoMikaWatch.start(plan)||!NekoMikaWatch.remind(row,1))throw Error('Failed to start a personal reminder')
    start()
  }
  globalThis.currentReminder=()=>NekoMikaWatch.reminder(row)
  start()
}

async function test(browser,width,height,lang,tablet=false) {
  const phone=width<860||tablet
  const page=await browser.newPage({viewport:{width,height},hasTouch:phone,reducedMotion:lang==='en'?'reduce':'no-preference'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(15000)
  const click=selector=>page.locator(selector)[phone?'tap':'click']()
  const opened=()=>page.locator('.np-guide').isVisible()
  try {
    await page.addInitScript({content:read('Resources/guard.js')})
    await page.setContent('<!doctype html><meta charset=utf-8><style>'+css+(phone?mobile:'')+(tablet?read('iPhone/Web/tablet.css'):'')+
      '</style><body class="watching"><div class="playerHost" id="host"></div>')
    await page.evaluate(([phone,lang,tablet])=>{
      window.nekoPhone=phone
      window.nekoTablet=tablet
      document.documentElement.classList.toggle('pad-canvas',tablet && innerWidth>=744 && innerHeight>=540)
      window.nekoLanguage=lang
    },[phone,lang,tablet])
    if(phone&&width>height)await page.evaluate(()=>{
      for(const [key,n] of [['sal',54],['sar',54],['sab',21]])document.documentElement.style.setProperty('--native-'+key,n+'px')
    })
    await page.addScriptTag({content:code+';'+(phone?read('iPhone/Web/videoMobile.js'):'')+';'+elements})
    await page.evaluate(install,video)
    await page.waitForFunction(()=>media()?.videoWidth>0&&media().currentTime>15.1)
    assert.ok(await page.evaluate(()=>{
      const canvas=document.createElement('canvas')
      const ctx=canvas.getContext('2d')
      ctx.drawImage(media(),0,0,16,9)
      return ctx.getImageData(0,0,16,9).data.some((pixel,i)=>i%4!==3&&pixel>120)&&
        getComputedStyle(document.querySelector('.np-episode')).opacity==='1'
    }),'The verified frame must contain decoded video pixels')
    await page.waitForSelector('.np-mika')
    await click('.np-play')
    await page.waitForSelector('.np-mika-hint')
    assert.ok(!await opened())
    assert.ok(await page.evaluate(()=>media().paused))
    await click('.np-mika')
    await page.waitForSelector('.np-guide')
    await page.waitForTimeout(420)
    if(lang==='en')assert.equal(await page.locator('.np-guide').evaluate(el=>getComputedStyle(el).animationName),'none')
    const input=page.locator('.np-guide input')
    assert.equal(await input.getAttribute('placeholder'),lang==='en'?'Have I seen this?':'¿Ya lo había visto?')
    assert.ok((await page.locator('.np-guide small').textContent()).endsWith('2'))
    assert.ok(await page.locator('.np-guide').evaluate(el=>el.clientWidth===el.scrollWidth&&el.clientHeight>=80))
    assert.ok(await input.evaluate(el=>el.getBoundingClientRect().bottom<=el.closest('.np-guide').getBoundingClientRect().bottom))
    const rects=await page.locator('.np-top button:not([hidden]),.np-guide,.np-bottom').evaluateAll(list=>
      list.map(el=>({name:el.className,...el.getBoundingClientRect().toJSON()})).filter(el=>el.width&&el.height))
    for(const [index,r] of rects.entries()){
      assert.ok(r.x>=-1&&r.right<=width+1&&r.y>=-1&&r.bottom<=height+1,JSON.stringify(r))
      for(const other of rects.slice(index+1))assert.ok(
        r.right<=other.left+1||other.right<=r.left+1||r.bottom<=other.top+1||other.bottom<=r.top+1,JSON.stringify([r,other]))
    }
    if(process.env.NEKO_SCREENSHOTS)await page.screenshot({path:path.join(process.env.NEKO_SCREENSHOTS,'guide-'+width+'.png')})
    await input.fill('Who is Kai?')
    await page.keyboard.press('Escape')
    assert.ok(!await opened())
    assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('np-mika')),true)
    await page.evaluate(()=>window.dispatchEvent(new Event('neko-mika-player')))
    await click('.np-guide-action:nth-child(2)')
    assert.equal(await page.evaluate(()=>preferences.journal.pins.length),1)
    await click('.np-guide .ma-tools .ma-link:nth-child(3)')
    assert.ok(!await opened())
    assert.equal(await page.evaluate(()=>NekoMikaWatch.allows({slug:'local',number:'3',source:'jk'})),false)
    await page.evaluate(()=>window.dispatchEvent(new Event('neko-mika-player')))
    const at=await page.evaluate(()=>media().currentTime)
    await click('.np-guide-action:first-child')
    await page.waitForFunction(at=>!media().paused&&media().currentTime<at-7,at)
    assert.ok(!await opened())
    await page.waitForFunction(()=>!media().seeking&&media().currentTime>5.8)
    await page.evaluate(()=>window.dispatchEvent(new Event('neko-mika-player')))
    await page.waitForSelector('.np-guide')
    assert.ok(await page.evaluate(()=>media().paused))
    await page.evaluate(()=>media().play())
    await page.waitForSelector('.np-guide',{state:'hidden'})
    await page.evaluate(()=>document.querySelector('.np-player').classList.add('np-idle'))
    await page.evaluate(()=>window.dispatchEvent(new Event('neko-mika-player')))
    await page.waitForSelector('.np-guide')
    assert.ok(await page.evaluate(()=>media().paused&&!document.querySelector('.np-idle')))
    await page.keyboard.press('Escape')
    await page.evaluate(()=>{level='quiet';media().pause()})
    await page.waitForFunction(()=>document.querySelector('.np-player').classList.contains('np-paused'))
    assert.equal(await page.locator('.np-mika-hint').count(),0)
    await page.evaluate(()=>{preferences.history.shift();window.dispatchEvent(new Event('neko-mika-player'))})
    assert.ok(await opened())
    assert.equal(await input.count(),0)
    for(const flag of ['neko-duo','neko-tv','mini']){
      await page.evaluate(flag=>document.body.classList.add(flag),flag)
      await page.waitForSelector('.np-mika',{state:'hidden'})
      await page.evaluate(()=>window.dispatchEvent(new Event('neko-mika-player')))
      assert.ok(!await opened())
      await page.evaluate(flag=>document.body.classList.remove(flag),flag)
      await page.waitForSelector('.np-mika')
    }
    if(width===320||width===1240||width===667){
      await page.evaluate(()=>startTimer())
      await page.waitForFunction(()=>media()?.currentTime>15.1)
      await click('.np-mika')
      await click('.np-guide .np-later')
      assert.equal(await page.evaluate(()=>currentReminder().minutes),6)
      if(process.env.NEKO_SCREENSHOTS)await page.screenshot({path:path.join(process.env.NEKO_SCREENSHOTS,'timer-'+width+'.png')})
      await click('.np-guide .np-cancel-reminder')
      assert.equal(await page.evaluate(()=>currentReminder()),null)
      await page.evaluate(()=>startTimer())
      await page.waitForFunction(()=>media()?.currentTime>15.1)
      if(process.env.NEKO_REAL_REMINDER&&width===1240){
        const before=Date.now()
        await page.waitForSelector('.np-reminder-cue',{timeout:75000})
        const elapsed=Date.now()-before
        assert.ok(elapsed>=58000&&elapsed<75000)
        console.log('Wall clock to reminder',elapsed,'ms')
      }else{
        await page.evaluate(()=>{offset+=61000})
        await page.waitForSelector('.np-reminder-cue')
      }
      assert.ok(await page.evaluate(()=>!media().paused&&!currentReminder()))
      await page.waitForTimeout(420)
      assert.ok(await page.locator('.np-reminder-cue').evaluate(el=>el.scrollWidth===el.clientWidth&&el.getBoundingClientRect().left>=0))
      if(process.env.NEKO_SCREENSHOTS)await page.screenshot({path:path.join(process.env.NEKO_SCREENSHOTS,'reminder-'+width+'.png')})
      await click(width===667?'.np-reminder-continue':'.np-reminder-pause')
      assert.equal(await page.evaluate(()=>media().paused),width!==667)
      await page.evaluate(()=>startTimer())
      await page.waitForFunction(()=>media()?.currentTime>15.1)
      await click('.np-settings')
      await page.waitForSelector('.np-panel .np-cancel-reminder')
      await page.evaluate(()=>document.body.classList.add('neko-duo'))
      await page.waitForSelector('.np-reminder',{state:'hidden'})
      assert.equal(await page.evaluate(()=>currentReminder()),null)
      await page.evaluate(()=>document.body.classList.remove('neko-duo'))
    }
    await page.evaluate(()=>{start({private:true})})
    await page.waitForFunction(()=>media()?.currentTime>15.1)
    assert.equal(await page.locator('.np-mika').count(),0)
    await page.evaluate(()=>dispose())
    assert.deepEqual(errors,[])
    console.log('OK',width,height,lang,'H.264, pause, mark, replay, history limits, privacy')
  } catch(e) {
    console.error(width,height,lang,errors,await page.evaluate(()=>[typeof media==='function'&&media()?.error?.message,
      document.querySelector('.np-player')?.dataset.mode,document.querySelector('.np-player')?.innerText]))
    throw e
  } finally {await page.close()}
}

;(async()=>{
  const browser=await webkit.launch({headless:true,executablePath:process.env.NEKO_WEBKIT})
  try {
    for(const layout of [[1240,780,'es'],[900,540,'en'],[320,568,'es'],[390,844,'en'],
      [568,320,'es'],[667,375,'es'],[844,390,'en'],[1032,1376,'en',true],[1376,1032,'es',true],
      [692,1376,'es',true],[966,1032,'en',true],[692,973,'es',true],[966,534,'en',true]])await test(browser,...layout)
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
