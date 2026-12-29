// Standalone macOS integration test for Sparkle's signed background install path.
import assert from 'node:assert/strict'
import {execFile, execFileSync, spawnSync} from 'node:child_process'
import {generateKeyPairSync, randomUUID, X509Certificate} from 'node:crypto'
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
const tamper = process.argv.includes('--tamper')
const base64 = value => Buffer.from(value, 'base64url').toString('base64')
const executable = bundle => join(bundle, 'Contents/MacOS/UpdateProbe')
const environment = root => ({
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: root, CFFIXED_USER_HOME: root, TMPDIR: root + '/'
})

// Keep this separate from release setup and the Keychain. Only the disposable
// code-signing certificate is written to disk when verifying the installed app.
function disposableSigner(root) {
  const options = {cwd: root, env: environment(root)}
  execFileSync(join(here, '../../Tools/LocalSigning/tool.sh'), [root], options)
  const profile = `[req]
prompt = no
distinguished_name = subject
x509_extensions = signing
[subject]
CN = Disposable Sparkle Probe
[signing]
basicConstraints = critical,CA:FALSE
extendedKeyUsage = critical,codeSigning
keyUsage = critical,digitalSignature
subjectKeyIdentifier = hash
`
  const generated = spawnSync('/usr/bin/openssl', ['req', '-x509', '-newkey', 'rsa:3072', '-sha256',
    '-nodes', '-days', '1', '-config', '/dev/stdin', '-keyout', '/dev/stdout', '-out', '/dev/stdout'],
    {...options, input: profile})
  assert.equal(generated.status, 0, 'Could not create a temporary signing identity')
  const pem = generated.stdout
  const offset = pem.indexOf('-----BEGIN CERTIFICATE-----')
  assert.ok(offset >= 0, 'Missing test certificate')
  const certificate = new X509Certificate(pem.subarray(offset))
  return {
    certificate,
    sign(app) {
      const result = spawnSync(join(root, 'rcodesign'), ['-C', '/dev/null', 'sign', '--timestamp-url',
        'none', '--pem-file', '/dev/stdin', '--exclude', '**', app], {...options, input: pem})
      assert.equal(result.status, 0, 'Failed to sign test bundle')
    },
    dispose() { pem.fill(0) }
  }
}

function feedServer(feed, requests) {
  return createServer((req, res) => {
    const path = req.url.split('?')[0]
    requests.push(path)
    if (path !== '/appcast.xml' && path !== '/Update.zip') return res.writeHead(404).end()
    const data = readFileSync(join(feed, path))
    // Flip one local-header timestamp bit after signing. Keep the ZIP payload and size intact.
    if (tamper && path === '/Update.zip') data[10] ^= 1
    res.writeHead(200, {'Content-Type': path.endsWith('.zip') ? 'application/zip' : 'application/xml',
      'Content-Length': data.length, 'Cache-Control': 'no-store'}).end(data)
  })
}

async function probe(root, signer, from, to) {
  const id = 'local.test.sparkleprobe.' + randomUUID().toLowerCase()
  const env = environment(root)
  const run = (tool, args, input) => execFileSync(tool, args, {cwd: root, env, input, encoding: 'utf8', stdio: 'pipe'})
  const {privateKey, publicKey} = generateKeyPairSync('ed25519')
  const pub = base64(publicKey.export({format: 'jwk'}).x)
  const fingerprint = signer.certificate.fingerprint.replaceAll(':', '')
  const requirement = 'identifier "' + id + '" and certificate root = H"' + fingerprint + '"'

  function verify(app, signature) {
    const args = signature === 'local' ? ['-R=' + requirement] : []
    run('codesign', ['--verify', '--deep', '--strict', ...args, app])
    const metadata = spawnSync('codesign', ['-d', '-r-', '-vv', app], {cwd: root, env, encoding: 'utf8'})
    assert.equal(metadata.status, 0)
    if (signature === 'local') {
      const lines = metadata.stdout.toLowerCase().split('\n')
      assert.ok(lines.includes('designated => ' + requirement.toLowerCase()))
      const prefix = join(root, 'leaf')
      run('codesign', ['--display', '--extract-certificates=' + prefix, app])
      assert.ok(readFileSync(prefix + '0').equals(signer.certificate.raw))
      rmSync(prefix + '0')
    } else {
      assert.match(metadata.stderr, /^Signature=adhoc$/m)
    }
  }

  function build(version, url, signature) {
    const app = join(root, String(version), 'UpdateProbe.app')
    const contents = join(app, 'Contents')
    mkdirSync(join(contents, 'MacOS'), {recursive: true})
    run('ditto', [join(sdk, 'Sparkle.framework'), join(contents, 'Frameworks/Sparkle.framework')])
    run('xcrun', ['clang', '-fobjc-arc', '-DPROBE_BUILD=' + version, '-framework', 'Cocoa',
      '-F', sdk, '-framework', 'Sparkle', '-Wl,-rpath,@executable_path/../Frameworks',
      join(here, 'Probe.m'), '-o', executable(app)])
    const info = {
      CFBundleName: 'UpdateProbe', CFBundleExecutable: 'UpdateProbe', CFBundleIdentifier: id,
      CFBundlePackageType: 'APPL', CFBundleVersion: String(version), CFBundleShortVersionString: version + '.0',
      NSPrincipalClass: 'NSApplication', LSMinimumSystemVersion: '14.0', LSUIElement: true,
      NSAppTransportSecurity: {NSAllowsLocalNetworking: true},
      SUFeedURL: url, SUPublicEDKey: pub, SUEnableAutomaticChecks: true, SUAutomaticallyUpdate: true,
      SUScheduledCheckInterval: 3600, SUScheduledImpatientCheckInterval: 7200,
      SUEnableSystemProfiling: false, SUVerifyUpdateBeforeExtraction: true,
      SURequireSignedFeed: true, SURequireFeedBundleIdentifier: true, SUSignedFeedFailureExpirationInterval: 0
    }
    run('plutil', ['-convert', 'xml1', '-o', join(contents, 'Info.plist'), '-'], JSON.stringify(info))
    if (signature === 'local') signer.sign(app)
    else run('codesign', ['--force', '--sign', '-', app])
    verify(app, signature)
    return app
  }

  async function check(app, expected) {
    const {stdout} = await promisify(execFile)(executable(app), [], {cwd: root, env, timeout: 45000})
    assert.equal(stdout.trim(), expected)
  }

  const feed = join(root, 'feed')
  const requests = []
  const server = feedServer(feed, requests)
  try {
    mkdirSync(feed)
    await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
    const url = 'http://127.0.0.1:' + server.address().port + '/'
    const app = build(1, url + 'appcast.xml', from)
    const replacement = build(2, url + 'appcast.xml', to)
    const before = readFileSync(executable(app))
    const after = readFileSync(executable(replacement))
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
      assert.ok(readFileSync(executable(app)).equals(before))
      assert.equal(info().CFBundleVersion, '1')
      assert.equal(info().CFBundleIdentifier, id)
      verify(app, from)
      console.log(from, '→', to, 'rejected modified ZIP and preserved build 1.')
    } else {
      // Installation is asynchronous and can take over 30 seconds after the app exits.
      for (let i = 0; i < 180; i++) {
        if (info().CFBundleVersion === '2') break
        await delay(500)
      }
      assert.ok(readFileSync(executable(app)).equals(after))
      assert.equal(info().CFBundleVersion, '2')
      assert.equal(info().CFBundleIdentifier, id)
      verify(app, to)
      await check(app, 'already-current')
      assert.deepEqual(requests, ['/appcast.xml', '/Update.zip', '/appcast.xml'])
      console.log(from, '→', to, 'installed build 2 on quit and avoided a repeat download.')
    }
  } finally {
    server.close()
  }
}

const temp = mkdtempSync(join(tmpdir(), 'sparkle-probe-'))
let signer
try {
  signer = disposableSigner(temp)
  for (const [from, to] of [['ad hoc', 'ad hoc'], ['ad hoc', 'local'], ['local', 'local']]) {
    await probe(mkdtempSync(join(temp, 'case-')), signer, from, to)
  }
} finally {
  signer?.dispose()
  rmSync(temp, {recursive:true, force:true})
}
