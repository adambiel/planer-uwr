import assert from 'assert';
import { readFileSync } from 'fs';
import { MongoClient } from 'mongodb';
import type { CatalogRecord } from '../imports/domain/catalog/view';
import { prepareCatalog } from '../server/imports/prepare';
import { importCatalog, readCatalog } from '../server/imports/store';

const isEdition = (record: CatalogRecord): record is Extract<CatalogRecord, { kind: 'edition' }> =>
  record.kind === 'edition';
const fixture = (name: string) => JSON.parse(readFileSync('tests/fixtures/' + name + '.json', 'utf8'));

async function run() {
  const im = fixture('im');
  const ii = fixture('ii');
  const prepared = prepareCatalog(im);
  const edition = prepared.records.find(isEdition)!;
  assert.deepStrictEqual(edition.ects?.options.map(option => option.value), [0, 5, 11]);
  assert.strictEqual(edition.ects?.sourceScope, 'course');
  assert.strictEqual(edition.ects?.rawValue, im.sourceMetadata[0].ectsRaw);
  assert.strictEqual(edition.ects?.sourceUrl, im.snapshot.courses[0].sourceUrl);
  const changed = fixture('im');
  changed.sourceMetadata[0].ectsRaw = '(brak)';
  const updated = prepareCatalog(changed);
  assert.notStrictEqual(updated.revision, prepared.revision);
  assert.deepStrictEqual(updated.records.find(isEdition)?.ects?.options, []);
  const decimal = fixture('im');
  decimal.sourceMetadata[0].ectsRaw = '2.50';
  assert.strictEqual(prepareCatalog(decimal).records.find(isEdition)?.ects?.options[0].value, 2.5);
  const invalid = fixture('im');
  const foreign = fixture('im');
  foreign.ingestion.detailRequests[0].url = 'https://example.org/';
  assert.throws(() => prepareCatalog(foreign));
  const duplicate = fixture('im');
  duplicate.sourceMetadata[0].termMetadata.push(duplicate.sourceMetadata[0].termMetadata[0]);
  assert.throws(() => prepareCatalog(duplicate));
  const forged = fixture('im');
  forged.snapshot.manifest.completeness = 'complete';
  assert.throws(() => prepareCatalog(forged));
  invalid.ingestion.detailsFetched = 0;
  assert.throws(() => prepareCatalog(invalid));
  invalid.ingestion.detailsFetched = 1;
  invalid.sourceMetadata[0].unitCode = '2811';
  assert.throws(() => prepareCatalog(invalid));
  const iiEdition = prepareCatalog(ii).records.filter(isEdition).find(record => record.uid === ii.localClassifications[0].editionUid)!;
  assert.deepStrictEqual(iiEdition.classification, ii.localClassifications[0]);
  assert.deepStrictEqual(iiEdition.metadata, ii.legacyMetadata[0]);
  const unsafe = fixture('ii');
  unsafe.legacyMetadata[0].sourceUrl = 'javascript:void(0)';
  assert.throws(() => prepareCatalog(unsafe));
  const offer = fixture('ii');
  delete offer.legacyMetadata[1].status;
  assert.throws(() => prepareCatalog(offer));
  const empty = fixture('im');
  empty.snapshot.courseEditions = [];
  empty.snapshot.manifest.recordCounts.courseEditions = 0;
  empty.sourceMetadata[0].termMetadata = [];
  assert.throws(() => prepareCatalog(empty));
  const missing = fixture('ii');
  missing.localClassifications.pop();
  assert.throws(() => prepareCatalog(missing));
  const partial = fixture('ii');
  partial.snapshot.manifest.completeness = 'partial';
  assert.throws(() => prepareCatalog(partial));
  const broken = fixture('ii');
  broken.snapshot.courseEditions[0].courseUid = 'ii-enrolment:missing';
  assert.throws(() => prepareCatalog(broken));
  console.log('Validation and ECTS checks passed');

  const url = process.env.CATALOG_TEST_MONGO_URL;
  if (!url) throw new Error('Set CATALOG_TEST_MONGO_URL to a disposable MongoDB instance');
  const client = new MongoClient(url);
  const db = client.db('catalog_test_' + Date.now());
  try {
    await assert.rejects(importCatalog(db, im, 'active'));
    assert.strictEqual(await readCatalog(db, 'uwr-usos', 'active'), null);
    await importCatalog(db, im, 'test');
    await importCatalog(db, im, 'test');
    assert.strictEqual(await readCatalog(db, 'uwr-usos', 'active'), null);
    assert.deepStrictEqual(await readCatalog(db, 'uwr-usos', 'test'), prepared);
    assert.strictEqual(await db.collection('catalog_test_records').countDocuments({ provider: 'uwr-usos' }), prepared.records.length);
    await importCatalog(db, ii, 'test');
    assert.deepStrictEqual(await readCatalog(db, 'ii-enrolment', 'test'), prepareCatalog(ii));
    assert.deepStrictEqual(await readCatalog(db, 'uwr-usos', 'test'), prepared);
    // Exercise the activation gate with a synthetic manifest, never a real approval.
    const complete = fixture('ii');
    complete.snapshot.manifest.completeness = 'complete';
    const approved = prepareCatalog(complete);
    await assert.rejects(importCatalog(db, complete, 'active', 'wrong'));
    await importCatalog(db, complete, 'active', approved.revision);
    await importCatalog(db, complete, 'active', approved.revision);
    await assert.rejects(importCatalog(db, partial, 'active', approved.revision));
    await assert.rejects(importCatalog(db, ii, 'active', approved.revision));
    const replacement = fixture('ii');
    replacement.snapshot.manifest.completeness = 'complete';
    replacement.snapshot.courseEditions[0].ects.value = 2;
    const next = prepareCatalog(replacement);
    await assert.rejects(importCatalog(db, replacement, 'active', next.revision, () => {
      throw new Error('Interrupted after first write');
    }), /Interrupted/);
    assert.deepStrictEqual(await readCatalog(db, 'ii-enrolment', 'active'), approved);
    await importCatalog(db, replacement, 'active', next.revision);
    assert.deepStrictEqual(await readCatalog(db, 'ii-enrolment', 'active'), next);
    assert.deepStrictEqual(await readCatalog(db, 'ii-enrolment', 'test'), prepareCatalog(ii));
    console.log('MongoDB isolation, replay, interruption and recovery checks passed');
    const fullPath = process.env.CATALOG_TEST_IM_PATH;
    if (fullPath) {
      const full = JSON.parse(readFileSync(fullPath, 'utf8'));
      const catalog = prepareCatalog(full);
      assert.ok(catalog.records.length > 100);
      await assert.rejects(importCatalog(db, full, 'test', undefined, () => {
        throw new Error('Interrupted after first batch');
      }), /Interrupted after first batch/);
      assert.strictEqual(await db.collection('catalog_test_records').countDocuments({ revision: catalog.revision }), 100);
      assert.deepStrictEqual(await readCatalog(db, 'uwr-usos', 'test'), prepared);
      await importCatalog(db, full, 'test');
      await importCatalog(db, full, 'test');
      assert.deepStrictEqual(await readCatalog(db, 'uwr-usos', 'test'), catalog);
      assert.strictEqual(await db.collection('catalog_test_records').countDocuments({ revision: catalog.revision }), catalog.records.length);
      assert.strictEqual(await readCatalog(db, 'uwr-usos', 'active'), null);
      console.log('Multi-batch recovery and replay passed for ' + catalog.records.length + ' records');
    }
  } finally {
    await client.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
