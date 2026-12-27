/* Ejecutar con Node y WebKit de Playwright. No abre páginas de terceros. */
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {webkit} = require(process.env.NEKO_PLAYWRIGHT || 'playwright')
const read = file => fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8')
const styles = JSON.parse(read('Tests/Playback/Test.swift').match(/let css=try (\[.*?\]).map/)[1])
const css = [...styles.map(file=>'Resources/'+file),'Resources/journal.css',
  ...['phone','catalogMobile','studioMobile','videoMobile'].map(name=>'iPhone/Web/'+name+'.css')].map(read).join('\n')
const source = ['Tests/Playback/mock.js',...['catalog','routing','icons','cinema','advance','standby','player']
  .map(name=>'Resources/'+name+'.js'),'iPhone/Web/videoMobile.js'].map(read).join('\n;\n')

function install() {
  globalThis.nekoPhone = true
  globalThis.nekoSession = 'test'
  globalThis.profileBook = {active:'p1'}
  globalThis.timers = []
  let minutes = 0
  globalThis.webkit = {messageHandlers:{neko:{postMessage:packet=>{
    if (packet.action !== 'phoneSleep') return
    if (packet.session !== nekoSession || packet.profileID !== profileBook.active) throw Error('Perfil o sesión incorrectos')
    if (packet.value !== 'state') {
      timers.push(packet.value)
      minutes = packet.value
    }
    window.dispatchEvent(new CustomEvent('nekoSleep',{detail:{minutes,deadline:Date.now()+minutes*60000}}))
  }}}}
  globalThis.optionsForPhone = {duo:()=>{},download:()=>{},airVideo:video=>{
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

async function test(browser,width,height) {
  const p = await browser.newPage({viewport:{width,height},hasTouch:true})
  try {
    const failures = []
    p.on('pageerror',e=>failures.push(e.message))
    p.setDefaultTimeout(2800)
    await p.route('**/*',r=>r.abort())
    const html = '<!doctype html><html class="still"><head><meta charset="utf-8"><style>'+css+
      '</style></head><body class="watching"><div class="playerHost" id="host"></div><script>'+
      source+';('+install.toString()+')()</script></body></html>'
    await p.setContent(html)
    await p.waitForSelector('.np-player[data-mode=media]')
    const tap = selector=>p.locator(selector).tap()
    const show = async()=>{
      await tap('.np-settings')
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
    assert.deepEqual(await p.evaluate(()=>errors),[])
    assert.deepEqual(failures,[])
    console.log('OK',width,height,'temporizador, recuperación, cancelación, miniatura y salto en pausa')
  } finally {await p.close()}
}

;(async()=>{
  const browser = await webkit.launch({headless:true,executablePath:process.env.NEKO_WEBKIT})
  try {
    for(const [width,height] of [[320,568],[375,667],[430,932],[667,375],[844,390]]) await test(browser,width,height)
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
