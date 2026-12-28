import {test} from 'node:test'
import assert from 'node:assert/strict'
import {render} from './render.mjs'

const day='2026-12-27',at=day+'T17:30:00.000Z'
const base={today:day,since:null,generatedAt:at,downloads:null}
const current={requests:12,deep:2,failures:1,micros:654321,input:6400,output:812}
const mika={
  day,enabled:true,limits:{day:1200000,month:20000000,linked:13,guest:2},
  current,today:current,previous:{},inFlight:1,cooldowns:[],
  daily:[{day,...current}],
  models:[{...current,provider:'anthropic',model:'haiku-v1',micros:530865}]
}
const check={ok:true,status:405,name:'usage',samples:4,passed:3,ms:55,at}
const events={aiReason:12,aiEpisode:4,aiAnswered:14,aiCached:7,aiRate:1,aiQuota:1,aiFallback:3,
  watchAccept:116,watchInvite:90,watchPaired:40,watchExpired:3,accountCreated:12,friendApprove:2,pairDelivered:8}
const services=[{name:'mika',requests:4,ok:2,errors:1,limited:1,ms:3000,slow:0,clientErrors:0,hit:0,miss:0}]
const periods={1:{events:{},services:[]},7:{events,services},30:{events,services}}
const operations={generatedAt:at,since:at,today:day,checks:[check],mika,periods}
const page=overrides=>render({...base,operations:{...operations,...overrides}}).replaceAll('\u00a0',' ')

test('Budget separates model charges, reserves and logical responses without app participation',()=>{
  const p=page()
  for(const s of ['Aún no hay informes de la app','US$ 20,00','US$ 0,530865','US$ 0,123456','US$ 0,654321',
    'Anthropic · haiku-v1','Razonamiento avanzado este mes','Consultas válidas</dt><dd>16','Con respuesta</dt><dd>87,5 %',
    'Respuestas reutilizadas</dt><dd>50 %','Intentos con otro proveedor</dt><dd>3',
    'Límite diario por cuenta</dt><dd>13','Límite diario por invitado</dt><dd>2']){
    assert.ok(p.includes(s),s)
  }
  const cap=page({mika:{...mika,limits:{...mika.limits,month:current.micros},models:[{...mika.models[0],...current}]}})
  assert.ok(cap.includes('Tope mensual alcanzado'))
  assert.ok(!cap.includes('Reserva sin asignar'))
})

test('The server monitor distinguishes expected status codes, stale data and local restrictions',()=>{
  const probes=[{...check,ok:false,status:429,name:'AniList'},{...check,status:0,ok:false,name:'JKAnime'},
    {...check,ok:false,status:302,name:'TíoAnime'}]
  const p=page({checks:[check,{...check,name:'calendar',status:200,stale:true,ageSeconds:7200}],sources:probes})
  for(const s of ['✓ Disponible','HTTP 405','3 de 4 · 75 %','Datos antiguos','Hace 2 h','Acceso limitado',
    'Sin respuesta','Redirección','Tiempo medio</dt><dd>750 ms','Errores del servidor</dt><dd>1','Límite alcanzado</dt><dd>1']){
    assert.ok(p.includes(s),s)
  }
  const noHistory=page({checks:[],periods:null,mika:null,sources:probes})
  assert.ok(noHistory.includes('Monitor histórico no disponible')&&noHistory.includes('JKAnime'))
  assert.ok(!noHistory.includes('Intentos en curso'))
  const noApp=render({operations,unavailable:true,downloads:null})
  assert.ok(noApp.includes('Datos de actividad de la app no disponibles')&&noApp.includes('Consumo de modelos'))
  assert.ok(!noApp.includes('Aún no hay informes de la app'))
})

test('Invitations and decisions are independent dated counts, including prior-period acceptances',()=>{
  const p=page({mika:null})
  for(const s of ['Enviadas</dt><dd>90','Aceptadas</dt><dd>116','Con invitados</dt><dd>40','Datos entregados</dt><dd>8',
    'invitación anterior','Aún no hay actividad social','Medición desde el','Presupuesto y consumo de IA no disponibles']){
    assert.ok(p.includes(s),s)
  }
  assert.ok(!p.includes('128,9 %'))
})

test('External labels cannot add network or script content to the local dashboard',()=>{
  const bad='</script><img src="https://invalid.example/steal">'
  const p=page({sources:[{...check,name:bad}],checks:[{...check,name:bad}],mika:{
    ...mika,models:[{...current,provider:bad,model:bad}],token:'token-monitor-test'}
  })
  assert.ok(!/invalid\.example|token-monitor-test|NaN|Infinity|>undefined/.test(p))
  assert.ok(p.match(/(?:src|href)="[^"]+"/g).every(value=>/="(?:#|data:)/.test(value)))
})

test('Community stock is independent of filtered activity, delayed feeds give an operator action',()=>{
  const html=page({community:{households:4,profiles:9,friends:3,pending:2,invitations:1},
    checks:[{...check,name:'trends',status:200,stale:true,ageSeconds:7654}]})
  assert.ok(html.includes('Cuentas con perfil social</dt><dd>4'))
  assert.ok(html.includes('Solicitudes pendientes</dt><dd>2'))
  assert.ok(html.includes('actions/workflows/bulletins.yml'))
  assert.ok(!page({}).includes('actions/workflows/bulletins.yml'))
})
