#!/usr/bin/env node
// Quickstart: pull daily SEC Form D funding signals from
// cencal-tools/sec-form-d-funding-signal-monitor on Apify.
//
//   npm install
//   export APIFY_TOKEN=your_apify_api_token
//   node quickstart.mjs                 # daily monitor: new filings since the last run
//   node quickstart.mjs 2026-12-23      # backfill one filing day
//
// PPE cost: $0.025 per funding signal, $0.006 per filing in all_filings mode.
import { writeFileSync } from 'node:fs';
import { ApifyClient } from 'apify-client';

const ACTOR_ID = 'cencal-tools/sec-form-d-funding-signal-monitor';

const token = process.env.APIFY_TOKEN;
if (!token) {
    console.error('Set APIFY_TOKEN to your Apify API token (Console > Settings > API & Integrations).');
    process.exit(1);
}

const [from, to] = process.argv.slice(2);
const input = from
    ? { mode: 'backfill', dateFrom: from, dateTo: to ?? from, outputMode: 'signals', excludePooledFunds: true }
    : { mode: 'monitor', monitorName: 'node-quickstart', outputMode: 'signals' };

const client = new ApifyClient({ token });
const run = await client.actor(ACTOR_ID).call(input, { memory: 512, maxTotalChargeUsd: 1.0 });
if (run.status !== 'SUCCEEDED') {
    console.error(`Run did not succeed: ${run.status}`);
    process.exit(1);
}

const { items } = await client.dataset(run.defaultDatasetId).listItems();
const signals = items
    .filter((i) => i.recordType === 'new_raise' || i.recordType === 'amendment_increase')
    .sort((a, b) => (b.signalScore ?? 0) - (a.signalScore ?? 0));

console.log(`Run ${run.id}: ${signals.length} funding signals`);
for (const s of signals.slice(0, 20)) {
    const sold = s.totalAmountSold != null ? `$${s.totalAmountSold.toLocaleString('en-US')}` : 'n/a';
    const delta = s.amountSoldDelta ? ` delta=+$${s.amountSoldDelta.toLocaleString('en-US')}` : '';
    console.log(
        `  [${String(s.signalScore).padStart(3)}] ${s.recordType.padEnd(18)} ${s.issuerName} ` +
            `(${s.stateOrCountry}, ${s.industryGroup}) sold=${sold}${delta}${s.isFirstTimeRaiser ? ' FIRST-TIME' : ''}`,
    );
}

const columns = [
    'recordType', 'filingDate', 'issuerName', 'issuerCik', 'city', 'stateOrCountry',
    'industryGroup', 'totalOfferingAmount', 'totalAmountSold', 'amountSoldDelta',
    'investorCount', 'isFirstTimeRaiser', 'signalScore', 'phone', 'filingIndexUrl',
];
const esc = (v) => {
    if (v == null) return '';
    const s = Array.isArray(v) || typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = [columns.join(','), ...signals.map((s) => columns.map((c) => esc(s[c])).join(','))].join('\n');
writeFileSync('funding_signals.csv', csv + '\n');
console.log(`Wrote ${signals.length} rows to funding_signals.csv`);

const summary = await client.keyValueStore(run.defaultKeyValueStoreId).getRecord('RUN_SUMMARY');
if (summary) console.log('RUN_SUMMARY charges:', summary.value.charges);
