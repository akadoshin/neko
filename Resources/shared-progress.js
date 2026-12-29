// Playback receipts stay in the receiving profile. Only the resulting ordinary
// episode entry travels through the existing encrypted account sync.
;(()=>{
  'use strict'
  const same=(a,b)=>a&&b&&(a.source||'jk')===(b.source||'jk')&&a.slug===b.slug&&String(a.number)===String(b.number)
  const durationOK=n=>Number.isFinite(n)&&n>=1&&n<86400
  function union(ranges,duration){
    if(!Array.isArray(ranges)||!durationOK(duration))return []
    const merged=[]
    for(const [a,b] of ranges.filter(r=>Array.isArray(r)&&r.length===2&&Number.isFinite(r[0])&&
        Number.isFinite(r[1])&&r[0]>=0&&r[0]<r[1]&&r[0]<duration&&r[1]<=duration+3).sort((x,y)=>x[0]-y[0])){
      const last=merged.at(-1)
      if(last&&a<=last[1]+.05)last[1]=Math.max(last[1],Math.min(b,duration))
      else merged.push([a,Math.min(b,duration)])
    }
    return merged.slice(-128)
  }
  // The account format normalizes absent flags to false. A sync of an
  // unchanged row must not invalidate the participant's undo operation.
  const key=row=>JSON.stringify(row?[row.source||'jk',row.slug,String(row.number),row.seconds,row.seenAt,
    !!row.restart,!!row.completed,!!row.dismissed,row.duration]:null)
  const unchanged=(record,row)=>record.signature===key(row)||record.signature===JSON.stringify(
    [row?.source,row?.slug,row?.number,row?.seconds,row?.seenAt,row?.restart,row?.completed])
  function connect({state,shelf,allowed,completed,historyRecord,persist,refresh}){
    const retired=new Set()
    function retire(id){
      retired.add(id)
      if(retired.size>96)retired.delete(retired.values().next().value)
    }
    return receipt=>{
      if(!receipt||!state.remember)return false
      const {recordId,undo,startedAt}=receipt
      if(typeof recordId!=='string'||!recordId||recordId.length>200||retired.has(recordId))return false
      const ledger=state.sharedProgress||[]
      const found=ledger.find(r=>r.id===recordId)
      if(undo&&!found)return false
      const item=undo?found.item:receipt.item
      if(!item||!allowed(item)||!/^[0-9]{1,6}(\.[0-9]{1,3})?$/.test(item.number)||found&&!same(found.item,item))return false
      const duration=found?.duration??receipt.duration
      if(!durationOK(duration))return false
      if(!undo&&(!durationOK(receipt.duration)||Math.abs(duration-receipt.duration)>3||
          !Array.isArray(receipt.intervals)||!receipt.intervals.length||receipt.intervals.length>128))return false
      const source=item.source||'jk',row={...historyRecord(item),source,number:String(item.number)}
      const before=state.history.find(p=>same(row,p))
      if(before?.duration>0&&Math.abs(before.duration-duration)>3)return false
      const t=Number(startedAt)||Date.now()
      let current=ledger.filter(p=>same(p.item,row))
      let last=current.at(-1)
      // A manual reset, deletion or a new solo viewing is authoritative.
      if(last&&!unchanged(last,before)){
        if(found||before?.seenAt>t)return false
        for(const old of current)retire(old.id)
        current=[];last=null
      }
      if(!last&&before?.seenAt>t)return false
      if(last&&Math.abs(last.duration-duration)>3)return false
      const observed=undo?[]:union(receipt.intervals,duration)
      if(!undo&&!observed.length)return false
      const intervals=undo?[]:union([...(found?.intervals||[]),...observed],duration)
      const original=last?last.original:before
      const credits=Math.max(duration-12,duration*.85)
      const records=current.filter(r=>r.id!==recordId)
      if(!undo){
        // A rewind to a scene after visiting the credits is a real resume
        // point only if that position belongs to an observed interval.
        const at=receipt.seconds
        const valid=at>0&&at<credits&&Number.isFinite(at)&&observed.some(([a,b])=>a<at&&at<=b)
        const resume=Math.max(found?.resume||0,valid?at:0)
        if(found&&resume===(found.resume||0)&&JSON.stringify(found.intervals)===JSON.stringify(intervals))return true
        records.push({id:recordId,item:row,duration,original,intervals,resume})
      }
      const all=union([...(original?.seconds>0?[[0,original.seconds]]:[]),...records.flatMap(r=>r.intervals)],duration)
      const covered=all.reduce((n,[a,b])=>n+b-a,0)
      const done=covered>=duration*.9
      const lastEnd=all.at(-1)?.[1]||0
      // The player treats the final seconds as completion. A jump there can
      // neither finish an episode nor erase an earlier valid resume point.
      const behind=all[0]?.[0]<=1?all[0][1]:0
      const safeEnd=Math.max(behind,...records.map(r=>r.resume||0))
      const proposed=done?duration:lastEnd>=credits?safeEnd:lastEnd
      const seconds=Math.max(original?.seconds||0,Math.floor(proposed))
      let next=original
      if(!completed(original)&&records.length&&seconds>(original?.seconds||0)&&seconds>=2){
        next={...row,seconds,duration,completed:done,seenAt:Date.now()}
      }
      if(!undo&&before&&(completed(before)||!done&&before.seconds>=(next?.seconds||0)))next=before
      const later=state.history.find(p=>(p.source||'jk')===source&&p.slug===row.slug&&Number(p.number)>Number(row.number)&&!p.dismissed)
      if(next&&next!==original&&next!==before&&later?.seenAt)next.seenAt=Math.min(next.seenAt,later.seenAt-1)
      if(next!==before){
        const rows=state.history.filter(p=>!same(p,row))
        if(next)rows.push(next)
        shelf.reset(rows.sort((a,b)=>(b.seenAt||0)-(a.seenAt||0)))
      }
      if(undo)retire(recordId)
      state.sharedProgress=[...ledger.filter(r=>!same(r.item,row)),...records.map(r=>({...r,signature:key(next)}))].slice(-48)
      persist();refresh?.()
      return true
    }
  }
  function identifier(){
    const a=crypto.getRandomValues(new Uint8Array(16))
    a[6]=a[6]&15|64;a[8]=a[8]&63|128
    return [...a].map((v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('')
  }
  // Use the same continuity rules for progress and personal viewing time.
  // Only progress credits media seconds. Reminders use elapsed wall time.
  function movement(last,sample,now,seconds=sample.seconds){
    const point={wall:now,tv:sample.tv===true,seconds,speed:sample.speed,
      paused:sample.paused||sample.mode==='ended',waiting:sample.waiting}
    if(!last||last.paused||last.waiting)return {point,elapsed:0}
    const elapsed=(now-last.wall)/1000,distance=seconds-last.seconds
    const speed=Number.isFinite(last.speed)&&last.speed>0&&last.speed<=4?last.speed:1
    // Some receivers report the same whole second on consecutive heartbeats.
    const tv=point.tv&&last.tv
    if(tv&&distance===0&&elapsed>=0&&elapsed<2.7&&!point.paused&&!point.waiting)point.wall=last.wall
    const margin=tv&&distance===1&&elapsed>=.25 ? .76:Math.min(.45,elapsed*.75)
    if(elapsed>0&&elapsed<8&&distance>0&&distance<=elapsed*speed+margin)return {point,elapsed}
    return {point,elapsed:0,cut:distance!==0||elapsed>=8}
  }
  function tracker(item,emit){
    const startedAt=Date.now(),recordId=identifier()
    let last=null,intervals=[],sent=null,at=0,duration=0,dirty=false
    const flush=()=>{
      if(!dirty||!intervals.length)return
      sent=last.wall;dirty=false
      emit({startedAt,recordId,item,intervals:intervals.map(r=>r.slice()),duration,seconds:at})
    }
    const cut=()=>{flush();last=null}
    function pulse(sample,now=performance.now()){
      if(!same(sample,item)||sample.privateVideo||sample.seeking||!['media','ended'].includes(sample.mode)||
          !durationOK(sample.duration)||!Number.isFinite(sample.seconds)||sample.seconds<0||sample.seconds>sample.duration+1||
          !Number.isFinite(now)||intervals.length&&Math.abs(duration-sample.duration)>3){
        cut();return
      }
      duration=sample.duration
      const seconds=Math.min(sample.seconds,duration)
      const firstResume=at<2&&seconds>=2
      const step=movement(last,sample,now,seconds)
      if(step.elapsed>0){
        at=seconds
        intervals=union([...intervals,[last.seconds,at]],duration)
        dirty=true
      }else if(step.cut)flush()
      last=step.point
      if(sent===null||firstResume||now-sent>=15000||last.paused||last.waiting)flush()
    }
    return {pulse,flush,cut,id:recordId}
  }
  globalThis.NekoSharedProgress={movement,connect,tracker,union,identifier}
})()
