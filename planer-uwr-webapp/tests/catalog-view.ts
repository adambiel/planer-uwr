import assert from 'assert';
import { catalogRows, filterRows, termsFor } from '../imports/domain/catalog/view';
import { createPlanData, sourceEntry, summarizeEcts } from '../imports/domain/plans/schema';
import { addCourseImpl, selectCredits } from '../imports/domain/plans/entries';
import { exportPlans, importPlans } from '../imports/domain/plans/storage';

describe('Catalog and ECTS selection', () => {
  const fixtures = () => {
    const { prepareCatalog } = require('../server/imports/prepare');
    const im = prepareCatalog(require('./fixtures/im.json'));
    const ii = prepareCatalog(require('./fixtures/ii.json'));
    return catalogRows([...im.records, ...ii.records]);
  };

  it('joins adapter records by UID and filters by source, label, name, ECTS and exam', () => {
    const rows = fixtures();
    assert.strictEqual(rows.length, 3);
    const im = filterRows(rows, { query: 'analiza MAT', provider: 'uwr-usos', exam: true });
    assert.strictEqual(im.length, 1);
    assert.deepStrictEqual(im[0].ects.options.map(option => option.value), [0, 5, 11]);
    assert.deepStrictEqual(termsFor(im), ['Semestr zimowy 2026/27']);
    assert.strictEqual(filterRows(rows, { term: im[0].term, credits: 0 }).length, 1);
    assert.strictEqual(filterRows(rows, { query: 'spoleczenstwo', provider: 'ii-enrolment' }).length, 1);
    assert.strictEqual(filterRows(rows, { courseType: 39 }).length, 1);
    assert.deepStrictEqual(filterRows(rows, { tag: 22 }).map(row => row.course.uid), ['ii-enrolment:4496']);
    assert.strictEqual(filterRows(rows, { discipline: 'computer-science' }).length, 1);
    assert.strictEqual(filterRows(im, { discipline: 'unknown' }).length, 1);
    assert.strictEqual(filterRows(rows, { exam: false }).length, 1);
    assert.strictEqual(filterRows(rows, { exam: true }).length, 2);
    const unknown = [{ ...rows[0], exam: null }];
    assert.deepStrictEqual(filterRows(unknown, { exam: false }), []);
    assert.deepStrictEqual(filterRows(unknown, { exam: true }), []);
    assert.strictEqual(filterRows(rows, { query: '[.*' }).length, 0);
  });

  it('persists independent source, manual and missing selections without changing the catalog', () => {
    const row = fixtures().find(item => item.course.provider === 'uwr-usos')!;
    const plan = createPlanData('00000000-0000-4000-8000-000000000001', 'Plan ISIM', 2);
    const first = sourceEntry('00000000-0000-4000-8000-000000000002', row.course, row.uid);
    const second = sourceEntry('00000000-0000-4000-8000-000000000003', row.course, row.uid);
    const both = addCourseImpl(addCourseImpl(plan, first, 1, 0)!, second, 2, 0)!;
    assert.deepStrictEqual(summarizeEcts(both.semesters), { total: 0, missing: 2 });
    const selected = selectCredits(both, first.entryId, {
      kind: 'source', value: 0, optionId: '0', provenance: 'usos-html',
    });
    const updated = selectCredits(selected, second.entryId, { kind: 'manual', value: 2.5 });
    assert.deepStrictEqual(summarizeEcts(updated.semesters), { total: 2.5, missing: 0 });
    assert.deepStrictEqual(importPlans(exportPlans([updated]), []).plans, [updated]);
    assert.deepStrictEqual(summarizeEcts(selectCredits(updated, first.entryId).semesters), { total: 2.5, missing: 1 });
    assert.strictEqual(first.ectsSelection, undefined);
    assert.strictEqual(row.ects.options.length, 3);
  });
});
