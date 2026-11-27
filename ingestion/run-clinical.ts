// Clinical surveillance ingestion (CDC / HHS). Separate from the wastewater pipeline so a
// failure in one never blocks publishing the other.
//
//   npm run ingest:clinical                       # all clinical connectors
//   npm run ingest:clinical -- cdc_nhsn_hrd       # selected connectors (publishes the subset)

import { getConnection, query } from "./lib/duck";
import { materializeParts } from "./lib/materialize";
import { CLINICAL_CONNECTORS, CLINICAL_CONNECTOR_BY_ID } from "./clinical/connectors";
import { writeClinicalAggregates } from "./clinical/writer";

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--all");
  const ids = args.length ? args : CLINICAL_CONNECTORS.map((c) => c.id);

  const retrievedAt = new Date().toISOString().replace("T", " ").slice(0, 19);
  const conn = await getConnection();

  const selects: string[] = [];
  for (const id of ids) {
    const connector = CLINICAL_CONNECTOR_BY_ID[id];
    if (!connector) {
      console.error(`unknown clinical connector: ${id}`);
      process.exit(1);
    }
    console.log(`→ ${id}`);
    selects.push(...connector.selects(retrievedAt));
  }

  await materializeParts(conn, selects, "c");
  const [{ total }] = await query<{ total: number }>(conn, `SELECT count(*) total FROM c`);
  console.log(`unified c: ${total} rows`);

  await writeClinicalAggregates(conn);
  console.log("done.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
