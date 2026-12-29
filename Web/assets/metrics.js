// Basic consent mode. No Google code or event queue exists until permission is granted.
;(()=>{
  'use strict'
  if(document.documentElement.hasAttribute('data-friend-visit')||/^#friend/i.test(location.hash))return
  const {measurementId:id,website}=window.NEKO_SITE||{}
  const settings=document.querySelector('[data-privacy]')
  if(!settings||!/^G-[A-Z0-9]{10}$/.test(id)||location.protocol!=='https:'||window.top!==window)return
  try{if(new URL(website).origin!==location.origin)return}catch{return}

  const key='neko.analytics.v1'
  const day=86400000
  const optOut='ga-disable-'+id
  const protectedBrowser=()=>navigator.globalPrivacyControl===true||[navigator.doNotTrack,window.doNotTrack].includes('1')
  const language=()=>document.documentElement.lang.startsWith('en')?'en':'es'
  const t=(es,en)=>language()==='es'?es:en
  const project=!!document.querySelector('.prose')
  let enabled=false,configured=false,expiryTimer
  window[optOut]=true

  function readChoice(){
    try{
      const choice=JSON.parse(localStorage.getItem(key))
      if(typeof choice?.allow==='boolean'&&choice.until>Date.now()&&choice.until<=Date.now()+180*day)return choice
    }catch{}
    return null
  }
  function clearCookies(){
    // Restrict deletion to this site's prefixed GA cookies.
    for(const field of document.cookie.split(';')){
      const name=field.split('=')[0].trim()
      if(/^neko_ga(?:_[A-Z0-9]+)?$/.test(name))document.cookie=name+'=; Max-Age=0; Path=/; Secure; SameSite=Lax'
    }
  }

  // Public placements only. Never pass through arbitrary referral strings or invitation IDs.
  const placements=new Map([
    ['yt',['youtube','social']],['ig',['instagram','social']],['tt',['tiktok','social']],
    ['dev',['devto','referral']],['hn',['hackernews','referral']],['gh',['github','referral']],
    ['rd',['reddit','social']],['dc',['discord','social']],['community',['community','referral']]
  ])
  function campaign(){
    const query=new URLSearchParams(location.search)
    const codes=query.getAll('via')
    if(codes.length!==1)return {}
    // Instagram appends these fields when visitors open a profile link. Only
    // accept this exact combination. Never forward the fields or click ID.
    const tags=[...query.keys()].filter(key=>/^utm_/i.test(key))
    if(tags.length&&!(codes[0]==='ig-profile'&&tags.length===3&&
      query.get('utm_source')==='ig'&&query.get('utm_medium')==='social'&&
      query.get('utm_content')==='link_in_bio'))return {}
    const match=/^([a-z]+)-(duo|mika|sync|source|profile)$/.exec(codes[0])
    const slot=match&&placements.get(match[1])
    if(!slot)return {}
    return {campaign_source:slot[0],campaign_medium:slot[1],campaign_name:'neko_launch',campaign_content:match[2]}
  }

  // Fixed page paths keep raw queries, fragment IDs and filenames out of the payload.
  function page(){
    const english=language()==='en'
    const path=project?(english?'/en/project':'/proyecto'):(english?'/en/':'/')
    return {page_location:location.origin+path,page_title:project?'Neko | Project':'Neko',page_referrer:'',site_language:language(),...campaign()}
  }
  function gtag(){window.dataLayer.push(arguments)}
  function track(name,fields={}){
    if(!enabled||!configured||protectedBrowser())return
    gtag('event',name,{send_to:id,...page(),...fields})
  }
  function activate(){
    if(!enabled||protectedBrowser())return
    window[optOut]=false
    if(!configured){
      window.dataLayer=window.dataLayer||[]
      gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_personalization:'denied',ad_user_data:'denied'})
      gtag('consent','update',{analytics_storage:'granted'})
      const options={
        ...page(),send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,
        cookie_prefix:'neko',cookie_domain:'none',cookie_expires:90*86400,cookie_update:false,cookie_flags:'SameSite=Lax;Secure'
      }
      gtag('set',options)
      gtag('config',id,options)
      // The new stream also handles the js event. Apply all restrictions first.
      gtag('js',new Date())
      configured=true
      track('page_view')
    }else gtag('consent','update',{analytics_storage:'granted'})
  }
  function permit(allow){
    if(!allow){
      window[optOut]=true
      if(enabled&&configured)gtag('consent','update',{analytics_storage:'denied'})
      enabled=false
      try{clearCookies()}catch{}
      return
    }
    if(enabled)return
    enabled=true
    // Queue consent and the sanitized configuration before the tag can read the document.
    activate()
    if(document.querySelector('script[data-analytics-tag]'))return
    const script=document.createElement('script')
    script.async=true
    script.referrerPolicy='no-referrer'
    script.dataset.analyticsTag=id
    script.onerror=()=>script.remove()
    script.src='https://www.googletagmanager.com/gtag/js?id='+id
    document.head.append(script)
  }

  const events=new Set()
  function once(event){
    if(!enabled||!configured||events.has(event))return
    events.add(event)
    track(event)
  }
  document.addEventListener('click',e=>{
    if(!enabled)return
    const action=e.target.closest('a,button')
    if(!action)return
    if(action.matches('[data-github],#repo:not([download])'))return once('repository_click')
    if(action.matches('.cup-link,#community-link,#give'))return once('support_click')
    if(action.matches('[data-tour],.preview,.zoom,[data-show],[data-device]'))return once('gallery_open')
    if(action.matches('.mac-guide-link'))return once('install_guide_open')
    if(action.matches('a[data-file][download]')&&['mac','dmg','ipa','phone','sim','source'].includes(action.dataset.file)){
      track('download_click',{download_type:action.dataset.file==='dmg'?'mac':action.dataset.file})
    }
  })
  document.querySelector('#mg-video')?.addEventListener('play',()=>once('install_video_play'))

  const create=(tag,parent)=>{
    const el=document.createElement(tag)
    parent.append(el)
    return el
  }
  const notice=document.createElement('aside')
  notice.className='metrics'
  notice.setAttribute('aria-labelledby','metrics-title')
  const inner=create('div',notice)
  const copy=create('div',inner)
  const title=create('strong',copy)
  title.id='metrics-title'
  title.tabIndex=-1
  const description=create('span',copy)
  const privacy=create('a',copy)
  const actions=create('div',inner)
  const decline=create('button',actions),accept=create('button',actions)
  for(const b of [decline,accept])b.type='button'
  decline.dataset.analytics='deny'
  accept.dataset.analytics='allow'
  const dialog=create('dialog',document.body)
  dialog.className='metrics-dialog'
  dialog.setAttribute('aria-labelledby',title.id)
  settings.setAttribute('aria-haspopup','dialog')
  settings.hidden=false

  function translate(){
    settings.textContent=t('Estadísticas','Analytics')
    const locked=protectedBrowser()
    title.textContent=locked?t('Tu navegador pidió privacidad','Your browser requested privacy'):
      enabled?t('Estadísticas activadas','Analytics enabled'):t('¿Nos ayudas a mejorar Neko?','Help us improve Neko?')
    description.textContent=locked?t('Respetamos tu señal de privacidad. Google Analytics está desactivado. ','We respect your privacy signal. Google Analytics is off. '):
      t('Con tu permiso, Google Analytics usa cookies para medir visitas, campañas y clics de descarga. Sin publicidad. ',
        'With your permission, Google Analytics uses cookies to measure visits, campaigns and download clicks. No ads. ')
    privacy.href=project?'#privacidad':t('/proyecto#privacidad','/en/project#privacidad')
    privacy.textContent=t('Privacidad','Privacy')
    accept.hidden=locked
    decline.textContent=locked?t('Cerrar','Close'):enabled?t('Desactivar','Turn off'):t('Rechazar','Decline')
    accept.textContent=enabled?t('Mantener','Keep on'):t('Aceptar','Accept')
  }
  function render(choice){
    clearTimeout(expiryTimer)
    permit(!protectedBrowser()&&choice?.allow===true)
    translate()
    if(choice){
      const check=()=>choice.until>Date.now()
        ? expiryTimer=setTimeout(check,Math.min(choice.until-Date.now(),20*day))
        : render(null)
      check()
    }
    if(dialog.open)return
    notice.remove()
    if(!choice&&!protectedBrowser()){
      if(project)document.querySelector('#privacidad')?.after(notice)
      else document.querySelector('.features')?.after(notice)
    }
  }
  function choose(allow){
    if(protectedBrowser()){dialog.close();return}
    const choice={allow,until:Date.now()+180*day}
    try{localStorage.setItem(key,JSON.stringify(choice))}catch{}
    if(dialog.open)dialog.close()
    render(choice)
  }
  settings.onclick=()=>{
    translate()
    dialog.append(notice)
    dialog.showModal()
  }
  dialog.onclose=()=>{if(!enabled&&!readChoice())render(null)}
  privacy.onclick=()=>{if(dialog.open)dialog.close()}
  accept.onclick=()=>choose(true)
  decline.onclick=()=>choose(false)
  new MutationObserver(translate).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  addEventListener('storage',e=>{if(e.key===key||e.key===null)render(readChoice())})
  addEventListener('pageshow',e=>{if(e.persisted)render(readChoice())})
  render(readChoice())
})()
