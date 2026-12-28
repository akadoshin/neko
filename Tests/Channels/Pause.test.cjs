const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')
const {webcrypto}=require('node:crypto')
const app=readFileSync(require.resolve('../../Resources/app.js'),'utf8')
const block=app.slice(app.indexOf('  function openChannel('),app.indexOf('  function adjacent('))

for(const paused of [true,false]){
  test('Pause persists across catalog and channel changes · '+(paused?'pausado':'reproduciendo'),async()=>{
    const messages=[],attempts=[]
    const context={
      document:{hidden:false},navigator:{onLine:true},crypto:webcrypto,channelLink:()=>true,
      isHL:()=>false,standalone:()=>false,channel:()=>false,channelSession:null,usage:null,
      cinema:{part:()=>'',format:()=>''},ChannelCatalog:{video:()=> 'https://www.youtube.com/watch?v=abcdefghijk',find:()=>null},
      post:(type,params)=>messages.push({type,...params}),playItem:(_,options)=>attempts.push(options),
      report:()=>{},owner:{slug:'prueba',language:'Subtitulado',number:'1'},paused,
      plan:{take:async language=>({language})}
    }
    vm.runInNewContext(block+'\nplayChannel(owner,owner,134,plan,paused)',context)
    const {url,token,type,resume,startPaused}=messages[0]
    assert.equal(type,'watchProvider')
    assert.equal(resume,134)
    assert.equal(startPaused,paused)
    context.nekoChannel({type:'failed',url,token,seconds:134})
    await new Promise(setImmediate)
    assert.equal(attempts.length,1)
    assert.equal(attempts[0].paused,paused)
    assert.equal(attempts[0].resume,134)
    assert.equal(attempts[0].language,'SUB')
    vm.runInNewContext('playChannel(owner,owner,134,plan,paused)',context)
    const next=messages.at(-1)
    context.nekoChannel({...next,type:paused?'playing':'paused',seconds:148,duration:1200})
    context.nekoChannel({...next,type:'failed',seconds:148})
    await new Promise(setImmediate)
    assert.equal(attempts.length,2)
    assert.equal(attempts[1].paused,!paused)
    assert.equal(attempts[1].resume,148)
  })
}
