import {random} from './access.mjs'

export function login(){
  const nonce=random()
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; img-src 'self'; connect-src 'self'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'"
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
strong{color:#ff915f;text-transform:uppercase;letter-spacing:.13em;font-size:13px}p{color:#d0cbd9;max-width:48ch}b{color:#fff6e6}small{color:#aca4b8;font-size:14px}a{color:#68ded0}
</style></head><body><main>
<img src="/assets/project-mika.svg" alt=""><strong>Neko · Acceso privado</strong>
<h1>Neko Insights</h1>
<p id="state" role="status">Abre <b>Panel.command</b> en la carpeta Neko-Insights de tu Mac para iniciar una sesión privada.</p>
<small>Solo el administrador puede consultar las cifras o hacer cambios. Cada acceso es de un solo uso.</small>
</main><script nonce="${nonce}">
const ticket=location.hash.slice(1)
if(ticket){
  history.replaceState(null,'','/enter')
  const state=document.getElementById('state')
  state.textContent='Verificando el acceso de tu Mac…'
  async function enter(){
    if(!/^[0-9a-f]{64}$/.test(ticket))throw Error()
    const response=await fetch('/session',{method:'POST',headers:{'Content-Type':'application/json','X-Neko-Console':'1'},body:JSON.stringify({ticket})})
    if(!response.ok)throw Error()
    location.replace('/')
  }
  enter().catch(()=>{state.textContent='Este acceso no está disponible o ya se usó. Abre Panel.command de nuevo en tu Mac.'})
}
</script></body></html>`
  return {html,policy}
}
