# UndoWeb

[Try UndoWeb](https://undoweb.mitansh-09.workers.dev/) · [Agent manifest](https://undoweb.mitansh-09.workers.dev/agent-manifest.json) · [Network](https://undoweb.mitansh-09.workers.dev/undoweb.network.json)

The public trip assistant uses Llama 3.1 8B Instruct Fast through Cloudflare Workers AI. Try **Simulate a failure**, then ask **What happened to my hotel, shuttle and event?** The shared demo allows 100 inference calls per UTC day, subject to Cloudflare availability. The public assistant uses Llama for conversational intent, general replies and optional partner handoffs. Booking facts, totals and action arguments come from the browser's current recovery plan. If inference is unavailable, the dashboard and rule-based trip guidance still work. The booking controls work independently. All reservations are fictional.

A browser-native recovery console and SDK for simulated transactions across independent agentic websites.

## Try a recovery conversation

1. Ask “Simulate a failure” and approve the simulated bookings.
2. Ask “What happened?” and “How can I recover it?” The shuttle is unresolved, so cancellation and replacement are blocked.
3. Say “Check booking status” to verify the original request. Ask “How much?” to compare the $276 release with the $324 gallery trip.
4. Say “Cancel all” and decline the confirmation. The original bookings remain. Then say “Switch to the gallery” and approve the alternative.
5. Ask “What’s confirmed?” or “How do I download a receipt?”

Only explicit supported commands initiate changes. A bare “yes” does not approve a proposal. Selective cancellation is unsupported. The public Worker reads the transaction once per trip question or command and allows at most one subsequent operation using that snapshot. Local bring-your-own-key models use the browser runtime directly and do not use this Worker policy.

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
- Local model-powered agents use your own model key, entered in the browser runtime settings. The default router is Mozilla Otari. No model key is needed for the deterministic recovery console.
- Service actions are real demo state changes. The mixed scenario deliberately returns a gateway timeout for the transport request *after* persistence and rejects event availability. Status reconciliation checks the provider before cancellation.
- Stable UUID request IDs prevent duplicate reservation effects. Cancellation is idempotent. Recovery is version-bound and user-approved; a failed cancellation response is treated as unknown.
- Exported receipts include a SHA-256 checksum. The checksum detects accidental edits, and anyone can recompute it. It is not a cryptographic signature or proof of provider identity.
- The demo does not connect to real booking/payment services or promise atomic multi-provider commits.

## Public deployment

The four HTTPS Workers use separate SQLite-backed Durable Objects. The main Worker accesses inference through the AI binding. No model credential is shipped to the browser. The provider sites support optional visitor keys. The build generates deployment-specific manifests and bundles in the ignored .cloud directory.

To reproduce on your own Cloudflare account, authenticate Wrangler, set WORKERS_DOMAIN to your workers.dev subdomain, then run these commands from the repository root.

```sh
node deploy.mjs
npx wrangler@4.177.0 deploy -c .cloud/hotel.json
npx wrangler@4.177.0 deploy -c .cloud/transport.json
npx wrangler@4.177.0 deploy -c .cloud/event.json
npx wrangler@4.177.0 deploy -c .cloud/main.json
```

Run the organizer's check from [Cognizant’s agentic-web repository](https://github.com/cognizant-ai-labs/agentic-web).

```sh
node conformance/check_site.mjs https://undoweb.mitansh-09.workers.dev/
```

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
