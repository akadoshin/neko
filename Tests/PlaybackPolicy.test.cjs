const {test}=require('node:test')
const assert=require('node:assert/strict')
const {transferMonitor,prioritizeStream}=require('../Resources/player.js')

test('A slow stream earns bounded extra time only for new contiguous data',()=>{
  let now=0
  const buffer=transferMonitor(()=>now)
  for(let i=1;i<=35;i++){
    now+=1000
    buffer.observe(100,i*.06)
  }
  assert(buffer.filling(now,2.1))
  assert(!buffer.filling(now,4),'A stuck decoder already has enough data')
  now+=1000
  buffer.observe(100,2.2)
  assert(!buffer.filling(now,2.2),'An unusable trickle must eventually time out')
  buffer.reset()
  assert(!buffer.recent,'A seek cannot inherit the previous download')
})

test('Movement inside an existing range and progress events alone do not count as arrivals',()=>{
  let now=0
  const buffer=transferMonitor(()=>now)
  buffer.observe(12,1)
  for(let i=1;i<=5;i++){
    now+=1000
    buffer.observe(12+i/10,1-i/10)
  }
  assert(!buffer.recent)
  buffer.observe(100,0)
  assert(!buffer.recent)
  buffer.observe(100,.03)
  assert(buffer.recent)
  assert(!buffer.filling(1000,0),'An evicted range cannot prolong waiting')
})

test('Download priority uses seconds of playback, hysteresis and time remaining',()=>{
  for(const [level,start,release] of [['slow',8,18],['steady',4,12],['unknown',4,12],['fast',3,8]]){
    for(const rate of [.75,1,1.5,2]){
      assert(prioritizeStream(false,level,start*rate-.1,100,rate))
      assert(!prioritizeStream(false,level,start*rate,100,rate))
      assert(prioritizeStream(true,level,start*rate,100,rate))
      assert(!prioritizeStream(true,level,release*rate,100,rate))
      assert(!prioritizeStream(true,level,1,1,rate))
    }
  }
})
