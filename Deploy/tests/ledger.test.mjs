import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {Ledger} from '../ledger.mjs'
import {periods,limits,charge,model,routes,difficult} from '../costs.mjs'

const now=Date.parse('2026-12-28T08:12:30Z')/1000
const person=(actor='a',linked=true,network='test')=>({actor,linked,network})
const options={day:1250000,month:30000000,linked:40,guest:8}
const plan=routes('identify',false,{openai:true,anthropic:true}).map(o=>({...o,provider:model(o.engine).provider}))
const create=(changes={})=>{
  const db=new DatabaseSync(':memory:')
  return new Ledger({exec(sql,...args){
    if(!args.length&&sql.includes('CREATE TABLE'))return db.exec(sql)
    const records=db.prepare(sql).all(...args)
    return {toArray:()=>records}
  }},{...options,...changes})
}
test('La jornada y el mes cambian a medianoche de Colombia',()=>{
  const end=Date.parse('2027-01-01T05:00:00Z')/1000
  assert.equal(periods(end-1).month,'2026-12')
  assert.equal(periods(end-1).resetAt,end)
  assert.equal(periods(end-1).monthReset,end)
  assert.equal(periods(end).month,'2027-01')
})
test('Precios en enteros con margen, límites cerrados ante configuración inválida',()=>{
  assert.equal(charge('haiku',1000,1000),690)
  assert.equal(charge('luna',1000,1000),690)
  assert.equal(charge('mini',1000,1000),6038)
  assert.equal(limits({}).month,0)
  assert.equal(limits({MIKA_MONTH_USD_CENTS:'50000'}).month,30000000)
  assert.equal(limits({MIKA_DAY_USD_CENTS:'abc'}).day,0)
  assert.throws(()=>charge('haiku',-1,20))
})
test('Dos equipos con la misma cuenta comparten cupo, una reserva en vuelo y un único cierre',()=>{
  const l=create(),u=person()
  const g=l.reserve(u,plan,1700,now,'ticket')
  assert.equal(g.choice.engine,'haiku')
  assert.equal(l.usage(u,now).remaining,39)
  assert.equal(l.reserve(person('a',true,'other'),plan,1700,now,'race').error,'rate')
  const used={tokensIn:220,tokensOut:73}
  l.settle(g.ticket,used,false,0,now)
  l.settle(g.ticket,used,false,0,now)
  assert.equal(l.bucket('day:2026-12-28').micros,charge('haiku',220,73))
  assert.equal(l.bucket('month:2026-12').micros,l.bucket('model:2026-12:haiku').micros)
  assert.equal(l.usage(person('b'),now).remaining,40)
})
test('Una reserva sin respuesta cierra presupuesto antes de la siguiente y nunca se reembolsa por caducidad',()=>{
  const budget=charge('haiku',1700,160)
  const l=create({month:budget,day:budget})
  assert.ok(l.reserve(person(),plan,1700,now,'lost').ticket)
  assert.equal(l.reserve(person('b'),plan,1700,now,'next').error,'quota')
  assert.equal(l.reserve(person('b'),plan,1700,now+100,'next').error,'quota')
  assert.equal(l.reserve(person('b'),plan,1700,now+86400,'next').error,'quota')
  assert.ok(l.reserve(person('b'),plan,1700,periods(now).monthReset,'new').ticket)
})
test('Cambiar el identificador de invitado no reinicia el cupo de red',()=>{
  const l=create()
  for(let i=0;i<40;i++){
    const id=String(i)
    assert.ok(l.reserve(person(id,false),plan,1800,now,id).ticket)
    l.settle(id,null,false,0,now)
  }
  assert.equal(l.reserve(person('again',false),plan,1800,now,'denied').error,'quota')
  assert.ok(l.reserve(person('other',false,'second'),plan,1800,now,'other').ticket)
})
test('Una ruta caída sale temporalmente de rotación, sin liberar un consumo no confirmado',()=>{
  const l=create()
  l.reserve(person(),plan,1800,now,'a')
  l.settle('a',null,true,60,now)
  assert.equal(l.bucket('month:2026-12').micros,charge('haiku',1800,160))
  assert.equal(l.reserve(person(),plan,1800,now,'b').choice.provider,'openai')
  assert.equal(l.reserve(person('b'),plan,1800,now+61,'c').choice.provider,'anthropic')
})
test('Las preguntas complejas pueden usar mini, el gasto alto reduce calidad antes de cortar el servicio',()=>{
  const complex=difficult({task:'reason',fields:{question:'Contrasta dos hipótesis sobre el tiempo'}})
  assert.equal(complex,true)
  const choices=routes('reason',complex,{openai:true,anthropic:true}).map(o=>({...o,provider:model(o.engine).provider}))
  const l=create()
  for(let i=0;i<3;i++){
    const g=l.reserve(person('m',false),choices,1700,now,String(i))
    assert.equal(g.choice.engine,i===2?'haiku':'mini')
    l.settle(g.ticket,{tokensIn:200,tokensOut:70},false,0,now)
  }
})
test('Cada control de gasto se aplica a reservas simultáneas de redes distintas',()=>{
  const l=create({day:12000})
  const tickets=[]
  for(let i=0;i<200;i++){
    const r=l.reserve(person(String(i),true,'n'+i),plan,1800,now,String(i))
    if(r.ticket)tickets.push(r.ticket)
    assert.ok(l.bucket('day:2026-12-28').micros<=12000)
  }
  assert.equal(tickets.length,12)
  for(const k of tickets)l.settle(k,null,true,0,now)
  assert.equal(l.usage(person(),now+86400).remaining,40)
})
test('El último análisis puede cambiar de proveedor y conserva los dos cargos, con un solo cupo',()=>{
  const l=create({guest:1}),u=person('last',false)
  const first=l.reserve(u,plan,1700,now,'first')
  const next={user:u,choices:[{engine:'mini',provider:'openai',maxTokens:160}],estimate:1700,ticket:'second'}
  const second=l.settle(first.ticket,null,true,60,now,next)
  assert.equal(second.choice.engine,'mini')
  assert.equal(l.settle(first.ticket,null,true,60,now,next),undefined)
  assert.equal(l.usage(u,now).remaining,0)
  assert.equal(l.bucket('2026-12-28:g:test').requests,1)
  assert.equal(l.bucket('2026-12-28:u:last').deep,1)
  assert.equal(l.bucket('month:2026-12').micros,charge('haiku',1700,160)+charge('mini',1700,160))
  l.settle(second.ticket,{tokensIn:390,tokensOut:21},false,0,now)
  assert.equal(l.reserve(u,plan,1700,now,'third').error,'quota')
})
test('Un saldo insuficiente para la reserva mensual indica el reinicio correcto',()=>{
  const l=create({month:charge('haiku',1700,160)-1})
  const err=l.reserve(person(),plan,1700,now,'no')
  assert.equal(err.available,false)
  assert.equal(err.resetAt,periods(now).monthReset)
  assert.equal(err.retryAfter,err.resetAt-now)
  assert.equal(create({month:1}).usage(person(),now).available,false)
})
