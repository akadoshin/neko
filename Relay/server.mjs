import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { performance } from 'node:perf_hooks'
import { WebSocket, WebSocketServer } from 'ws'

const frame = 12 * 1024
const bucket = (capacity, perSecond) => {
  let available = capacity, last = performance.now()
  return cost => {
    const now = performance.now()
    available = Math.min(capacity, available + (now - last) * perSecond / 1000)
    last = now
    if (available < cost) return false
    available -= cost
    return true
  }
}

export function createRelay({ path = '/', maxRooms = 64, wait = 600_000, life = 28_800_000, heartbeat = 25_000 } = {}) {
  if (!/^\/[a-zA-Z0-9._~/-]*$/.test(path) || path.includes('//') || path.split('/').some(p => p === '.' || p === '..')) {
    throw Error('Ruta del relevo inválida')
  }
  const rooms = new Map()
  const upgrades = bucket(60, 15)
  const live = new WebSocketServer({
    noServer: true, clientTracking: false, perMessageDeflate: false, maxPayload: frame,
    maxFragments: 32, maxBufferedChunks: 128
  })
  const server = createServer({ headersTimeout: 6000, requestTimeout: 8000, maxHeaderSize: 8192 }, (_request, response) => {
    response.writeHead(404, { Connection: 'close' }).end()
  })
  server.maxConnections = 2 * maxRooms + 32
  server.setTimeout(10_000)
  server.on('clientError', (_, socket) => socket.destroy())

  function end(room, code = 1000) {
    if (rooms.get(room.id) !== room) return
    rooms.delete(room.id)
    clearTimeout(room.timeout)
    for (const ws of room.clients) {
      if (ws.readyState === WebSocket.OPEN) ws.close(code)
      if (ws.readyState !== WebSocket.CLOSED) setTimeout(() => ws.terminate(), 1000).unref()
    }
  }

  const ticking = setInterval(() => {
    for (const room of rooms.values()) {
      if (room.clients.some(ws => !ws.alive)) { end(room, 1001); continue }
      for (const ws of room.clients) {
        ws.alive = false
        ws.ping()
      }
    }
  }, heartbeat)
  ticking.unref()

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => socket.destroy())
    const deny = status => socket.end('HTTP/1.1 ' + status + ' Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
    if (!upgrades(1)) return deny(429)
    const id = request.headers['x-neko-room']
    if (request.method !== 'GET' || request.url !== path || request.headers.origin ||
        request.headers['sec-websocket-protocol'] || typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id)) return deny(400)
    const previous = rooms.get(id)
    if (previous && (previous.clients.length !== 1 || previous.clients[0].readyState !== WebSocket.OPEN)) return deny(409)
    if (!previous && rooms.size >= maxRooms) return deny(503)
    live.handleUpgrade(request, socket, head, ws => {
      const room = previous || { id, clients: [] }
      const events = bucket(48, 16), bytes = bucket(96 * 1024, 32 * 1024)
      const index = room.clients.length
      room.clients.push(ws)
      rooms.set(id, room)
      ws.alive = true
      ws.on('pong', () => { if (!events(1)) end(room, 1008); else ws.alive = true })
      ws.on('ping', () => { if (!events(1)) end(room, 1008) })
      ws.on('close', () => end(room))
      ws.on('error', () => end(room, 1008))
      ws.on('message', (payload, binary) => {
        if (rooms.get(id) !== room) return
        const peer = room.clients[1 - index]
        if (!binary || !payload.length || !peer || peer.readyState !== WebSocket.OPEN ||
            !events(1) || !bytes(payload.length) || peer.bufferedAmount > frame * 8) {
          end(room, 1008)
          return
        }
        peer.send(payload, { binary: true, compress: false }, error => { if (error) end(room, 1011) })
      })
      clearTimeout(room.timeout)
      room.timeout = setTimeout(() => end(room, 1001), previous ? life : wait).unref()
      if (previous) {
        for (const client of room.clients) client.send('paired')
      } else ws.send('waiting')
    })
  })

  function stop() {
    clearInterval(ticking)
    for (const room of rooms.values()) end(room, 1001)
    server.close()
    live.close()
  }
  return { server, stop }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Puerto inválido')
  const relay = createRelay({ path:process.env.NEKO_PATH ?? '/' })
  relay.server.listen(port, '127.0.0.1', () => {
    console.log('Neko Duo · 127.0.0.1:' + relay.server.address().port)
  })
  process.once('SIGTERM',relay.stop)
  process.once('SIGINT',relay.stop)
}
