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

## Pilot boundaries

A confirmed re-attempt, payment switch or address fix is a rescue proxy. Only later delivery scans establish actual recovery. Keep unacknowledged changes out of the numerator. The pilot uses polling because the kickoff identifies webhook loss. Production should add signed webhook acceleration, staff SSO and role audit, encrypted retention expiry, a contracted channel provider and actual delivered/RTO reconciliation before onboarding real customers.

