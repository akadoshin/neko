"""Visual test for Mika fonts, images and actions in WebKit. Run python3 -B Tests/Scenes/matrix.py on macOS. Uses catalog titles and sample values to measure controls without model or service requests."""
from pathlib import Path
import subprocess
import tempfile
here=Path(__file__).resolve().parent
assets=here.parents[1]/'Resources'
src=lambda f:(assets/f).read_text()
def bundle(names,suffix,separator):
    return separator.join(src(name+suffix) for name in names.split()
                          if name!='discovery' or (assets/(name+suffix)).is_file())
style=bundle('app details player source ink stream crunchy cinema advance ratings studio radar welcome scenes discovery','.css','\n')
js=bundle('locale catalog taste starters icons discovery guide scenes','.js','\n;\n')
app,studio=src('app.js'),src('studio.js')
extract=lambda body,a,b:body[body.index(a):body.index(b,body.index(a))]
components='\n'.join([extract(app,'  const el =','  const settle ='),extract(app,'  const btn =','  const isHL ='),
    extract(app,'  const pic =','  const main ='),extract(studio,'    const iconButton=','    function brand('),
    extract(studio,'    function voteButton','    function opinions('),extract(studio,'    function result(','    let feed,')])
check=r'''
function run(){
 const titles=NekoStarters.rows().sort((a,b)=>b.title.length-a.title.length)
 const options=titles.slice(0,5).map(item=>({item,reason:'Por tu interés en el tema «Viajes en el tiempo» · En tendencia en AniList'}))

 const variants={higher:'benchmark',tied:'ties',score:'score',compare:'scores',top:'leaderboard',reviews:'reviews',affinity:'affinity'}
 const root=document.querySelector('.ns-answer')
 const failures=[],views={}
 const separate=(x,y)=>x.right<=y.left+1||y.right<=x.left+1||x.bottom<=y.top+1||y.bottom<=x.top+1
 const fits=node=>node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1
 const within=(x,box)=>x.left>=box.left-1&&x.right<=box.right+1
 let pages=0,cards=0,buttons=0
 function checkView(scene,view,check){
   const actual=scene?.dataset.view
   check(actual===view,'Received view '+actual)
   views[actual]=(views[actual]||0)+1
 }
 function checkButtons(card,box,check){
   const bounds=[]
   for(const button of card.querySelectorAll('button')){
     const r=button.getBoundingClientRect()
     check(within(r,box)&&within(r,card.getBoundingClientRect()),'Button out of bounds')
     check(r.width>=24&&r.height>=24,'Button too small '+button.className+' '+r.width+'×'+r.height)
     check(button.getAttribute('aria-label')?.trim(),'Accessible label')
     check(bounds.every(other=>separate(r,other)),'Buttons overlap')
     bounds.push(r)
     buttons++
   }
 }

 for(const expanded of [true,false])for(const [mode,view] of Object.entries(variants))for(let count=0;count<=(['score','reviews'].includes(mode)?1:4);count++){
  if(!count&&['top','compare','affinity'].includes(mode))continue
  const single=['score','reviews'].includes(mode)
  const sourceInfo=[
    {key:'mal',label:'MyAnimeList',value:9.12,used:true,votes:98765432,detail:'Vía Tenrai'},
    {key:'ani',label:'AniList',value:9,used:true,votes:12345678,detail:'90 / 100'},
    {key:'jk',label:'JKAnime',value:9.12,used:false,reference:true,detail:'Coincide con MyAnimeList'},
    {key:'imdb',label:'IMDb',value:9.1,used:false,reference:true,votes:97342568,detail:'Serie completa'}
  ]
  const ext={sources:sourceInfo,affinity:'Coincide con el género de aventura y tu interés creciente por la fantasía',panel:{count:8,median:8.45,spread:2.3}}
  ext.reviewSample={source:'MyAnimeList',count:20,median:8.5,spread:6,topics:[
    {name:'Personajes',count:12},{name:'Animación',count:10},{name:'Historia',count:17},{name:'Música',count:4}]}
  const item=titles[single?0:4]
  const ref={title:item.title,item,score:9.06,year:item.year,...ext}
  const turn={layout:'ratings',plan:{intent:'ratings'},ratings:{mode,source:'Nota Neko',fetchedAt:1781200000,stale:count%2===0,
      byGenre:mode==='top'&&count>1,profileGenres:count===4?NekoTaste.genres:['Fantasía','Ciencia ficción','Acción'],
      reference:['score','higher','tied','reviews'].includes(mode)?ref:null,scale:10},
      items:options.slice(0,count).map((r,i)=>{
         const offset=['score','tied','reviews'].includes(mode)?0:4-i
         const sources=sourceInfo.map(v=>v.used?{...v,value:Math.round((v.value*100+offset))/100}:v)
         return {...r,...ext,sources,score:(906+offset)/100}
      })}
  root.replaceChildren(NekoScenes.render({turn,el,icon,result}))
  const box=root.getBoundingClientRect()
  const items=root.querySelectorAll('.ns-pick, .mk-reference')
  for(const panel of root.querySelectorAll('.mk-sources'))if(panel.open!==expanded)panel.querySelector('summary').click()
  const check=(condition,field)=>{if(!condition)failures.push([mode,count,expanded,field])}
  checkView(root.querySelector('.mk-ratings'),view,check)
  if(turn.ratings.byGenre){
    check(root.querySelectorAll('.mk-feature').length===1,'First by public rating')
    const labels=[...root.querySelectorAll('.mk-preference')]
    check(labels.length===turn.ratings.profileGenres.length&&labels.every(n=>n.dataset.genre===n.textContent&&n.scrollWidth<=n.clientWidth+1),'Complete genres')
  }
  check((count+(['higher','tied'].includes(mode)||single&&!count?1:0))===items.length,'title count')
  check(root.scrollWidth<=root.clientWidth+1,'horizontal overflow')
  for(const card of items){
   check(card.querySelector('.ns-open img'),'Open with image')
   const sources=card.querySelector('.mk-sources'), summary=sources.querySelector('summary')
   check(sources.open===expanded&&!!summary&&summary.offsetHeight>=24&&!!summary.getAttribute('aria-label'),'Sources')
   check(card.querySelectorAll('.mk-source-row[data-used="true"]').length===2,'Included sources')
   check(card.querySelectorAll('.mk-source-row[data-used="false"]').length===2,'Reference sources')
   check(card.querySelector('.mk-credit'),'Attribution')
   check(card.querySelector('.mk-review-panel'),'Sample')
   check(card.querySelector('.mk-affinity'),'Affinity')
   const sample=card.querySelector('.mk-review-sample')
   check(!!sample===(mode==='reviews'),'Sample by intent')
   if(sample){
     check(sample.scrollWidth<=sample.clientWidth+1,'Theme overflow')
     const topics=[...sample.querySelectorAll('.mk-sample-topic')]
     check(topics.map(t=>t.dataset.count).join(',')==='17,12,10','Ordered mentions')
     check(topics.every(t=>t.getBoundingClientRect().width>0&&t.scrollWidth<=t.clientWidth+1),'Visible themes')
     check(sample.querySelector('.mk-sample-median').textContent.includes('8,5'),'Median')
   }
   if(expanded)for(const row of card.querySelectorAll('.mk-source-row')){
     const label=row.querySelector('.mk-source-title').getBoundingClientRect(),grade=row.querySelector('.mk-source-value').getBoundingClientRect()
     const nVotes=row.querySelector('.mk-source-votes').getBoundingClientRect()
     check(separate(label,grade),'source name overflow')
     check(separate(grade,nVotes),'votes overlap source')
     check(row.scrollWidth<=row.clientWidth+1,'source overflow')
   }
   check(card.querySelectorAll('.ns-pick-actions button').length===4,'4 acciones')
   const control=card.querySelector('.ns-open').getBoundingClientRect()
   const actions=card.querySelector('.ns-pick-actions').getBoundingClientRect()
   const grade=card.querySelector('.mk-score').getBoundingClientRect()
   check(separate(control,grade),'rating overlaps title')
   check(separate(grade,actions),'rating overlaps actions')
   check(within(grade,box)&&fits(card.querySelector('.mk-score')),'rating out of bounds')
   check(card.querySelector('.ns-open').getAttribute('aria-description')?.includes('sobre diez en Nota Neko'),'accessible rating')
   check(separate(control,actions),'overlapping buttons')
   check(card.scrollWidth<=card.clientWidth+1,'clipped card')
   checkButtons(card,box,check)
   cards++
  }
  pages++
 }
 function checkPace(card,count,initial,updates,check){
   const down=card.querySelector('.mk-pace-down'),up=card.querySelector('.mk-pace-up')
   function at(n){
     const days=Math.ceil(count/n)
     check(card.querySelector('.mk-pace-rate').textContent===String(n),'Daily pace')
     check(card.querySelector('.mk-pace-days').dataset.days===String(days),'Total days')
     check(down.disabled===(n===1)&&up.disabled===(n===Math.min(999,Math.max(initial,count))),'Control bounds')
     const cells=[...card.querySelectorAll('.mk-day')]
     check(cells.length===Math.min(days,7),'Days in first week')
     check(cells.every(cell=>fits(cell)&&cell.getAttribute('aria-label')),'Daily detail')
     check(card.scrollWidth<=card.clientWidth+1,'Overflow after pace adjustment')
   }
   at(initial)
   const more=!up.disabled
   const change=more?up:down,reset=more?down:up
   change.click()
   at(initial+(more?1:-1))
   check(updates.length===1&&updates[0],'Updated response')
   reset.click()
   at(initial)
   check(updates.length===2&&updates[1]==='','Restore original response')
 }
 const cases=[]
 for(const direction of ['asc','desc']){
   for(const [metric,single] of [['episodes','profile'],['year','calendar'],['minutes','profile'],['totalMinutes','runtime']]){
     for(const [mode,count,view] of [['rank',4,'ranking'],['compare',2,'duel'],['compare',3,'comparison'],['compare',4,'comparison'],['lookup',1,single]]){
       cases.push({metric,direction,mode,count,view})
       if(metric==='minutes'&&view!=='comparison')cases.push({metric,direction,mode,count,view,format:'movie'})
     }
   }
 }
 for(const byDay of [1,3,12,99])cases.push({mode:'lookup',metric:'episodes',count:1,view:'pace',byDay})
 for(const attribute of ['studio','genres','status'])cases.push({mode:'lookup',metric:'year',count:1,view:'profile',attribute})
 for(const {mode,count,view,metric,direction='desc',format='series',byDay,attribute} of cases)
 for(const indexFirst of [true,false]){
   const movie=format==='movie'
   const observations=options.slice(0,count).map((r,i)=>{
     const offset=direction==='asc'?i:-i
     const year=2022+offset,minutes=metric==='minutes'?614+offset:23
     const episodes=movie?1:byDay?(byDay===99?12:1261):metric==='totalMinutes'?6808+offset:15984+offset
     const value={episodes,year,minutes,totalMinutes:episodes*minutes}[metric]
     const long=i===3||view==='duel'&&i===1
     const item={...r.item,image:'',type:movie?'Película':'Serie',year:String(year),runtime:minutes+' min',
        title:long?'L'.repeat(108):r.item.title}
     if(indexFirst===(i%2===0))item.source='index'
     if(item.source==='index')item.image='layout'
     return {item,value,multiSegment:!movie&&i===0&&indexFirst,status:movie||i%2?'finished':'ongoing',
       year,episodes,minutes,studio:item.studio,reason:r.reason}
   })
   const turn={layout:'facts',items:observations,facts:{mode,metric,direction,format,byDay,attribute,
      source:'Índice Neko',checked:mode==='rank'?35784:count,date:'2026-07-04'}}
   let searched=null
   const updates=[]
   root.replaceChildren(NekoScenes.render({turn,el,icon,result,pic:()=>pic(''),searchTitle:item=>{searched=item},
     onPace:message=>updates.push(message)}))
   const box=root.getBoundingClientRect(),items=root.querySelectorAll('.ns-pick')
   const check=(condition,field)=>{if(!condition)failures.push([view,count,metric,direction,format,byDay||attribute,indexFirst,field])}
   checkView(root.querySelector('.mk-scene.mk-facts'),view,check)
   check(items.length===count,'Result count')
   check(root.querySelectorAll('.mk-spot').length===Number(view==='ranking'),'Featured view')
   check(root.scrollWidth<=root.clientWidth+1,'List overflow')
   if(view==='duel'){
     check(root.querySelector('.mk-versus'),'Head-to-head header')
     check(!!root.querySelector('.mk-gap')===(metric!=='episodes'||!indexFirst),'Differences between comparable measurements only')
   }
   if(view==='comparison')check(root.querySelector('.mk-chart-heading'),'Comparison header')
   if(view==='runtime')check(root.querySelector('.mk-runtime-sum'),'Total runtime calculation')
   if(attribute)check(root.querySelector('.mk-attribute-value')?.textContent,'Requested metric')
   items.forEach((card,i)=>{
     const face=card.querySelector('.ns-open'),stat=card.querySelector('.mk-fact-stat')
     const action=card.querySelector('.mk-fact-search,.ns-pick-actions')
     const a=face.getBoundingClientRect(),b=stat.getBoundingClientRect(),c=action.getBoundingClientRect()
     check(card.dataset.value===String(observations[i].value),'Exact value')
     check(face.querySelector('strong').textContent===observations[i].item.title,'Title and order')
     const segmented=observations[i].multiSegment
     const unit=stat.querySelector('.mk-fact-unit').textContent
     if(metric==='episodes')check(unit===(segmented?'emisiones':'episodios'),'Count unit')
     if(metric==='minutes')check(unit===(movie?'min':segmented?'min por emisión':'min por episodio'),'Duration unit')
     check(card.scrollWidth<=card.clientWidth+1,'Card overflow')
     check(separate(a,b),'Title overlaps figure')
     check(separate(a,c),'Title overlaps action')
     check(separate(b,c),'Figure overlaps action')
     check(within(b,box)&&fits(stat)&&b.width>0&&b.height>0,'Incomplete figure '+stat.scrollWidth+'×'+stat.scrollHeight+
       ' en '+stat.clientWidth+'×'+stat.clientHeight+' con '+stat.querySelector('.mk-fact-value').textContent)
     checkButtons(card,box,check)
     if(byDay)checkPace(card,observations[i].episodes,byDay,updates,check)
     const controls=card.querySelectorAll('button').length-(byDay?2:0)
     if(observations[i].item.source==='index'){
       check(face.querySelector('img'),'Index image')
       const initial=face.querySelector('.mk-fact-art')
       check(initial.offsetWidth===0,'Hidden cover placeholder')
       face.querySelector('img').dispatchEvent(new Event('error'))
       check(initial.offsetWidth>30&&initial.offsetHeight>48,'Fallback after image failure')
       check(card.scrollWidth<=card.clientWidth+1,'Overflow without image')
       check(controls===1&&action.classList.contains('mk-fact-search'),'Index action')
       action.click()
       check(searched===observations[i].item,'Action on correct edition')
     }else{
       check(controls===5,'Catalog actions')
       check(face.querySelector('img'),'Card image')
     }
     cards++
   })
   pages++
 }
 for(const indexed of [false,true])for(const long of [false,true])for(const count of [1,2]){
   const items=(long?titles:NekoStarters.rows()).slice(0,count).map((item,i)=>({
     item:{...item,source:indexed?'index':'jk',image:'poster',title:long&&i===1?'X'.repeat(105):item.title},
     reason:'1.234 episodios · intercambio de cuerpos · aventuras · ciencia ficción'}))
   const turn={layout:'search',route:'identify',plan:{intent:'identify'},items}
   let selected
   root.replaceChildren(NekoScenes.render({turn,el,icon,result,pic:()=>pic(''),searchTitle:item=>{selected=item}}))
   const check=(ok,label)=>{if(!ok)failures.push(['clues',indexed,long,count,label])}
   checkView(root.querySelector('.mk-scene'),'clues',check)
   const rows=[...root.querySelectorAll('.ns-pick')]
   check(rows.length===count,'Cards')
   const box=root.getBoundingClientRect()
   rows.forEach((card,i)=>{
     const face=card.querySelector('.ns-open'),actions=card.querySelector('.mk-fact-search,.ns-pick-actions')
     check(face.querySelector('strong').textContent===items[i].item.title,'Title')
     check(face.querySelector('small').textContent.includes(items[i].item.year),'Año')
     check(face.querySelectorAll('img').length===1,'Cover')
     check([card,face,actions].every(n=>n.scrollWidth<=n.clientWidth+1),'Overflow')
     check(separate(face.getBoundingClientRect(),actions.getBoundingClientRect()),'Collision')
     if(indexed){
       actions.click()
       check(selected===items[i].item&&!card.querySelector('.ns-save'),'Open reference')
     }
     checkButtons(card,box,check)
     cards++
   })
   pages++
 }
 const query='Fullmetal Alchemist: Brotherhood'
 const reasons=['Comparte fantasía y aventura con '+query,'Comparte el tema «Venganza» con '+query,
   'Del mismo estudio que '+query,'Comparte drama con '+query]
 const selections={search:'index',saved:'shelf',trending:'pulse',similar:'connections',
   continue:'resume',time:'budget',taste:'taste',recommend:'selection',focus:'detail',compare:'compare'}
 for(const [intent,view] of Object.entries(selections))
 for(const long of [true,false])for(let count=1;count<=4;count++){
   if(intent==='focus'&&count!==1||intent==='compare'&&count<2)continue
   const items=(long?titles:NekoStarters.rows()).slice(0,count).map((item,i)=>({
     item:{...item,image:'',title:long&&i===2?'L'.repeat(111):item.title,
       genres:intent==='taste'?['Aventura',...item.genres]:item.genres},
     reason:intent==='search'?(i?'Título relacionado con la búsqueda':'Coincide con tu búsqueda'):
       intent==='similar'?(long&&i===3?'':reasons[i]):intent==='trending'?'Tendencia en AniList · Aventura y fantasía':options[i].reason,
     trendRank:long||i!==3?[12,1,8,24][i]:undefined
   }))
   const plan={intent,trending:intent==='trending',query}
   if(intent==='time')plan.minutes=30
   const turn={layout:intent,answer:'Si te gustó '+query+', empezaría por aquí.',plan,items,selected:count-1}
   const pending=items.map(({item},i)=>({...item,seconds:483,duration:1460,number:String(137+i),advance:i%2===1}))
   let played=null
   root.replaceChildren(NekoScenes.render({turn,el,icon,result,continuing:()=>pending,play:item=>{played=item}}))
   const box=root.getBoundingClientRect(),rows=root.querySelectorAll('.ns-pick')
   const check=(condition,field)=>{if(!condition)failures.push([view,count,long,field])}
   checkView(root.querySelector('.mk-scene'),view,check)
   check(root.scrollWidth<=root.clientWidth+1,'List overflow')
   check(root.querySelectorAll('.mk-spot').length===Number(intent==='recommend'),'Featured recommendation')
   check(rows.length===count,'Number of titles')
   if(intent==='recommend'&&count>1){
     const toggle=root.querySelector('.mk-arrange')
     check(toggle&&toggle.getAttribute('aria-label'),'Cover toggle')
     toggle.click()
     check(root.querySelector('.mk-scene').dataset.display==='covers','Gallery')
     check(root.scrollWidth<=root.clientWidth+1,'Gallery width')
     rows.forEach(card=>checkButtons(card,box,check))
     toggle.click()
     check(root.querySelector('.mk-scene').dataset.display==='list','List')
   }
   if(intent==='taste'&&count>1)check(root.querySelector('.mk-signal-map'),'Common interests')
   if(intent==='focus')check(root.querySelector('.mk-inspect .mk-chip'),'Selection details')
   rows.forEach((card,i)=>{
     const face=card.querySelector('.ns-open'),actions=card.querySelector('.ns-pick-actions')
     check(face.querySelector('strong').textContent===items[i].item.title,'Title and order')
     check(card.scrollWidth<=card.clientWidth+1,'Card overflow')
     check(actions.scrollWidth<=actions.clientWidth+1,'Action overflow')
     check(face.scrollWidth<=face.clientWidth+1,'Title or cover overflow')
     check(face.querySelectorAll('img').length===1,'One cover per title')
     check(actions.querySelectorAll('button').length===4,'Catalog actions')
     check(separate(face.getBoundingClientRect(),actions.getBoundingClientRect()),'Title overlaps actions')
     if(intent==='trending'){
       const rank=items[i].trendRank,marker=card.querySelector('.mk-trend-rank')
       check(rank?marker?.textContent==='#'+rank:!marker?.textContent,'Trending rank')
     }
     if(intent==='search')check((card.dataset.match==='exact')===(i===0),'Search match')
     if(intent==='similar'){
       const marker=card.querySelector('.mk-branch')
       check(!!marker===!!items[i].reason,'Only annotate existing reasons')
       if(marker)check(marker.closest('.ns-reason')?.textContent.trim(),'Keep the icon with its reason')
     }
     if(intent==='compare')check(card.classList.contains('mk-selected')===(i===count-1),'Correct selection')
     if(intent==='time')check(card.querySelector('.mk-budget'),'Available time')
     if(intent==='continue'){
       card.querySelector('.mk-go').click()
       check(played===pending[i],'Resume correct entry')
     }
     checkButtons(card,box,check)
     cards++
   })
   pages++
 }
 for(const [question,destination] of [
  ['¿Cómo activo la reproducción automática?','settings'],['¿Cómo borro el historial?','settings'],
  ['¿Cómo apago el aprendizaje?','profile'],['¿Dónde cambio de perfil?','manage'],
  ['¿Puedo activar las consultas a IMDb?','settings'],['Quiero desactivar Guardar conversación','profile']
 ]){
    const check=(ok,message)=>{if(!ok)failures.push('guide '+question+' '+message)}
    const config=NekoGuide.resolve(question)
    const turn={question,items:[],route:'guide',answer:config.answer}
    let opened=''
    const scene=NekoGuide.render({turn,el,icon,btn,state:{autoNext:true,learning:false,ratingsOnline:true,rememberChat:true},open:key=>opened=key})
    root.replaceChildren(scene)
    checkView(scene,'guide',check)
    checkButtons(scene,root.getBoundingClientRect(),check)
    check(scene.scrollWidth<=scene.clientWidth+1,'Overflow')
    check(scene.querySelectorAll('li').length===config.steps.length+1,'Steps')
    scene.querySelector('button').click()
    check(opened===destination,'Destination')
    pages++
 }
 return JSON.stringify({width:innerWidth,panel:root.clientWidth,pages,cards,buttons,views,count:failures.length,failures:failures.slice(0,8)})
}'''
html='''<!doctype html><html lang="es" class="still"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline';img-src data:">
<style>*{animation:none!important;transition:none!important}'''+style+'''</style>
<body><div class="ns-studio" style="width:100%;max-width:100%;height:100%;display:block"><div class="ns-answer"></div></div>
<script>'''+js+'''
;const uiText=NekoLocale.text,T=NekoTaste,icon=nekoIcon,state={likes:[],dislikes:[],conversation:[]},saved=item=>true,cover=item=>"";
'''+components+'\n;'+check+'</script></body></html>'
with tempfile.TemporaryDirectory(prefix='neko-scenes-') as temp:
    (Path(temp)/'matrix.html').write_text(html)
    subprocess.run(['xcrun','swiftc','-swift-version','5','-parse-as-library',str(here/'Matrix.swift'),'-o','matrix'],cwd=temp,check=True)
    subprocess.run(['./matrix'],cwd=temp,check=True)
