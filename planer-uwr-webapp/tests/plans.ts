import assert from 'assert';
import { moveCourseImpl, removeCourseImpl } from '../imports/domain/plans/entries';
import { createPlanData, manualEntry, planSchema, sourceEntry, summarizeEcts } from '../imports/domain/plans/schema';
import { exportPlans, importPlans, PlanStorage, STORAGE_KEY } from '../imports/domain/plans/storage';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

function example() {
  const plan = createPlanData(id(1), 'Plan ISIM', 6);
  const course = { uid: 'uwr-usos:28-MT-S-oAnMat1', name: 'Analiza matematyczna 1' };
  const editionUid = course.uid + ':Semestr%20zimowy%202026%2F27';
  const option = { id: '5', value: 5, provenance: 'usos-html' as const };
  plan.semesters[0].courses.push(sourceEntry(id(2), course, editionUid, option));
  plan.semesters[1].courses.push(sourceEntry(id(3), course, editionUid));
  plan.semesters[1].courses.push(manualEntry(id(4), 'Projekt', 2.5));
  return plan;
}

function memoryStorage() {
  const values = new Map<string, string>([['planer-uwr:plans:v1', 'old']]);
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe('Plans v2', () => {
  it('round-trips scoped confirmations and rejects malformed or duplicate records before saving', () => {
    const confirmation = { programVersionId: 'isim-2025-v1', cohort: 2025, ruleId: 'miara-zaliczenie' };
    const plan = { ...example(), manualConfirmations: [confirmation, { ...confirmation, cohort: 2026 }] };
    const memory = memoryStorage();
    const storage = new PlanStorage(memory);
    storage.load();
    storage.save([plan]);
    assert.deepStrictEqual(new PlanStorage(memory).load(), [plan]);
    assert.deepStrictEqual(importPlans(exportPlans([plan]), []).plans, [plan]);
    assert.strictEqual(importPlans(exportPlans([example()]), [plan]).conflicts, 1);
    for (const invalid of [confirmation, { ...confirmation, programVersionId: ' ' },
      { ...confirmation, ruleId: '' }, { ...confirmation, cohort: 0 }, { ...confirmation, cohort: 2025.5 }]) {
      const bad = { ...plan, manualConfirmations: [confirmation, invalid] };
      assert.throws(() => storage.save([bad]));
      assert.throws(() => importPlans(JSON.stringify({ ...JSON.parse(exportPlans([plan])), plans: [bad] }), []));
    }
    assert.deepStrictEqual(new PlanStorage(memory).load(), [plan]);
    const denied = new PlanStorage({ ...memory, setItem: () => { throw new Error('quota'); } });
    denied.load();
    assert.throws(() => denied.save([example()]), /quota/);
    assert.deepStrictEqual(new PlanStorage(memory).load(), [plan]);
  });

  it('creates a plan without rules and keeps independent choices including explicit zero', () => {
    const plan = example();
    assert.strictEqual(plan.programVersionId, null);
    assert.strictEqual(plan.semesters.length, 6);
    assert.deepStrictEqual(summarizeEcts(plan.semesters), { total: 7.5, missing: 1 });
    plan.semesters[1].courses[0].ectsSelection = { kind: 'manual', value: 0 };
    assert.deepStrictEqual(summarizeEcts(plan.semesters), { total: 7.5, missing: 0 });
    assert.strictEqual(plan.semesters[0].courses[0].ectsSelection?.value, 5);
    assert.strictEqual(plan.semesters[1].courses[1].courseUid, 'manual:' + id(4));
  });

  it('round-trips multiple programs, semesters, names, options and provenance', () => {
    const plans = [example(), { ...createPlanData(id(5), 'Informatyka', 7), programVersionId: 'ii:2025' }];
    const encoded = exportPlans(plans);
    assert.strictEqual(JSON.parse(encoded).schemaVersion, 2);
    const result = importPlans(encoded, []);
    assert.deepStrictEqual(result.plans, plans);
    assert.deepStrictEqual(result.unresolved, ['uwr-usos:28-MT-S-oAnMat1']);
    const again = importPlans(encoded, result.plans);
    assert.strictEqual(again.added, 0);
    assert.strictEqual(again.duplicates, 2);
    const changed = { ...plans[0], name: 'Zmieniony plan' };
    const conflict = importPlans(exportPlans([changed]), plans);
    assert.strictEqual(conflict.conflicts, 1);
    assert.deepStrictEqual(conflict.plans, plans);
  });

  it('rejects invalid files and inconsistent references before any merge', () => {
    const data = JSON.parse(exportPlans([example()]));
    assert.throws(() => importPlans(JSON.stringify({ ...data, schemaVersion: 1 }), []));
    assert.throws(() => importPlans(JSON.stringify({ ...data, plans: [example(), example()] }), []));
    assert.throws(() => importPlans(JSON.stringify({ ...data, plans: [example(), {}] }), []));
    const plan = example();
    const entry = plan.semesters[0].courses[0];
    assert.throws(() => planSchema.parse({ ...plan, semesters: [] }));
    assert.throws(() => planSchema.parse({ ...plan, oldFormat: true }));
    assert.throws(() => manualEntry(id(6), 'Bad', -1));
    assert.throws(() => manualEntry(id(6), 'Bad', Infinity));
    entry.editionUid = 'ii-enrolment:offer:2500:l';
    assert.throws(() => planSchema.parse(plan));
    entry.editionUid = undefined;
    assert.throws(() => planSchema.parse(plan));
    assert.throws(() => createPlanData(id(6), 'Plan', 0));
  });

  it('keeps choices on moves, rejects duplicate IDs and reports missing editions', () => {
    const plan = example();
    const ii = sourceEntry(id(7), { uid: 'ii-enrolment:2500', name: 'Advanced Data Mining' },
      'ii-enrolment:offer:2500:l', { id: '6', value: 6, provenance: 'ii-enrolment' });
    plan.semesters[0].courses.push(ii);
    const moved = moveCourseImpl(plan, 1, 2, 1, 0)!;
    assert.deepStrictEqual(moved.semesters[1].courses[0], ii);
    assert.deepStrictEqual(plan.semesters[0].courses[1], ii);
    assert.strictEqual(summarizeEcts([moved.semesters[1]]).total, 8.5);
    const removed = removeCourseImpl(moved, 2, 0)!;
    assert.deepStrictEqual(removed.semesters[1], plan.semesters[1]);
    const known = new Set([ii.courseUid, plan.semesters[0].courses[0].courseUid,
      plan.semesters[0].courses[0].editionUid!]);
    assert.deepStrictEqual(importPlans(exportPlans([plan]), [], known).unresolved, [ii.courseUid]);
    known.add(ii.editionUid!);
    assert.deepStrictEqual(importPlans(exportPlans([plan]), [], known).unresolved, []);
    plan.semesters[1].courses.push(ii);
    assert.throws(() => planSchema.parse(plan));
    assert.throws(() => manualEntry(id(8), 'Bad', 1e308));
  });

  it('restores v2 only and prevents stale tabs from overwriting newer plans', () => {
    const memory = memoryStorage();
    const first = new PlanStorage(memory);
    const second = new PlanStorage(memory);
    assert.deepStrictEqual(first.load(), []);
    second.load();
    first.save([example()]);
    assert.deepStrictEqual(new PlanStorage(memory).load(), [example()]);
    assert.strictEqual(memory.values.get('planer-uwr:plans:v1'), 'old');
    assert.throws(() => second.save([]));
    assert.deepStrictEqual(new PlanStorage(memory).load(), [example()]);
  });

  it('blocks writes after an unreadable or partly invalid save and reports quota failures', () => {
    const memory = memoryStorage();
    const broken = JSON.stringify([example(), {}]);
    memory.setItem(STORAGE_KEY, broken);
    const storage = new PlanStorage(memory);
    assert.throws(() => storage.load());
    assert.throws(() => storage.save([]));
    assert.strictEqual(memory.values.get(STORAGE_KEY), broken);
    const denied = new PlanStorage({ ...memory, getItem: () => { throw new Error('denied'); } });
    assert.throws(() => denied.load());
    assert.throws(() => denied.save([]));
    const quota = new PlanStorage({ getItem: () => null, setItem: () => { throw new Error('quota'); } });
    quota.load();
    assert.throws(() => quota.save([example()]), /quota/);
  });
});
