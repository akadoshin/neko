import {counters,localDay,dateLabel} from './usage-wire.mjs'

const cols=counters.join(',')
const sumCols=counters.map(k=>'sum('+k+') AS '+k).join(',')
const sumTotals=counters.map(k=>'coalesce(sum('+k+'),0) AS '+k).join(',')
const updateCols=counters.map(k=>k+'=max('+k+',excluded.'+k+')').join(',')
const advanced=counters.map(k=>'excluded.'+k+'>'+k).join(' OR ')
const engaged='(activeSeconds>=10 OR plays>0)'
const metrics=`count(*) reporting,coalesce(sum(firstSeen),0) installs,coalesce(sum(fresh),0) fresh,
  coalesce(sum(active),0) active,coalesce(sum(played),0) activated,${sumTotals}`
const epochVersion=s=>s.split('.').reduce((n,v)=>1000*n+Number(v),0)

export class UsageStore {
  constructor(sql){
    this.sql=sql
    // This database belongs to one product. No account, IP, query or content fields.
    sql.exec(`
      CREATE TABLE IF NOT EXISTS devices (
        id TEXT PRIMARY KEY, first INTEGER NOT NULL, last INTEGER NOT NULL,
        fresh INTEGER NOT NULL, platform TEXT NOT NULL
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS seen ON devices(last);
      CREATE INDEX IF NOT EXISTS entrants ON devices(first);
      CREATE TABLE IF NOT EXISTS activity (
        id TEXT NOT NULL, d INTEGER NOT NULL, version TEXT NOT NULL, epoch INTEGER NOT NULL,
        ${counters.map(k=>k+' INTEGER NOT NULL').join(',')},
        PRIMARY KEY(id,d)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS by_day ON activity(d);
      CREATE TABLE IF NOT EXISTS revoked (id TEXT PRIMARY KEY, untilDay INTEGER NOT NULL) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS expire ON revoked(untilDay);
    `)
  }
  all(...args){return this.sql.exec(...args).toArray()}
  one(...args){return this.all(...args)[0]}
  // These synchronous writes share a single transaction at the Durable Object boundary.
  apply(id,event,today){
    if(event.erase){
      this.sql.exec('DELETE FROM activity WHERE id=?',id)
      this.sql.exec('DELETE FROM devices WHERE id=?',id)
      // Only a one-way deletion marker survives. It expires after the offline retry window.
      this.sql.exec('INSERT OR IGNORE INTO revoked VALUES(?,?)',id,today+8)
      return 204
    }
    const {d,platform,kind,version,values}=event
    if(d>today||d<today-6)return 400
    if(this.one('SELECT 1 FROM revoked WHERE id=? AND untilDay>?',id,today))return 410
    const previous=this.one('SELECT platform FROM devices WHERE id=?',id)
    if(previous&&previous.platform!==platform)return 400
    this.sql.exec(`INSERT INTO devices VALUES(?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET first=min(first,excluded.first),last=max(last,excluded.last)
      WHERE first>excluded.first OR last<excluded.last`,id,d,d,Number(kind==='new'),platform)
    // Native counters increase throughout one day. Out-of-order submissions and
    // retries can advance a total but never double it or roll back an upgrade.
    this.sql.exec(`INSERT INTO activity(id,d,version,epoch,${cols}) VALUES(?,?,?,?,${counters.map(()=>'?').join(',')})
      ON CONFLICT(id,d) DO UPDATE SET version=CASE WHEN excluded.epoch>epoch THEN excluded.version ELSE version END,
      epoch=max(epoch,excluded.epoch),${updateCols} WHERE excluded.epoch>epoch OR ${advanced}`,
      id,d,version,epochVersion(version),...values)
    return 204
  }
  prune(today){
    const start=today-89
    this.sql.exec('DELETE FROM activity WHERE d<?',start)
    this.sql.exec('DELETE FROM devices WHERE last<?',start)
    this.sql.exec('UPDATE devices SET first=-1,fresh=0 WHERE first>=0 AND first<?',start)
    this.sql.exec('DELETE FROM revoked WHERE untilDay<=?',today)
  }
  totals(from,to,group){
    // Attribute an installation to its last observed version in the window,
    // even if the device upgraded several times during that period.
    const dimension=group==='platform'?'platform':group==='version'?'platform,version':null
    const select=dimension?dimension+',':''
    const suffix=dimension?'GROUP BY '+dimension+' ORDER BY reporting DESC, '+dimension:''
    return this.all(`WITH per_device AS (
      SELECT a.id,platform,${group==='version'?'(SELECT version FROM activity WHERE id=a.id AND d<=?2 ORDER BY d DESC LIMIT 1) version,':''}
        max(d=first) firstSeen,max(d=first AND fresh=1) fresh,
        max(${engaged}) active,max(plays>0) played,${sumCols}
      FROM activity a JOIN devices USING(id) WHERE d BETWEEN ?1 AND ?2 GROUP BY a.id
    ) SELECT ${select}${metrics} FROM per_device ${suffix}`,from,to)
  }
  report(now){
    const today=localDay(now)
    const rows=this.all(`SELECT d,count(*) reporting,sum(d=first) installs,sum(d=first AND fresh=1) fresh,
        sum(${engaged}) active,sum(plays>0) activated,${sumCols}
      FROM activity JOIN devices USING(id) WHERE d BETWEEN ? AND ? GROUP BY d`,today-29,today)
    const byDay=new Map(rows.map(({d,...row})=>[d,row]))
    const empty=Object.fromEntries(['reporting','installs','fresh','active','activated',...counters].map(k=>[k,0]))
    const daily=Array.from({length:30},(_,i)=>{
      const day=today-29+i
      return {day:dateLabel(day),...(byDay.get(day)??empty)}
    })
    const periods={},previous={}
    for(const n of [1,7,30,90]){
      periods[n]=n===1?{...(byDay.get(today)??empty)}:this.totals(today-n+1,today)[0]
      if(n<90)previous[n]=this.totals(today-2*n+1,today-n)[0]
    }
    // Only include cohorts whose actual return day has already ended.
    const retention=[1,7,30].map(days=>({days,...this.one(`
      SELECT count(*) eligible,coalesce(sum(${engaged}),0) returned
      FROM devices LEFT JOIN activity ON activity.id=devices.id AND activity.d=devices.first+?
      WHERE devices.first BETWEEN ? AND ?`,days,today-30-days,today-1-days)}))
    const dormant=this.one(`WITH engaged AS (
        SELECT id,d,lag(d) OVER(PARTITION BY id ORDER BY d) prior
        FROM activity WHERE ${engaged} AND d BETWEEN ?1-89 AND ?1
      ), state AS (
        SELECT id,?1-max(d) gap,max(d>=?1-6 AND d-prior>7) back FROM engaged GROUP BY id
      ) SELECT count(*) FILTER(WHERE gap BETWEEN 7 AND 29) atRisk,
        count(*) FILTER(WHERE gap>=30) lapsed,count(*) FILTER(WHERE back) reactivated FROM state`,today)
    const earliest=this.one('SELECT min(d) d FROM activity').d
    return {
      generatedAt:new Date(now).toISOString(),today:dateLabel(today),zone:'America/Bogota',
      since:earliest==null?null:dateLabel(earliest),daily,periods,previous,retention,dormant,
      platforms:this.totals(today-29,today,'platform'),
      versions:this.totals(today-29,today,'version')
    }
  }
}
