# UndoWeb
A browser-native recovery console and SDK for simulated transactions across independent agentic websites.

## Run locally
Requires Node.js 22 or newer. No npm dependencies.

```sh
npm start
```

Open http://localhost:8080. The hotel, transport, and event agents each run on a separate origin (ports 8081, 8082, and 8083). Click **Simulate a failure**, then **Check booking status**, then **Review cancellations**. Export the evidence receipt and upload it again to verify its checksum. The successful scenario can also be cancelled with approval. After verifying a failed event, **Review gallery alternative** offers a replacement at the same simulated price.

## Architecture
- `public/recovery.js` is the dependency-free browser coordinator, also packaged in `sdk/index.js`. Demonstrated providers are synthetic.
- `server.mjs` hosts four independent origins and durable demo-provider records in `.data`. In production, deploy individual provider processes with individual persistent volumes.
- `public/agent-manifest.json`, `public/undoweb.network.json` and the official browser runtime publish a Neuro SAN-compatible site. Provider networks are in `public/peers/`.
- Actual model-powered agents use your own model key, entered in the browser runtime settings. The default router is Mozilla Otari. No model key is needed for the deterministic recovery console.
- Service actions are real demo state changes. The mixed scenario deliberately returns a gateway timeout for the transport request *after* persistence and rejects event availability. Status reconciliation checks the provider before cancellation.
- Stable UUID request IDs prevent duplicate reservation effects. Cancellation is idempotent. Recovery is version-bound and user-approved; a failed cancellation response is treated as unknown.
- Exported receipts include a SHA-256 checksum. The checksum detects accidental edits, and anyone can recompute it. It is not a cryptographic signature or proof of provider identity.
- The demo does not connect to real booking/payment services or promise atomic multi-provider commits.

## Deploy publicly
Deploy four Node.js services using this source. Each service needs its own HTTPS URL and persistent writable DATA_DIR. Set SITE_KIND to main, hotel, transport or event. Set MAIN_ORIGIN to the exact public HTTPS console origin, and PEER_ORIGINS to a JSON object with keys hotel, transport and event and their exact HTTPS origins. All four deployments must use the same URL configuration. The host sets PORT. Build using `node generate.mjs` once the origins are known, then use `npm start`. Do not include secrets in the frontend or manifests.

Example environment:

```sh
MAIN_ORIGIN=https://console.example.com
PEER_ORIGINS='{"hotel":"https://hotel.example.com","transport":"https://transport.example.com","event":"https://event.example.com"}'
SITE_KIND=main
DATA_DIR=/data
```

The generator publishes manifests, resolved networks and discovery documents using the official network builder. Verify deployment and run `node conformance/check_site.mjs https://YOUR_PUBLIC_SITE` from the official hackathon repository with a valid conformance model key. Public deployment and real-model conformance still require hosting and credentials.

## Test
```sh
npm test
```

## SDK
Import RecoveryEngine, browserStore, httpAdapter, exportReceipt and verifyReceipt from sdk/index.js. Adapters must implement create, status and cancel with a trustworthy provider-side status lookup and persistent request deduplication. Pass a custom storage adapter with load/save methods if browser localStorage is unsuitable. Each SDK operation should run in a single coordinator session, with a review of the plan before invoking recover. The SDK accepts a custom services list. The example alternate event policy and demo provider adapters assume fixed simulated pricing, full cancellation and no fees.

## License
The UndoWeb source is MIT licensed. The bundled reference runtime retains its upstream license. See RUNTIME-LICENSE and public/runtime/LICENSE.txt.

## Verify the demo independently

Expand a row in Activity and follow the provider link to look up its request. A saved receipt can also be checked in two stages. Import the JSON to compare the local checksum, then choose Compare with live providers to send each request ID to its configured provider. A prior receipt can be intact but out of date. External URLs contained in a file are never followed.

The dashboard serializes operations across tabs using Web Locks where available. The browser stores the current trip. Export before starting a new trip to keep a permanent copy. Use one server process per provider ledger. This public demonstration uses fictional data and request IDs as lookup handles. Real customer deployments would need authenticated, authorized provider endpoints and an operational data retention policy.

The local test report uses the organizer's scripted model. The sample simulation exercises the same SDK directly. Font and icon license files are in public/.
