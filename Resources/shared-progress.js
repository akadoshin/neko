// Playback receipts stay in the receiving profile. Only the resulting ordinary
// episode entry travels through the existing encrypted account sync.
;(()=>{
  'use strict'
  const same=(a,b)=>a&&b&&a.source===b.source&&a.slug===b.slug&&String(a.number)===String(b.number)
  function union(ranges,duration){
    const merged=[]
    for(const [a,b] of ranges.filter(r=>Array.isArray(r)&&r.length===2&&Number.isFinite(r[0])&&
        Number.isFinite(r[1])&&r[0]>=0&&r[0]<r[1]&&r[0]<duration&&r[1]<=duration+3).sort((x,y)=>x[0]-y[0])){
      const last=merged.at(-1)
      if(last&&a<=last[1]+.05)last[1]=Math.max(last[1],Math.min(b,duration))
      else merged.push([a,Math.min(b,duration)])
    }
    return merged.slice(-128)
  }
  const key=row=>JSON.stringify([row?.source,row?.slug,row?.number,row?.seconds,row?.seenAt,row?.restart,row?.completed])
  function connect({state,shelf,allowed,completed,historyRecord,persist,refresh}){
    return receipt=>{
      if(!receipt||!state.remember)return false
      const {recordId,undo,startedAt}=receipt
      if(typeof recordId!=='string'||!recordId||recordId.length>200)return false
      const ledger=state.sharedProgress ||= []
      const found=ledger.find(r=>r.id===recordId)
      if(undo&&!found)return false
      const item=found?.item??receipt.item
      if(!allowed(item)||!/^\d{1,6}(\.\d{1,3})?$/.test(item.number))return false
      const source=item.source||'jk', row={...historyRecord(item),source,number:String(item.number)}
      const before=state.history.find(p=>same(row,p))
      const t=Number(startedAt)||Date.now()
      const current=ledger.filter(p=>same(p.item,row))
      const last=current.at(-1)
      // A manual reset, deletion or a new solo viewing after a session is authoritative.
      if(last&&last.signature!==key(before)){
        if(found||before?.seenAt>t)return false
        state.sharedProgress=ledger.filter(r=>!same(r.item,row))
        return connect({state,shelf,allowed,completed,historyRecord,persist,refresh})(receipt)
      }
      if(!last&&before?.seenAt>t+1000)return false
      const duration=found?.duration??Number(receipt.duration)
      if(!Number.isFinite(duration)||duration<1||duration>=86400)return false
      if(before?.duration>0&&Math.abs(before.duration-duration)>3)return false
      if(!undo&&(!Array.isArray(receipt.intervals)||receipt.intervals.length>128))return false
      const intervals=undo?[]:union([...(found?.intervals||[]),...receipt.intervals],duration)
      if(!undo&&(!intervals.length||JSON.stringify(found?.intervals)===JSON.stringify(intervals)))return !!found
      const original=last?last.original:before
      const records=current.filter(r=>r.id!==recordId)
      if(!undo)records.push({id:recordId,item:row,duration,original,intervals})
      const all=union([...(original?.seconds>0?[[0,original.seconds]]:[]),...records.flatMap(r=>r.intervals)],duration)
      const covered=all.reduce((n,[a,b])=>n+b-a,0)
      const done=covered>=duration*.9
      const lastEnd=all.at(-1)?.[1]||0
      // If someone jumped into the credits, offer the first gap rather than
      // manufacturing a completed episode from a position near the end.
      const behind=all[0]?.[0]<=1?all[0][1]:0
      const proposed=done?duration:lastEnd>=Math.max(duration-12,duration*.85)?behind:lastEnd
      const seconds=Math.max(original?.seconds||0,Math.floor(proposed))
      let next=original
      if(!completed(original)&&records.length&&seconds>(original?.seconds||0)&&seconds>=2){
        next={...row,seconds,duration,completed:done,seenAt:Date.now()}
      }
      const later=state.history.find(p=>p.source===source&&p.slug===row.slug&&Number(p.number)>Number(row.number)&&!p.dismissed)
      if(next&&next!==original&&later)next.seenAt=Math.min(next.seenAt,later.seenAt-1)
      const rows=state.history.filter(p=>!same(p,row))
      if(next)rows.push(next)
      shelf.reset(rows.sort((a,b)=>(b.seenAt||0)-(a.seenAt||0)))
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
  function tracker(item,emit){
    const startedAt=Date.now(),recordId=identifier()
    let last=null,intervals=[],sent=0,at=0
    const flush=()=>{
      if(!last||!intervals.length)return
      sent=performance.now()
      emit({startedAt,recordId,item,intervals:intervals.map(r=>r.slice()),duration:last.duration,seconds:at})
    }
    function pulse(sample,now=performance.now()){
      if(!same(sample,item)||sample.privateVideo||!['media','ended'].includes(sample.mode)||!sample.duration){
        last=null;return
      }
      if(last&&!last.paused&&!last.waiting){
        const elapsed=(now-last.wall)/1000
        const distance=sample.seconds-last.seconds
        if(elapsed>0&&elapsed<8&&distance>0&&distance<=elapsed*(last.speed||1)+.6){
          at=sample.seconds
          intervals=union([...intervals,[last.seconds,at]],sample.duration)
        }
      }
      last={...sample,wall:now}
      if(now-sent>15000||sample.paused||sample.mode==='ended'||!sent)flush()
    }
    return {pulse,flush,cut(){flush();last=null},id:recordId}
  }
  globalThis.NekoSharedProgress={connect,tracker,union,identifier}
})()
