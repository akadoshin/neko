;(()=>{
  'use strict'

  // Plans are capabilities kept in this web view. A serialized response, a copied
  // card, or a message from a previous profile cannot start a queue.
  const drafts=new WeakMap()
  const lifetime=10*60*1000
  const profile=()=>globalThis.profileBook?.active
  const source=row=>row?.source||'jk'
  const episode=value=>/^\d{1,6}(?:\.\d{1,3})?$/.test(String(value))
  const sameEdition=(a,b)=>!!(a?.slug&&a.slug===b?.slug&&source(a)===source(b)&&
    (!a.year||!b.year||Number(a.year)===Number(b.year)))
  const same=(a,b)=>sameEdition(a,b)&&String(a.number)===String(b.number)
  const positive=n=>Number.isFinite(n)&&n>0
  const single=item=>['film','movie','single'].includes(item.presentation)||globalThis.NekoCinema?.format(item)==='film'
  const validTime=n=>Number.isFinite(n)&&n>=0&&n<86400
  const estimate=item=>{
    if(!item)return 0
    const mins=Number(item.runtimeMinutes??item.minutes)||globalThis.NekoTaste?.runtime({...item,duration:typeof item.duration==='string'||item.seconds==null?item.duration:undefined})
    return positive(mins)&&mins<=720?mins*60:0
  }
  // A bare numeric catalog duration uses minutes. The playback journal stores
  // duration and position together, both in seconds.
  function measured(row){
    const n=row?.durationSeconds??(row?.seconds!=null||row?.duration>720?row?.duration:0)
    return positive(n)&&validTime(n)?n:0
  }
  function eligible(item){
    return typeof item?.slug==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,179}$/.test(item.slug)&&
      typeof item.title==='string'&&item.title.trim()&&['jk','av','tio'].includes(source(item))&&
      !item.hidden&&!item.private&&!item.privateVideo&&!item.local&&!item.offline&&!item.adult&&!item.isAdult&&
      (!globalThis.NekoPlatforms||NekoPlatforms.safe(item))&&(!globalThis.NekoTaste||NekoTaste.allowed(item))
  }
  function episodeItem(item,row,id,observedNext){
    const result={source:source(item),slug:item.slug,title:item.title,number:id}
    for(const key of ['id','type','year','presentation','runtime','total','runtimeMinutes']){
      const value=item[key]??row[key]
      if(typeof value==='string'||Number.isFinite(value))result[key]=value
    }
    for(const key of ['next','prev']){
      const value=row[key]||(String(item.number)===id&&item[key])
      if(episode(value))result[key]=String(value)
    }
    if(!result.next&&observedNext&&!single(item))result.next=observedNext
    return Object.freeze(result)
  }
  let running=null,revision=0

  function plan({item,episodes,minutes=0,seconds,count=0,pair=false,peer='',selection=null,checkpoint=null,acknowledged=false,deadline=0}={}){
    if(!eligible(item)||!Number.isFinite(minutes)||minutes<0||minutes>1440||!Number.isInteger(count)||count<0||
        !Number.isFinite(deadline)||deadline<0)return null
    const now=Date.now()
    const start=String(item.number??'')
    const raw=Array.isArray(episodes)?episodes:episodes?.items
    const rows=Array.isArray(raw)?raw:[item]
    const timeline=new Map(),ambiguous=new Set()
    const entries=[]
    const limit=Math.min(minutes?minutes*60:Infinity,deadline?(deadline-now)/1000:Infinity)
    const cap=single(item)?1:Math.min(count||((minutes||deadline)?64:1),64)
    let reason='',used=0,missing=0
    if(!episode(start))reason='missing'
    if(pair&&(!peer||!acknowledged&&(!checkpoint||String(checkpoint.number)!==start)))reason='checkpoint'
    if(deadline&&deadline<=now)reason='expired'
    for(const row of rows){
      if(!row||!episode(row.number)||row.source&&row.source!==source(item)||row.slug&&row.slug!==item.slug||
         item.year&&row.year&&Number(item.year)!==Number(row.year))continue
      const id=String(row.number)
      if(timeline.has(id))ambiguous.add(id)
      timeline.set(id,row)
    }
    // Follow only observed episodes. Never fill a gap using a catalog count,
    // borrow the previous episode's media URL or promote a different season.
    let id=start
    for(let i=0;!reason&&i<cap;i++){
      const row=timeline.get(id)
      if(!row||!eligible({...item,...row,title:item.title})||ambiguous.has(id)||entries.some(entry=>entry.item.number===id)){reason='missing';break}
      const exact=measured(row)||(!i&&measured(item))
      const duration=exact||estimate(row)||estimate(item)
      const from=i?0:pair?(acknowledged?seconds??0:checkpoint.seconds):seconds??item.seconds??0
      if(!validTime(from)){reason='checkpoint';break}
      if(!duration){reason='duration';break}
      if(from>=duration){reason='checkpoint';break}
      if(used+duration-from>limit){
        reason='time';missing=Math.ceil((used+duration-from-limit)/60)
        break
      }
      const following=Number.isInteger(+id)?String(+id+1):''
      const nextRow=timeline.get(following)
      const observed=nextRow&&!ambiguous.has(following)&&eligible({...item,...nextRow,title:item.title})?following:''
      const target=episodeItem(item,row,id,observed)
      entries.push(Object.freeze({item:target,seconds:from,duration,estimated:!exact}))
      used+=duration-from
      if(single(item))break
      const next=row.next||(!i&&item.next)
      if(next){
        if(!episode(next)||Number(next)<=Number(id))break
        id=String(next)
      }else if(Number.isInteger(Number(id)))id=String(Number(id)+1)
      else break
    }
    const result=Object.freeze({item:entries[0]?.item||item,entries:Object.freeze(entries),minutes,used:Math.ceil(used/60),
      estimated:entries.some(e=>e.estimated),missing,reason:entries.length?'':reason||'missing',pair,peer,selection,deadline})
    if(entries.length)drafts.set(result,{profile:profile(),session:globalThis.nekoSession,revision,
      expires:now+lifetime,checkpoint:checkpoint&&!acknowledged?{number:start,seconds:checkpoint.seconds}:null})
    return result
  }

  function valid(plan,peer=''){
    const d=drafts.get(plan)
    const now=Date.now()
    return !!(d&&revision===d.revision&&d.profile===profile()&&d.session===globalThis.nekoSession&&
      d.expires>now&&plan.peer===peer&&!!peer===!!plan.pair&&(!plan.deadline||
        now+(plan.entries[0].duration-plan.entries[0].seconds)*1000<=plan.deadline))
  }

  function clear(){
    running=null
    revision++
  }

  function start(plan,peer=''){
    const mode=globalThis.nekoTogether?.tvMode?.()
    if(mode&&mode!=='solo'||!valid(plan,peer))return false
    const meta=drafts.get(plan)
    clear()
    running={...meta,plan,index:0,elapsed:0,first:true,held:0,stop:false,last:0}
    return true
  }

  function verify(){
    if(running&&(running.profile!==profile()||running.session!==globalThis.nekoSession))clear()
    return running
  }
  const match=item=>!!(verify()&&same(running.plan.entries[running.index].item,item))
  function active(item){
    return item?match(item):!!verify()
  }
  function enter(item){
    const s=verify()
    if(!s)return false
    if(match(item))return true
    if(!same(s.plan.entries[s.index+1]?.item,item)||s.stop){clear();return false}
    if(s.first)s.elapsed+=s.plan.entries[s.index].duration-s.plan.entries[s.index].seconds
    s.index++
    delete s.reminder
    s.admitted=false
    s.first=true
    s.last=0
    s.held=0
    return true
  }

  // A reminder belongs to one personal playback, never to a catalog entry.
  // Keep it in this web view and separate from deadlines and auto-advance.
  function personal(item){
    const room=globalThis.nekoTogether
    return !!(profile()&&globalThis.nekoSession&&eligible(item)&&!running.plan.pair&&
      !room?.active?.()&&!room?.guest?.()&&(room?.tvMode?.()||'solo')==='solo')
  }
  function remind(item,minutes){
    if(!match(item)||!personal(item)||!Number.isInteger(minutes)||minutes<1||minutes>1440)return false
    running.reminder={elapsed:0,last:null,...running.reminder,minutes}
    return true
  }
  function cancelReminder(item){
    if(!match(item)||!running.reminder)return false
    delete running.reminder
    return true
  }
  function reminder(item){
    if(!match(item)||!running.reminder)return null
    if(!personal(item)){cancelReminder(item);return null}
    const {minutes,elapsed}=running.reminder
    return {minutes,remaining:Math.max(0,Math.ceil((minutes*60000-elapsed)/1000))}
  }
  function updateReminder(item,sample){
    if(sample.mode==='ended'||!personal(item)){cancelReminder(item);return}
    const timer=running.reminder
    const now=performance.now()
    if(timer.last!==null)timer.elapsed+=Math.max(0,now-timer.last)
    timer.last=sample.mode==='media'&&!sample.paused&&!sample.waiting&&!sample.seeking&&
      (sample.readyState??4)>=2&&validTime(sample.seconds)&&positive(sample.duration)?now:null
  }

  // The decoder can reveal a longer runtime than the catalog. Check again
  // when playback actually begins, including time spent waiting for a guest.
  // A viewer can explicitly resume a held episode without extending the plan.
  function admit(item,sample){
    if(!match(item)||running.admitted||running.stop||!positive(sample?.duration)||!validTime(sample.seconds))return true
    const s=running
    const remaining=(sample.duration-sample.seconds)/(positive(sample.speed)?sample.speed:1)
    s.admitted=true
    if(s.plan.deadline&&Date.now()+remaining*1000>s.plan.deadline||
       s.plan.minutes&&s.elapsed+remaining>s.plan.minutes*60+1){
      s.stop=true
      return false
    }
    return true
  }

  // Count only active, decoded playback towards a viewing budget. A clock
  // deadline runs through a pause, network wait or seek. Revisit both before
  // prefetch, at the end screen and whenever a host votes for the next title.
  function pulse(item,sample){
    if(!match(item)||!sample)return
    const s=running
    if(s.reminder)updateReminder(item,sample)
    const now=Date.now()
    if(s.last&&now>s.last)s.elapsed+=(now-s.last)/1000
    s.last=sample.mode==='media'&&!sample.paused&&!sample.waiting&&!sample.seeking?now:0
    if(sample.mode==='ended'){s.held=0;return}
    if(sample.mode!=='media'||!validTime(sample.seconds)||!positive(sample.duration))return
    s.first=false
    s.held=Math.max(0,sample.duration-sample.seconds)/(positive(sample.speed)?sample.speed:1)
  }
  function allows(item,normal=true,upcoming=null){
    if(!match(item))return normal
    const s=running
    const {entries,minutes,deadline}=s.plan
    const next=entries[s.index+1]
    if(s.stop||!next||item.next&&String(item.next)!==next.item.number||upcoming&&!same(next.item,upcoming))return false
    const now=Date.now()
    const elapsed=s.elapsed+(s.last?Math.max(0,now-s.last)/1000:0)
    const left=next.duration-next.seconds+s.held
    return (!minutes||elapsed+left<=minutes*60+1)&&(!deadline||now+left*1000<=deadline)
  }
  function next(item,number){
    if(!match(item))return null
    const entry=running.plan.entries[running.index+1]
    if(!entry||String(number)!==entry.item.number||!allows(item,true,entry.item))return null
    return {...entry.item,jumpTime:entry.seconds}
  }
  function stopAfter(item){
    const together=globalThis.nekoTogether
    if(!item?.slug||!episode(item.number)||together?.guest?.()||
       together?.tvMode?.()==='watch'&&!together.mikaHost?.())return false
    if(!match(item)){
      clear()
      running={profile:profile(),session:globalThis.nekoSession,plan:{entries:[{item:{...item}}]},index:0,elapsed:0}
    }
    running.stop=true
    return true
  }
  function checkpoint(plan){
    const d=drafts.get(plan)
    return d?.checkpoint?{...d.checkpoint}:null
  }
  const api=Object.freeze({plan,valid,start,enter,active,admit,pulse,allows,next,stopAfter,checkpoint,clear,
    remind,reminder,cancelReminder})
  globalThis.NekoMikaWatch=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})()
