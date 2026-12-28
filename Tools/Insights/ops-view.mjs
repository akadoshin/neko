import {action,mikaControl} from './console-view.mjs'
import {icon,n,num,pct,iso,day,back,duration,stamp,text,list,plots,table,switcher} from './parts.mjs'

const moneyFormatter=new Intl.NumberFormat('es-CO',{minimumFractionDigits:2,maximumFractionDigits:6})
const usd=micros=>'US$ '+moneyFormatter.format(n(micros)/1e6)
const when=isoTime=>Number.isFinite(Date.parse(isoTime))?stamp.format(new Date(isoTime)):'—'
const shortFormatter=new Intl.NumberFormat('es-CO',{minimumFractionDigits:2,maximumFractionDigits:3})
const shortUSD=micros=>micros>0&&micros<1000?'&lt; US$ 0,001':'US$ '+shortFormatter.format(n(micros)/1e6)
const time=ms=>ms<1000?num(ms)+' ms':num(ms/1000)+' s'
const sum=(rows,key)=>rows.reduce((total,row)=>total+n(row[key]),0)
const entry=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`
const marker=(ok,label)=>`<span class="signal ${ok?'good':'warn'}">${ok?'✓':'!'} ${label}</span>`
const details=(title,content)=>`<details><summary>${title}</summary>${content}</details>`
const metrics=(items)=>`<dl class="rollup">${items.map(([label,value])=>entry(label,value)).join('')}</dl>`
const block=(title,data,labels)=>`<div><h3>${title}</h3>${list(Object.entries(labels).map(([key,name])=>[name,num(data[key])]))}</div>`
const title=(id,label,img)=>`<h2 id="${id}-title"><img src="${img}" width="48" height="48" alt="">${label}</h2>`
const windowPicker=(ops,key,name,render)=>{
  const options=[[1,'Hoy'],[7,'7 días'],[30,'30 días']]
  const values=options.map(([d,label])=>[key+d,label])
  return `<div class="panel counts">
    <div class="row"><h3>${name}</h3>${switcher(values,'Periodo de '+name.toLowerCase(),key+7)}</div>
    ${options.map(([d])=>{
      const from=back(ops.today,d-1)
      const range=d===1?day(ops.today):day(from)+' – '+day(ops.today)
      const start=Date.parse(ops.since)>Date.parse(from+'T00:00:00-05:00')
      return `<div data-view="${key+d}" ${d===7?'':'hidden'}>
        <p class="range">${range} · ${start?'Medición desde el '+when(ops.since):'Hoy sigue en curso.'}</p>
        ${render(ops.periods[d])}
      </div>`
    }).join('')}
  </div>`
}

function allocation(label,amount,limit){
  const used=limit?pct(amount,limit):'Sin cupo'
  const warning=amount>=limit*.8
  return `<div class="allocation">
    <div class="row"><b>${label}</b><strong class="${warning?'warn':'good'}">${used}</strong></div>
    <p><b>${shortUSD(amount)}</b> de ${shortUSD(limit)}</p>
    <svg width="100%" height="10" aria-hidden="true"><rect width="100%" height="10" fill="var(--line)"/><rect width="${limit?Math.min(100,100*n(amount)/limit):0}%" height="10" fill="var(--${warning?'hot':'mint'})"/></svg>
  </div>`
}

function billing(m,live){
  if(!m)return '<p class="notice">Presupuesto y consumo de IA no disponibles. '+(live?'Intenta actualizar las cifras.':'Vuelve a generar el informe.')+'</p>'
  const {today,current,limits,previous,daily,models}=m
  const modelTotal=sum(models,'micros')
  const reserve=n(current.micros-modelTotal)
  const format=(row,key)=>key==='micros'?usd(row[key]):num(row[key])
  const series=[['requests','Intentos'],['micros','Consumo'],['failures','Fallos']]
  const providers={anthropic:'Anthropic',openai:'OpenAI'}
  const cash=m.current.micros>=m.limits.month?'Tope mensual alcanzado':today.micros>=limits.day?'Tope diario alcanzado':null
  const hold=n(m.controls?.pauseUntil)*1000>Date.now()
  const provider=v=>Object.hasOwn(providers,v)?providers[v]:'Otro'
  const modelName=m=>typeof m==='string'&&/^[\w.:-]{1,70}$/.test(m)?text(m):'Otro'
  const days=daily.filter(r=>iso(r.day))
  const observed=days.some(r=>r.requests||r.micros)
  const cells=stats=>['requests','failures','input','output','micros'].map(k=>format(stats,k))
  const headers=['Intentos','Fallos','Tokens de entrada','Tokens de salida','Consumo']
  const pause=(m.cooldowns||[]).map(c=>`${provider(c.provider)} en pausa hasta el ${when(new Date(c.until*1000))}`)
  return `
    <div class="billing">
      <div>
        <div class="row"><h3>Presupuesto de IA</h3>${marker(!hold&&m.enabled&&!cash,hold?'En pausa':m.enabled?cash||'Habilitada':'Desactivada')}</div>
        ${allocation('Mes en curso',current.micros,limits.month)}
        ${allocation('Hoy',today.micros,limits.day)}
        <p class="note">Quedan <strong>${shortUSD(limits.month-current.micros)}</strong> este mes. El cálculo incluye un margen del 15 % y las reservas pendientes. La factura del proveedor puede variar.</p>
        ${live?mikaControl(m):''}
        ${pause.length?'<p class="warn">'+pause.join(' ')+'</p>':''}
      </div>
      <div class="panel history">
        <div class="row"><h3>Últimos 30 días</h3>${observed?switcher(series,'Cuenta diaria de IA',series[0][0]):''}</div>
        ${observed?plots(series,days,'',format):'<p class="dim">Todavía no hay consumo registrado en el presupuesto de IA.</p>'}
      </div>
    </div>
    <div class="billing-summary">
      <h3>Uso mensual</h3>
      ${metrics([['Intentos',num(current.requests)],['Fallos',num(current.failures)],['Tokens de entrada',num(current.input)],['Tokens de salida',num(current.output)]])}
    </div>
    ${reserve?`<p class="note">Consumo de modelos <strong>${usd(modelTotal)}</strong> · Reserva sin asignar a un modelo <strong>${usd(reserve)}</strong></p>`:''}
    ${details('Modelos, tokens y consumo diario',`
      <p class="dim">Cada llamada a un proveedor cuenta como un intento, incluso cuando Mika cambia de modelo para responder a la misma pregunta. Las respuestas reutilizadas no requieren una llamada nueva.</p>
      ${table('Consumo por modelo',['Modelo y periodo',...headers],[
        ...models.map(r=>[provider(r.provider)+' · '+modelName(r.model),...cells(r)]),
        ...(reserve?[['Reserva sin asignar','—','—','—','—',usd(reserve)]]:[]),
        ['Mes en curso',...cells(current)],['Mes anterior',...cells(previous)]
      ])}
      <p class="note">Los modelos corresponden al mes en curso. El total puede incluir una reserva adicional para pruebas. Los tokens solo incluyen recuentos que devolvieron los proveedores. Los intentos sin medición conservan la reserva completa. Un periodo anterior al registro puede aparecer en cero.</p>
      ${list([['Intentos en curso',num(m.inFlight)],['Razonamiento avanzado este mes',num(current.deep)],['Límite diario por cuenta',num(limits.linked)],['Límite diario por invitado',num(limits.guest)]])}
      ${observed?table('Presupuesto diario',['Día',...headers],days.slice().reverse().map(r=>[day(r.day),...cells(r)])):''}
    `)}
  `
}

function mika({events:e}){
  const tasks={aiReason:'Preguntas y análisis',aiIdentify:'Identificar títulos',aiEditorial:'Análisis de fichas',aiEpisode:'Episodios'}
  const requests=Object.keys(tasks).reduce((a,k)=>a+n(e[k]),0)
  if(!requests&&!e.aiFallback)return '<p class="quiet">Aún no hay consultas válidas en este periodo. El presupuesto puede incluir llamadas anteriores al inicio de esta medición.</p>'
  const counted=n(e.aiAnswered)+n(e.aiUnsupported)+n(e.aiQuota)+n(e.aiRate)+n(e.aiUnavailable)+n(e.aiInvalid)
  return `${metrics([['Consultas válidas',num(requests)],['Respuestas',num(e.aiAnswered)],['Con respuesta',pct(e.aiAnswered,counted)],['Respuestas reutilizadas',pct(e.aiCached,e.aiAnswered)]])}
    ${details('Tareas, caché y consultas sin respuesta',`
      <div class="stats">
        ${block('Tareas',e,tasks)}
        ${block('Resultados',e,{aiAnswered:'Respondidas',aiCached:'Reutilizadas',aiFallback:'Intentos con otro proveedor'})}
        ${block('Sin respuesta',e,{aiQuota:'Cuota agotada',aiRate:'Límite de frecuencia',aiUnavailable:'Servicio no disponible',aiUnsupported:'Fuera de alcance',aiInvalid:'Solicitud inválida'})}
      </div>
      <p class="note">La tasa de respuesta usa las consultas con resultado. La reutilización incluye las respuestas entregadas desde la caché o compartidas por solicitudes idénticas en curso. Solo se mide la IA del servidor. El resultado técnico no indica si la respuesta fue útil.</p>`)}
  `
}

const names={
  api:'API de Neko',catalog:'Catálogo',calendar:'Calendario',trends:'Tendencias',web:'Sitio web',usage:'Estadísticas',
  updates:'Actualizaciones',mika:'Mika',account:'Cuentas',social:'Social',invite:'Invitaciones',duo:'Dúo',
  friend:'Enlaces de amistad',pair:'Vinculación',allowance:'Cuotas de IA'
}
const label=key=>Object.hasOwn(names,key)?names[key]:'Otro servicio'
const source=v=>typeof v==='string'&&/^[\p{L}\p{N} ._()·-]{1,56}$/u.test(v)?text(v):'Otro origen'
const result=r=>r.status===0?'Sin respuesta':r.ok?r.stale?'Datos antiguos':'Disponible':
  r.status>=300&&r.status<400?'Redirección':[403,429].includes(r.status)?'Acceso limitado':'Revisar'
const indicator=r=>marker(r.ok&&!r.stale,result(r))
const code=r=>r.status?'HTTP '+num(r.status):'—'
function mobileReadings(rows,external,stat=()=>[],extra=()=>''){
  return `<ul class="readings">${rows.map(r=>`<li>
    <div class="row"><b>${external?source(r.name):label(r.name)}</b>${indicator(r)}</div>
    <p>${[code(r),time(r.ms),...stat(r)].filter(part=>part&&part!=='—').join(' · ')}</p>${extra(r)}
  </li>`).join('')}</ul>`
}
function observedChecks(checks,live){
  const update=r=>live&&['calendar','trends'].includes(r.name)?
    `<button class="inline-check" data-task="${r.name}" aria-label="Actualizar ${label(r.name)}" title="Actualizar ${label(r.name)}">${icon('sync')}</button>`:''
  if(!checks?.length)return '<p class="quiet">Sin comprobaciones automáticas disponibles.</p>'
  const observations=r=>r.editions?num(r.editions)+' ediciones':Number.isFinite(r.ageSeconds)?'Hace '+duration(r.ageSeconds):'—'
  const healthy=r=>r.healthy??(r.stale?null:r.passed)
  return `${table('Estado del servidor',['Servicio','Última prueba','Respuesta','Demora','Pruebas correctas · 24 h','Contenido'],
    checks.map(r=>[label(r.name),indicator(r),code(r),time(r.ms),
      r.samples&&healthy(r)!=null?num(healthy(r))+' de '+num(r.samples)+' · '+pct(healthy(r),r.samples):'—',observations(r)+update(r)]))}
    ${mobileReadings(checks,false,r=>[r.samples&&healthy(r)!=null?num(healthy(r))+' de '+num(r.samples)+' en 24 h':'',!update(r)&&observations(r)],
      r=>update(r)?`<div class="reading-action">${observations(r)}${update(r)}</div>`:'')}
    <p class="note">Última prueba del ${when(checks[0].at)} · Cuenta la última prueba de cada intervalo de 10 minutos. Una respuesta HTTP 200 con datos de dos horas o más cuenta como fallo. En Estadísticas se espera HTTP 405 porque solo admite envíos.</p>
    ${checks.some(r=>['trends','calendar'].includes(r.name)&&(r.stale||!r.ok))?
      '<p class="note">Si pasan dos horas sin datos nuevos, revisa <a target="_blank" rel="noopener noreferrer" href="https://github.com/akadoshin/neko/actions/workflows/bulletins.yml">las actualizaciones del calendario y las tendencias en GitHub</a>.</p>':''}`
}

function incidents(rows){
  if(!rows?.length)return ''
  return details('Incidencias recientes · '+num(rows.length),table('Incidencias de las últimas 24 horas',
    ['Servicio','Detección','Motivo','Última lectura','Estado'],rows.slice(0,60).map(row=>[
      label(row.name),when(row.at),row.stale?'Datos antiguos':code(row),when(row.last),
      marker(row.recovered,row.recovered?'Resuelta':'En curso')]))+
    '<p class="note">Hasta 60 incidencias abiertas o resueltas en las últimas 24 h. Las horas corresponden a las comprobaciones de Neko.</p>')
}

function testGroup(rows,external){
  if(!rows?.length)return ''
  const good=rows.filter(r=>r.ok).length
  const title=external?'Fuentes externas':'Conexión a Neko'
  return `<div>
    <h3>${title}</h3>
    ${table(title,['Destino','Estado','Código','Demora'],rows.map(r=>[external?source(r.name):label(r.name),indicator(r),code(r),time(r.ms)]))}
    ${mobileReadings(rows,external)}
    <p class="note">${num(good)} de ${num(rows.length)} con respuesta prevista · ${when(rows[0].at)}</p>
  </div>`
}
function localChecks(ops,live){
  const probes=[...ops.live||[],...ops.sources||[]]
  if(!probes.length)return ''
  const failures=probes.filter(r=>!r.ok)
  const note=failures.length?marker(false,num(failures.length)+' por revisar'):marker(true,'Sin alertas')
  return `<details${failures.length?' open':''}>
    <summary>${live?'Pruebas desde el servidor':'Pruebas desde este Mac'} ${note}</summary>
    <p class="dim">${live?'Las pruebas indican el tiempo de respuesta de cada dominio desde el servidor.':'Se verificó cada destino al generar esta copia, sin seguir redirecciones.'} Un bloqueo o un límite de solicitudes puede afectar solo al origen de la prueba. Una respuesta correcta no garantiza la reproducción de un episodio.</p>
    <div class="probes">${testGroup(ops.live,false)}${testGroup(ops.sources,true)}</div>
  </details>`
}
function traffic({services}){
  if(!services)return '<p class="quiet">Datos de tráfico no disponibles.</p>'
  const rows=services.filter(r=>r.requests>0).sort((a,b)=>b.errors-a.errors||b.requests-a.requests)
  if(!rows.length)return '<p class="quiet">Aún no hay solicitudes registradas en este periodo.</p>'
  const total=k=>sum(rows,k)
  return `${metrics([['Solicitudes',num(total('requests'))],['Errores del servidor',num(total('errors'))],['Límite alcanzado',num(total('limited'))],['Tiempo medio',time(total('ms')/total('requests'))]])}
    ${details('Tráfico y tiempos por servicio',`
      ${table('Solicitudes por servicio',['Servicio','Total','Correctas','Otros 4xx','429','5xx','Lentas','Media','Caché'],rows.map(r=>[
        label(r.name),num(r.requests),num(r.ok),num(r.clientErrors),num(r.limited),num(r.errors),num(r.slow),
        time(r.ms/r.requests),pct(r.hit,n(r.hit)+n(r.miss))]))}
      <p class="note">Las conexiones abiertas y las respuestas 304 cuentan como correctas. El código 429 indica un límite alcanzado. Una respuesta es lenta si tarda más de 2 s, o más de 10 s en Mika. La caché se calcula solo cuando se conoce el resultado. El guion indica que no hay muestras.</p>`)}
  `
}

function social({events:e}){
  const names={
    rooms:{watchGroup:'A distancia',watchSofa:'En el sofá',watchPaired:'Con invitados',watchNext:'Cambios de episodio',watchReaction:'Reacciones'},
    invited:{watchInvite:'Enviadas',watchAccept:'Aceptadas',watchDecline:'Rechazadas',watchExpired:'Caducadas'},
    friends:{friendLink:'Enlaces creados',friendRequest:'Solicitudes',friendApprove:'Aceptadas',friendDecline:'Rechazadas',friendWithdraw:'Retiradas',friendExpired:'Caducadas'},
    lists:{sharedAdd:'Añadidos a listas',sharedMatch:'Coincidencias de votos',sharedSend:'Envíos',sharedPlan:'Planes creados'},
    direct:{directInvite:'Enviadas',directAccept:'Aceptadas',directDecline:'Rechazadas',directExpired:'Caducadas'},
    home:{householdInvite:'Enviadas',householdExpired:'Caducadas'},
    duo:{duoWaiting:'Se abrió la sala',duoPaired:'Conectadas',duoExpired:'Caducadas'},
    accounts:{accountCreated:'Creadas',accountDeleted:'Eliminadas'},
    pair:{pairStarted:'Iniciadas',pairJoined:'Con segundo dispositivo',pairApproved:'Aprobadas',pairDelivered:'Datos entregados',pairExpired:'Caducadas'}
  }
  const any=Object.values(names).some(group=>Object.keys(group).some(key=>e[key]))
  const group=(title,k)=>block(title,e,names[k])
  const footer='<p class="note">Cada invitación se cuenta por destinatario. Una respuesta puede corresponder a una invitación anterior al periodo. Las caducidades se cuentan cuando se procesan. Una sala con invitados indica que al menos uno se unió.</p>'
  const main=`<div class="stats">
    ${group('Invitaciones a salas','invited')}${group('Salas de Ver juntos','rooms')}${group('Amistades','friends')}
  </div>${footer}`
  return `${any?main:'<p class="quiet">Aún no hay actividad social registrada en este periodo.</p>'+details('Invitaciones, salas y amistades',main)}
    ${details('Listas, invitaciones directas y Dúo',`<div class="stats">${group('Listas y planes','lists')}${group('Invitaciones directas','direct')}${group('Conexiones de Dúo','duo')}</div>`)}
    ${details('Cuentas y dispositivos',`<div class="stats">${group('Cuentas','accounts')}${group('Vinculaciones','pair')}${group('Invitaciones del hogar','home')}</div>`)}
  `
}

function population(c){
  if(!c)return ''
  const count=value=>Number.isSafeInteger(value)?num(value):'—'
  const live='liveRooms' in c?`<h3>Ver juntos · última lectura</h3>
    ${metrics([['Salas conectadas',count(c.liveRooms)],['Perfiles en sala',count(c.liveMembers)],
      ['Invitaciones a sala pendientes',count(c.roomInvites)],['Invitaciones directas pendientes',count(c.invitations)]])}
    <p class="note">Se cuentan las salas con al menos dos perfiles conectados en los últimos 8 s, incluidos los acompañantes en el sofá. Una conexión no confirma que el vídeo se esté reproduciendo. Las invitaciones a salas caducan a los 10 min.</p>
    <h3>Directorio social</h3>`:''
  return live+metrics([['Cuentas con perfil social',num(c.households)],['Perfiles sociales',num(c.profiles)],
    ['Amistades entre cuentas',num(c.friends)],['Solicitudes pendientes',num(c.pending)]])+
    '<p class="note">'+(live?'':'Invitaciones directas pendientes · '+num(c.invitations)+'. ')+
    'Estos totales corresponden al último informe del directorio social. Pueden incluir perfiles inactivos.</p>'
}

export function operations(ops,asset,live=false){
  if(!ops)return ''
  const available=!!ops.periods&&iso(ops.today)
  const windows=(key,name,format)=>available?windowPicker(ops,key,name,format):''
  const failed=(ops.checks||[]).filter(r=>!r.ok||r.stale)
  const failedNames=failed.map(r=>label(r.name)).join(', ')
  const stale='<p class="notice">Monitor histórico no disponible. '+(live?'Intenta actualizar las cifras.':'Vuelve a generar el informe.')+'</p>'
  return `<section class="ops" id="mika" aria-labelledby="mika-title">
    <div class="row">${title('mika','Mika y la IA',asset('project-mika.svg'))}
      ${available?'<span class="range">Datos del servidor · '+when(ops.generatedAt)+'</span>':''}
    </div>
    ${failed.length&&!live?'<a class="alert" href="#servicios">'+marker(false,'Revisar')+' '+failedNames+' →</a>':''}
    ${available?billing(ops.mika,live):stale}
    ${windows('ia','Consultas al servidor',mika)}
  </section>
  <section class="ops" id="servicios" aria-labelledby="servicios-title">
    <div class="row">
      ${title('servicios','Servicios',asset('project-mochi.svg'))}
      ${ops.checks?.length?marker(!failed.length,failed.length?num(failed.length)+' por revisar':'Pruebas correctas'):''}
    </div>
    ${live?`<div class="tools checks">
      ${action('checks','Comprobar servicios','radar')}
      ${action('both','Renovar calendario y tendencias','sync')}
      ${action('sources','Probar fuentes externas','bolt')}
    </div>`:''}
    ${observedChecks(ops.checks,live)}
    ${incidents(ops.incidents)}
    ${localChecks(ops,live)}
    ${windows('api','Tráfico de la API',traffic)}
  </section>
  <section class="ops" id="social" aria-labelledby="social-title">
    ${title('social','Comunidad',asset('duo-hug.svg'))}
    ${live?`<div class="tools checks">${action('community','Revisar invitaciones','sync')}</div>
    <p class="note">Comprueba las solicitudes y reactiva la limpieza de las vencidas si hace falta. Las invitaciones vigentes se mantienen.</p>`:''}
    ${available?population(ops.community):''}
    ${available?windows('social','Invitaciones y actividad',social):'<p class="quiet">Datos históricos de invitaciones no disponibles.</p>'}
  </section>`
}
