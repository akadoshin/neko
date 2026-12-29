// Live activity is a short-lived hint, never a persistent profile field.
// A cold directory starts invisible. Only an explicit heartbeat republishes
// a device, and only the normal watch flow can create or enter a room.
const liveMs=75_000,requestMs=120_000,cooldownMs=30_000
const perOwner=4,capacity=4096
const rank=new Map([['online',1],['available',2],['watching',3]])
const unavailable=()=>({ok:false,status:404,error:'unavailable'})
const invalid=()=>({ok:false,status:400,error:'invalid'})
const sameEpisode=(a,b)=>a?.source===b?.source&&a?.slug===b?.slug&&a?.number===b?.number
const visibleTo=(lease,id)=>lease&&(!lease.audience||lease.audience.has(id))
const sameAudience=(a,b)=>a===b||(a&&b&&a.size===b.size&&[...a].every(id=>b.has(id)))

export class Presence {
  // Device maps preserve the order of explicit changes, not heartbeats.
  // The separate expiry queue is renewed in insertion order, so pruning
  // only inspects expired devices and the first unexpired device.
  #owners=new Map()
  #expires=new Set()
  #timer
  #isID
  #metadata
  #maxAudience
  constructor(isID,metadata,maxAudience){
    this.#isID=isID
    this.#metadata=metadata
    this.#maxAudience=maxAudience
  }
  #remove(lease){
    if(!lease)return
    this.#expires.delete(lease)
    if(!this.#expires.size){
      clearTimeout(this.#timer)
      this.#timer=undefined
    }
    const devices=this.#owners.get(lease.owner)
    devices.delete(lease.device)
    if(!devices.size)this.#owners.delete(lease.owner)
  }
  #prune(now){
    for(const lease of this.#expires){
      if(lease.until>now)break
      this.#remove(lease)
    }
  }
  // Otherwise a quiet directory could hibernate between heartbeats after
  // just ten seconds. One shared timeout keeps the actor billable only
  // while a lease or replay guard is live, never one timer per profile.
  // Renewals stay ordered, so an early callback only checks the queue head.
  #schedule(now){
    if(this.#timer!==undefined||!this.#expires.size)return
    const next=this.#expires.values().next().value.until
    this.#timer=setTimeout(()=>{
      this.#timer=undefined
      const time=Date.now()
      this.#prune(time)
      this.#schedule(time)
    },Math.max(1,next-now))
    this.#timer.unref?.()
  }
  #visible(owner){
    let chosen
    for(const lease of this.#owners.get(owner)?.values()??[]){
      if(lease.status==='hidden')continue
      if(!chosen||rank.get(lease.status)>=rank.get(chosen.status))chosen=lease
    }
    return chosen
  }
  forget(owner){
    for(const lease of this.#owners.get(owner)?.values()??[])this.#remove(lease)
  }
  revoke(a,b,disconnect=false){
    for(const [owner,peer] of [[a,b],[b,a]]){
      for(const lease of this.#owners.get(owner)?.values()??[]){
        lease.offers.delete(peer)
        if(disconnect)lease.audience?.delete(peer)
      }
    }
  }
  #episode(raw){
    const item=this.#metadata(raw?.presentation==='movie'?{...raw,presentation:'film'}:raw)
    if(!item?.number||item.title.length>160)return
    const {source,slug,title,number,year,presentation}=item
    return {source,slug,title,number,...(year&&{year}),...(presentation&&{presentation})}
  }
  #publish(owner,activity,now,audience){
    const {device,status,seq}=activity
    const prior=this.#owners.get(owner)?.get(device)
    const hidden=status==='hidden'
    // Hiding clears all content and grants. Keep only the device's last
    // sequence for one lease, even when hide arrives before the first pulse.
    if(hidden&&seq===undefined){this.#remove(prior);return}
    const watching=status==='watching'
    const item=watching?this.#episode(activity.item):undefined
    if((!hidden&&!rank.has(status))||(watching&&!item)){
      // A malformed or private replacement must not leave an old title up.
      this.#publish(owner,{device,status:'hidden',seq},now)
      return invalid()
    }
    const canAsk=watching&&activity.canAsk===true
    let lease=prior
    if(!prior||status!==prior.status||canAsk!==prior.canAsk||
       !sameEpisode(item,prior.item)||!sameAudience(audience,prior.audience)){
      const shown=this.#visible(owner)
      const devices=this.#owners.get(owner)??new Map()
      // Allow a few recently hidden devices alongside the active ones.
      const newScreen=!hidden&&(!prior||prior.status==='hidden')
      if((!prior&&(devices.size>=2*perOwner||this.#expires.size>=capacity))||
         (newScreen&&devices.size>=perOwner&&[...devices.values()].filter(d=>d.status!=='hidden').length>=perOwner))
        return {ok:false,status:429,error:'limit'}
      this.#remove(prior)
      lease={owner,device,status,canAsk,audience,offers:new Map()}
      devices.set(device,lease)
      this.#owners.set(owner,devices)
      if(shown&&shown!==this.#visible(owner))shown.offers.clear()
    }
    lease.item=item
    lease.seq=seq
    lease.until=now+liveMs
    this.#expires.delete(lease)
    this.#expires.add(lease)
    this.#schedule(now)
  }

  // An offer belongs to exactly one viewer and one visible episode.
  // A second delivery of a pending ask neither alerts twice nor extends it.
  #offer(lease,viewer,now,create=false){
    if(!lease?.canAsk||!visibleTo(lease,viewer))return
    let slot=lease.offers.get(viewer)
    if(slot?.until<=now){
      lease.offers.delete(viewer)
      slot=null
    }
    if(!slot&&create){
      slot={token:crypto.randomUUID()}
      lease.offers.set(viewer,slot)
    }
    return slot?.token?slot:undefined
  }
  #ask(owner,data,peers,now){
    if(!this.#isID(data.token)||!this.#isID(data.peer))return invalid()
    if(!peers.some(p=>p.id===data.peer&&!p.muted))return unavailable()
    const slot=this.#offer(this.#visible(data.peer),owner,now)
    if(slot?.token!==data.token)return unavailable()
    if(!slot.id){
      slot.id=crypto.randomUUID()
      slot.until=now+requestMs
    }
  }
  #dismiss(owner,device,id,peers,now){
    if(!this.#isID(id))return invalid()
    const mine=this.#visible(owner)
    for(const peer of peers){
      if(peer.muted)continue
      const other=this.#visible(peer.id)
      if(mine?.device===device&&this.#offer(mine,peer.id,now)?.id===id){
        mine.offers.set(peer.id,{until:now+cooldownMs})
        return
      }
      if(this.#offer(other,owner,now)?.id===id){
        other.offers.set(owner,{until:now+cooldownMs})
        return
      }
    }
    return unavailable()
  }
  // A room uses a fresh device ID of its own. Check the original presence
  // device separately before admitting the single peer named in the request.
  authorize(owner,data,now){
    this.#prune(now)
    const grant=data.joinRequest
    if(!this.#isID(grant?.id)||!this.#isID(grant.device)||data.mode!=='group'||
       !Array.isArray(data.peers)||data.peers.length!==1)return false
    const mine=this.#visible(owner)
    return mine?.device===grant.device&&sameEpisode(mine.item,data.item)&&
      this.#offer(mine,data.peers[0],now)?.id===grant.id
  }
  started(owner,device,now){
    const {seq,audience}=this.#owners.get(owner).get(device)
    this.#publish(owner,{status:'online',device,seq},now,audience)
  }
  dispatch(owner,data,contacts,now){
    this.#prune(now)
    const {activity,op}=data
    const device=data.device??activity?.device
    if(device!==undefined&&!this.#isID(device))return invalid()
    let peers
    if(activity!==undefined){
      if(!activity||!this.#isID(activity.device)||device!==activity.device||
         !['presence','state'].includes(op))return invalid()
      const {seq}=activity
      if(seq!==undefined&&(!Number.isSafeInteger(seq)||seq<1))return invalid()
      const seen=this.#owners.get(owner)?.get(device)?.seq
      // Older apps omit seq. A sequenced session cannot be downgraded
      // by a delayed request, and an exact retry cannot extend visibility.
      if(seen===undefined||seq>seen){
        const selected=activity.audience
        let audience
        if(selected!==undefined){
          if(!Array.isArray(selected)||selected.length>this.#maxAudience||
             !selected.every(this.#isID)||new Set(selected).size!==selected.length){
            this.#publish(owner,{device,status:'hidden',seq},now)
            return invalid()
          }
          if(activity.status!=='hidden'){
            // Missing means all contacts. An empty intersection means no
            // viewers, even if a selected stranger becomes a friend later.
            peers=contacts()
            const linked=new Set(peers.map(p=>p.id))
            audience=new Set(selected.filter(id=>linked.has(id)))
          }
        }
        const failure=this.#publish(owner,activity,now,audience)
        if(failure)return failure
      }
    }
    peers??=this.#owners.size?contacts():[]
    if(op==='joinAsk'||op==='joinDismiss'){
      const failure=op==='joinAsk'?this.#ask(owner,data,peers,now):this.#dismiss(owner,device,data.id,peers,now)
      if(failure)return failure
    }
    const people=[],incoming=[],outgoing=[]
    const mine=this.#visible(owner)
    for(const peer of peers){
      const {id,muted}=peer
      if(!muted&&mine?.device===device){
        const ask=this.#offer(mine,id,now)
        if(ask?.id)incoming.push({id:ask.id,from:id,ttl:Math.min(ask.until,mine.until)-now})
      }
      // Pick the profile's active device before enforcing its audience.
      // Never fall back to another screen for an excluded viewer.
      const other=this.#visible(id)
      if(!visibleTo(other,owner))continue
      const offer=!muted&&this.#offer(other,owner,now,true)
      const card={id,status:other.status,canAsk:!!offer,ttl:other.until-now}
      if(other.item)card.item={...other.item}
      if(offer){
        card.token=offer.token
        if(offer.id)outgoing.push({id:offer.id,to:id,ttl:Math.min(offer.until,other.until)-now})
      }
      people.push(card)
    }
    return {ok:true,status:200,presence:{canSelect:true,people,incoming,outgoing}}
  }
}
