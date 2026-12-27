// Run with Node.js 22 and Xcode from a clean checkout. No device signing is needed.
import { execFileSync } from 'node:child_process'
import { lstatSync, linkSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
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
mkdirSync(output, {recursive: true})
for (const name of [source, simulator]) {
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

  // Hard links publish complete archives without overwriting prior releases.
  for (const name of [source, simulator]) linkSync(join(stage, name), join(output, name))
  console.log('Neko ' + version + ' (' + build + ') from ' + revision + ' packaged in ' + output)
} finally {
  rmSync(stage, {recursive: true, force: true})
}
