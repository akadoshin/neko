import {serviceNames,validBatch} from './ops-events.mjs'
import {dateLabel,localDay} from './usage-wire.mjs'

export const checks=['api','catalog','trends','calendar','web','updates','usage']
const fields=['requests','ok','limited','clientErrors','errors','ms','slow','hit','miss']
const columns=fields.join(',')
const increment=fields.map(f=>f+'='+f+'+excluded.'+f).join(',')
const sums=fields.map(f=>'sum('+f+') AS '+f).join(',')
const iso=ms=>new Date(ms).toISOString()

// One row per service or outcome per Bogotá day. All keys are bounded even
// when an attacker varies request paths, versions, or authorization headers.
export class OperationsStore {
  constructor(sql,now=Date.now()){
    this.db=sql
    sql.exec(`
      CREATE TABLE IF NOT EXISTS started (id INTEGER PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS totals (d INTEGER, name TEXT, n INTEGER NOT NULL, PRIMARY KEY(d,name)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS http (d INTEGER, name TEXT, ${fields.map(f=>f+' INTEGER NOT NULL').join(',')},
        PRIMARY KEY(d,name)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS probes (slot INTEGER, name TEXT, at INTEGER NOT NULL, ok INTEGER NOT NULL,
        status INTEGER NOT NULL, ms INTEGER NOT NULL, age INTEGER, stale INTEGER, editions INTEGER,
        PRIMARY KEY(slot,name)) WITHOUT ROWID;
    `)
    sql.exec('INSERT OR IGNORE INTO started VALUES(1,?)',now)
  }
  all(...args){return this.db.exec(...args).toArray()}
  count(event,n=1,now=Date.now()){
    const names=Array.isArray(event)?event:[event]
    if(!validBatch(names,n))return
    const d=localDay(now)
    for(const name of names)this.db.exec(
      'INSERT INTO totals VALUES(?,?,?) ON CONFLICT(d,name) DO UPDATE SET n=n+excluded.n',d,name,n)
  }
  request(name,status,ms,cache,events=[],now=Date.now()){
    if(!serviceNames.has(name)||!Number.isInteger(status)||status<100||status>599||
       !Number.isInteger(ms)||ms<0||ms>300000)return
    const ok=status===101||status>=200&&status<400
    const limited=status===429
    this.db.exec(`INSERT INTO http(d,name,${columns}) VALUES(?,?,1,?,?,?,?,?,?,?,?)
      ON CONFLICT(d,name) DO UPDATE SET ${increment}`,localDay(now),name,+ok,+limited,
      +(status>=400&&status<500&&!limited),+(status>=500),ms,+(ms>(name==='mika'?10000:2000)),
      +(cache==='HIT'),+(cache==='MISS'))
    this.count(events,1,now)
  }
  sample(results,now){
    // Coalesce close-together alarms and scheduled retries into the same slot.
    const slot=Math.floor(now/600000)
    for(const {name,ok,status,ms,ageSeconds,stale,editions} of results){
      if(!checks.includes(name)||typeof ok!=='boolean'||!Number.isSafeInteger(status)||
        !Number.isSafeInteger(ms)||ms<0||status<0||status>599)continue
      this.db.exec('INSERT OR REPLACE INTO probes VALUES(?,?,?,?,?,?,?,?,?)',slot,name,now,+ok,status,ms,
        Number.isSafeInteger(ageSeconds)?ageSeconds:null,typeof stale==='boolean'?+stale:null,
        Number.isSafeInteger(editions)?editions:null)
    }
    this.db.exec('DELETE FROM probes WHERE slot<=?',slot-144)
    const first=localDay(now)-29
    this.db.exec('DELETE FROM totals WHERE d<?',first)
    this.db.exec('DELETE FROM http WHERE d<?',first)
  }
  report(now){
    const d=localDay(now),periods={}
    for(const size of [1,7,30]){
      const bounds=[d-size+1,d]
      const events=Object.fromEntries(this.all(
        'SELECT name,sum(n) AS n FROM totals WHERE d BETWEEN ? AND ? GROUP BY name',...bounds).map(row=>[row.name,row.n]))
      const services=this.all(`SELECT name,${sums} FROM http WHERE d BETWEEN ? AND ? GROUP BY name ORDER BY requests DESC,name`,...bounds)
      periods[size]={events,services}
    }
    const latest=this.all(`WITH monitor AS (SELECT name, count(*) AS samples, sum(ok) AS passed, max(slot) AS slot
      FROM probes WHERE slot>? GROUP BY name) SELECT p.*,samples,passed FROM probes p JOIN monitor USING(name,slot)`,
      Math.floor(now/600000)-144)
    return {schema:1,since:iso(this.all('SELECT at FROM started WHERE id=1')[0].at),generatedAt:iso(now),today:dateLabel(d),periods,
      checks:checks.flatMap(name=>{
        const row=latest.find(r=>r.name===name)
        if(!row)return []
        const {at,ok,status,ms,samples,passed,age,stale,editions}=row
        return [{name,at:iso(at),ok:!!ok,status,ms,samples,passed,...(age===null?{}:{ageSeconds:age}),
          ...(stale===null?{}:{stale:!!stale}),...(editions===null?{}:{editions})}]
      })}
  }
}
