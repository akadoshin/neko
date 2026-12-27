import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp,readFile,writeFile,rm,readdir,stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { run } from './editorial.mjs'

const token='sk-'+'x'.repeat(44)
const anthropicToken='sk-ant-'+'y'.repeat(44)
const sample=JSON.parse(await readFile(new URL('./example.json',import.meta.url),'utf8'))
const review={themes:['Familia','Robots'],line:'La complicidad entre hermanos guía la aventura de sus inventos mecánicos.'}
function response(provider,content=review) {
  const text=JSON.stringify(content)
  if(provider==='openai') return Response.json({
    status:'completed',output:[{type:'reasoning'},{type:'message',status:'completed',role:'assistant',
      content:[{type:'output_text',text}]}]
  })
  return Response.json({type:'message',role:'assistant',stop_reason:'end_turn',content:[{type:'thinking'},{type:'text',text}]})
}
async function fixture(t,rows=sample) {
  const folder=await mkdtemp(join(tmpdir(),'neko-editorial-tests-'))
  t.after(()=>rm(folder,{recursive:true,force:true}))
  const input=join(folder,'entries.json'), output=join(folder,'indice.json')
  const set=cards=>writeFile(input,JSON.stringify(cards))
  await set(rows)
  const calls=[],keys=[]
  const args=['--input',input,'--output',output]
  const live=(provider='openai',model='modelo-prueba',limit='1')=>['--send','--provider',provider,'--model',model,'--limit',limit]
  async function exec(flags=[],reply,secret=flags.includes('anthropic')?anthropicToken:token) {
    return run([...args,...flags],{
      getKey:k=>{keys.push(k);return secret},
      send:async (url,options)=>{
        const provider=url==='https://api.openai.com/v1/responses'?'openai':'anthropic'
        calls.push({url,...options,body:JSON.parse(options.body)})
        return reply?reply(provider,calls.length):response(provider)
      }
    })
  }
  return {exec,live,calls,keys,set,input,output,folder,index:async()=>JSON.parse(await readFile(output,'utf8'))}
}

test('Dry runs require no keys, network, new files, or locks',async t=>{
  const {exec,calls,keys,folder}=await fixture(t)
  const report=await exec(['--limit','2'])
  assert.equal(report.dryRun,true)
  assert.equal(report.plannedCalls,2)
  assert.equal(report.calls,0)
  assert.deepEqual(calls,[])
  assert.deepEqual(keys,[])
  assert.deepEqual(await readdir(folder),['entries.json'])
})

for(const provider of ['openai','anthropic']) {
  test(provider+' · fixed endpoint, schema, and index safety',async t=>{
    const {exec,live,calls,keys,index,output}=await fixture(t)
    const report=await exec(live(provider))
    assert.equal(report.published,1)
    assert.equal(report.pending,1)
    assert.equal(report.calls,1)
    const {url,body,headers,method,redirect,signal}=calls[0]
    assert.equal(method,'POST')
    assert.equal(redirect,'error')
    assert.ok(signal instanceof AbortSignal)
    assert.equal(body.model,'modelo-prueba')
    assert.equal(body.tools,undefined)
    assert.equal(body.max_output_tokens??body.max_tokens,1024)
    if(provider==='openai') {
      assert.equal(url,'https://api.openai.com/v1/responses')
      assert.equal(body.store,false)
      assert.equal(body.text.format.strict,true)
      assert.equal(headers.Authorization,'Bearer '+token)
      assert.deepEqual(keys,['OPENAI_API_KEY'])
    } else {
      assert.equal(url,'https://api.anthropic.com/v1/messages')
      assert.equal(headers['anthropic-version'],'2026-10-21')
      assert.equal(headers['x-api-key'],anthropicToken)
      assert.deepEqual(keys,['ANTHROPIC_API_KEY'])
    }
    const data=JSON.parse(body.input??body.messages[0].content)
    assert.deepEqual(Object.keys(data).sort(),Object.keys(sample[0]).sort())
    assert.equal(data.summary,sample[0].summary)
    const format=body.text?.format??body.output_config.format
    assert.equal(format.type,'json_schema')
    assert.equal(format.schema.additionalProperties,false)
    assert.deepEqual(format.schema.properties.themes.items.enum,globalThis.NekoTaste.themes)
    assert.deepEqual(format.schema.required,['themes','line'])
    const result=await index()
    assert.equal(result.version,1)
    assert.equal(result.items.length,1)
    const row=result.items[0]
    assert.deepEqual(Object.keys(row).sort(),['title','year','type','line','themes','provider','model','fingerprint'].sort())
    assert.equal(row.provider,provider)
    assert.equal(row.line,review.line)
    assert.match(row.fingerprint,/^[0-9a-f]{64}$/)
    assert.ok(!JSON.stringify(result).includes(token)&&!JSON.stringify(result).includes(anthropicToken))
    assert.ok(!JSON.stringify(result).includes(sample[0].summary))
    assert.equal((await stat(output)).mode&0o777,0o600)
  })
}
test('Validates all entries before the first request and excludes sensitive content',async t=>{
  const {set,exec,live,calls,keys}=await fixture(t)
  for(const extra of [{profile:'private'},{adult:true},{history:[]},{summary:'Mi teléfono es 300 555 0101, esta no es una ficha pública.'},
    {summary:'Consulta https://example.com antes de empezar.'},{summary:'x'.repeat(1801)},{summary:'<p>Esta ficha tiene una marca de HTML</p>'},
    {summary:'Un teléfono privado de contacto (300) 125 6789 para qué llamar.'},
    {title:'Ｔｅｘｔｏ ｓｋ－'+'ｘ'.repeat(45)},{year:'2020'},{year:1800},{type:'especial'},{genres:[]},{genres:[true]},{title:'Texto con @'}]) {
    await set([sample[0],{...sample[1],...extra}])
    await assert.rejects(exec(live()))
  }
  await set([{...sample[0],genres:['Hentai']},{...sample[1],title:'Obra 18+'}])
  assert.equal((await exec(live())).excluded,2)
  assert.deepEqual(calls,[])
  assert.deepEqual(keys,[])
})
test('Rejects ambiguous limits and unknown providers before reading credentials',async t=>{
  const {exec,live,keys,calls}=await fixture(t)
  for(const invalid of [['--send'],['--send','--provider','openai','--model','test'],
    ...['-1','0','21','100','2.5','1e1','0x02'].map(n=>live('openai','test',n)),
    live('otro'),live('constructor'),live('openai','https://example.com'),[...live(),'--send'],[...live(),'--key','valor']]) {
    await assert.rejects(exec(invalid))
  }
  assert.deepEqual(keys,[])
  await assert.rejects(exec(live(),null,''))
  for(const [provider,wrong] of [['openai',anthropicToken],['anthropic',token],['openai','sk-admin-'+token],['anthropic','sk-ant-oat'+token]]) {
    await assert.rejects(exec(live(provider),null,wrong),e=>!e.message.includes(wrong))
  }
  assert.deepEqual(calls,[])
})
test('Caps each run at 20 individual requests and resumes incrementally',async t=>{
  const cards=Array.from({length:25},(_,i)=>({...sample[0],title:'Luna '+i}))
  const {exec,live,calls,keys,index}=await fixture(t,[...cards,cards[3]])
  const batch=live('openai','modelo','20')
  const first=await exec(batch)
  assert.equal(first.duplicates,1)
  assert.equal(first.calls,20)
  assert.equal(first.pending,5)
  assert.equal(calls.length,20)
  const second=await exec(batch)
  assert.equal(second.calls,5)
  assert.equal(second.cached,20)
  assert.equal((await index()).items.length,25)
  assert.equal((await exec(batch)).calls,0)
  assert.equal(calls.length,25)
  assert.equal(keys.length,2)
})
test('Recomputes changed entries or models without duplicating a title',async t=>{
  const {set,exec,live,index}=await fixture(t,[sample[0]])
  await exec(live())
  assert.equal((await exec()).cached,1)
  await set([{...sample[0],type:'TV',genres:[...sample[0].genres].reverse()}])
  assert.equal((await exec(live())).cached,1)
  const newer={...sample[0],summary:sample[0].summary+' La historia ocurre en un planeta lejano.'}
  await set([newer])
  assert.equal((await exec(live())).calls,1)
  assert.equal((await exec(live('openai','modelo-nuevo'))).calls,1)
  assert.equal((await exec(live('anthropic'))).calls,1)
  assert.equal((await index()).items.length,1)
  await set([sample[0],newer])
  await assert.rejects(exec(live()))
})
test('Stores complete abstentions to avoid repeat charges',async t=>{
  const {exec,live,index}=await fixture(t,[sample[0]])
  const report=await exec(live(),p=>response(p,{line:'',themes:[]}))
  assert.equal(report.noEvidence,1)
  assert.equal((await index()).items[0].line,'')
  assert.equal((await exec(live())).calls,0)
})
test('Preserves progress, releases the lock, and skips retries after an interruption',async t=>{
  const {exec,live,calls,index,folder}=await fixture(t)
  const batch=live('anthropic','modelo','2')
  await assert.rejects(exec(batch,(p,n)=>n===2?new Response(token,{status:429}):response(p)),/429/)
  assert.equal(calls.length,2)
  assert.equal((await index()).items.length,1)
  assert.ok(!(await readdir(folder)).some(f=>f.endsWith('.lock')||f.endsWith('.tmp')))
  const next=await exec(batch)
  assert.equal(next.calls,1)
  assert.equal((await index()).items.length,2)
})
test('Rejects invalid, partial, or unsafe responses before indexing',async t=>{
  const {exec,live,folder}=await fixture(t)
  for(const provider of ['openai','anthropic']) {
    for(const extra of [{line:sample[0].summary},{line:'Texto privado '+token},{line:'Una sola palabra '.repeat(20)},
       {line:'La historia trata de hentai y comedia.'},{line:'Visita https://example.com'},{line:'<b>La mejor historia del año.</b>'},
       {themes:['Inventado']},{themes:[]},{themes:['Magia','Magia']},{themes:globalThis.NekoTaste.themes.slice(0,5)},
       {summary:'texto original'}]) {
      await assert.rejects(exec(live(provider),p=>response(p,{...review,...extra})))
    }
    await assert.rejects(exec(live(provider),()=>Response.json({status:'incomplete',stop_reason:'refusal'})))
    await assert.rejects(exec(live(provider),()=>Response.json({message:token.repeat(3000)})))
    await assert.rejects(exec(live(provider),()=>{throw Error(token)}),e=>!e.message.includes(token))
  }
  assert.deepEqual(await readdir(folder),['entries.json'])
})
test('Preserves existing files and blocks concurrent writers',async t=>{
  const {exec,live,output,calls}=await fixture(t)
  await writeFile(output,'JSON ajeno')
  await assert.rejects(exec(live()))
  assert.equal(await readFile(output,'utf8'),'JSON ajeno')
  await writeFile(output,JSON.stringify({version:1,items:[]}))
  await writeFile(output+'.lock','')
  await assert.rejects(exec(live()))
  assert.equal(calls.length,0)
})
