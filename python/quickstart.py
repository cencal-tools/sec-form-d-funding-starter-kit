#!/usr/bin/env python3
"""Quickstart: pull daily SEC Form D funding signals from
cencal-tools/sec-form-d-funding-signal-monitor on Apify.

    pip install -r requirements.txt
    export APIFY_TOKEN=your_apify_api_token
    python quickstart.py                 # daily monitor: new filings since the last run
    python quickstart.py 2026-12-23      # backfill one filing day

PPE cost: $0.025 per funding signal, $0.006 per filing in all_filings mode.
"""
import csv
import os
import sys

from apify_client import ApifyClient

ACTOR_ID = "cencal-tools/sec-form-d-funding-signal-monitor"


def main() -> None:
    token = os.environ.get("APIFY_TOKEN")
    if not token:
        sys.exit("Set APIFY_TOKEN to your Apify API token (Console > Settings > API & Integrations).")

    if len(sys.argv) > 1:
        run_input = {
            "mode": "backfill",
            "dateFrom": sys.argv[1],
            "dateTo": sys.argv[2] if len(sys.argv) > 2 else sys.argv[1],
            "outputMode": "signals",
            "excludePooledFunds": True,
        }
    else:
        run_input = {"mode": "monitor", "monitorName": "python-quickstart", "outputMode": "signals"}

    client = ApifyClient(token)
    run = client.actor(ACTOR_ID).call(
        run_input=run_input,
        memory_mbytes=512,
        max_total_charge_usd=1.00,  # hard cap on PPE charges for this run
    )
    if run is None or run.status != "SUCCEEDED":
        sys.exit(f"Run did not succeed: {getattr(run, 'status', None)}")

    items = list(client.dataset(run.default_dataset_id).iterate_items())
    signals = [i for i in items if i.get("recordType") in ("new_raise", "amendment_increase")]
    signals.sort(key=lambda i: i.get("signalScore") or 0, reverse=True)

    print(f"Run {run.id}: {len(signals)} funding signals")
    for s in signals[:20]:
        amount = s.get("totalAmountSold")
        delta = s.get("amountSoldDelta")
        print(
            f"  [{s.get('signalScore'):>3}] {s['recordType']:<18} {s.get('issuerName')} "
            f"({s.get('stateOrCountry')}, {s.get('industryGroup')}) "
            f"sold={'$' + format(amount, ',') if amount is not None else 'n/a'}"
            f"{' delta=+$' + format(delta, ',') if delta else ''}"
            f"{' FIRST-TIME' if s.get('isFirstTimeRaiser') else ''}"
        )

    columns = [
        "recordType", "filingDate", "issuerName", "issuerCik", "city", "stateOrCountry",
        "industryGroup", "totalOfferingAmount", "totalAmountSold", "amountSoldDelta",
        "investorCount", "isFirstTimeRaiser", "signalScore", "phone", "filingIndexUrl",
    ]
    with open("funding_signals.csv", "w", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(signals)
    print(f"Wrote {len(signals)} rows to funding_signals.csv")

    summary = client.key_value_store(run.default_key_value_store_id).get_record("RUN_SUMMARY")
    if summary:
        print("RUN_SUMMARY charges:", summary["value"].get("charges"))


if __name__ == "__main__":
    main()
