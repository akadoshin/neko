const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const source of ['platforms','taste','guide','mika','scoreboard'])require('../Resources/'+source+'.js')

test('Guides link to real sections without private data or arbitrary navigation',()=>{
  const actions=new Set()
  for(const row of require('./MikaScenarios/sets/help.json')){
    const guide=NekoGuide.resolve(row.q)
    assert.ok(guide,row.q)
    assert.ok(guide.steps.length>0&&guide.steps.length<=2&&guide.answer.trim())
    actions.add(guide.destination)
  }
  assert.deepEqual(actions,new Set(['profile','settings','manage']))
})
test('Title and profile questions keep dedicated tools',()=>{
  for(const batch of ['clues','dialogue','titles','measurements','discover','reviews'])
    for(const row of require('./MikaScenarios/sets/'+batch+'.json'))assert.equal(NekoGuide.resolve(row.q),undefined,row.q)
})
test('Refusals retain traceability and skip external providers',async()=>{
  const id='12345678-5678-4567-9876-122233334444'
  globalThis.companionStatus='available'
  const response=await NekoMika.plan({state:{assistantAI:true},rows:[],message:'¿Qué anime era?',live:()=>true,
    status:()=>{},call:async key=>key==='secondOpinion'?'["openai","anthropic"]':JSON.stringify({status:'declined',id})})
  assert.equal(response.routing.id,id)
  assert.equal(response.routing.status,'declined')
  assert.equal(response.inference,undefined)
  assert.equal(response.routing.model,undefined)
  assert.deepEqual(response.providers,[])
  assert.equal(NekoMika.record({status:'declined',id:'inventado',ms:1}),undefined)
})
test('Routing distinguishes missing context, source changes and format requests',()=>{
  const next='¿Por qué la segunda opción?'
  assert.equal(NekoMika.clues(next,NekoTaste.plan(next),[]).referring,true)
  const explain='¿Cómo distinguir una ONA de una serie de TV?'
  assert.equal(NekoMika.clues(explain,NekoTaste.plan(explain),[]).explain,true)
  const {parse}=NekoScoreboard
  assert.equal(parse('¿Cuánto puntúa «Death Note» en AniList?').provider,'ani')
  const last={route:'ratings',plan:{format:'series'},ratingTarget:{slug:'uno',source:'jk',title:'Prueba',type:'Serie',year:'2009'}}
  const request=parse('¿Y ahora según MyAnimeList?',last)
  assert.equal(request.mode,'score')
  assert.equal(request.provider,'mal')
  assert.equal(request.switching,true)
  assert.equal(parse('¿Y ahora según MyAnimeList?',{...last,route:'search'}),undefined)
})

const functions=[
  ['¿Cómo descargo un episodio?', 'Descargar vídeo actual', '⌘⌥S'],
  ['¿Cómo guardar el vídeo sin conexión?', 'Descargar vídeo actual', 'sin restricciones'],
  ['¿Dónde están mis descargas?', 'Abrir descargas','⌘⇧D'],
  ['¿Dónde guarda Neko los archivos descargados?', 'Abrir carpeta de este perfil en Finder','⌘⇧D'],
  ['¿Cómo importo un MP4?', 'Importar','MP4, M4V o MOV'],
  ['¿Cómo exporto un vídeo?', 'Guardar como…','copia original'],
  ['¿Cómo puedo ver juntos con mi pareja?', 'Crear sala','⌘⇧J'],
  ['¿Cómo funciona Dúo a distancia?', 'Crear sala','servidor de enlace'],
  ['¿Cómo me uno a una sala?', 'Unirme','diez minutos'],
  ['¿Cómo volver a sincronizar la reproducción?', 'Volver a sincronizar','activa'],
  ['¿Cómo activar la miniatura?', 'Mini reproductor','⌘⇧M'],
  ['¿Dónde está el temporizador?', 'Temporizador','15, 30, 45 o 60'],
  ['¿Cómo cancelar el temporizador?', 'Cancelar temporizador','pausa programada'],
  ['¿Cómo transmito a mi televisor?', 'Transmitir a otra pantalla','⌘⇧T'],
  ['¿Cómo funciona AirPlay?', 'Transmitir a otra pantalla','si está disponible'],
  ['¿Cómo uso Chromecast?', 'Google Cast','sonido sigue en el Mac']
]
for(const [question,step,fact] of functions){
  test('Mac guide · '+question,()=>{
    const row=NekoGuide.resolve(question)
    assert.ok(row)
    const evidence=NekoGuide.evidence(row,{name:'Privado',token:'secreto',undefined:true})
    assert.equal(evidence.length,2)
    assert.match(evidence[0],/^(Reproducción|Ver juntos) › /)
    assert.equal(evidence[0].split(' › ').at(-1),step)
    assert.ok(evidence[1].includes(fact))
    assert.ok(evidence.every(s=>Buffer.byteLength(s)<=380&&!/Privado|secreto/.test(s)))
    const el=(tag,cls,text)=>({tag,cls,text,style:{},dataset:{},children:[],setAttribute(){},append(...nodes){this.children.push(...nodes)}})
    const forbidden=()=>assert.fail('Native menus offer no navigation action')
    const view=NekoGuide.render({turn:{route:'guide',question,items:[],answer:'Respuesta'},el,btn:forbidden,open:forbidden,state:{}})
    assert.equal(view.dataset.view,'guide')
    assert.deepEqual(view.children[0].children.map(node=>node.text),evidence[0].split(' › '))
  })
}
test('Mac routes reject fabricated evidence and preserve recommendations',()=>{
  for(const q of ['¿Qué puedo ver con mi pareja?', 'Quiero ver «Dúo»','¿Qué series puedo descargar?',
    '¿Qué anime me recomiendas para ver juntos?', 'Quiero ver una serie con mi pareja','¿Qué ver en mi TV?',
    '¿Cómo se llama la película de una pareja a distancia?','¿Cómo guardo el episodio en mi lista?']){
    assert.equal(NekoGuide.resolve(q),undefined,q)
  }
  assert.deepEqual(NekoGuide.evidence({destination:'duo',facts:['Inventado']},{}),[])
})
test('Mac guides match Swift shortcuts and controls',()=>{
  const read=file=>require('node:fs').readFileSync(require('node:path').join(__dirname,'../Sources/',file+'.swift'),'utf8')
  const app=read('App'),sources=[app,read('OfflineView'),read('Desk'),read('DuoPanel'),read('TVControls')].join('\n')
  const labels=new Map(Array.from(read('NekoLanguage').matchAll(/^\s*"([^"]+)":\s*"([^"]+)"/gm),([,key,value])=>[key,value]))
  const localized=sources.replace(/NekoLanguage\.text\("([^"]+)"(?:, language:language)?\)/g,(_,key)=>JSON.stringify(labels.get(key)??key))
  for(const [question] of functions){
    const row=NekoGuide.resolve(question)
    for(const step of row.steps){
      for(const part of step.split(' o '))assert.ok(localized.includes('"'+part+'"'),part)
    }
    for(const [,symbol,letter] of row.answer.matchAll(/⌘(⇧|⌥)([A-Z])/g)){
      const modifier=symbol==='⇧'?'shift':'option'
      const shortcut='.keyboardShortcut("'+letter.toLowerCase()+'",modifiers:[.command,.'+modifier+'])'
      assert.ok(app.replace(/\s+/g,'').includes(shortcut),shortcut)
    }
  }
})
test('The guide links to quota and privacy controls in the profile',()=>{
  for(const q of ['¿Dónde veo el cupo de Mika?', '¿Cuántos análisis me quedan?', '¿Cómo desactivo los análisis en línea?']){
    const guide=NekoGuide.resolve(q)
    assert.equal(guide?.key,'assistantCloud',q)
    assert.equal(guide.destination,'profile')
    assert.match(NekoGuide.evidence(guide,{assistantCloud:false}).join(' '),/Desactivado/)
  }
})

test('Profile help distinguishes local startup, single-profile resets and device-wide resets',()=>{
  for(const [prompt,id] of [
    ['¿Puedo cambiar el perfil principal a otro?', 'primaryProfile'],
    ['¿Cómo elijo el perfil al iniciar Neko?', 'startupProfile'],
    ['¿Cómo elimino mi perfil principal?', 'deleteProfile'],
    ['¿Cómo borro un perfil de Neko?', 'deleteProfile'],
    ['How do I reset a profile in Neko?', 'resetProfile'],
    ['¿Cómo restablezco mi perfil?', 'resetProfile'],
    ['Quiero borrar y reiniciar todo', 'resetDevice'],
    ['How do I choose a default profile?', 'primaryProfile'],
    ['How do I use the last profile when Neko starts?', 'startupProfile'],
    ['Can I delete my primary profile?', 'deleteProfile'],
    ['How can I reset my profile?', 'resetProfile'],
    ['How can I reset Neko?', 'resetDevice']
  ]){
    const guide=NekoGuide.resolve(prompt)
    assert.equal(guide?.id,id,prompt)
    assert.equal(guide.destination,'manage')
  }
})
