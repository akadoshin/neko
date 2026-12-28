import {dateLabel,localDay,counters} from '../../Deploy/usage-wire.mjs'

export function assetCounts(releases){
  const result=[]
  for(const release of releases){
    const version=release.tag_name?.match(/^v(\d{1,3}\.\d{1,3}(?:\.\d{1,3})?)$/)?.[1]
    if(!version||release.draft||release.prerelease)continue
    const count=suffix=>{
      const n=release.assets.find(a=>a.name==='Neko-'+version+'-'+suffix)?.download_count??0
      if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid GitHub count')
      return n
    }
    result.push({version,date:dateLabel(localDay(Date.parse(release.published_at))),
      mac:count('Mac.dmg'),iphone:count('iPhone.ipa'),updates:count('Mac.zip')})
  }
  return result.sort((a,b)=>b.date.localeCompare(a.date)||b.version.localeCompare(a.version,'en',{numeric:true}))
}
export async function downloads(send=fetch){
  const items=new Map()
  for(let page=1;page<=100;page++){
    const r=await send('https://api.github.com/repos/akadoshin/neko/releases?per_page=100&page='+page,{
      headers:{Accept:'application/vnd.github+json','User-Agent':'Neko-Insights'},signal:AbortSignal.timeout(20000),redirect:'error'
    })
    if(!r.ok)throw Error('GitHub unavailable')
    const releases=await r.json()
    for(const release of releases)items.set(release.tag_name,release)
    if(releases.length<100)return assetCounts(items.values())
  }
  throw Error('Release list exceeded pagination limit')
}
export function validate(summary,now=Date.now()){
  const age=now-Date.parse(summary.generatedAt)
  const fields=[...counters,'installs','reporting','activated','fresh','active']
  const numeric=v=>Number.isSafeInteger(v)&&v>=0
  const rows=[...summary.daily,...summary.versions,...summary.platforms,
    ...[1,7,30,90].map(n=>summary.periods[n]),...[1,7,30].map(n=>summary.previous[n])]
  if(!Number.isFinite(age)||age< -300000||age>3*3600000||summary.zone!=='America/Bogota'||
    summary.today!==dateLabel(localDay(now))||summary.daily.length!==30||
    summary.daily.some((r,i)=>r.day!==dateLabel(localDay(now)-29+i))||
    !rows.every(row=>fields.every(k=>numeric(row[k])))||
    ![1,7,30].every((n,i)=>{const r=summary.retention[i];return r.days===n&&numeric(r.returned)&&numeric(r.eligible)&&r.returned<=r.eligible})||
    !['atRisk','lapsed','reactivated'].every(k=>numeric(summary.dormant[k])))
    throw Error('Incomplete or outdated counter snapshot')
  return summary
}
