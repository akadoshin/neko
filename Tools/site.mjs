// Build the public directory from the version recorded in Git.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

const root=dirname(dirname(fileURLToPath(import.meta.url)))
const dest=resolve(process.argv[3] || 'dist/web')
const source=resolve(process.argv[2] || 'artifacts')
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
const {NEKO_CAFE,NEKO_REPO,NEKO_SITE,NEKO_RELEASE}=process.env
function link(value) {
  if (!value) return ''
  const url=new URL(value)
  if (url.protocol!=='https:' || url.username || url.password) throw new Error('Use a public HTTPS URL without credentials')
  return url.href
}
if (existsSync(dest)) throw new Error('Choose a new output directory to avoid overwriting a release.')
if (git('rev-parse','--show-toplevel')!==root || git('status','--porcelain')) throw new Error('Commit project changes to Git before generating the source download.')
const site=join(root,'Web')
const settings={window:{}}
runInNewContext(readFileSync(join(site,'config.js'),'utf8'),settings,{timeout:200})
const cfg=settings.window.NEKO_SITE
cfg.coffee=link(NEKO_CAFE ?? cfg.coffee)
cfg.repository=link(NEKO_REPO ?? cfg.repository)
cfg.website=link(NEKO_SITE ?? cfg.website)
cfg.release=link(NEKO_RELEASE ?? cfg.release)
// Forks must opt in with their own public measurement ID.
const official=cfg.website==='https://neko.akadoshingames.co/'
const publicStream='G-EE137Z535S'
cfg.measurementId=process.env.NEKO_GA_ID ?? (official?publicStream:'')
if(cfg.measurementId&&!/^G-[A-Z0-9]{10}$/.test(cfg.measurementId))throw Error('Invalid Google Analytics measurement ID')
if(!official&&cfg.measurementId===publicStream)throw Error('Use a separate GA4 property for your domain')
cfg.googleVerification=process.env.NEKO_GOOGLE_VERIFICATION ?? ''
if(cfg.googleVerification&&!/^[A-Za-z0-9_-]{20,128}$/.test(cfg.googleVerification))throw Error('Invalid verification token')
const files=cfg.files
for (const file of Object.values(files)) {
  if (basename(file)!==file || !/^[\w.-]+$/.test(file) || file.startsWith('.')) throw new Error('Invalid download filename')
}
for (const key of ['mac','phone','sim']) {
  const zip=join(source,files[key])
  execFileSync('unzip',['-tqq',zip])
  cfg.sizes[key]=Math.round(statSync(zip).size/1e6)+' MB'
}
const download=join(dest,'descargas')
mkdirSync(download,{recursive:true})
for (const name of ['index.html','proyecto.html','neko.css','neko.js','assets']) {
  cpSync(join(site,name),join(dest,name),{recursive:true})
}
cpSync(join(root,'LICENSE'),join(dest,'LICENSE.txt'))
writeFileSync(join(dest,'.nojekyll'),'')
const hashes=[]
for (const name of [files.mac,files.phone,files.sim,files.source]) {
  const file=join(download,name)
  if (name===files.source) {
    git('archive','--format=zip','--prefix=Neko/','-o',file,'HEAD')
    execFileSync('unzip',['-tqq',file])
  } else cpSync(join(source,name),file)
  const sha256=createHash('sha256').update(readFileSync(file)).digest('hex')
  if(name===files.mac)cfg.macZip={sha256,bytes:statSync(file).size}
  hashes.push(sha256+'  '+name)
}
writeFileSync(join(dest,'config.js'),'window.NEKO_SITE = '+JSON.stringify(cfg,null,2)+'\n')
writeFileSync(join(download,files.hashes),hashes.join('\n')+'\n')
console.log('Site built in '+dest)
if (!cfg.coffee) console.log('No donation URL configured. The button shows ways to contribute to the project.')
if (cfg.release) console.log('Publish the files from descargas/ at the configured release URL.')
