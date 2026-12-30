/* Run with Node and Playwright WebKit. No third-party pages are opened. */
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {webkit} = require(process.env.NEKO_PLAYWRIGHT || 'playwright')
const read = file => fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8')
const styles = JSON.parse(read('Tests/Playback/Test.swift').match(/let css=try (\[.*?\]).map/)[1])
const css = [...styles.map(file=>'Resources/'+file),'Resources/journal.css',
  ...['phone','catalogMobile','studioMobile','videoMobile'].map(name=>'iPhone/Web/'+name+'.css')].map(read).join('\n')
const source = ['Tests/Playback/mock.js','Tests/Playback/outputs.js',...['catalog','routing','icons','cinema','advance','standby','player']
  .map(name=>'Resources/'+name+'.js'),'iPhone/Web/videoMobile.js'].map(read).join('\n;\n')

function install() {
  globalThis.nekoPhone = true
  globalThis.nekoSession = 'test'
  globalThis.profileBook = {active:'p1'}
  globalThis.timers = []
  let minutes = 0
  globalThis.webkit = {messageHandlers:{neko:{postMessage:packet=>{
    if (packet.action !== 'phoneSleep') return
    if (packet.session !== nekoSession || packet.profileID !== profileBook.active) throw Error('Incorrect profile or session')
    if (packet.value !== 'state') {
      timers.push(packet.value)
      minutes = packet.value
    }
    window.dispatchEvent(new CustomEvent('nekoSleep',{detail:{minutes,deadline:Date.now()+minutes*60000}}))
  }}}}
  globalThis.routes = 0
  globalThis.shortcuts = []
  globalThis.optionsForPhone = {duo:()=>shortcuts.push('room'),download:()=>shortcuts.push('save'),cast:()=>routes++,airVideo:video=>{
    mockOutput(video)
    Object.defineProperties(video,{
      webkitSupportsPresentationMode:{value:mode=>mode==='picture-in-picture'},
      webkitPresentationMode:{value:'inline',writable:true},
      webkitSetPresentationMode:{value:mode=>{
        video.webkitPresentationMode=mode
        video.dispatchEvent(new Event('webkitpresentationmodechanged'))
      }}
    })
  }}
  run({},optionsForPhone)
}

async function test(browser,width,height,tablet=false) {
  const wide = tablet && width>=744 && height>=540
  const p = await browser.newPage({viewport:{width,height},hasTouch:true})
  try {
    const failures = []
    p.on('pageerror',e=>failures.push(e.message))
    p.setDefaultTimeout(2800)
    await p.route('**/*',r=>r.abort())
    await p.addInitScript({content:read('Resources/guard.js')})
    const html = '<!doctype html><html class="still'+(wide?' pad-canvas':'')+'"><head><meta charset="utf-8"><style>'+css+
      (tablet?read('iPhone/Web/tablet.css'):'')+'</style></head><body class="watching"><div class="playerHost" id="host"></div><script>'+
      'globalThis.nekoTablet='+tablet+';'+source+';('+install.toString()+')()</script></body></html>'
    await p.setContent(html)
    await p.waitForSelector('.np-player[data-mode=media]')
    const tap = selector=>p.locator(selector).tap()
    if (width > height) await p.evaluate(()=>{
      for (const [edge,inset] of [['sal',54],['sar',54],['sab',21]]) {
        document.documentElement.style.setProperty('--native-'+edge,inset+'px')
      }
    })
    const links = p.locator('.np-mobile-links button')
    assert.equal(await links.count(),2)
    await p.evaluate(()=>media().play())
    if(wide){
      assert.ok(await links.first().isVisible())
      assert.ok(await links.last().isVisible())
    }else if(height > width){
      assert.equal(await links.first().isVisible(),false)
      for(const state of ['duo-unread','neko-duo']){
        await p.evaluate(state=>document.body.classList.add(state),state)
        assert.ok(await links.first().isVisible())
        assert.equal(await links.last().isVisible(),false)
        await p.evaluate(state=>document.body.classList.remove(state),state)
      }
    }
    await p.evaluate(()=>media().pause())
    if(width>height){
      assert.equal(await p.locator('.np-center .np-big').isVisible(),height>460)
      assert.ok(await p.locator('.np-controls .np-play').isVisible())
    }
    const sizes = await links.evaluateAll(actions=>actions.map(b=>{
      const r=b.getBoundingClientRect()
      return r.width>=44&&r.height>=44&&r.left>=0&&r.right<=innerWidth&&b.scrollWidth<=b.clientWidth+1
    }))
    assert.deepEqual(sizes,[true,true])
    if(height > width && !wide) assert.deepEqual(await links.allInnerTexts(),['Ver juntos','Descargar'])
    if(wide){
      const accessible=await p.locator('.np-top button,.np-controls button').evaluateAll(nodes=>nodes
        .filter(el=>el.offsetWidth && el.offsetHeight && getComputedStyle(el).visibility==='visible')
        .every(button=>{
          const r=button.getBoundingClientRect()
          return r.width>=44 && r.height>=44 && r.left>=0 && r.right<=innerWidth &&
            button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }))
      assert.ok(accessible,'Unreachable tablet controls at '+width+'×'+height)
    }
    await tap('.np-mobile-links .np-outside-duo')
    await tap('.np-mobile-links .np-save')
    assert.deepEqual(await p.evaluate(()=>shortcuts),['room','save'])
    const shortcut = width>700?['.np-quality','priority']:width>=375&&width<height?['.np-rate','speed']:null
    if(shortcut){
      const [trigger,group] = shortcut
      await tap(trigger)
      const selected = p.locator('[data-group='+group+'] [aria-pressed=true]')
      assert.ok(await selected.evaluate(button=>{
        const r=button.getBoundingClientRect()
        return document.activeElement===button&&r.top>=q('.np-panel-head').getBoundingClientRect().bottom-1&&
          r.bottom<=q('.np-panel').getBoundingClientRect().bottom+1
      }),'Quick setting hidden at '+width+'×'+height)
      await p.keyboard.press('Escape')
      assert.ok(await p.locator(trigger).evaluate(button=>document.activeElement===button))
    }
    await tap('.np-cast')
    assert.equal(await p.locator('.np-cast').getAttribute('aria-keyshortcuts'),null)
    const fits=await p.locator('.np-outputs').evaluate(box=>{
      const r=box.getBoundingClientRect()
      return box.open&&r.left>=0&&r.top>=0&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5&&
        box.scrollWidth<=box.clientWidth+1&&box.scrollHeight<=box.clientHeight+1&&
        [...box.querySelectorAll('button')].every(b=>b.offsetHeight>=44&&b.offsetWidth>=44&&b.scrollWidth<=b.clientWidth+1)
    })
    assert.ok(fits,'AirPlay layout at '+width+'×'+height)
    await tap('.np-airplay')
    assert.equal(await p.evaluate(()=>media().requests),1)
    await p.evaluate(()=>{
      media().webkitCurrentPlaybackTargetIsWireless=true
      media().dispatchEvent(new Event('webkitcurrentplaybacktargetiswirelesschanged'))
    })
    await tap('.np-cast')
    assert.equal(await p.locator('.np-outputs').getAttribute('data-route'),'active')
    assert.match(await p.textContent('.np-airplay small'),tablet?/iPad/:/iPhone/)
    await tap('.np-outputs-more')
    assert.equal(await p.evaluate(()=>routes),1)
    await p.evaluate(()=>{
      media().webkitCurrentPlaybackTargetIsWireless=false
      media().dispatchEvent(new Event('webkitcurrentplaybacktargetiswirelesschanged'))
    })
    const show = async()=>{
      await tap('.np-settings')
      const fits = await p.locator('.np-panel').evaluate(el=>{
        const r=el.getBoundingClientRect(),landscape=innerWidth>innerHeight
        return r.top>=0&&r.bottom<=innerHeight-(landscape?21:0)+1&&
          r.left>=(landscape?54:0)&&r.right<=innerWidth-(landscape?54:0)+1&&
          (!landscape||el.querySelector('[data-group=priority]').getBoundingClientRect().bottom<=r.bottom)
      })
      assert.ok(fits,'Settings outside the usable area at '+width+'×'+height)
      await tap('.np-phone-timer summary')
      const layout = await p.locator('.np-phone-timer').evaluate(el=>{
        const buttons=[...el.querySelectorAll('button')]
        return buttons.length===6 && buttons.every(b=>b.scrollWidth<=b.clientWidth+1 && b.offsetHeight>=44)
          && el.closest('.np-panel').scrollWidth<=el.closest('.np-panel').clientWidth+1
      })
      assert.ok(layout,'Tamaño o desbordamiento en '+width+'×'+height)
    }
    const pick = label=>p.getByRole('button',{name:label,exact:true}).tap()
    await show()
    await pick('Pausar en 30 minutos')
    assert.match(await p.textContent('.np-phone-timer summary span'),/^Pausa \d{1,2}:\d{2}/)
    await p.evaluate(()=>run({},optionsForPhone))
    await p.waitForSelector('.np-player[data-mode=media]')
    await show()
    assert.equal(await p.textContent('.np-phone-timer button[aria-pressed=true]'),'30 min')
    await pick('Parar al terminar este vídeo')
    assert.equal(await p.textContent('.np-phone-timer summary span'),'Al terminar')
    await tap('.np-phone-timer summary')
    await pick('Cancelar temporizador')
    assert.deepEqual(await p.evaluate(()=>timers),[30,-1,0])
    assert.equal(await p.locator('.np-phone-timer[data-active]').count(),0)
    await tap('.np-close')
    await tap('.np-mini[data-pip]')
    assert.equal(await p.locator('.np-mini').getAttribute('aria-pressed'),'true')
    await tap('.np-mini[data-pip]')
    assert.equal(await p.locator('.np-mini').getAttribute('aria-pressed'),'false')
    await p.evaluate(()=>media().pause())
    for (let i=0;i<2;i++) await p.touchscreen.tap(Math.round(width*.84),Math.round(height*.46))
    assert.deepEqual(await p.evaluate(()=>[media().paused,media().currentTime]),[true,10])
    await p.evaluate(()=>{
      media().play()
      q('.np-player').classList.add('np-idle')
      media().dispatchEvent(new Event('waiting'))
      tick(4700)
    })
    assert.equal(await p.locator('.np-player.np-idle').count(),0,'Long waits hid touch controls')
    await tap('.np-forward')
    await p.waitForFunction(()=>media().currentTime===20)
    assert.deepEqual(await p.evaluate(()=>errors),[])
    assert.deepEqual(failures,[])
    console.log('OK',width,height,'timer, recovery, cancellation, floating player and paused seeking')
  } finally {await p.close()}
}

;(async()=>{
  const browser = await webkit.launch({headless:true,executablePath:process.env.NEKO_WEBKIT})
  try {
    for(const layout of [[320,568],[375,667],[430,932],[667,375],[844,390],
      [744,1133,true],[1032,1376,true],[1194,834,true],[1376,1032,true],
      [692,1376,true],[966,1032,true],[692,973,true],[966,534,true]]) await test(browser,...layout)
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
