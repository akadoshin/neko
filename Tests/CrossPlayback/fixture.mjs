import {createServer} from 'node:http'
import {createReadStream,readFileSync,statSync,existsSync,writeFileSync} from 'node:fs'
import {pipeline} from 'node:stream'
import {execFileSync} from 'node:child_process'

const dir=process.argv[2],port=Number(process.argv[3]),media=dir+'/video.mp4'
const delayed=process.env.NEKO_CROSS_DELAY||'mac'
if(!['mac','phone'].includes(delayed))throw Error('NEKO_CROSS_DELAY must be mac or phone')
// Stop before a known sample. A byte percentage shifts significantly for
// variable-rate inputs such as screen recordings or letterboxed films.
const packet=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-read_intervals','34%+2',
  '-show_entries','packet=pts_time,pos','-of','csv=p=0',media],{encoding:'utf8'}).split('\n')[0]
const barrier=Number(packet.split(',')[1])
if(!Number.isSafeInteger(barrier)||barrier<=0||barrier>=statSync(media).size)throw Error('Missing MP4 sample offset')
const source=path=>readFileSync(path,'utf8')
const app=source('Resources/app.js')
function fragment(start,end){
  const i=app.indexOf(start),j=app.indexOf(end,i)
  if(i<0||j<0)throw Error('No player binding for '+start)
  return app.slice(i,j)
}
const harness=source('Tests/CrossPlayback/Harness.js')
  .replace('__DUO_LOAD__',()=>fragment('const roomPick=manual','const changedRoom='))
  .replace('__DUO_WAIT__,',()=>fragment('waitForRoom:()=>','roomEnding:'))
  .replace('__DUO_IDENTITY__',()=>fragment('const duoDetails=','closeMovie=mountPlayer'))
  .replace('__DUO_PAUSE__,',()=>fragment('startPaused:!offline','download:request=>'))
  .replace('__DUO_OUTPUT__',()=>fragment('duo:()=>','finished:'))
  .replace('__DUO_INPUT__',()=>fragment('globalThis.nekoDuo=','globalThis.nekoCommand='))
  .replace('__PROGRESS__',()=>source('Tests/CrossPlayback/Progress.js'))
const scripts=['catalog','platforms','routing','icons','cinema','advance','standby','player','mika-policy','taste','account','shared-progress','checkIn','checkInUI','avatars','watchStage','watchMessages','watchBreakArt','watchBreak','watchStatus','watch','presence','match-catalog','match-deck','social','together']
const bundle=['globalThis.testing=true;globalThis.nekoPhone=location.search==="?phone"',...scripts.map(s=>source('Resources/'+s+'.js')),harness].join('\n;\n')
new Function(bundle)

const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const url=new URL(req.url,'http://127.0.0.1')
  const phone=url.searchParams.has('phone'),tag=phone?'phone':'mac'
  const part=url.searchParams.get('part')==='4'?'4':'3'
  const send=(body,type='text/html')=>{res.setHeader('Content-Type',type+'; charset=utf-8');res.end(body)}
  if(url.pathname==='/')return send(`<!doctype html><html class="still"><head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'">
    <link rel="stylesheet" href="/player.css"></head><body class="watching"><div id="host"></div>
    <script src="/player.js"></script></body></html>`)
  if(url.pathname==='/player.js')return send(bundle,'text/javascript')
  if(url.pathname==='/player.css')return send(['player','checkIn','watch','watchStage','watchMessages','watchBreak','watchStatus','social','match-deck','presence'].map(file=>source('Resources/'+file+'.css')).join('\n'),'text/css')
  // The test shell loads the production frame guard before either local
  // subframe creates media. Without it the player must reject the stream.
  if(url.pathname==='/guard.js')return send(source('Resources/guard.js'),'text/javascript')
  if(url.pathname==='/episode')return send(`<!doctype html><script src="/guard.js"></script><body>
    <select id="deflang"><option value="1">Sub</option></select>
    <button class="servers mode_normal lg_1 active">A</button>
    <div id="video_box"><iframe allow="autoplay" class="player_conte" src="/stream?${tag}&part=${part}"></iframe></div></body>`)
  if(url.pathname==='/stream')return send(`<!doctype html><script src="/guard.js"></script><body>
    <video muted playsinline preload="auto" onwaiting="this.dataset.waits=(this.dataset.waits|0)+1" src="/${part==='4'?'follow':'video'}.mp4?${tag}"></video></body>`)
  if(!['/video.mp4','/follow.mp4'].includes(url.pathname)){res.writeHead(404);return res.end()}
  const file=dir+url.pathname,size=statSync(file).size
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
  const start=range?Number(range[1]):0,end=Math.min(size-1,Number(range?.[2]||size-1),
    range&&tag===delayed&&start<barrier?barrier-1:size-1)
  if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
  res.writeHead(range?206:200,{
    'Accept-Ranges':'bytes','Content-Type':'video/mp4','Content-Length':end-start+1,
    ...(range?{'Content-Range':`bytes ${start}-${end}/${size}`}:{})
  })
  if(req.method==='HEAD')return res.end()
  console.log(tag,url.pathname,start,end,range?'Range':'GET')
  const finish=from=>pipeline(createReadStream(file,{start:from,end}),res,()=>{})
  if(file!==media||tag!==delayed||end<barrier||existsSync(dir+'/release'))return finish(start)
  function hold(){
    if(res.destroyed)return
    writeFileSync(dir+'/delayed',String(start))
    const interval=setInterval(()=>{
      if(existsSync(dir+'/release')){
        clearInterval(interval)
        finish(Math.max(start,barrier))
      }
    },40)
    res.once('close',()=>clearInterval(interval))
  }
  if(start>=barrier)return hold()
  const prefix=createReadStream(media,{start,end:barrier-1})
  prefix.pipe(res,{end:false})
  prefix.once('end',hold)
  res.once('close',()=>prefix.destroy())
})
server.listen(port,'127.0.0.1',()=>writeFileSync(dir+'/ready','1'))
