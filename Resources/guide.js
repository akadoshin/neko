;(() => {
  'use strict'
  // Rutas de solo lectura. La decisión de cambiar un ajuste siempre es de la persona.
  const destinations={settings:['Preferencias','gear'],profile:['Mi perfil','user'],manage:['Perfiles','deck'],playback:['Reproducción'],duo:['Ver juntos']}
  const topics=[],manual=[]
  function guide(words,destination,steps,facts,key){
    const answer=facts.join('. ')+'.'
    const row=Object.freeze({words,destination,steps:Object.freeze(steps),facts:Object.freeze(facts),answer,key})
    if(destinations[destination][1])topics.push(row)
    else manual.push(row)
  }
  function evidence(row,state){
    if(!topics.includes(row)&&!manual.includes(row))return []
    const route=[destinations[row.destination][0],...row.steps].join(' › ')
    const facts=[route,row.facts.join('. ')]
    const value=row.key&&state?.[row.key]
    if(typeof value==='boolean')facts.push(value?'Activado':'Desactivado')
    return facts
  }
  guide(/\b(?:siguiente (?:capitulo|episodio)|(?:capitulo|episodio) siguiente|autoplay|reproduccion automatica|avance automatico)\b/,'settings',
    ['Anime','Reproducir el siguiente'],['Inicio automático del siguiente episodio al terminar el actual'],'autoNext')
  guide(/\b(?:precarg\w*|menos datos|consumo de datos|ahorrar datos|carg\w* mas rapido)\b/,'settings',
    ['Precarga de vídeo'],['Preparación anticipada del vídeo al reanudar o avanzar','Ahorro de datos con la precarga desactivada'],'prefetch')
  guide(/\b(?:borr\w*|elimin\w*|limpi\w*)\b.*\b(?:historial|progreso)\b/,'settings',
    ['Borrar progreso','Confirmar borrado'],['Borrado del progreso guardado del perfil activo','Confirmación obligatoria antes de borrar'])
  guide(/\b(?:historial|progreso|recordar (?:el )?minuto|recordar donde|guard\w* (?:el )?(?:punto|lugar|minuto|donde)|reanudar)\b/,'settings',
    ['Anime','Recordar el progreso'],['Reanudación desde el último punto guardado','Historial independiente por perfil'],'remember')
  guide(/\b(?:region|pais|colombia)\b.*\bcrunchyroll\b|\bcrunchyroll\b.*\b(?:region|pais|colombia)\b/,'settings',
    ['Crunchyroll','Región'],['Selección del país donde se usa Crunchyroll','Acceso sujeto a cuenta y licencias regionales'])
  guide(/\bcrunchyroll\b/,'settings',['Crunchyroll','Priorizar en el catálogo'],
    ['Prioridad de Crunchyroll al explorar el catálogo','Reproducción en Neko si hay vídeo disponible. Enlace externo opcional'],'prioritizeCR')
  guide(/\b(?:destacados|carrusel (?:principal|de inicio))\b/,'settings',['Rotar destacados'],
    ['Rotación automática de los destacados de Inicio'],'rotate')
  guide(/\b(?:animaciones|transiciones|movimiento)\b/,'settings',['Animaciones'],
    ['Movimiento y transiciones de la interfaz del perfil activo'],'motion')
  guide(/\b(?:notas de internet|valoraciones|resenas (?:en linea|en internet)|consultas a imdb)\b/,'settings',
    ['Valoraciones en internet'],['Consulta de notas y reseñas externas','IMDb · primera consulta de unos 15 MB'],'ratingsOnline')
  guide(/\b(?:crear|creo|agregar|agrego|anad\w*|anado|nuevo)\b.*\bperfil\b/,'manage',['Crear perfil'],
    ['Nuevo perfil con nombre, avatar y color','Hasta ocho perfiles en este Mac'])
  guide(/\b(?:avatar|color de neko|color de mi perfil|nombre (?:de|del) (?:mi )?perfil|editar mi perfil)\b/,'profile',
    ['Editar perfil'],['Edición de nombre, avatar y color del perfil activo','Guardar cambios al terminar'])
  guide(/\b(?:borr\w*|elimin\w*)\b.*\bperfil\b/,'manage',['Editar perfil','Eliminar perfil'],
    ['Eliminación de un perfil secundario desde otro perfil','El perfil principal se conserva. El borrado de lista, progreso, ajustes y chat es irreversible'])
  guide(/\b(?:otro perfil|perfiles|cambi\w* (?:de |el |mi )?perfil)\b/,'manage',['Cambiar perfil'],
    ['Selección del avatar para cambiar de perfil','Listas, progreso, ajustes y conversaciones independientes'])
  guide(/\b(?:evitar|excluir|bloquear|ocultar|no me recomiende\w*|dejar de (?:ver|recibir))\b.*\b(?:generos?|recomendaciones|terror|drama|romance)\b/,'profile',
    ['Mis géneros','Evitar'],['Exclusión de géneros en las recomendaciones','Otra pulsación retira el filtro'])
  guide(/\b(?:mis generos|generos favoritos|preferencias de anime|generos de mi perfil|mis gustos)\b/,'profile',
    ['Mis géneros','Priorizar'],['Prioridad de los géneros elegidos en las recomendaciones','Guardado automático'])
  guide(/\b(?:aprendizaje|aprender de mi actividad|aprend\w* (?:de|con)|usar mi actividad|personalizacion)\b/,'profile',
    ['Mika y mi privacidad','Aprender de mi actividad'],['Personalización según lista, series terminadas y pendientes','Desactivar el aprendizaje elimina las señales de abandono'],'learning')
  guide(/\b(?:analisis en linea|ia en (?:linea|la nube)|mika en (?:linea|la nube)|(?:cupo|limite)(?: diario)? (?:de (?:mika|analisis|ia)|del chat)|openai|anthropic)\b/,'profile',
    ['Mika y mi privacidad','Análisis en línea'],['Neko gestiona el acceso a los modelos en línea','En el perfil puedes consultar los análisis disponibles y cuándo se renuevan, o usar solo las funciones locales'],'assistantCloud')
  guide(/\b(?:conversacion|conversaciones|chat|mensajes)\b/,'profile',
    ['Mika y mi privacidad','Guardar conversación'],['Conservación del chat entre sesiones','Hasta 12 intercambios por perfil. Al desactivar se elimina la copia guardada. Papelera para borrar solo este chat'],'rememberChat')
  guide(/\b(?:ia|inteligencia artificial|apple intelligence|modelo local)\b/,'profile',
    ['Mika y mi privacidad','Usar IA en Mika'],['Interpretación de preguntas mediante Apple Intelligence cuando esté disponible','Catálogo disponible con la IA desactivada'],'assistantAI')

  // Estas rutas describen menús nativos del Mac. Mika no ejecuta sus acciones.
  guide(/\bimport\w*\b.*\b(?:archivos?|copias?|videos?|peliculas?|episodios?|descargas?|mp4|m4v|mov)\b|\b(?:videos?|archivos?) (?:propios?|locales?|de mi mac)\b/,'playback',
    ['Abrir descargas','Importar'],['Pulsa ⌘⇧D, selecciona Importar y elige uno o varios vídeos de este Mac','Puedes importar archivos MP4, M4V o MOV al perfil activo'])
  guide(/\b(?:export\w*|guardar como|guardar (?:una )?copia (?:en|fuera))\b.*\b(?:archivos?|copias?|videos?|descargas?|episodios?|peliculas?|carpeta|disco|usb)\b/,'playback',
    ['Abrir descargas','Guardar como…'],['En Descargas, pulsa Guardar como… junto al vídeo y elige el destino','La copia original permanece en el perfil activo'])
  guide(/\b(?:carpeta|finder|ubicacion|donde (?:se )?(?:guard\w*|almacen\w*|qued\w*))\b.*\b(?:descargas?|descargad[oa]s?|archivos?|videos?|copias?)\b|\b(?:descargas?|descargad[oa]s?)\b.*\b(?:carpeta|finder|ubicacion)\b/,'playback',
    ['Abrir descargas','Abrir carpeta de este perfil en Finder'],['Pulsa ⌘⇧D y elige el icono de carpeta para abrir los archivos del perfil activo en Finder','Para obtener otra copia usa Guardar como… junto al vídeo'])
  guide(/\b(?:descargas|descargad[ao]s?|mis archivos|mis copias)\b/,'playback',
    ['Abrir descargas'],['Pulsa ⌘⇧D y busca el título en las descargas del perfil activo','Desde allí puedes reproducir las copias disponibles sin conexión'])
  guide(/\b(?:descarg(?:ar\w*|o|ue|a|ando)|sin (?:conexion|internet)|offline|guard\w* (?:el |un |este |ese )?(?:video|episodio|capitulo|archivo|anime|pelicula))\b/,'playback',
    ['Descargar vídeo actual'],['Durante la reproducción, pulsa ⌘⌥S y confirma con Descargar para guardar la copia en este perfil','Solo se admiten enlaces directos compatibles sin restricciones de descarga'])
  guide(/\b(?:volver a sincronizar|resincroniz\w*|desincroniz\w*)\b/,'duo',
    ['Volver a sincronizar'],['Con la reproducción conjunta activa, elige Volver a sincronizar para corregir la diferencia entre los dos Mac'])
  guide(/\b(?:unirme|me uno|entrar|entro|pegar|acept\w*)\b.*\b(?:sala|invitacion|codigo|ver juntos|duo)\b/,'duo',
    ['Abrir sala','Unirme'],['Pulsa ⌘⇧J, elige Unirme, pega la invitación y pulsa Unirme a la sala','El código privado dura diez minutos. Acepta solo invitaciones de confianza'])
  guide(/\b(?:ver juntos|en pareja|con mi pareja|cre(?:ar|o) (?:una )?sala|invitar a|sincroniz(?:ar|o) (?:el video|la reproduccion)|(?:modo|usar|uso|funciona|activar|activo|en) duo|ver (?:anime )?a distancia)\b/,'duo',
    ['Abrir sala','Crear sala'],['Pulsa ⌘⇧J, elige Misma red o A distancia y pulsa Crear invitación. Envía el código en privado para que la otra persona elija Unirme','Cada Mac carga su vídeo. A distancia requiere un servidor de enlace de Neko accesible desde ambos Mac'])
  guide(/\b(?:mini ?reproductor|(?:ver |ventana |modo |en |la )miniatura|ventana (?:flotante|pequena)|picture in picture|pip)\b/,'playback',
    ['Mini reproductor'],['Mientras ves el vídeo, pulsa ⌘⇧M para llevarlo a la ventana miniatura','Vuelve a pulsar ⌘⇧M para recuperar la ventana normal'])
  guide(/\b(?:cancel\w*|quit\w*|desactiv\w*)\b.*\b(?:temporizador|pausa programada)\b/,'playback',
    ['Pausa programada o Al terminar','Cancelar temporizador'],['Durante la reproducción, abre el menú de la pausa activa y elige Cancelar temporizador','Solo aparece si ya hay una pausa programada'])
  guide(/\b(?:temporizador|pausa programada|(?:paus\w*|deten\w*|parar|pare|apag\w*)\b.*\b(?:minutos|al terminar|al final|automaticamente))\b/,'playback',
    ['Temporizador'],['Durante la reproducción programa una sola pausa para dentro de 15, 30, 45 o 60 minutos o elige Al terminar este vídeo','La opción de parar al terminar no aparece en listas de reproducción de canales'])
  guide(/\b(?:chromecast|google (?:cast|tv))\b/,'playback',
    ['Transmitir a otra pantalla','Google Cast'],['Durante la reproducción pulsa ⌘⇧T, elige Google Cast y abre Google Chrome. Comparte solo la ventana de Neko y transmite la pestaña','El receptor debe estar en la misma red. El sonido sigue en el Mac'])
  guide(/\b(?:transmit\w*|airplay|otra pantalla|segunda pantalla|apple tv|(?:en|a|al) (?:mi |la |el )?(?:televisor|tele|tv|smart tv))\b/,'playback',
    ['Transmitir a otra pantalla'],['Durante la reproducción pulsa ⌘⇧T y elige una pantalla conectada o AirPlay de vídeo si está disponible','Al ampliar el escritorio el vídeo va al televisor y el mando queda en el Mac'])

  const helpRequest=/\b(?:como|donde|cuando|puedo|se puede|por que|quiero|necesito|que formatos|que atajo|me ayudas|es posible|no encuentro|no consigo|no me deja|no funciona)\b/
  const purpose=/\b(?:como (?:puedo |hago (?:para |que )?|le hago para )?|donde (?:se |puedo |esta |estan )?|quiero |necesito |me ayudas a |puedo |es posible |para que sirven? )/
  const operation=/\b(?:activ\w*|desactiv\w*|encend\w*|apag\w*|configur\w*|cambi\w*|ajust\w*|pon\w*|pongo|edit\w*|redu\w*|ahorr\w*|quit\w*|elimin\w*|borr\w*|cre[ao]\w*|agreg\w*|anad\w*|guard\w*|record\w*|eleg\w*|evit\w*|bloque\w*|exclu\w*|ocult\w*|prioriz\w*|personaliz\w*|precarg\w*|dej\w* de|automati\w*|menos datos|no me recomiende\w*|consumo de datos|servir|sirven?)\b/
  function resolve(message){
    if(typeof message!=='string'||/[«»“”"]/.test(message))return
    const q=message.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[¿?¡!,.]/g,' ').replace(/\s+/g,' ').trim()
    if(/\b(?:busca|sugiereme|recomiendame|compara|parecid[oa]s? a|como se llama|algo como|nota de|mejor valorad\w*|que (?:animes?|series?|peliculas?)|en mi lista|que (?:podemos|puedo|deberia|me recomiendas) ver|que ver|algo (?:para |que )?ver|de que trata|recomiendas?|sugieres?)\b/.test(q))return
    if(/\b(?:cupo|limite|cuantos analisis)\b/.test(q)&&/\b(?:mika|analisis|ia|chat)\b/.test(q)){
      return topics.find(row=>row.key==='assistantCloud')
    }
    if(helpRequest.test(q)&&!/\bquiero ver (?!juntos|en (?:miniatura|mi tv|la tele|pareja)|sin (?:conexion|internet))/.test(q)){
      const match=manual.find(row=>row.words.test(q))
      if(match)return match
    }
    if(!purpose.test(q)||!operation.test(q)||/\bquiero ver\b/.test(q))return
    return topics.find(row=>row.words.test(q))
  }
  function render({turn,el,btn,icon,state,open}){
    if(turn.route!=='guide'||turn.items.length)return
    const row=resolve(turn.question)
    if(!row)return
    const [title,glyph]=destinations[row.destination]
    const shell=el('section','mk-scene mk-guide')
    shell.dataset.view='guide'
    shell.setAttribute('aria-label',glyph?'Cómo encontrar el ajuste':'Cómo encontrar la función en el Mac')
    const steps=el('ol','mk-steps')
    for(const name of [title,...row.steps])steps.append(el('li','',name))
    const bar=el('div','mk-guide-actions')
    if(row.key&&typeof state?.[row.key]==='boolean'){
      const on=state[row.key]
      const status=el('span',on?'mk-enabled':'')
      status.append(icon(on?'check':'remove',15),el('span','',on?'Activado':'Desactivado'))
      bar.append(status)
    }
    if(glyph){
      const button=btn('ns-outline','Abrir '+title,()=>open(row.destination),glyph,17)
      button.dataset.destination=row.destination
      bar.append(button)
    }
    shell.append(steps)
    const note=row.facts[1]
    if(note&&!String(turn.answer||'').toLowerCase().includes(note.toLowerCase())){
      const notice=el('small','ns-reason',note+'.')
      notice.style.cssText='display:block;margin-top:10px;font-size:13px;color:var(--dim);white-space:normal;line-height:1.45'
      shell.append(notice)
    }
    if(glyph)shell.append(bar)
    return shell
  }
  globalThis.NekoGuide=Object.freeze({resolve,render,evidence})
})()
