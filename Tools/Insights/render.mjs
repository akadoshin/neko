import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

const read=(file,encoding='utf8')=>readFileSync(new URL(file,import.meta.url),encoding)
const asset=(file,type='image/svg+xml')=>'data:'+type+';base64,'+read('../../Web/assets/'+file,'base64')
const css=read('report.css').replaceAll('@barlow',asset('barlow.woff2','font/woff2')).replaceAll('@inter',asset('inter.woff2','font/woff2'))
const script=read('report.js')
const licenses=['Barlow','Inter'].map(name=>read('../../Web/assets/'+name+'-LICENSE.txt')).join('\n')
const digest=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'"
const policy="default-src 'none'; base-uri 'none'; form-action 'none'; img-src data:; font-src data:; style-src "+digest(css)+"; script-src "+digest(script)
const locale='es-CO'
const nf=new Intl.NumberFormat(locale,{maximumFractionDigits:1})
const small=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'})
const stamp=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'America/Bogota'})
const text=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const n=value=>Number.isFinite(value)&&value>=0?value:0
const num=x=>nf.format(n(x))
const iso=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&back(d,0)===d?d:null
const day=d=>iso(d)?small.format(new Date(d)).replace('.',''):'—'
const back=(date,count)=>new Date(Date.parse(date)-count*86400000).toISOString().slice(0,10)
const pct=(a,b)=>!b?'—':a>0&&100*a/b<.1?'&lt;0,1 %':num(100*a/b)+' %'
const version=v=>/^\d+(?:\.\d+){1,3}$/.test(v)?text(v):'Otra'
const duration=value=>{
  const s=Math.round(n(value))
  if(s<60)return s+' s'
  const m=Math.round(s/60)
  if(m<60)return m+' min'
  return num(Math.floor(m/60))+' h'+(m%60?' '+m%60+' min':'')
}
const device=p=>p==='mac'?'Mac':p==='iphone'?'iPhone':'Otros'
const dots=([a,b])=>`<div><dt>${a}</dt><dd>${b}</dd></div>`
const list=rows=>'<dl class="rows">'+rows.map(dots).join('')+'</dl>'
const section=(i,title,info='')=>`<h2>${i?'<i aria-hidden="true">'+i+'</i>':''}${title}</h2>${info?'<p class="dim">'+info+'</p>':''}`
const icons={
  mac:'<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v4m-5 0h10"/>',
  phone:'<rect x="5.5" y="2" width="13" height="20" rx="2.5"/><path d="M10 5h4m-3 14h2"/>',
  arrow:'<path d="M3 12h18M14 4l8 8-8 8"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  print:'<path d="M6 8V3h12v5M6 17H2V8h20v9h-4m-12-3h12v7H6zM17 11h1"/>',
  bolt:'<path d="M8 2 3 14h8l-4 8L22 9h-8l5-7Z" fill="currentColor" stroke="none"/>'
}
const icon=k=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</svg>`
const switcher=(options,id,current)=>`<div class="switch" role="group" aria-label="${id==='period'?'Periodo de actividad':'Serie diaria'}" hidden>${options.map(([v,name])=>`<button type="button" data-choice="${v}" aria-pressed="${v===current}">${name}</button>`).join('')}</div>`
const table=(label,heads,rows)=>`<div class="scroll" tabindex="0" role="region" aria-label="${label}"><table aria-label="${label}"><thead><tr>${heads.map(h=>'<th scope="col">'+h+'</th>').join('')}</tr></thead>
<tbody>${rows.map(([first,...cols])=>`<tr><th scope="row">${first}</th>${cols.map(c=>'<td>'+c+'</td>').join('')}</tr>`).join('')}</tbody></table></div>`

function banner(report){
  const count=field=>report.downloads?.reduce((sum,d)=>sum+n(d[field]),0)
  return `<header><div class="wrap">
  <img src="${asset('lockup.svg')}" alt="Neko" width="110" height="34">
  <nav aria-label="Secciones"><a href="#actividad">Actividad</a>${report.since?'<a href="#retencion">Retención</a><a href="#versiones">Versiones</a>':''}<a href="#descargas">Descargas</a></nav>
  <button id="print" hidden type="button" aria-label="Imprimir informe">${icon('print')}<span>Imprimir</span></button>
  </div></header>
  <div class="hero" role="region" aria-label="Resumen"><div class="wrap">
    <div class="intro">
      <p class="label">${icon('lock')} Informe privado</p>
      <h1>Neko en cifras</h1>
      <p>Generado el ${stamp.format(new Date(report.generatedAt))} · Bogotá</p>
    </div>
    <a class="totals" href="#descargas">
      <h2>Descargas de GitHub ${icon('arrow')}</h2>
      ${report.downloads?`<dl>${[['mac','Mac','mac'],['iphone','iPhone','phone']].map(([platform,name,symbol])=>`<div><dt>${icon(symbol)} ${name}</dt><dd>${num(count(platform))}</dd></div>`).join('')}</dl><small>Histórico de archivos DMG e IPA</small>`:'<p>Recuento no disponible</p>'}
      <img src="${asset('duo-cool.svg')}" width="160" height="160" alt="">
    </a>
  </div></div>`
}

function distributions(downloads,hasData){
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
    ${downloads==null?'<p class="notice">No se pudo consultar GitHub. Vuelve a generar el informe para intentarlo de nuevo.</p>':!downloads.length?'<p class="notice">Todavía no hay versiones publicadas.</p>':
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
  const plots=metrics.map(([key,title])=>{
    const max=Math.max(1,...data.map(row=>n(row[key])))
    const latest=data.at(-1)
    return `<div data-view="${key}" class="plot" ${key==='active'?'':'hidden'}>
      <div class="readout"><b>${title}</b><output>${day(latest.day)} · ${value(latest,key)}</output></div>
      <div class="chart" role="group" aria-label="${title} por día">
        ${data.map((row,i)=>{
          const height=n(row[key])*100/max
          const unknown=row.day<report.since
          const label=day(row.day)+' · '+(unknown?'Sin informes':value(row,key))
          const tick=i===data.length-1||(i%6===0&&i<data.length-2)
          return `<button class="bar${unknown?' before':''}" type="button" tabindex="${i===data.length-1?0:-1}" aria-label="${label}">
            <svg viewBox="0 0 24 100" preserveAspectRatio="none" aria-hidden="true"><rect x="2" y="${100-height}" width="20" height="${height}"/></svg>
            ${tick?'<small>'+day(row.day)+'</small>':''}</button>`
        }).join('')}
      </div></div>`
  }).join('')
  return `<div class="panel trend">
    <div class="row"><h3>Últimos 30 días</h3>${switcher(metrics,'series','active')}</div>
    ${plots}
    ${data[0].day<report.since?'<p class="note">Las franjas marcan los días anteriores al primer informe.</p>':''}
    <details><summary>Datos por día</summary>
      ${table('Indicadores por día',['Día',...metrics.map(([,name])=>name),'Sesiones','Mika'],data.slice().reverse().map(row=>[day(row.day),...metrics.map(([k])=>value(row,k)),value(row,'sessions'),value(row,'mika')]))}
    </details>
  </div>`
}

function activity(report){
  const lengths=[[1,'Hoy'],[7,'7 días'],[30,'30 días'],[90,'90 días']]
  return `<section class="activity" id="actividad">
    <div class="row">${section('01','Uso de la app')}${switcher(lengths,'period',30)}</div>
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

function empty(){
  return `<section id="actividad" class="empty">
    <img src="${asset('project-mika.svg')}" width="88" height="88" alt="">
    <div><h2>Aún no hay informes de la app</h2>
      <p class="dim">Las estadísticas comienzan cuando alguien acepta compartirlas en Neko. Vuelve a generar el informe para consultar los nuevos datos.</p>
      <details><summary>Qué podrás medir</summary>
        ${list([['Actividad','Primeros informes, dispositivos activos, sesiones y tiempo de uso'],['Reproducción','Tiempo de vídeo, espera inicial, interrupciones y salidas tempranas'],['Retención','Regreso a 1, 7 y 30 días, inactividad y reactivación'],['Funciones','Búsquedas, Mika, Ver juntos, Mi lista y descargas de vídeo']])}
      </details>
    </div>
  </section>`
}

// Only the aggregate fields used in the report become part of the offline document.
export function render(report){
  if(!iso(report.today)||!Number.isFinite(Date.parse(report.generatedAt))||
    (report.since!==null&&!iso(report.since)))throw new Error('Invalid report dates')
  return `<!doctype html>
<html lang="es-CO"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>Estadísticas de Neko · ${report.today}</title>
<link rel="icon" href="${asset('mark.svg')}">
<style>${css}</style>
</head><body>
${banner(report)}
<main class="wrap">
  ${report.since?activity(report)+retention(report)+platforms(report):empty()}
  ${distributions(report.downloads,report.since)}
</main>
<footer class="wrap">${icon('lock')} Copia privada · Horario de Colombia · Los datos pueden llegar con retraso. Vuelve a generar el informe para actualizarlos.</footer>
<script>${script}</script>
<!-- ${licenses.replaceAll('--','—')} -->
</body></html>`
}
