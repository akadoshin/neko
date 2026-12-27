import { test } from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { createRelay } from './server.mjs'

const roomA = 'a'.repeat(32)
const roomB = 'b'.repeat(32)
async function fixture(t, options = {}) {
  const { server, stop } = createRelay({ path: '/duo', ...options })
  t.after(stop)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return (id = roomA, path = '/duo', extra = {}) => {
    const ws = new WebSocket('ws://127.0.0.1:' + server.address().port + path, {
      headers: id ? { 'X-Neko-Room': id } : {}, handshakeTimeout: 2000, ...extra
    })
    ws.on('error', () => {})
    return ws
  }
}
async function rejection(ws, code) {
  await assert.rejects(once(ws, 'open'), { message: 'Unexpected server response: ' + code })
}
async function expectText(ws, text) {
  const [payload, binary] = await once(ws, 'message')
  assert.equal(binary, false)
  assert.equal(payload.toString(), text)
}
async function join(open, id = roomA) {
  const a = open(id)
  await expectText(a, 'waiting')
  const ready = expectText(a, 'paired')
  const b = open(id)
  await Promise.all([ready, expectText(b, 'paired')])
  return [a, b]
}

test('Accepts only the exact path, no query, no Origin, and a valid ID', { timeout: 3000 }, async t => {
  const open = await fixture(t)
  for (const args of [[null], ['zz'], [roomA.toUpperCase()], [roomA, '/'], [roomA, '/duo?x=1'],
    [roomA, '/duo', { origin: 'https://example.org' }]]) {
    await rejection(open(...args), 400)
  }
  assert.throws(() => createRelay({ path: '/a/../duo' }))
})

test('Enforces room capacity and two participants per room without affecting the current session', { timeout: 3000 }, async t => {
  const open = await fixture(t, { maxRooms: 1 })
  const [a, b] = await join(open)
  await rejection(open(), 409)
  await rejection(open(roomB), 503)
  const packet = Buffer.alloc(12 * 1024, 0xcf)
  const received = once(b, 'message')
  a.send(packet)
  assert.deepEqual(await received, [packet, true])
  const closed = once(b, 'close')
  a.terminate()
  await closed
  await join(open, roomB)
})

test('Rooms remain isolated when sending and closing', { timeout: 3000 }, async t => {
  const open = await fixture(t)
  const [a, b] = await join(open)
  const [c, d] = await join(open, roomB)
  const one = once(a, 'message'), two = once(d, 'message')
  b.send(Buffer.from('1'))
  assert.deepEqual(await one, [Buffer.from('1'), true])
  const closed = once(a, 'close')
  b.close()
  await closed
  c.send(Buffer.from('2'))
  assert.deepEqual(await two, [Buffer.from('2'), true])
})

test('A client alone in a room cannot send data', { timeout: 3000 }, async t => {
  const open = await fixture(t)
  const ws = open()
  await expectText(ws, 'waiting')
  const closed = once(ws, 'close')
  ws.send(Buffer.from([1]))
  assert.equal((await closed)[0], 1008)
})

for (const [reason, packet, count] of [
  ['spoofed control text', 'paired', 1], ['an empty message', Buffer.alloc(0), 1],
  ['an oversized message', Buffer.alloc(12 * 1024 + 1), 1], ['too many messages', Buffer.from([1]), 64],
  ['too many bytes', Buffer.alloc(12 * 1024), 16]
]) {
  test('Closes both ends on ' + reason, { timeout: 3000 }, async t => {
    const [a, b] = await join(await fixture(t))
    const closed = Promise.all([once(a, 'close'), once(b, 'close')])
    for (let i = 0; i < count; ++i) a.send(packet)
    const [, [peerCode]] = await closed
    assert.equal(peerCode, 1008)
  })
}

test('Waiting and connected rooms expire and release resources', { timeout: 3000 }, async t => {
  const open = await fixture(t, { maxRooms: 1, wait: 150, life: 150 })
  const first = open()
  await expectText(first, 'waiting')
  assert.equal((await once(first, 'close'))[0], 1001)
  const [a, b] = await join(open, roomB)
  const closed = await Promise.all([once(a, 'close'), once(b, 'close')])
  assert.deepEqual(closed.map(([code]) => code), [1001, 1001])
})

test('Detects a client that fails to answer a heartbeat', { timeout: 3000 }, async t => {
  const open = await fixture(t, { heartbeat: 60 })
  const ws = open(roomA, '/duo', { autoPong: false })
  await expectText(ws, 'waiting')
  assert.equal((await once(ws, 'close'))[0], 1001)
})
