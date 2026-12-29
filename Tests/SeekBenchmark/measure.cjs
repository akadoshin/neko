const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http')
const cp = require('node:child_process'),
  assert = require('node:assert/strict')
const { webkit } = require(process.env.NEKO_PLAYWRIGHT || 'playwright')
const base = path.resolve(__dirname, '../..')
const rev = process.argv[2] || 'work',
  laps = Number(process.argv[3] || 3)
const latency = Number(process.env.DELAY || 115),
  speed = Number(process.env.SPEED || 360000)
assert(rev === 'work' || /^[a-f0-9]{7,40}$/i.test(rev))
assert(Number.isInteger(laps) && laps > 0)
assert(Number.isFinite(speed) && speed >= 1024 && Number.isFinite(latency) && latency >= 0)
const read = (file) =>
  rev === 'work'
    ? fs.readFileSync(path.join(base, file), 'utf8')
    : cp.execFileSync('git', ['show', rev + ':' + file], {
        cwd: base,
        maxBuffer: 20 * 1024 * 1024,
        encoding: 'utf8',
      })
const stages = [
  'remote',
  'catalog',
  'routing',
  'icons',
  'cinema',
  'advance',
  'standby',
  'player',
  'platforms',
  'journal',
]
const pair = process.env.PAIR === '1'
const variable = process.env.VARIABLE === '1' && !pair
let capacity = variable ? 480000 : speed
const attachDelay = Number(process.env.ATTACH_MS || 0)
assert(Number.isFinite(attachDelay) && attachDelay >= 0 && attachDelay <= 5000)
const js = stages.map((f) => read('Resources/' + f + '.js')).join('\n;\n')
// Match the app's document-start media checks in every nested frame.
// Older baseline revisions predate the gate and must use their own scripts.
const hasGate = rev === 'work' ||
  cp.spawnSync('git', ['cat-file', '-e', rev + ':Resources/guard.js'], { cwd: base }).status === 0
const frameScripts = (hasGate ? ['guard', 'remote'] : ['remote'])
  .map((name) => read('Resources/' + name + '.js')).join('\n;\n')

const css = ['app', 'player', 'source', 'stream', 'ink', 'cinema', 'advance']
  .map((f) => read('Resources/' + f + '.css'))
  .join('\n')
const media = new Map(
  (pair ? ['240', '1440'] : ['demo']).map((name) => [
    '/feature-' + name + '.mp4',
    fs.readFileSync(path.join(process.cwd(), name + '.mp4')),
  ]),
)
const active = new Set(),
  log = [],
  errors = []
let start = 0,
  bytes = 0
const clock = () => Math.round(performance.now() - start)
function html(res, text) {
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'Content-Security-Policy':
      "default-src 'self'; frame-src 'self'; media-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'",
  })
  res.end('<!doctype html><meta charset="utf-8">' + text)
}
const server = http.createServer((req, res) => {
  const file = req.url.split('?')[0]
  if (file === '/') {
    return html(
      res,
      '<html class="still"><style>' +
        css +
        '</style><body class="watching"><div class="playerHost" id="host"></div><script>globalThis.testing=true;globalThis.paired=' +
        pair +
        '; globalThis.variable=' + variable +
        '; globalThis.result={events:[],writes:[],reports:[]};' +
        js +
        '\n;(' +
        bootstrap.toString() +
        ')()</script></body></html>',
    )
  }
  if (file === '/sample/3/') {
    if (pair)
      return html(
        res,
        '<select id="deflang"><option value="1">Subtítulos</option></select><button class="servers mode_normal lg_1 active" id="a">A</button><button class="servers mode_normal lg_1" id="b">B</button><section id="video_box"><iframe class="player_conte" src="/active?source=240"></iframe></section><script>document.querySelector("#b").onclick=()=>{document.querySelector("#a").classList.remove("active");document.querySelector("#b").classList.add("active");const child=document.createElement("iframe");child.src="/active?source=1440";child.className="player_conte";document.querySelector("#video_box").replaceChildren(child)}</script>',
      )
    return html(
      res,
      '<select id="deflang"><option value="1">Subtítulos</option></select><button class="servers mode_normal lg_1 active">Prueba</button><section id="video_box"><iframe class="player_conte" src="/active"></iframe></section>',
    )
  }
  if (file === '/active') {
    if (attachDelay && !pair) {
      return html(res, `<body><script>setTimeout(() => {
        const el = document.createElement("video")
        el.id = "v"
        el.className = "vjs-tech"
        el.preload = "auto"
        el.muted = el.playsInline = true
        document.body.append(el)
        ;(${instrument.toString()})()
      }, ${attachDelay})</script></body>`)
    }
    return html(
      res,
      '<body><video id="v" class="vjs-tech" preload="auto" muted playsinline></video><script>(' +
        instrument.toString() +
        ')()</script></body>',
    )
  }
  const video = media.get(file)
  if (!video) {
    res.writeHead(404)
    res.end()
    return
  }
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
  const from = range ? Number(range[1]) : 0
  const to = Math.min(video.length - 1, range && range[2] ? Number(range[2]) : video.length - 1)
  const headers = {
    'content-type': 'video/mp4',
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=600',
    etag: '"demo-104"',
  }
  if (from >= video.length || to < from) {
    res.writeHead(416, { ...headers, 'content-range': 'bytes */' + video.length })
    res.end()
    return
  }
  headers['content-length'] = to - from + 1
  if (range) headers['content-range'] = 'bytes ' + from + '-' + to + '/' + video.length
  const line = {
    file,
    t: clock(),
    start: from,
    end: to,
    range: req.headers.range || null,
    bytes: 0,
    method: req.method,
  }
  log.push(line)
  const controller = { res, line, pos: from, to }
  const timer = setTimeout(() => {
    if (res.destroyed) return
    res.writeHead(range ? 206 : 200, headers)
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    active.add(controller)
  }, latency)
  res.on('close', () => {
    clearTimeout(timer)
    active.delete(controller)
    line.closed = clock()
  })
})
// Divide a single budget among all active requests every 20 ms.
const pump = setInterval(() => {
  if (!active.size) return
  const allotment = Math.floor((capacity * 0.02) / active.size)
  for (const c of active) {
    if (c.res.destroyed || c.res.writableNeedDrain) continue
    const n = Math.min(c.to + 1 - c.pos, allotment)
    c.res.write(media.get(c.line.file).subarray(c.pos, c.pos + n))
    c.pos += n
    c.line.bytes += n
    bytes += n
    if (c.pos > c.to) {
      c.res.end()
      active.delete(c)
    }
  }
}, 20)
// Both functions run in WebKit. Replace only the iframe origin.
function bootstrap() {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src')
  Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
    ...descriptor,
    set(url) {
      if (url !== 'https://jkanime.net/sample/3/') throw Error('Load outside test case')
      descriptor.set.call(this, '/sample/3/')
    },
  })
  result.mount = performance.now()
  if (variable) {
    result.priority = []
    result.levels = []
    const start = NekoRouting.attempt
    NekoRouting.attempt = (...args) => {
      const session = start(...args)
      const observe = session.observe.bind(session)
      session.observe = (...sample) => {
        const reading = observe(...sample)
        if (reading.level !== result.levels.at(-1)?.level)
          result.levels.push({ t: performance.now(), ...reading })
        return reading
      }
      return session
    }
  }
  globalThis.done = mountPlayer(
    document.querySelector('#host'),
    {
      slug: 'sample',
      number: '3',
      source: 'jk',
      title: 'Sintético',
      type: 'Serie',
      ...(paired ? { runtime: '24 min' } : {}),
      total: 200,
    },
    {
      icon: nekoIcon,
      protectStream: variable ? (busy) => result.priority.push({ t: performance.now(), busy }) : undefined,
      progress: (item, at, d) => result.reports.push([performance.now(), at, d]),
      back: () => {},
      play: () => {},
      details: () => {},
      resume: () => 0,
      autoplay: () => false,
    },
  )
}
function instrument() {
  const holder = top
  const v = document.querySelector('#v')
  const descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')
  const stamp = () => holder.performance.now()
  holder.result.inserted = stamp()
  v.addEventListener('play', () => { holder.result.play ??= stamp() })
  const details = () => ({
    dur: v.duration,
    t: stamp(),
    pos: v.currentTime,
    state: v.readyState,
    paused: v.paused,
    seeking: v.seeking,
    frames: v.getVideoPlaybackQuality?.().totalVideoFrames,
    ranges: Array.from({ length: v.buffered.length }, (_, i) => [v.buffered.start(i), v.buffered.end(i)]),
  })
  holder.stat = details
  holder.framesSeen = []
  if (!v.requestVideoFrameCallback) throw Error('This WebKit cannot measure frame presentation')
  {
    function frame(_, info) {
      holder.framesSeen.push({ t: stamp(), time: info.mediaTime, count: info.presentedFrames })
      v.requestVideoFrameCallback(frame)
    }
    v.requestVideoFrameCallback(frame)
  }
  Object.defineProperty(v, 'currentTime', {
    get: () => descriptor.get.call(v),
    set: (n) => {
      holder.result.writes.push({ ...details(), target: n })
      descriptor.set.call(v, n)
    },
  })
  for (const name of [
    'loadedmetadata',
    'playing',
    'waiting',
    'stalled',
    'seeking',
    'seeked',
    'canplay',
    'pause',
    'error',
  ])
    v.addEventListener(name, () => holder.result.events.push({ name, ...details(), err: v.error?.message }))
  v.src = '/feature-' + (new URLSearchParams(location.search).get('source') || 'demo') + '.mp4'
}
async function run(browser, lap) {
  if (variable) capacity = 480000
  bytes = 0
  log.length = 0
  errors.length = 0
  const p = await browser.newPage({ viewport: { width: 1024, height: 660 } })
  await p.addInitScript({ content: 'if (window !== top) {\n' + frameScripts + '\n}' })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  const url = 'http://127.0.0.1:' + server.address().port + '/'
  p.on('request', (r) => {
    if (!r.url().startsWith(url)) errors.push('Petición externa')
  })
  start = performance.now()
  try {
    await p.goto(url, { waitUntil: 'domcontentloaded' })
    await p.waitForFunction(
      () =>
        globalThis.stat &&
        // Stay away from the group of pictures boundary at 2.000 s.
        stat().pos >= (paired ? 1 : 2.25) &&
        framesSeen.length > 4 &&
        document.querySelector('.np-player').dataset.mode === 'media',
      null,
      { timeout: 18000 },
    )
    const setup = await p.evaluate(() => stat()),
      startMs = clock()
    if (variable) {
      await p.waitForFunction(() => result.levels.at(-1)?.level === 'fast', null, { timeout: 13000 })
      capacity = 60000
      await p.waitForFunction(() => result.levels.at(-1)?.level === 'slow' && result.priority.at(-1)?.busy, null, { timeout: 30000 })
      const low = await p.evaluate(() => ({ frames: framesSeen.at(-1).count, pos: stat().pos }))
      capacity = 1200000
      await p.waitForFunction(() => result.levels.at(-1)?.level === 'fast' && !result.priority.at(-1)?.busy, null, { timeout: 20000 })
      const end = await p.evaluate(() => ({
        frames: framesSeen.at(-1).count, pos: stat().pos, levels: result.levels,
        priority: result.priority, waits: result.events.filter((e) => e.name === 'waiting' && e.pos > 0).length,
      }))
      console.log(JSON.stringify({ lap, low, end }))
      assert(end.frames > low.frames && end.pos > low.pos && end.pos > setup.pos)
      assert.deepEqual(errors, [])
      return
    }
    if (pair) {
      await p.waitForTimeout(1400)
      const report = await p.evaluate(() => ({ stat: stat(), last: framesSeen.at(-1), result }))
      console.log(
        JSON.stringify({
          rev,
          duration: report.stat.dur,
          files: log.map((r) => r.file),
          playing: report.result.events.filter((r) => r.name === 'playing').map((r) => r.dur),
          time: report.stat.pos,
          frames: report.stat.frames,
          reported: [...new Set(report.result.reports.map((r) => r[2]))],
        }),
      )
      fs.writeFileSync(
        path.join(process.cwd(), 'pair-' + rev + '.json'),
        JSON.stringify({ rev, errors, report, log }, null, 2),
      )
      assert.deepEqual(errors, [])
      assert(report.stat.pos > 2 && report.last?.count > 5)
      if (rev === 'work') {
        assert(!report.result.events.some((e) => e.name === 'playing' && e.dur === 240))
        assert.equal(report.stat.dur, 1440)
        assert(!report.result.reports.some((r) => r[2] === 240))
      }
      return
    }
    const stages = []
    for (const mode of ['burst', 'slider', 'cached']) {
      const initialBytes = bytes,
        first = log.length,
        firstAt = clock()
      const result = await p.evaluate(async (mode) => {
        const v = stat(),
          r = globalThis.result
        const before = { events: r.events.length, writes: r.writes.length }
        const commandTimes = []
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
        const slider = document.querySelector('.np-progress')
        let goal
        if (mode === 'burst') {
          goal = v.pos + 60
          for (let n = 0; n < 6; n++) {
            if (n) await wait(35)
            commandTimes.push(performance.now())
            document.querySelector('.np-forward').click()
          }
        } else {
          if (mode === 'slider') goal = 116
          else {
            const last = v.ranges.find(([a, b]) => b >= 116.5 && a < v.pos - 0.2)
            goal = last ? Math.max(last[0] + 0.1, Math.min(last[1] - 0.25, v.pos - 0.55)) : v.pos - 0.55
          }
          commandTimes.push(performance.now())
          slider.value = String(goal)
          goal = Number(slider.value)
          slider.dispatchEvent(new Event('input', { bubbles: true }))
          slider.dispatchEvent(new Event('change', { bubbles: true }))
        }
        const sent = commandTimes.at(-1)
        let landed = null,
          continued = null,
          frame = null
        while (performance.now() - sent < 8500) {
          const s = stat()
          if (!landed && !s.paused && !s.seeking && Math.abs(s.pos - goal) < 1 && s.state >= 2) landed = s
          // When rewinding, discard late frames from the previous position.
          frame = framesSeen.find(
            (f) => f.t >= sent && f.time > goal + 0.05 && f.time < goal + (mode === 'cached' ? 0.38 : 7),
          )
          if (landed && !s.paused && !s.seeking && s.state >= 3 && s.pos > goal + 0.1 && frame) {
            continued = s
            break
          }
          await wait(10)
        }
        const at = stat()
        return {
          mode,
          goal,
          v,
          frame,
          frameMs: frame ? Math.round(frame.t - sent) : null,
          commandTimes,
          sent,
          landed,
          continued,
          at,
          before,
          landedMs: landed ? Math.round(landed.t - sent) : null,
          advancementMs: continued ? Math.round(continued.t - sent) : null,
        }
      }, mode)
      result.requestCountAtAdvance = log.length - first
      result.bytesAtAdvance = bytes - initialBytes
      await p.waitForTimeout(1800)
      const end = await p.evaluate(
        (before) => ({
          final: stat(),
          writes: globalThis.result.writes.slice(before.writes),
          lastFrames: framesSeen.slice(-4),
          events: globalThis.result.events.slice(before.events),
        }),
        result.before,
      )
      const stage = {
        ...result,
        ...end,
        firstAt,
        requestCount: log.length - first,
        bytes: bytes - initialBytes,
      }
      stages.push(stage)
      console.log(
        JSON.stringify({
          lap,
          mode,
          expected: stage.goal,
          final: stage.final.pos,
          writes: stage.writes.map((w) => w.target),
          clockMs: stage.advancementMs,
          frameMs: stage.frameMs,
          bytesToAdvance: stage.bytesAtAdvance,
          requestsToAdvance: stage.requestCountAtAdvance,
          requests: stage.requestCount,
          bytes: stage.bytes,
          waits: stage.events.filter((e) => e.name === 'waiting').length,
        }),
      )
    }
    const report = {
      rev,
      lap,
      attachDelay,
      startup: await p.evaluate(() => ({
        msToPlay: Math.round(result.play - result.inserted),
        msToFrame: Math.round(framesSeen.find((frame) => frame.time > 0).t - result.mount),
      })),
      latency,
      speed,
      startMs,
      setup,
      stages,
      log,
      errors,
      metrics: await p.evaluate(() => globalThis.result),
    }
    fs.writeFileSync(
      path.join(process.cwd(), 'seek-' + rev + '-' + latency + '-' + speed + '-' + lap + '.json'),
      JSON.stringify(report, null, 2),
    )
    assert.deepEqual(errors, [])
    assert(Number.isFinite(report.startup.msToPlay) && report.startup.msToFrame > 0)
    assert(log.some((entry) => entry.range))
    for (const s of stages) {
      if (rev === 'work' && s.mode === 'burst') {
        // On fast links early taps can be fully local. Only the final seek
        // may interrupt a transfer to fetch an unbuffered target.
        const cold = s.writes.filter((w) => !w.ranges.some(([a, b]) => w.target >= a && w.target <= b))
        assert(cold.length <= 1 && (!cold.length || cold[0] === s.writes.at(-1)))
        assert(s.writes.length > 0)
      }
      assert(s.continued, s.mode + ' does not continue')
      assert(
        s.frame &&
          s.lastFrames.at(-1).count > s.frame.count + 4 &&
          s.final.pos > s.continued.pos + 0.6 &&
          !s.final.paused &&
          !s.final.seeking,
        s.mode + ' no avanza normalmente',
      )
      assert(Math.abs(s.landed.pos - s.goal) < 0.4, s.mode + ' target lost')
    }
  } catch (e) {
    console.error({
      error: String(e),
      errors,
      log,
      info: await p
        .evaluate(() => ({
          mode: document.querySelector('.np-player')?.dataset.mode,
          result,
          at: globalThis.stat?.(),
        }))
        .catch(() => null),
    })
    throw e
  } finally {
    await p.close()
  }
}
;(async () => {
  let b
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    b = await webkit.launch({ headless: true, executablePath: process.env.NEKO_WEBKIT || undefined })
    console.log(JSON.stringify({ rev, webkit: b.version(), latency, speed, pair }))
    for (let lap = 1; lap <= laps; lap++) await run(b, lap)
  } finally {
    clearInterval(pump)
    await b?.close()
    server.closeAllConnections()
    server.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
