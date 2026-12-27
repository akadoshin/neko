const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const script=new vm.Script(fs.readFileSync(require.resolve('../Resources/routing.js'),'utf8'))
const jk={source:'jk',slug:'obra',number:'17'}
const native=key=>({key,native:true,series:jk.slug})
const a=native('jk/1/a'),b=native('jk/1/b')
function setup(){
  let clock=Date.now(),saved
  const connection={},document={hidden:false}
  const context=vm.createContext({URL,document,navigator:{onLine:true,connection},nekoHosts:['host.invalid','b.invalid'],
    Date:class extends Date{static now(){return clock}}})
  script.runInContext(context)
  const router=context.NekoRouting,book=router.book({},value=>{saved=value})
  const record=(name,extras={})=>book.record(name,{at:clock,play:60,wait:0,load:1.5,height:1080,fail:false,...extras},jk.slug)
  return {record,router,book,connection,document,advance:ms=>clock+=ms,snapshot:()=>saved}
}
const link=name=>({url:'https://host.invalid/embed/'+name})
const remote=(source,...links)=>({...jk,source,embeds:{SUB:links}})
test('Descarta un vídeo incorrecto de la misma edición durante media hora, sin bloquear el episodio siguiente',()=>{
  const {book,advance,record}=setup()
  record(a.key);record(b.key,{height:720})
  book.reject(a.key,jk)
  for(const priority of ['smooth','auto','quality']){
    book.priority=priority
    assert.equal(book.automatic([a,b],jk)[0],b)
    assert.equal(book.automatic([a],jk).length,0)
    assert.equal(book.replacement([a,b],new Set([b.key]),false,jk),undefined)
    assert.equal(book.replacement([a,b],new Set(),true,jk),b)
    assert.equal(book.automatic([a,b],{...jk,number:18})[0],a)
    assert.equal(book.rejected(a.key,{...jk,slug:'otra'}),false)
    assert.equal(book.rejected('jk/2/a',jk),false)
  }
  advance(1799999)
  assert.equal(book.rejected(a.key,jk),true)
  advance(1)
  assert.equal(book.rejected(a.key,jk),false)
  assert.equal(book.automatic([a,b],jk)[0],a)
})
test('El bloqueo de un embed sigue el recurso entre catálogos sin confundir dos enlaces del mismo host',()=>{
  const {book,router}=setup()
  const source=remote('av',link('bad?t=original'),link('good'))
  const [bad,good]=Array.from(router.entries(source.source,'SUB',source.embeds.SUB),row=>native(row.key))
  book.reject(bad.key,source)
  assert.equal(book.automatic([bad,good],source)[0],good)
  assert.equal(book.editions([source])[0],source)
  const alias=remote('tio',link('bad?t=refresco#marca'))
  assert.equal(book.editions([alias]).length,0)
  assert.equal(book.editions([alias,jk])[0],jk)
  const reordered=remote('av',link('good'),link('bad'))
  assert.equal(book.automatic([bad,good],reordered)[0],bad)
  book.clear()
  assert.equal(book.editions([alias])[0],alias)
})
test('El episodio rechazado se conserva como último recurso solo si JK puede tener otra ruta sin medir',()=>{
  const {book,record}=setup()
  const fallback=remote('av',link('success'))
  book.reject(a.key,jk)
  assert.equal(book.editions([jk,fallback])[0],fallback)
  record(a.key)
  assert.equal(book.editions([jk,fallback])[0],fallback)
  assert.equal(book.editions([jk])[0],jk)
  record(b.key)
  assert.equal(book.editions([jk,fallback])[0],jk)
})
test('El tiempo de búsqueda empieza en la petición y termina al recuperar vídeo, no cuenta la ráfaga ni los eventos duplicados',()=>{
  const {router}=setup()
  let t=0
  const m=router.attempt(()=>t)
  m.seek();t=1000;m.play()
  t=2000;m.seek(true);t=2500;m.seek();t=2800;m.seek(true)
  t=3500;m.seek();t=4800;m.seeked();t=4850;m.play()
  t=5400;m.seek(true);t=5500;m.waiting();t=6400;m.play()
  const s=m.sample(null)
  assert.equal(s.seeks,2)
  assert.equal(s.seekTime,3)
  assert.equal(s.cuts,0)
  assert.equal(s.wait,0)
  assert.equal(s.load,1)
})
test('Las pausas y el salto inicial de la reanudación no se atribuyen al servidor',()=>{
  const {router}=setup()
  let t=0
  const m=router.attempt(()=>t)
  m.seek();t=3000;m.seeked();m.play()
  t=4500;m.pause();t=5100;m.seek(true);t=10000;m.play()
  t=11000;m.seek(true);t=12000;m.pause();t=19000;m.play()
  const s=m.sample(null)
  assert.equal(s.seeks,undefined)
  assert.equal(s.seekTime,undefined)
  assert.equal(s.wait,0)
})
test('La edición con saltos rápidos gana a la que tarda ocho segundos y evita conmutaciones preventivas hacia esta última',()=>{
  const {book,record,router,snapshot}=setup()
  record(a.key,{seeks:2,seekTime:16})
  record(b.key,{height:720,seeks:3,seekTime:.27})
  assert.equal(book.read(a.key).seek,8)
  for(const setting of ['smooth','auto','quality']){
    book.priority=setting
    assert.equal(book.automatic([a,b],jk)[0],b)
    assert.equal(book.replacement([a,b],new Set([b.key]),true,jk),undefined)
    assert.equal(book.replacement([a,b],new Set([b.key]),false,jk),a)
  }
  assert.equal(router.book(snapshot()).read(a.key).seek,8)
})
test('Una respuesta inmediata al adelantar no se penaliza y se respeta la preferencia de calidad',()=>{
  const {book,record}=setup()
  record(a.key,{seeks:4,seekTime:1.1,load:8})
  record(b.key,{height:720})
  assert.equal(book.automatic([b,a],jk)[0],a)
  book.priority='smooth'
  assert.equal(book.automatic([b,a],jk)[0],b)
  book.priority='quality'
  assert.equal(book.automatic([b,a],jk)[0],a)
})
test('El coste de abrir y buscar se compara antes de elegir una ruta de recuperación',()=>{
  const {book,record}=setup()
  record(a.key,{load:4,seeks:2,seekTime:5})
  record(b.key,{height:720,load:2,seeks:2,seekTime:1})
  const select=options=>book.replacement([a,b],new Set(),true,jk,options)
  assert.equal(select({budget:2}),undefined)
  assert.equal(select({budget:2.6}),b)
  assert.equal(select({budget:6,minHeight:1080}),undefined)
  assert.equal(select({budget:7,minHeight:1080}),a)
  for(const budget of [6,7,8,9,10]){
    for(const load of [1,2,4,6,8,11]){
      for(const seek of [.5,1.5,2.5]){
        for(const other of [null,1,3,5]){
          book.clear()
          record(a.key,{load,seeks:1,seekTime:seek})
          if(other)record(b.key,{height:720,load:other,seeks:1,seekTime:.5})
          const allowed=[]
          if(load+seek<=budget)allowed.push(a)
          if(other&&other+.5<=budget)allowed.push(b)
          const choice=select({budget})
          assert.ok(allowed.length?allowed.includes(choice):!choice,JSON.stringify({budget,load,seek,other}))
        }
      }
    }
  }
})
test('Las pausas aisladas, caducadas y las búsquedas no cuentan como una serie de cortes',()=>{
  const {router}=setup()
  let clock=0
  const m=router.attempt(()=>clock)
  m.play()
  const cuts=n=>{
    for(let i=0;i<n;i++){
      clock+=1500;m.waiting();clock+=600;m.play()
    }
  }
  cuts(4)
  assert.equal(m.interruptionBudget,0)
  assert.equal(m.repeated,false)
  m.waiting();clock+=340
  assert.equal(m.interruptionBudget,0)
  clock+=60
  assert.equal(m.interruptionBudget,2.8)
  m.play();clock+=61000;m.waiting();clock+=600
  assert.equal(m.interruptionBudget,0)
  m.play();cuts(4);m.seek(true);clock+=2000;m.play();m.waiting();clock+=600
  assert.equal(m.interruptionBudget,0)
})
test('Las interrupciones frecuentes y el arranque excesivo impiden premiar una resolución nominal más alta',()=>{
  for(const fault of [{cuts:5,wait:3},{load:21},{fail:true}]){
    const {book,record}=setup()
    record(a.key,fault)
    record(b.key,{height:720})
    assert.equal(book.automatic([a,b],jk)[0],b)
    assert.equal(book.replacement([a,b],new Set([b.key]),true,jk),undefined)
  }
})
test('Si hay varias sesiones en un mismo minuto pesa más la experiencia de la última',()=>{
  const {book,record}=setup()
  for(const opts of [{load:1},{load:1},{load:11}])record(a.key,opts)
  for(const opts of [{load:11},{load:1},{load:1}])record(b.key,opts)
  assert.ok(book.read(a.key).load>book.read(b.key).load)
  assert.equal(book.automatic([a,b],jk)[0],b)
})
test('Ni los datos del vídeo ni la cuarentena se guardan en el perfil, se rechazan entradas mal formadas',()=>{
  const {book,router,record,snapshot}=setup()
  const video=remote('av',link('clip-privado?token=uno'))
  const key='av/sub/host.invalid'
  book.reject(key,video)
  record(key,{title:'DATO PRIVADO',extra:video,url:video.embeds.SUB[0].url,position:389,seekTime:3,seeks:2})
  for(const invalid of [{seekTime:100},{seeks:1},{seeks:-1,seekTime:3},{seeks:0,seekTime:0},{seeks:1,seekTime:Infinity}]){
    record(key,invalid)
  }
  record('https://host.invalid/embed/privado')
  assert.equal(snapshot().samples[key].length,1)
  assert.doesNotMatch(JSON.stringify(snapshot()),/privado|obra|position|token|extra/i)
  assert.equal(router.book(snapshot()).rejected(key,video),false)
})
test('No se acredita como búfer una franja discontinua, no finita o de un visor ya retirado',()=>{
  const {router}=setup()
  const fake=(start,end)=>({currentTime:12,buffered:{length:1,start:()=>start,end:()=>end}})
  assert.equal(router.ahead(fake(13,20)),0)
  assert.equal(router.ahead(fake(0,Infinity)),0)
  assert.equal(router.ahead(fake(NaN,20)),0)
  assert.equal(router.ahead({currentTime:12,get buffered(){throw Error('Visor retirado')}}),0)
  assert.equal(router.ahead(fake(11,14)),2)
})
test('Una red 2G no se comparte con otro episodio, la reproducción no requiere precarga',()=>{
  const {router,connection,document}=setup()
  assert.equal(router.canPrefetch(),true)
  for(const network of ['2g','slow-2g']){
    connection.effectiveType=network
    assert.equal(router.canPrefetch(),false)
  }
  connection.effectiveType='4g'
  assert.equal(router.canPrefetch(),true)
  connection.saveData=true
  assert.equal(router.canPrefetch(),false)
  connection.saveData=false;document.hidden=true
  assert.equal(router.canPrefetch(),false)
})
