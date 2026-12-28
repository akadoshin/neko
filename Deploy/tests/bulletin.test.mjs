import test from 'node:test'
import assert from 'node:assert/strict'
import {digest,publication,publishedView} from '../bulletin.mjs'

const fetchedAt=1_800_000_000
const clock=seconds=>fetchedAt+seconds
const rows=[3,7200,9100,100000].map((seconds,i)=>({name:'Series',date:clock(seconds),episode:i+1}))
const original={fetchedAt,stale:false,items:rows}

test('Calendar titles decode once and survive publication without reinterpretation',()=>{
  const titles=['<b>Rock</b>&nbsp;&amp; Roll &#039;99 &quot;Live&quot;', 'A &amp;quot; B', 'A &amp;amp; B']
  const airingSchedules=titles.map((romaji,i)=>({airingAt:clock(60),episode:i+1,
    media:{type:'ANIME',isAdult:false,id:i+1,title:{romaji}}}))
  const page=digest('calendar',{data:{Page:{airingSchedules}}},fetchedAt)
  assert.deepEqual(page.items.map(r=>r.name),['Rock & Roll \'99 "Live"'])
  assert.deepEqual(publication('calendar',page,fetchedAt),page)
})

test('A scheduled publication survives a late run without resetting its age',()=>{
  const trends={fetchedAt,stale:false,items:[{id:1}]}
  assert.deepEqual(publishedView('trends',trends,clock(7199)),{value:trends,until:clock(7200)})
  for(const age of [7200,32500,86399]){
    const delayed=publishedView('trends',trends,clock(age))
    assert.deepEqual(delayed,{value:{...trends,stale:true},until:clock(86400)})
  }
  assert.equal(trends.stale,false)
  assert.equal(publishedView('trends',trends,clock(86400)),null)
  assert.equal(publishedView('trends',undefined,fetchedAt),null)
  assert.equal(publishedView('trends',trends,clock(-61)),null)
})

test('Calendar expires at the next showing, drops past events and never promises an empty schedule',()=>{
  assert.equal(publishedView('calendar',original,fetchedAt).until,clock(3))
  const view=publishedView('calendar',original,clock(7200))
  assert.equal(view.until,clock(9100))
  assert.equal(view.value.stale,true)
  assert.deepEqual(view.value.items,rows.slice(2))
  assert.equal(publishedView('calendar',original,clock(9100)).until,clock(86400))
  assert.equal(publishedView('calendar',original,clock(86400)),null)
  assert.equal(publishedView('calendar',{...original,items:rows.slice(0,2)},clock(7200)),null)
  assert.equal(original.items.length,4)
})

test('Direct updates preserve short and no-store lifetimes without caching past the next event',()=>{
  assert.equal(publishedView('calendar',original,fetchedAt,fetchedAt).until,fetchedAt)
  assert.equal(publishedView('calendar',original,fetchedAt,clock(900)).until,clock(3))
  const view=publishedView('calendar',original,clock(5),clock(900))
  assert.deepEqual(view.value.items,rows.slice(1))
  assert.equal(view.until,clock(900))
})
