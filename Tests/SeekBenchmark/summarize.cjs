const fs = require('node:fs')
const assert = require('node:assert/strict')
const laps = +process.argv[2] || 3
const latency = Number(process.env.DELAY || 115),
  speed = Number(process.env.SPEED || 360000)
function median(arr) {
  const sorted = [...arr].sort((a, b) => a - b)
  return sorted.length % 2
    ? sorted[Math.floor(sorted.length / 2)]
    : (sorted[sorted.length / 2] + sorted[sorted.length / 2 - 1]) / 2
}
function postSeekStall(stage) {
  let total = 0
  let since = null
  for (const event of stage.events) {
    if (event.t < stage.continued.t) continue
    if (event.name === 'waiting') since ??= event.t
    if (since !== null && event.name === 'playing') {
      total += event.t - since
      since = null
    }
  }
  return Math.round(total + (since === null ? 0 : stage.final.t - since))
}
const out = {}
for (const rev of [process.argv[3], 'work'].filter(Boolean)) {
  const logs = Array.from({ length: laps }, (_, i) =>
    JSON.parse(fs.readFileSync('seek-' + rev + '-' + latency + '-' + speed + '-' + (i + 1) + '.json')),
  )
  const pair = JSON.parse(fs.readFileSync('pair-' + rev + '.json'))
  out[rev] = { durationSeconds: pair.report.stat.dur }
  assert(logs.every((log) => log.attachDelay === Number(process.env.ATTACH_MS || 0)))
  for (const key of ['msToPlay', 'msToFrame']) {
    const samples = logs.map((log) => log.startup[key])
    out[rev][key] = { samples, median: median(samples) }
  }
  for (const mode of ['burst', 'slider', 'cached']) {
    const stages = logs.map((l) => l.stages.find((stage) => stage.mode === mode))
    assert(logs.every((l) => !l.errors.length && l.log.every((request) => request.range)))
    for (const s of stages) {
      assert(s.continued && s.landed && Math.abs(s.landed.pos - s.goal) < 0.4)
      assert(s.lastFrames.at(-1).count > s.frame.count + 4)
      assert(s.final.pos > s.continued.pos + 0.5 && !s.final.paused && !s.final.seeking)
    }
    const metrics = {
      currentTimeAssignments: (s) => s.writes.length,
      rangesThroughAdvance: (s) => s.requestCountAtAdvance,
      bytesThroughAdvance: (s) => s.bytesAtAdvance,
      msFirstForwardFrame: (s) => s.frameMs,
      msFirstProgress: (s) => s.advancementMs,
      msWaitingAfterProgress: postSeekStall,
      extraWaits: (s) => s.events.filter((e) => e.name === 'waiting').length,
      targetSeconds: (s) => s.goal,
      finalSeconds: (s) => s.final.pos,
      msOnScreenAfter: (s) => Math.round(1000 * (s.final.pos - s.goal)),
      cachedAtStart: (s) => +!!s.v.ranges.find(([a, b]) => a <= s.goal && b >= s.goal),
    }
    out[rev][mode] = Object.fromEntries(
      Object.entries(metrics).map(([k, func]) => [
        k,
        { samples: stages.map(func), median: median(stages.map(func)) },
      ]),
    )
  }
}

console.log(JSON.stringify(out, null, 2))
