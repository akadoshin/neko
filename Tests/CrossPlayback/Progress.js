// Included inside Harness.js. Each host has an independent in-memory shelf.
// The live coordinator consumes the same player pulses as the native relay.
globalThis.profileBook={active:'main',profiles:[{id:'main',name:'Viewer'}]}
globalThis.nekoSession='fixture'
const progressState={remember:true,history:[]}
const progressShelf={
  reset:rows=>{progressState.history=rows},
  encode:()=>JSON.stringify(progressState)
}
let persisted=''
globalThis.exportProgress=()=>NekoAccount.encode(NekoAccount.capture(JSON.parse(persisted)))
globalThis.nekoTogether=NekoTogether({
  state:progressState,shelf:progressShelf,
  allowed:r=>r?.source===record.source&&r?.slug===record.slug&&!r?.privateVideo,
  historyRecord:r=>({...r}),completed:r=>!!r?.completed,persist:()=>{persisted=progressShelf.encode()},
  icon:nekoIcon,notice:m=>errors.push(m),en:true,playing:()=>playing,holding:()=>duoHolding
})
globalThis.inspectProgress=()=>{
  const saved=persisted?JSON.parse(persisted):progressState
  const records=saved.sharedProgress||[]
  return JSON.stringify({
    tracking:nekoTogether.tracking(),history:saved.history,records,
    seconds:saved.history[0]?.seconds||0,completed:!!saved.history[0]?.completed,
    intervals:records.flatMap(r=>r.intervals)
  })
}
