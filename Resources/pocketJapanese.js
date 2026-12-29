;(()=>{
  'use strict'

  // Each entry pairs the form seen on screen with its reading, then two glosses,
  // two usage notes and optional spoken variants or alternative spellings.
  const sections=[
    ['daily','Día a día','Everyday',[
      ['ohayo','おはよう','','ohayō','Buenos días','Good morning',
        'Con más respeto se añade gozaimasu.','Add gozaimasu to sound more polite.',['ohayō gozaimasu','おはようございます','ojayó']],
      ['konnichiwa','こんにちは','','konnichiwa','Hola','Hello',
        'Saludo de día. Aquí は suena «wa».','A daytime greeting. Here は sounds like “wa”.',['konnichiha','konichigua','今日は']],
      ['oyasumi','おやすみ','','oyasumi','Buenas noches','Good night',
        'Al irse a dormir. Añade nasai por cortesía.','At bedtime. Add nasai for politeness.',['oyasumi nasai','おやすみなさい','お休み']],
      ['arigato','ありがとう','','arigatō','Gracias','Thanks',
        'Entre amigos. Con gozaimasu es más cortés.','Casual. With gozaimasu it’s more polite.',['arigatō gozaimasu','ありがとうございます','有難う']],
      ['sumimasen','すみません','','sumimasen','Disculpe','Excuse me',
        'Para llamar la atención o pedir perdón.','To get attention or apologize.',['suimasen','すいません']],
      ['gomen','ごめん','','gomen','Perdón','Sorry',
        'Disculpa informal. Gomen nasai es más cortés.','Casual apology. Gomen nasai is more polite.',['gomen nasai','ごめんなさい','ごめんね','gomen ne']],
      ['ittekimasu','行ってきます','いってきます','ittekimasu','Ya me voy','I’m heading out',
        'Quien sale de casa da a entender que volverá.','Said when leaving home and expecting to return.'],
      ['itterasshai','行ってらっしゃい','いってらっしゃい','itterasshai','¡Que te vaya bien!','See you later!',
        'Quien se queda responde a ittekimasu.','The person staying replies to ittekimasu.'],
      ['tadaima','ただいま','','tadaima','¡Ya llegué!','I’m home!',
        'Lo anuncia quien regresa a casa.','Said by the person coming home.',['ただ今']],
      ['okaeri','おかえり','','okaeri','¡Qué bueno que volviste!','Welcome back!',
        'Respuesta a tadaima. También okaeri nasai.','A reply to tadaima. Also okaeri nasai.',['okaeri nasai','おかえりなさい','お帰り','bienvenido']],
      ['itadakimasu','いただきます','','itadakimasu','Gracias por la comida','Thanks for the meal',
        'Lo dice quien va a comer, antes de empezar.','Said by the diner before the first bite.',['頂きます','buen provecho']],
      ['gochisosama','ごちそうさま','','gochisōsama','Gracias por la comida','Thanks for the meal',
        'Al terminar de comer. Se puede añadir deshita.','After eating. You can add deshita.',['ご馳走様','ごちそうさまでした','gochisōsama deshita']],
      ['otsukaresama','お疲れさま','おつかれさま','otsukaresama','Gracias por el esfuerzo','Thanks for your hard work',
        'Entre colegas, por ejemplo al acabar el turno.','Between coworkers, often at the end of a shift.',['お疲れ様','おつかれ','otsukare','otsukaresama desu']],
      ['ja-ne','じゃあね','','jā ne','Nos vemos','See you',
        'Despedida informal entre amigos.','An informal goodbye between friends.',['じゃね','ya ne','adiós']]
    ]],
    ['reactions','Reacciones','Reactions',[
      ['nani','何？','なに','nani','¿Qué?','What?',
        'A solas puede expresar sorpresa o desconcierto.','On its own, it can signal shock or confusion.'],
      ['sugoi','すごい','','sugoi','¡Increíble!','Amazing!',
        'En confianza también se oye sugē.','You may hear the slang version sugē.',['凄い','すげえ','すげー','suge','genial','chévere','awesome']],
      ['daijobu','大丈夫','だいじょうぶ','daijōbu','Estoy bien','I’m okay',
        'Con tono de pregunta significa «¿estás bien?».','With a rising tone, “Are you okay?”',['daiyobu','daidyobu','daizyoubu','todo bien','all right']],
      ['ganbatte','頑張って','がんばって','ganbatte','¡Ánimo!','You’ve got this!',
        'Para alentar a alguien. Ganbare es más directo.','To cheer someone on. Ganbare is more forceful.',['gambatte','ganbare','がんばれ','頑張れ','good luck','tú puedes']],
      ['yatta','やった','','yatta','¡Lo logré!','I did it!',
        'También se grita al recibir buenas noticias.','Also a cheer when you hear good news.',['yay']],
      ['matte','待って','まって','matte','Espera','Wait',
        'Chotto matte pide un momento.','Chotto matte asks for a moment.',['chotto matte','ちょっと待って','ちょっとまって']],
      ['yamete','やめて','','yamete','¡Para!','Stop it!',
        'Pide que cese una acción. Yamero es más brusco.','Asks someone to stop. Yamero is harsher.',['やめろ','yamero','止めて','basta']],
      ['masaka','まさか','','masaka','¡No puede ser!','No way!',
        'Expresa incredulidad ante algo inesperado.','Expresses disbelief at something unexpected.'],
      ['honto','本当？','ほんとう','hontō','¿De verdad?','Really?',
        'Para confirmar algo. También hontō ni.','To double-check. You may also hear hontō ni.',['ほんと','本当に','ほんとうに','hontō ni','jonto','jonto ni','en serio']],
      ['kawaii','かわいい','','kawaii','¡Qué ternura!','So cute!',
        'La i final es larga. Kowai significa «da miedo».','Hold the last i. Kowai means “scary”.',['可愛い','tierno','lindo','adorable']],
      ['naruhodo','なるほど','','naruhodo','Ya veo','I see',
        'Indica que algo ahora tiene sentido.','Signals that something now makes sense.',['narujodo','entiendo']],
      ['uso','嘘！','うそ','uso','¡Mentira!','No way!',
        'Puede expresar sorpresa sin acusar a nadie.','Literally “a lie”. Often just surprise.',['usō','うそー','lie']]
    ]],
    ['people','Trato','People',[
      ['san','〜さん','','-san','Trato respetuoso','Polite address',
        'Tras el nombre de otra persona, sin marcar género.','A gender-neutral suffix for someone else’s name.',['señor','señora','honorífico','honorific']],
      ['sama','〜様','さま','-sama','Trato muy formal','Very formal address',
        'Se usa, por ejemplo, con clientes o deidades.','Used for customers or deities, for example.',['honorífico','honorific']],
      ['chan','〜ちゃん','','-chan','Apodo cariñoso','Affectionate suffix',
        'Frecuente con niños, mascotas y gente cercana.','Common with kids, pets and close friends.',['honorífico','honorific']],
      ['kun','〜君','くん','-kun','Trato familiar','Familiar suffix',
        'Común con chicos o personas de menor rango.','Common for boys or people of junior rank.',['honorífico','honorific']],
      ['sensei','先生','せんせい','sensei','Profe','Teacher',
        'También se usa para médicos y otros expertos.','Also used for doctors and other experts.',['maestro','profesor','sensee','せんせー']],
      ['senpai','先輩','せんぱい','senpai','Compañero veterano','Senior peer',
        'Entró antes al club, la escuela o el trabajo.','Joined the club, school or workplace earlier.',['sempai']],
      ['kohai','後輩','こうはい','kōhai','Compañero más nuevo','Junior peer',
        'Llegó después. Rara vez se usa para llamarlo.','Joined later. Rarely used to address them.',['kojai']],
      ['onii-chan','お兄ちゃん','おにいちゃん','onī-chan','Hermano mayor','Big brother',
        'Forma cariñosa. Onii-san es más cortés.','Affectionate. Onii-san is more polite.',['お兄さん','おにいさん','onii-san','oniichan']],
      ['onee-chan','お姉ちゃん','おねえちゃん','onē-chan','Hermana mayor','Big sister',
        'Forma cariñosa. Onee-san es más cortés.','Affectionate. Onee-san is more polite.',['お姉さん','おねえさん','onee-san','oneechan']]
    ]],
    ['anime','Anime','Anime',[
      ['seiyu','声優','せいゆう','seiyū','Actor o actriz de voz','Voice actor',
        'En los créditos, CV indica quién pone la voz.','In credits, CV identifies the voice actor.',['doblaje','cast']],
      ['oshi','推し','おし','oshi','Tu favorito','Your fave',
        'El personaje o artista al que apoyas como fan.','The character or artist you root for as a fan.',['favorita','favorite','favourite','ídolo','idol']],
      ['gensaku','原作','げんさく','gensaku','Obra original','Source material',
        'Puede ser el manga o la novela que se adaptó.','The manga or novel behind an adaptation, for example.'],
      ['shudaika','主題歌','しゅだいか','shudaika','Canción principal','Theme song',
        'Puede sonar en la apertura o en el cierre.','It may play at the opening or ending.',['opening','ending','tema musical']],
      ['jimaku','字幕','じまく','jimaku','Subtítulos','Subtitles',
        'La etiqueta 字幕版 indica versión subtitulada.','Look for 字幕版 on a subtitled release.',['yimaku','subs','字幕版']],
      ['fukikae','吹き替え','ふきかえ','fukikae','Doblaje','Dubbing',
        'En 吹替版 oyes las voces en otro idioma.','In a 吹替版 release, you hear a different language.',['吹替','吹替版','dub','doblado']],
      ['jikai-yokoku','次回予告','じかいよこく','jikai yokoku','Avance del próximo episodio','Next episode preview',
        'A veces aparece después de los créditos.','Sometimes shown after the credits.',['yikai yokoku','próximo capítulo']],
      ['saishukai','最終回','さいしゅうかい','saishūkai','Último episodio','Final episode',
        'Anuncia el cierre de una serie o temporada.','Marks the end of a show or season.',['finale','último capítulo']],
      ['tsuzuku','続く','つづく','tsuzuku','Continuará','To be continued',
        'Al final, avisa que la historia sigue.','At the end, it signals more story to come.',['tsuduku','tsudzuku']],
      ['netabare','ネタバレ','','netabare','Spoiler','Spoiler',
        'ネタバレあり avisa que se revelan detalles clave.','ネタバレあり warns that plot details follow.',['ネタバレあり','destripe']]
    ]]
  ]

  function fold(text){
    return text.normalize('NFKC').toLowerCase()
      .replace(/[ァ-ヶ]/g,char=>String.fromCharCode(char.charCodeAt(0)-0x60))
      .normalize('NFD').replace(/[\u0300-\u036f]/g,'').normalize('NFC')
      .replace(/[^\p{L}\p{N}]+/gu,'')
  }

  // Fold vowel length and gemination only for spoken forms. Keep voiced kana
  // distinct and avoid conflating unrelated Spanish or English words.
  const spoken=text=>text.replace(/ou|([aeiou])\1/g,match=>match[0])
    .replace(/([npts])\1/g,'$1').replace(/su$/,'s')
    .replace(/([おこごそぞとどのほぼぽもよろょ])う/g,'$1').replace(/ー/g,'')

  function rank({terms,aliases,sounds,notes},key,sound){
    if(!key||terms.includes(key))return 0
    if(aliases.includes(key)||(sound&&sounds.includes(sound)))return 1
    if(terms.some(term=>term.startsWith(key)))return 2
    if(terms.some(term=>term.includes(key))||aliases.some(term=>term.includes(key)))return 3
    if(sound.length>=3&&sounds.some(term=>term.includes(sound)))return 4
    if(key.length>=3&&notes.some(note=>note.includes(key)))return 5
    return -1
  }

  globalThis.NekoPocketJapanese=(en=false)=>{
    const groups=sections.map(([id,es,eng])=>({id,label:en?eng:es}))
    const index=sections.flatMap(([group,,,rows])=>rows.map(([id,jp,kana,romaji,es,eng,tip,usage,aliases=[]])=>{
      const entry={id,group,jp,romaji,meaning:en?eng:es,note:en?usage:tip}
      const terms=[jp,kana,romaji,es,eng].map(fold).filter(Boolean)
      const sounds=[jp,kana,romaji,...aliases].map(fold).filter(Boolean).map(spoken)
      return {entry,terms,aliases:aliases.map(fold),sounds,notes:[fold(tip),fold(usage)]}
    }))
    function search(query='',group=''){
      const raw=String(query??'').trim(),key=fold(raw)
      if(raw&&!key)return []
      const sound=spoken(key)
      const matches=[]
      for(const row of index){
        if(group&&group!==row.entry.group)continue
        const score=rank(row,key,sound)
        if(score>=0)matches.push({score,entry:row.entry})
      }
      return matches.sort((a,b)=>a.score-b.score).map(match=>match.entry)
    }
    return {groups,search}
  }
})()
