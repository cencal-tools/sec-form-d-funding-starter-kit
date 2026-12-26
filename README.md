# SEC Form D Funding Signals Starter Kit

Python and Node.js quickstarts, a daily schedule, webhook alerts, an MCP setup, and n8n + Clay blueprints for the Apify Actor **[SEC Form D Funding Monitor](https://apify.com/cencal-tools/sec-form-d-funding-signal-monitor)** (`cencal-tools/sec-form-d-funding-signal-monitor`).

Walkthrough of the EDGAR daily index, `primary_doc.xml`, and amendment deltas: [Parse Daily SEC EDGAR Form D and Form D/A Startup Funding Filings](https://cencaltools.hashnode.dev/parse-daily-sec-edgar-form-d-and-form-d-a-startup-funding-filings-and-amendment-deltas-without-the-403-404-traps)

The Actor reads official SEC EDGAR Form D and D/A filings and returns **funding signals**:

- `new_raise`: a new Form D by an operating company (pooled funds and SPVs excluded by default)
- `amendment_increase`: a Form D/A where amount sold or offering size went up versus the linked prior filing
- first-time raisers flagged with `isFirstTimeRaiser`

Each record includes `issuerName`, `issuerCik`, address and `phone`, `industryGroup`, `totalOfferingAmount`, `totalAmountSold`, `amountSoldDelta`, `offeringAmountDelta`, `investorCount`, `relatedPersons` (executives, directors, promoters), `signalScore` (0-100), `signalReasons`, and `filingIndexUrl`.

## Pricing (pay per event)

| Event | Price | Charged for |
| --- | --- | --- |
| `funding-signal` | $0.025 ($25 / 1,000) | One emitted `new_raise` or `amendment_increase` signal |
| `filing-parsed` | $0.006 ($6 / 1,000) | One parsed filing returned in `all_filings` mode, or an `amendment_other` record |

Filtered-out filings, already-seen filings, baseline and error records are not charged. Apify platform usage (compute) is billed separately by Apify. Use `maxTotalChargeUsd` to cap a run.

Example: the real Dec 23, 2026 run in [`sample-output/dec-23-sample.json`](sample-output/dec-23-sample.json) parsed all 285 unique Form D/D/A filings of that day and emitted 111 funding signals (95 `new_raise`, 16 `amendment_increase`), which is 111 x $0.025 = **$2.775** in signal events.

## Python quickstart

```bash
cd python
pip install -r requirements.txt
export APIFY_TOKEN=your_apify_api_token
python quickstart.py              # monitor mode: only filings not delivered by earlier runs
python quickstart.py 2026-12-23   # backfill one filing day
```

Prints the top signals and writes `funding_signals.csv`.

## Node.js quickstart

```bash
cd node
npm install
export APIFY_TOKEN=your_apify_api_token
node quickstart.mjs
node quickstart.mjs 2026-12-23
```

## Daily schedule (Apify Schedule)

Create a schedule with `POST https://api.apify.com/v2/schedules` (or Console > Schedules). 07:00 UTC Tuesday-Saturday runs after EDGAR has published the previous trading day's daily index:

```json
{
  "name": "daily-form-d-funding-signals",
  "cronExpression": "0 7 * * 2-6",
  "timezone": "UTC",
  "isEnabled": true,
  "actions": [
    {
      "type": "RUN_ACTOR",
      "actorId": "cencal-tools/sec-form-d-funding-signal-monitor",
      "runInput": {
        "body": "{\"mode\": \"monitor\", \"monitorName\": \"daily-funding-signals\", \"outputMode\": \"signals\", \"excludePooledFunds\": true}",
        "contentType": "application/json; charset=utf-8"
      },
      "runOptions": { "memoryMbytes": 512 }
    }
  ]
}
```

`monitor` mode is stateful: each filing is delivered once, so a daily schedule never pays twice for the same filing. Use a distinct `monitorName` per independent schedule.

## Webhook alerts

Set `webhookUrl` in the input. The Actor POSTs JSON only when at least one new signal is emitted (and `dryRun` is false):

```json
{
  "actor": "cencal-tools/sec-form-d-funding-signal-monitor",
  "runId": "...",
  "monitorName": "daily-funding-signals",
  "generatedAt": "2026-12-24T07:00:12.000Z",
  "counts": { "new_raise": 95, "amendment_increase": 16 },
  "datasetUrl": "https://api.apify.com/v2/datasets/<datasetId>/items",
  "topSignals": [
    { "accessionNumber": "...", "issuerName": "...", "recordType": "new_raise", "totalAmountSold": 0, "amountSoldDelta": null, "signalScore": 95 }
  ]
}
```

- **Custom endpoint:** use its URL directly as `webhookUrl`.
- **Slack / Discord:** incoming webhooks expect their own message format (`{"text": "..."}` for Slack, `{"content": "..."}` for Discord), so point `webhookUrl` at a small relay (for example the n8n workflow below, or an Apify webhook to your automation tool) that reformats the payload.

You can also attach an Apify platform webhook (`ACTOR.RUN.SUCCEEDED`) to the schedule to fetch `datasetUrl` after each run.

## MCP (Claude Desktop, Cursor, other MCP clients)

Scope the Apify MCP server to this Actor so the agent gets it as a dedicated tool (`cencal-tools--sec-form-d-funding-signal-monitor`):

```json
{
  "mcpServers": {
    "apify-form-d": {
      "url": "https://mcp.apify.com?tools=cencal-tools/sec-form-d-funding-signal-monitor",
      "headers": { "Authorization": "Bearer <APIFY_TOKEN>" }
    }
  }
}
```

Clients with OAuth support can omit the header and sign in to Apify on first connection. Example prompt: *"Show operating companies that reported new Form D funding yesterday, sorted by signalScore."* Cost: $0.025 per returned funding signal.

## Automation blueprints

- [`blueprints/n8n-workflow.json`](blueprints/n8n-workflow.json): n8n workflow. Import via n8n > Workflows > Import from file. Daily schedule > HTTP Request to Apify `run-sync-get-dataset-items` > keep signal records > keep `signalScore >= 70` > build message > POST to Slack/Discord/webhook. Add a Header Auth credential (`Authorization: Bearer <APIFY_TOKEN>`) on the Apify node and replace the notify URL.
- [`blueprints/clay-blueprint.json`](blueprints/clay-blueprint.json): Clay HTTP API enrichment and webhook-ingestion recipe with exact endpoints, headers and bodies. Clay has no public JSON import format for HTTP API columns, so copy the fields into a Clay HTTP API column.

## Sample output

[`sample-output/dec-23-sample.json`](sample-output/dec-23-sample.json) contains real, unmodified dataset items from a local run over SEC EDGAR filing date 2026-12-23, plus the run input and `RUN_SUMMARY`.

## License

MIT. See [LICENSE](LICENSE). Data comes from public SEC EDGAR filings.
