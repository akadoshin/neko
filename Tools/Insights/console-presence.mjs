import {num,table} from './parts.mjs'

const slotSize=10*60*1000
const windowSlots=144
const clock=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const date=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',day:'numeric',month:'short'})
const counts=row=>Number.isSafeInteger(row?.active)&&Number.isSafeInteger(row?.playing)&&row.playing>=0&&row.playing<=row.active
const timestamp=row=>Date.parse(row?.at)

// Buckets are UTC aligned and hold two independent maxima. Never replace a
// missing interval with a synthetic zero or fill it using the current count.
function series(presence,at){
  const last=Math.floor(at/slotSize)
  const slots=new Map()
  if(Array.isArray(presence.history)){
    for(const row of presence.history){
      const slot=Math.floor(timestamp(row)/slotSize)
      if(!counts(row)||!(slot>last-windowSlots&&slot<=last))continue
      const prior=slots.get(slot)
      slots.set(slot,{when:slot*slotSize,x:slot-last+windowSlots-1,
        active:Math.max(row.active,prior?.active??0),playing:Math.max(row.playing,prior?.playing??0)})
    }
  }
  return [...slots.values()].sort((a,b)=>a.x-b.x)
}

function peaks(points,at){
  if(!points.length)return '<p class="empty-series">Los picos de actividad aparecerán cuando llegue la primera muestra.</p>'
  const start=(Math.floor(at/slotSize)+1-windowSlots)*slotSize
  const high=Math.max(...points.map(row=>row.active))
  const video=Math.max(...points.map(row=>row.playing))
  const label=`Picos de las últimas 24 h. ${num(high)} sesiones activas y ${num(video)} en reproducción. ${points.length} de ${windowSlots} intervalos con datos.`
  // Separate baselines keep both series legible when every session is playing.
  const path=(key,base)=>points.map(row=>{
    const height=high?Math.round(row[key]*24/high):0
    return 'M'+(row.x*4+2)+' '+base+'v-'+(height+2)
  }).join('')
  return `<figure class="peaks">
    <figcaption><b>Picos de las últimas 24 h</b><span>Intervalos de 10 min</span></figcaption>
    <svg viewBox="0 0 576 63" role="img" preserveAspectRatio="none" aria-label="${label}">
      <path d="M0 28H576M0 62H576" stroke="var(--line)"/>
      <path d="${path('active',28)}" stroke="var(--mint)" stroke-width="3"/>
      <path d="${path('playing',62)}" stroke="var(--hot)" stroke-width="3"/>
    </svg>
    <div class="time-axis" aria-hidden="true"><span>${date.format(start)} · ${clock.format(start)}</span>
      <span>${clock.format(start+12*60*60*1000)}</span><span>${clock.format(at)}</span>
    </div>
  </figure>`
}

export function presencePanel(presence){
  const at=timestamp(presence)
  const measured=counts(presence)&&Number.isFinite(at)
  const view=(label,key)=>{
    const v=measured?num(presence[key]):'—'
    const high=points.length?Math.max(...points.map(r=>r[key])):null
    const peak=high!==null&&high>=presence[key]?'<small>Pico '+num(high)+'</small>':''
    return `<div><dt>${label}</dt><dd>${v}${peak}</dd></div>`
  }
  const points=measured?series(presence,at):[]
  const seconds=Number.isSafeInteger(presence?.windowSeconds)&&presence.windowSeconds>0?presence.windowSeconds:90
  const note=measured?`Lectura de las ${clock.format(at)} · Últimos ${seconds} s.`:'Lectura en directo no disponible.'
  const intervals=points.length?`<details>
      <summary>Ver picos por intervalo · ${points.length} de ${windowSlots}</summary>
      <p class="note">Se muestra el máximo de cada columna por separado. Los dos picos pueden ocurrir en momentos distintos. Los espacios vacíos indican intervalos sin muestras.</p>
      ${table('Máximos por intervalo',['Desde · Colombia','Activas','En reproducción'],
        points.slice().reverse().map(row=>[date.format(row.when)+' · '+clock.format(row.when),num(row.active),num(row.playing)]))}
    </details>`:''
  return `<section id="presencia" aria-label="Actividad simultánea">
    <div class="simultaneous">
      <div>
        <dl>${view('Sesiones activas','active')}${view('En reproducción','playing')}</dl>
        <p class="note">${note}</p>
      </div>
      ${measured?peaks(points,at):'<p class="empty-series">Actualiza las cifras para volver a consultar la actividad.</p>'}
    </div>
    <p class="note">Solo se incluyen sesiones de Neko 10.19.0 o posterior con el recuento en vivo activado. Las sesiones activas incluyen las que reproducen vídeo. Una persona puede tener varias sesiones.</p>
    ${intervals}
  </section>`
}
