import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {render} from './render.mjs'

const base={
  generatedAt:'2026-09-10T03:42:00Z',zone:'America/Bogota',today:'2026-09-09',since:null,
  downloads:[{version:'10.9.1',date:'2026-09-08',mac:23,iphone:8,updates:12}]
}
const counts={active:3,reporting:4,fresh:1,installs:2,plays:6,activeSeconds:3900,
  sessions:5,startupMs:1500,startupSamples:2}
const observed={
  ...base,since:'2026-07-03',periods:{1:counts,7:counts,30:counts,90:counts},
  previous:{1:counts,7:counts,30:counts},daily:[{day:base.today,...counts}],
  platforms:[{platform:'mac',...counts}],versions:[{platform:'mac',version:'10.9.1',...counts}],
  retention:[{days:1,eligible:3,returned:2},{days:7,eligible:1,returned:0},{days:30,eligible:0,returned:0}],
  dormant:{atRisk:1,lapsed:4,reactivated:1}
}

test('GitHub files, updates and voluntary app devices stay separate',()=>{
  const page=render(base)
  assert.ok(page.includes('Aún no hay informes'))
  assert.ok(page.includes('<dd>23</dd>')&&page.includes('<dd>8</dd>'))
  assert.ok(page.includes('12 descargas de ZIP'))
  assert.ok(!page.includes('class="kpis"'))
  const withoutGitHub=render({...observed,downloads:null})
  assert.ok(withoutGitHub.includes('Recuento no disponible'))
  assert.ok(withoutGitHub.includes('Dispositivos activos</dt><dd>3</dd>'))
  assert.ok(!withoutGitHub.includes('descargas de ZIP'))
})

test('Cohorts, dates and timing distinguish missing denominators from measured zeros',()=>{
  const page=render(observed)
  for(const v of ['66,7 %','<b>0 %</b>','Sin grupo medible','1 h 5 min','0,8 s','9 de sept','Hoy sigue en curso']){
    assert.ok(page.includes(v),v)
  }
  assert.ok(page.includes('Antes <b>3</b>'))
  const first=render({...observed,since:base.today})
  assert.ok(!first.includes('Antes <b>'))
  assert.throws(()=>render({...observed,today:'2026-02-30'}),/Invalid report dates/)
})

test('No remote loading or report data in executable blocks',()=>{
  const injected='</script><img src="https://invalid.example" onerror="attack()">'
  const page=render({...observed,token:'should-not-be-published',versions:[{...counts,version:injected}],
    downloads:[{version:injected,date:injected,mac:injected,iphone:injected}]})
  assert.ok(!/should-not-be-published|attack\(|invalid\.example|unsafe-inline|NaN|Infinity/.test(page))
  assert.ok(page.includes("default-src 'none'"))
  assert.ok(page.match(/(?:src|href)="[^"]+"/g).every(value=>/="(?:#|data:)/.test(value)))
  for(const tag of ['style','script']){
    const src=page.split('<'+tag+'>')[1].split('</'+tag+'>')[0]
    assert.equal(page.split('<'+tag+'>').length,2)
    assert.ok(page.includes(tag+"-src 'sha256-"+createHash('sha256').update(src).digest('base64')+"'"))
  }
})
