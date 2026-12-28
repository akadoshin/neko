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
const switcher=(options,label,current)=>`<div class="switch" role="group" aria-label="${label}" hidden>${options.map(([v,name])=>`<button type="button" data-choice="${v}" aria-pressed="${v===current}">${name}</button>`).join('')}</div>`
const table=(label,heads,rows)=>`<div class="scroll" tabindex="0" role="region" aria-label="${label}"><table aria-label="${label}"><thead><tr>${heads.map(h=>'<th scope="col">'+h+'</th>').join('')}</tr></thead>
<tbody>${rows.map(([first,...cols])=>`<tr><th scope="row">${first}</th>${cols.map(c=>'<td>'+c+'</td>').join('')}</tr>`).join('')}</tbody></table></div>`

function plots(metrics,data,since,value){
  return metrics.map(([key,title])=>{
    const max=Math.max(1,...data.map(row=>n(row[key])))
    const latest=data.at(-1)
    return `<div data-view="${key}" class="plot" ${key===metrics[0][0]?'':'hidden'}>
      <div class="readout"><b>${title}</b><output>${day(latest.day)} · ${value(latest,key)}</output></div>
      <div class="chart" role="group" aria-label="${title} por día">
        ${data.map((row,i)=>{
          const height=n(row[key])*100/max
          const unknown=row.day<since
          const label=day(row.day)+' · '+(unknown?'Sin informes':value(row,key))
          const tick=i===data.length-1||(i%6===0&&i<data.length-2)
          return `<button class="bar${unknown?' before':''}" type="button" tabindex="${i===data.length-1?0:-1}" aria-label="${label}">
            <svg viewBox="0 0 24 100" preserveAspectRatio="none" aria-hidden="true"><rect x="2" y="${100-height}" width="20" height="${height}"/></svg>
            ${tick?'<small>'+day(row.day)+'</small>':''}</button>`
        }).join('')}
      </div></div>`
  }).join('')
}

export {text,n,num,iso,day,stamp,pct,list,section,icon,table,switcher,plots,duration,device,version,dots,back}
