import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {renderCore} from './render-core.mjs'

const read=(file,encoding='utf8')=>readFileSync(new URL(file,import.meta.url),encoding)
const asset=(file,type='image/svg+xml')=>'data:'+type+';base64,'+read('../../Web/assets/'+file,'base64')
const files=['lockup','project-mika','duo-cool','mark','project-mochi','duo-hug'].map(name=>name+'.svg')
const assets=Object.fromEntries(files.map(name=>[name,asset(name)]))
const baseCSS=read('report.css').replaceAll('@barlow',asset('barlow.woff2','font/woff2')).replaceAll('@inter',asset('inter.woff2','font/woff2'))
const baseScript=read('report.js')
const licenses=['Barlow','Inter'].map(name=>read('../../Web/assets/'+name+'-LICENSE.txt')).join('\n')
const digest=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'"
function browserSources(){
  const {buildSync}=createRequire(new URL('../../Deploy/package.json',import.meta.url))('esbuild')
  return buildSync({entryPoints:[fileURLToPath(new URL('public-sources.mjs',import.meta.url))],
    format:'iife',globalName:'publicSources',platform:'browser',target:'es2022',
    minify:true,bundle:true,write:false}).outputFiles[0].text
}

export function resources(live=false){
  const css=baseCSS+(live?'\n'+read('console.css'):'')
  const script=baseScript+(live?'\n;'+browserSources()+'\n'+read('console-client.js'):'')
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; img-src data:"+(live?
    " 'self'; connect-src 'self' https://graphql.anilist.co/ https://api.github.com/repos/akadoshin/neko/releases":'')+
    "; font-src data:; style-src "+digest(css)+"; script-src "+digest(script)
  return {css,script,licenses,policy,assets}
}
const offline=resources()
export const render=report=>renderCore(report,offline)
