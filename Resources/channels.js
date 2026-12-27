;(() => {
  'use strict'
  const uiText=globalThis.NekoLocale?.text??(value=>value)
  const records=[
    ["evoluciones-pokemon","Evoluciones Pokémon",2021,["Pokémon Evolutions"],"Pokémon LATAM · Pokémon",{"Latino":["80npsOIuT5U","GphzW-OCHRU","xS2F8OoCEMc","ZVFFbHXd2Xc","aWLWqM_7e9E","LjCiCncxQ48","cnHsYvAr0EE","ncHsfpkiV4E"],"Inglés":["v56BRim3g0w","n-qLMis6ids","i4TNqOlTY0M","Mds1-c2MGkI","qgY9RYTO7Nw","oIhxsoFiccU","hwq6shJVpDE","_-K-sVn8Iko"]},uiText("Ocho historias breves recorren las regiones de Pokémon, desde Galar hasta Kanto."),"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx138699-V0PBmiG6hnuf.jpg"],
    ["kamisama-hajimemashita","Kamisama Hajimemashita",2012,["Kamisama Kiss"],"TMS Anime Latino",{"Latino":["eIUDJKcStxM","zysdiq4QEX8","cAwTqykamyI","SiHBR_4UM0E","QHGSs5ncpio","onku_fCeJxk","b5NHAZw8d9c","yAOCd7eu0eg","cpV6zvrwbiA","6JLMLOgbHKg","lwfcfdqlYVw","4qaaoseN5sw","s6T1Ws6LMTg"],"Subtitulado":["suKM7bJuGkM", "gnKqeWVBRSw", "4BQF8AwrXr4", "4UT2wYM9dsI", "ICw7hcqEaeE", "g4PHZSWyjFc", "ab_ZtiqbuOU", "yyQZeXP5fMA", "huem8PhONEU", "0HifqgmC1Jo", "sN7VYk385rA", "ON0xmIVnOdU", "RBIS9MymHLk"]},uiText("Nanami se instala en un santuario y descubre qué responsabilidades le dejó su antiguo dueño."),"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/nx14713-RyZ7bA7CdvGw.jpg"],
    ["magic-knight-rayearth","Magic Knight Rayearth",1994,["Las Guerreras Mágicas"],"TMS Anime Latino",{"Latino":["VVmD_L-FMkc","IqP_pACsl94","o2Xd9pin9oo","WpCt18X_KzQ","hC1AsxnRDrs","8u2nNwLrqao","jEWi0FZeyLY","sBDRhbb9lSo","EKmwdbg1VRU","5pjkX4gI44w","OJYg0Wqy64k","3eBcgfonMXg","TKxpd5mST_g","ZvgZ-gkH2og","z4jJP-rTLic","KssDRpMyoQI","LHlAGvudHX8","HTDOBCX8JxM","p9gTFWaAxHI","y-5G3bzK-AI"]},uiText("Tres estudiantes de Tokio son convocadas para rescatar a la princesa de Céfiro."),"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx435-WO3USrR2jB5u.png"],
    ["jujutsu-kaisen-tv","Jujutsu Kaisen",2020,["Jujutsu Kaisen (TV)"],"Crunchyroll en Español",{"Español":["6Tn55tBUdOE"]},uiText("Un objeto maldito cambia el destino de Yūji Itadori."),"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx113415-LHBAeoZDIsnF.jpg"],
    ["bakuten-shoot-beyblade","Bakuten Shoot Beyblade",2001,["Beyblade"],"BEYBLADE Official",{"Latino":["qgqKfJkRb2w","j8gVwqeKNp4"]},uiText("Tyson pone su peonza a prueba frente a rivales cada vez más fuertes."),"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/b288-QLBdXz8n34yP.png"],
    ["tougen-anki","Tougen Anki",2025,[],"It’s Anime · REMOW",{"Audio dual":["i361g8Xaevs","6-CyGSelp_k","D3rpbeNrPdw"]},uiText("Shiki descubre el origen de sus poderes y el conflicto entre los oni y los herederos de Momotarō."),"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx177474-oHil1yLWldfl.jpg"],
    ["shikanoko-nokonoko-koshitantan","Shikanoko Nokonoko Koshitantan",2024,["My Deer Friend Nokotan"],"It’s Anime · REMOW",{"Multisub":["z-4pdSmVqls","oBQKmGl9_7w","VqiVoEot8b4"]},uiText("Nokotan llega a clase y altera la vida de la presidenta del consejo estudiantil."),"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx175977-kNNpCt8Z72uK.jpg"]
  ]
  const full={
    'tougen-anki':'RRkAY_5PMvU','shikanoko-nokonoko-koshitantan':'vJMhT9bZlMU'
  }
  const lists={
    'kamisama-hajimemashita':'PLhLIuhReJ4ce51VlQOdpiNu-5HWucZY6F',
    'magic-knight-rayearth':'PLhLIuhReJ4ccJf7m1w3ClOWylJ0rUugcK',
    'bakuten-shoot-beyblade':'PLJ-JBvtUCWiz1Qtne5HlLBaEeTZUZBc7y'
  }
  const rows=records.map(([slug,title,year,synonyms,channel,tracks,summary,poster])=>{
    const videos=Object.values(tracks)[0]
    return {source:'yt',slug,title,year:String(year),synonyms,channel,tracks,summary,poster,
      all:full[slug]?'https://www.youtube.com/watch?v='+full[slug]:lists[slug]?'https://www.youtube.com/playlist?list='+lists[slug]:'',
      full:!!full[slug],image:'https://i.ytimg.com/vi/'+videos[0]+'/hqdefault.jpg',genres:[],type:slug==='evoluciones-pokemon'?'ONA':'Serie',
      total:videos.length,entries:videos.map((id,i)=>({id,number:String(i+1)}))}
  })
  const find=slug=>rows.find(row=>row.slug===slug)
  const normalize=s=>String(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{N}\p{L}]/gu,'')
  function video(slug,number=1,language){
    const row=find(slug)
    const id=language?row?.tracks[language]?.[Number(number)-1]:row?.entries[Number(number)-1]?.id
    return id?'https://www.youtube.com/watch?v='+id:''
  }
  function episodes(show){
    const row=find(show.slug)
    const items=row.entries.map(({id,number})=>({...row,number,image:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'}))
    return {items,total:items.length,pages:1}
  }
  function list(p={}){
    const q=normalize(p.q||'')
    let items=rows.filter(row=>[row.title,row.channel,...row.synonyms].some(text=>normalize(text).includes(q))
      &&(!p.fecha||p.fecha===row.year)&&(!p.letra||normalize(row.title).startsWith(normalize(p.letra))))
    if(p.estado||p.genero||p.tipo||p.orden||p.filtro||p.p>1)items=[]
    return {page:1,pages:1,items,filters:{}}
  }
  function home(){
    return {featured:rows,recent:rows,latest:[],top:[],donghua:[],ovas:[]}
  }
  globalThis.ChannelCatalog={home,list,series:async slug=>find(slug),episodes,video,find,rows}
})()
