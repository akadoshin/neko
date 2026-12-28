import {connectivity} from '../../Tools/Insights/operations.mjs'
import {downloads} from '../../Tools/Insights/data.mjs'
import {validAction} from './access.mjs'

const clock=new Intl.DateTimeFormat('es-CO',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'America/Bogota'})
const hour=seconds=>clock.format(new Date(seconds*1000))
const result=(status,message)=>({status,ok:status===200,message})
const labels={calendar:'Calendario',trends:'Tendencias'}
const reasons={denied:'el proveedor restringió la consulta',rate:'el proveedor limitó las consultas',storage:'la fuente impide guardar esta respuesta',invalid:'datos no válidos',empty:'sin resultados',network:'sin conexión',provider:'la fuente no respondió',service:'servicio no disponible'}
export function repairResult({results,checks}){
  if(!results.length)return result(503,'No se recibió una confirmación de la publicación.')
  let complete=true
  const details=results.map(r=>{
    const title=labels[r.name]
    const check=checks.find(c=>c.name===r.name)
    if(['updated','superseded','fresh'].includes(r.state)&&r.after&&check?.ok&&!check.stale)
      return title+(r.state==='fresh'?' al día':r.name==='trends'?' actualizadas':' actualizado')+' · '+hour(r.after)
    complete=false
    if(['failed','cooldown'].includes(r.state))return title+' · '+(reasons[r.reason]||'en espera')+
      (r.retryAfter?' · reintento en '+Math.ceil(r.retryAfter/60)+' min':'')
    return title+' · pendiente de verificación'
  })
  return result(complete?200:503,details.join('. ')+(complete?'.':'. Se conserva la última publicación válida.'))
}

const seconds={refresh:20,counts:60,checks:30,community:30,feeds:20,sources:60,mika:2}
export class ActionLog{
  constructor(kv,env){
    this.kv=kv
    this.env=env
  }
  history(now=Date.now()){
    return (this.kv.get('history')||[]).filter(e=>Date.parse(e.at)>now-30*86400000)
  }
  async run(input){
    if(!validAction(input))return result(400,'Acción no válida.')
    const {action}=input,now=Date.now()
    const key='next:'+action
    const left=(this.kv.get(key)||0)-now
    if(this.busy)return result(409,'Hay otra acción en curso. Espera a que termine.')
    if(left>0)return result(429,'Espera '+Math.ceil(left/1000)+' s antes de repetir esta acción.')
    this.busy=true
    let reply
    try{
      this.kv.put(key,now+seconds[action]*1000)
      try{reply=await this.execute(input)}
      catch{reply=result(503,'No pude confirmar el resultado. Comprueba el estado antes de reintentar.')}
      if(action==='counts')return reply
      const record={action,at:new Date().toISOString(),ok:reply.ok,detail:reply.message}
      this.kv.put('history',[record,...this.history()].slice(0,60))
      return reply
    }finally{this.busy=false}
  }
  async releases(force=false){
    const previous=this.kv.get('downloads')
    if(!force&&previous&&Date.now()-previous.at<15*60000)return previous.data
    if(!force&&this.retryAt>Date.now())return previous?.data??null
    if(!this.loading)this.loading=downloads().then(data=>{
      if(!data.length)throw Error('Missing releases')
      this.kv.put('downloads',{at:Date.now(),data})
      return data
    }).catch(()=>{this.retryAt=Date.now()+300000;return null}).finally(()=>{this.loading=null})
    return (await this.loading)??(force?null:previous?.data??null)
  }
  async execute({action,settings,selection,bulletins,files:counts}){
    const {API}=this.env
    switch(action){
      case 'feeds':return repairResult(await API.repair(selection,bulletins))
      case 'community':{
        const {pending,invitations,roomInvites,rescheduled}=await API.reviewInvitations()
        const note=rescheduled?' Se programó una revisión de vencimientos.':''
        return result(roomInvites==null?503:200,'Solicitudes de amistad · '+pending+
          '. Invitaciones directas · '+invitations+'. A salas · '+(roomInvites??'sin datos')+'.'+note)
      }
      case 'counts':
        this.kv.put('downloads',{at:Date.now(),data:counts})
        return result(200,'Descargas actualizadas.')
      case 'checks':{
        const rows=await API.verify()
        if(!rows.length)return result(503,'No se recibieron resultados de las comprobaciones.')
        const ok=rows.filter(r=>r.ok&&!r.stale).length
        return result(ok===rows.length?200:503,ok+' de '+rows.length+' servicios con respuesta válida y datos al día.')
      }
      case 'sources':{
        const {sources}=await connectivity(true)
        this.kv.put('sources',sources)
        const ok=sources.filter(r=>r.ok).length
        return result(ok&&ok===sources.length?200:503,ok+' de '+sources.length+' fuentes respondieron desde la red del servidor. Esta prueba no reproduce vídeos.')
      }
      case 'refresh':{
        if(counts)this.kv.put('downloads',{at:Date.now(),data:counts})
        const [usage,operations,files]=await Promise.all([this.env.ACTIVITY.current().catch(()=>null),API.current().catch(()=>null),counts??this.releases(true)])
        if(!usage||!operations)return result(503,'Hay un informe no disponible. Se muestran las secciones que respondieron.')
        return files?result(200,'Datos del servidor, actividad y descargas actualizados.'):
          result(503,'Actividad y servicios actualizados. GitHub no respondió. Se conserva el último recuento disponible.')
      }
      case 'mika':{
        const state=await API.configure(settings)
        if(!state.ok)return state.error==='conflict'?
          result(409,'La configuración cambió desde que la abriste. Revisa los valores actuales.'):
          result(400,'Valores fuera de los límites permitidos.')
        const c=state.controls
        return result(200,(c.pauseUntil?'Pausa hasta las '+hour(c.pauseUntil):c.month&&c.day&&(c.linked||c.guest)?'Sin pausa':'Cupo en cero')+
          '. Límites de US$ '+(c.month/100).toFixed(2)+' al mes y US$ '+(c.day/100).toFixed(2)+' al día. '+c.linked+' por cuenta y '+c.guest+' por invitado.')
      }
    }
  }
}
