// Exercise the real social dialog and deck in both motion modes. Only the
// profile, catalog and responses from the account bridge are fixtures.
const {webkit,chromium}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const read=f=>fs.readFileSync(path.resolve(__dirname,'../Resources',f),'utf8')

async function setup(page){
  page.setDefaultTimeout(4000)
  await page.route('**/*',route=>route.abort())
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body></body>')
  for(const name of ['app','social','match-deck','presence'])await page.addStyleTag({content:read(name+'.css')})
  for(const name of ['icons','shared-progress','presence','match-catalog','match-deck','social'])await page.addScriptTag({content:read(name+'.js')})
  await page.evaluate(async()=>{
    const me={id:'host',name:'Sol'},peer={id:'friend',name:'Yuki'},guest={id:'local',name:'Mochi'}
    const index=['cloud','comet','moon'].map(slug=>({slug,source:'jk',title:'Series '+slug,year:'2021',format:'series'}))
    const fixture=globalThis.fixture={locked:false,writes:[],sent:[],revision:1,items:index.map(r=>({...r,key:r.slug}))}
    globalThis.NekoExplore={index:()=>index}
    globalThis.profileBook={profiles:[me,guest]}
    const state=()=>({ok:true,contacts:[peer],me,version:fixture.revision,sent:structuredClone(fixture.sent)})
    const request=async({op,key,value,item,...fields})=>{
      if(op==='state')return state()
      if(op==='sparkInvite'){
        fixture.sent.push({kind:op,to:fields.peer,format:fields.format,day:fields.day,round:fields.round})
        fixture.revision++
        return state()
      }
      if(op==='vote'){
        fixture.writes.push([key,value])
        if(fixture.defer){
          fixture.defer=false
          return new Promise(resolve=>{fixture.fail=()=>resolve({ok:false,error:'offline'})})
        }
        const row=fixture.items.find(r=>r.key===key)
        if(!row)return {ok:false,error:'conflict'}
        row.vote=value
        row.match=value&&fixture.peerPick===key
      }else if(op==='add'){
        fixture.items.push({...item,key:item.slug})
        fixture.revision++
      }else if(op!=='list')throw new Error('Unexpected bridge operation: '+op)
      return {ok:true,revision:fixture.revision,items:structuredClone(fixture.items),sparks:[],sparkInvites:true}
    }
    globalThis.social=NekoSocial({
      en:true,icon:nekoIcon,profile:()=>me.id,profileName:()=>me.name,state:()=>({}),local:()=>[guest],
      isLinked:()=>true,isLocked:()=>fixture.locked,allowed:()=>true,poster:()=>'',watch:()=>null,
      notice:()=>{},playing:()=>null,request
    })
    social.start()
    await social.refresh()
    social.open(null,{tab:'pair',peer:peer.id})
  })
  await page.locator('.nsx-sparkLink').click()
  await page.locator('.nmd-title').waitFor()
}

async function reviewMatch(page){
  await page.evaluate(()=>{fixture.peerPick='cloud'})
  await page.locator('.nmd-like').click()
  const winner=page.locator('.nmd-reveal .nmd-winner')
  assert.equal(await winner.textContent(),'Series cloud')
  await page.locator('.nmd-mine').click()
  await page.getByRole('button',{name:'View match',exact:true}).click()
  assert.equal(await winner.textContent(),'Series cloud')
  assert.deepEqual(await page.evaluate(()=>fixture.writes),[['cloud',true]])
}

async function finishRound(page){
  await page.locator('.nmd-like').click()
  await page.locator('.nmd-pass').click()
  await page.locator('.nmd-pass').click()
  const finish=page.locator('.nmd-finish')
  await finish.waitFor()
  assert.equal(await finish.locator('.nmd-portrait').count(),2)
  assert.equal(await finish.locator('.nmd-row,.nmd-cover,img').count(),0,'Show the two profiles without revealing picks')
  for(const [width,height] of [[320,568],[740,335],[1080,780],[390,780]]){
    await page.setViewportSize({width,height})
    const fits=await finish.evaluate(node=>{
      const scroll=node.closest('.nsx-scroll')
      const area=scroll.getBoundingClientRect()
      return scroll.scrollWidth<=scroll.clientWidth+1&&[...node.querySelectorAll('button')].every(button=>{
        const box=button.getBoundingClientRect()
        return box.height>=44&&box.left>=area.left-1&&box.right<=area.right+1&&box.top>=area.top-1&&box.bottom<=area.bottom+1
      })
    })
    assert(fits,'End-of-round controls should fit without scrolling at '+width)
  }
  assert.equal(await page.locator('.nsx-head .nmd-mine').count(),1)
  assert.equal(await finish.getByRole('button',{name:/picks/i}).count(),0)
  assert.doesNotMatch(await finish.textContent(),/Series /,'The recap must not show private picks')
  await page.locator('.nmd-mine').click()
  assert.deepEqual(await page.locator('.nmd-rowInfo strong').allTextContents(),['Series cloud'])
  await page.getByRole('button',{name:'See results',exact:true}).click()
  await finish.locator('.nmd-invite').click()
  await finish.locator('.nmd-invite:disabled').waitFor()
  assert.equal(await page.evaluate(()=>fixture.sent.length),1)
  await finish.getByRole('button',{name:'Undo',exact:true}).click()
  assert.equal(await page.locator('.nmd-title').textContent(),'Series moon')
  await page.locator('.nmd-pass').click()
  await finish.locator('.nmd-invite:disabled').waitFor()
  await page.evaluate(async()=>{fixture.sent=[];fixture.revision++;await social.refresh()})
  assert(await finish.locator('.nmd-invite').isEnabled(),'A dismissed invitation must not stay marked sent')

  // A title added after the deal should be the next card. Past choices
  // must not be redealt when the picker returns to this navigation frame.
  await page.evaluate(()=>NekoExplore.index().push({slug:'sun',source:'jk',title:'Series sun',year:'2023'}))
  await finish.getByRole('button',{name:'Add title',exact:true}).click()
  await page.locator('.nsx-catalogSearch input').fill('sun')
  await page.locator('.nsx-results button',{hasText:'Series sun'}).click()
  assert.equal(await page.locator('.nmd-title').textContent(),'Series sun')
  await page.locator('.nmd-pass').click()
  await finish.waitFor()
  assert.deepEqual(await page.evaluate(()=>fixture.writes),[['cloud',true]])
}

async function removed(page){
  await page.locator('.nmd-like').click()
  await page.locator('.nmd-title',{hasText:'Series comet'}).waitFor()
  assert(await page.locator('.nmd-undo').isEnabled())
  await page.evaluate(async()=>{
    fixture.items.shift()
    fixture.revision++
    await social.refresh()
  })
  assert.equal(await page.locator('.nmd-title').textContent(),'Series comet')
  assert.equal(await page.locator('.nmd-progress .nmd-count').textContent(),'01 / 02')
  assert(await page.locator('.nmd-undo').isDisabled(),'A deleted shared card cannot be undone')
  await page.keyboard.press('Control+z')
  assert.deepEqual(await page.evaluate(()=>fixture.writes),[['cloud',true]])
  assert.equal(await page.locator('.nsx-error:visible').count(),0)
  // Delete the active card between the last poll and the vote. The server
  // rejects the stale key and the next card must not inherit that vote.
  await page.evaluate(()=>{fixture.items.shift();fixture.revision++})
  await page.locator('.nmd-like').click()
  await page.locator('.nmd-title',{hasText:'Series moon'}).waitFor()
  assert.equal(await page.locator('.nmd-progress .nmd-count').textContent(),'01 / 01')
  assert(await page.locator('.nmd-undo').isDisabled())
  assert.deepEqual(await page.evaluate(()=>fixture.writes),[['cloud',true],['comet',true]])
}

async function slowVote(page){
  await page.evaluate(()=>{fixture.defer=true})
  await page.locator('.nmd-like').click()
  await page.locator('.nmd-deck[data-pending]').waitFor()
  await page.locator('.nmd-notice').waitFor()
  assert(await page.locator('.nmd-notice').innerText())
  const visible=await page.locator('.nmd-card').evaluate(card=>{
    const r=card.getBoundingClientRect(),deck=card.closest('.nmd-deck').getBoundingClientRect()
    return +getComputedStyle(card).opacity>0&&r.left+r.width/2>deck.left&&r.left+r.width/2<deck.right
  })
  assert(visible,'The current cover must stay visible while saving')
  await page.keyboard.press('ArrowRight')
  await page.evaluate(()=>fixture.fail())
  await page.locator('.nsx-error').waitFor()
  await page.locator('.nmd-deck[data-pending]').waitFor({state:'detached'})
  assert.equal(await page.locator('.nmd-notice:visible').count(),0)
  assert.equal(await page.locator('.nmd-title').textContent(),'Series cloud')
  assert(await page.locator('.nmd-undo').isDisabled())
  await page.locator('.nmd-like').click()
  await page.locator('.nmd-title',{hasText:'Series comet'}).waitFor()
  assert.deepEqual(await page.evaluate(()=>fixture.writes),[['cloud',true],['cloud',true]])
  assert.equal(await page.locator('.nsx-error:visible').count(),0)
  assert(await page.locator('.nmd-undo').isEnabled())
}

async function locked(page){
  await page.evaluate(async()=>{fixture.locked=true;await social.refresh()})
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await click('Watch together without an account')
  await click('Mochi')
  await page.locator('.nsx-sparkLink').click()
  await page.locator('.nmd-title').waitFor()
  assert.match(await page.locator('.nmd-who').textContent(),/Sol/)
  assert.equal(await page.locator('.nmd-mine,.nmd-invite').count(),0)
  await page.locator('.nmd-like').click()
  await page.locator('.nmd-progress .nmd-count',{hasText:'02 / 03'}).waitFor()
  assert.deepEqual(await page.evaluate(()=>fixture.writes),[])
}

async function layout(page){
  const font=fs.readFileSync(path.resolve(__dirname,'../Web/assets/barlow.woff2')).toString('base64')
  await page.addStyleTag({content:'@font-face{font-family:"Neko Display";font-weight:900;font-style:italic;src:url(data:font/woff2;base64,'+font+')}'})
  await page.evaluate(async()=>{
    await document.fonts.load('italic 900 24px "Neko Display"')
    for(const r of fixture.items)Object.assign(r,{genres:['Action','Drama','Adventure'],runtime:24,total:12})
    fixture.items[1].title='A story about two wandering travelers, an old friend and a very long journey home'
    fixture.revision++
    social.close()
    await social.refresh()
    social.open(null,{tab:'pair',peer:'friend'})
  })
  await page.locator('.nsx-sparkLink').click()
  await page.locator('.nmd-title').waitFor()
  const check=()=>page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect()
    const dialog=document.querySelector('dialog')
    return {
      top:rect('.nmd-pass').top,
      visible:rect('.nmd-like').bottom<=rect('.nsx-scroll').bottom+1,
      fits:dialog.scrollWidth<=dialog.clientWidth+1
    }
  })
  for(const [width,height,scale] of [[320,600,18],[390,844,16],[740,335,16]]){
    await page.setViewportSize({width,height})
    await page.evaluate(size=>document.documentElement.style.fontSize=size+'px',scale)
    const before=await check()
    await page.locator('.nmd-pass').click()
    await page.locator('.nmd-title',{hasText:'travelers'}).waitFor()
    const after=await check()
    assert(before.visible&&after.visible&&before.fits&&after.fits,'Clipped vote controls at '+width)
    assert(Math.abs(after.top-before.top)<=1,'Vote controls moved at '+width+' by '+(after.top-before.top)+'px')
    await page.locator('.nmd-undo').click()
    await page.locator('.nmd-title',{hasText:'Series cloud'}).waitFor()
  }
}

async function main(){
  const browser=await (process.env.NEKO_CHROME?chromium.launch({channel:'chrome'}):webkit.launch({executablePath:process.env.NEKO_WEBKIT}))
  try{
    for(const test of [removed,locked,slowVote,layout,reviewMatch,finishRound]){
      const mobile=test===locked||test===layout||test===finishRound
      const page=await browser.newPage({viewport:mobile?{width:390,height:780}:{width:1080,height:780},
        isMobile:mobile,hasTouch:mobile,reducedMotion:mobile?'reduce':'no-preference'})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await setup(page)
      await test(page)
      assert.deepEqual(errors,[])
      console.log('Deck sync passed',test.name)
      await page.close()
    }
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1})
