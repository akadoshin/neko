// Only explicitly published handles have a web page. Private friend IDs,
// account keys, room secrets and one-use codes are never resolved here.
const escape=value=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const headers={
  'Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':"default-src 'none'; img-src 'self'; font-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'X-Robots-Tag':'noindex, nofollow, noarchive, noimageindex',
  'Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Vary':'Accept-Language'
}

async function lookup(request,env,handle){
  if(!handle)return {status:404}
  try{
    const ip=request.headers.get('CF-Connecting-IP')
    const response=await env.NEKO_API.fetch('https://neko-api.akadoshingames.co/v1/friend/'+handle,{
      headers:ip?{'CF-Connecting-IP':ip}:{},signal:AbortSignal.timeout(3500),redirect:'manual'
    })
    if(!response.ok){
      await response.body?.cancel()
      return {status:[404,429].includes(response.status)?response.status:503}
    }
    const {name,avatar,color}=await response.json()
    if(typeof name==='string'&&name.trim()&&name.length<=1024&&
        Number.isInteger(avatar)&&avatar>=0&&avatar<24&&Number.isInteger(color)&&color>=0&&color<8)
      return {status:200,name:escape(name),art:'/assets/friend/'+avatar+'-'+color+'.jpg'}
  }catch{}
  return {status:503}
}

const icon=path=>`<svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
export async function invitation(request,env){
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}})
  const url=new URL(request.url)
  const handle=/^\/friend\/([0-9a-f]{32})\/?$/i.exec(url.pathname)?.[1].toUpperCase()
  const {status,name,art}=await lookup(request,env,handle)
  const valid=status===200,unavailable=status===404
  const options={status,headers:!valid&&!unavailable?{...headers,'Retry-After':'60'}:headers}
  if(request.method==='HEAD')return new Response(null,options)
  const lang=url.searchParams.get('lang')
  const en=lang==='en'||(lang!=='es'&&/^en\b/i.test(request.headers.get('Accept-Language')||''))
  const t=(es,eng)=>en?eng:es
  const home=en?'/en/':'/'
  const address=escape(url.origin+'/friend/'+handle)
  const title=valid?name+t(' te invita a Neko',' invites you to Neko'):unavailable?
    t('Esta invitación ya no está disponible','This invitation is no longer available'):
    t('No pudimos cargar la invitación','We couldn’t load the invitation')
  const detail=valid?t('Abre Neko para enviar una solicitud de amistad. Cuando la acepten, podrán ver anime juntos y compartir listas.',
    'Open Neko to send a friend request. Once it’s accepted, you can watch anime together and share lists.'):
    unavailable?t('Pide a tu amigo que te comparta un enlace nuevo desde Neko.','Ask your friend to share a new link from Neko.'):
    t('Espera un minuto y vuelve a intentarlo.','Wait a minute and try again.')
  const alt=t('Avatar de ','Avatar of ')+name
  const link=icon('M14 3h7v7M21 3 10 14M10 5H4L3 21l16-1v-6')
  const copy=icon('M8 8l12-1 1 13-13 1zM4 15 3 3h12')
  const markup=`<!doctype html><html lang="${en?'en':'es'}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow,noarchive,noimageindex">
<title>${title}</title><meta name="description" content="${detail}">
${valid?`<meta property="og:site_name" content="Neko"><meta property="og:type" content="website">
<meta property="og:url" content="${address}"><meta property="og:locale" content="${en?'en_US':'es_CO'}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${detail}">
<meta property="og:image" content="${escape(url.origin)+art}"><meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${detail}"><meta name="twitter:image" content="${escape(url.origin)+art}">
<meta name="twitter:image:alt" content="${alt}">`:''}
<link rel="icon" href="/assets/mark.svg"><link rel="stylesheet" href="/assets/invitation.css">
${valid?'<script defer src="/assets/invitation.js"></script>':''}</head>
<body><header><a href="${home}">${icon('M10 5 3 12l7 7M4 12h17')} ${t('Inicio','Home')}</a>
<a class="lang" href="?lang=${t('en','es')}" hreflang="${t('en','es')}">${t('English','Español')}</a></header>
<main>${valid?`<img class="art" width="1200" height="630" src="${art}" alt="">`:'<img class="duo" src="/assets/duo-sleepy.svg" alt="">'}
<h1>${valid?`<bdi>${name}</bdi> ${t('te invita a Neko','invites you to Neko')}`:title}</h1>
<p>${detail}</p>
${valid?`<div class="actions">
<a class="open" id="open" href="neko-pocket://friend/${handle}">${t('Abrir Neko','Open Neko')} ${link}</a>
<button type="button" id="copy" hidden>${copy} ${t('Copiar enlace','Copy link')}</button>
</div><p role="status" id="status"></p>
<input aria-label="${t('Enlace de amistad','Friend link')}" readonly value="${address}" hidden>
<footer>${t('¿Aún no tienes Neko?','New to Neko?')} <a href="${home}#descargas" id="get">${t('Descargar','Download')}</a></footer>`:
`<a class="open" href="${unavailable?home:'?lang='+t('es','en')}">${unavailable?t('Ir al inicio','Go to home'):t('Volver a intentar','Try again')}</a>`}
</main></body></html>`
  return new Response(markup,options)
}
