import {random} from './access.mjs'

const messages={
  login:'Accede con la cuenta de GitHub del propietario para consultar las métricas en vivo.',
  success:'Identidad verificada. Abriendo el panel…',
  browser:'El navegador no devolvió la cookie de acceso. Permite las cookies de este sitio y vuelve a intentarlo.',
  cancelled:'Se canceló la autorización de GitHub.',
  providerError:'GitHub rechazó la solicitud de acceso. Inicia sesión de nuevo.',
  issuer:'No se pudo verificar el origen de la autorización. Inicia sesión de nuevo.',
  invalidState:'Falta una referencia válida a tu solicitud de acceso. Inicia sesión de nuevo.',
  invalidCallback:'Falta un código de autorización válido. Inicia sesión desde esta página.',
  restart:'Este intento ya no es válido. Vuelve a iniciar sesión en esta pestaña.',
  exchange:'No se pudo completar el intercambio con GitHub. Inténtalo más tarde.',
  expired:'El código de GitHub ha vencido. Inicia sesión de nuevo.',
  invalid:'GitHub no confirmó la autorización. Inicia sesión de nuevo.',
  profile:'GitHub no pudo confirmar tu identidad en este momento.',
  limited:'GitHub ha limitado temporalmente la consulta del perfil. Inténtalo más tarde.',
  denied:'No se pudo verificar el acceso. Comprueba que usas la cuenta autorizada y vuelve a intentarlo.',
  limit:'Hubo varios intentos de acceso. Espera un minuto antes de continuar.',
  unavailable:'El acceso no está disponible en este momento. Vuelve a intentarlo más tarde.'
}
export function login(mode='login'){
  const success=mode==='success'
  const nonce=random()
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; img-src 'self'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'"
  const html=`<!doctype html>
<html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Acceso privado · Neko Insights</title><link rel="icon" href="/assets/mark.svg">
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;background:#110f18;color:#fff6e6;font:17px/1.55 system-ui,sans-serif;min-height:100svh;display:grid;align-items:center}
main{width:min(620px,100%);padding:44px clamp(22px,5vw,54px) 68px;margin:auto;position:relative;isolation:isolate}
main:before{content:'';position:absolute;inset:-15% 0 0;z-index:-1;background:radial-gradient(#5b3846 16%,transparent 19%) center/9px 9px;mask-image:radial-gradient(ellipse at 50% 30%,#000 0%,transparent 54%)}
img{display:block;margin:0 auto 42px;width:124px}h1{position:relative;letter-spacing:-.05em;line-height:1;font-size:clamp(40px,6vw,66px);margin:10px 0 25px;font-weight:950}
h1:before{content:'';height:.18em;background:#fa6737;width:3.4em;position:absolute;left:0;bottom:0;z-index:-1;transform:skew(-25deg) rotate(-2deg)}
strong{color:#ff915f;text-transform:uppercase;letter-spacing:.13em;font-size:13px}p{color:#d0cbd9;max-width:48ch}b{color:#fff6e6}small{color:#aca4b8;font-size:14px}
a{display:inline-flex;align-items:center;justify-content:center;gap:10px;background:#ff885d;color:#1c1120;padding:13px 22px;font-weight:760;line-height:1.3;border-radius:8px 8px 16px 8px;text-decoration:none;margin:8px 0 19px}
a:hover{background:#ffab7e}a:focus-visible{outline:3px solid #83ecdf;outline-offset:5px}small{display:block}svg{flex:none}main{padding-block:35px}
@media(max-width:510px){h1{font-size:clamp(30px,9.6vw,48px)}img{width:96px;margin-bottom:28px}a{width:100%;font-size:16px}}
</style></head><body><main>
<img src="/assets/project-mika.svg" alt=""><strong>Neko · Acceso privado</strong>
<h1>Neko Insights</h1>
<p role="status">${messages[mode]}</p>
<a href="${success?'/':'/auth/github'}"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1a11 11 0 0 0-3.48 21.43c.55.1.75-.24.75-.53v-2.08c-3.07.66-3.72-1.3-3.72-1.3-.5-1.29-1.22-1.63-1.22-1.63-1-.68.08-.67.08-.67 1.1.08 1.69 1.14 1.69 1.14.98 1.69 2.59 1.2 3.22.92.1-.71.38-1.2.7-1.47-2.45-.27-5.03-1.22-5.03-5.43 0-1.2.44-2.17 1.14-2.95-.11-.28-.49-1.4.12-2.91 0 0 .93-.3 3.03 1.12a10.53 10.53 0 0 1 5.5 0c2.1-1.42 3.03-1.12 3.03-1.12.61 1.51.23 2.63.12 2.91.7.78 1.14 1.75 1.14 2.95 0 4.22-2.58 5.15-5.04 5.42.4.34.75 1.01.75 2.04v3.06c0 .29.2.64.76.53A11 11 0 0 0 12 1Z"/></svg>${success?'Abrir panel':'Continuar con GitHub'}</a>
<small>Sesión privada de 4 horas. Cierra sesión cuando termines en un dispositivo compartido.</small>
</main><script nonce="${nonce}">
if(location.search||location.hash||location.pathname!=='/')history.replaceState(null,'','/')
${success?"location.replace('/')":''}
</script></body></html>`
  return {html,policy}
}
