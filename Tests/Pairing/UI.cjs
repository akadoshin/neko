// Run on macOS with a local account Worker and Playwright WebKit.
const {webkit}=require(process.env.NEKO_PLAYWRIGHT||'playwright')
const {spawn}=require('node:child_process'),readline=require('node:readline')
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'../..')
const read=file=>fs.readFileSync(path.join(root,file),'utf8')
const pending=[],errors=[]
const child=spawn(path.join(__dirname,'run.sh'),['--bridge'],{stdio:['pipe','pipe','inherit']})
readline.createInterface({input:child.stdout}).on('line',line=>{
  const next=pending.shift()
  try{next.resolve(JSON.parse(line))}catch{next?.reject(Error('Invalid reply from Swift'))}
})
const ended=new Promise(resolve=>child.on('close',code=>{
  for(const {reject} of pending)reject(Error('Native bridge closed'))
  resolve(code)
}))
function call(device,message){
  return new Promise((resolve,reject)=>{
    if(child.exitCode!==null)return reject(Error('Bridge unavailable'))
    pending.push({resolve,reject})
    child.stdin.write(JSON.stringify({device,message})+'\n')
  })
}
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click()
const snap=async(p,name)=>{
  const overflow=await p.locator('.nj-devices').evaluate(d=>[d,...d.querySelectorAll('.nj-body,.nj-account,.nj-button,.nj-member')].some(x=>x.scrollWidth>x.clientWidth+2))
  assert(!overflow,'Overflow in '+name)
  if(process.env.NEKO_CAPTURE)await p.screenshot({path:path.join(process.env.NEKO_CAPTURE,name+'.png')})
}
async function page(browser,device,width,height){
  const p=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await p.route('**/*',route=>route.abort())
  await p.exposeFunction('bridge',message=>call(device,message))
  await p.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body></body></html>')
  for(const file of ['Resources/app.css','Resources/journal.css','Resources/social.css','Resources/match-deck.css','Resources/presence.css',...(width<500?['iPhone/Web/phone.css','iPhone/Web/catalogMobile.css']:[])])await p.addStyleTag({content:read(file)})
  await p.evaluate(device=>{globalThis.nekoLanguage=device?'es':'en';globalThis.nekoPhone=!!device},device)
  for(const file of ['locale','icons','avatars','catalog','cinema','mika-policy','taste','platforms','journal','account','devices','shared-progress','checkIn','checkInUI','watchStage','watchMessages','watchBreakArt','watchBreak','watchStatus','watch','presence','match-catalog','match-deck','social','together'])await p.addScriptTag({content:read('Resources/'+file+'.js')})
  await p.evaluate(async(device)=>{
    globalThis.profileBook=JSON.parse((await bridge({action:'book'})).profileBook)
    globalThis.nekoSession='local'
    globalThis.webkit={messageHandlers:{nekoAccount:{postMessage:bridge}}}
    const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
    const btn=(cls,label,fn,glyph,size,visible=true)=>{
      const b=el('button',cls)
      b.setAttribute('aria-label',label);b.onclick=fn
      if(glyph)b.append(nekoIcon(glyph,size))
      if(visible)b.append(el('span','',label))
      return b
    }
    globalThis.state={saved:device?[]:[{slug:'story',title:'Story',source:'jk'}],likes:[],dislikes:[],history:[],genres:[],avoidGenres:[],remember:true}
    const shelf={encode:()=>JSON.stringify(state),reset:()=>{}}
    globalThis.account=NekoAccount.connect({state,shelf})
    globalThis.nekoTogether=NekoTogether({state,shelf,account,icon:nekoIcon,en:!device,notice:()=>{},playing:()=>null,allowed:()=>false})
    globalThis.journal=NekoJournal.connect({state,shelf,account:()=>account,el,btn,icon:nekoIcon})
    journal.open(null,null,true)
  },device)
  return p
}
async function run(){
  const browser=await webkit.launch({executablePath:process.env.NEKO_WEBKIT})
  try{
    const mac=await page(browser,0,920,740),phone=await page(browser,1,375,744)
    await click(mac,'Create my account')
    await mac.locator('.nj-file').fill('Rin')
    await click(mac,'Create and sync')
    await mac.waitForFunction(()=>account.status.linked&&!account.status.busy)
    for(const name of ['Mochi','Tora']){
      await mac.evaluate(name=>account.run('createMember',{name,avatar:2,color:1}),name)
    }
    await snap(mac,'device-owner');await snap(phone,'device-new')
    await click(phone,'Conectar este dispositivo')
    const code=await phone.locator('.nj-pair-code').innerText()
    const png=await phone.locator('.nj-pair-qr img').getAttribute('src')
    const qr=await call(0,{action:'social',body:{op:'qr',image:png.split(',')[1]}})
    assert.equal(qr.value,'neko-pocket://pair/'+code.replace(' ',''))
    await snap(phone,'device-code')
    await click(mac,'Connect another device')
    await mac.locator('.nj-pair-entry').fill('neko1-bad')
    await click(mac,'Compare numbers')
    assert.equal(await mac.locator('.nj-pair-entry').getAttribute('aria-invalid'),'true')
    await mac.locator('.nj-pair-entry').fill('neko-pocket://pair/'+code.replace(' ',''))
    await click(mac,'Compare numbers')
    await mac.getByText('Compare both screens').waitFor()
    assert.equal(await phone.locator('.nj-pair-code').innerText(),await mac.locator('.nj-pair-code').innerText())
    assert.equal(await phone.evaluate(()=>account.status.linked),false)
    await snap(mac,'device-compare');await snap(phone,'device-check')
    await click(mac,'Numbers match · Approve')
    await phone.locator('button.nj-member').first().waitFor()
    await snap(phone,'device-choose')
    await phone.locator('button.nj-member').filter({hasText:'Rin'}).click()
    await click(phone,'Sincronizar este perfil')
    await phone.waitForFunction(()=>account.status.linked&&!account.status.busy)
    assert.deepEqual(await phone.evaluate(()=>state.saved.map(i=>i.slug)),['story'])
    assert.equal(await phone.evaluate(()=>profileBook.profiles.length),1)
    await click(phone,'Perfiles de la cuenta')
    await phone.locator('button.nj-member').filter({hasText:'Tora'}).click()
    await phone.waitForFunction(()=>profileBook.profiles.length===2&&!account.status.busy)
    await phone.locator('button.nj-member').filter({hasText:'Tora'}).waitFor({state:'detached'})
    assert.deepEqual(await phone.evaluate(()=>profileBook.profiles.map(x=>x.name)),['Rin','Tora'])
    await snap(phone,'device-shared')
    await phone.setViewportSize({width:320,height:568})
    await snap(phone,'device-small')
    await phone.evaluate(()=>document.querySelector('dialog').close())
    await phone.evaluate(()=>journal.open(null,null,{code:'ABCD1234'}))
    assert.equal(await phone.locator('.nj-pair-entry').inputValue(),'ABCD 1234')
    assert.equal(await phone.locator('.nj-pair-code').count(),0)
    await snap(phone,'device-incoming')
    assert.deepEqual(errors,[])
    console.log('PASS Real Swift + Worker device approval, selected profile sync, single import, EN/ES, narrow layouts')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  child.stdin.end()
  if(await ended!==0)process.exitCode=1
})
