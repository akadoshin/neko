import {DurableObject} from 'cloudflare:workers'
import {address} from './vault.mjs'
import {json,limit,method,readJSON,validBox} from './wire.mjs'
import {watch,watchCleanup,watchInbox,watchPopulation,watchRevoke} from './watch.mjs'
import {countEvent} from './ops-events.mjs'
import {Presence} from './social-presence.mjs'
import {PushRegistry,pushTables} from './push.mjs'

const maxContacts=48,maxPinned=6,maxItems=100,maxSparks=100,maxMessages=24
const maxHousehold=8
const minute=60_000,day=1440*minute
const uuid=()=>crypto.randomUUID()
// A routing address for explicit requests, never a login credential or a
// derivative of the account bearer. Avoid lookalike digits and letters.
const friendAlphabet='ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function makeFriendCode(){
  const limit=256-256%friendAlphabet.length
  for(;;){
    let value=''
    for(const n of crypto.getRandomValues(new Uint8Array(16))){
      if(n<limit)value+=friendAlphabet[n%friendAlphabet.length]
      if(value.length===10)break
    }
    if(value.length===10&&/[2-9]/.test(value)&&/[A-Z]/.test(value))return value
  }
}
function friendCode(value){
  if(!clean(value,80))return
  const suffix=value.slice(value.lastIndexOf('#')+1).trim()
  if(!/^[a-z0-9]{5}[- ]?[a-z0-9]{5}$/i.test(suffix))return
  const code=suffix.replace(/[- ]/,'').toUpperCase()
  if([...code].every(ch=>friendAlphabet.includes(ch)))return code
}
const uuidOK=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value)
const clean=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&
  !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]|neko1-|https?:|wss?:|www\./i.test(value)
const ok=data=>({status:200,ok:true,...data})
const fail=(error='invalid',status=400)=>({status,error,ok:false})
const denied=()=>fail('forbidden',403)
const conflict=()=>fail('conflict',409)
const full=()=>fail('limit',409)
const ops=new Set(['list','add','drop','move','reserve','archive','vote','spark'])
const liveOps=new Set(['state','presence','joinAsk','joinDismiss'])
const expiry={invite:10*minute,share:14*day,sparkInvite:day}
// A colon cannot appear in a legacy base64 envelope. Keep the capability
// with the letter so withdrawal, expiry and blocking revoke it atomically.
const mutualInvite='mutual:1:'
const project=p=>({id:p.id,name:p.name,avatar:p.avatar})
const pair=(a,b)=>a<b?[a,b]:[b,a]
const profileKey=s=>typeof s==='string'&&/^[a-zA-Z0-9+/]{43}=$/.test(s)
const sourceOK=new Set(['jk','av','tio'])
const presentations=new Set(['film','series','single','parts'])

function metadata(raw){
  if(!raw||!clean(raw.title,180)||!sourceOK.has(raw.source)||!clean(raw.slug,180)||
    !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,179}$/.test(raw.slug)||
    raw.isAdult||raw.adult||raw.privateVideo||raw.private||raw.offline||raw.local||raw.hidden||raw.blocked)return
  const item={title:raw.title.trim(),source:raw.source,slug:raw.slug}
  for(const [key,max] of [['id',100],['year',4],['number',16],['runtime',32],['type',40],['presentation',12]]){
    if(raw[key]==null||raw[key]==='')continue
    if(!['string','number'].includes(typeof raw[key]))return
    const value=String(raw[key])
    if(!clean(value,max)||value.includes('://'))return
    item[key]=value
  }
  if(item.year&&!/^\d{4}$/.test(item.year)||item.presentation&&!presentations.has(item.presentation)||
    item.number&&!/^\d{1,6}(?:\.\d{1,3})?$/.test(item.number)||item.id&&!/^[1-9]\d{0,12}$/.test(item.id))return
  if(raw.genres!=null){
    if(!Array.isArray(raw.genres)||raw.genres.length>16||raw.genres.some(g=>!clean(g,40)))return
    item.genres=Array.from(new Set(raw.genres.map(g=>g.normalize('NFKC').trim())))
    if(item.genres.some(g=>!clean(g,40)||/^(?:adultos?|hentai|er[oó]tica|\+?18\+?)$/i.test(g)))return
  }
  return item
}
function sameEdition(a,b){
  if(a.source===b.source&&a.slug===b.slug)return true
  if(a.presentation&&b.presentation&&a.presentation!==b.presentation||a.year&&b.year&&a.year!==b.year)return false
  // Catalog IDs are unique only within the source that assigned them.
  const normalized=t=>t.normalize('NFKC').toLowerCase().replace(/[\s.-]+/gu,' ').trim()
  return a.source!==b.source&&a.year&&a.year===b.year&&normalized(a.title)===normalized(b.title)
}

// Public previews resolve only an explicitly shared snapshot. They never
// look up a friend ID, an account, or a one-time invitation.
export async function friendPreview(request,env,ip,handle){
  if(request.method!=='GET')return method('GET')
  if(['Authorization','Cookie','Upgrade','X-Neko-Profile','X-Neko-Scope'].some(k=>request.headers.has(k)))
    return json({error:'unnecessary_credentials'},400)
  if(!/^[A-F0-9]{32}$/.test(handle))return json({error:'not_found'},404)
  if(!(await env.SOCIAL_CALL.limit({key:'friend-preview:'+ip})).success||
     !(await env.SOCIAL_LINK.limit({key:'friend-preview:'+ip+':'+handle})).success)return limit()
  const card=await env.SOCIAL_DIRECTORY.getByName('relationships:v1').preview(handle)
  return card?json(card):json({error:'not_found'},404)
}

export async function social(request,env,ip){
  if(request.method!=='POST')return method('POST')
  if(!(await env.SOCIAL_IP.limit({key:ip})).success)return limit()
  const account=await address(request.headers.get('Authorization'))
  const scope=request.headers.get('X-Neko-Profile')
  if(!account||request.headers.has('Cookie')||request.headers.has('Upgrade'))return json({error:'unauthorized'},401)
  if(!/^[a-zA-Z0-9_-]{43}$/.test(scope||'')||request.headers.has('X-Neko-Scope'))return json({error:'invalid_profile'},400)
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'type'},415)
  if(!(await env.SOCIAL_CALL.limit({key:account+':'+scope})).success)return limit()
  let data
  try{data=await readJSON(request,16_384)}
  catch(e){return json({error:'invalid_payload'},e instanceof RangeError?413:400)}
  if(!data||Object.getPrototypeOf(data)!==Object.prototype||!clean(data.op,40)||!clean(data.name,64)||
     !Number.isInteger(data.avatar)||data.avatar<0||data.avatar>=24||data.publicKey!=null&&!profileKey(data.publicKey))
    return json({error:'invalid_profile'},400)
  if(data.op==='friendLink'&&(!Number.isInteger(data.color)||data.color<0||data.color>=8))
    return json({error:'invalid_profile'},400)
  if(['code','friendLink','friendPreview','request','rotate','invite','share','schedule','sparkInvite','joinAsk','pushPair'].includes(data.op)&&
     !(await env.SOCIAL_LINK.limit({key:account+':'+scope})).success)return limit()
  if(['request','rotate','friendPreview'].includes(data.op)&&(
     !(await env.SOCIAL_CALL.limit({key:'discover-ip:'+ip})).success||
     !(await env.SOCIAL_LINK.limit({key:'discover-account:'+account})).success))return limit()
  const household=await env.PROFILES.getByName(account).socialHandle()
  if(!household)return json({error:'unauthorized'},401)
  const directory=env.SOCIAL_DIRECTORY.getByName('relationships:v1')
  const {status,...result}=await directory.dispatch(household,scope,data)
  return json(result,status)
}

// A unilateral choice must not alter the shared revision or a peer’s state
// version. Choices live in the relationship actor and die with the relationship.
function choose(list,id,peer,op){
  const entries=list.items
  const mine=list.sparks[id]??=[]
  const other=list.sparks[peer]||[]
  let entry
  if(op.op==='vote'){
    entry=entries.find(row=>row.key===op.key)
    if(!entry)return conflict()
  }else{
    const item=metadata(op.item)
    if(!item)return fail('invalid_item')
    if(op.op==='spark')delete item.number
    entry=entries.find(row=>sameEdition(row.item,item))
    if(entry&&op.op==='add')return {}
    if(!entry){
      const held=mine.findIndex(row=>sameEdition(row,item))
      if(op.op==='spark'){
        if(!op.value){
          if(held<0)return {}
          mine.splice(held,1)
          return {privateChange:true}
        }
        if(held>=0)return {}
        if(mine.length>=maxSparks)return full()
      }
      if(entries.length>=maxItems)return full()
      const pending=other.findIndex(row=>sameEdition(row,item))
      if(op.op==='spark'&&pending<0){
        mine.push(item)
        return {privateChange:true}
      }
      // Explicit adds can race an independent swipe. Transfer any votes but
      // publish only the metadata submitted for the new shared entry.
      const votes=[]
      if(held>=0)mine.splice(held,1)
      if(pending>=0)other.splice(pending,1)
      if(held>=0||op.op==='spark')votes.push(id)
      if(pending>=0)votes.push(peer)
      entries.push({key:uuid(),item,by:op.op==='spark'?null:id,reserved:false,archived:false,votes})
      return {shared:true,added:true,matched:votes.length===2}
    }
  }

  if(entry.archived&&op.value)return conflict()
  // Old rows were admitted by an earlier metadata filter. They can still
  // be removed or unpicked, but must not become new matches.
  if(op.value&&!metadata(entry.item))return fail('invalid_item')
  if(entry.votes.includes(id)===op.value)return {}
  const wasMatched=entry.votes.length===2
  if(op.value)entry.votes.push(id)
  else entry.votes=entry.votes.filter(user=>user!==id)
  const matched=entry.votes.length===2
  return wasMatched!==matched?{shared:true,matched}:{privateChange:true}
}

function editList(list,id,peer,op){
  if(op.op==='list')return {}
  if(op.revision!=null&&op.revision!==list.revision)return conflict()
  if(op.op!=='add'&&op.op!=='move'&&op.op!=='drop'&&typeof op.value!=='boolean')return fail()
  if(op.op==='spark'||op.op==='vote'||op.op==='add')return choose(list,id,peer,op)
  const entries=list.items
  const index=entries.findIndex(row=>row.key===op.key)
  if(index<0)return conflict()
  const entry=entries[index]
  if(op.op==='drop')entries.splice(index,1)
  else if(op.op==='move'){
    if(!Number.isSafeInteger(op.revision)||op.before===op.key)return fail()
    entries.splice(index,1)
    const target=op.before===null?entries.length:entries.findIndex(row=>row.key===op.before)
    if(target<0)return conflict()
    entries.splice(target,0,entry)
  }else if(op.op==='reserve')entry.reserved=op.value
  else if(op.op==='archive')entry.archived=op.value
  else return fail()
  return {shared:true}
}

// One actor per list. A new relationship always uses a fresh actor, including
// after unblocking. The only public projection of a vote is a two-person match.
export class SocialList extends DurableObject{
  clear(){
    this.ctx.storage.kv.delete('list')
    this.ctx.storage.kv.put('closed',true)
  }
  apply(left,right,id,op){
    const db=this.ctx.storage.kv
    if(db.get('closed')||![left,right].includes(id))return denied()
    const list=db.get('list')??{items:[],revision:0}
    list.sparks??={}
    const change=editList(list,id,id===left?right:left,op)
    if(change.error)return change
    // One synchronous write commits a promotion and consumes both pending
    // choices together. No separate matching queue or background sweep.
    if(change.shared)list.revision++
    if(change.privateChange||change.shared)db.put('list',list)
    if(change.added)countEvent(this.ctx,this.env,'sharedAdd')
    if(change.matched)countEvent(this.ctx,this.env,'sharedMatch')
    const entries=list.items
    const visible=entries.map(row=>({...row.item,key:row.key,by:row.by,reserved:row.reserved,
      archived:row.archived,match:row.votes.length===2,revision:list.revision}))
    const active=visible.filter(row=>!row.archived)
    const preview=active.sort((a,b)=>Number(b.match)-Number(a.match)).slice(0,6)
    const reserved=active.filter(row=>row.reserved).map(({source,slug})=>({source,slug}))
    return ok({revision:list.revision,items:visible.map((row,i)=>({...row,vote:entries[i].votes.includes(id)})),
      sparkInvites:true,sparks:list.sparks[id]||[],privateChange:change.privateChange,
      summary:{preview,reserved,listSize:active.length,hasArchive:active.length<visible.length}})
  }
}


// Only relationship metadata, ephemeral mailbox grants and live permissions
// share the directory transaction. Each list and each account has its own DO.
// Never persist recovery credentials, playback URLs or personal histories.
const tables=[
  ...pushTables,
  'CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY,house TEXT,scope TEXT,name TEXT,avatar INTEGER,publicKey TEXT,version INTEGER DEFAULT 1,UNIQUE(house,scope))',
  'CREATE TABLE IF NOT EXISTS removed (house TEXT PRIMARY KEY,expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS codes (owner TEXT PRIMARY KEY,code TEXT UNIQUE,expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS friend_codes (owner TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE)',
  'CREATE TABLE IF NOT EXISTS friend_links (owner TEXT PRIMARY KEY,handle TEXT NOT NULL UNIQUE,name TEXT NOT NULL,avatar INTEGER NOT NULL,color INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS requests (sender TEXT,target TEXT,expires INTEGER,PRIMARY KEY(sender,target))',
  'CREATE INDEX IF NOT EXISTS requests_target ON requests(target)',
  'CREATE TABLE IF NOT EXISTS ties (a TEXT,b TEXT,space TEXT UNIQUE,summary TEXT,revision INTEGER DEFAULT 0,marker TEXT,until INTEGER DEFAULT 0,PRIMARY KEY(a,b))',
  'CREATE INDEX IF NOT EXISTS ties_reverse ON ties(b)',
  'CREATE TABLE IF NOT EXISTS prefs (owner TEXT,peer TEXT,pinned INTEGER DEFAULT 0,muted INTEGER DEFAULT 0,blocked INTEGER DEFAULT 0,PRIMARY KEY(owner,peer))',
  'CREATE INDEX IF NOT EXISTS prefs_peer ON prefs(peer)',
  'CREATE TABLE IF NOT EXISTS letters (id TEXT PRIMARY KEY,sender TEXT,target TEXT,kind TEXT,expires INTEGER,content TEXT)',
  'CREATE INDEX IF NOT EXISTS inbox ON letters(target)',
  'CREATE INDEX IF NOT EXISTS sent ON letters(sender)',
  'CREATE TABLE IF NOT EXISTS retired (space TEXT PRIMARY KEY)',
  ...['codes','requests','letters','removed'].map(name=>'CREATE INDEX IF NOT EXISTS '+name+'_expiry ON '+name+'(expires)')
]
const blockedPair='SELECT 1 FROM prefs WHERE blocked=1 AND ((owner=? AND peer=?) OR (owner=? AND peer=?))'

export class SocialDirectory extends DurableObject{
  #pending
  #alerts=new PushRegistry(this)
  #announcement
  #live=new Presence(uuidOK,metadata,maxContacts+maxHousehold-1)
  constructor(ctx,env){
    super(ctx,env)
    this.ephemeral=new Map()
    this.st=ctx.storage
    this.run=(sql,...args)=>this.st.sql.exec(sql,...args)
    this.rows=(sql,...args)=>this.run(sql,...args).toArray()
    this.one=(sql,...args)=>this.rows(sql,...args)[0]
    this.st.transactionSync(()=>{
      for(const sql of tables)this.run(sql)
      this.#alerts.migrate()
    })
  }
  // Only cardinalities leave this actor. Exclude the automatic relationships
  // between profiles of the same account from external friendships.
  population(){
    const ctx=this.context({})
    const counts=this.one(`SELECT
      (SELECT count(DISTINCT house) FROM people) households,
      (SELECT count(*) FROM people) profiles,
      (SELECT count(*) FROM ties t JOIN people x ON x.id=t.a JOIN people y ON y.id=t.b
        WHERE x.house<>y.house) friends,
      (SELECT count(*) FROM requests WHERE expires>?) pending,
      (SELECT count(*) FROM letters WHERE kind='invite' AND expires>?) invitations`,ctx.now,ctx.now)
    return {...counts,...watchPopulation(ctx)}
  }
  async reviewInvitations(){
    // Repair a missed alarm using normal expiry processing. Never shorten an
    // invitation or revoke a live room in response to an operator command.
    const now=Date.now()
    const expired=this.one(`SELECT
      (SELECT count(*) FROM requests WHERE expires<=?)+
      (SELECT count(*) FROM letters WHERE kind='invite' AND expires<=?) AS n`,now,now).n
    const alarm=await this.st.getAlarm()
    const {pending,invitations,roomInvites}=this.population()
    const waiting=pending+invitations+(roomInvites??0)
    const rescheduled=expired>0||(waiting>0&&!alarm)||Boolean(alarm&&alarm<=now)
    if(rescheduled)await this.st.setAlarm(Date.now()+1000)
    return {pending,invitations,roomInvites,rescheduled}
  }
  // Collect transitions during the synchronous turn. A rollback drops the
  // batch, and a sweep of many expired requests needs just one RPC per kind.
  #commit(change){
    let result,events,announcement
    try{
      result=this.st.transactionSync(change)
      events=this.#pending
      announcement=this.#announcement
    }finally{this.#pending=undefined;this.#announcement=undefined}
    if(announcement&&result?.ok)this.#alerts.invite(announcement.sender,announcement.peers)
    if(!events)return result
    const singles=[]
    for(const [name,n] of events){
      if(n===1)singles.push(name)
      else countEvent(this.ctx,this.env,name,n)
    }
    if(singles.length)countEvent(this.ctx,this.env,singles)
    return result
  }
  #note(name,n=1){
    if(!n)return
    const events=this.#pending??=new Map()
    events.set(name,(events.get(name)??0)+n)
  }
  bump(...ids){
    for(const id of ids)this.run('UPDATE people SET version=version+1 WHERE id=?',id)
  }
  person(id){return this.one('SELECT * FROM people WHERE id=?',id)}
  peers(id){
    return this.rows('SELECT a,b,space,summary,revision,marker FROM ties WHERE a=? OR b=?',id,id)
  }
  #audience(id){
    // No profile data, shared list, marker or household lookup is necessary
    // on the heartbeat path. A block in either direction always wins.
    return this.rows(`SELECT CASE WHEN t.a=? THEN t.b ELSE t.a END AS id,
        COALESCE(x.muted,0) OR COALESCE(y.muted,0) AS muted
      FROM ties t LEFT JOIN prefs x ON x.owner=t.a AND x.peer=t.b
      LEFT JOIN prefs y ON y.owner=t.b AND y.peer=t.a
      WHERE (t.a=? OR t.b=?) AND NOT COALESCE(x.blocked,0) AND NOT COALESCE(y.blocked,0)`,id,id,id)
  }
  blocked(id,peer){return !!this.one(blockedPair,id,peer,peer,id)}
  allowed(id,peer){return !!this.one('SELECT 1 FROM ties WHERE a=? AND b=?',...pair(id,peer))}
  muted(id,peer){return !!this.one('SELECT 1 FROM prefs WHERE owner=? AND peer=? AND muted=1',id,peer)}
  context(person){
    return {id:person.id,name:person.name,storage:this.st,ephemeral:this.ephemeral,now:Date.now(),
      allowed:(id,peer)=>this.allowed(id,peer),muted:(id,peer)=>this.muted(id,peer),
      blocked:(id,peer)=>this.blocked(id,peer),user:id=>{const p=this.person(id);return p&&project(p)},
      announce:peers=>{this.#announcement={sender:person.id,peers}},
      bump:id=>this.bump(id),note:(name,n)=>this.#note(name,n)}
  }
  register(house,scope,{name,avatar,publicKey}){
    const existing=this.one('SELECT * FROM people WHERE house=? AND scope=?',house,scope)
    if(existing){
      if(publicKey&&existing.publicKey&&publicKey!==existing.publicKey)return null
      if(name!==existing.name||avatar!==existing.avatar||publicKey&&publicKey!==existing.publicKey){
        this.run('UPDATE people SET name=?,avatar=?,publicKey=COALESCE(publicKey,?) WHERE id=?',name,avatar,publicKey||null,existing.id)
        this.bump(existing.id,...this.peers(existing.id).map(row=>row.a===existing.id?row.b:row.a))
        for(const {sender,target} of this.rows('SELECT sender,target FROM requests WHERE sender=? OR target=?',existing.id,existing.id))
          this.bump(existing.id===sender?target:sender)
        return this.person(existing.id)
      }
      return existing
    }
    const siblings=this.rows('SELECT id FROM people WHERE house=?',house)
    if(siblings.length>=maxHousehold)return null
    const id=uuid()
    this.run('INSERT INTO people (id,house,scope,name,avatar,publicKey) VALUES (?,?,?,?,?,?)',id,house,scope,name,avatar,publicKey||null)
    for(const sibling of siblings)this.connect(id,sibling.id)
    return this.person(id)
  }
  connect(id,peer){
    this.run('INSERT INTO ties (a,b,space) VALUES (?,?,?)',...pair(id,peer),uuid())
    this.bump(id,peer)
  }
  revoke(person,peer){
    const {id}=person
    this.#live.revoke(id,peer,true)
    const [a,b]=pair(id,peer)
    this.run('INSERT OR IGNORE INTO retired SELECT space FROM ties WHERE a=? AND b=?',a,b)
    this.run('DELETE FROM ties WHERE a=? AND b=?',a,b)
    this.run('DELETE FROM letters WHERE (sender=? AND target=?) OR (sender=? AND target=?)',a,b,b,a)
    this.run('DELETE FROM requests WHERE (sender=? AND target=?) OR (sender=? AND target=?)',a,b,b,a)
    this.run('DELETE FROM prefs WHERE blocked=0 AND ((owner=? AND peer=?) OR (owner=? AND peer=?))',a,b,b,a)
    watchRevoke(this.context(person),peer)
    this.bump(id,peer)
  }

  // Consume retired grants after commit. A stale list write can never make
  // a removed list visible again, even if a cleanup RPC has to be retried.
  async retire(){
    const chunk=this.rows('SELECT space FROM retired LIMIT 12')
    await Promise.all(chunk.map(async({space})=>{
      await this.env.SOCIAL_LISTS.getByName(space).clear()
      this.run('DELETE FROM retired WHERE space=?',space)
    }))
    return chunk.length
  }
  async forget(house){
    this.#commit(()=>{
      this.run('INSERT OR REPLACE INTO removed VALUES (?,?)',house,Date.now()+day)
      for(const person of this.rows('SELECT * FROM people WHERE house=?',house)){
        const {id}=person
        this.#live.forget(id)
        for(const {a,b} of this.peers(id))this.revoke(person,a===id?b:a)
        watchRevoke(this.context(person))
        for(const row of this.rows('SELECT sender,target FROM requests WHERE sender=? OR target=?',id,id))this.bump(row.sender,row.target)
        this.run('DELETE FROM requests WHERE sender=? OR target=?',id,id)
        this.run('DELETE FROM codes WHERE owner=?',id)
        this.run('DELETE FROM friend_codes WHERE owner=?',id)
        this.run('DELETE FROM friend_links WHERE owner=?',id)
        for(const {owner} of this.rows('SELECT owner FROM prefs WHERE peer=? AND blocked=1',id))this.bump(owner)
        this.run('DELETE FROM prefs WHERE owner=? OR peer=?',id,id)
        this.run('DELETE FROM letters WHERE sender=? OR target=?',id,id)
        this.#alerts.revoke(id)
        this.run('DELETE FROM people WHERE id=?',id)
      }
    })
    await this.scheduleCleanup()
    await this.retire()
  }
  async scheduleCleanup(){
    const at=Date.now()+minute
    if(((await this.st.getAlarm())??Infinity)>at)await this.st.setAlarm(at)
  }
  sweep(now){
    for(const table of ['requests','letters']){
      const extra=table==='letters'?',kind':''
      const gone=this.rows('DELETE FROM '+table+' WHERE expires<=? RETURNING sender,target'+extra,now)
      for(const row of gone)this.bump(row.sender,row.target)
      if(table==='requests')this.#note('friendExpired',gone.length)
      else this.#note('directExpired',gone.filter(row=>row.kind==='invite').length)
    }
    this.run('DELETE FROM codes WHERE expires<=?',now)
    this.run('DELETE FROM removed WHERE expires<=?',now)
  }
  async alarm(){
    const roomExpiry=this.#commit(()=>{
      this.sweep(Date.now())
      return watchCleanup(this.context({}))
    })
    const expiry=this.one('SELECT MIN(t) AS next FROM (SELECT MIN(expires) t FROM requests UNION ALL SELECT MIN(expires) FROM letters UNION ALL SELECT MIN(expires) FROM codes UNION ALL SELECT MIN(expires) FROM removed)').next
    const next=Math.min(expiry??Infinity,roomExpiry??Infinity,this.#alerts.sweep(Date.now())??Infinity)
    if(Number.isFinite(next))await this.st.setAlarm(Math.max(Date.now()+1000,next))
    if(await this.retire())await this.scheduleCleanup()
  }

  issueFriendCode(owner){
    // Called inside the directory's synchronous SQLite transaction. Check
    // collisions before swapping so a concurrent device cannot lose a code.
    let code
    do{code=makeFriendCode()}while(this.one('SELECT 1 FROM friend_codes WHERE code=?',code))
    this.run('INSERT INTO friend_codes VALUES (?,?) ON CONFLICT(owner) DO UPDATE SET code=excluded.code',owner,code)
    this.run('DELETE FROM friend_links WHERE owner=?',owner)
    this.bump(owner)
    return code
  }
  newHandle(){
    // Existing clients accept 32 hex characters. Both kinds of address
    // share this namespace and are issued in the same SQLite transaction.
    let handle
    do{handle=uuid().replaceAll('-','').toUpperCase()}
    while(this.one('SELECT 1 FROM codes WHERE code=? UNION ALL SELECT 1 FROM friend_links WHERE handle=?',handle,handle))
    return handle
  }
  preview(handle,viewer){
    if(typeof handle!=='string'||!/^[A-F0-9]{32}$/i.test(handle))return null
    const card=this.one('SELECT owner,name,avatar,color FROM friend_links WHERE handle=?',handle.toUpperCase())
    if(!card||viewer&&this.blocked(viewer,card.owner))return null
    return {name:card.name,avatar:card.avatar,color:card.color}
  }
  publishLink({id,name,avatar},color){
    // Re-sharing explicitly refreshes the preview. Subsequent private profile
    // edits must not silently change the information behind a shared URL.
    const prior=this.one('SELECT handle FROM friend_links WHERE owner=?',id)?.handle
    const handle=prior??this.newHandle()
    this.run('INSERT INTO friend_links VALUES (?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name,avatar=excluded.avatar,color=excluded.color',
      id,handle,name,avatar,color)
    if(!prior)this.#note('friendLink')
    return ok({handle})
  }
  state(person,version){
    const {id}=person
    const saved=this.one('SELECT code FROM friend_codes WHERE owner=?',id)
    const code=saved?.code||this.issueFriendCode(id)
    const context=this.context(person)
    const watch=watchInbox(context)
    const me=this.person(id)
    if(saved&&version===me.version)return ok({version,unchanged:true})
    const contacts=this.rows(
      'SELECT p.*,t.summary,t.marker,f.pinned,f.muted FROM ties t JOIN people p ON p.id=CASE WHEN t.a=? THEN t.b ELSE t.a END '+
      'LEFT JOIN prefs f ON f.owner=? AND f.peer=p.id WHERE t.a=? OR t.b=? ORDER BY f.pinned DESC,p.name COLLATE NOCASE,p.id',
      id,id,id,id).map(p=>{
        // Retain the existing pinned-only preview policy. These counts cover
        // shared rows only. Private votes and pending sparks never change them.
        // Legacy summaries lack a total, and their previews are capped at six.
        const {reserved=[],preview=[],listSize,hasArchive}=p.summary?JSON.parse(p.summary):{listSize:0}
        return {...project(p),publicKey:p.publicKey,household:p.house===me.house,pinned:!!p.pinned,muted:!!p.muted,reserved,
          listSize,hasArchive:!!hasArchive,preview:p.pinned?preview:[],marker:p.marker?JSON.parse(p.marker):null}
      })
    const blocked=this.rows('SELECT p.id,p.name,p.avatar FROM prefs f JOIN people p ON p.id=f.peer WHERE f.owner=? AND f.blocked=1',id)
    const requests=this.rows(
      'SELECT p.id,p.name,p.avatar,r.sender FROM requests r JOIN people p ON p.id=CASE WHEN r.sender=? THEN r.target ELSE r.sender END WHERE r.sender=? OR r.target=?',id,id,id
    ).map(p=>({...project(p),outgoing:p.sender===id}))
    const inbox=[],sent=[]
    for(const row of this.rows('SELECT * FROM letters WHERE sender=? OR target=? ORDER BY rowid DESC',id,id)){
      const msg={id:row.id,kind:row.kind,expiresAt:row.expires}
      if(row.kind!=='invite')Object.assign(msg,JSON.parse(row.content))
      if(row.target===id)inbox.push({...msg,from:row.sender})
      else sent.push({...msg,to:row.target})
    }
    return ok({me:{...project(me),friendCode:code},version:me.version,contacts,requests,blocked,inbox,sent,watch})
  }
  request(person,data){
    const {id}=person,now=Date.now()
    if(data.op==='code'){
      const code=this.newHandle(),expiresAt=now+10*minute
      this.run('INSERT OR REPLACE INTO codes VALUES (?,?,?)',id,code,expiresAt)
      return ok({code,expiresAt})
    }
    const stable=friendCode(data.code)
    if(data.op==='rotate'||data.op==='friendLink'){
      if(!stable||!this.one('SELECT 1 FROM friend_codes WHERE owner=? AND code=?',id,stable))return conflict()
      if(data.op==='friendLink')return this.publishLink(person,data.color)
      this.issueFriendCode(id)
      return this.state(person)
    }
    // All addresses require a request. Only the receiving profile can approve.
    const handle=clean(data.code,40)&&/^[a-f0-9]{32}$/i.test(data.code.trim())&&data.code.trim().toUpperCase()
    const row=stable?this.one('SELECT owner FROM friend_codes WHERE code=?',stable):
      handle&&this.one('SELECT owner,0 AS single_use FROM friend_links WHERE handle=? UNION ALL SELECT owner,1 FROM codes WHERE code=? AND expires>?',handle,handle,now)
    if(!row||this.blocked(id,row.owner))return fail('invalid_code')
    if(row.owner===id)return fail(row.single_use?'invalid_code':'self')
    const peer=row.owner
    if(this.allowed(id,peer))return conflict()
    if(this.one('SELECT 1 FROM requests WHERE (sender=? AND target=?) OR (sender=? AND target=?)',id,peer,peer,id))return conflict()
    if([id,peer].some(user=>this.one('SELECT count(*) n FROM requests WHERE sender=? OR target=?',user,user).n>=maxMessages))return full()
    if(row.single_use)this.run('DELETE FROM codes WHERE owner=?',peer)
    this.run('INSERT INTO requests VALUES (?,?,?)',id,peer,now+7*day)
    this.#note('friendRequest')
    this.bump(id,peer)
    return this.state(person)
  }
  respond(person,{op,id:letter,cancelBox,peer}){
    if(op==='dismiss'&&cancelBox!==undefined){
      // A lost POST response leaves the sender without a letter ID. The
      // original envelope identifies only this send, never its replacement.
      if(letter!==undefined||!uuidOK(peer)||!validBox(cancelBox,8192))return fail()
      letter=this.one("SELECT id FROM letters WHERE sender=? AND target=? AND kind='invite' AND content=?",
        person.id,peer,mutualInvite+cancelBox)?.id
      if(!letter)return ok()
    }
    if(!uuidOK(letter))return fail()
    const row=this.one('SELECT * FROM letters WHERE id=? AND expires>?',letter,Date.now())
    if(!row||row.target!==person.id&&row.sender!==person.id)return fail('expired',404)
    if(op==='accept'&&(row.target!==person.id||row.kind!=='invite'||!this.allowed(row.sender,row.target)||
       this.muted(row.target,row.sender)))return denied()
    this.run('DELETE FROM letters WHERE id=?',letter)
    if(row.kind==='invite'&&row.target===person.id)this.#note(op==='accept'?'directAccept':'directDecline')
    this.bump(row.sender,row.target)
    if(op==='dismiss')return this.state(person)
    this.run('UPDATE ties SET until=? WHERE a=? AND b=?',Date.now()+8*60*minute,...pair(row.sender,row.target))
    const box=row.content.startsWith(mutualInvite)?row.content.slice(mutualInvite.length):row.content
    return ok({id:letter,from:row.sender,box,publicKey:this.person(row.sender).publicKey})
  }
  send(person,data){
    const {id}=person,{peer,op}=data
    if(this.muted(peer,id))return denied()
    const now=Date.now()
    let content,expires=now+expiry[op]
    if(op==='invite'){
      const recipient=this.person(peer).publicKey
      if(!person.publicKey||!recipient||!validBox(data.box,8192))return fail('invalid_invite')
      content=data.box
      if(data.reciprocal===true){
        if(data.publicKey!==person.publicKey||data.peerKey!==recipient||recipient===person.publicKey||
           !Number.isSafeInteger(data.expiresAt)||data.expiresAt<=now)return fail('invalid_invite')
        expires=Math.min(expires,data.expiresAt)
        content=mutualInvite+data.box
        // Both people explicitly tapped Invite. The directory serializes
        // requests, so the first sender keeps hosting and only the second
        // gets the original encrypted invitation, exactly once.
        const other=this.one("SELECT id,content FROM letters WHERE sender=? AND target=? AND kind='invite' AND expires>?",peer,id,now)
        if(other?.content.startsWith(mutualInvite)){
          const joined=this.respond(person,{op:'accept',id:other.id})
          if(!joined.ok)return joined
          this.run("DELETE FROM letters WHERE sender=? AND target=? AND kind='invite'",id,peer)
          return {...joined,merged:true}
        }
      }
    }else if(op==='sparkInvite'){
      // A round is reconstructed independently on both devices. Never send
      // the deck, its order, private choices or a grant to start playback.
      const {format,round,day:epoch}=data
      if(!['all','series','movie'].includes(format)||!Number.isSafeInteger(round)||round<0||round>400||
        !Number.isSafeInteger(epoch)||Math.abs(epoch-Math.floor(now/day))>1)return fail()
      content=JSON.stringify({format,round,day:epoch})
    }else{
      const item=metadata(data.item)
      if(!item&&(op==='share'||data.item))return fail('invalid_item')
      if(op==='schedule'){
        if(!Number.isSafeInteger(data.at)||data.at<=Date.now()||data.at>Date.now()+90*day)return fail('invalid_time')
        expires=data.at+day
      }
      content=JSON.stringify({item,at:op==='schedule'?data.at:undefined})
    }
    const duplicate=this.one('SELECT id FROM letters WHERE sender=? AND target=? AND kind=? AND content=?',id,peer,op,content)
    if(duplicate)return op==='sparkInvite'?{...this.state(person),id:duplicate.id}:ok({id:duplicate.id})
    if(op==='invite'||op==='sparkInvite')this.run('DELETE FROM letters WHERE sender=? AND target=? AND kind=?',id,peer,op)
    if(this.one('SELECT count(*) n FROM letters WHERE target=?',peer).n>=maxMessages||
       this.one('SELECT count(*) n FROM letters WHERE sender=?',id).n>=maxMessages)return full()
    const nonce=uuid()
    this.run('INSERT INTO letters VALUES (?,?,?,?,?,?)',nonce,id,peer,op,expires,content)
    if(op==='invite')this.#announcement={sender:id,peers:[peer]}
    if(op!=='sparkInvite')this.#note(op==='invite'?'directInvite':op==='share'?'sharedSend':'sharedPlan')
    this.bump(id,peer)
    return {...this.state(person),id:nonce}
  }


  operate(person,data){
    const {id,house}=person,{op,peer,value}=data
    if(op==='friendPreview'){
      const preview=this.preview(data.code,id)
      return preview?ok(preview):fail('not_found',404)
    }
    if(op.startsWith('watch.'))return watch(this.context(person),data)
    if(op==='code'||op==='friendLink'||op==='request'||op==='rotate')return this.request(person,data)
    if(op==='accept'||op==='dismiss')return this.respond(person,data)
    if(!uuidOK(peer)||peer===id)return fail('invalid_peer')
    const [a,b]=pair(id,peer)
    const target=this.person(peer)
    const siblings=target?.house===house
    const existing=this.one('SELECT * FROM ties WHERE a=? AND b=?',a,b)
    if(op==='approve'||op==='decline'){
      const incoming=this.one('SELECT 1 FROM requests WHERE sender=? AND target=?',peer,id)
      if(!incoming&&(op==='approve'||!this.one('SELECT 1 FROM requests WHERE sender=? AND target=?',id,peer)))return denied()
      if(op==='approve'){
        if(!target||existing||this.blocked(id,peer))return denied()
        if([id,peer].some(user=>this.peers(user).length>=maxContacts))return full()
        this.connect(id,peer)
      }
      this.run('DELETE FROM requests WHERE (sender=? AND target=?) OR (sender=? AND target=?)',a,b,b,a)
      this.#note(op==='approve'?'friendApprove':incoming?'friendDecline':'friendWithdraw')
      this.bump(id,peer)
      return this.state(person)
    }
    if(op==='unblock'){
      if(!this.run('DELETE FROM prefs WHERE owner=? AND peer=? AND blocked=1',id,peer).rowsWritten)return denied()
      if(siblings&&!this.blocked(id,peer))this.connect(id,peer)
      this.bump(id,peer)
      return this.state(person)
    }
    if(op==='block'||op==='remove'){
      if(!existing&&(op==='remove'||!this.one('SELECT 1 FROM requests WHERE sender=? AND target=?',peer,id)))return denied()
      if(siblings&&op==='remove')return fail('household',409)
      if(op==='block'&&this.one('SELECT count(*) n FROM prefs WHERE owner=? AND blocked=1',id).n>=96)return full()
      this.revoke(person,peer)
      if(op==='block')this.run('INSERT OR REPLACE INTO prefs (owner,peer,blocked) VALUES (?,?,1)',id,peer)
      return this.state(person)
    }
    if(!existing||!target)return denied()
    if(op==='pin'||op==='mute'){
      if(typeof value!=='boolean')return fail()
      if(op==='pin'&&value&&this.one('SELECT count(*) n FROM prefs WHERE owner=? AND peer!=? AND pinned=1',id,peer).n>=maxPinned)return full()
      this.run('INSERT OR IGNORE INTO prefs (owner,peer) VALUES (?,?)',id,peer)
      this.run(op==='pin'?'UPDATE prefs SET pinned=? WHERE owner=? AND peer=?':'UPDATE prefs SET muted=? WHERE owner=? AND peer=?',Number(value),id,peer)
      if(op==='mute'&&value){
        this.#live.revoke(id,peer)
        this.run('DELETE FROM letters WHERE sender=? AND target=?',peer,id)
        this.bump(peer)
      }
      this.bump(id)
      return this.state(person)
    }
    if(op==='invite'||op==='share'||op==='schedule'||op==='sparkInvite')return this.send(person,data)
    if(op==='end'||op==='marker'){
      if(op==='end'){
        this.run('UPDATE ties SET until=0 WHERE a=? AND b=?',a,b)
        return ok()
      }
      if(existing.until<=Date.now())return denied()
      const {seconds,at}=data,item=metadata(data.item)
      if(!item||!Number.isFinite(seconds)||seconds<0||seconds>86400||!Number.isSafeInteger(at)||Math.abs(at-Date.now())>5*minute)return fail('invalid_marker')
      if(!existing.marker||JSON.parse(existing.marker).at<at){
        this.run('UPDATE ties SET marker=? WHERE a=? AND b=?',JSON.stringify({item,seconds,at}),a,b)
        this.bump(id,peer)
      }
      return ok()
    }
    if(ops.has(op))return {space:existing.space,a,b,id}
    return fail('unknown_op')
  }

  pushBrowser(op,token,pair){return this.#alerts.browser(op,token,pair)}
  pushHousehold(house,scope){
    const sender=this.one('SELECT id FROM people WHERE house=? AND scope=?',house,scope)
    if(!sender)return
    const recipients=this.rows('SELECT id FROM people WHERE house=? AND id<>?',house,sender.id)
    this.#alerts.invite(sender.id,recipients.map(row=>row.id))
  }
  async dispatch(house,scope,data){
    let owner
    const result=this.#commit(()=>{
      const now=Date.now()
      if(this.one('SELECT 1 FROM removed WHERE house=?',house))return denied()
      if(!data.op.startsWith('watch.'))this.sweep(now)
      const person=this.register(house,scope,data)
      if(!person)return full()
      owner=person.id
      if(['pushPair','pushStatus','pushRevoke'].includes(data.op))return this.#alerts.profile(owner,data.op,now)
      if(liveOps.has(data.op))return data.op==='state'?this.state(person,data.version):ok()
      if(data.op==='watch.start'&&data.joinRequest!==undefined&&!this.#live.authorize(owner,data,now))
        return fail('room_unavailable',404)
      return this.operate(person,data)
    })
    // Publish only after SQLite has committed authentication and any
    // relationship changes. No await separates authorization from this read.
    if(result.ok&&liveOps.has(data.op)){
      const live=this.#live.dispatch(owner,data,()=>this.#audience(owner),Date.now())
      return live.ok?{...result,presence:live.presence}:live
    }
    if(result.ok&&data.op==='watch.start'&&data.joinRequest)
      this.#live.started(owner,data.joinRequest.device,Date.now())
    if(result.space){
      const {space,a,b,id}=result
      const answer=await this.env.SOCIAL_LISTS.getByName(space).apply(a,b,id,data)
      const {summary,privateChange,...publicResult}=answer
      return this.st.transactionSync(()=>{
        const tie=this.one('SELECT revision FROM ties WHERE space=?',space)
        if(!tie)return denied()
        if(privateChange)this.bump(id)
        if(answer.ok&&answer.revision>tie.revision){
          this.run('UPDATE ties SET summary=?,revision=? WHERE space=?',JSON.stringify(summary),answer.revision,space)
          this.bump(a,b)
        }
        return publicResult
      })
    }
    if(result.status===200){
      if(['code','request','invite','schedule','share','sparkInvite','remove','block','watch.start','pushPair'].includes(data.op))await this.scheduleCleanup()
      if(data.op==='remove'||data.op==='block')await this.retire()
    }
    return result
  }
}
