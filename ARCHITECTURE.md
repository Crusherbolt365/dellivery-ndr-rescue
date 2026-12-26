# Rescue architecture and build plan

Start with the desk's decision. For each failed attempt, who can change the next courier run, on what evidence, and how do we know the TMS accepted it?

## Operational ontology

|Object and identity|Relationships and facts|Permitted transitions|
|---|---|---|
|Brand|Owns shipments and a versioned code policy for tone, language and actions|Policy constrains both proposal and execution|
|Customer (tenant + keyed phone digest)|Receives outreach across shipments|Opt-out is monotonic and precedes other actions|
|Shipment (tenant + AWB)|Belongs to brand and customer, has an address, COD value and attempts|TMS owns physical state|
|NDR (tenant + NDR id)|Describes one failed attempt and opens one case|Poll repeatedly, create once|
|Conversation (opaque case id)|One NDR, ordered turns, current language, automation or desk owner|Waiting → collecting → confirming → writing → resolved. Silence → reminder → desk. Abuse → closed. STOP overrides all owners and terminal states|
|Proposal|Typed change with exact fields and supporting customer turn|Validate, read back, revise or discard on correction, execute on confirmation|
|Command (stable idempotency key)|One confirmed change for this NDR with frozen payload|Persist before network I/O, replay same key after ambiguity, record acknowledgement or escalate|
|Timeline event|Timestamped fact on a case|Append during ingestion, chat, checks, handoffs and TMS operations|

## Runtime

```mermaid
flowchart LR
  T[TMS] -->|paged open NDR poll| I[Ingest and deduplicate]
  I --> C[(Case store)]
  W[Customer chat and eval] --> O[Orchestrator]
  D[Desk] -->|takeover and replies| O
  S[Scheduled worker] -->|silent cases and recovery| O
  C <--> O
  O --> N[Local multilingual intent and entity extraction]
  N --> P[Policy and confirmation gates]
  P -->|confirmed command| C
  C --> R[Rate limited writer]
  R -->|stable key| T
  R -->|receipt| C
  C -->|live projection| D
```

1. Verify actual feed and response shapes, failure codes and pincode coverage. Keep raw fixtures and keys outside source control.
2. Build the domain model and decision engine first. A local classifier can suggest intent, but cannot authorize a write. No transcript leaves for inference. External input never selects an API host or generates arbitrary outbound copy.
3. Serialize competing case turns, checkpoint commands before dispatch, and account for every HTTP attempt per tenant. Retry only transient faults. A lost response is an unknown outcome until acknowledged.
4. Expose the same engine via the customer channel, desk and isolated evaluation hooks. Run durable reminder and recovery work separately from browser sessions.
5. Replay all labeled conversations offline, fault inject ambiguous writes and duplicate arrivals, then verify against a separate live sandbox key and exercise the deployed UI.

## Implementation and failure modes

| Component | Responsibility |
|---|---|
| `api/index.ts` | Shared Node entry point, bounded input, explicit actions, worker authorization, no request-body logging |
| `server/service.ts` | Ingest and deduplicate, sequence turns, checkpoint writes, recovery sweep, customer suppression |
| `server/agent.ts` | Reducer, ownership and state, missing fields, confirmation, silence and acknowledgements |
| `server/understand.ts` and `language.ts` | Multilingual safety and date rules, local character-trigram nearest neighbour, entity parsing, template catalog and policy |
| `server/tms.ts` | Fixed sandbox host, per-key sliding window, Retry-After, jittered exponential backoff, timeouts, pagination |
| `server/store.ts` | Encrypted compressed workspace documents with conditional writes and conflict retry |
| `server/projection.ts` | Staff read models, case events, operational proxies and cost arithmetic |
| `src/main.tsx` | React queue, customer simulator, staff controls and analytics |

### Persisted schema

```mermaid
erDiagram
    Workspace ||--o{ Case : owns
    Workspace ||--o{ SuppressedContact : blocks
    Case ||--o{ Event : records
    Case ||--o| Proposal : previews
    Case ||--o{ Command : executes
    Case {
      string id
      string ndr
      string awb
      string contactDigest
      string phase
      string lang
      number created
      number resolved
    }
    Command {
      string id
      string action
      json fields
      number created
      number attempts
      number done
      number error
    }
    Event {
      number at
      string kind
      string text
    }
```

The case holds a snapshot of shipment facts. A draft can be incomplete, whereas a proposal must be ready for read-back. The contact digest joins opt-outs across shipments in the same workspace. Eval workspaces are separate from the public pilot. The sandbox key is encrypted at rest and excluded from projections. The public desk is a shared synthetic workspace. Customer transcripts remain visible to that desk, so use only fictional details.

The state store compresses JSON, then seals it using AES-256-GCM with a random IV. A fresh read supplies the version for the next conditional write. A conflicting version triggers a reload and recomputation. Only repeatable operations, such as a PIN lookup, can run inside that mutation. The process-local file fallback is for a single local server. A stable STATE_SECRET and the private Blob token are necessary to recover hosted state.

### A lost write response

1. Read the last confirmed proposal. Revalidate the date against IST and check brand permissions. The allowed calendar is today through day +3 with Sunday excluded.
2. Persist an immutable command before network I/O. The idempotency key binds case ID, NDR, action and exact payload. Repeated confirmations and recovery share the same command.
3. Send the write with the key. The rolling quota includes retries. Each call has a ten-second timeout and up to six attempts for network failures, 408, 429 or 5xx. A retry respects Retry-After and adds jitter.
4. On acknowledgement, append a receipt, change the projection and send the success text. On a definitive rejection, transfer to the desk. For prolonged uncertainty the worker replays the original command. After four exhausted rounds, require desk verification. STOP stays suppressed even if its remote receipt is missing.
5. The TMS supplies the deduplication boundary. A case-store commit and a remote HTTP write cannot be one database transaction. Provider key retention must exceed the retry horizon.

### Capacity and trade-offs

- The full import follows next_page until null. At 50 rows per page, 2,000 cases take at least 40 requests before retries. A 30/min quota requires a second window. Incremental scans poll one rotating page plus the current tail because fresh sandbox events append. Bursts over one page and delayed schedules can miss the 30-minute target. Pair signed webhooks with a durable cursor and reconciliation before scale-up.
- The GitHub worker runs every 20 minutes on a best-effort basis. It checks silent cases after 30 minutes and escalates an hour after the actual reminder. The dashboard refreshes while visible. The worker survives closed browser tabs.
- One encrypted tenant document makes atomic contact suppression straightforward. Rewriting the pilot document on every change adds latency and contention. At fleet scale use Postgres with unique tenant/NDR and command keys, row versions, indexed due times, an outbox and bounded workers. A production desk also needs named ownership and escalation SLAs.
- Local inference supports a constrained vocabulary and can miss slang, ambiguous day references or unusual addresses. Only confirm exact changes. The existing shipment city is retained. Serviceability proves coverage of a PIN, not a complete address match. Production needs address normalization and city validation.
- TMS payment mode becomes PREPAID_PENDING after link issuance. An address change or a link can leave the TMS in NDR. Resolution here measures accepted interventions. The timeline records case events and TMS responses to this service. It does not reconstruct unrelated downstream scans.

## Consent and uncertain writes

When a customer opts out, the command selector stops replaying unrelated pending changes for that contact. A write that was already in flight may still have succeeded. Keep the original evidence for dispatch, never send a second booking to compensate and never resume automatic outreach on a stopped case. Count accepted fixes and opt-out receipts independently.

After an ambiguous write exhausts four rounds, the desk sees a verification warning. Both the API and UI block closing or resuming the case. Verify the timeline and current shipment with the TMS owner. There is no automatic unlock or rollback in this pilot. Queue summaries use activity labels instead of raw message excerpts. Staff detail still includes chat content, so use fictional data only.

## Pilot boundaries

A confirmed re-attempt, payment switch or address fix is a rescue proxy. Only later delivery scans establish actual recovery. Keep unacknowledged changes out of the numerator. The pilot uses polling because the kickoff identifies webhook loss. Production should add signed webhook acceleration, staff SSO and role audit, encrypted retention expiry, a contracted channel provider and actual delivered/RTO reconciliation before onboarding real customers.

