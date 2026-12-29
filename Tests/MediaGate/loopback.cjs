const {readFileSync}=require('node:fs')
const {spawn}=require('node:child_process')
const {createServer}=require('node:http')
const path=require('node:path')
const dir=process.argv[2]
const video=readFileSync(path.join(dir,'clip.mp4'))
const requests=new Set()
const server=createServer((req,res)=>{
  const url=req.url
  const viewer='<div id="surface"><video id="episode" playsinline autoplay preload="auto" src="/episode.mp4"></video></div>'
  const pages={
    '/':'<iframe src="/viewer"></iframe>',
    '/viewer':viewer,
    '/visual':'<iframe src="/show"></iframe><div id="controls"></div>',
    '/show':'<div id="video_box"><iframe class="player_conte" src="/viewer"></iframe></div>'
  }
  if(Object.hasOwn(pages,url)){
    res.writeHead(200,{'Content-Type':'text/html'})
    return res.end(`<!doctype html><style>
      @layer viewer;
      html,body,body>div,iframe,video{width:100%;height:100%;border:0;margin:0;padding:0;overflow:hidden;display:block}
      #controls{position:fixed;left:16px;bottom:16px;width:28px;height:28px;background:#00ffff;z-index:20}
      video{object-fit:contain}
    </style><body>${pages[url]}</body>`)
  }
  if(!['/episode.mp4','/ads/preroll.mp4','/replacement.mp4'].includes(url)){
    res.writeHead(404)
    return res.end()
  }
  requests.add(url)
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
  const start=range?Number(range[1]):0
  const end=Math.min(Number(range?.[2]||video.length-1),video.length-1)
  if(start>end){
    res.writeHead(416,{'Content-Range':'bytes */'+video.length})
    return res.end()
  }
  res.writeHead(range?206:200,{'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'no-store',
    'Content-Length':end-start+1,...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+video.length}:{})})
  res.end(video.subarray(start,end+1))
})
server.listen(0,'127.0.0.1',()=>{
  const run=spawn(path.join(dir,'MediaGate'),['http://127.0.0.1:'+server.address().port+'/'],{stdio:'inherit',timeout:45000})
  run.on('exit',code=>{
    server.close()
    server.closeAllConnections()
    process.exitCode=code===0&&requests.size===3?0:1
  })
})
