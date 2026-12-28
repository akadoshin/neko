import {back,duration,iso,num,pct} from './parts.mjs'

const probeNames={api:'API de Neko',calendar:'Calendario',trends:'Tendencias',catalog:'Catálogo',
  web:'Sitio web',updates:'Actualizaciones',usage:'Estadísticas'}
const name=row=>Object.hasOwn(probeNames,row.name)?probeNames[row.name]:'Otro servicio'
const money=new Intl.NumberFormat('es-CO',{minimumFractionDigits:2,maximumFractionDigits:2})
const usd=value=>'US$ '+money.format(value/1e6)
const second=1000,minute=60*second
const counter=v=>Number.isSafeInteger(v)&&v>=0

// Use the same Bogotá day as the ledger. Do not extrapolate from today's
// partial spend, one expensive query, missing days or an earlier policy cap.
function estimate(mika){
  const today=iso(mika.day)
  if(!today||mika.month!==today.slice(0,7)||!Array.isArray(mika.daily))return
  const [year,month,day]=today.split('-').map(Number)
  const remainingDays=new Date(Date.UTC(year,month,0)).getUTCDate()-day
  if(day<6||remainingDays<2)return
  const closed=new Map(mika.daily.map(r=>[r.day,r.micros]))
  const samples=Array.from({length:Math.min(7,day-1)},(_,i)=>closed.get(back(today,i+1)))
  if(!samples.every(counter))return
  const median=samples.sort((a,b)=>a-b)[Math.floor((samples.length-1)/2)]
  const rate=Math.min(median,mika.limits.day)
  const remaining=mika.limits.month-mika.current.micros
  if(!rate||rate*remainingDays<remaining*1.15||remaining/rate>remainingDays-1)return
  return `Con un ritmo de ${usd(rate)} al día, el saldo de ${usd(remaining)} duraría unos ${num(remaining/rate)} días. Estimación basada en la mediana de los últimos ${samples.length} días completos y el límite diario.`
}

function budget(mika){
  if(!mika?.enabled||mika.controls?.pauseUntil>0)return
  const {limits,current,today}=mika
  if(![current?.micros,today?.micros,limits?.month,limits?.day].every(counter)||!limits.month||!limits.day)return
  const caps=[['mensual',current.micros,limits.month],['diario',today.micros,limits.day]]
  const issues=caps.filter(([,used,limit])=>used>=limit*.9)
  if(issues.length){
    const exhausted=issues.some(([,used,limit])=>used>=limit)
    const title=exhausted?'Mika alcanzó el límite '+issues.find(([,used,limit])=>used>=limit)[0]:'Mika se acerca al límite'
    const detail=issues.map(([period,used,limit])=>
      `Consumo ${period} de ${usd(used)} sobre ${usd(limit)} (${pct(used,limit)}).`).join(' ')
    return {key:exhausted?'exhausted':'budget',title,detail,section:'mika'}
  }
  const detail=estimate(mika)
  if(detail)return {key:'forecast',title:'El presupuesto de Mika podría agotarse antes de fin de mes',detail,section:'mika'}
}

function traffic(period){
  if(!Array.isArray(period?.services))return
  const services=period.services.filter(s=>counter(s.requests)&&counter(s.errors)&&s.errors<=s.requests)
  const sum=key=>services.reduce((total,row)=>total+row[key],0)
  const requests=sum('requests'),errors=sum('errors')
  // Separate one-off failures and client rate limits from systemic 5xx errors.
  if(requests<20||errors<5||errors<requests*.05)return
  return {key:'errors',title:'Errores de la API hoy',detail:`${num(errors)} de ${num(requests)} solicitudes terminaron con errores 5xx (${pct(errors,requests)}).`,section:'servicios'}
}

export function signals(report){
  const ops=report.operations
  const checks=Array.isArray(ops?.checks)?ops.checks:[]
  const now=Date.parse(ops?.generatedAt)
  const warnings=[]
  if(!checks.length||!Number.isFinite(now)){
    warnings.push({key:'monitor',title:'Faltan las pruebas de los servicios',detail:'Ejecuta una comprobación para conocer su estado.',task:'checks'})
  }
  // A delayed monitor is not evidence that a service or its feed is down.
  const late=[],failed=[],stale=[]
  for(const row of Number.isFinite(now)?checks:[]){
    const age=now-Date.parse(row.at)
    if(!Number.isFinite(age)||age< -minute||age>=25*minute)late.push(row)
    else if(['calendar','trends'].includes(row.name)&&(row.stale||!row.ok))stale.push(row)
    else if(!row.ok)failed.push(row)
  }
  const labels=rows=>rows.map(name).join(', ')
  if(failed.length||late.length){
    const details=[]
    if(failed.length)details.push('Última prueba fallida en '+labels(failed)+'.')
    if(late.length){
      const ages=late.map(row=>now-Date.parse(row.at))
      const stamp=ages.every(v=>Number.isFinite(v)&&v>0)?'hace '+duration(Math.floor(Math.min(...ages)/second))+' o más':'sin fecha válida'
      details.push(`Última prueba ${stamp} en ${labels(late)}.`)
    }
    warnings.push({key:failed.length?'service':'monitor',title:failed.length?'Servicios por revisar':'Monitor sin actualizar',detail:details.join(' '),task:'checks'})
  }
  const api=traffic(ops?.periods?.[1])
  if(api)warnings.push(api)
  const mika=budget(ops?.mika)
  if(mika)warnings.push(mika)
  return {stale,warnings}
}
