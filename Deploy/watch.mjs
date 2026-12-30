// Commands are serialized in the authenticated social object's SQLite transaction.
// The server orders controls. Players choose their own media and report readiness.
// Never persist connection channels or chat. After hibernation the clock freezes
// at its last checkpoint until invited members come back.
const minute=60000,day=1440*minute,timeout=8000,ttl=10*minute,introMs=3000
const features=Object.freeze({change:true,react:true,countdown:true,breaks:true,reply:true,intent:true})
const rooms=new WeakSet(),uid=()=>crypto.randomUUID()
const isID=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
const clean=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|neko1-|https?:|www\.|wss?:/i.test(v)?v.trim():''
const seconds=n=>Number.isFinite(n)&&n>=0&&n<=86400
const episode=n=>typeof n==='string'&&/^\d{1,6}(?:\.\d{1,3})?$/.test(n)
const ok=fields=>({status:200,ok:true,...fields})
const fail=(error='bad_watch',status=400)=>({status,ok:false,error})
const gone=()=>fail('room_unavailable',404)
const reaction=new Set('heart laugh wow cry hug fire kiss blush sleepy nervous cool dizzy'.split(' '))
function show(r){
  if(!r||typeof r!=='object'||!['jk','av','tio'].includes(r.source)||typeof r.slug!=='string'||
    !/^[\w.-]{1,180}$/.test(r.slug)||!/[A-Za-z0-9]/.test(r.slug)||!episode(r.number)||
    r.privateVideo||r.hidden||r.isAdult||r.adult||r.private||r.local||r.offline||
    Array.isArray(r.genres)&&r.genres.some(g=>/^(adultos?|hentai|18\+)$/i.test(g))||!clean(r.title,160))return
  const item={title:r.title.trim(),source:r.source,slug:r.slug,number:r.number}
  if(['film','movie','series','single','parts'].includes(r.presentation))item.presentation=r.presentation
  if(typeof r.id==='string'&&/^\d{1,10}$/.test(r.id))item.id=r.id
  if(Number.isInteger(r.year)&&r.year>1890&&r.year<2200)item.year=r.year
  if(episode(r.next))item.next=r.next
  if(episode(r.prev))item.prev=r.prev
  return item
}
function connection(ctx){
  const sql=ctx.storage.sql
  if(!rooms.has(sql)){
    sql.exec('CREATE TABLE IF NOT EXISTS watch_rooms(id TEXT PRIMARY KEY, body TEXT NOT NULL, expires INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS watch_links(profile TEXT, room TEXT, PRIMARY KEY(profile,room))')
    sql.exec('CREATE INDEX IF NOT EXISTS watch_link_room ON watch_links(room)')
    sql.exec('CREATE INDEX IF NOT EXISTS watch_ttl ON watch_rooms(expires)')
    sql.exec('CREATE TABLE IF NOT EXISTS watch_marks(a TEXT,b TEXT,show TEXT,room TEXT,body TEXT,at INTEGER,PRIMARY KEY(a,b,show))')
    sql.exec('CREATE INDEX IF NOT EXISTS watch_marks_peer ON watch_marks(b,at)')
    sql.exec('CREATE TABLE IF NOT EXISTS watch_receipts(id TEXT PRIMARY KEY, sender TEXT, target TEXT, body TEXT, accepted INTEGER,expires INTEGER)')
    sql.exec('CREATE INDEX IF NOT EXISTS watch_sent ON watch_receipts(sender,expires)')
    sql.exec('CREATE INDEX IF NOT EXISTS watch_received ON watch_receipts(target,expires)')
    sql.exec('CREATE INDEX IF NOT EXISTS watch_receipt_ttl ON watch_receipts(expires)')
    rooms.add(sql)
  }
  return (sqlText,...args)=>Array.from(sql.exec(sqlText,...args))
}
const cacheKey=id=>'watch:'+id
const bump=(ctx,r)=>r.members.forEach(m=>ctx.bump(m.id))
// Room activity extends the connection deadline, never the original offer.
// Mark the transition on the existing checkpoint so a restart cannot recount it.
function expireInvites(ctx,r){
  if(r.invitesClosed||ctx.now<r.created+ttl)return
  r.invitesClosed=true
  const open=r.members.filter(m=>!m.device).length
  if(open){
    ctx.note?.('watchExpired',open)
    for(const member of r.members)if(!member.device)ctx.bump(member.id)
  }
}
// Polling while waiting alone must not silently renew an invitation.
const waitingAlone=r=>r.lobby&&!r.members.some(m=>m.id!==r.host&&m.device)
const expires=r=>(waitingAlone(r)?r.created:r.saved)+ttl
function save(ctx,q,r){
  expireInvites(ctx,r)
  r.saved=ctx.now
  const {messages,chatRevision,startAt,next,...data}=r
  q('INSERT OR REPLACE INTO watch_rooms VALUES(?,?,?)',r.id,JSON.stringify(data),expires(r))
  ctx.ephemeral.set(cacheKey(r.id),r)
}
function read(ctx,q,id){
  const cached=ctx.ephemeral.get(cacheKey(id))
  if(cached){
    if(expires(cached)>ctx.now)return cached
    destroy(ctx,q,id)
    return
  }
  const row=q('SELECT body FROM watch_rooms WHERE id=? AND expires>?',id,ctx.now)[0]
  if(!row)return
  const r=JSON.parse(row.body)
  r.at=ctx.now;r.paused=true;r.messages=[];r.next=null
  for(const member of r.members){
    member.seen=0;member.ended=false
    delete member.vote
  }
  ctx.ephemeral.set(cacheKey(id),r)
  return r
}
function destroy(ctx,q,id){
  for(const row of q('SELECT profile FROM watch_links WHERE room=?',id))ctx.bump(row.profile)
  q('DELETE FROM watch_links WHERE room=?',id)
  const [prior]=q('DELETE FROM watch_rooms WHERE id=? RETURNING body',id)
  if(prior)expireInvites(ctx,ctx.ephemeral.get(cacheKey(id))??JSON.parse(prior.body))
  ctx.ephemeral.delete(cacheKey(id))
}
function prune(ctx,q,force=false){
  const last=ctx.ephemeral.get('watch-cleanup')
  if(!force&&last&&last+minute>ctx.now)return
  ctx.ephemeral.set('watch-cleanup',ctx.now)
  for(const row of q('SELECT id FROM watch_rooms WHERE expires<=? LIMIT 48',ctx.now))destroy(ctx,q,row.id)
  q('DELETE FROM watch_receipts WHERE id IN (SELECT id FROM watch_receipts WHERE expires<=? LIMIT 96)',ctx.now)
}
export function watchCleanup(ctx){
  const q=connection(ctx)
  prune(ctx,q,true)
  return q('SELECT MIN(expires) deadline FROM watch_rooms')[0].deadline
}
// Observe connectivity only. A checkpoint can confirm an outstanding offer,
// never a heartbeat after hibernation. Do not wake, prune or refresh a room.
export function watchPopulation(ctx){
  const totals={liveRooms:0,liveMembers:0,roomInvites:0}
  const unavailable={liveRooms:null,liveMembers:null,roomInvites:null}
  const sql=ctx.storage.sql,maxRooms=128
  try{
    if(!rooms.has(sql)&&!Array.from(sql.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='watch_rooms'")).length)return totals
    const active=Array.from(sql.exec('SELECT id FROM watch_rooms WHERE expires>? ORDER BY expires LIMIT ?',ctx.now,maxRooms+1))
    if(active.length>maxRooms)return unavailable
    for(const {id} of active){
      const live=ctx.ephemeral.get(cacheKey(id))
      const room=live??JSON.parse(Array.from(sql.exec('SELECT body FROM watch_rooms WHERE id=?',id))[0].body)
      let joined=0
      for(const m of room.members){
        if(m.device){
          if(live&&m.seen>0&&m.seen<=ctx.now&&m.seen+timeout>=ctx.now)joined++
        }else if(!room.invitesClosed&&room.created+ttl>ctx.now&&!ctx.muted(m.id,room.host))totals.roomInvites++
      }
      if(joined>=2){totals.liveRooms++;totals.liveMembers+=joined}
    }
    return totals
  }catch{return unavailable}
}
const userRooms=(ctx,q,id)=>q('SELECT room FROM watch_links WHERE profile=? LIMIT 16',id)
  .map(row=>read(ctx,q,row.room)).filter(Boolean)
const authorized=(ctx,r)=>r.members.every((m,i)=>!i||ctx.allowed(r.host,m.id)&&
  !r.members.some((other,j)=>j<i&&ctx.blocked(m.id,other.id)))
const person=(ctx,id)=>ctx.user(id)?.name||'Neko'
function member(id,device,at,consent,companion){
  return {id,device,seen:at,consent,ready:companion,waiting:false,ended:false,intervals:[],position:0}
}
const present=(m,now)=>!!m.device&&m.seen>0&&m.seen+timeout>=now
const participating=(r,id,now)=>r.members.some(m=>m.id===id&&present(m,now))

const accepted=r=>r.members.filter(m=>m.device)
// A sofa companion controls the host player. Suspending its phone must not
// stall the decoder, count unseen intervals or change a guest's consent.
const drivesClock=(r,m)=>r.mode!=='sofa'||m.id===r.host
function blocked(r,now){
  const joined=accepted(r)
  return joined.length<2?'alone':joined.some(m=>drivesClock(r,m)&&m.seen+timeout<now)?'away':
    joined.some(m=>m.mismatch)?'edition':joined.some(m=>!m.ready||m.waiting||m.seekRevision)?'loading':''
}
function hold(r,now){
  if(r.lobby)return 'lobby'
  return blocked(r,now)||(r.startAt>now?'countdown':'')
}
// A break belongs to this live member object only. Its return capability
// never enters SQLite, and any later transport revision supersedes it.
const breaks=new WeakMap()
// One decision per active device and turn. Neither the decision nor the
// proposed next episode is a durable preference or a watch-history record.
const decisions=new WeakMap()
const voted=m=>decisions.get(m)?.value==='next'
function decide(r,m,value,proposal){
  if(value)decisions.set(m,{value,proposal})
  else decisions.delete(m)
  if(m.id===r.host&&value!=='next')r.next=null
}
function resetDecision(r,m){
  decide(r,m,'')
  m.ended=false
}
function readyForNext(r,now){
  return r.next&&!hold(r,now)&&accepted(r).every(m=>
    present(m,now)&&voted(m)&&!activeBreak(m,now))&&canReceive(r,r.next)
}
function activeBreak(m,now){
  const current=breaks.get(m)
  if(current?.expires>now)return current
}
function disableResume(r){
  for(const v of r.members){
    const current=breaks.get(v)
    if(current)current.revision=null
  }
}
function readyToResume(r,now){
  return r.duration>r.seconds&&!r.intro&&!hold(r,now)&&!accepted(r).some(v=>v.ended)
}
function canResume(r,current,now){
  return current.revision===r.revision&&r.paused&&readyToResume(r,now)
}
function visibleMessage(r,m,key,now){
  return r.messages.find(msg=>msg.key===key&&msg.time>now-ttl&&(m.continuous||msg.turn===r.turn))
}
// The last ready decoder arms one absolute deadline. Polling must not move
// it, and neither loading time nor the countdown should enter watch history.
function arm(r,now){
  if(!r.intro)return
  if(r.paused||!r.duration||blocked(r,now))r.startAt=0
  else if(!r.startAt)r.startAt=now+introMs
}
function add(m,a,b){
  const recent=m.intervals.at(-1)
  if(recent&&Math.abs(recent[1]-a)<0.002)recent[1]=b
  else if(m.intervals.length<128)m.intervals.push([a,b])
  else return
  m.position=b
}
function advance(r,now){
  // Never credit a gap, a seek, a full pause or an unconfirmed connection.
  const until=Math.min(now,...accepted(r).filter(m=>drivesClock(r,m)).map(m=>m.seen+timeout))
  if(r.intro&&r.startAt&&until>=r.startAt){
    r.at=Math.max(r.at,r.startAt)
    r.startAt=0
    r.intro=false
  }else if(r.intro&&until<now)r.startAt=0
  if(!r.intro&&r.duration&&!r.paused&&!blocked(r,r.at)&&until>r.at){
    const before=r.seconds
    r.seconds=Math.min(r.duration,before+(until-r.at)*r.speed/1000)
    if(r.seconds>before)for(const m of accepted(r))if(m.consent&&!m.ended){
      const limit=drivesClock(r,m)?until:Math.min(until,m.seen+timeout)
      const end=Math.min(r.seconds,m.duration||r.duration,before+Math.max(0,limit-r.at)*r.speed/1000)
      if(end>before)add(m,before,end)
    }
    if(r.seconds>=r.duration)r.paused=true
  }
  r.at=now
}
function mark(ctx,q,a,b,item,room,position){
  if(!position||!ctx.allowed(a,b))return
  if(a>b)[a,b]=[b,a]
  q('INSERT OR REPLACE INTO watch_marks VALUES(?,?,?,?,?,?)',a,b,item.source+'/'+item.slug,room,JSON.stringify({item,seconds:position}),ctx.now)
  q('DELETE FROM watch_marks WHERE rowid IN (SELECT rowid FROM watch_marks WHERE a=? AND b=? ORDER BY at DESC LIMIT -1 OFFSET 12)',a,b)
  ctx.bump(a);ctx.bump(b)
}
function checkpoint(ctx,q,r){
  if(!r.members[0].consent||!r.members[0].position)return
  for(const m of r.members.slice(1))if(m.consent&&m.position)mark(ctx,q,r.host,m.id,r.item,r.id,m.position)
}
function progress(r,m){
  if(!m.consent||!m.intervals.length)return null
  return {startedAt:r.started,room:r.id,recordId:r.turn,item:r.item,seconds:m.position,duration:r.duration,intervals:m.intervals}
}
// A paired TV can prepare the adjacent episode, but not an arbitrary title.
function canReceive(r,item){
  return accepted(r).every(v=>v.receiverNext==null||(
    item.source===r.item.source&&item.slug===r.item.slug&&item.number===v.receiverNext))
}
function changeTurn(ctx,q,r,item,seconds){
  checkpoint(ctx,q,r)
  for(const v of r.members){
    breaks.delete(v)
    // A skipped loading screen must not erase the last real viewing receipt
    // before slower devices can retrieve it.
    v.previous=v.consent?(progress(r,v)||v.previous||null):null
    v.ready=r.mode==='sofa'&&v.id!==r.host
    resetDecision(r,v)
    v.duration=0;v.intervals=[];v.position=0
    v.waiting=false;v.mismatch=false
    v.seekRevision=seconds&&v.device&&v.syncSeek?r.revision+1:0
  }
  r.item=item;r.next=null;r.seconds=seconds;r.duration=0;r.turn=uid();r.started=ctx.now
  r.paused=false;r.intro=!!r.countdown;r.startAt=0;r.revision++
  bump(ctx,r)
  if(!r.lobby)ctx.note?.('watchNext')
  r.lobby=false
}
function offer(ctx,r){
  return {lobby:!!r.lobby,...(r.created+ttl>ctx.now&&r.members.some(v=>!v.device)?{expiresAt:r.created+ttl}:{})}
}
function view(ctx,r,m){
  return {room:r.id,mode:r.mode,host:r.host,me:m.id,consent:m.consent,turn:r.turn,features,...offer(ctx,r),
    serverNow:ctx.now,countdownMs:Math.max(0,(r.startAt||0)-ctx.now),
    item:r.item,seconds:r.seconds,duration:r.duration,speed:r.speed,paused:r.paused,
    revision:r.revision,seekRevision:m.seekRevision||0,holding:hold(r,ctx.now),
    progress:progress(r,m),previous:m.consent&&m.previous||null,
    next:present(r.members[0],ctx.now)?r.next:null,
    members:r.members.filter(v=>v.device||r.created+ttl>ctx.now).map(v=>{
      const profile=ctx.user(v.id),current=activeBreak(v,ctx.now),online=present(v,ctx.now)
      const decision=online?decisions.get(v):null
      return {id:v.id,name:profile?.name||'Neko',avatar:profile?.avatar,joined:!!v.device,ready:v.ready,
        online,away:!!v.device&&!online,vote:decision?.value==='next',
        intent:decision?.value==='next'?'':decision?.value||'',
        ...(decision?.proposal?{proposal:decision.proposal}:{}),
        waiting:online&&!!v.waiting,mismatch:online&&!!v.mismatch,ended:online&&v.ended===true,
        ...(current?{break:{key:current.key,paused:current.paused,canResume:canResume(r,current,ctx.now)}}:{})}
    }),
    // Older viewers treat every scene button and reaction as belonging to
    // the current episode. Never send them a previous episode's controls.
    messages:r.messages.filter(msg=>msg.time>ctx.now-ttl&&(m.continuous||msg.turn===r.turn))}
}
// Only a member's last acknowledged snapshot can be a delta base. The
// snapshot belongs to the in-memory connection, never the SQLite room. A lost
// response, device change or process restart falls back to a complete view.
const snapshots=new WeakMap()
function response(ctx,r,m,p){
  const state=view(ctx,r,m)
  if(!Number.isSafeInteger(p.since)||p.since<0){
    snapshots.delete(m)
    return ok({state})
  }
  const {seconds,paused,revision,seekRevision,holding,progress,messages,previous,serverNow,countdownMs,...header}=state
  // Reactions can edit the middle of an otherwise unchanged chat window.
  const signature=JSON.stringify([header,r.chatRevision,messages.length,messages[0]?.key,messages.at(-1)?.key])
  const prior=snapshots.get(m)
  snapshots.set(m,{seq:m.seq,device:m.device,signature})
  if(!prior||prior.seq!==p.since||prior.device!==m.device||prior.signature!==signature||
    p.turn!==r.turn)return ok({state:{...state,seq:m.seq}})
  return ok({state:{room:r.id,turn:r.turn,seq:m.seq,base:p.since,seconds,paused,revision,seekRevision,holding,serverNow,countdownMs,
    progress:progress&&{startedAt:r.started,seconds:m.position,intervals:m.intervals}}})
}
function forget(ctx,q,r,m){
  expireInvites(ctx,r)
  if(m.id===r.host){destroy(ctx,q,r.id);return}
  disableResume(r)
  r.members=r.members.filter(v=>v!==m)
  // Losing a participant must not turn a split vote into playback.
  if(m.device)for(const peer of r.members)if(voted(peer))decide(r,peer,'')
  r.messages=r.messages.filter(msg=>msg.id!==m.id)
  for(const msg of r.messages)if(msg.reactions)msg.reactions=msg.reactions.filter(v=>v.id!==m.id)
  ctx.bump(m.id)
  q('DELETE FROM watch_links WHERE profile=? AND room=?',m.id,r.id)
  if(r.members.length<2||(waitingAlone(r)&&r.invitesClosed)){destroy(ctx,q,r.id);return}
  r.paused=true;arm(r,ctx.now)
  save(ctx,q,r);bump(ctx,r)
}
export function watchRevoke(ctx,peer){
  const q=connection(ctx)
  for(const {room} of q('SELECT room FROM watch_links WHERE profile=?',ctx.id)){
    if(!peer||q('SELECT 1 FROM watch_links WHERE room=? AND profile=?',room,peer).length)destroy(ctx,q,room)
  }
  const ids=peer?[ctx.id,peer,peer,ctx.id]:[ctx.id,ctx.id]
  q('DELETE FROM watch_marks WHERE '+(peer?'(a=? AND b=?) OR (a=? AND b=?)':'a=? OR b=?'),...ids)
  q('DELETE FROM watch_receipts WHERE '+(peer?'(sender=? AND target=?) OR (sender=? AND target=?)':'sender=? OR target=?'),...ids)
}
export function watchInbox(ctx){
  const q=connection(ctx),invites=[],live=[],pending=[],recent=[]
  prune(ctx,q)
  for(const r of userRooms(ctx,q,ctx.id)){
    if(!authorized(ctx,r))continue
    const m=r.members.find(m=>m.id===ctx.id)
    if(!m||!m.device&&(r.created+ttl<=ctx.now||ctx.muted(ctx.id,r.host)))continue
    const collection=m.device?live:invites
    collection.push({room:r.id,mode:r.mode,from:r.host,name:person(ctx,r.host),item:r.item,...offer(ctx,r),companion:r.mode==='sofa'&&r.host!==ctx.id})
  }
  const markers=q('SELECT a,b,body,at FROM watch_marks WHERE a=? OR b=? ORDER BY at DESC LIMIT 40',ctx.id,ctx.id)
    .map(row=>({...JSON.parse(row.body),at:row.at,peer:row.a===ctx.id?row.b:row.a})).filter(row=>ctx.allowed(ctx.id,row.peer))
  for(const row of q('SELECT * FROM watch_receipts WHERE target=? AND expires>? ORDER BY expires DESC LIMIT 24',ctx.id,ctx.now)){
    if(!ctx.allowed(ctx.id,row.sender)||ctx.muted(ctx.id,row.sender))continue
    const list=row.accepted?recent:pending
    list.push({...JSON.parse(row.body),room:row.id,recordId:row.id,from:row.sender,name:person(ctx,row.sender),type:'receipt'})
  }
  return {invites,live,pending,recent,markers}
}
function receipt(ctx,q,p){
  if(p.op==='watch.propose'){
    const item=show(p.item)
    if(!item||!isID(p.peer)||p.peer===ctx.id||!seconds(p.start)||!seconds(p.seconds)||!seconds(p.duration)||
      p.start>=p.seconds||p.seconds>p.duration)return fail()
    if(!ctx.allowed(ctx.id,p.peer)||ctx.muted(p.peer,ctx.id))return gone()
    if(q('SELECT id FROM watch_receipts WHERE (sender=? OR target=?) AND expires>? LIMIT 24',ctx.id,p.peer,ctx.now).length>=24)return fail('limit',429)
    const id=uid(),record={item,start:p.start,seconds:p.seconds,duration:p.duration,startedAt:ctx.now}
    q('INSERT INTO watch_receipts VALUES(?,?,?,?,0,?)',id,ctx.id,p.peer,JSON.stringify(record),ctx.now+7*day)
    ctx.bump(p.peer)
    return ok({room:id})
  }
  if(!isID(p.room))return fail()
  const row=q('SELECT * FROM watch_receipts WHERE id=? AND target=? AND expires>?',p.room,ctx.id,ctx.now)[0]
  if(!row||!ctx.allowed(ctx.id,row.sender))return gone()
  const data=JSON.parse(row.body)
  if(p.op==='watch.undo'||p.op==='watch.reject'){
    if(!!row.accepted!==(p.op==='watch.undo'))return gone()
    q('DELETE FROM watch_receipts WHERE id=?',row.id)
    q('DELETE FROM watch_marks WHERE room=?',row.id)
    ctx.bump(ctx.id);ctx.bump(row.sender)
    return ok({recordId:row.id})
  }
  if(!row.accepted){
    if(!seconds(p.start)||!seconds(p.seconds)||p.start>=p.seconds||p.seconds>data.duration)return fail()
    data.start=p.start;data.seconds=p.seconds
    q('UPDATE watch_receipts SET accepted=1,body=? WHERE id=?',JSON.stringify(data),row.id)
    mark(ctx,q,ctx.id,row.sender,data.item,row.id,p.seconds)
  }
  return ok({progress:{...data,room:row.id,recordId:row.id,intervals:[[data.start,data.seconds]]}})
}


// Both accepting from the inbox and crossing two invites must perform the
// same membership, device ownership, history and availability checks.
function join(ctx,q,p,r,m){
  if(r.lobby&&(!r.item||m.id===r.host)&&p.lobby!==true)return fail('upgrade_required',409)
  if(m.device&&m.device!==p.device&&present(m,ctx.now))return fail('already_live',409)
  if(!m.device&&(r.created+ttl<=ctx.now||ctx.muted(ctx.id,r.host)))return gone()
  if(userRooms(ctx,q,ctx.id).some(other=>other.id!==r.id&&participating(other,ctx.id,ctx.now)))
    return fail('already_live',409)
  if(!m.device){
    ctx.note?.('watchAccept')
    if(!r.paired&&accepted(r).length===1)ctx.note?.('watchPaired')
    r.paired=true
  }
  disableResume(r)
  if(m.device!==p.device){m.seq=0;breaks.delete(m)}
  snapshots.delete(m)
  advance(r,ctx.now)
  if(m.device!==p.device||!present(m,ctx.now)){
    resetDecision(r,m)
    m.duration=0;m.mismatch=false
  }
  m.device=p.device;m.seen=ctx.now;m.consent=p.consent===true;m.continuous=p.countdown===true
  m.legacyLobby=r.lobby&&p.lobby!==true
  m.ready=r.mode==='sofa'&&m.id!==r.host;m.waiting=false;m.syncSeek=false;m.seekRevision=0;m.receiverNext=null
  arm(r,ctx.now)
  save(ctx,q,r);bump(ctx,r)
  return ok({state:view(ctx,r,m)})
}

function start(ctx,q,p){
  const lobby=p.lobby===true
  const item=p.item==null&&lobby?null:show(p.item)
  const position=lobby&&p.seconds===undefined?0:p.seconds
  if(p.lobby!==undefined&&typeof p.lobby!=='boolean')return fail()
  if(item===undefined||!['group','sofa'].includes(p.mode)||!seconds(position)||(!item&&position!==0)||
    !Array.isArray(p.peers)||!p.peers.length||p.peers.length>3||
    new Set([ctx.id,...p.peers]).size!==p.peers.length+1||!p.peers.every(isID))return fail()
  const peers=[ctx.id,...p.peers]
  for(const [i,key] of peers.entries()){
    if(i&&(!ctx.allowed(ctx.id,key)||ctx.muted(key,ctx.id)||peers.slice(0,i).some(v=>ctx.blocked(v,key))))return gone()
  }
  const mine=userRooms(ctx,q,ctx.id)
  const live=mine.find(r=>participating(r,ctx.id,ctx.now))
  // A retransmission may have lost its first response. Never replace a
  // member's consent, the host, or a title just because a request was retried.
  if(lobby){
    const prior=mine.find(r=>r.lobby&&r.mode===p.mode&&r.members.length===peers.length&&
      r.members.every(m=>peers.includes(m.id))&&r.members.some(m=>m.id===ctx.id&&m.device))
    if(prior){
      if(!authorized(ctx,prior))return gone()
      const me=prior.members.find(v=>v.id===ctx.id)
      if(me.device!==p.device||live&&live!==prior)return fail('already_live',409)
      me.seen=ctx.now
      return ok({state:view(ctx,prior,me),merged:prior.host!==ctx.id})
    }
  }
  if(live)return fail('already_live',409)
  // A reciprocal invitation is consent to join exactly one private pair.
  // Never admit a sender to a larger room, switch screens, change a live
  // episode, or reinterpret permission tied to a presence request.
  if(p.peers.length===1){
    const other=mine.find(r=>r.host===p.peers[0]&&r.created+ttl>ctx.now&&r.members.some(m=>m.id===ctx.id&&!m.device))
    if(other&&(lobby||other.lobby)){
      if(!authorized(ctx,other)||ctx.muted(ctx.id,other.host))return gone()
      if(!lobby||!other.lobby||!other.pairInvite||other.mode!==p.mode||p.joinRequest||
         userRooms(ctx,q,other.host).some(r=>r.id!==other.id&&participating(r,other.host,ctx.now)))
        return fail('invitation_conflict',409)
      const result=join(ctx,q,p,other,other.members.find(m=>m.id===ctx.id))
      return result.ok?{...result,merged:true}:result
    }
  }
  if(mine.length>=8||p.peers.some(key=>userRooms(ctx,q,key).length>=8))return fail('room_limit',429)
  const id=uid(),countdown=p.countdown===true
  const r={id,host:ctx.id,mode:p.mode,lobby,pairInvite:lobby&&peers.length===2,item,created:ctx.now,started:ctx.now,turn:uid(),at:ctx.now,
    seconds:position,duration:0,speed:1,revision:1,paused:lobby||!countdown,countdown,intro:!lobby&&countdown,messages:[],next:null,
    members:peers.map((key,i)=>member(key,i?null:p.device,i?0:ctx.now,!i&&p.consent===true,false))}
  r.members[0].continuous=countdown
  for(const key of peers)q('INSERT INTO watch_links VALUES(?,?)',key,id)
  save(ctx,q,r);bump(ctx,r)
  ctx.note?.(r.mode==='sofa'?'watchSofa':'watchGroup')
  ctx.note?.('watchInvite',p.peers.length)
  ctx.announce?.(p.peers)
  return ok({state:view(ctx,r,r.members[0])})
}
export function watch(ctx,p){
  const q=connection(ctx)
  prune(ctx,q)
  if(['watch.propose','watch.accept','watch.reject','watch.undo'].includes(p.op))return receipt(ctx,q,p)
  if(!isID(p.device))return fail()
  if(p.op==='watch.start')return start(ctx,q,p)
  if(!isID(p.room))return fail()
  const r=read(ctx,q,p.room)
  const m=r?.members.find(v=>v.id===ctx.id)
  if(!m||!authorized(ctx,r))return gone()
  const host=m.id===r.host,companion=!host&&r.mode==='sofa'
  if(p.op==='watch.decline'&&!m.device){
    forget(ctx,q,r,m)
    if(!r.invitesClosed)ctx.note?.('watchDecline')
    return ok({left:true})
  }
  if(p.op==='watch.join')return join(ctx,q,p,r,m)
  if(!m.device||m.device!==p.device)return gone()
  if(p.op!=='watch.poll'&&p.op!=='watch.leave'&&p.turn!==r.turn)return fail('episode_changed',409)
  if(!Number.isSafeInteger(p.seq)||p.seq<1)return fail()
  if(p.seq<=(m.seq||0))return ok({state:view(ctx,r,m)})
  if(!['watch.poll','watch.control','watch.vote','watch.intent','watch.chat','watch.react','watch.change','watch.begin','watch.leave','watch.consent'].includes(p.op))return fail()
  const choice=p.op==='watch.intent'
  if(choice&&!['','choose','done'].includes(p.intent))return fail()
  let proposal
  if(choice&&p.proposal!==undefined){
    if(p.intent!=='choose')return fail()
    proposal=show(p.proposal)
    if(!proposal)return fail()
  }
  if(r.lobby&&(choice||p.op==='watch.control'||p.op==='watch.vote'||
     p.op==='watch.chat'&&!['chat','reaction'].includes(p.type)))return fail()
  let item,message
  const begin=p.op==='watch.begin'
  if(begin||p.op==='watch.change'){
    if(!host||begin&&!r.lobby)return fail()
    item=begin?r.item:show(p.item)
    if(begin&&!item)return fail('missing_item')
    if(!item||!begin&&!seconds(p.seconds))return fail()
    if(r.lobby){
      if(!r.members.some(v=>v.id!==r.host&&present(v,ctx.now)))return fail('waiting_for_guest',409)
      if(!begin&&r.members.some(v=>v.legacyLobby))return fail('upgrade_required',409)
    }
    if(r.members.some(v=>v!==m&&present(v,ctx.now)&&decisions.get(v)?.value==='done'))return fail('member_done',409)
    if(r.duration>0&&(r.seconds>=r.duration||r.members.some(v=>v.ended))&&
        r.members.some(v=>present(v,ctx.now)&&activeBreak(v,ctx.now)))return fail('member_break',409)
    if(!canReceive(r,item))return fail('receiver_busy',409)
  }
  if(p.op==='watch.react'){
    if(!isID(p.key)||p.text!==''&&!reaction.has(p.text))return fail()
    message=visibleMessage(r,m,p.key,ctx.now)
    if(!message)return fail()
  }
  if(p.op==='watch.chat'&&p.replyTo!==undefined){
    if(p.type!=='chat'||!isID(p.replyTo))return fail()
    if(!visibleMessage(r,m,p.replyTo,ctx.now))return fail('reply_unavailable',409)
  }
  const pauseAndNotify=p.op==='watch.control'&&p.action==='away'
  const back=p.op==='watch.control'&&p.action==='back'
  const current=activeBreak(m,ctx.now)
  if(current&&p.op==='watch.vote'&&p.yes===true)return fail('on_break',409)
  if(back){
    if(!isID(p.key)||typeof p.resume!=='boolean')return fail()
    if(current?.key!==p.key)return fail('break_unavailable',409)
  }
  const before=hold(r,ctx.now)
  // A player that could not start playback can stop the clock. A delayed
  // background pause must never override a newer transport command.
  const stopped=p.op==='watch.poll'&&!companion&&p.turn===r.turn&&
    p.stopped===true&&!r.paused&&!before&&!r.intro&&p.revision===r.revision
  if(stopped){r.paused=true;r.revision++}
  const intro=r.intro
  advance(r,ctx.now)
  if(p.op==='watch.leave'){
    checkpoint(ctx,q,r)
    const record=progress(r,m)
    forget(ctx,q,r,m)
    return ok({left:true,progress:record})
  }
  let dirty=stopped||intro!==r.intro||r.saved+20000<=ctx.now,updateMarker=dirty
  const reconnect=!present(m,ctx.now)
  if(reconnect){
    resetDecision(r,m)
    snapshots.delete(m)
  }
  if(!companion&&reconnect){
    // Recover a slow first load, but never resume playback that had started
    // before the connection went away.
    disableResume(r)
    if(!r.intro)r.paused=true
    dirty=true
  }
  m.seen=ctx.now;m.seq=p.seq
  if(!r.lobby&&!companion&&p.turn===r.turn){
    if(seconds(p.duration)&&p.duration>=1){
      if(host&&r.duration===0){
        r.duration=p.duration;r.seconds=Math.min(r.seconds,r.duration);dirty=true
      }
      m.duration=p.duration
      m.ready=true
      for(const peer of r.members)peer.mismatch=!!(r.duration&&peer.duration&&Math.abs(peer.duration-r.duration)>3)
    }
    if(typeof p.waiting==='boolean')m.waiting=p.waiting
    if(typeof p.casting==='boolean')m.receiverNext=p.casting?(episode(p.receiverNext)?p.receiverNext:''):null
    if(p.syncSeek===true)m.syncSeek=true
    if(m.seekRevision&&p.seekReady===m.seekRevision&&m.ready&&!m.waiting)m.seekRevision=0
    if(p.ended===true&&!reconnect&&!m.ended&&m.ready&&!m.waiting&&!m.mismatch&&!m.seekRevision&&
      r.duration>0&&r.seconds>=r.duration-Math.min(3,r.duration*.1)){
      m.ended=true
      // A slightly shorter guest cut should not interrupt the host's ending.
      if(host){r.paused=true;r.seconds=r.duration;updateMarker=true;dirty=true}
    }
  }
  if(p.op==='watch.consent'){
    if(typeof p.consent!=='boolean')return fail()
    if(!p.consent&&m.consent){checkpoint(ctx,q,r);m.previous=null}
    m.consent=p.consent
    dirty=true
  }
  const paused=pauseAndNotify&&!r.paused
  const resumed=back&&p.resume&&!before&&canResume(r,current,ctx.now)
  if(p.op==='watch.control'&&(!back||resumed)){
    const op=p.action
    if(op==='seek'&&seconds(p.seconds)&&r.duration&&p.seconds<=r.duration){
      const replay=r.seconds>=r.duration&&p.seconds<r.duration-Math.min(10,r.duration*.25)
      r.seconds=p.seconds
      if(r.seconds===r.duration)r.paused=true
      for(const v of r.members){
        // A scrub during playback does not cancel a plan to stop afterwards.
        if(replay||voted(v))decide(r,v,'')
        v.ended=false
        // Only updated video clients opt in. Do not advance the shared clock
        // or history merely because assigning currentTime returned immediately.
        if(v.device&&v.syncSeek)v.seekRevision=r.revision+1
      }
      r.next=null
    }else if(resumed||op==='play'&&r.duration&&r.seconds<r.duration)r.paused=false
    else if(op==='pause'||op==='away')r.paused=true
    else if(op==='rate'&&[0.5,0.75,1,1.25,1.5,1.75,2].includes(p.speed))r.speed=p.speed
    else return fail()
    dirty=true;updateMarker=true;r.revision++
  }
  if(p.op==='watch.chat'||pauseAndNotify||back){
    if(m.posted&&ctx.now-m.posted<300&&p.op==='watch.chat')return fail('rate_limited',429)
    const type=pauseAndNotify?'away':back?'chat':p.type
    const text=back?(p.language==='en'?'I’m back':'Ya volví'):
      type==='chat'?clean(p.text,240):type==='reaction'&&reaction.has(p.text)?p.text:''
    if(!['reaction','chat','again','scene','away'].includes(type)||(['reaction','chat'].includes(type)&&!text))return fail()
    m.posted=ctx.now
    const entry={id:m.id,key:uid(),name:person(ctx,m.id),time:ctx.now,at:r.seconds,turn:r.turn,type,text}
    if(type==='away'){
      // A notice alone never takes ownership of someone else's pause.
      const owns=paused&&!before&&readyToResume(r,ctx.now)&&!r.members.some(v=>activeBreak(v,ctx.now))
      disableResume(r)
      if(voted(m))decide(r,m,'')
      entry.paused=paused
      breaks.set(m,{key:entry.key,paused,revision:owns?r.revision:null,expires:ctx.now+ttl})
    }else if(back){
      breaks.delete(m)
      entry.returned=true
      entry.resumed=resumed
    }else if(p.replyTo)entry.replyTo=p.replyTo
    r.messages.push(entry)
    if(type==='reaction')ctx.note?.('watchReaction')
    if(r.messages.length>48)r.messages.shift()
  }
  if(message){
    // Assign, never toggle. A retry after a lost acknowledgement is harmless.
    // Membership limits this to four entries, all in the ephemeral chat.
    const entries=message.reactions||[]
    if((entries.find(v=>v.id===m.id)?.text||'')!==p.text){
      const reactions=entries.filter(v=>v.id!==m.id)
      if(p.text){
        reactions.push({id:m.id,text:p.text})
        ctx.note?.('watchReaction')
      }
      message.reactions=reactions
      r.chatRevision=(r.chatRevision||0)+1
    }
  }
  // A late command cannot renew a vote from before a disconnect. The full
  // snapshot on reconnect lets the member choose again with current context.
  if(choice&&!reconnect)decide(r,m,p.intent,proposal)
  if(p.op==='watch.vote'&&!reconnect){
    if(['movie','film','single'].includes(r.item.presentation)||!r.duration||r.seconds<r.duration-10||typeof p.yes!=='boolean')return fail()
    if(host&&p.yes){
      const next=show(p.next)
      if(!next||next.source!==r.item.source||next.slug!==r.item.slug||
        (r.item.next?next.number!==r.item.next:Number(next.number)<=Number(r.item.number)))return fail()
      if(!canReceive(r,next))return fail('receiver_busy',409)
      r.next=next
    }
    if(p.yes&&r.next&&!canReceive(r,r.next))return fail('receiver_busy',409)
    if(p.yes||voted(m))decide(r,m,p.yes?'next':'')
  }
  if(item){
    r.countdown=true
    m.continuous=true
    changeTurn(ctx,q,r,item,begin?r.seconds:p.seconds)
    dirty=true
  }else if(readyForNext(r,ctx.now)){
    // Commit a unanimous vote only after the final decoder acknowledgement.
    changeTurn(ctx,q,r,r.next,0)
    dirty=true
  }
  arm(r,ctx.now)
  if(before!==hold(r,ctx.now))dirty=true
  if(updateMarker)checkpoint(ctx,q,r)
  if(dirty)save(ctx,q,r)
  return response(ctx,r,m,p)
}
