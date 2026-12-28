# Private relay for Neko Duo

Select **Watch Together** and invite a profile directly or choose **Invite household**. Keep both apps open. For a one-off session, choose **Temporary room** and send its invitation privately. The guest selects **Temporary room → Join**. Anyone with this invitation can take the second slot. This document covers the two-person relay. [Groups and companion controls](../Backend.md#watch-together) use a different protocol.

The first matching episode starts after both devices confirm the same edition. You can cancel the countdown. Private videos require manual sharing. When a different video is playing, the guest decides whether to switch. Auto-advance requires both viewers to opt in separately.

The managed relay runs at `wss://neko-api.akadoshingames.co/v1/duo`. The household inbox uses a separate authenticated connection and stores the encrypted invitation until it is withdrawn or expires. The room itself uses the invitation key. **Other connections** offers manual pairing over the same local network or through the self-hosted relay below.

Each person plays their own video. The relay forwards binary messages between two Neko instances. The app encrypts and authenticates messages with ChaChaPoly before sending them. The private invitation contains the key and expires after ten minutes. The room identifier travels separately in the `X-Neko-Room` header. It cannot establish identity on its own.

## Install an optional self-hosted relay

Use Node.js 22 or later. Run these commands as an unprivileged user from this directory.

```sh
npm ci --ignore-scripts --no-fund --no-audit
npm test
PORT=8787 NEKO_PATH=/duo npm start
```

The process listens only on `127.0.0.1`. It defaults to port 8787 and path `/`. The path must match the client exactly, including any trailing slash. Run one instance per address so both participants reach the same in-memory room. Restarting the process closes all rooms.

## Remote access

Configure an HTTPS proxy on the same host with your own domain and a valid certificate. Place this example in the existing Nginx HTTPS `server` block.

```nginx
location = /duo {
    access_log off;
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Neko-Room $http_x_neko_room;
    proxy_read_timeout 75s;
    proxy_send_timeout 75s;
}
```

In Neko, open **Watch Together → Other connections → Custom relay** and enter an address such as `wss://couple.example.org/duo` using your actual domain. The proxy must accept WebSocket connections directly, preserve the path and avoid redirects. The client rejects credentials, query parameters and fragments in the URL. Keep the process port off the public internet.

The server prints its port on startup. Rooms live only in memory. The infrastructure operator can observe IP addresses, room IDs, timing and message sizes. Review proxy and hosting logs. Rooms work without accounts. For private use, restrict access at the proxy or through a VPN and limit connections per IP. Someone with the room ID could occupy a slot and cause the session to close.

## Self-hosted limits and verification

- Up to 64 rooms with two connections each. A third receives HTTP 409. The relay rejects browser connections with an `Origin` header.
- Participants have ten minutes to join and up to eight hours together. The server pings every 25 seconds. Either participant disconnecting closes the room.
- Uncompressed binary messages from 1 to 12,288 bytes. Each client can burst up to 48 messages and 96 KiB, replenished at 16 messages and 32 KiB per second. Exceeding limits or filling outbound queues closes the session.
- The first client receives `waiting`. Both receive `paired` when the second joins. The app then checks that both know the key.

To exercise the full transport on a Mac with Xcode tools and Node.js, run `Tests/DuoRelay/run.sh` from the repository root. The test installs dependencies in a temporary directory and uses an available loopback port. Only test builds with `CHECKS` allow `ws://127.0.0.1`.

To exercise automatic pairing with two native room clients against a local API Worker, run the commands below from the repository root. Replace the port with the one assigned by Wrangler. The playback check requires ffmpeg with libx264. It opens two isolated WebKit players and a generated local test video, then checks the timeline, controls, reactions and next episode.

```sh
NEKO_DUO_TEST_RELAY=ws://127.0.0.1:8875/v1/duo Tests/DuoRoom/run.sh
NEKO_DUO_TEST_RELAY=ws://127.0.0.1:8875/v1/duo Tests/DuoPlayback/run.sh
```
