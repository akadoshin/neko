import {presencePanel} from './console-presence.mjs'
import {signals} from './console-signals.mjs'
import {icon,text,n,stamp,duration} from './parts.mjs'

export const action=(task,title,symbol,kind='')=>
  `<button type="button" class="tool ${kind}" data-task="${task}">${icon(symbol)}<span>${title}</span></button>`
const close='<button type="button" data-close aria-label="Cerrar">'+icon('cancel')+'</button>'
const names={refresh:'Actualizar cifras',checks:'Comprobar servicios',feeds:'Calendario y tendencias',mika:'Ajustes de Mika',sources:'Probar fuentes',community:'Revisar invitaciones'}

export const consoleHeader=()=>action('logout','Cerrar sesión','logout','signout')

export function consoleTools(report){
  const history=(Array.isArray(report.history)?report.history:[]).slice(0,60).map(row=>{
    const name=Object.hasOwn(names,row.action)?names[row.action]:'Acción'
    const when=Number.isFinite(Date.parse(row.at))?stamp.format(new Date(row.at)):'—'
    return `<li><div class="row"><b>${name}</b><small class="${row.ok?'good':'warn'}">${row.ok?'Completada':'Revisar'}</small></div>
       <p>${text(String(row.detail??'').slice(0,420))}</p><small>${when}</small></li>`
  }).join('')
  const {stale,warnings}=signals(report)
  const selection=stale.length>1?'both':stale[0]?.name
  const notices=stale.map(c=>{
    const name=stale.length===1?'Última publicación':c.name==='trends'?'Tendencias':'Calendario'
    return name+' · '+(c.ok&&Number.isFinite(c.ageSeconds)?'hace '+duration(c.ageSeconds):'sin verificar')
  })
  const alerts=warnings.map(({key,title,detail,task,section})=>{
    const link=task?action(task,'Comprobar ahora','radar'):
      `<a class="tool" href="#${section}">${section==='mika'?'Ver presupuesto':'Ver servicios'} ${icon('arrow')}</a>`
    return `<li data-alert-key="${key}"><div><h3>${text(title)}</h3><p class="note">${text(detail)}</p></div>${link}</li>`
  }).join('')
  return `<div class="console-bar">
    <div class="pulse-control">
      <button type="button" data-task="auto" aria-label="En vivo. Pausar la actualización automática" aria-pressed="true">
        <span class="beacon" aria-hidden="true"></span><b>En vivo</b><span class="toggle-icon">${icon('pause')}</span>
      </button>
      <span id="sync-label">Conectando…</span>
    </div>
    <div class="tools">
      ${action('refresh','Actualizar','sync')}
      ${action('history','Historial','history')}
      <button type="button" class="tool" hidden data-task="alerts" aria-pressed="false" title="Recibir avisos en este navegador mientras el panel esté abierto">${icon('bell')}<span>Avisos</span></button>
      <a class="tool" href="/export.csv" download>${icon('file')}Exportar CSV</a>
    </div>
  </div>
  ${presencePanel(report.presence)}
  <p class="note">Los recuentos del servidor corresponden a la última lectura. El historial de la app se recibe por lotes y puede tardar en reflejar la actividad.</p>
  <template id="last-actions">${history?'<ol class="log">'+history+'</ol>':'<p class="dim">Aquí verás las acciones realizadas desde el panel.</p>'}</template>
  ${stale.length?`<div class="callout" data-alert-key="feeds"><div>
    <h3>${selection==='both'?'Tendencias y calendario pendientes':selection==='calendar'?'Calendario pendiente':'Tendencias pendientes'}</h3>
    <p class="note">${notices.join(' · ')}<br>Si falla la consulta, se conserva la última publicación válida.</p></div>
    ${action(selection,'Buscar datos nuevos','sync','primary')}
    </div>`:''}
  ${alerts?`<ul class="signals" aria-label="Avisos operativos">${alerts}</ul>`:''}`
}

export function mikaControl(m){
  const c=m?.controls
  const keys=['day','month','linked','guest']
  const valid=v=>Number.isSafeInteger(v)&&v>=0
  if(!c||!valid(c.revision)||!valid(c.pauseUntil)||c.pauseUntil>8640000000000||
    !keys.every(k=>valid(c[k])&&valid(c.caps?.[k])&&c[k]<=c.caps[k]))return ''
  const labels={month:'Mensual · USD',day:'Diario · USD',linked:'Por cuenta al día',guest:'Por invitado al día'}
  const field=k=>{
    const usd=['month','day'].includes(k)
    const amount=v=>usd?(n(v)/100).toFixed(2):n(v)
    return `<label>${labels[k]}<input name="${k}" type="number" inputmode="${usd?'decimal':'numeric'}" required min="0" step="${usd?'0.01':'1'}" max="${amount(c.caps[k])}" value="${amount(c[k])}">
    <small>Máximo ${usd?'US$ ':''}${amount(c.caps[k])}</small></label>`
  }
  const until=n(c.pauseUntil)*1000
  const active=until>Date.now()
  const paused=active?'Pausa hasta el '+stamp.format(new Date(until)):''
  return `<div class="mika-tools">
    ${action('limits','Ajustar límites','sliders')}
    ${action('pause',active?'Reanudar IA':'Pausar IA',active?'bolt':'pause')}
    ${active?'<p class="warn">'+paused+'</p>':''}
    <template id="edit-limits">
      <form id="limits" data-revision="${n(c.revision)}" data-paused="${active}">
        <p class="note">Los cambios se aplican a todo Neko. El consumo registrado se mantiene.</p>
        <div id="limits-fields">
          <h3>Presupuesto del servidor</h3>
          <div class="inputs">${field('month')}${field('day')}</div>
          <h3>Consultas por día</h3>
          <div class="inputs">${field('linked')}${field('guest')}</div>
          <button class="reset" type="button" data-restore>Restablecer máximos</button>
        </div>
        <fieldset>
          <legend>IA en línea</legend>
          ${active?'<p class="note">'+paused+'. Elige cuándo volver a activarla.</p>':''}
          <div class="durations">
          ${[[0,active?'Reanudar ahora':'Activa'],[15,'Pausar 15 min'],[60,'Pausar 1 h'],[240,'Pausar 4 h']].map(([v,title])=>
            `<label><input type="radio" name="pauseMinutes" required value="${v}" ${!active&&!v?'checked':''}><span>${title}</span></label>`).join('')}
          </div>
          <p class="note">La pausa afecta a las nuevas consultas en línea. El análisis local y las tareas en curso continúan.</p>
        </fieldset>
        <p class="warning-line" role="alert"></p>
        <div class="buttons"><button type="button" data-close>Cancelar</button><button type="submit" class="tool primary">Revisar cambios ${icon('arrow')}</button></div>
      </form>
      <div id="review" hidden>
        <p class="dim">Comprueba los cambios para todas las cuentas antes de aplicarlos.</p>
        <dl class="rows"></dl>
        <p class="warning-line" role="alert"></p>
        <div class="buttons"><button type="button" data-edit>Volver</button>${action('apply','Aplicar cambios','check','primary')}</div>
      </div>
    </template>
  </div>`
}

export function consoleDialogs(){
  return `<dialog id="operator" aria-labelledby="dialog-title">
    <div class="dialog-top"><h2 id="dialog-title" tabindex="-1"></h2>${close}</div>
    <div class="dialog-content"></div>
  </dialog>
  <div id="notice" hidden>
    <span role="status" aria-live="polite"></span>
    <button type="button" aria-label="Ocultar aviso">${icon('cancel')}</button>
  </div>`
}
