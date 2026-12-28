export function csv(report){
  const lines=[['Periodo','Sección','Grupo','Métrica','Valor']]
  const add=(period,area,group,row)=>{
    for(const [key,n] of Object.entries(row??{})){
      if(Number.isFinite(n)||typeof n==='boolean')lines.push([period,area,group,key,Number(n)])
    }
  }
  const ops=report.operations
  for(const size of [1,7,30]){
    const period=ops?.periods?.[size]
    const days=size+'d'
    add(days,'App','Actividad',report.periods?.[size])
    add(days,'Servidor','Eventos',period?.events)
    for(const s of period?.services||[])add(days,'API',s.name,s)
  }
  for(const row of report.daily||[])add(row.day,'App','Actividad',row)
  for(const row of report.retention||[])add('D'+row.days,'App','Retención',row)
  if(report.presence){
    add(report.presence.at,'App','Sesiones en vivo',report.presence)
    for(const row of report.presence.history||[])add(row.at,'App','Máximos en 10 min',row)
  }
  for(const row of ops?.incidents||[])add(row.at,'Incidencias',row.name,row)
  add('Actual','Comunidad','Directorio',ops?.community)
  for(const c of [...ops?.checks||[],...ops?.sources||[]])add(c.at,'Servicios',c.name,c)
  const m=ops?.mika
  if(m){
    add(m.month,'Mika','Total',m.current)
    add(m.month,'Mika','Límites',m.limits)
    for(const r of m.models)add(m.month,'Mika',r.model,r)
    for(const r of m.daily)add(r.day,'Mika','Diario',r)
  }
  for(const r of report.downloads||[])add(r.date,'Descargas','v'+r.version,r)
  const quote=v=>{
    const s=String(v).replace(/[\r\n\t]/g,' ')
    return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
  }
  return '\uFEFF'+lines.map(row=>row.map(quote).join(';')).join('\r\n')+'\r\n'
}
