;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const en=globalThis.NekoLocale?.english
  // These links are read-only. Only the user can choose to change a setting.
  const destinations={
    friends:[en?'Friends':'Amigos','duo'],sharedLists:[en?'Shared lists':'Listas compartidas','viewers'],saved:[uiText('Mi lista'),'library'],
    settings:[uiText('Preferencias'),'gear'],profile:[uiText('Mi perfil'),'user'],manage:[uiText('Perfiles'),'deck'],playback:[uiText('Reproducción')],duo:[uiText('Ver juntos')]}
  const topics=[],manual=[]
  function guide(id,words,destination,steps,facts,key){
    const answer=facts.join('. ')+'.'
    const row=Object.freeze({id,words,destination,steps:Object.freeze(steps),facts:Object.freeze(facts),answer,key})
    if(['settings','profile','manage'].includes(destination))topics.push(row)
    else manual.push(row)
  }
  function evidence(row,state){
    if(!topics.includes(row)&&!manual.includes(row))return []
    const route=[destinations[row.destination][0],...row.steps].join(' › ')
    const facts=[route,row.facts.join('. ')]
    const value=row.key&&state?.[row.key]
    if(typeof value==='boolean')facts.push(value?uiText('Activado'):uiText('Desactivado'))
    return facts
  }
  guide('autoNext',/\b(?:siguiente (?:capitulo|episodio)|(?:capitulo|episodio) siguiente|autoplay|reproduccion automatica|avance automatico)\b/,'settings',
    ['Anime',uiText('Reproducir el siguiente')],[uiText('Inicio automático del siguiente episodio al terminar el actual')],'autoNext')
  guide('prefetch',/\b(?:precarg\w*|menos datos|consumo de datos|ahorrar datos|carg\w* mas rapido)\b/,'settings',
    [uiText('Precarga de vídeo')],[uiText('Preparación anticipada del vídeo al reanudar o avanzar'),uiText('Ahorro de datos con la precarga desactivada')],'prefetch')
  guide('clearProgress',/\b(?:borr\w*|elimin\w*|limpi\w*)\b.*\b(?:historial|progreso)\b/,'settings',
    [uiText('Borrar progreso'),uiText('Confirmar borrado')],[uiText('Borrado del progreso guardado del perfil activo'),uiText('Confirmación obligatoria antes de borrar')])
  guide('remember',/\b(?:historial|progreso|recordar (?:el )?minuto|recordar donde|guard\w* (?:el )?(?:punto|lugar|minuto|donde)|reanudar)\b/,'settings',
    ['Anime',uiText('Recordar el progreso')],[uiText('Reanudación desde el último punto guardado'),uiText('Historial independiente por perfil')],'remember')
  guide('region',/\b(?:region|pais|colombia)\b.*\bcrunchyroll\b|\bcrunchyroll\b.*\b(?:region|pais|colombia)\b/,'settings',
    ['Crunchyroll',uiText('Región')],[uiText('Selección del país donde se usa Crunchyroll'),uiText('Acceso sujeto a cuenta y licencias regionales')])
  guide('prioritizeCR',/\bcrunchyroll\b/,'settings',['Crunchyroll',uiText('Priorizar en el catálogo')],
    [uiText('Prioridad de Crunchyroll al explorar el catálogo'),uiText('Reproducción en Neko si hay vídeo disponible. Enlace externo opcional')],'prioritizeCR')
  guide('rotate',/\b(?:destacados|carrusel (?:principal|de inicio))\b/,'settings',[uiText('Rotar destacados')],
    [uiText('Rotación automática de los destacados de Inicio')],'rotate')
  guide('motion',/\b(?:animaciones|transiciones|movimiento)\b/,'settings',[uiText('Animaciones')],
    [uiText('Movimiento y transiciones de la interfaz del perfil activo')],'motion')
  guide('ratingsOnline',/\b(?:notas de internet|valoraciones|resenas (?:en linea|en internet)|consultas a imdb)\b/,'settings',
    [uiText('Valoraciones en internet')],[uiText('Consulta de notas y reseñas externas'),uiText('IMDb · primera consulta de unos 15 MB')],'ratingsOnline')
  guide('resetDevice',/\b(?:restable[cz]\w*|reinici\w*|resete\w*) (?:mi |la app de )?neko\b|\b(?:restable[cz]\w*|reinici\w*|borr\w*|resete\w*|elimin\w*) (?:todos (?:los|mis) perfiles|todo(?: en neko)?$|todos los datos de neko)\b|\bempezar de cero (?:con|en) neko\b/,'manage',
    [en?'Reset Neko on this device':'Restablecer Neko en este dispositivo'],
    [en?'This removes all local profiles, downloads and settings after you type RESET and confirm':'Se borran todos los perfiles, descargas y ajustes locales al escribir BORRAR y confirmar',
      en?'Cloud accounts remain available if you keep the recovery keys or access on another device':'Para volver a las cuentas en la nube, guarda las claves de recuperación o conserva el acceso en otro dispositivo'])
  guide('resetProfile',/\b(?:restable[cz]\w*|reinici\w*|resete\w*|empezar de cero)\b.*\bperfil\b/,'manage',
    [en?'Edit profiles':'Editar perfiles',en?'Reset profile':'Restablecer perfil'],
    [en?'Choose the profile to start over with its current name, avatar and color':'Elige el perfil para empezar de cero con el mismo nombre, avatar y color',
      en?'Confirming removes its local data and downloads and disconnects its cloud account':'Al confirmar se borran sus datos y descargas locales y se desconecta su cuenta en la nube'])
  guide('deleteProfile',/\b(?:borr\w*|elimin\w*)\b.*\bperfil\b/,'manage',[en?'Edit profiles':'Editar perfiles',uiText('Eliminar perfil')],
    [en?'To delete the primary profile, first choose another with Change primary':'Para eliminar el perfil principal, primero elige otro con Cambiar principal',
      en?'Deletion is permanent on this device. Keep the recovery key for any linked account':'El borrado local es irreversible. Guarda la clave de recuperación de la cuenta vinculada'])
  guide('startupProfile',/\b(?:perfil\w*.*(?:al |cuando )(?:abri\w*|inici\w*)|(?:al abrir|al iniciar).*perfil|ultimo perfil|ultimo usado)\b/,'manage',
    [en?'When Neko opens':'Al abrir Neko'],
    [en?'With two or more profiles, choose Primary or Last used on this device':'Con dos o más perfiles, elige Principal o Último usado en este dispositivo'])
  guide('primaryProfile',/\bperfil (?:principal|predeterminado|por defecto)|\b(?:poner|hacer|elegir) (?:\w+ )*como principal\b/,'manage',
    [en?'Change primary':'Cambiar principal'],
    [en?'With two or more profiles, choose the avatar you want to open on this device':'Si tienes dos o más perfiles, elige el avatar que quieres abrir al iniciar Neko en este dispositivo',
      en?'Your current session, account and libraries stay separate':'El perfil en uso no cambia y cada biblioteca conserva sus datos'])
  guide('createProfile',/\b(?:crear|creo|agregar|agrego|anad\w*|anado|nuevo)\b.*\bperfil\b/,'manage',[uiText('Crear perfil')],
    [uiText('Nuevo perfil con nombre, avatar y color'),uiText('Hasta ocho perfiles en este Mac')])
  guide('editProfile',/\b(?:avatar|color de neko|color de mi perfil|nombre (?:de|del) (?:mi )?perfil|editar mi perfil)\b/,'profile',
    [uiText('Editar perfil')],[uiText('Edición de nombre, avatar y color del perfil activo'),uiText('Guardar cambios al terminar')])
  guide('switchProfile',/\b(?:otro perfil|perfiles|cambi\w* (?:de |el |mi )?perfil)\b/,'manage',[uiText('Cambiar perfil')],
    [uiText('Selección del avatar para cambiar de perfil'),uiText('Listas, progreso, ajustes y conversaciones independientes')])
  guide('avoid',/\b(?:evitar|excluir|bloquear|ocultar|no me recomiende\w*|dejar de (?:ver|recibir))\b.*\b(?:generos?|recomendaciones|terror|drama|romance)\b/,'profile',
    [uiText('Editar géneros'),uiText('Evitar')],[uiText('Exclusión de géneros en las recomendaciones'),uiText('Otra pulsación retira el filtro')])
  guide('prefer',/\b(?:mis generos|generos favoritos|preferencias de anime|generos de mi perfil|mis gustos)\b/,'profile',
    [uiText('Editar géneros'),uiText('Priorizar')],[uiText('Prioridad de los géneros elegidos en las recomendaciones'),uiText('Guardado automático')])
  guide('learning',/\b(?:aprendizaje|aprender de mi actividad|aprend\w* (?:de|con)|usar mi actividad|personalizacion)\b/,'profile',
    [uiText('Mika y mi privacidad'),uiText('Aprender de mi actividad')],[uiText('Personalización según lista, series terminadas y pendientes'),uiText('Desactivar el aprendizaje elimina las señales de abandono')],'learning')
  guide('assistantCloud',/\b(?:analisis en linea|(?:ia|chat|mika) en (?:linea|la nube)|(?:des)?activ(?:a|ar|o) (?:el )?chat|(?:cupo|limite)(?: diario)? (?:de (?:mika|analisis|ia)|del chat)|openai|anthropic)\b/,'profile',
    [uiText('Mika y mi privacidad'),uiText('Chat y análisis en línea')],[uiText('Con la IA y el chat activados, Neko elige un modelo de OpenAI o Anthropic para cada pregunta'),uiText('En el perfil puedes consultar los análisis disponibles y cuándo se renuevan, o usar solo las funciones locales')],'assistantCloud')
  guide('rememberChat',/\b(?:conversacion|conversaciones|chat|mensajes)\b/,'profile',
    [uiText('Mika y mi privacidad'),uiText('Guardar conversación')],[uiText('Conservación del chat entre sesiones'),uiText('Hasta 12 intercambios por perfil. Al desactivar se elimina la copia guardada. Papelera para borrar solo este chat')],'rememberChat')
  guide('assistantAI',/\b(?:ia|inteligencia artificial|apple intelligence|modelo local)\b/,'profile',
    [uiText('Mika y mi privacidad'),uiText('Usar IA en Mika')],[uiText('Apple Intelligence puede revisar preguntas en el dispositivo y ayudar con el inicio y la búsqueda. Para recibir respuestas de OpenAI o Anthropic, activa también los análisis en línea'),uiText('Catálogo disponible con la IA desactivada')],'assistantAI')

  guide('appLanguage',/\b(?:idioma de (?:neko|la (?:aplicacion|app|interfaz))|neko (?:al|a|en) (?:ingles|espanol))\b/,'settings',
    [uiText('Idioma de la app')],[uiText('Elige español, inglés o el idioma del sistema en Preferencias')])

  // These links describe native Mac menus. Mika never performs their actions.
  guide('sharedLists',/\b(?:listas? (?:en comun|compartid[ao]s?|en pareja|con (?:mis? |un[a]? )?(?:amig\w*|pareja))|compart\w* (?:una |mi |la )?lista)\b/,'sharedLists',
    [en?'Choose a friend':'Elegir un amigo'],[en?'Open Friends, select Lists and choose a friend':'Abre Amigos, entra en Listas y elige a un amigo',
      en?'You can also choose Shared list on a title to add it for both of you':'También puedes pulsar Lista compartida en una ficha y elegir con quién guardarla'])
  guide('lists',/\b(?:cre\w*|hacer|hago|edit\w*|renombr\w*|organiz\w*|borr\w*|elimin\w*)\b.*\blistas?\b|\bmis listas\b/,'saved',
    [en?'Create list':'Crear lista'],[en?'In My List, choose Create list, name it and select titles':'En Mi lista, pulsa Crear lista, elige un nombre y selecciona títulos',
      en?'Select a list and use Edit list to rename it or change its titles':'Abre una lista y pulsa Editar lista para cambiarle el nombre o ajustar sus títulos'])
  guide('friends',/\b(?:mis amigos|id de amigo|amistad|(?:donde (?:estan? )?|agreg\w* |anad\w* |encontr\w* |encuentro |busco |tengo )(?:a |a un |un |una |los |las )?amig[oa]s?)\b/,'friends',
    [en?'Add a friend':'Añadir amigo'],[en?'Open Friends in the main navigation':'Abre Amigos en la navegación principal',
      en?'Connect your profile, then add a friend with their ID or share your own':'Conecta tu perfil y pulsa Añadir amigo para usar su ID o comparte el tuyo'])
  guide('importFile',/\bimport\w*\b.*\b(?:archivos?|copias?|videos?|peliculas?|episodios?|descargas?|mp4|m4v|mov)\b|\b(?:videos?|archivos?) (?:propios?|locales?|de mi mac)\b/,'playback',
    [uiText('Abrir descargas'),uiText('Importar')],[uiText('Pulsa ⌘⇧D, selecciona Importar y elige uno o varios vídeos de este Mac'),uiText('Puedes importar archivos MP4, M4V o MOV al perfil activo')])
  guide('exportFile',/\b(?:export\w*|guardar como|guardar (?:una )?copia (?:en|fuera))\b.*\b(?:archivos?|copias?|videos?|descargas?|episodios?|peliculas?|carpeta|disco|usb)\b/,'playback',
    [uiText('Abrir descargas'),uiText('Guardar como…')],[uiText('En Descargas, pulsa Guardar como… junto al vídeo y elige el destino'),uiText('La copia original permanece en el perfil activo')])
  guide('downloadFolder',/\b(?:carpeta|finder|ubicacion|donde (?:se )?(?:guard\w*|almacen\w*|qued\w*))\b.*\b(?:descargas?|descargad[oa]s?|archivos?|videos?|copias?)\b|\b(?:descargas?|descargad[oa]s?)\b.*\b(?:carpeta|finder|ubicacion)\b/,'playback',
    [uiText('Abrir descargas'),uiText('Abrir carpeta de este perfil en Finder')],[uiText('Pulsa ⌘⇧D y elige el icono de carpeta para abrir los archivos del perfil activo en Finder'),uiText('Para obtener otra copia usa Guardar como… junto al vídeo')])
  guide('downloads',/\b(?:descargas|descargad[ao]s?|mis archivos|mis copias)\b/,'playback',
    [uiText('Abrir descargas')],[en?'Open Downloads next to Mika or press ⌘⇧D':'Abre Descargas junto a Mika o pulsa ⌘⇧D',uiText('Desde allí puedes reproducir las copias disponibles sin conexión')])
  guide('download',/\b(?:descarg(?:ar\w*|o|ue|a|ando)|sin (?:conexion|internet)|offline|guard\w* (?:el |un |este |ese )?(?:video|episodio|capitulo|archivo|anime|pelicula))\b/,'playback',
    [uiText('Descargar'),uiText('Descargar vídeo actual')],[en?'Select the arrow on an episode or part. For a single video, choose Download below Play. During playback, use ⌘⌥S':'Pulsa la flecha del episodio o de la parte. Si hay un único vídeo sin episodios, elige Descargar debajo de los controles. Durante la reproducción usa ⌘⌥S',uiText('Solo se admiten enlaces directos compatibles sin restricciones de descarga')])
  guide('resync',/\b(?:volver a sincronizar|resincroniz\w*|desincroniz\w*)\b/,'duo',
    [uiText('Volver a sincronizar')],[en?'While watching together, choose Sync again to align both devices':'Con la reproducción conjunta activa, elige Volver a sincronizar para alinear los dos dispositivos'])
  guide('joinRoom',/\b(?:unirme|me uno|entrar|entro|pegar|acept\w*)\b.*\b(?:sala|invitacion|codigo|ver juntos|duo)\b/,'duo',
    [uiText('Abrir sala'),uiText('Unirme')],[en?'Press ⌘⇧J and select Accept and watch for an invitation from another profile on this account':'Pulsa ⌘⇧J y elige Aceptar y ver juntos si te invita otro perfil de tu cuenta',
      en?'For other accounts, choose Join, paste a trusted private code and confirm within ten minutes':'Para otras cuentas, elige Unirme, pega un código privado de confianza y confirma antes de diez minutos'])
  guide('createRoom',/\b(?:ver juntos|en pareja|con mi pareja|cre(?:ar|o) (?:una )?sala|invitar a|sincroniz(?:ar|o) (?:el video|la reproduccion)|(?:modo|usar|uso|funciona|activar|activo|en) duo|ver (?:anime )?a distancia)\b/,'duo',
    [uiText('Abrir sala'),uiText('Crear sala')],[en?'Choose Watch Together in the player or press ⌘⇧J and select Create room. The other profile on this account can accept directly':'Elige Ver juntos en el reproductor o pulsa ⌘⇧J y elige Crear sala. El otro perfil de la cuenta puede aceptar directamente',
      en?'Neko provides the relay. For another account, share the invitation privately':'Neko incluye el servidor de enlace. Si usan cuentas distintas, comparte la invitación en privado'])
  guide('mini',/\b(?:mini ?reproductor|(?:ver |ventana |modo |en |la )miniatura|ventana (?:flotante|pequena)|picture in picture|pip)\b/,'playback',
    [uiText('Mini reproductor')],[uiText('Mientras ves el vídeo, pulsa ⌘⇧M para llevarlo a la ventana miniatura'),uiText('Vuelve a pulsar ⌘⇧M para recuperar la ventana normal')])
  guide('cancelTimer',/\b(?:cancel\w*|quit\w*|desactiv\w*)\b.*\b(?:temporizador|pausa programada)\b/,'playback',
    [uiText('Pausa programada o Al terminar'),uiText('Cancelar temporizador')],[uiText('Durante la reproducción, abre el menú de la pausa activa y elige Cancelar temporizador'),uiText('Solo aparece si ya hay una pausa programada')])
  guide('timer',/\b(?:temporizador|pausa programada|(?:paus\w*|deten\w*|parar|pare|apag\w*)\b.*\b(?:minutos|al terminar|al final|automaticamente))\b/,'playback',
    [uiText('Temporizador')],[uiText('Durante la reproducción programa una sola pausa para dentro de 15, 30, 45 o 60 minutos o elige Al terminar este vídeo'),uiText('La opción de parar al terminar no aparece en listas de reproducción de canales')])
  guide('googleCast',/\b(?:chromecast|google (?:cast|tv))\b/,'playback',
    [uiText('Transmitir a otra pantalla'),'Google Cast'],[uiText('Durante la reproducción pulsa ⌘⇧T, elige Google Cast y abre Google Chrome. Comparte solo la ventana de Neko y transmite la pestaña'),uiText('El receptor debe estar en la misma red. El sonido sigue en el Mac')])
  guide('cast',/\b(?:transmit\w*|airplay|otra pantalla|segunda pantalla|apple tv|(?:en|a|al) (?:mi |la |el )?(?:televisor|tele|tv|smart tv))\b/,'playback',
    [uiText('Transmitir a otra pantalla')],[uiText('Durante la reproducción pulsa ⌘⇧T y elige una pantalla conectada o AirPlay de vídeo si está disponible'),uiText('Al ampliar el escritorio el vídeo va al televisor y el mando queda en el Mac')])

  // Match requests to stable IDs. Both interfaces can answer in either language,
  // and the mobile guide can replace desktop actions without comparing translated labels.
  const englishTopics={
    sharedLists:/\b(?:shared lists?|share (?:a |my |our )?list|list with (?:my |a )?(?:friend|partner))\b/,
    lists:/\b(?:create|start|make|edit|rename|delete|organize)\b.*\blists?\b|\bmy lists\b/,
    friends:/\b(?:my friends|friend id|friend requests?|(?:add|find|see|locate) (?:a |my )?friends?|where (?:are|is) friends)\b/,
    autoNext:/\b(?:auto ?play|automatic playback|next episode|play (?:episodes|the next one) automatically)\b/,
    prefetch:/\b(?:preload\w*|pre ?fetch\w*|less data|data (?:usage|saver)|save data|load(?:ing)? faster)\b/,
    clearProgress:/\b(?:clear|delete|erase|remove|reset)\b.*\b(?:watch(?:ing)? (?:history|progress)|viewing history|playback history|progress|history)\b/,
    remember:/\b(?:resume playback|remember (?:my )?(?:place|position|where)|watch(?:ing)? (?:history|progress)|viewing history|save (?:my )?progress|playback progress)\b/,
    region:/\b(?:region|country|location|colombia)\b.*\bcrunchyroll\b|\bcrunchyroll\b.*\b(?:region|country|location|colombia)\b/,
    prioritizeCR:/\b(?:prioriti[sz]e|priority|prefer|setting\w*|first|enable|disable|turn (?:on|off))\b.*\bcrunchyroll\b|\bcrunchyroll (?:first|priority|settings?)\b/,
    rotate:/\b(?:featured (?:titles|shows|banner)|home (?:banner|carousel)|rotating banners?)\b/,
    motion:/\b(?:animations?|transitions?|reduce motion|motion settings)\b/,
    ratingsOnline:/\b(?:online (?:reviews?|ratings?|scores?)|external ratings?|imdb (?:scores?|reviews?|ratings?)|ratings? from imdb)\b/,
    resetDevice:/\b(?:reset|wipe) neko\b|\b(?:reset|wipe|erase|remove|delete) (?:everything|all (?:my |local )?profiles|all (?:local )?data)\b|\bstart (?:fresh|over) (?:in|with) neko\b/,
    resetProfile:/\b(?:reset|start over|start fresh)\b.*\bprofile\b/,
    deleteProfile:/\b(?:delete|remove|erase)\b.*\bprofiles?\b/,
    startupProfile:/\b(?:last (?:used )?profile|profile.*(?:at (?:launch|startup)|when (?:i open|neko starts|neko opens))|(?:start|open) neko with)\b/,
    primaryProfile:/\b(?:(?:main|primary|default) profile|profile (?:the )?(?:main|primary|default))\b/,
    createProfile:/\b(?:make|add|create|set up|new)\b.*\bprofiles?\b/,
    editProfile:/\b(?:avatar|profile (?:name|colou?r|picture|icon)|(?:rename|edit) (?:my |a |the )?profile|(?:name|colou?r) of my profile)\b/,
    switchProfile:/\b(?:switch|change|select|use|choose) (?:to |an? |my )?(?:another |different )?profiles?\b/,
    avoid:/\b(?:avoid|hide|block|exclude|stop (?:seeing|recommending))\b.*\b(?:genres?|horror|romance|drama|recommendations?)\b/,
    prefer:/\b(?:my genres?|favou?rite genres?|genre preferences|anime preferences|my tastes?|preferred genres?)\b/,
    learning:/\b(?:learn(?:ing)? (?:from|about)|my activity|personali[sz]ation|activity tracking)\b/,
    assistantCloud:/\b(?:online (?:analysis|ai|chat)|(?:enable|disable|turn on|turn off) (?:the )?chat|cloud (?:analysis|ai|models?)|openai|anthropic|mika online)\b/,
    rememberChat:/\b(?:chat(?: history)?|conversation(?:s| history)?|messages?)\b/,
    assistantAI:/\b(?:ai|artificial intelligence|apple intelligence|local (?:model|ai)|mika settings)\b/,
    appLanguage:/\b(?:(?:app|interface|neko) language|language (?:of|in|for) (?:the )?(?:app|interface|neko)|neko (?:to|in) (?:english|spanish))\b/,
    importFile:/\bimport\w*\b.*\b(?:files?|videos?|movies?|episodes?|downloads?|mp4|m4v|mov)\b|\b(?:my own|local) (?:videos?|files?)\b/,
    exportFile:/\b(?:export|save (?:as|a copy)|share)\b.*\b(?:files?|videos?|downloads?|episodes?|movies?|disk|folder|usb)\b/,
    downloadFolder:/\b(?:folder|finder|location|where does neko (?:save|store))\b.*\b(?:downloads?|downloaded|files?|videos?|copies)\b|\b(?:downloads?|downloaded|videos?|files?)\b.*\b(?:folder|finder|location|stored|saved)\b/,
    downloads:/\b(?:downloads|downloaded (?:files?|copies|videos?|movies?|episodes?)|my (?:files|copies))\b/,
    download:/\b(?:download|watch offline|without (?:wi ?fi|internet)|save (?:the |a |an |this )?(?:video|movie|episode|file) (?:for |to watch )?offline)\b/,
    resync:/\b(?:re ?sync\w*|out of sync|sync again)\b/,
    joinRoom:/\b(?:join|enter|paste|accept)\b.*\b(?:room|invitation|invite|code|watch together|duo|watch party)\b/,
    createRoom:/\b(?:watch together|watch (?:an? )?(?:show |anime |movie )?(?:together|with (?:my |a )?(?:friend|partner))|watch party|create (?:a )?room|invite (?:my |a )?(?:friend|partner|someone)|sync playback|use duo|duo mode)\b/,
    mini:/\b(?:mini ?player|floating (?:window|player)|picture in picture|pip)\b/,
    cancelTimer:/\b(?:cancel|turn off|disable|remove|stop|clear)\b.*\b(?:timer|scheduled pause)\b|\b(?:timer|scheduled pause) off\b/,
    timer:/\b(?:timer|scheduled pause|(?:pause|stop|turn off)\b.*\b(?:minutes?|at the end|automatically))\b/,
    googleCast:/\b(?:chromecast|google (?:cast|tv))\b/,
    cast:/\b(?:cast(?:ing)? (?:to|the video|this)|airplay|another screen|second screen|apple tv|(?:on|to) (?:my |a |the )?(?:tv|television|smart tv))\b/
  }
  function englishHelp(query){
    const q=query.replace(/[-‐‑–]/g,' ').replace(/’/g,"'")
    if(/\b(?:recommend(?: me)?|suggest|find (?:an?|me)|similar to|(?:what|which) (?:movies?|shows?|series|anime|episodes?|should i watch|can (?:i|we) watch)|compare|highest rated|better rated|to my (?:list|watchlist)|what to watch|what(?:'s| is) the name|how many episodes)\b/.test(q))return
    if(/\b(?:quota|limit|credits?|analyses|analysis|requests?|messages?)\b/.test(q)&&/\b(?:mika|ai|chat|analyses|analysis)\b/.test(q)&&/\b(?:quota|limit|credits?|remaining|how many|left|reset)\b/.test(q))return topics.find(row=>row.id==='assistantCloud')
    if(!/\b(?:how|where|why|can i|could i|is (?:there|it possible)|what (?:does|is|formats?|shortcut)|i (?:want|need|can'?t|cannot)|help me|show me how|does neko)\b/.test(q))return
    if(/\b(?:chat|conversation) history\b/.test(q))return topics.find(row=>row.id==='rememberChat')
    if(/\b(?:how (?:long|many)|when|what time)\b/.test(q)&&/\b(?:series|episode|movie|show)\b/.test(q))return
    const match=rows=>rows.find(row=>englishTopics[row.id]?.test(q))
    return match(manual)||match(topics)
  }

  const helpRequest=/\b(?:como|donde|cuando|puedo|se puede|por que|quiero|necesito|que formatos|que atajo|me ayudas|es posible|no encuentro|no consigo|no me deja|no funciona)\b/
  const purpose=/\b(?:como (?:puedo |hago (?:para |que )?|le hago para )?|donde (?:se |puedo |esta |estan )?|quiero |necesito |me ayudas a |puedo |es posible |para que sirven? )/
  const operation=/\b(?:restable[cz]\w*|reinici\w*|resete\w*|empezar de cero|hacer|abrir|usar|iniciar|activ\w*|desactiv\w*|encend\w*|apag\w*|configur\w*|cambi\w*|ajust\w*|pon\w*|pongo|edit\w*|redu\w*|ahorr\w*|quit\w*|elimin\w*|borr\w*|cre[ao]\w*|agreg\w*|anad\w*|guard\w*|record\w*|eleg\w*|evit\w*|bloque\w*|exclu\w*|ocult\w*|prioriz\w*|personaliz\w*|precarg\w*|dej\w* de|automati\w*|menos datos|no me recomiende\w*|consumo de datos|servir|sirven?)\b/
  function resolve(message){
    if(typeof message!=='string'||/[«»“”"]/.test(message))return
    const q=message.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[¿?¡!,.]/g,' ').replace(/\s+/g,' ').trim()
    if(/\b(?:busca|sugiereme|recomiendame|compara|parecid[oa]s? a|como se llama|algo como|nota de|mejor valorad\w*|que (?:animes?|series?|peliculas?)|en mi lista|que (?:podemos|puedo|deberia|me recomiendas) ver|que ver|algo (?:para |que )?ver|de que trata|recomiendas?|sugieres?)\b/.test(q))return
    if(/\b(?:cupo|limite|cuantos analisis)\b/.test(q)&&/\b(?:mika|analisis|ia|chat)\b/.test(q)){
      return topics.find(row=>row.key==='assistantCloud')
    }
    const englishMatch=englishHelp(q)
    if(englishMatch)return englishMatch
    if(helpRequest.test(q)&&/\bhistorial (?:del? )?(?:la )?(?:chat|conversacion|mensajes)\b/.test(q))return topics.find(row=>row.id==='rememberChat')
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
    shell.setAttribute('aria-label',['friends','saved','sharedLists'].includes(row.destination)?title:glyph?uiText('Cómo encontrar el ajuste'):uiText('Cómo encontrar la función en el Mac'))
    const steps=el('ol','mk-steps')
    for(const name of [title,...row.steps])steps.append(el('li','',name))
    const bar=el('div','mk-guide-actions')
    if(row.key&&typeof state?.[row.key]==='boolean'){
      const on=state[row.key]
      const status=el('span',on?'mk-enabled':'')
      status.append(icon(on?'check':'remove',15),el('span','',on?uiText('Activado'):uiText('Desactivado')))
      bar.append(status)
    }
    if(glyph){
      const button=btn('ns-outline',uiText('Abrir ')+title,()=>open(row.destination),glyph,17)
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
