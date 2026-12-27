const {test}=require('node:test')
const assert=require('node:assert/strict')
for(const source of ['platforms','taste','guide','mika','scoreboard'])require('../Resources/'+source+'.js')

test('Las guías remiten a secciones reales sin datos privados ni navegación libre',()=>{
  const actions=new Set()
  for(const row of require('./MikaScenarios/sets/ayuda.json')){
    const guide=NekoGuide.resolve(row.q)
    assert.ok(guide,row.q)
    assert.ok(guide.steps.length>0&&guide.steps.length<=2&&guide.answer.trim())
    actions.add(guide.destination)
  }
  assert.deepEqual(actions,new Set(['profile','settings','manage']))
})
test('Una consulta sobre una obra o sobre el perfil conserva su propia herramienta',()=>{
  for(const batch of ['pistas','dialogo','titulos','medidas','descubrir','critica'])
    for(const row of require('./MikaScenarios/sets/'+batch+'.json'))assert.equal(NekoGuide.resolve(row.q),undefined,row.q)
})
test('Ante un rechazo la app conserva la trazabilidad y descarta los proveedores externos',async()=>{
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
test('El enrutador diferencia ausencia de contexto, cambio de fuente y consulta de formatos',()=>{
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
  test('Guía del Mac · '+question,()=>{
    const row=NekoGuide.resolve(question)
    assert.ok(row)
    const evidence=NekoGuide.evidence(row,{name:'Privado',token:'secreto',undefined:true})
    assert.equal(evidence.length,2)
    assert.match(evidence[0],/^(Reproducción|Ver juntos) › /)
    assert.equal(evidence[0].split(' › ').at(-1),step)
    assert.ok(evidence[1].includes(fact))
    assert.ok(evidence.every(s=>Buffer.byteLength(s)<=380&&!/Privado|secreto/.test(s)))
    const el=(tag,cls,text)=>({tag,cls,text,style:{},dataset:{},children:[],setAttribute(){},append(...nodes){this.children.push(...nodes)}})
    const forbidden=()=>assert.fail('No se ofrece una acción de navegación para un menú nativo')
    const view=NekoGuide.render({turn:{route:'guide',question,items:[],answer:'Respuesta'},el,btn:forbidden,open:forbidden,state:{}})
    assert.equal(view.dataset.view,'guide')
    assert.deepEqual(view.children[0].children.map(node=>node.text),evidence[0].split(' › '))
  })
}
test('Las rutas del Mac no sustituyen una recomendación ni aceptan evidencia fabricada',()=>{
  for(const q of ['¿Qué puedo ver con mi pareja?', 'Quiero ver «Dúo»','¿Qué series puedo descargar?',
    '¿Qué anime me recomiendas para ver juntos?', 'Quiero ver una serie con mi pareja','¿Qué ver en mi TV?',
    '¿Cómo se llama la película de una pareja a distancia?','¿Cómo guardo el episodio en mi lista?']){
    assert.equal(NekoGuide.resolve(q),undefined,q)
  }
  assert.deepEqual(NekoGuide.evidence({destination:'duo',facts:['Inventado']},{}),[])
})
test('Las guías del Mac conservan los atajos y controles declarados en Swift',()=>{
  const read=file=>require('node:fs').readFileSync(require('node:path').join(__dirname,'../Sources/',file+'.swift'),'utf8')
  const app=read('App'),sources=[app,read('OfflineView'),read('Desk'),read('DuoPanel'),read('TVControls')].join('\n')
  for(const [question] of functions){
    const row=NekoGuide.resolve(question)
    for(const step of row.steps){
      for(const part of step.split(' o '))assert.ok(sources.includes('"'+part+'"'),part)
    }
    for(const [,symbol,letter] of row.answer.matchAll(/⌘(⇧|⌥)([A-Z])/g)){
      const modifier=symbol==='⇧'?'shift':'option'
      const shortcut='.keyboardShortcut("'+letter.toLowerCase()+'",modifiers:[.command,.'+modifier+'])'
      assert.ok(app.replace(/\s+/g,'').includes(shortcut),shortcut)
    }
  }
})
test('La guía lleva al cupo y al control de privacidad en el perfil',()=>{
  for(const q of ['¿Dónde veo el cupo de Mika?', '¿Cuántos análisis me quedan?', '¿Cómo desactivo los análisis en línea?']){
    const guide=NekoGuide.resolve(q)
    assert.equal(guide?.key,'assistantCloud',q)
    assert.equal(guide.destination,'profile')
    assert.match(NekoGuide.evidence(guide,{assistantCloud:false}).join(' '),/Desactivado/)
  }
})
