const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const filters=require('../Resources/filters.json')

function policies(){
  const main={}
  const scope=vm.createContext({
    window:main,top:main,URL,document:{addEventListener(){}},
    nekoHosts:['viewer.invalid'],nekoBlockedDomains:filters.dominiosBloqueados
  })
  for(const name of ['remote','routing']){
    const source=fs.readFileSync(require.resolve('../Resources/'+name+'.js'),'utf8')
    new vm.Script(source).runInContext(scope)
  }
  return scope
}

const {NekoMediaCheck:check,nekoSaveCandidate:save,NekoRouting:router}=policies()
const file=path=>'https://media.invalid/'+path
const direct=url=>({url,reason:'direct',height:1080})
const video=currentSrc=>({currentSrc,isConnected:true,readyState:4,duration:1440})

test('Ads and placeholders are rejected regardless of measured runtime or advertised quality',()=>{
  for(const url of [
    file('ads/creative-001.mp4?auth=signed'),
    file('%61ds%2Ffolder/file.mp4?auth=signed'),
    file('%2561ds%252Ffolder/file.mp4'),
    file('v/Mid_ROLL-af741/480.mp4'),
    file('v/PreRoll_2023.mp4'),file('v/postroll.mp4'),
    file('publicidad/a.m3u8'),file('anuncios/segment.ts'),
    file('v/ad-002.mp4'),file('v/ad3_30s_720p.mp4'),file('v/ads.mp4'),file('v/video_ads/abc.webm'),
    file('VAST/89.mp4'),file('ad-break/uuid.mp4'),file('vmap/x.mpd'),
    file('Big%20Buck%20Bunny.mp4'),file('big-buck-bunny/playlist.m3u8'),
    file('placeholder.mp4'),file('demo_720p.mp4'),file('dummy.webm'),
    file('video.mp4?type=ad'),file('stream?is_ad=1'),file('stream?isAdvertisement=true'),file('stream?isAd=true'),
    file('stream?media_type=pre-roll'),file('stream?contentType=Advertisement'),
    'https://ads4.invalid/movie.mp4','https://adserver.invalid/movie.mp4',
    'https://cdn.doubleclick.net./signed-video.mp4',
    'https://stream.mp4upload.com:183/ads/asset.mp4',
    'blob:https://ads.invalid/opaque'
  ]){
    assert.equal(check.unwantedURL(url),true,url)
    assert.equal(check.mismatch(video(url),1,36000),true,url)
    for(const tv of [false,true]){
      assert.deepEqual({...save.checked(direct(url),tv)},{url:'',reason:'format',height:0},url)
    }
  }
})

test('The media policy honors every native blocked domain with correct host boundaries',()=>{
  for(const host of filters.dominiosBloqueados){
    assert.equal(check.unwantedURL('https://'+host+'/a.mp4'),true,host)
    assert.equal(check.unwantedURL('https://s1.'+host+'/a.mp4'),true,host)
    assert.equal(check.unwantedURL('https://not-'+host+'/a.mp4'),false,host)
    assert.equal(check.unwantedURL('https://'+host+'.invalid/a.mp4'),false,host)
  }
})

test('Episode names, token contents, disabled ad flags and alternate resources stay independent',()=>{
  for(const url of [
    file('ad-police/01.mp4'),file('demo-episode.mp4'),file('adventure.mp4'),
    file('movie.mp4?next=https%3A%2F%2Fads.invalid%2Fads%2Fasset.mp4'),
    file('movie.mp4?signature=pre-roll&token=ads&ads=1&ad=1&isAd=false'),
    file('preview-of-spring/movie.mp4?ad_server=adserver.invalid'),
    file('video.mp4?contentType=episode&adsEnabled=true'),
    file('video.mp4?next=/sample.mp4'),file('image-adventure/episode-1.mp4')
  ]){
    assert.equal(check.unwantedURL(url),false,url)
    assert.equal(check.placeholder({...video(url),querySelectorAll:()=>[{src:file('ads/unused.mp4')}]}),false,url)
    assert.deepEqual({...save.checked(direct(url))},direct(url))
  }
  for(const url of ['',undefined,null,'blob:https://viewer.invalid/token','data:video/mp4;base64,AA==','neko-media://local/demo.mp4'])
    assert.equal(check.unwantedURL(url),false)
})

test('Source replacement checks pending and current media and releases the element after recovery',()=>{
  const episode=file('episode.mp4'),ad=file('ads/new.mp4')
  const media=video(episode),backup=video(file('mirror.mp4'))
  const document={querySelectorAll:()=>[media,backup]}
  assert.equal(check.choose(document),media)
  media.src=ad
  assert.equal(check.choose(document),backup)
  media.currentSrc=ad
  media.src=episode
  assert.equal(check.choose(document),backup)
  media.currentSrc=episode
  assert.equal(check.choose(document),media)
})

test('Rejected embed resources never consume route keys or enter preloading',()=>{
  const viewer='https://viewer.invalid/embed/'
  const links=['ads','premiere?isAd=1','film?ad=1','mirror?type=midroll'].map(path=>({url:viewer+path}))
  const entries=router.entries('av','SUB',links)
  assert.equal(entries.length,1)
  assert.equal(entries[0].url,viewer+'film?ad=1')
  assert.equal(entries[0].key,'av/sub/viewer.invalid')
})
