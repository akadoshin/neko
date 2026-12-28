// Rebuild the four static link previews after changing the site brand or screenshots.
// NEKO_PLAYWRIGHT may point to a local playwright-core install. No browser runs in production.
const {chromium}=require(process.env.NEKO_PLAYWRIGHT || 'playwright-core')
const {pathToFileURL}=require('node:url')
const {mkdirSync,readFileSync}=require('node:fs')
const {resolve,join}=require('node:path')

const root=resolve(__dirname,'..')
const assets=join(root,'Web/assets')
const out=process.env.NEKO_PREVIEW_DIR||join(assets,'share')
const shots=readFileSync(join(root,'Web/index.html'),'utf8').match(/src="assets\/(screens\/[\d.]+)\/es\/home\.webp"/)?.[1]
if(!shots)throw Error('No gallery home screenshot found in Web/index.html')
const size={width:1200,height:630}
const titles={
  home:{es:['Anime para','Mac y iPhone'],en:['Anime for','Mac & iPhone']},
  project:{es:['Código','abierto'],en:['Open','source']}
}

function artwork(page,lang) {
  const [first,last]=titles[page][lang]
  const home=page==='home'
  return `<style>
  @font-face{font-family:Barlow;src:url(barlow.woff2);font-style:italic;font-weight:900}
  body{margin:0;background:#15131b;color:#fff6e7;overflow:hidden}
  .print,.tones,.poster{position:absolute;inset:0}
  .print{background:radial-gradient(#fba8744a 1.8px,transparent 2px) 0 0/9px 9px;
    mask-image:radial-gradient(ellipse 53% 54% at left -6%,black,transparent),radial-gradient(ellipse 51% 50% at left 110%,black,transparent)}
  .poster{background:#ff7849;clip-path:polygon(62% 0,100% 0,100% 100%,44% 100%,47% 83%,46% 84%,55% 42%,54% 43%)}
  .tones{background:radial-gradient(#92232499 2px,transparent 2.5px) 0 0/8px 8px;mask-image:radial-gradient(ellipse 37% 80% at right top,black,transparent),radial-gradient(ellipse 51% 40% at 50% bottom,black,transparent)}
  .ink{position:absolute;inset:0}
  .copy{position:absolute;left:79px;top:143px;transform:rotate(-4deg)}
  .brand{width:307px;margin-left:1px}
  h1{margin:43px 0 0 0;font:italic 900 90px/.91 Barlow;letter-spacing:-.027em;text-transform:uppercase}
  h1 span{display:block}
  .stroke{position:absolute;width:91%;height:24px;bottom:-31px;right:15px;background:#ff794d;clip-path:polygon(0 29%,33% 11%,86% 0,77% 11%,100% 15%,87% 35%,99% 45%,36% 65%,14% 94%,18% 75%,0 81%,5% 55%)}
  .home .mac{position:absolute;width:675px;left:586px;top:66px;transform:rotate(-5deg);outline:4px solid #7b6769;box-shadow:0 0 0 10px #130f19,0 21px 0 4px #61191887;border:9px solid #121019;border-radius:26px;background:#121019}
  .phone{display:block;position:absolute;left:805px;top:276px;transform:rotate(7deg);width:205px;border-radius:29px;outline:3px solid #b6a5af;box-shadow:0 0 0 7px #100e16,0 13px 0 5px #4e17167a;border:8px solid #0c0a10}
  .project h1{font-size:107px;margin-top:28px}
  .project .copy{top:143px}
  .cats{position:absolute;left:608px;top:65px;width:500px;height:500px}
  .cats .neko-avatar{position:absolute;display:block;transform:rotate(var(--a));box-shadow:0 0 0 7px #fff7eb,0 0 0 13px #1a1424,7px 21px 0 6px #75241c98;border-radius:18%}
  .cats .neko-avatar:nth-child(1){--a:-15deg;top:35px;left:48px}
  .cats .neko-avatar:nth-child(2){--a:12deg;top:80px;left:295px}
  .cats .neko-avatar:nth-child(3){--a:6deg;top:249px;left:213px}
  .code{position:absolute;left:655px;top:389px;transform:rotate(-10deg)}
  </style>
  <div class="${page}">
    <div class="print"></div><div class="poster"><div class="tones"></div></div>
    <svg class="ink" viewBox="0 0 1200 630" width="1200" height="630">
      <path fill="#fcac51" d="M1200 73 690 336 1200 147zM1200 190 690 336 1200 204zM1200 493 690 336 1200 575zM1200 452 690 336 1200 432zM775 630 690 336 832 630zM883 630 690 336 909 630zM950 0 690 336 1080 0zM885 0 690 336 905 0z"/>
      <path fill="#ff7849" d="M735 0 745 0 659 203zM592 480 539 630H521zM585 494 488 630H478z"/>
      <path fill="#ff7849" d="M408 97Q408 126 440 131Q409 132 406 163Q404 134 374 131Q403 126 408 97Z"/>
      <path fill="#fff6e7" d="M444 83Q444 96 456 98Q444 100 443 115Q440 100 428 98Q441 97 444 83Z"/>
    </svg>
    <div class="copy"><img class="brand" src="lockup.svg"><h1><span>${first}</span>${last}</h1><i class="stroke"></i></div>
    ${home?`<img class="mac" src="${shots}/${lang}/home.webp"><img class="phone" src="${shots}/${lang}/ios-explore.webp">`:`
      <div class="cats"></div>
      <svg class="code" width="142" height="104" viewBox="0 0 142 104">
        <g fill="none" stroke-linejoin="round" stroke-linecap="round">
          <g stroke="#18131b" stroke-width="25"><path id="brackets" d="M39 26 12 52 39 78 M86 14 57 90 M104 26 130 52 104 78"/></g>
          <use href="#brackets" stroke="#fff7eb" stroke-width="12"/>
        </g>
      </svg>`}
  </div>`
}

async function main(){
  mkdirSync(out,{recursive:true})
  const browser=await chromium.launch({channel:process.env.CHROMIUM_CHANNEL||'chrome'})
  try{
    for(const type of Object.keys(titles))for(const lang of ['es','en']){
      const page=await browser.newPage({viewport:size})
      await page.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort())
      const body=`<!doctype html><html><head><base href="assets/"></head><body>${artwork(type,lang)}</body></html>`
      await page.route('**/index.html',r=>r.fulfill({contentType:'text/html',body}))
      await page.goto(pathToFileURL(join(root,'Web/index.html')).href)
      if(type==='project'){
        await page.addScriptTag({content:readFileSync(join(root,'Resources/avatars.js'),'utf8')})
        await page.evaluate(()=>{
          const cats=document.querySelector('.cats')
          for(const [id,color,width] of [[0,0,228],[1,1,160],[7,4,218]])cats.append(NekoAvatars.draw(id,color,width))
        })
      }
      await page.evaluate(async()=>{
        await document.fonts.ready
        if(!document.fonts.check('italic 900 90px Barlow'))throw Error('Missing display font')
        await Promise.all([...document.images].map(i=>i.decode()))
      })
      await page.screenshot({path:join(out,type+'-'+lang+'.jpg'),quality:91,type:'jpeg'})
      await page.close()
    }
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1})
