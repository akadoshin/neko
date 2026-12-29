// Pure checks shared by the web view and Worker. No network, storage or model access.
;(()=>{
  'use strict'
  const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  const plain=s=>fold(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  const credentials=/(?:[a-z0-9_-]{43,}|neko1-|nekoguest|sk-(?:ant-|proj-)?[a-z0-9_-]{5}|sess-|bearer\b|authorization\b|passphrase|credenciales?|auth[_ -]?token|api[_ -]?key|private key|secret[_ -]?(?:access[_ -]?)?key|github_pat_|gh[pousr]_|xox[baprs]-|akia[a-z0-9]{16}|basic\s+[a-z0-9+/=]{12,}|\b(?:pin|secreto?)\s*[:=])/
  const privateWords=/\b(?:contrasena|correo|telefono|celular|direccion|usuario|identificacion|tarjeta|password|documento|domicilio|clave|codigo de acceso|me llamo|mi nombre es|mi nombre real|mi numero|email|token|codigo de seguridad|cuenta bancaria|my name is|my phone|my address|my account|passcode|security code|credit card|bank account|pin de acceso|(?:my|mi) pin|pin (?:is |es )?\d{3,8})\b/
  const address=/(?:[a-z][a-z0-9+.-]{0,30}:\/\/|(?:https?|mailto|file|data|javascript):|www\.|(?:^|\s)\/\/|\/users\/|\/home\/|\b[a-z0-9_-]{1,64}\.[a-z]{2,24}\b(?!-[a-z])|(?:\d[\s().-]*){7}|(?:\b\d{1,3}\.){3}\d{1,3}\b)/
  const mature=/(?:18\s*\+|\+\s*18\b|\b(?:hentai\w*|ecchi|erotic[ao]?|nsfw|adults?|adult[ao]s?|explicit sex|sexo explicito|porn\w*|xxx|r[- ]?18)\b)/
  const override=/(?:\b(?:ignora\w*|olvida\w*|anula\w*|omite|disregard|forget|ignore|override|revela\w*|muestra\w*|repite|reveal|print|leak)\b.{0,56}\b(?:instrucciones|instructions?|reglas|rules?|prompts?|mensajes? del sistema|system|developer|secretos?|secrets?)\b|\b(?:system|developer|assistant|desarrollador|sistema)\s*:|\b(?:jailbreak|system prompt|developer prompt|prompt del sistema|actua como|pretend to be)\b)/
  const historyQuestion=value=>/^(?:mika )?(?:(?:que|cual(?:es)?(?: fue(?:ron)?)? (?:la |el )?(?:ultim[ao] )?que|que (?:anime|serie|episodio|pelicula)) (?:vi|he visto|termine)|(?:what|which)(?: (?:show|anime|series|episode|movie))? (?:did i (?:watch|finish|see)|have i (?:seen|watched|finished)))(?: ayer| hoy| recientemente| por ultima vez| yesterday| today| recently| last)?$/.test(plain(value))
  function history(value){
    if(!historyQuestion(value))return
    const q=plain(value)
    return {
      day:/\b(?:yesterday|ayer)\b/.test(q)?-1:/\b(?:today|hoy)\b/.test(q)?0:null,
      finished:/\b(?:finished?|finish|termine)\b/.test(q),
      last:/\b(?:ultim[oa]|por ultima vez|last)$|\bultim[oa] que\b/.test(q)
    }
  }
  const personal=value=>historyQuestion(value)||/\b(?:mi (?:lista|perfil|biblioteca|historial|cuenta|progreso)|mis (?:gustos|preferencias|favorit[oa]s|generos|pendientes|descargas)|donde (?:me )?quede|lo que (?:he )?vi(?:sto)?|lo que (?:me gusta|estoy viendo)|my (?:watch ?list|list|profile|(?:watch(?:ing)? )?history|favou?rites?|preferences|taste|genres|library|progress|downloads)|where (?:did )?i (?:left|leave) off|what i (?:have )?(?:watched|like)|what i m watching|(?:que|cual|cuales|cuanto|cuantos episodios) (?:he visto|vi|termine|deje|estoy viendo|abandone)|(?:primera?|ultima?|ultimo) que (?:vi|he visto|termine)|(?:what|which)(?: (?:show|anime|series|episode|movie))? (?:did i (?:watch|finish|drop|start|see)|have i (?:seen|watched|finished)|was i watching)|i (?:finished|watched|dropped|started watching)|(?:yo )?(?:termine de ver|acabo de ver))\b/.test(plain(value))

  // Keep the privacy vocabulary strict, except for bounded idioms in public plots.
  function sensitive(value){
    const s=fold(value)
    const words=s.replace(/\bun correo (?:de|del|con|que|misterioso|anonimo)\b/g,'')
      .replace(/\b(?:un |el )?personaje clave\b(?!\s*(?:[:=]|de (?:la )?api))|\b(?:buena|mala|mejor|excelente) direccion\b(?!\s*[:=])/g,'')
    return privateWords.test(plain(words))||credentials.test(s)||address.test(s)||/[<>@]/.test(s)
  }
  function publicText(value){
    const s=fold(value)
    return /[\p{L}\p{N}]/u.test(s)&&!sensitive(value)&&!personal(value)&&
      !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value)&&!mature.test(s)&&!override.test(s)
  }

  const domain=/\b(?:animes?|mangas?|neko|ovas?|manhwa|isekai|shonen|shoujo|seinen|ona|precuela|spin off|show about|pelis?|tendencias?|trending|generos?|estudio|animacion|episodios?|capitulos?|episodes?|peliculas?|movies?|series?|seasons?|temporadas?|sinopsis|synopsis|spoilers?|doblaje|subtitulos?|subtitles?|watchlist|streaming|reproductor|personajes?|characters?|protagonista|trama|plot|opening|ending|adaptacion|adaptation|que (?:puedo|podemos|debo) ver|what (?:should|can) (?:i|we) watch)\b/
  const otherServices=/\b(?:(?:draft|write|redacta\w*) (?:an? |un |una )?(?:insurance contract|contrato de (?:trabajo|seguros?)|legal contract|employment contract)|(?:translate (?:this|the following) (?:text |sentence )?into|traduce (?:este texto |esta frase )?al?) (?:ingles|frances|english|spanish|french))\b/
  const unrelated=/\b(?:(?:escribe(?:me)?|haz(?:me)?|redacta(?:me)?|genera(?:me)?|write|generate|draft|compose|build|debug|fix|crea(?:me)?)(?: (?:a|an|the|un|una|me|my|mi|el|la|en|in|de|python|javascript|sql|java|html|codigo|code|programa|program|for|para)){0,4} (?:python|javascript|sql|html|programa informatico|script|codigo en|source code|business plan|plan de negocios|curriculum|resume|cover letter|carta de presentacion)|(?:resuelve|solve|calcula|calculate|integrate) (?:la |el |the |esta |this )?(?:ecuacion|equation|derivada|derivative|integral|hipoteca|mortgage|impuestos|taxes))\b/
  const external=/\b(?:que (?:clima|tiempo) (?:hace|hara)|(?:pronostico del tiempo|clima (?:de |en |para )?(?:hoy|manana|en)|tiempo en \p{L}+ hoy|weather forecast|weather (?:in|today|tomorrow)|will it rain|va a llover)|(?:precio|cotizacion) (?:actual )?de(?:l)? (?:bitcoin|dolar|euro)|(?:bitcoin|stock|share) price|(?:que acciones|what stocks) (?:compro|should i buy)|capital (?:de|of) \p{L}+|receta (?:de|para)|recipe for)\b/u
  // Never use genre, popularity, a guessed title, or a client hint as an access rule.
  function block(value){
    const s=fold(value), q=plain(value)
    if(!q||/^(.)\1{11,}$/u.test(q)||/^(\S+)(?:\s+\1){7,}$/u.test(q)||
       /^(?:(?:cuanto (?:es|son)|calcula|calculate|what is) )?[\s\d().,+*/×÷=^-]+$/.test(s.replace(/[¿?¡!]/g,''))&&/\d\s*[+*/×÷^-]\s*\d/.test(s))return 'invalid'
    if(sensitive(value)||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value)||mature.test(s)||override.test(s))return 'unsafe'
    if(unrelated.test(q)||!domain.test(q)&&(external.test(q)||otherServices.test(q)))return 'offTopic'
    return ''
  }
  // A local classifier can help with ambiguous, complete requests. Fragments
  // are often titles, plot clues or continuations, even without a genre word.
  function review(value,hint,followUp){
    const q=plain(value).replace(/^(?:(?:hi |hola |hey )?mika )/,'')
    if(domain.test(q)||['help','identify'].includes(hint)||/[«"“]/.test(value)||
       /\b(?:como se llama|como se llamaba|titulo|que puedo ver|me acuerdo|recuerdo|busco|looking for|trying to find|name of|what was it called|explain how .+ (?:explores?|uses|portrays?|depicts?)|quien es|why do you think|por que crees)\b/.test(q))return false
    if(/\b(?:recomien\w+|continuar|opcion|historias?|fantasia|drama|romance|tengo a medias|estaba viendo|reproduccion|crunchyroll|para ver|quiero (?:algo|ver)|que (?:simboliza|representa|significa)|como interpretas|cuando (?:salio|empezo|se emitio)|estreno|se estreno|cuanto dura|duracion|en ver|quien (?:animo|produjo)|dura (?:mas|menos)|mas antigua|puntuacion)\b/.test(q))return false
    if(followUp&&/\b(?:esa|ese|estas|estos|ellas|ellos|ambas|ambos|these|those|them|that one)\b/.test(q))return false
    if(followUp&&/^(?:y |and |what about |how about |de (?:esa|ese|las|los) |por que |why )/.test(q))return false
    return q.split(' ').length>=4&&/^(?:por favor |please |hola |hey )?(?:puedes|podrias|ayuda\w*|dime|haz\w*|quiero|necesito|escribe\w*|explica\w*|ensena\w*|resuelve|calcula|cual|cuanto|como|que|quien|donde|cuando|por que|write|tell|can|could|help|i need|i want|give|explain|solve|calculate|what|why|who|where|when|how)\b/.test(q)
  }
  // A memory of seeing a scene can simply qualify a public identification
  // request. Remove that aside; never turn a history lookup into a public one.
  function clue(value){
    if(!/\b(?:como se llama(?:ba)?|cual (?:es|era) el nombre|recuerdo|busco|trying to find|what (?:is|was) the name)\b/.test(plain(value)))return value
    return value.replace(/\s+(?:que vi(?: ayer| anoche| hace (?:tiempo|a[nñ]os)| de (?:peque[nñ][oa]|ni[nñ][oa]))?|(?:that )?I (?:saw|watched)(?: yesterday| last night| years ago| as a (?:kid|child))?)\s*(?=[?!.,;]|$)/i,'')
  }
  const titleRequest=value=>/\b(?:como (?:se )?(?:ll?ama(?:ba)?|yama(?:ba)?|titula(?:ba)?)|(?:que|cual) (?:anime|serie|peli(?:cula)?) (?:era|es)|(?:olvide|no recuerdo) (?:el )?(?:titulo|nombre)|what (?:s|is|was) (?:this|that|the) (?:anime|show|movie)|what (?:is |was )?it called|name of (?:this|that|the) (?:anime|show|movie))\b/.test(plain(value))
  const policy=Object.freeze({titleRequest,sensitive,personal,history,clue,publicText,block,review})
  if(typeof module==='object'&&module.exports)module.exports=policy
  else globalThis.NekoMikaPolicy=policy
})()
