# Trusted device checks

Run a local Worker with `npm run api:dev --prefix Deploy -- --port 8753`. In a second terminal, run these checks from the repository root.

```sh
Tests/Pairing/run.sh
Tests/Pairing/run.sh --expiry
node --test Deploy/tests/pair.test.mjs
```

The expiry check waits just over five minutes to exercise the real deadline. For another port, set `NEKO_ACCOUNT_TEST_PORT` for Swift and `NEKO_TEST_API=http://127.0.0.1:PORT` for the Node test. Repeated runs within the same minute can exhaust the pairing or account creation quotas.

The Swift test creates temporary macOS Keychain services and isolated preferences for three installations. It exercises the app's native exchange, matching digits, refusal, cancellation, revocation, explicit profile selection, library decryption, legacy migration and opt-in imports. The Worker test checks endpoint authorization, strict payload shape, commitment ordering and concurrent one-time consumption.

## Trust boundary

Only approve a device you control after comparing the six digits on both screens. A selected profile determines the initial local library. Anyone who controls the linked device may gain access to the **whole account**, including the ability to import other profiles.

The eight-character code locates a five-minute exchange. Each participant has its own random high-entropy polling capability. The trusted device also authenticates to the account service. The relay stores commitments, public keys and a sealed envelope. It receives no plaintext recovery key or verification digits. The native endpoints use ephemeral Curve25519 key agreement and separate CryptoKit HKDF contexts for comparison and AES-GCM wrapping. Once the approved envelope has been fetched, the server retains only a replay tombstone until expiration. A connection loss after that fetch may require a new pairing.

The checks use local QA accounts. They do not log pairing values or access personal accounts.

## Two-window flow

Run `node Tests/Pairing/UI.cjs` with Playwright WebKit on macOS while the local Worker is running. Set `NEKO_PLAYWRIGHT` and `NEKO_WEBKIT` to use an alternate module and executable. `NEKO_CAPTURE` optionally names a private directory for screenshots of test codes. The test drives the app's browser controls in English and Spanish, sends their requests to isolated Swift account instances over a test pipe, and checks QR decoding, comparison, library transfer, the local profile picker and opt-in import of a single additional profile. No camera or physical device is required.
