import { readFileSync } from 'fs';
import { MongoClient } from 'mongodb';
import { prepareCatalog } from './prepare';
import { importCatalog } from './store';

async function main() {
  const [mode, file, approval, ...extra] = process.argv.slice(2);
  if (!file || extra.length || (mode === '--active' ? !approval :
      (mode !== '--test' && mode !== '--check') || approval !== undefined)) {
    throw new Error('Usage: catalog:import -- --check FILE | --test FILE | --active FILE APPROVED_REVISION');
  }
  const input = JSON.parse(readFileSync(file, 'utf8'));
  const { provider, completeness, snapshotId, revision, records } = prepareCatalog(input);
  if (mode !== '--check') {
    const url = process.env.MONGO_URL;
    if (!url) throw new Error('MONGO_URL is required');
    const client = new MongoClient(url);
    try {
      await importCatalog(client.db(), input, mode === '--test' ? 'test' : 'active', approval);
    } finally {
      await client.close();
    }
  }
  console.log(JSON.stringify({ mode, provider, completeness, snapshotId, revision, records: records.length }));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
