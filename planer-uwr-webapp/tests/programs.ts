import assert from 'assert';
import { moveCourseImpl } from '../imports/domain/plans/entries';
import { createPlanData, manualEntry, sourceEntry } from '../imports/domain/plans/schema';
import { evaluateProgram, programVersionSchema, Requirement } from '../imports/domain/programs';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const math = 'uwr-usos:28-MT-S-oAnMat1';
const ii = 'ii-enrolment:2500';
const alternative = 'uwr-usos:28-MT-S-oAnMat1AI';
const sourceReference = 'fixture:section-1';
const common = {
  title: 'Test', description: 'Synthetic requirement', severity: 'required' as const,
  sourceReference, appliesToCohorts: [2025],
};
const rules: Requirement[] = [
  { ...common, id: 'required', kind: 'required-course', courseUid: math },
  { ...common, id: 'choice', kind: 'one-of', courseUids: [math, alternative] },
  { ...common, id: 'count', kind: 'course-count-min', category: 'A', minimum: 2 },
  { ...common, id: 'category', kind: 'ects-min', category: 'A', minimum: 8.5 },
  { ...common, id: 'exam', kind: 'exam-ects-min', category: 'A', minimum: 5 },
  { ...common, id: 'variants', kind: 'variant-count-max', variant: 'basic', maximum: 1 },
  { ...common, id: 'total', kind: 'ects-total-min', minimum: 8.5 },
  { ...common, id: 'manual', kind: 'manual-module' },
];

function fixture() {
  const plan = createPlanData(id(1), 'Plan testowy', 2);
  plan.programVersionId = 'fixture-v1';
  const first = sourceEntry(id(2), { uid: math, name: 'Analiza matematyczna 1' },
    math + ':Semestr%20zimowy%202026%2F27', { id: '5', value: 5, provenance: 'usos-html' });
  const second = sourceEntry(id(3), { uid: ii, name: 'Advanced Data Mining' }, 'ii-enrolment:offer:2500:l');
  second.ectsSelection = { kind: 'manual', value: 3.5 };
  plan.semesters[0].courses.push(first, second);
  const version = {
    id: 'fixture-v1', programId: 'fixture', validFrom: '2025-10-01', cohortStartYears: [2025],
    status: 'draft' as const, rules,
    sourceDocuments: [{ id: 'fixture', title: 'Test document', url: 'https://example.org/fixture',
      date: '2025-01-01', version: 'test', verified: false }],
  };
  const classifications = [
    { courseUid: math, categories: ['A', 'B'], variants: ['basic'] },
    { courseUid: ii, categories: ['A'], variants: [] },
  ].map(item => ({ ...item, programVersionId: version.id, sourceReference }));
  const exams = { [first.editionUid!]: true, [second.editionUid!]: false };
  return { plan, version, classifications, exams, cohort: 2025 };
}

describe('Program evaluator (synthetic requirements)', () => {
  it('evaluates all eight kinds, including exact thresholds and manual review', () => {
    const data = fixture();
    const before = JSON.stringify(data);
    const result = evaluateProgram(data);
    assert.deepStrictEqual(result.results.map(r => r.status), [
      'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'manual-review',
    ]);
    assert.strictEqual(result.status, 'manual-review');
    assert.strictEqual(result.programStatus, 'draft');
    assert.strictEqual(result.results[3].actual, 8.5);
    assert.strictEqual(result.results[4].actual, 5);
    assert.deepStrictEqual(result.results[4].contributingCourseUids, [math]);
    assert.strictEqual(result.results[0].sourceReference, sourceReference);
    assert.strictEqual(JSON.stringify(data), before);
    const manualDecisions = {
      planId: data.plan._id, programVersionId: data.version.id, cohort: data.cohort, decisions: { manual: true },
    };
    assert.strictEqual(evaluateProgram({ ...data, manualDecisions }).status, 'fulfilled');
    manualDecisions.decisions.manual = false;
    assert.strictEqual(evaluateProgram({ ...data, manualDecisions }).status, 'not-fulfilled');
    assert.throws(() => evaluateProgram({ ...data, manualDecisions: { ...manualDecisions, cohort: 2026 } }));
    assert.throws(() => evaluateProgram({ ...data, manualDecisions: { ...manualDecisions, planId: id(8) } }));
    assert.throws(() => evaluateProgram({ ...data, manualDecisions: { ...manualDecisions, programVersionId: 'old' } }));
  });

  it('distinguishes zero from missing credits and keeps independent tests evaluable', () => {
    const data = fixture();
    const entry = data.plan.semesters[0].courses[0];
    delete entry.ectsSelection;
    const missing = evaluateProgram(data).results;
    assert.strictEqual(missing[0].status, 'fulfilled');
    assert.strictEqual(missing[2].status, 'fulfilled');
    assert.strictEqual(missing[4].status, 'unknown');
    assert.strictEqual(missing[6].status, 'unknown');
    assert.ok(missing[6].missingData.includes('ects:' + math));
    entry.ectsSelection = { kind: 'manual', value: 0 };
    assert.strictEqual(evaluateProgram(data).results[6].status, 'not-fulfilled');
    assert.strictEqual(evaluateProgram(data).results[6].actual, 3.5);
    delete data.exams[entry.editionUid!];
    assert.strictEqual(evaluateProgram(data).results[4].status, 'unknown');
    data.classifications.pop();
    assert.strictEqual(evaluateProgram(data).results[3].status, 'unknown');
    assert.strictEqual(evaluateProgram(data).results[6].status, 'not-fulfilled');
  });

  it('counts each course once and flags conflicting repeated choices', () => {
    const data = fixture();
    const repeat = { ...data.plan.semesters[0].courses[0], entryId: id(4) };
    data.plan.semesters[1].courses.push(repeat);
    assert.strictEqual(evaluateProgram(data).results[6].actual, 8.5);
    assert.strictEqual(evaluateProgram(data).results[2].actual, 2);
    repeat.ectsSelection = { kind: 'manual', value: 7 };
    assert.strictEqual(evaluateProgram(data).results[6].status, 'unknown');
    assert.strictEqual(evaluateProgram(data).results[2].status, 'fulfilled');
    data.classifications[1].variants = ['basic'];
    assert.strictEqual(evaluateProgram(data).results[5].status, 'not-fulfilled');
  });

  it('handles alternatives, overlapping categories and decimal boundaries', () => {
    const data = fixture();
    data.plan.semesters[0].courses[0] = sourceEntry(id(4), { uid: alternative, name: 'Alternative' });
    const results = evaluateProgram(data).results;
    assert.strictEqual(results[0].status, 'not-fulfilled');
    assert.strictEqual(results[1].status, 'fulfilled');
    const exact = fixture();
    exact.plan.semesters[0].courses[0].ectsSelection = { kind: 'manual', value: 0.1 };
    exact.plan.semesters[0].courses[1].ectsSelection = { kind: 'manual', value: 0.2 };
    exact.version.rules = [
      { ...common, id: 'b', kind: 'ects-min', category: 'B', minimum: 0.1 },
      { ...common, id: 'total', kind: 'ects-total-min', minimum: 0.3 },
    ];
    assert.deepStrictEqual(evaluateProgram(exact).results.map(r => r.actual), [0.1, 0.3]);
    exact.plan.semesters[1].courses.push(manualEntry(id(5), 'Local', 1));
    assert.strictEqual(evaluateProgram(exact).results[0].status, 'unknown');
    assert.strictEqual(evaluateProgram(exact).results[1].actual, 1.3);
  });

  it('applies explicit course sets, advisory rules and unknown variants independently', () => {
    const data = fixture();
    data.version.rules = [
      { ...common, id: 'list', kind: 'ects-min', courseUids: [ii], minimum: 3.5 },
      { ...common, id: 'advice', kind: 'course-count-min', category: 'A', minimum: 3, severity: 'advisory' },
    ];
    assert.strictEqual(evaluateProgram(data).status, 'fulfilled');
    assert.strictEqual(evaluateProgram(data).results[1].status, 'not-fulfilled');
    data.classifications = [];
    assert.strictEqual(evaluateProgram(data).results[0].status, 'fulfilled');
    assert.strictEqual(evaluateProgram(data).results[1].status, 'unknown');
    const variants = fixture();
    const [classification] = variants.classifications;
    variants.classifications = [{ ...classification, variants: [] }];
    assert.strictEqual(evaluateProgram(variants).results[5].status, 'unknown');
    const repeated = fixture();
    const entry = repeated.plan.semesters[0].courses[0];
    const otherEdition = math + ':Semestr%20zimowy%202025%2F26';
    repeated.plan.semesters[1].courses.push({ ...entry, entryId: id(6), editionUid: otherEdition });
    repeated.exams[otherEdition] = false;
    assert.strictEqual(evaluateProgram(repeated).results[4].status, 'unknown');
    assert.strictEqual(evaluateProgram(repeated).results[6].actual, 8.5);
  });

  it('validates version, provenance, cohort and rule scope before evaluating', () => {
    const data = fixture();
    assert.throws(() => evaluateProgram({ ...data, cohort: 2024 }));
    assert.throws(() => evaluateProgram({ ...data, plan: { ...data.plan, programVersionId: null } }));
    assert.throws(() => evaluateProgram({ ...data, classifications: [...data.classifications, data.classifications[0]] }));
    assert.throws(() => programVersionSchema.parse({ ...data.version, rules: [rules[0], rules[0]] }));
    assert.throws(() => programVersionSchema.parse({ ...data.version, rules: [{ ...rules[0], sourceReference: '' }] }));
    assert.throws(() => programVersionSchema.parse({ ...data.version, status: 'verified' }));
    assert.throws(() => programVersionSchema.parse({ ...data.version, rules: [{ ...rules[2], minimum: -1 }] }));
    assert.throws(() => evaluateProgram({ ...data, classifications: [
      { ...data.classifications[0], sourceReference: 'unregistered:page-1' },
    ] }));
    assert.throws(() => programVersionSchema.parse({ ...data.version, cohortStartYears: [2025, 2026] }));
    data.version.cohortStartYears = [2025, 2026];
    data.version.rules = [...rules, { ...common, id: 'next', appliesToCohorts: [2026], kind: 'ects-total-min', minimum: 9 }];
    assert.strictEqual(evaluateProgram(data).results.length, 8);
    assert.deepStrictEqual(evaluateProgram({ ...data, cohort: 2026 }).results.map(r => r.requirementId), ['next']);
  });
});

describe('Prerequisites in a semester plan', () => {
  const prerequisite = {
    ...common, id: 'before', kind: 'prerequisite' as const,
    requiredCourseUid: math, targetCourseUid: ii,
  };

  function scenario(a: number[], b: number[]) {
    const data = fixture();
    const [first, second] = data.plan.semesters[0].courses;
    data.plan.semesters = [1, 2, 3].map(semesterNumber => ({ semesterNumber, courses: [] }));
    let nextId = 4;
    for (const [entry, terms] of [[first, a], [second, b]] as const) {
      for (const term of terms) {
        data.plan.semesters[term - 1].courses.push({ ...entry, entryId: id(nextId++) });
      }
    }
    data.version.rules = [prerequisite];
    return data;
  }

  it('requires an earlier semester for every target occurrence', () => {
    for (const [a, b, violations] of [
      [[1], [2], []], [[1], [1], [1]], [[2], [1], [1]], [[], [2], [2]],
      [[2], [1, 3], [1]], [[1, 3], [2], []], [[1], [2, 3], []],
    ]) {
      const result = evaluateProgram(scenario(a, b));
      assert.strictEqual(result.status, violations.length ? 'not-fulfilled' : 'fulfilled');
      const check = result.results[0];
      assert.deepStrictEqual(check.prerequisite, {
        requiredCourseUid: math, targetCourseUid: ii,
        requiredSemesters: a, targetSemesters: b, violatingSemesters: violations,
      });
      assert.strictEqual(check.sourceReference, sourceReference);
      assert.ok(check.explanation.includes('semestr'));
    }
  });

  it('ignores inactive prerequisites without silently passing the entire plan', () => {
    const data = scenario([1], []);
    const inactive = evaluateProgram(data);
    assert.strictEqual(inactive.results[0].status, 'not-applicable');
    assert.strictEqual(inactive.status, 'unknown');
    data.version.rules.push(rules[0]);
    assert.strictEqual(evaluateProgram(data).status, 'fulfilled');
    data.version.rules.push({ ...common, kind: 'required-course', id: 'target', courseUid: ii });
    assert.strictEqual(evaluateProgram(data).status, 'not-fulfilled');
  });

  it('rechecks a move without changing credits or requiring an ECTS selection', () => {
    const data = scenario([1], [2]);
    data.version.rules.push(rules[6]);
    const before = evaluateProgram(data);
    assert.strictEqual(before.results[0].status, 'fulfilled');
    const moved = moveCourseImpl(data.plan, 2, 1, 0, 1)!;
    const after = evaluateProgram({ ...data, plan: moved });
    assert.strictEqual(after.results[0].status, 'not-fulfilled');
    assert.deepStrictEqual(after.results[1], before.results[1]);
    delete data.plan.semesters[0].courses[0].ectsSelection;
    assert.strictEqual(evaluateProgram(data).results[0].status, 'fulfilled');
    assert.strictEqual(evaluateProgram(data).results[1].status, 'unknown');
  });

  it('rejects invalid IDs, self-dependencies and cycles within one cohort only', () => {
    const { version } = scenario([1], [2]);
    const reverse = { ...prerequisite, id: 'reverse', requiredCourseUid: ii, targetCourseUid: math };
    for (const rule of [
      { ...prerequisite, requiredCourseUid: ii },
      { ...prerequisite, targetCourseUid: '2500' },
      { ...prerequisite, sourceReference: 'other:page' },
    ]) {
      assert.throws(() => programVersionSchema.parse({ ...version, rules: [rule] }));
    }
    assert.throws(() => programVersionSchema.parse({ ...version, rules: [prerequisite, reverse] }));
    const chain = [
      prerequisite, { ...reverse, targetCourseUid: alternative },
      { ...prerequisite, id: 'third', requiredCourseUid: alternative, targetCourseUid: math },
    ];
    assert.throws(() => programVersionSchema.parse({ ...version, rules: chain }));
    assert.doesNotThrow(() => programVersionSchema.parse({ ...version, rules: chain.slice(0, 2) }));
    assert.doesNotThrow(() => programVersionSchema.parse({
      ...version, cohortStartYears: [2025, 2026],
      rules: [prerequisite, { ...reverse, appliesToCohorts: [2026] }],
    }));
  });
});

describe('Required course with an inclusive semester limit', () => {
  const deadline = {
    ...common, id: 'deadline', kind: 'required-course' as const, courseUid: math, maxSemester: 3,
  };

  function scenario(terms: number[], semesterCount = 5) {
    const data = fixture();
    const [course] = data.plan.semesters[0].courses;
    data.plan = createPlanData(data.plan._id, data.plan.name, semesterCount);
    data.plan.programVersionId = data.version.id;
    data.version.rules = [deadline];
    terms.forEach((term, index) => {
      data.plan.semesters[term - 1].courses.push({ ...course, entryId: id(index + 4) });
    });
    return data;
  }

  it('uses the earliest occurrence, including the boundary, and distinguishes missing from late', () => {
    for (const terms of [[1], [3], [4], [], [2, 5], [4, 5]]) {
      const firstSemester = terms[0] ?? null;
      const met = firstSemester !== null && firstSemester <= 3;
      const result = evaluateProgram(scenario(terms));
      const check = result.results[0];
      assert.strictEqual(result.status, met ? 'fulfilled' : 'not-fulfilled');
      assert.deepStrictEqual(check.deadline, { courseUid: math, maxSemester: 3, firstSemester });
      assert.strictEqual(check.actual, met ? 1 : 0);
      assert.strictEqual(check.expected, 1);
      assert.strictEqual(check.sourceReference, sourceReference);
      assert.deepStrictEqual(check.contributingCourseUids, met ? [math] : []);
      if (!met) assert.match(check.explanation, firstSemester === null ? /Brakuje/ : /za późno/);
    }
    assert.strictEqual(evaluateProgram(scenario([2], 2)).status, 'fulfilled');
    assert.strictEqual(evaluateProgram(scenario([], 2)).status, 'not-fulfilled');
  });

  it('rechecks the limit after a move independently of prerequisites and credits', () => {
    const data = scenario([3]);
    const target = fixture().plan.semesters[0].courses[1];
    data.plan.semesters[4].courses.push(target);
    data.version.rules.push({
      ...common, id: 'before', kind: 'prerequisite', requiredCourseUid: math, targetCourseUid: ii,
    }, rules[6]);
    const before = evaluateProgram(data);
    const plan = moveCourseImpl(data.plan, 3, 4, 0, 0)!;
    const after = evaluateProgram({ ...data, plan });
    assert.strictEqual(before.status, 'fulfilled');
    assert.strictEqual(after.status, 'not-fulfilled');
    assert.strictEqual(after.results[1].status, 'fulfilled');
    assert.deepStrictEqual(after.results[2], before.results[2]);
    delete data.plan.semesters[2].courses[0].ectsSelection;
    assert.strictEqual(evaluateProgram(data).results[0].status, 'fulfilled');
    assert.strictEqual(evaluateProgram(data).results[2].status, 'unknown');
  });

  it('validates limits only on required courses and preserves unlimited checks', () => {
    const data = scenario([4]);
    for (const maxSemester of [0, -1, 1.5, '3', 31, null]) {
      assert.throws(() => programVersionSchema.parse({ ...data.version, rules: [{ ...deadline, maxSemester }] }));
    }
    assert.throws(() => programVersionSchema.parse({ ...data.version, rules: [{ ...rules[1], maxSemester: 3 }] }));
    for (const maxSemester of [1, 30]) {
      const version = { ...data.version, rules: [{ ...deadline, maxSemester }] };
      assert.strictEqual(evaluateProgram({ ...data, version }).status, maxSemester === 1 ? 'not-fulfilled' : 'fulfilled');
    }
    data.version.rules = [rules[0]];
    const check = evaluateProgram(data).results[0];
    assert.strictEqual(check.status, 'fulfilled');
    assert.strictEqual(check.deadline, undefined);
  });
});
