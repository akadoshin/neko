'use strict'

const assert = require('node:assert/strict')
const {execFileSync, spawn} = require('node:child_process')
const {once} = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const {pipeline} = require('node:stream/promises')
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright-core')

const viewport = {width: 1440, height: 900}
const fps = 24
const root = path.resolve(__dirname, '../..')
const output = path.join(root, 'Web/assets/mac')

// Give the HTML and bundled fonts a single origin without starting a server.
async function localAsset(route, dir) {
  const url = new URL(route.request().url())
  if (url.origin !== 'https://tour.invalid' || !/^\/(Tools\/MacTour\/|Web\/assets\/|Icon\/Mac\.svg$)/.test(url.pathname)) {
    return route.abort()
  }
  if (url.pathname === '/Tools/MacTour/Neko@2x.png') return route.fulfill({path: path.join(dir, 'Neko@2x.png')})
  const file = path.resolve(root, '.' + decodeURIComponent(url.pathname))
  if (!file.startsWith(root + path.sep) || !fs.statSync(file, {throwIfNoEntry: false})?.isFile()) {
    return route.abort()
  }
  return route.fulfill({path: file})
}

async function* frames(page, count) {
  const session = await page.context().newCDPSession(page)
  for (let i = 0; i < count; i++) {
    await page.evaluate(async time => {
      await window.seekGuide(time)
      document.body.getBoundingClientRect()
    }, i / fps)
    const {data} = await session.send('Page.captureScreenshot', {
      format: 'png', fromSurface: true, optimizeForSpeed: true
    })
    yield Buffer.from(data, 'base64')
  }
}

async function encode(page, duration, file) {
  const count = Math.round(duration * fps)
  const ffmpeg = spawn('ffmpeg', [
    '-nostdin', '-v', 'error', '-n', '-f', 'image2pipe', '-framerate', String(fps),
    '-vcodec', 'png', '-threads', '2', '-i', 'pipe:0', '-an',
    '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p,setsar=1',
    '-c:v', 'libx264', '-threads', '3', '-preset', 'fast', '-crf', '16', '-g', String(fps * 2),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-color_range', 'tv', '-movflags', '+faststart', file
  ], {stdio: ['pipe', 'ignore', 'inherit']})
  try {
    const [[status]] = await Promise.all([once(ffmpeg, 'close'), pipeline(frames(page, count), ffmpeg.stdin)])
    assert.equal(status, 0, 'FFmpeg failed')
  } finally {
    if (ffmpeg.exitCode === null) ffmpeg.kill()
  }

  const {streams} = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]))
  const [video] = streams
  assert.equal(streams.length, 1)
  assert.equal(video.codec_name, 'h264')
  assert.equal(video.pix_fmt, 'yuv420p')
  assert.equal(video.width, viewport.width)
  assert.equal(video.height, viewport.height)
  assert.equal(video.avg_frame_rate, fps + '/1')
  assert.equal(Number(video.nb_frames), count)
  assert(Math.abs(Number(video.duration) - duration) <= 0.51 / fps)
}

async function render(browser, dir, lang) {
  const page = await browser.newPage({viewport, deviceScaleFactor: 1, locale: lang === 'es' ? 'es-CO' : 'en-US'})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('requestfailed', request => errors.push(request.url()))
  await page.route('**/*', route => localAsset(route, dir))
  const url = 'https://tour.invalid/Tools/MacTour/index.html?lang=' + lang
  await page.goto(url)
  assert.deepEqual(errors, [])
  const {steps, duration} = await page.evaluate(() => ({
    steps: window.nekoMacSteps, duration: window.guideDuration
  }))
  assert(steps.length && Number.isFinite(duration) && duration > 0, 'Missing tour timeline')
  assert.equal(new Set(steps.map(step => step.id)).size, steps.length, 'Duplicate chapter ID')

  // Visit every scene before encoding so its images and fonts are ready for the film.
  let offset = 0
  for (const {id, seconds} of steps) {
    assert(/^[a-z0-9-]+$/.test(id) && Number.isFinite(seconds) && seconds > 0, 'Invalid chapter')
    await page.evaluate(async time => {
      await window.seekGuide(time)
      await document.fonts.ready
      await Promise.all(Array.from(document.images, img => img.decode()))
    }, offset + seconds * 0.8)
    await page.locator('#shot').screenshot({path: path.join(dir, lang + '-' + id + '.png'), scale: 'css'})
    offset += seconds
  }
  assert(Math.abs(offset - duration) < 0.001, 'Chapter lengths disagree with the film duration')
  assert.deepEqual(errors, [])
  console.log(lang, steps.length + ' stills, encoding ' + duration + ' seconds')
  await encode(page, duration, path.join(dir, lang + '.mp4'))
  await page.goto(url + '&format=zip')
  offset = 0
  for (const {id, seconds} of steps.slice(0, 3)) {
    await page.evaluate(async time => {
      await window.seekGuide(time)
      await document.fonts.ready
    }, offset + seconds * 0.8)
    await page.locator('#shot').screenshot({path: path.join(dir, lang + '-zip-' + id + '.png'), scale: 'css'})
    offset += seconds
  }
  assert.deepEqual(errors, [])
  await page.close()
}

async function main() {
  const dir = fs.mkdtempSync(path.join(__dirname, '.render-'))
  try {
    execFileSync('xcrun', ['swift', 'Tools/MacDisk/Background.swift', 'Resources/lockup.svg', dir], {cwd: root})
    const browser = await chromium.launch({channel: process.env.CHROMIUM_CHANNEL})
    try {
      await Promise.all(['es', 'en'].map(lang => render(browser, dir, lang)))
    } finally {
      await browser.close()
    }
    fs.mkdirSync(output, {recursive: true})
    for (const name of fs.readdirSync(dir)) {
      if (/^(es|en)[-.]/.test(name)) fs.renameSync(path.join(dir, name), path.join(output, name))
    }
    console.log('Updated ' + output)
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
