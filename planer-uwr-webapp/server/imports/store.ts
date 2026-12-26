import { Db } from 'mongodb';
import { CatalogProvider } from '../../imports/domain/catalog';
import { digest, prepareCatalog, PreparedCatalog } from './prepare';

type Target = 'test' | 'active';
type Header = Omit<PreparedCatalog, 'records'>;
type StoredRecord = {
  provider: CatalogProvider;
  revision: string;
  uid: string;
  externalId: string;
  record: PreparedCatalog['records'][number];
};

function collections(db: Db, target: Target) {
  if (target !== 'test' && target !== 'active') throw new Error('Invalid catalog target');
  return {
    heads: db.collection<Header>('catalog_' + target + '_heads'),
    records: db.collection<StoredRecord>('catalog_' + target + '_records'),
  };
}

export async function readCatalog(db: Db, provider: CatalogProvider, target: Target) {
  const { heads, records } = collections(db, target);
  const head = await heads.findOne({ provider });
  if (!head) return null;
  const { revision, completeness, snapshotId, evidence } = head;
  const rows = await records.find({ provider, revision }).sort({ uid: 1 }).toArray();
  const content = { provider, completeness, snapshotId, evidence, records: rows.map(row => row.record) };
  if (digest(content) !== revision) throw new Error('Catalog revision mismatch');
  return { ...content, revision };
}

export async function importCatalog(
  db: Db, input: unknown, target: Target, approvedRevision?: string,
  afterWrite?: () => void,
) {
  const catalog = prepareCatalog(input);
  const { records, ...head } = catalog;
  const { provider, revision } = head;
  if (target === 'active' && (head.completeness !== 'complete' || approvedRevision !== revision)) {
    throw new Error('Activation requires a complete manifest and explicit approval of this revision');
  }
  const store = collections(db, target);
  await store.heads.createIndex({ provider: 1 }, { unique: true });
  await store.records.createIndex({ provider: 1, revision: 1, uid: 1 }, { unique: true });
  await store.records.createIndex({ provider: 1, revision: 1, externalId: 1 }, { unique: true });
  const writes = records.map(record => {
    const { uid, externalId } = record;
    return {
      updateOne: {
        filter: { provider, revision, uid },
        update: { $setOnInsert: { provider, revision, uid, externalId, record } },
        upsert: true,
      },
    };
  });
  // Immutable revisions allow readers to finish reading the old version while a new one is built.
  for (let i = 0; i < writes.length; i += 100) {
    await store.records.bulkWrite(writes.slice(i, i + 100));
    afterWrite?.();
  }
  const saved = await store.records.find({ provider, revision }).sort({ uid: 1 }).toArray();
  if (JSON.stringify(saved.map(row => row.record)) !== JSON.stringify(records)) {
    throw new Error('Catalog readback mismatch');
  }
  // The only publication step is one atomic document replacement per provider.
  await store.heads.replaceOne({ provider }, head, { upsert: true });
  return head;
}
