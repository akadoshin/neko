// Run with Node.js 22 and Xcode from a clean checkout. No device signing is needed.
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, linkSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const output = resolve(process.argv[2] || join(root, 'artifacts'))
const source = 'Neko-iPhone.zip'
const simulator = 'Neko-Simulador-arm64.zip'
const read = (tool, ...args) => execFileSync(tool, args, {cwd: root, encoding: 'utf8'}).trim()
const git = (...args) => read('git', ...args)
const plist = file => JSON.parse(read('plutil', '-convert', 'json', '-o', '-', file))

if (process.argv.length > 3) throw Error('Usage: node Tools/package-phone.mjs [artifact-directory]')
if (git('rev-parse', '--show-toplevel') !== root || git('status', '--porcelain')) {
  throw Error('Commit project changes before packaging the iPhone downloads.')
}
const revision = git('rev-parse', 'HEAD')
const version = plist('Info.plist').CFBundleShortVersionString
const device = 'Neko-' + version + '-iPhone.ipa'
mkdirSync(output, {recursive: true})
for (const name of [source, simulator, device]) {
  if (lstatSync(join(output, name), {throwIfNoEntry: false})) throw Error('Refusing to replace ' + name)
}

// Use the shared Swift files referenced by the phone project, omitting Mac-only code.
const {objects} = plist('Neko.xcodeproj/project.pbxproj')
const shared = Object.values(objects)
  .filter(group => group.isa === 'PBXGroup' && ['Sources', 'Service'].includes(group.path))
  .flatMap(group => group.children.map(id => join(group.path, objects[id].path)))
const readme = git('show', revision + ':iPhone/README.md').replaceAll('](../', '](') + '\n'
const stage = mkdtempSync(join(output, '.neko-phone-'))
try {
  git('archive', '--format=zip', '--prefix=Neko-iPhone/', '--add-virtual-file=Neko-iPhone/README.md:' + readme,
      '-o', join(stage, source), revision, '--', 'LICENSE', 'THIRD_PARTY.md', 'Backend.md', 'Mika.md',
      'Phone.yml', 'Neko.xcodeproj', 'iPhone', ...shared, 'Resources', ':(exclude)Resources/Neko.icns',
      'Web/assets/barlow.woff2', 'Web/assets/Barlow-LICENSE.txt',
      ':(exclude)Resources/Cast.html', 'Relay', 'Tests/DuoLocal', 'Tests/DuoLink', 'Tests/DuoRoom',
      'Tests/StoryRecovery.command', 'Tests/MikaScenarios/stories/core.json', 'Tests/Playback',
      'Tools/duo-art.mjs', 'Tools/index.py', 'Tools/clues.py', 'Tools/StoryTags.py')

  // Build directly from the extracted download so a missing dependency fails the release.
  read('unzip', '-q', join(stage, source), '-d', stage)
  const derived = join(stage, 'DerivedData')
  execFileSync('xcodebuild', [
    '-quiet', '-project', 'Neko.xcodeproj', '-scheme', 'Neko', '-configuration', 'Release',
    '-destination', 'generic/platform=iOS Simulator', '-derivedDataPath', derived,
    'ARCHS=arm64', 'ONLY_ACTIVE_ARCH=NO', 'CODE_SIGN_IDENTITY=-', 'DEVELOPMENT_TEAM=',
    'build-for-testing'
  ], {cwd: join(stage, 'Neko-iPhone'), stdio: 'inherit'})

  const app = join(derived, 'Build/Products/Release-iphonesimulator/Neko.app')
  read('ditto', '-c', '-k', '--norsrc', '--keepParent', app, join(stage, simulator))
  read('unzip', '-q', join(stage, simulator), '-d', stage)
  const checked = join(stage, 'Neko.app')
  read('codesign', '--verify', '--deep', '--strict', checked)
  const build = plist(join(checked, 'Info.plist')).CFBundleVersion
  for (const bundle of [checked, join(checked, 'PlugIns/NekoWidget.appex')]) {
    const info = plist(join(bundle, 'Info.plist'))
    const arch = read('xcrun', 'lipo', '-archs', join(bundle, info.CFBundleExecutable))
    if (arch !== 'arm64' || info.DTPlatformName !== 'iphonesimulator' ||
        info.CFBundleShortVersionString !== version || info.CFBundleVersion !== build) {
      throw Error('Unexpected simulator platform, architecture or version in ' + bundle)
    }
  }

  // Device builds must use the iPhoneOS SDK, even on Apple silicon Macs.
  // A local signature seals the archive. A personal team must sign it for the device.
  execFileSync('xcodebuild', [
    '-quiet', '-project', 'Neko.xcodeproj', '-scheme', 'Neko', '-configuration', 'Release',
    '-destination', 'generic/platform=iOS', '-derivedDataPath', derived,
    'ARCHS=arm64', 'ONLY_ACTIVE_ARCH=NO', 'CODE_SIGNING_ALLOWED=NO', 'DEVELOPMENT_TEAM=', 'build'
  ], {cwd: join(stage, 'Neko-iPhone'), stdio: 'inherit'})
  const payload = join(stage, 'Payload')
  const phone = join(payload, 'Neko.app')
  mkdirSync(payload)
  read('ditto', join(derived, 'Build/Products/Release-iphoneos/Neko.app'), phone)
  for (const target of [join(phone, 'PlugIns/NekoWidget.appex'), phone]) {
    read('codesign', '--force', '--sign', '-', '--timestamp=none', target)
  }
  read('ditto', '-c', '-k', '--norsrc', '--keepParent', payload, join(stage, device))
  const verify = join(stage, 'device-check')
  read('unzip', '-q', join(stage, device), '-d', verify)
  const unpacked = join(verify, 'Payload/Neko.app')
  read('codesign', '--verify', '--deep', '--strict', unpacked)
  for (const bundle of [checked,unpacked]) {
    for (const file of ['barlow.woff2','Barlow-LICENSE.txt']) read('cmp',join(root,'Web/assets',file),join(bundle,file))
  }
  const appID = plist(join(checked, 'Info.plist')).CFBundleIdentifier
  for (const [bundle, suffix] of [[unpacked, ''], [join(unpacked, 'PlugIns/NekoWidget.appex'), '.widget']]) {
    const info = plist(join(bundle, 'Info.plist'))
    const executable = join(bundle, info.CFBundleExecutable)
    if (info.DTPlatformName !== 'iphoneos' || info.CFBundleIdentifier !== appID + suffix ||
        info.CFBundleShortVersionString !== version || info.CFBundleVersion !== build ||
        existsSync(join(bundle, 'embedded.mobileprovision')) || read('xcrun', 'lipo', '-archs', executable) !== 'arm64' ||
        !/platform\s+IOS\b/.test(read('xcrun', 'vtool', '-show-build', executable))) {
      throw Error('Unexpected iPhone build or personal provisioning data in ' + bundle)
    }
  }
  // Hard links publish complete archives without overwriting prior releases.
  for (const name of [source, simulator, device]) linkSync(join(stage, name), join(output, name))
  console.log('Neko ' + version + ' (' + build + ') from ' + revision + ' packaged in ' + output)
} finally {
  rmSync(stage, {recursive: true, force: true})
}
