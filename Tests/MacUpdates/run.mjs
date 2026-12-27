// Standalone macOS integration test for Sparkle's signed background install path.
import assert from 'node:assert/strict'
import {execFile, execFileSync} from 'node:child_process'
import {generateKeyPairSync, randomUUID} from 'node:crypto'
import {mkdirSync, mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {dirname, join, resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const sdk = resolve(process.env.NEKO_SPARKLE_SDK || join(here, '../../dist/sparkle-2.11.1'))
if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== '--tamper')) {
  throw Error('Usage: node Tests/MacUpdates/run.mjs [--tamper]')
}
const root = mkdtempSync(join(tmpdir(), 'sparkle-probe-'))
const feed = join(root, 'feed')
const id = 'local.test.sparkleprobe.' + randomUUID().toLowerCase()
const env = {PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: root, CFFIXED_USER_HOME: root, TMPDIR: root + '/'}
const run = (tool, args, input) => execFileSync(tool, args, {cwd: root, env, input, encoding: 'utf8'})
const {privateKey, publicKey} = generateKeyPairSync('ed25519')
const base64 = value => Buffer.from(value, 'base64url').toString('base64')
const pub = base64(publicKey.export({format: 'jwk'}).x)
const tamper = process.argv.includes('--tamper')
const requests = []
const server = createServer((req, res) => {
  const path = req.url.split('?')[0]
  requests.push(path)
  if (path !== '/appcast.xml' && path !== '/Update.zip') return res.writeHead(404).end()
  const data = readFileSync(join(feed, path))
  // Flip one local-header timestamp bit after signing. Keep the ZIP payload and size intact.
  if (tamper && path === '/Update.zip') data[10] ^= 1
  res.writeHead(200, {'Content-Type': path.endsWith('.zip') ? 'application/zip' : 'application/xml',
    'Content-Length': data.length, 'Cache-Control': 'no-store'}).end(data)
})

function build(version, url) {
  const app = join(root, String(version), 'UpdateProbe.app')
  const contents = join(app, 'Contents')
  mkdirSync(join(contents, 'MacOS'), {recursive: true})
  run('ditto', [join(sdk, 'Sparkle.framework'), join(contents, 'Frameworks/Sparkle.framework')])
  run('xcrun', ['clang', '-fobjc-arc', '-DPROBE_BUILD=' + version, '-framework', 'Cocoa',
    '-F', sdk, '-framework', 'Sparkle', '-Wl,-rpath,@executable_path/../Frameworks',
    join(here, 'Probe.m'), '-o', join(contents, 'MacOS/UpdateProbe')])
  const info = {
    CFBundleName: 'UpdateProbe', CFBundleExecutable: 'UpdateProbe', CFBundleIdentifier: id,
    CFBundlePackageType: 'APPL', CFBundleVersion: String(version), CFBundleShortVersionString: version + '.0',
    NSPrincipalClass: 'NSApplication', LSMinimumSystemVersion: '14.0', LSUIElement: true,
    NSAppTransportSecurity: {NSAllowsLocalNetworking: true},
    SUFeedURL: url, SUPublicEDKey: pub, SUEnableAutomaticChecks: true, SUAutomaticallyUpdate: true,
    SUScheduledCheckInterval: 21600, SUEnableSystemProfiling: false, SUVerifyUpdateBeforeExtraction: true,
    SURequireSignedFeed: true, SURequireFeedBundleIdentifier: true, SUSignedFeedFailureExpirationInterval: 0
  }
  run('plutil', ['-convert', 'xml1', '-o', join(contents, 'Info.plist'), '-'], JSON.stringify(info))
  run('codesign', ['--force', '--sign', '-', app])
  run('codesign', ['--verify', '--deep', '--strict', app])
  return app
}

async function check(app, expected) {
  const {stdout} = await promisify(execFile)(join(app, 'Contents/MacOS/UpdateProbe'), [], {cwd:root, env, timeout: 45000})
  assert.equal(stdout.trim(), expected)
  console.log(expected)
}

try {
  mkdirSync(feed)
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  const url = 'http://127.0.0.1:' + server.address().port + '/'
  const app = build(1, url + 'appcast.xml')
  const replacement = build(2, url + 'appcast.xml')
  const executable = bundle => readFileSync(join(bundle, 'Contents/MacOS/UpdateProbe'))
  const before = executable(app)
  const after = executable(replacement)
  assert.ok(!before.equals(after))
  run('ditto', ['-c', '-k', '--keepParent', replacement, join(feed, 'Update.zip')])
  run(join(sdk, 'bin/generate_appcast'), ['--ed-key-file', '-', '--download-url-prefix', url, feed],
    base64(privateKey.export({format:'jwk'}).d) + '\n')
  const info = () => JSON.parse(run('plutil', ['-convert', 'json', '-o', '-', join(app, 'Contents/Info.plist')]))
  assert.equal(info().CFBundleVersion, '1')
  assert.equal(info().CFBundleIdentifier, id)
  await check(app, tamper ? 'signature-rejected' : 'ready-on-quit')
  assert.deepEqual(requests, ['/appcast.xml', '/Update.zip'])
  if (tamper) {
    assert.ok(executable(app).equals(before))
    assert.equal(info().CFBundleVersion, '1')
    assert.equal(info().CFBundleIdentifier, id)
    run('codesign', ['--verify', '--deep', '--strict', app])
    console.log('Verified rejection of the modified archive and an intact original build.')
  } else {
    // Installation is asynchronous and can take over 30 seconds after the app exits.
    for (let i = 0; i < 180; i++) {
      if (info().CFBundleVersion === '2') break
      await delay(500)
    }
    assert.ok(executable(app).equals(after))
    assert.equal(info().CFBundleVersion, '2')
    assert.equal(info().CFBundleIdentifier, id)
    run('codesign', ['--verify', '--deep', '--strict', app])
    await check(app, 'already-current')
    assert.deepEqual(requests, ['/appcast.xml', '/Update.zip', '/appcast.xml'])
    console.log('Verified signed background update 1 → 2, original bundle ID and no repeat download.')
  }
} finally {
  server.close()
  rmSync(root, {recursive:true, force:true})
}
