;(() => {
  'use strict'
  const ttl=7*86400000
  const halfLife=2*86400000
  const finite=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max
  const clean=s=>String(s||'').trim().replace(/[^a-z0-9._-]/gi,'').slice(0,45).toLowerCase()
  const key=(source,language,name)=>[source,clean(language)||'sub',clean(name)].join('/')
  // IDs are local to each catalog. An explicit mismatch rules out a copy
  // even if the published route and episode number match.
  const sameEpisode=(a,b)=>(a.source||'jk')===(b.source||'jk')&&a.slug===b.slug&&
    String(a.number)===String(b.number)&&['id','episodeId'].every(k=>!a[k]||!b[k]||String(a[k])===String(b[k]))
  const heightOf=media=>finite(media?.videoHeight,8640)?Math.round(media.videoHeight):0
  const preferred=['www.mp4upload.com','www.yourupload.com']
  const preferredHost=host=>preferred.includes(host)
  function entries(source,lang,links){
    const seen=new Set(),counts=new Map(),result=[]
    for(const link of Array.isArray(links)?links:[]){
      try{
        const url=new URL(link.url)
        if(url.protocol!=='https:'||url.port||url.username||url.password||!globalThis.nekoHosts?.includes(url.hostname))continue
        const route=url.hostname==='ok.ru'?/^\/videoembed\/\d+\/?$/:url.hostname==='nhplayer.com'?/^\/v\/[\w-]+\/?$/:/^\/(?:play\/|embed\/|embed-|e\/)[a-z0-9._-]+\/?$/i
        if(!route.test(url.pathname)||globalThis.NekoMediaCheck?.unwantedURL?.(url.href))continue
        url.hash=''
        if(seen.has(url.href))continue
        seen.add(url.href)
        const host=url.hostname,count=(counts.get(host)||0)+1
        counts.set(host,count)
        result.push({url:url.href,host,key:key(source,lang,host+(count>1?'.'+count:''))})
      }catch{}
    }
    if(['av','tio'].includes(source)){
      const rank=({host})=>preferredHost(host)?preferred.indexOf(host):host==='ok.ru'?2:host==='player.zilla-networks.com'?4:3
      result.sort((a,b)=>rank(a)-rank(b))
    }
    return result
  }
  function lossOf(media){
    try{
      const q=media?.getVideoPlaybackQuality?.()
      if(q && q.totalVideoFrames>=120 && finite(q.totalVideoFrames,1e8) && finite(q.droppedVideoFrames,q.totalVideoFrames))
        return q.droppedVideoFrames/q.totalVideoFrames
    }catch{}
  }
  const ahead=(media,at)=>{
    // WebKit may invalidate the element while the viewer document changes.
    try{
      const time=at??media?.currentTime,ranges=media?.buffered
      if(!ranges||!Number.isFinite(time))return 0
      for(let i=0;i<ranges.length;i++){
        const start=ranges.start(i),end=ranges.end(i)
        if(!Number.isFinite(start)||start<0||!Number.isFinite(end)||end<=start)continue
        if(start>time+.05)break
        if(end>time)return end-time
      }
    }catch{}
    return 0
  }
  const routeKey=name=>typeof name==='string'&&/^(jk|hl|av|tio|ht)\/[\w.-]{1,45}\/[\w.-]{1,45}$/.test(name)
  let network=0
  const invalidate=()=>{network++}
  for(const name of ['offline','pagehide','neko-network-policy'])globalThis.addEventListener?.(name,invalidate)
  globalThis.navigator?.connection?.addEventListener?.('change',invalidate)
  // Measure playable seconds delivered per wall-clock second at the selected
  // speed. A ping or a file's advertised resolution cannot tell us this.
  // Keep the last reading briefly through a stall, never the partial window.
  function supply(now,routes){
    const unknown={level:'unknown',rate:null,seconds:0}
    const samples=[]
    let reading=unknown,stamp=-Infinity,wall=0,path=network,rate=0,last=null
    const reset=()=>{samples.length=0;last=null}
    const read=()=>path===network&&now()-stamp<15000&&Date.now()-wall<15000?reading:unknown
    function observe(media,speed=1,name){
      const time=now(),position=media?.currentTime
      if(path!==network||rate!==speed){
        path=network;rate=speed;reading=unknown;reset()
      }
      if(!media||media.paused||media.ended||media.seeking||globalThis.document?.hidden||
        !finite(position,86400)||!finite(speed,8)||!speed){
        reset();return read()
      }
      const buffered=ahead(media),end=position+buffered,room=buffered/speed
      // Fully loaded endings and WebKit's high-water pause are not outages.
      if(!buffered||end+.05>=media.duration){
        reset();return read()
      }
      if(last){
        const elapsed=(time-last.time)/1000
        const moved=(position-last.position)/speed
        if(elapsed<0||elapsed>3||moved<-.05||Math.abs(moved-elapsed)>.65||
          end<last.end-.1||last.media!==media||last.name!==name)reset()
        else if(elapsed<.25)return read()
      }
      last={time,position,end,media,name}
      while(samples.length&&time-samples[0].time>11000)samples.shift()
      samples.push(last)
      const first=samples[0],seconds=(time-first.time)/1000
      if(seconds<4)return read()
      const delivered=Math.max(0,(end-first.end)/speed)
      const ratio=delivered/seconds
      // Do not infer a fast connection from one cached segment or a slow
      // connection from the gap between two ordinary segment downloads.
      let arrivals=0
      for(let i=1;i<samples.length;i++)if(samples[i].end>samples[i-1].end+.02)arrivals++
      let level='steady'
      if(ratio<.85){
        if(room>10||seconds<7&&(room>1.5||arrivals<3))return read()
        level='slow'
      }else if(ratio>=1.65&&arrivals>=3)level='fast'
      else if(seconds<6||arrivals<2)return read()
      stamp=time;wall=Date.now()
      reading={level,rate:Math.min(50,ratio),seconds}
      routes?.noteDelivery?.(name,reading,heightOf(media))
      return reading
    }
    return {read,observe,reset}
  }
  const valid=v=>v&&finite(v.at,Date.now()+60000)&&Date.now()-v.at<ttl&&finite(v.height,8640)&&
    finite(v.load,180)&&finite(v.play,86400)&&finite(v.wait,86400)&&typeof v.fail==='boolean'&&
    (v.loss===undefined||finite(v.loss,1))&&(v.prepared===undefined||typeof v.prepared==='boolean')&&
    (v.cuts===undefined||Number.isSafeInteger(v.cuts)&&finite(v.cuts,250000))&&
    (v.seeks===undefined&&v.seekTime===undefined||
      Number.isSafeInteger(v.seeks)&&v.seeks>0&&v.seeks<=250000&&finite(v.seekTime,86400))
  // Store only numeric aggregates per route. The title, URL, and
  // seek targets never enter the profile settings.
  const fields=['at','height','load','play','wait','fail','loss','prepared','cuts','seeks','seekTime']
  function measurement(sample){
    const row={}
    for(const key of fields){
      const value=sample[key]
      if(value!==undefined)row[key]=typeof value==='number'&&!Number.isInteger(value)?+value.toFixed(6):value
    }
    return row
  }
  function book(saved={},write=()=>{}){
    const preferences=['auto','quality','smooth']
    let priority=saved?.priority==='smooth'?'smooth':saved?.version===2&&saved?.priority==='quality'?'quality':'auto'
    let language='SUB'
    const tracks=new Map()
    const separate=source=>source==='hl'||source==='ht'
    const trackFor=source=>separate(source)?tracks.get(source)||'SUB':language
    function setTrack(source,value){
      if(separate(source)){
        if(/^[a-z][a-z0-9_-]{0,15}$/i.test(value))tracks.set(source,value)
      }else if(['SUB','DUB','LAT'].includes(value))language=value
    }
    const stats=new Map()
    const observed=new Map()
    // Short-lived evidence is local to this profile and connection. It can
    // inform autoplay before the current episode writes its final sample.
    const live=new Map()
    function noteDelivery(name,reading,height){
      if(!routeKey(name)||!height||!finite(height,8640)||!['slow','steady','fast'].includes(reading?.level))return
      live.delete(name)
      live.set(name,{level:reading.level,height,at:Date.now(),network})
      if(live.size>16)live.delete(live.keys().next().value)
    }
    function delivery(name){
      const last=live.get(name)
      return last&&last.network===network&&Date.now()-last.at<90000?last:null
    }
    // The wrong video invalidates that resource alone. Quarantine
    // stays in memory and never transfers titles across profiles.
    const blocked=new Map()
    function resource(name,item){
      if(!routeKey(name)||!item?.slug||item.number==null)return ''
      const [source,track]=name.split('/')
      if(source!==(item.source||'jk'))return ''
      if(source!=='jk'&&item.embeds){
        const lang=Object.keys(item.embeds).find(k=>clean(k)===track)
        const entry=entries(source,lang,item.embeds[lang]).find(link=>link.key===name)
        if(entry){
          const url=new URL(entry.url)
          return url.origin+url.pathname
        }
      }
      return name+'/'+item.slug+'/'+item.number
    }
    function reject(name,item){
      const id=resource(name,item)
      if(!id)return
      blocked.delete(id)
      blocked.set(id,Date.now()+30*60000)
      if(blocked.size>96)blocked.delete(blocked.keys().next().value)
    }
    function denied(id){
      const until=blocked.get(id)
      if(!until)return false
      if(until>Date.now())return true
      blocked.delete(id)
      return false
    }
    const rejected=(name,item)=>blocked.size>0&&denied(resource(name,item))
    for(const [name,samples] of Object.entries(saved?.samples||{}).slice(-80)) {
      if(!routeKey(name)||!Array.isArray(samples))continue
      const rows=samples.filter(valid).slice(-6).map(measurement)
      if(rows.length)stats.set(name,rows)
    }
    const save=()=>write({version:2,priority,samples:Object.fromEntries(stats)})
    function record(name,sample,series=''){
      if(!routeKey(name)||!valid(sample))return
      if(series&&!sample.fail&&sample.height){
        const id=name+'/'+series
        observed.delete(id)
        observed.set(id,{height:sample.height,at:sample.at})
        if(observed.size>96)observed.delete(observed.keys().next().value)
      }
      const recent=(stats.get(name)||[]).filter(valid)
      stats.delete(name)
      stats.set(name,recent.concat(measurement(sample)).slice(-6))
      if(stats.size>80)stats.delete(stats.keys().next().value)
      save()
    }
    function read(name){
      const samples=stats.get(name)?.filter(valid)||[]
      if(!samples.length)return null
      const now=Date.now()
      let weight=0,good=0,fails=0,stall=0,load=0,res=0,known=0,loss=0,frames=0
      let starts=0,proven=false,repeats=0,seekTime=0,seeks=0
      // After several consecutive episodes, all six records may be about
      // the same age. Give more weight to the latest session’s conditions.
      for(const [i,s] of samples.entries()){
        const age=Math.max(0,now-s.at),w=1/Math.pow(2,age/halfLife+(samples.length-1-i)/2)
        weight+=w
        if(s.fail){fails+=w;continue}
        good+=w
        if(s.seeks){
          // A burst of seeks does not represent multiple independent sessions.
          const count=Math.min(4,s.seeks)*w
          seekTime+=count*s.seekTime/s.seeks
          seeks+=count
        }
        if(!s.prepared){
          starts+=w
          load+=s.load*w
          if(age<=halfLife&&s.play>=12&&s.load>0&&s.load<12&&
            s.wait/(s.wait+s.play)<.08&&(!s.seeks||s.seekTime/s.seeks<3.5))proven=true
        }
        stall+=Math.min(.5,s.wait/Math.max(12,s.play+s.wait))*w
        if(s.cuts>1)repeats+=Math.min(3,(s.cuts-1)*60/Math.max(60,s.play+s.wait))*w
        if(s.loss!==undefined){frames+=w;loss+=s.loss*w}
        if(s.height){known+=w;res+=s.height*w}
      }
      const last=samples.at(-1)
      return {height:last.height||0,mean:known?res/known:0,load:starts?load/starts:null,confidence:Math.min(1,good),
        proven,seek:seeks?seekTime/seeks:null,repeats:good?repeats/good:0,stall:good?stall/good:0,loss:frames?loss/frames:0,
        failure:fails/weight,cooling:last.fail&&now-last.at<600000}
    }
    // Use only recent totals for general anime. Exclude failed attempts and brief tests.
    function recentPlayback(){
      const now=Date.now(), recent=[]
      for(const [name,rows] of stats){
        if(!/^(?:jk|av|tio)\//.test(name))continue
        for(const sample of rows){
          if(!valid(sample)||sample.fail||sample.play<30||sample.at>now||now-sample.at>3*86400000)continue
          recent.push(sample)
        }
      }
      const useful=recent.sort((a,b)=>b.at-a.at).slice(0,8)
      if(useful.length<3)return null
      const starts=useful.filter(row=>!row.prepared&&row.load>0)
      return {count:useful.length,
        interrupted:useful.filter(row=>row.wait>=3&&(row.cuts>=2||row.wait/(row.play+row.wait)>=.05)).length,
        starts:starts.length,slow:starts.filter(row=>row.load>=8).length}
    }
    function score(name,series,prior=0){
      const row=read(name),fresh=delivery(name)
      if(!row&&!fresh)return prior
      const smooth=priority==='smooth'
      const local=series&&observed.get(name+'/'+series)
      const height=fresh?.height||(local&&Date.now()-local.at<ttl?local.height:row.mean)
      const quality=height?Math.min(2,Math.max(-1,(height-540)/540)):0
      const pressure=fresh?.level==='slow'?(smooth?32:priority==='auto'?30:12):0
      if(!row)return 8+quality*(smooth?10:24)-pressure
      const dropped=Math.min(.15,Math.max(0,row.loss-.01))*(smooth?320:210)
      const interruptions=Math.min(36,row.repeats*(smooth?14:priority==='auto'?11:7))
      // A buffered seek should barely affect the decision. Measure seek
      // delays separately to avoid counting them again as stalls.
      const seeking=Math.min(50,Math.max(0,(row.seek??0)-.8)*(smooth?10:priority==='auto'?7:4))
      const slowStart=Math.min(30,Math.max(0,(row.load??0)-8)*(smooth?2:1.15))
      if(priority==='auto'){
        const clarity=Math.min(1,quality)*36+Math.max(0,quality-1)*14
        const startup=row.load===null?prior:22-Math.min(36,row.load*1.65)
        const stalls=Math.max(pressure,Math.min(90,row.stall*310)+interruptions)
        return (startup+clarity-stalls-dropped-seeking-slowStart)*row.confidence-row.failure*82-(row.cooling?150:0)
      }
      const startup=row.load===null?prior:18-Math.min(row.load,30)*(smooth?2.3:1.15)
      const stalls=Math.max(pressure,row.stall*(smooth?340:240)+interruptions)
      return startup+quality*(smooth?12:36)
        -stalls-dropped-seeking-slowStart-row.failure*85-(row.cooling?140:0)
    }
    const order=rows=>rows.map((row,i)=>({row,i,score:score(row.key,row.series)}))
      .sort((a,b)=>b.score-a.score||a.i-b.i).map(v=>v.row)
    function automatic(rows,item){
      const ranked=order(rows.filter(row=>row.native&&!rejected(row.key,item)))
      if(priority==='smooth'||ranked.length<2)return ranked
      const candidate=ranked.find(row=>row.key==='jk/1/desu'&&!read(row.key)&&!delivery(row.key))
      const first=ranked[0]
      if(candidate&&candidate!==first&&!delivery(first.key)){
        const history=read(first.key)
        if(!history||first.key==='jk/1/tengu'&&history.mean<=720&&!observed.has(first.key+'/'+first.series)){
          return [candidate,...ranked.filter(row=>row!==candidate)]
        }
      }
      return ranked
    }
    function replacement(rows,visited,provenOnly,item,{budget=Infinity,minHeight=0}={}){
      return automatic(rows,item).find(row=>{
        if(row.active||visited.has(row.key))return false
        if(!provenOnly)return true
        const history=read(row.key)
        return history?.proven&&!history.cooling&&delivery(row.key)?.level!=='slow'&&history.failure<.3&&history.stall<.08&&history.repeats<1&&
          history.loss<.08&&history.load>0&&history.load<12&&(history.seek===null||history.seek<3.5)&&
          history.mean>=minHeight&&history.load+(history.seek??0)<=budget
      })
    }
    // Skip most of the catalog grace period only for a verified route
    // included in the new episode. A title alone proves no host is available.
    function fastStart(item,lang){
      if(priority!=='auto'||!item?.embeds?.[lang])return false
      const rows=entries(item.source,lang,item.embeds[lang]).map(link=>({...link,series:item.slug,native:true}))
      const best=automatic(rows,item)[0]
      if(!best)return false
      const recent=delivery(best.key),past=read(best.key)
      return recent?.level==='fast'&&recent.height>=1080&&
        (!past||!past.cooling&&past.failure<.2&&past.stall<.05&&past.loss<.05)
    }
    function editions(rows,lang='SUB',format='series'){
      const ranked=[]
      // For movies, viewer compatibility alone cannot establish fast startup.
      // Use this initial priority only until measurements for that connection are available.
      const untested=priority==='smooth'||priority==='auto'&&format==='film'?5:15
      for(const row of rows){
        const source=row?.source
        if(!['jk','av','tio','hl','ht'].includes(source)||source==='jk'&&lang!=='SUB')continue
        let value
        if(source!=='jk'&&row.embeds){
          const links=entries(source,lang,row.embeds[lang])
          const first=automatic(links.map(link=>({...link,series:row.slug,native:true})),row)[0]
          if(!first)continue
          value=score(first.key,row.slug,preferredHost(first.host)?untested:0)
        }else{
          const prefix=source+'/'+(source==='jk'?'1':clean(lang))+'/'
          const known=[...new Set([...stats.keys(),...live.keys()])].filter(name=>name.startsWith(prefix)&&(read(name)||delivery(name)))
          const eligible=known.filter(name=>!rejected(name,row))
          if(eligible.length)value=Math.max(...eligible.map(name=>score(name,row.slug)))
          else{
            // JK reveals its servers when the page opens. If the only
            // known video was incorrect, try other editions first.
            const failed=source==='jk'&&[...blocked.keys()].some(id=>
              id.startsWith(prefix)&&id.endsWith('/'+row.slug+'/'+row.number)&&denied(id))
            value=failed?-300:source==='jk'?10:0
          }
        }
        ranked.push({row,value})
      }
      return ranked.sort((a,b)=>b.value-a.value).map(v=>v.row)
    }
    return {record,read,noteDelivery,fastStart,reject,rejected,recentPlayback,order,automatic,replacement,editions,trackFor,setTrack,get priority(){return priority},
      get language(){return language},
      set language(v){setTrack('jk',v)},
      set priority(v){priority=preferences.includes(v)?v:'auto';save()},
      clear(){stats.clear();observed.clear();live.clear();blocked.clear();save()}}
  }
  const canPrefetch=()=>!globalThis.document?.hidden&&navigator.onLine!==false&&
    !navigator.connection?.saveData&&!['slow-2g','2g'].includes(navigator.connection?.effectiveType)&&!globalThis.nekoLimitPrefetch
  // Measure continuous coverage in wall-clock seconds. Segments can arrive
  // in bursts, so two consecutive events cannot establish throughput.
  function prefetchGuard(){
    let running=false,conservative=false,history=[],rate=1
    function reset(risk=false){
      const release=running
      running=false
      history.length=0
      conservative=risk
      return release
    }
    function update({left,ahead,speed,ready,cuts=0,delivery}){
      const fast=delivery?.level==='fast'&&!cuts
      const slow=delivery?.level==='slow'
      const jumped=rate!==speed||history.length&&left>history.at(-1).left+.1
      if(!Number.isFinite(left)||left<=0||left>60||!Number.isFinite(ahead)||ahead<0||!ready)
        return {action:'idle',release:reset(running||left<=42)}
      if(left>42&&!fast&&(!running||jumped))return {action:'idle',release:reset(conservative)}
      if(jumped)history=[]
      rate=speed
      while(history.length&&history[0].left-left>7)history.shift()
      if(!history.length||history.at(-1).left-left>=.5)history.push({left,ahead})
      const first=history[0],elapsed=first.left-left
      const drain=elapsed>=4?(first.ahead-ahead)/elapsed:0
      const covered=ahead>0&&ahead+.05>=left
      // Separate the start and release thresholds to avoid repeated downloads.
      const risk=slow||ahead<(left>42?12:7)||drain>.25&&ahead<left*drain+3
      if(!covered&&running&&risk)conservative=true
      // A genuinely recovered link can earn another attempt. A single
      // segment arriving after a drop cannot restart the hidden player.
      if(conservative&&fast&&elapsed>=6&&drain<-.5&&ahead>=Math.max(20,left*.6))conservative=false
      const safe=running?!risk:!conservative&&cuts<2&&!risk&&ahead>=(cuts?18:12)
      const early=fast&&ahead>=Math.max(24,left*.5)
      const video=(left<=38||early||running&&!jumped)&&(covered||safe)
      const release=running&&!video
      running=video
      return {action:video?'video':ahead>=(slow?10:4)?'links':'idle',release}
    }
    return {reset,update,get active(){return running}}
  }
  function attempt(now=()=>performance.now(),routes=globalThis.nekoRoutes){
    const start=now()
    const delivery=supply(now,routes)
    let first=null,since=null,stalled=null,played=0,lost=0,cuts=0
    let seeking=null,seeks=0,seekTime=0
    const seeked=()=>{
      if(seeking===null)return
      seekTime+=Math.max(0,now()-seeking)
      seeks++
      seeking=null
    }
    const recentStalls=[]
    const recent=()=>recentStalls.filter(entry=>now()-entry.at<=60000)
    const add=()=>{
      delivery.reset()
      if(since!==null)played+=Math.max(0,now()-since)
      since=null
    }
    const recover=(resumed=false)=>{
      if(stalled===null)return
      const ms=now()-stalled
      if(ms>=350){lost+=ms;cuts++}
      if(resumed&&ms>=350){
        recentStalls.push({at:now(),ms})
        if(recentStalls.length>8)recentStalls.shift()
      }
      stalled=null
    }
    return {
      get delivery(){return delivery.read()},
      observe(media,speed,name){
        return since===null?delivery.read():delivery.observe(media,speed,name)
      },
      play(){
        if(first===null)first=now()
        seeked()
        recover(true)
        since??=now()
      },
      waiting(){
        if(first===null||since===null)return
        add()
        stalled=now()
      },
      pause(){seeking=null;add();recover()},
      seek(requested=false){
        // The seeking event may arrive after currentTime is set.
        // A new explicit target replaces the previous one.
        if(first!==null&&(since!==null||stalled!==null||seeking!==null)&&
           (requested||seeking===null))seeking=now()
        add();stalled=null;recentStalls.length=0
      },
      seeked,
      get repeated(){return recent().filter(entry=>entry.ms>=1500).length>=2},
      // Suggest switching only during a stall. Let smooth playback
      // continue. The alternative must make up for lost time.
      get interruptionBudget(){
        if(stalled===null||now()-stalled<350||recentStalls.length<4)return 0
        const window=recent()
        if(window.length<4)return 0
        const seconds=(window.reduce((sum,entry)=>sum+entry.ms,0)+now()-stalled)/1000
        return seconds>=2.5?Math.min(seconds,5):0
      },
      get loading(){return first===null},
      get stalled(){return stalled!==null},
      get cuts(){return cuts+(stalled!==null&&now()-stalled>=350?1:0)},
      get elapsed(){return (now()-start)/1000},
      get delay(){return stalled===null?0:(now()-stalled)/1000},
      sample(media,fail=false) {
        const at=now()
        return {at:Date.now(),height:heightOf(media),loss:lossOf(media),load:((first??at)-start)/1000,
          play:(played+(since===null?0:at-since))/1000,
          wait:(lost+(stalled!==null&&at-stalled>=350?at-stalled:0))/1000,
          ...(seeks?{seeks,seekTime:seekTime/1000}:{}),
          cuts:cuts+Number(stalled!==null&&at-stalled>=350),fail}
      }
    }
  }
  globalThis.NekoRouting={canPrefetch,prefetchGuard,book,attempt,key,ahead,heightOf,entries,preferredHost,sameEpisode}
  globalThis.nekoRoutes=book(globalThis.serverStats,settings=>{
    globalThis.webkit?.messageHandlers?.neko?.postMessage({action:'serverStats',value:JSON.stringify(settings),profileID:globalThis.profileBook?.active,session:globalThis.nekoSession})
  })
})()
