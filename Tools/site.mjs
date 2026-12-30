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
// Info.plist is checked in as XML. Keep the static build portable without macOS tools.
const version=readFileSync(join(root,'Info.plist'),'utf8')
  .match(/<key>CFBundleShortVersionString<\/key>\s*<string>(\d+\.\d+\.\d+)<\/string>/)?.[1]
if(!version)throw Error('Expected a three-part CFBundleShortVersionString in Info.plist')
const settings={window:{}}
runInNewContext(readFileSync(join(site,'config.js'),'utf8'),settings,{timeout:200})
const cfg=settings.window.NEKO_SITE
cfg.version=version
cfg.files.mac=`Neko-${version}-Mac.zip`
cfg.files.dmg=`Neko-${version}-Mac.dmg`
cfg.files.ipa=`Neko-${version}-iPhone.ipa`
cfg.coffee=link(NEKO_CAFE ?? cfg.coffee)
cfg.repository=link(NEKO_REPO ?? cfg.repository)
cfg.website=link(NEKO_SITE ?? cfg.website)
cfg.release=link((NEKO_RELEASE ?? cfg.release).replaceAll('{version}',version))
const githubTag=cfg.release.match(/\/releases\/download\/v(\d+\.\d+\.\d+)\/?$/)?.[1]
if(githubTag&&githubTag!==version)throw Error('The GitHub release tag does not match Info.plist')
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
for (const key of ['mac','dmg','phone','ipa','sim']) {
  const zip=join(source,files[key])
  if(key!=='dmg')execFileSync('unzip',['-tqq',zip])
  if(!statSync(zip).size)throw Error('Empty download: '+files[key])
  cfg.sizes[key]=Math.round(statSync(zip).size/1e6)+' MB'
}
const download=join(dest,'descargas')
mkdirSync(download,{recursive:true})
// Fill only the release labels and links. The gallery and migration instructions have their own versions.
const index=readFileSync(join(site,'index.html'),'utf8')
  .replaceAll('<span data-version>Neko</span>',`<span data-version data-en="Version ${version}">Versión ${version}</span>`)
  .replaceAll('descargas/Neko-Mac.zip','descargas/'+files.mac)
  .replaceAll('descargas/Neko-Mac.dmg','descargas/'+files.dmg)
  .replaceAll('descargas/Neko-iPhone.ipa','descargas/'+files.ipa)
writeFileSync(join(dest,'index.html'),index)
for (const name of ['proyecto.html','neko.css','neko.js','assets','alerts']) {
  cpSync(join(site,name),join(dest,name),{recursive:true})
}
cpSync(join(root,'LICENSE'),join(dest,'LICENSE.txt'))
cpSync(join(root,'iPhone/Assets.xcassets/AppIcon.appiconset/Neko.png'),join(dest,'assets/neko-app.png'))
writeFileSync(join(dest,'.nojekyll'),'')
const hashes=[]
for (const name of [files.mac,files.dmg,files.phone,files.ipa,files.sim,files.source]) {
  const file=join(download,name)
  if (name===files.source) {
    git('archive','--format=zip','--prefix=Neko/','-o',file,'HEAD')
    execFileSync('unzip',['-tqq',file])
  } else cpSync(join(source,name),file)
  const sha256=createHash('sha256').update(readFileSync(file)).digest('hex')
  if(name===files.mac)cfg.macZip={sha256,bytes:statSync(file).size}
  if(name===files.dmg)cfg.macDmg={sha256,bytes:statSync(file).size}
  hashes.push(sha256+'  '+name)
}
writeFileSync(join(dest,'config.js'),'window.NEKO_SITE = '+JSON.stringify(cfg,null,2)+'\n')
writeFileSync(join(download,files.hashes),hashes.join('\n')+'\n')
console.log('Site built in '+dest)
if (!cfg.coffee) console.log('No donation URL configured. The button shows ways to contribute to the project.')
if (cfg.release) console.log('Publish the files from descargas/ at the configured release URL.')
