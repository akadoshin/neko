const test=require('node:test')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {mkdtempSync,writeFileSync,rmSync}=require('node:fs')
const path=require('node:path')
const os=require('node:os')
for(const mod of ['taste','platforms','starters','knowledge'])require('../Resources/'+mod+'.js')
const T=NekoTaste

test('El índice real de Neko verifica deportes, tonos, familias y límites en el catálogo inicial',
  {skip:process.platform!=='darwin'||process.arch!=='arm64',timeout:90000},async t=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'neko-evidencia-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const swift=path.join(dir,'Evidence.swift'),binary=path.join(dir,'evidence')
  const db=path.resolve(__dirname,'../Resources/NekoIndex.sqlite')
  writeFileSync(swift,[
    'import Foundation',
    '@main struct Evidence {',
    '  static func main() async throws {',
    '    let server=Knowledge(file:URL(fileURLWithPath:CommandLine.arguments[1]))',
    '    let bytes=FileHandle.standardInput.readDataToEndOfFile()',
    '    let reply=try await server.handle(String(decoding:bytes,as:UTF8.self))',
    '    print(reply)',
    '  }',
    '}'
  ].join('\n'))
  execFileSync('xcrun',['swiftc','-O','-warnings-as-errors','-parse-as-library','-target','arm64-apple-macos14.0',
    '-swift-version','5',path.resolve(__dirname,'../Sources/PlotVectors.swift'),path.resolve(__dirname,'../Sources/Multilingual.swift'),path.resolve(__dirname,'../Sources/Knowledge.swift'),swift,'-o',binary],{timeout:65000})
  const call=async(channel,input)=>{
    assert.equal(channel,'knowledge')
    return execFileSync(binary,[db],{input,encoding:'utf8',timeout:10000,env:{}})
  }
  const state={assistantAI:true,learning:true,remember:false,likes:[],dislikes:[],history:[],avoidGenres:[]}
  const knowledge=NekoKnowledge.create({state,call})
  const initial=NekoStarters.rows()
  await knowledge.learn(initial)
  const enriched=initial.map(knowledge.decorate)
  const bySlug=s=>enriched.find(row=>row.slug===s)
  const ranked=(msg,extra={})=>T.rank(enriched,state,{...T.plan(msg),...extra})
  const picks=(msg,extra)=>ranked(msg,extra).slice(0,4).map(row=>row.item.title)
  assert.deepEqual(T.sportsOf(bySlug('blue-lock')),['fútbol'])
  assert.deepEqual(T.sportsOf(bySlug('haikyuu')),['voleibol'])
  const volley='Quiero historias de rivalidad entre dos equipos de voleibol'
  const tennis='Tennis no Oujisama: Zenkoku Taikai-hen'
  const tragic=['Clannad: After Story','Shigatsu wa Kimi no Uso']
  const lookup=JSON.parse(await call('knowledge',JSON.stringify({op:'lookup',names:[tennis,...tragic]}))).items
  assert.ok(lookup.every(row=>!row.terms&&!row.aliases))
  assert.ok(lookup.some(row=>row.title===tennis))
  assert.ok(!T.matches(lookup.find(row=>row.title===tennis),T.plan(volley)))
  assert.ok(lookup.filter(row=>row.tragic).length>=2)
  assert.equal(picks(volley)[0],'Haikyuu!!')
  assert.ok(!picks('deportes sin fútbol').some(t=>t.startsWith('Blue Lock')))
  const cold=ranked('Necesito ciencia ficción y misterio sin terror en una serie')
  assert.ok(cold.length>0)
  assert.ok(cold.every(({item})=>T.format(item)==='series'&&!item.genres.includes('Terror')&&
    item.genres.includes('Ciencia ficción')&&item.genres.includes('Misterio')))
  const evidence=ranked('Ciencia ficción o romance de hasta 25 minutos sin terror')
  assert.ok(evidence.length>0)
  assert.ok(evidence.every(({item})=>T.runtime(item)<=25&&item.genres.some(g=>['Ciencia ficción','Romance'].includes(g))&&!item.genres.includes('Terror')))
  for(const vibe of ['calm','joy','moving','tense','curious','epic','any']){
    const best=ranked('Recomiéndame algo sin terror',{vibe,inferredGenres:['Terror']}).slice(0,4)
    assert.ok(best.length===4)
    assert.ok(best.every(({item})=>!item.genres.includes('Terror')))
    if(vibe==='calm'||vibe==='joy')assert.ok(best.every(({item})=>!item.tragic))
    t.diagnostic(vibe+' · '+best.map(({item})=>item.title).join(' · '))
  }
  const light=ranked('Una comedia',{vibe:'joy',prefer:['Comedia']})
  assert.ok(light.length>=4&&light.every(({item})=>!item.tragic))
  const title=bySlug('haikyuu')
  const similar=T.rank(enriched,state,T.plan('Algo como Haikyuu!!'),title)
  assert.ok(similar.length>0)
  assert.ok(similar.every(({item})=>item.genres.includes('Deportes')))
  assert.ok(similar.every(({item})=>T.family(item)!==T.family(title)))
  const reference=T.plan('Una película similar a «Haikyuu!!»')
  const resolved=await knowledge.find(reference.query,reference,[title],()=>true)
  assert.ok(resolved.some(row=>row.slug===title.slug&&row.indexType==='alias'))
  assert.ok(!T.matches(title,reference))
  const stats=await knowledge.status()
  t.diagnostic(initial.length+' fichas iniciales, '+stats.info.cards+' referencias con el índice de producción')
})
