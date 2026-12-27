const test=require('node:test')
const assert=require('node:assert/strict')
for(const f of ['catalog','taste','starters','icons','scenes'])require('../Resources/'+f+'.js')
const {render,choose,criteria}=NekoScenes
const row=(title,extra={})=>({item:{slug:title,title,type:'Serie',year:2020,runtime:'24 min',genres:['Aventura','Comedia'],...extra},reason:'Tendencia en AniList · Aventura'})
const first=row('Nubes'),second=row('Mar',{type:'Película',year:2022,runtime:'1 h 25 min'}),third=row('Sol',{runtime:'Sin datos'})
const items=[first,second,third]

function el(tag,className='',value=''){
  const node={tag,className,style:{},dataset:{},children:[],
    append(...kids){for(const k of kids){k.parent=this;this.children.push(k)}},
    prepend(...kids){this.children.unshift(...kids)},
    replaceChildren(...kids){this.children=[];this.append(...kids)},
    setAttribute(name,v){this[name]=v},
    after(sibling){const list=this.parent.children;list.splice(list.indexOf(this)+1,0,sibling)},
    querySelector(name){
      if(this.targets?.[name])return this.targets[name]
      const [parent,tag]=name.split('>')
      const child=this.children.find(n=>n.className.split(' ').includes(parent.slice(1)))
      return tag?child?.children.find(n=>n.tag===tag):child
    },
    get textContent(){return [value,...this.children.map(n=>n.textContent)].filter(Boolean).join(' ')},
    set textContent(v){value=v}
  }
  node.classList={add:v=>{node.className+=' '+v}}
  return node
}
function scene(turn,hooks={}){
  const made=[]
  function result({item,reason}){
    made.push(item)
    const card=el('article','ns-pick'),face=el('button','ns-open'),title=el('span','',item.title),meta=el('small','',item.runtime)
    title.append(meta,el('span','ns-reason',reason))
    face.append(title)
    card.targets={'.ns-open':face,'.ns-open>span':title,'.ns-open small':meta}
    card.append(face,el('div','ns-pick-actions'))
    return card
  }
  const root=render({turn,el,icon:name=>el('svg',name),result,...hooks})
  return {made,root,cards:root?.children.at(-1).children}
}

const factTurn=(overrides={})=>({
  layout:'facts',facts:{mode:'rank',metric:'episodes',direction:'desc',checked:12150,date:'2026-07-04',source:'Índice Neko',format:'series',...overrides},
  items:[{...row('Referencia',{source:'index',image:'https://cdn.myanimelist.net/images/anime/7/1234.jpg'}),value:2858,episodes:2858,minutes:24,status:'ongoing'},
    {...row('Ficha'),value:220,episodes:220,minutes:23,status:'finished'}]
})
test('El ranking conserva las tarjetas del catálogo y limita las referencias a Buscar en Neko',()=>{
  const turn=factTurn(),searches=[]
  const {made,root,cards}=scene(turn,{pic:src=>el('img','',src),searchTitle:item=>searches.push(item)})
  assert.equal(choose(turn),'facts')
  assert.match(root.className,/mk-scene mk-facts/)
  assert.equal(root.dataset.metric,'episodes')
  assert.equal(root.dataset.checked,'12150')
  assert.equal(root.dataset.date,'2026-07-04')
  assert.match(root.textContent,/Índice Neko.*12.150 títulos.*2026/)
  assert.deepEqual(made,[turn.items[1].item])
  const [reference,local]=cards
  assert.match(reference.className,/mk-spot/)
  assert.match(reference.textContent,/Más episodios.*Referencia.*En emisión.*2.858 episodios/)
  assert.match(local.textContent,/Ficha.*Finalizada.*220 episodios/)
  assert.equal(reference.dataset.kind,'index')
  assert.equal(reference.dataset.value,'2858')
  assert.equal(reference.children.find(n=>n.className==='ns-open').tag,'div')
  assert.equal(reference.children.filter(n=>n.tag==='button').length,1)
  const action=reference.querySelector('.mk-fact-search')
  assert.match(action['aria-label'],/Buscar en Neko · Referencia/)
  action.onclick()
  assert.deepEqual(searches,[turn.items[0].item])
  assert.equal(local.dataset.kind,'local')
  assert.ok(local.querySelector('.ns-pick-actions'))
  assert.ok(!local.querySelector('.mk-fact-search'))
  assert.doesNotMatch(local.className,/mk-spot/)
  assert.match(local.querySelector('.ns-open')['aria-description'],/220 episodios/)
})
test('Las fichas de índice no heredan acciones de reproducción al faltar la búsqueda',()=>{
  const {cards}=scene(factTurn())
  assert.equal(cards[0].children.some(n=>n.tag==='button'),false)
  const mark=cards[0].querySelector('.ns-open').querySelector('.mk-fact-art')
  assert.equal(mark.textContent,'R')
  assert.equal(mark['aria-hidden'],'true')
})
test('Las unidades y leyendas se adaptan al dato pedido',()=>{
  for(const [metric,value,direction,badge,answer] of [
    ['episodes',1,'asc','Menos episodios','1 episodio'],
    ['year',1969,'asc','Más antigua','1969 estreno'],
    ['year',2025,'desc','Más reciente','2025 estreno'],
    ['minutes',30,'asc','Menor duración','30 min por episodio'],
    ['totalMinutes',6001,'desc','Mayor duración total','100 h 1 min en total']
  ]){
    const turn=factTurn({metric,direction})
    turn.items=[{...turn.items[0],value}]
    const {cards}=scene(turn)
    assert.ok(cards[0].textContent.includes(badge))
    assert.ok(cards[0].textContent.includes(answer))
    assert.equal(cards[0].dataset.value,String(value))
  }
})
test('Las series con varios segmentos cuentan emisiones en la métrica y los datos secundarios',()=>{
  for(const [metric,value,main,extra] of [
    ['episodes',2858,'2.858 emisiones','24 min por emisión'],
    ['episodes',1,'1 emisión','24 min por emisión'],
    ['minutes',24,'24 min por emisión','2.858 emisiones'],
    ['totalMinutes',68592,'1143 h 12 min en total','2.858 emisiones'],
    ['year',1969,'1969 estreno','2.858 emisiones · 24 min por emisión']
  ]){
    const turn=factTurn({mode:'lookup',metric})
    turn.items=[{...turn.items[0],multiSegment:true,value,reason:''}]
    const {cards:[card]}=scene(turn)
    if(metric==='episodes')assert.match(card.textContent,/Emisiones/)
    assert.ok(card.textContent.includes(main),card.textContent)
    assert.ok(card.textContent.includes(extra),card.textContent)
    assert.doesNotMatch(card['aria-label'],/episodio/i)
  }
})
test('Las fichas individuales y comparaciones evitan presentar un máximo de catálogo',()=>{
  const turn=factTurn({mode:'lookup',metric:'minutes'})
  turn.items=[{...row('Película',{type:'Película'}),value:125}]
  const {root}=scene(turn)
  assert.match(root.textContent,/Duración.*125 min/)
  assert.doesNotMatch(root.textContent,/Más episodios|por episodio|títulos/)
  assert.match(scene(factTurn({mode:'compare'})).root.textContent,/Comparación/)
})
test('Los datos vacíos, métricas desconocidas y ediciones no aptas no producen clasificaciones',()=>{
  for(const bad of [{metric:'__proto__'},{mode:'a'},{direction:'none'},{source:''}]){
    assert.equal(choose(factTurn(bad)),null)
  }
  for(const bad of [{value:0},{value:NaN},{value:-1},{value:1.5},{item:{...first.item,isAdult:true}}]){
    const turn=factTurn()
    Object.assign(turn.items[0],bad)
    assert.equal(choose(turn),null)
  }
})

test('La búsqueda tiene su propia vista y se descartan comparaciones sin opciones',()=>{
  assert.equal(choose({plan:{intent:'search'},items}),'search')
  assert.equal(choose({plan:{minutes:30},items:[third]}),null)
  assert.equal(choose({layout:'compare',items:[first]}),null)
  for(const value of [null,{}, {items:[{}]}, {items:[]}, {items:items.concat(items)}]){
    assert.equal(scene(value).root,null)
  }
})
test('Comparación conserva las opciones y destaca solo la elegida',()=>{
  const {root,made,cards}=scene({layout:'compare',selected:1,items,plan:{minutes:90}})
  assert.match(root.className,/mk-compare/)
  assert.deepEqual(made,items.map(x=>x.item))
  assert.deepEqual(cards.map(n=>n.className.includes('mk-selected')),[false,true,false])
  for(const n of cards){
    assert.equal(n.children.at(-1).className,'ns-pick-actions')
    assert.match(n.textContent,/Formato.*Año.*Duración.*Géneros/)
  }
  assert.match(cards[0].textContent,/24 min por episodio/)
  assert.match(cards[1].textContent,/1 h 25 min/)
  assert.match(cards[2].textContent,/Sin datos/)
  for(const selection of [{},{selected:-1},{selected:9},{selected:0,unmatched:true}]){
    assert.ok(scene({items,layout:'compare',...selection}).cards.every(card=>!card.className.includes('mk-selected')))
  }
  for(const count of [2,4]){
    const options=[...items,row('Luna')].slice(0,count)
    assert.deepEqual(scene({items:options,layout:'compare'}).made,options.map(x=>x.item))
  }
})
test('El gráfico temporal distingue episodios, películas, límites y fichas incompletas',()=>{
  const before=JSON.stringify(items)
  const {root,cards}=scene({plan:{minutes:90},items})
  assert.match(root.className,/mk-time/)
  const bar=i=>cards[i].children.at(-1).children[1].children[0]
  assert.equal(bar(0).style.width,(2400/90)+'%')
  assert.equal(bar(1).style.width,(8500/90)+'%')
  assert.match(cards[0].textContent,/Un episodio · 24 min.*1 h 6 min libres/)
  assert.match(cards[1].textContent,/5 min libres/)
  assert.equal(cards[2].children.at(-1).className,'ns-pick-actions')
  assert.equal(JSON.stringify(items),before)
  assert.match(scene({plan:{minutes:24},items}).cards[0].textContent,/Tiempo justo/)
  assert.match(scene({plan:{minutes:24},items}).cards[1].textContent,/Excede el límite/)
  assert.match(scene({plan:{minutes:25},items}).cards[0].textContent,/1 min libre$/)
  const progress=row('Sol',{runtime:'',seconds:920,duration:1440})
  assert.match(scene({plan:{minutes:25},items:[progress]}).root.textContent,/24 min.*1 min libre$/)
})
test('La tendencia distingue la primera sugerencia sin asignar puestos globales',()=>{
  const {root,cards}=scene({plan:{trending:true},items})
  assert.match(root.className,/mk-trending/)
  assert.match(cards[0].textContent,/Para empezar/)
  assert.doesNotMatch(cards[1].textContent,/Para empezar|Tendencia en AniList/)
  assert.match(second.reason,/Tendencia en AniList/)
})
test('Los criterios proceden del vocabulario permitido y no de HTML, clases o rutas del modelo',()=>{
  const turn={plan:{intent:'taste'},criteria:{genres:['Action','Acción','<b>Dudoso</b>'],themes:['Superación','url()'],format:'series',avoid:['Acción','Terror']},items}
  assert.deepEqual(criteria(turn),[['heart','Acción'],['episodes','Series'],['eyeOff','Sin terror'],['genre','Superación']])
  assert.equal(choose(turn),'taste')
  assert.deepEqual(criteria({plan:{intent:'taste'},items}),[['genre','Aventura · 3 de 3'],['genre','Comedia · 3 de 3']])
  assert.equal(choose({layout:'taste',items}),'taste')
  assert.equal(choose({layout:'<script>',plan:{minutes:'90'},items}),null)
  assert.doesNotMatch(scene(turn).root.textContent,/Dudoso|url\(/)
})
test('Los datos restaurados, el índice y el límite exclusivo coinciden en tarjetas de tiempo',()=>{
  for(const values of [{runtime:'24'}, {runtime:'',runtimeMinutes:24},{runtime:'Pendiente',seconds:300,duration:1440}]){
    const {root}=scene({plan:{minutes:29,exclusive:true},items:[row('Dato',values)]})
    assert.match(root.textContent,/Menos de 30 min.*Un episodio · 24 min.*6 min libres/)
  }
})
test('Las vistas responden a la intención y conservan las fichas reales en el mismo orden',()=>{
  const rows=NekoStarters.rows().slice(0,4).map(item=>({item,reason:''}))
  const routes=[
    ['search',{intent:'search'}],['saved',{intent:'saved'}],
    ['continue',{intent:'continue',minutes:45}],['recommend',{intent:'recommend',profileOnly:true}],
    ['trending',{intent:'recommend',trending:true}],['similar',{intent:'similar'}],
    ['taste',{intent:'taste'}],['time',{intent:'recommend',minutes:90,trending:true}],
    ['focus',{intent:'search',minutes:35}],['compare',{intent:'recommend',minutes:35}]
  ]
  let checks=0
  for(const [view,plan] of routes){
    for(let count=1;count<=rows.length;count++){
      if(view==='focus'&&count!==1||view==='compare'&&count===1)continue
      const turn=Object.freeze({plan:Object.freeze(plan),items:rows.slice(0,count),layout:['compare','focus'].includes(view)?view:undefined})
      const {root,made}=scene(turn)
      assert.equal(choose(turn),view)
      assert.equal(root.className,'mk-scene mk-'+view)
      assert.equal(root.role,'group')
      assert.ok(root['aria-label'])
      assert.deepEqual(made,turn.items.map(x=>x.item))
      checks++
    }
  }
  assert.equal(checks,36)
})

test('El seguimiento de una sola ficha muestra estudio y géneros documentados',()=>{
  const item=NekoStarters.rows().find(x=>x.slug==='sousou-no-frieren')
  const {root}=scene({items:[{item}],layout:'focus',plan:{intent:'recommend'}})
  assert.match(root.textContent,/Tu selección/)
  assert.ok(root.textContent.includes(item.studio))
  assert.ok(root.textContent.includes(item.genres[0]))
  assert.doesNotMatch(root.textContent,/undefined|null/)
})

test('Las condiciones incluyen alternativas y exclusiones canónicas, sin etiquetas arbitrarias',()=>{
  const turn={plan:{intent:'recommend',anyGenre:true,genres:['Romance','Comedia'],
    avoidThemes:['Robots','<script>'],themes:['Amistad','Robots'],sports:['baloncesto','<b>'],avoidSports:['<a>']},items}
  const {root}=scene(turn)
  assert.match(root.textContent,/Romance o Comedia.*Sin robots.*Amistad/i)
  assert.doesNotMatch(root.textContent,/<script>|<b>|<a>/)
  if(NekoTaste.sports)assert.match(root.textContent,/Baloncesto/)
})

test('Los intervalos de duración distinguen mínimos, máximos y el extremo excluido',()=>{
  const renderPlan=plan=>scene({items,plan}).root
  assert.match(renderPlan({minMinutes:20,minutes:90}).textContent,/De 20 min a 1 h 30 min/)
  assert.match(renderPlan({minMinutes:20,minutes:89,exclusive:true}).textContent,/De 20 min a menos de 1 h 30 min/)
  assert.match(renderPlan({minMinutes:25}).textContent,/Desde 25 min.*Por debajo del mínimo.*Cumple el mínimo/)
  assert.match(renderPlan({minMinutes:24,minutes:24}).textContent,/Duración · 24 min/)
  assert.match(renderPlan({minutes:23,exclusive:true}).textContent,/Alcanza el límite excluido/)
  assert.match(renderPlan({minutes:25}).textContent,/Duración desconocida/)
  assert.doesNotMatch(renderPlan({minMinutes:25}).textContent,/NaN|Infinity/)
})

test('La lista no afirma que una ficha histórica siga guardada y conserva todas las acciones',()=>{
  const {cards}=scene({items:[{item:first.item,reason:'En tu lista'}],plan:{intent:'saved'}})
  assert.doesNotMatch(cards[0].textContent,/En tu lista/)
  assert.match(cards[0].textContent,/Aventura · Comedia/)
  assert.equal(cards[0].children.at(-1).className,'ns-pick-actions')
})

test('Continuar usa la posición de reproducción vigente y la comprueba de nuevo al pulsar',()=>{
  const plan={intent:'continue'}
  const original={...first.item,number:'1'}
  let latest={...original,number:'4',seconds:360,duration:1440}
  const played=[]
  const {cards}=scene({plan,items:[{item:original}]},{continuing:()=>latest?[latest]:[],play:item=>played.push(item)})
  const block=cards[0].children.at(-1),button=block.children.at(-1)
  assert.match(block.textContent,/Episodio 4 · 18 min por ver.*Reanudar/)
  assert.equal(block.children[1].children[0].style.width,'25%')
  assert.match(button['aria-label'],/Reanudar · Nubes/)
  latest={...latest,seconds:510}
  button.onclick()
  assert.deepEqual(played,[latest])
  latest=null
  button.onclick()
  assert.equal(played.length,1)
  assert.match(block.textContent,/Sin progreso pendiente/)
})

test('Una película no muestra episodios, una parte conserva su número y el siguiente episodio no muestra una barra vacía',()=>{
  const plan={intent:'continue'}
  const cases=[
    [{...second.item,number:'1',seconds:25,duration:5700},/1 h 35 min por ver/,/Episodio|Parte/],
    [{...second.item,number:'2',presentation:'parts',advance:true},/Parte 2/,/Episodio|por ver/],
    [{...first.item,number:'14.5',advance:true},/Episodio 14.5/,/por ver/]
  ]
  for(const [item,expected,absent] of cases){
    const {root,cards}=scene({plan,items:[{item}]},{continuing:()=>[item],play:()=>assert.fail()})
    assert.match(root.textContent,expected)
    assert.doesNotMatch(root.textContent,absent)
    if(item.advance)assert.equal(cards[0].children.at(-1).children.length,2)
  }
})

test('No se habilita reproducción si faltan datos o cambió el origen',()=>{
  const base={...first.item,number:'4',seconds:360,duration:1440}
  for(const patch of [{source:'tio'},{source:'hl'},{dismissed:true},{completed:true},{restart:true},
    {seconds:1440},{duration:0},{seconds:NaN},{duration:Infinity},{duration:-1},{seconds:-1}]){
    const {root}=scene({items:[first],plan:{intent:'continue'}},{continuing:()=>[{...base,...patch}],play:()=>assert.fail()})
    assert.doesNotMatch(root.textContent,/Episodio 4|Reanudar|NaN|Infinity|por ver/)
  }
})
test('La tabla de comparación da prioridad al género solicitado aunque la ficha lo tenga al final',()=>{
  const first=row('Película',{genres:['Acción','Comedia','Ciencia ficción','Fantasía']})
  const turn={layout:'compare',plan:{intent:'recommend',genres:['Fantasía']},items:[first,second]}
  const {cards}=scene(turn)
  assert.match(cards[0].textContent,/Fantasía · Acción · Comedia/)
  assert.doesNotMatch(cards[1].textContent,/Fantasía/)
  assert.equal(first.item.genres[0],'Acción')
})
test('Cuando Mika ya explicó la elección se muestran otros datos de la ficha sin duplicar su frase',()=>{
  const plan={intent:'recommend',profileOnly:true}
  const turn={plan,items:[{...first,reason:'Por tu interés en comedia'}],answer:'Empezaría por «Nubes» por tu interés en comedia.'}
  assert.doesNotMatch(scene(turn).root.textContent,/Por tu interés/)
  assert.match(scene(turn).root.textContent,/Aventura · Comedia/)
  assert.doesNotMatch(scene({...turn,layout:'focus'}).root.textContent,/Por tu interés/)
})

const reference={title:'Nubes',score:9.3,year:2020,votes:123456}
const rated=(items,ratings={})=>({layout:'ratings',route:'ratings',plan:{intent:'recommend',profileOnly:true},items,
  ratings:{mode:'higher',scale:10,source:'AniList',reference,...ratings}})

test('Si nadie supera la referencia, Mika conserva la nota y la fuente sin rellenar con recomendaciones',()=>{
  const turn=rated([],{tied:2,fetchedAt:1781200000,stale:true})
  const {root,made,cards}=scene(turn)
  assert.equal(choose(turn),'ratings')
  assert.equal(root.className,'mk-scene mk-ratings')
  assert.deepEqual(root.dataset,{mode:'higher',source:'AniList',view:'benchmark'})
  assert.equal(root['aria-label'],'Calificaciones de AniList sobre diez')
  assert.match(root.textContent,/AniList Datos guardados · .*2026 Nubes 2020 · 123\.456 votos 9,3 \/10/)
  assert.doesNotMatch(root.textContent,/Para ti|recomienda|Tendencia|\+/)
  assert.equal(root.children[1].className,'mk-reference')
  assert.equal(root.children[1].children[1].dataset.score,'9.3')
  assert.deepEqual(made,[])
  assert.deepEqual(cards,[])
})

test('Las notas mayores muestran la diferencia exacta y conservan el orden y la identidad de las fichas',()=>{
  const turn=rated([{...second,score:10,votes:1},{...third,score:9.31},{...row('Empate'),score:9.3},{...row('Menor'),score:9.29}])
  const {root,made,cards}=scene(turn)
  assert.deepEqual(made,[second.item,third.item])
  assert.deepEqual(cards.map(c=>c.dataset.score),['10','9.31'])
  assert.match(cards[0].textContent,/Mar Película · 2022 · 1 voto 10,0 \/10 \+0,7/)
  assert.match(cards[1].textContent,/Sol Serie · 2020 9,31 \/10 \+0,01/)
  assert.match(cards[1].querySelector('.ns-open')['aria-description'],/9,31 sobre diez en AniList\. 0,01 por encima de Nubes/)
  assert.doesNotMatch(root.textContent,/Empate|Menor|0 votos|Tendencia|Datos guardados|1970/)
  assert.equal(turn.items.length,4)
})

test('La consulta de empates presenta solo notas iguales y no muestra ninguna mejora',()=>{
  const turn=rated([{...second,score:9.3},{...third,score:9.31},{...row('Menor'),score:9.29}],{mode:'tied'})
  const {root,cards}=scene(turn)
  assert.equal(root.dataset.mode,'tied')
  assert.equal(cards.length,1)
  assert.match(cards[0].textContent,/Mar .*9,3 \/10 Empate/)
  assert.match(cards[0].querySelector('.ns-open')['aria-description'],/Empate con Nubes/)
  assert.doesNotMatch(root.textContent,/\+|por encima|Sol|Menor/)
})

test('La consulta de una sola nota evita duplicar el título y conserva los votos aunque falten en la fila',()=>{
  for(const rows of [[],[{...first,score:9.3}]]){
    const {root,cards}=scene(rated(rows,{mode:'score'}))
    assert.equal(cards.length,rows.length)
    for(const value of ['Nubes','9,3','123.456 votos'])assert.equal(root.textContent.split(value).length,2)
    assert.doesNotMatch(root.textContent,/Empate|\+/)
  }
})

test('Las notas generales y comparadas no inventan una referencia, votos ni diferencias',()=>{
  for(const mode of ['top','compare']){
    const {root,cards}=scene(rated([{...first,score:9.4,votes:0},{...second,score:9.4,votes:-1}],{mode,source:'MyAnimeList',reference:null}))
    assert.equal(root.dataset.mode,mode)
    assert.equal(cards.length,2)
    assert.match(root.textContent,/MyAnimeList Nubes .*9,4 \/10 Mar .*9,4 \/10/)
    assert.doesNotMatch(root.textContent,/voto|\+|Empate|AniList|Mika recomienda/)
  }
})

test('No se muestran notas de origen desconocido, escalas incompatibles ni valores que cambiarían al redondear',()=>{
  const rows=[{...first,score:9.4}]
  for(const patch of [{source:''},{source:'<script>'},{scale:100},{reference:null},{mode:'tied',reference:null},
    {mode:'recommend'},{reference:{title:'',score:8}},{reference:{title:'Nubes',score:NaN}}]){
    assert.equal(scene(rated(rows,patch)).root,null)
  }
  for(const score of [0,10.1,Infinity,9.301,NaN,'9.9',null,undefined]){
    assert.equal(scene(rated([{...first,score}])).cards.length,0)
  }
  assert.equal(scene(rated([],{mode:'top',reference:null})).root,null)
  assert.equal(scene(rated(Array(5).fill(rows[0]))).root,null)
})

const sources=[
  {key:'imdb',label:'IMDb',value:9.1,votes:70000,used:false,reference:true,detail:'Serie completa'},
  {key:'mal',label:'MyAnimeList',value:9.4,votes:100001,used:true,detail:'Vía Tenrai'},
  {key:'ani',label:'AniList',value:9.2,votes:2000,used:true},
  {key:'jk',label:'JKAnime',value:9.4,reference:true,used:false,detail:'Coincide con MyAnimeList'}
]
const pivot={...reference,item:first.item,sources}
function order(head,klass){
  const current=head.className.split(' ').includes(klass)?[head]:[]
  return current.concat(head.children.flatMap(x=>order(x,klass)))
}
const proposal=(mode,rows=[],ref=pivot)=>scene(rated(rows,{mode,source:'Nota Neko',reference:ref}))

test('Con una edición verificable, la referencia usa la tarjeta real incluso sin resultados',()=>{
  for(const mode of ['higher','tied']){
    const {root,made,cards}=proposal(mode)
    assert.deepEqual(made,[first.item])
    assert.equal(cards.length,0)
    const [feature]=order(root,'mk-reference')
    assert.match(feature.className,/mk-feature/)
    assert.equal(order(feature,'ns-open').length,1)
    assert.equal(order(feature,'ns-pick-actions').length,1)
    assert.equal(order(feature,'mk-score')[0].dataset.score,'9.3')
    assert.equal(order(feature,'mk-sources')[0].open,false)
    assert.doesNotMatch(feature.textContent,/(?:^| )0 votos|123\.456 votos|Empate/)
  }
})
test('Un identificador que apunta a otro título nunca habilita abrir esa ficha',()=>{
  const {root,made}=proposal('higher',[],{...pivot,item:second.item})
  assert.equal(made.length,0)
  assert.equal(order(root,'mk-reference').length,1)
  assert.equal(order(root,'ns-open').length,0)
  assert.doesNotMatch(root.textContent,/Mar/)
})
test('El desglose separa las fuentes comparables de las notas externas y repetidas',()=>{
  const {root}=proposal('higher')
  const [body]=order(root,'mk-sources')
  assert.match(body.textContent,/2 de 4 fuentes/)
  const rows=order(body,'mk-source-row')
  assert.deepEqual(rows.map(n=>n.dataset),[
    {key:'mal',used:'true'},{key:'ani',used:'true'},{key:'imdb',used:'false'},{key:'jk',used:'false'}])
  assert.match(rows[0].textContent,/MyAnimeList Vía Tenrai 9,4 100.001 votos/)
  assert.match(rows[2].textContent,/Serie completa · Solo referencia/)
  assert.match(rows[3].textContent,/Coincide con MyAnimeList · Solo referencia/)
  assert.match(body.textContent,/Information courtesy of IMDb/)
  assert.deepEqual(sources.map(s=>s.key),['imdb','mal','ani','jk'])
  assert.doesNotMatch(body.textContent,/172.001/)
})
test('La tarjeta de reseñas muestra una sola portada, votos separados y la mediana de la muestra',()=>{
  const panel={count:8,median:8.45,spread:4.2}
  const affinity='Comparte dos géneros con tu lista.'
  const {root,made,cards}=proposal('reviews',[{...pivot,affinity,panel}])
  assert.deepEqual(made,[first.item])
  assert.equal(cards.length,1)
  assert.equal(order(root,'mk-reference').length,0)
  assert.equal(order(root,'mk-sources')[0].open,true)
  assert.match(order(root,'mk-review-panel')[0].textContent,/8 reseñas de AniList Mediana 8,45\/10 Diferencia máxima 4,2/)
  assert.equal(order(root,'mk-affinity')[0].textContent,affinity)
  assert.equal(order(root,'mk-rating-value')[0].textContent,'9,3')
})
test('Una única fuente solicitada puede representar la serie completa sin cambiar la valoración',()=>{
  const only=[{...sources[0],used:true}]
  const {root}=proposal('score',[{...pivot,score:9.1,sources:only}],{...pivot,score:9.1,sources:only})
  assert.equal(order(root,'mk-sources')[0].open,true)
  assert.equal(order(root,'mk-source-row').length,1)
  assert.match(root.textContent,/1 fuente/)
  assert.match(root.textContent,/Serie completa/)
  assert.doesNotMatch(root.textContent,/Solo referencia|Fuera del cálculo|AniList/)
})
test('La afinidad respeta el orden que decidió el servidor y no altera la nota pública',()=>{
  const {root,made,cards}=proposal('affinity',[
    {...first,score:8.79,affinity:'Drama y aventuras'},
    {...second,score:9.1,affinity:'Aventuras'}],null)
  assert.deepEqual(made,[first.item,second.item])
  assert.deepEqual(cards.map(x=>x.dataset.score),['8.79','9.1'])
  assert.deepEqual(order(root,'mk-affinity').map(x=>x.textContent),['Drama y aventuras','Aventuras'])
  assert.deepEqual(order(root,'mk-delta'),[])
})
test('Los canales inválidos, repetidos o sin información de uso y las muestras pequeñas se omiten',()=>{
  const extra=[sources[1],sources[1],{...sources[2],used:undefined},{...sources[0],value:10.01},null]
  const {root}=proposal('top',[{...first,score:9.4,sources:extra,panel:{count:2,median:5,spread:8}}],null)
  assert.equal(order(root,'mk-source-row').length,1)
  assert.equal(order(root,'mk-review-panel').length,0)
  assert.doesNotMatch(root.textContent,/AniList|IMDb/)
})

test('Un turno 7.6 conserva la nota y recupera su tarjeta solo si corresponden el título y el año',()=>{
  const old={...rated([]),ratingTarget:first.item}
  const {root,made}=scene(old)
  assert.deepEqual(made,[first.item])
  assert.match(root.textContent,/AniList .*9,3/)
  assert.equal(order(root,'mk-sources').length,0)
  assert.equal(old.ratings.reference.item,undefined)
  for(const change of [{title:'Otra edición'},{year:'2024'},{source:'hl'}]){
    const {made}=scene({...old,ratingTarget:{...first.item,...change}})
    assert.equal(made.length,0)
  }
})

const reviewSample={source:'MyAnimeList',count:9,median:8.5,spread:4,topics:[
  {name:'Historia',count:5},{name:'Música',count:1},{name:'Animación',count:4},{name:'Personajes',count:6},
  {name:'historia',count:5},{name:'Sin base',count:10},{name:'Sin menciones',count:0}]}
test('El panel de reseñas conserva las dos muestras y distingue los temas de las fuentes de la nota',()=>{
  const {root}=proposal('reviews',[{...pivot,reviewSample,panel:{count:8,median:7.5,spread:6}}])
  assert.equal(order(root,'mk-review-panel').length,1)
  const [sample]=order(root,'mk-review-sample')
  assert.match(sample.textContent,/9 reseñas de MyAnimeList Mediana 8,5\/10 Diferencia máxima 4,0 Menciones en la muestra/)
  assert.deepEqual(order(sample,'mk-sample-topic').map(x=>x.dataset),[
    {name:'Personajes',count:'6'},{name:'Historia',count:'5'},{name:'Animación',count:'4'}])
  assert.equal(order(root,'mk-source-row').length,sources.length)
  assert.equal(order(root,'mk-rating-value')[0].textContent,'9,3')
  assert.equal(reviewSample.topics[0].name,'Historia')
})
test('Una muestra ajena, sin tamaño o incompleta no se presenta como evidencia de MyAnimeList',()=>{
  for(const change of [{source:'AniList'},{count:0},{median:-1},{median:11},{median:null}]){
    const {root}=proposal('reviews',[{...pivot,reviewSample:{...reviewSample,...change}}])
    assert.equal(order(root,'mk-review-sample').length,0)
  }
  const {root}=proposal('score',[{...pivot,reviewSample}])
  assert.equal(order(root,'mk-review-sample').length,0)
})

test('La misma selección alterna entre lista y portadas sin rehacer sus acciones',()=>{
  for(const [plan,expected] of [[{},'list'],[{alternatives:true},'covers']]){
    const {root,cards,made}=scene({plan:{intent:'recommend',...plan},items})
    const [toggle]=order(root,'mk-arrange')
    const before=[...cards]
    assert.equal(root.dataset.display,expected)
    assert.ok(toggle['aria-label'])
    toggle.onclick()
    assert.notEqual(root.dataset.display,expected)
    toggle.onclick()
    assert.equal(root.dataset.display,expected)
    assert.equal(made.length,before.length)
    assert.ok(before.every((r,i)=>r===cards[i]))
  }
  const movies=[second,row('Otro',{type:'Película'})]
  assert.equal(scene({plan:{intent:'recommend',format:'movie'},items:movies}).root.dataset.display,'covers')
  assert.equal(order(scene({plan:{intent:'recommend'},items:[first]}).root,'mk-arrange').length,0)
})
test('La cantidad de obras cambia la composición sin alterar la unidad del eje',()=>{
  const turn=factTurn({mode:'compare'})
  const {root}=scene(turn)
  assert.equal(root.dataset.view,'duel')
  assert.equal(order(root,'mk-meter').length,2)
  assert.equal(order(root,'mk-spot').length,0)
  turn.items[0].multiSegment=true
  const mixed=scene(turn).root
  assert.equal(order(mixed,'mk-meter').length,0)
  assert.equal(order(mixed,'mk-gap').length,0)
  turn.items.push({...third,value:12})
  assert.equal(scene(turn).root.dataset.view,'comparison')
  turn.facts.mode='rank'
  assert.equal(scene(turn).root.dataset.view,'ranking')
})
test('El calendario de una maratón limita el ritmo y evita episodios inexistentes',()=>{
  const turn=factTurn({mode:'lookup',byDay:2})
  turn.items=[{...first,value:5,episodes:5,minutes:23}]
  const changes=[]
  const {root}=scene(turn,{onPace:x=>changes.push(x)})
  const one=name=>order(root,name)[0]
  assert.equal(root.dataset.view,'pace')
  assert.equal(one('mk-pace-days').dataset.days,'3')
  assert.equal(order(root,'mk-day').length,3)
  assert.match(order(root,'mk-day').at(-1).textContent,/Día 3 5$/)
  one('mk-pace-down').onclick()
  assert.equal(one('mk-pace-down').disabled,true)
  assert.equal(one('mk-pace-days').dataset.days,'5')
  one('mk-pace-up').onclick()
  assert.equal(changes.at(-1),'')
  for(let i=0;i<6;i++)one('mk-pace-up').onclick()
  assert.equal(one('mk-pace-up').disabled,true)
  assert.equal(one('mk-pace-days').dataset.days,'1')
  assert.equal(one('mk-pace-rate').textContent,'5')
  assert.equal(turn.facts.byDay,2)
})
test('El año y el estudio necesitan composiciones distintas aunque compartan la misma fecha',()=>{
  const turn=factTurn({mode:'lookup',metric:'year'})
  turn.items=[{...first,studio:'Estudio',value:2020}]
  assert.equal(scene(turn).root.dataset.view,'calendar')
  turn.facts.attribute='studio'
  const profile=scene(turn).root
  assert.equal(profile.dataset.view,'profile')
  assert.equal(order(profile,'mk-attribute-value')[0].textContent,'Estudio')
  Object.assign(turn.facts,{metric:'totalMinutes',attribute:undefined})
  Object.assign(turn.items[0],{value:120,episodes:5,minutes:24})
  const runtime=scene(turn).root
  assert.equal(runtime.dataset.view,'runtime')
  assert.equal(order(runtime,'mk-runtime-sum').length,1)
})
test('Las reseñas pueden reunir dos muestras sin sumar los recuentos',()=>{
  const r={...pivot,panel:{count:6,median:8,spread:3},reviewSample:{source:'MyAnimeList',count:11,median:9,spread:2}}
  const {root}=proposal('reviews',[r],r)
  const [group]=order(root,'mk-review-pair')
  assert.equal(root.dataset.view,'reviews')
  assert.ok(group)
  assert.match(group.textContent,/6 reseñas de AniList.*11 reseñas de MyAnimeList/)
})

test('El ranking del perfil señala los géneros coincidentes y destaca todos los empates reales',()=>{
  const turn=rated([{...first,score:9,affinity:'Aventura'},{...third,score:9,affinity:'Aventura'}],{
    mode:'top',reference:null,byGenre:true,profileGenres:['Adventure','Aventura','Ciencia ficción','desconocido']})
  const {root,cards}=scene(turn)
  assert.equal(root.dataset.scope,'profile')
  assert.match(root.textContent,/Tus géneros Aventura Ciencia ficción/)
  const marks=root.querySelector('.mk-preferences').children.slice(1)
  assert.deepEqual(marks.map(n=>n.children[0].className),['Aventura','Ciencia ficción'].map(nekoGenreIcon))
  assert.notEqual(marks[0].children[0].className,marks[1].children[0].className)
  assert.doesNotMatch(root.textContent,/desconocido/)
  assert.ok(cards.every(card=>card.className.includes('mk-feature')))
  assert.match(cards[0].querySelector('.ns-open small').textContent,/Aventura/)
  turn.ratings.missingLeader=true
  assert.ok(scene(turn).cards.every(card=>!card.className.includes('mk-feature')))
})

