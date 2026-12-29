import {n,num,iso,day,stamp,pct,list,section,icon,table,switcher,plots,duration,device,version,dots,back} from './parts.mjs'
import {operations} from './ops-view.mjs'

import {consoleHeader,consoleTools,consoleDialogs,action} from './console-view.mjs'

function heading(report,asset,live){
  return `<header><div class="wrap">
  <img src="${asset('lockup.svg')}" alt="Neko" width="110" height="34">
  <nav aria-label="Secciones">${report.operations?'<a href="#mika">Mika</a><a href="#servicios">Servicios</a><a href="#social">Social</a>':''}<a href="#actividad">App</a><a href="#descargas">Descargas</a></nav>
  <button id="print" hidden type="button" aria-label="Imprimir informe">${icon('print')}<span>Imprimir</span></button>
  ${live?consoleHeader():''}
  </div></header>`
}
function banner(report,asset,live){
  const count=field=>report.downloads?.reduce((sum,d)=>sum+n(d[field]),0)
  return `<div class="hero" role="region" aria-label="Resumen"><div class="wrap">
    <div class="intro">
      <p class="label">${icon('lock')} ${live?'Panel privado':'Informe privado'}</p>
      <h1>Neko en cifras</h1>
      <p>${report.unavailable?'Sin acceso al informe de la app':'Datos de la app · '+stamp.format(new Date(report.generatedAt))}</p>
    </div>
    <a class="totals" href="#descargas">
      <h2>Descargas de GitHub ${icon('arrow')}</h2>
      ${report.downloads?`<dl>${[['mac','Mac','mac'],['iphone','iPhone','phone']].map(([platform,name,symbol])=>`<div><dt>${icon(symbol)} ${name}</dt><dd>${num(count(platform))}</dd></div>`).join('')}</dl><small>Histórico de archivos DMG e IPA</small>`:'<p>Recuento no disponible</p>'}
      <img src="${asset('duo-cool.svg')}" width="160" height="160" alt="">
    </a>
  </div></div>`
}

function distributions(downloads,hasData,live,downloadedAt){
  const peak=Math.max(1,...(downloads||[]).flatMap(d=>[n(d.mac),n(d.iphone),n(d.updates)]))
  const file=(v,index)=>`<span class="file">${num(v)}<svg aria-hidden="true" width="84" height="7"><rect width="84" height="7" fill="var(--line)"/><rect width="${n(v)/peak*84}" height="7" fill="${['var(--hot)','var(--mint)','var(--dim)'][index]}"/></svg></span>`
  const total=downloads?.reduce((sum,d)=>sum+n(d.updates),0)
  const zip=total==null?'':'<strong>'+num(total)+(total===1?' descarga de ZIP para Mac.</strong> ':' descargas de ZIP para Mac.</strong> ')

  const row=d=>{
    const date=iso(d.date)?day(d.date)+' '+d.date.slice(0,4):'—'
    return [version(d.version)+'<small>'+date+'</small>',date,...[d.mac,d.iphone,d.updates].map(file)]
  }
  return `<section id="descargas">
    ${section(hasData?'04':'','Descargas por versión','Los recuentos de GitHub incluyen descargas repetidas y pruebas de instalación. No se puede saber cuántos equipos instalaron la app solo a partir de estas cifras.')}
    ${live?action('refresh','Consultar GitHub','sync'):''}
    ${live&&downloadedAt?'<p class="note">Último recuento · '+stamp.format(new Date(downloadedAt))+'</p>':''}
    ${downloads==null?'<p class="notice">No se pudo consultar GitHub. Inténtalo de nuevo más tarde.</p>':!downloads.length?'<p class="notice">Todavía no hay versiones publicadas.</p>':
    table('Descargas por versión',['Versión','Publicación','<span>Mac · </span>DMG','<span>iPhone · </span>IPA','<span>Mac · </span>ZIP'],downloads.map(row))}
    <p class="note">${zip}Los ZIP de Mac pueden incluir actualizaciones automáticas. Las descargas y el uso se miden por separado.</p>
  </section>`
}

function period(report,days){
  const start=back(report.today,days-1)
  const stats=report.periods[days]
  const prior=report.since<=back(start,days)?report.previous[days]:null
  const kpi=(key,label,measure=num)=>`<div><dt>${label}</dt><dd>${measure(stats[key])}</dd>${prior?`<dd class="note">Antes <b>${measure(prior[key])}</b></dd>`:''}</div>`
  const when=days===1?day(report.today):day(start)+' – '+day(report.today)
  const meanTime=stats.startupSamples?n(stats.startupMs)/stats.startupSamples/1000:null
  return `<article data-view="${days}" ${days===30?'':'hidden'}>
    <p class="range">${when} · Hoy sigue en curso. ${prior?(days===1?'«Antes» corresponde al día de ayer completo.':'«Antes» abarca los '+days+' días anteriores completos.'):report.since>start?'Primer informe disponible del '+day(report.since)+'.':''}</p>
    <dl class="kpis">
      ${kpi('active','Dispositivos activos')}
      ${kpi('installs','Primeros informes')}
      ${kpi('sessions','Sesiones')}
      ${kpi('activeSeconds','Tiempo activo',duration)}
    </dl>
    <div class="stats">
      <div><h3>Participación</h3>
        ${list([['Dispositivos con informes',num(stats.reporting)],['Instalaciones nuevas¹',num(stats.fresh)],['Con reproducción',num(stats.activated)],['Aperturas',num(stats.launches)],['Tiempo por sesión',stats.sessions?duration(stats.activeSeconds/stats.sessions):'—']])}
      </div>
      <div><h3>Funciones</h3>
        ${list([['Búsquedas',num(stats.searches)],['Mensajes a Mika',num(stats.mika)],['Reproducciones juntos',num(stats.together)],['Añadidos a Mi lista',num(stats.saves)],['Descargas solicitadas',num(stats.downloads)]])}
      </div>
      <div><h3>Reproducción</h3>
        ${list([['Tiempo de vídeo',duration(stats.playSeconds)],['Inicios',num(stats.plays)],['Finales',num(stats.completions)],['Salidas antes de 1 min',num(stats.earlyExits)],['Errores de reproducción',num(stats.errors)]])}
      </div>
    </div>
    <div class="quality"><h3>${icon('bolt')} Calidad de vídeo</h3>
      <dl>${[['Inicio medio',meanTime===null?'—':meanTime<.1?num(meanTime*1000)+' ms':num(meanTime)+' s'],['Inicios medidos',num(stats.startupSamples)],['Interrupciones',num(stats.stalls)],['Tiempo en espera',duration(stats.stallSeconds)]].map(dots).join('')}</dl>
    </div>
    <p class="note">¹ Las instalaciones nuevas son una estimación. Neko las identifica si no detecta perfiles o ajustes previos. Se cuentan al compartir el primer informe, aunque el permiso se dé más tarde.</p>
  </article>`
}
function trend(report){
  const metrics=[['active','Activos'],['installs','Primeros informes'],['plays','Reproducciones'],['activeSeconds','Tiempo activo']]
  const value=(row,key)=>row.day<report.since?'—':key==='activeSeconds'?duration(row[key]):num(row[key])
  const data=report.daily
  return `<div class="panel trend">
    <div class="row"><h3>Últimos 30 días</h3>${switcher(metrics,'Serie diaria','active')}</div>
    ${plots(metrics,data,report.since,value)}
    ${data[0].day<report.since?'<p class="note">Las franjas marcan los días anteriores al primer informe.</p>':''}
    <details><summary>Datos por día</summary>
      ${table('Indicadores por día',['Día',...metrics.map(([,name])=>name),'Sesiones','Mika'],data.slice().reverse().map(row=>[day(row.day),...metrics.map(([k])=>value(row,k)),value(row,'sessions'),value(row,'mika')]))}
    </details>
  </div>`
}

function activity(report,live){
  const lengths=[[1,'Hoy'],[7,'7 días'],[30,'30 días'],[90,'90 días']]
  return `<section class="activity" id="actividad">
    <div class="row">${section('01','Uso de la app')}${switcher(lengths,'Periodo de actividad',30)}</div>
    <div class="row jump"><div><a href="#retencion">Retención ${icon('arrow')}</a><a href="#versiones">Plataformas y versiones ${icon('arrow')}</a></div></div>
    ${live?action('refresh','Actualizar actividad','sync'):''}
    <p class="dim">Solo incluye dispositivos con estadísticas activadas. Los perfiles de un mismo dispositivo se cuentan juntos.</p>
    <div class="windows">${lengths.map(([days])=>period(report,days)).join('')}</div>
    <details><summary>Cómo se mide el uso</summary>
      <div class="terms">
        <p>Un dispositivo se considera activo si acumula 10 segundos de actividad en un día o empieza una reproducción. Se cuenta una sola vez por periodo. Una misma persona puede usar varios dispositivos. Reiniciar la app desde cero puede hacer que se vuelva a contar una instalación.</p>
        <p>El tiempo activo incluye el uso en primer plano y la reproducción. El contador se detiene tras un minuto sin interacción ni vídeo. Tras 30 minutos de inactividad se inicia otra sesión.</p>
        <p>Las búsquedas incluyen las sugerencias que se seleccionaron. Una descarga solicitada es una petición de guardar un vídeo, aunque la transferencia se interrumpa.</p>
        <p>Se cuenta un inicio al avanzar el vídeo y un final al terminar. Una salida temprana ocurre al cerrar o cambiar de vídeo antes de ver un minuto sin llegar al final ni registrar un error.</p>
        <p>El inicio medio estima la espera hasta que se detecta que el vídeo avanza. Excluye muestras en segundo plano, inicios preparados en grupo y esperas de dos minutos o más. Las interrupciones cuentan a partir de un segundo de espera durante la reproducción.</p>
      </div>
    </details>
    ${report.daily.length?trend(report):''}
  </section>`
}

function retention(report){
  const cohort=report.retention.map(r=>`<div>
    <h3>Día ${num(r.days)}</h3>
    <b>${pct(r.returned,r.eligible)}</b>
    <svg width="100%" height="8" role="presentation" aria-hidden="true">
      <rect width="100%" height="8" fill="var(--line)"/><rect width="${r.eligible?Math.min(100,n(r.returned)*100/r.eligible):0}%" height="8" fill="var(--mint)"/>
    </svg>
    <p>${r.eligible?num(r.returned)+' de '+num(r.eligible)+(r.eligible===1?' dispositivo':' dispositivos'):'Sin grupo medible'}</p>
  </div>`).join('')
  const {atRisk,lapsed,reactivated}=report.dormant
  return `<section id="retencion">
    ${section('02','Retención','¿Cuántos dispositivos volvieron a estar activos justo 1, 7 o 30 días después de su primer informe?')}
    <div class="return-grid">
      <div><div class="cohort">${cohort}</div>
        <p class="note">Cada grupo incluye los dispositivos cuya fecha de regreso se puede evaluar en los últimos 30 días completos. El guion indica que aún no hay un grupo medible.</p>
      </div>
      <div class="back"><h3>Inactividad y regreso</h3>
        ${list([['Sin actividad de 7 a 29 días',num(atRisk)],['Sin actividad de 30 a 89 días',num(lapsed)],['Reactivados en 7 días',num(reactivated)]])}
        <p class="note">Un dispositivo reactivado volvió tras al menos 7 días sin actividad. El abandono se estima por inactividad. No se detectan desinstalaciones.</p>
      </div>
    </div>
  </section>`
}

function platforms(report){
  const columns=['Con informes','Activos','Sesiones','Tiempo activo','Tiempo de vídeo']
  const row=s=>[num(s.reporting),num(s.active),num(s.sessions),duration(s.activeSeconds),duration(s.playSeconds)]
  return `<section id="versiones">
    ${section('03','Plataformas y versiones','Cada dispositivo se atribuye a la última versión que comunicó en los últimos 30 días.')}
    ${report.platforms.length?table('Uso por plataforma',['Plataforma',...columns],report.platforms.map(s=>[icon(s.platform==='mac'?'mac':'phone')+device(s.platform),...row(s)])):'<p class="notice">Sin informes en este periodo.</p>'}
    ${report.versions.length?`<details><summary>Uso por versión</summary>${table('Uso por versión',['Versión',...columns],report.versions.map(s=>[device(s.platform)+' '+version(s.version),...row(s)]))}</details>`:''}
  </section>`
}

function empty(asset,live){
  return `<section id="actividad" class="empty">
    <img src="${asset('project-mika.svg')}" width="88" height="88" alt="">
    <div><h2>Aún no hay informes de la app</h2>
      <p class="dim">Las estadísticas comienzan cuando alguien acepta compartirlas en Neko. ${live?'Los recuentos aparecerán aquí cuando lleguen al servidor.':'Vuelve a generar el informe para consultar los nuevos datos.'}</p>
      ${live?action('refresh','Actualizar actividad','sync'):''}
      <details><summary>Qué podrás medir</summary>
        ${list([['Actividad','Primeros informes, dispositivos activos, sesiones y tiempo de uso'],['Reproducción','Tiempo de vídeo, espera inicial, interrupciones y salidas tempranas'],['Retención','Regreso a 1, 7 y 30 días, inactividad y reactivación'],['Funciones','Búsquedas, Mika, Ver juntos, Mi lista y descargas de vídeo']])}
      </details>
    </div>
  </section>`
}

// The console replaces only the dashboard when polling. Persistent controls,
// dialogs and status announcements remain mounted throughout a request.
export function renderBody(report,asset,live=false){
  const today=iso(report.unavailable?report.operations?.today:report.today)
  if(!today||(!report.unavailable&&(!Number.isFinite(Date.parse(report.generatedAt))||
    (report.since!==null&&!iso(report.since)))))throw new Error('Invalid report dates')
  return `<div id="dashboard" data-day="${today}"${live?' data-downloads="'+n(report.downloadedAt)+'"':''}>
  ${banner(report,asset,live)}
  <main class="wrap">
    ${live?consoleTools(report):'<p class="offline note">Para consultar datos en vivo y administrar Neko, abre Neko Insights e inicia sesión con GitHub.</p>'}
    ${operations(report.operations,asset,live)}
    ${report.unavailable?'<section id="actividad"><h2>Uso de la app</h2><p class="warn">Datos de actividad de la app no disponibles. Inténtalo más tarde.</p>'+(live?action('refresh','Reintentar','sync'):'')+'</section>':
      report.since?activity(report,live)+retention(report)+platforms(report):empty(asset,live)}
    ${distributions(report.downloads,report.since,live,report.downloadedAt)}
  </main></div>`
}

export function renderCore(report,{asset,assets,css,script,licenses,policy},live=false){
  const image=asset??(name=>assets[name])
  const today=iso(report.unavailable?report.operations?.today:report.today)
  return `<!doctype html>
<html lang="es-CO"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>${live?'Neko Insights · Panel privado':'Estadísticas de Neko · '+today}</title>
<link rel="icon" href="${image('mark.svg')}">
<style>${css}</style>
</head><body${live?' class="online"':''}>
${heading(report,image,live)}
${renderBody(report,image,live)}
<footer class="wrap">${icon('lock')} ${live?'Panel privado · Horario de Colombia · La actividad depende de los informes recibidos.':'Copia privada · Horario de Colombia · Los datos pueden llegar con retraso. Vuelve a generar el informe para actualizarlos.'}</footer>
${live?consoleDialogs():''}
<script>${script}</script>
<!-- ${licenses.replaceAll('--','—')} -->
</body></html>`
}
