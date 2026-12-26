# Dellivery NDR Rescue

[Open the working sandbox](https://dellivery-ndr-rescue-delta.vercel.app) · [Architecture](ARCHITECTURE.md) · [Discovery](docs/discovery.md) · [Build checks](https://github.com/Crusherbolt365/dellivery-ndr-rescue/actions)

A failed delivery opens a multilingual chat. A customer can confirm a slot, repair an address, request a payment link or return the order. The desk can inspect the evidence and take over. All accepted changes go to the hosted Dellivery TMS sandbox.

## Try it in two minutes

**Test login** — none. The public sandbox is shared. Enter fictional details only. It contains 2,000 seed shipments plus simulator cases. Some customer replies were simulated against real sandbox endpoints to illustrate the workflow. Metrics include those cases and the unanswered backlog.

1. Choose **New case**, **Unreachable**, **Hinglish**. Type “kal shaam ko bhej do”. If tomorrow is Sunday, choose “parso shaam”. Check the exact date and change the slot with “subah” before replying “haan”.
2. Use the back arrow. Inspect the shipment timeline and receipt. In another case, choose **Take over**, open **Customer chat**, and send a message. Return to the desk to reply manually or resume automation.
3. For an address case, try “Flat 41, Park Road, near City Mall, PIN 56003”, then “560038”. For a COD case request a UPI link. STOP suppresses further replies after one acknowledgement.
4. Use **Analytics** for cost assumptions and outcomes. A successful TMS change is an operational proxy. Only a subsequent delivery scan can establish recovery.

## Feature status

| Area | Working in this build |
|---|---|
| M1 | [Discovery note](docs/discovery.md) and pilot scorecard |
| M2 | Full paginated import, scheduled incremental polling, rolling quota, backoff and stable write keys |
| M3 | English, Hinglish, Hindi and Tamil, reason-specific outreach, slot and address collection, correction, confirmation, payment link, returns, reminder then handoff |
| M4 | Persisted commands, TMS updates and chronological case events |
| M5 | Live polling inbox, filters, takeover, replies, resume, metrics and activity log |
| M6 | Local inference, no LLM prompts, no request-body logs, contact digests, opt-out, restricted copy |
| G1 | Replay of all 300 supplied examples, structured outcome checks and configurable outbound cost |
| G2 | Code-level brand policy in `server/language.ts` with tone, allowed actions and languages. Two brand tone examples use the same default permissions. |
| Bonus | Live pincode serviceability and native Hindi and Tamil scripts. Outbound voice is outside this build. |

## Rehearse without credentials

Use Node 22.20+ and npm. After dependency installation the following preview runs entirely on localhost. It loads the built UI and the real API handler with seven fictional cases, ephemeral encrypted storage and an in-process TMS simulator. No Vercel account, camera, microphone or API key is needed.

~~~sh
npm ci
npm test
npm run build
npm run preview:offline -- --verify
npm run preview:offline
~~~

Open [the local desk](http://127.0.0.1:4178). Select **New case** and try a delivery correction. The mock serves only PIN 560038. Restart to reset. Rebuild after editing the interface. The verifier exercises assets, desk state, a confirmed address change, both evaluation hooks and STOP over loopback. This is separate from the live sandbox smoke test.

For the code walkthrough, trace a turn through [receive](server/agent.ts), [turn and flush](server/service.ts), [the TMS client](server/tms.ts) and [the desk projection](server/projection.ts). Explain how a stopped contact stays suppressed even when an earlier write is uncertain. Inspect [the acceptance cases](tests/acceptance.test.mjs) for the concrete failure scenarios.

## Run locally

Use Node 22.20+ and npm. Copy `.env.example` to `.env.local`. Generate independent STATE_SECRET and CRON_SECRET values using the command in the example. Keep the state secret stable. Obtain a new sandbox key with the command below and put its api_key in TMS_API_KEY.

```sh
curl -X POST https://d2fx6o52qv8n2b.cloudfront.net/v1/sandbox/tenants -H "Content-Type: application/json" -d '{"name":"rescue-local"}'
npm ci
npm run sync
npm run dev
```

Open [localhost](http://127.0.0.1:5173). Initial sync walks every open page and takes at least one quota window. Leave BLOB_READ_WRITE_TOKEN empty for encrypted single-process local storage. Set LOCAL_WORKER=true to check reminders and poll while the dev server runs. Use a fresh local state directory for another tenant. Optional `node --env-file=.env.local --import tsx scripts/demo.ts --simulate` sends synthetic replies and **modifies** the configured sandbox.

## Evaluation contract

Set ENABLE_EVAL=true. Both routes are enabled on the live deployment. Eval workspaces are isolated from the demo desk and keyed by a digest of the supplied sandbox key. Use an open AWB from that tenant.

```http
POST /api/eval/conversations
Content-Type: application/json

{"awb":"<awb>","tms_api_key":"<key>"}
```

Returns `{"conversation_id":"...","messages":[{"text":"..."}]}`.

```http
POST /api/eval/conversations/{id}/messages
Content-Type: application/json

{"text":"Tomorrow evening"}
```

Returns `{"messages":[{"text":"..."}]}` after acting. Confirm with a second message. Repeated delivery of an existing confirmation cannot create a second booking. Once stopped, the messages list is empty. An unacknowledged command remains pending and is eligible for recovery.

## Verification

```sh
npm test
npm run build
npm run eval
npx tsx scripts/smoke.ts https://dellivery-ndr-rescue-delta.vercel.app
```

For `npm run eval`, extract [the pilot pack](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797841775583-dellivery_pack_v1.1.zip) under ignored `pilot/` or pass a JSONL path after `--`. The pack is intentionally excluded from git. CI runs the standalone tests and build. The smoke script creates a new sandbox tenant and performs live writes. Only run it against a trusted deployment.

The suite includes 17 original tests and 16 added acceptance tests. CI also runs the offline verifier. The offline harness matched 300/300 supplied outcomes, including structured fields, on a fixed Monday with simulated pincode checks and acknowledgements. These examples were inspected during development, so this is a regression result. The 183 positive fixes and 820 outbound messages imply ₹2.24 per proxy at an assumed ₹0.50/message. Hidden accuracy, real delivery lift and production unit cost are unknown.

## Deploy and operate

Deploy the Vite build and Node function to Vercel. Connect a **private** Blob store and set production variables from the example, with LOCAL_WORKER=false. Initialize the same store using `npm run sync` with the same key, secret and store token. Set the matching CRON_SECRET in GitHub Actions, update the deployment URL in `.github/workflows/worker.yml` for a fork, and trigger **Reconcile sandbox** once. The authenticated worker runs on a best-effort 20-minute schedule independently of the browser. Check workflow failures and the last sync time. The manual Sync TMS control polls one rolling page and the latest page.

For a new production rollout, replace public access with staff identity and signed customer sessions, move to a transactional queue and database, add tenant retention and erasure, and reconcile final scans. Never connect the public simulator to real customers. See [failure modes and trade-offs](ARCHITECTURE.md).

## AI usage log

- Codex assisted with reading the supplied brief, planning the ontology and state transitions, implementing the TypeScript service and React UI, writing and running tests, investigating live sandbox responses, deploying and drafting documentation.
- Codex also added synthetic regression checks, the local simulator and fixes for ambiguous replies, opt-out priority and desk review.
- The running agent combines local character-trigram nearest-neighbour intent matching with high-precision multilingual rules, typed proposal validation and reviewed response templates. It requires no hosted model or inference key. Redaction and constrained outputs reduce risk. Unfamiliar phrasing and cross-city address changes still need human review.
- The design process consulted the [21st.dev support inbox reference](https://21st.dev/@infiniterraetincelle/components/support-inbox). Interface code was written for this project using Lucide icons and locally served Inter and Plus Jakarta Sans fonts.

