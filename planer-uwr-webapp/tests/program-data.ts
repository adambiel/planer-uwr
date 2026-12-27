import assert from 'assert';
import { manualDecisionsFor, setManualConfirmation } from '../imports/domain/plans/entries';
import { createPlanData, manualEntry, sourceEntry } from '../imports/domain/plans/schema';
import { evaluateProgram, programDrafts, programVersionSchema } from '../imports/domain/programs';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const im = (code: string) => 'uwr-usos:28-MT-S-' + code;
const ii = (code: number) => 'ii-enrolment:' + code;
const measure = im('tMiarCalk');
const probability = im('oRPrawd1R');

function scenario(programId: string, entries: [string, number, number?][]) {
  const { program, version, classifications } = programDrafts.find(d => d.program.id === programId)!;
  const plan = createPlanData(id(1), 'Plan 2025', program.durationSemesters);
  plan.programVersionId = version.id;
  entries.forEach(([uid, semester, value], index) => {
    const entry = uid ? sourceEntry(id(index + 2), { uid, name: uid }) : manualEntry(id(index + 2), 'Wpis');
    if (value !== undefined) entry.ectsSelection = { kind: 'manual', value };
    plan.semesters[semester - 1].courses.push(entry);
  });
  const result = evaluateProgram({ plan, version, classifications, cohort: 2025 });
  return (key: string) => result.results.find(item => item.requirementId === key)!;
}

describe('UWr program drafts for 2025', () => {
  it('recognizes semester editions of Logic and Programming Methods in both programs', () => {
    for (const { program } of programDrafts) {
      for (const [logic, methods] of [[3900, 3784], [4141, 4394], [4522, 4394], [254, 281]]) {
        const check = scenario(program.id, [[ii(logic), 1], [ii(methods), 2]]);
        assert.strictEqual(check('logika').status, 'fulfilled', program.id + ' ' + logic);
        assert.strictEqual(check('metody').status, 'fulfilled', program.id + ' ' + methods);
        assert.strictEqual(check('logika').deadline?.courseUid, ii(logic));
        assert.strictEqual(check('metody').deadline?.courseUid, ii(methods));
      }
      const late = scenario(program.id, [[ii(4522), 2], [ii(4394), 3]]);
      assert.strictEqual(late('logika').status, 'not-fulfilled');
      assert.strictEqual(late('metody').status, 'not-fulfilled');
      assert.strictEqual(late('logika').deadline?.firstSemester, 2);
      assert.strictEqual(late('metody').deadline?.firstSemester, 3);
    }
  });

  it('distinguishes advanced Logic from standard Logic for the ISIM Algebra prerequisite', () => {
    for (const code of [3906, 4134, 4475]) {
      const check = scenario('isim', [[ii(code), 1], [im('oAl1-ISIM'), 2]]);
      assert.strictEqual(check('logika').status, 'fulfilled');
      assert.strictEqual(check('algebra-wstep').status, 'fulfilled');
    }
    const standard = scenario('isim', [[ii(4522), 1], [im('oAl1-ISIM'), 2]]);
    assert.strictEqual(standard('algebra-wstep').status, 'not-fulfilled');
    assert.strictEqual(scenario('informatyka-inzynierska', [[ii(4475), 1]])('logika').status, 'not-fulfilled');
  });

  it('isolates confirmations by plan, version and cohort and only accepts manual requirements', () => {
    const { version, classifications } = programDrafts[0];
    const plan = createPlanData(id(1), 'ISIM', 6);
    plan.programVersionId = version.id;
    const confirm = (value: typeof plan, enabled: boolean) =>
      setManualConfirmation(value, version, 2025, 'miara-zaliczenie', enabled);
    const confirmed = confirm(plan, true)!;
    assert.deepStrictEqual(confirm(confirmed, true), confirmed);
    assert.strictEqual(plan.manualConfirmations, undefined);
    const check = (value: typeof plan) => evaluateProgram({
      plan: value, version, classifications, cohort: 2025, manualDecisions: manualDecisionsFor(value, version, 2025),
    }).results;
    const before = check(plan);
    const after = check(confirmed);
    assert.strictEqual(after.find(r => r.requirementId === 'miara-zaliczenie')?.status, 'fulfilled');
    assert.deepStrictEqual(after.filter(r => r.requirementId !== 'miara-zaliczenie'),
      before.filter(r => r.requirementId !== 'miara-zaliczenie'));
    assert.deepStrictEqual(check(confirm(confirmed, false)!), before);
    assert.deepStrictEqual(check({ ...plan, _id: id(2) }), before);
    assert.throws(() => evaluateProgram({ plan: { ...plan, _id: id(2) }, version, classifications,
      cohort: 2025, manualDecisions: manualDecisionsFor(confirmed, version, 2025) }));
    const other = programDrafts[1].version;
    const switched = { ...confirmed, programVersionId: other.id };
    const both = setManualConfirmation(switched, other, 2025, 'dyplom', true)!;
    const restored = { ...both, programVersionId: version.id };
    assert.deepStrictEqual(confirm(restored, true), restored);
    assert.deepStrictEqual(manualDecisionsFor(restored, version, 2025).decisions, { 'miara-zaliczenie': true });
    const revoked = confirm(restored, false)!;
    assert.deepStrictEqual(manualDecisionsFor({ ...revoked, programVersionId: other.id }, other, 2025).decisions,
      { dyplom: true });
    assert.deepStrictEqual(manualDecisionsFor(switched, other, 2025).decisions, {});
    assert.deepStrictEqual(manualDecisionsFor(confirmed, version, 2026).decisions, {});
    assert.strictEqual(confirm(switched, false), undefined);
    assert.strictEqual(setManualConfirmation(plan, version, 2026, 'miara-zaliczenie', true), undefined);
    for (const ruleId of ['miara-przed', 'prawdopodobienstwo', 'suma', 'unknown']) {
      assert.strictEqual(setManualConfirmation(plan, version, 2025, ruleId, true), undefined);
      const imported = { ...plan, manualConfirmations: [{ programVersionId: version.id, cohort: 2025, ruleId }] };
      assert.deepStrictEqual(manualDecisionsFor(imported, version, 2025).decisions, {});
    }
  });

  it('validates program duration, source references, course mappings and draft status', () => {
    assert.deepStrictEqual(programDrafts.map(d => d.program.durationSemesters), [6, 7]);
    for (const { version, classifications } of programDrafts) {
      assert.strictEqual(version.status, 'draft');
      assert.deepStrictEqual(version.cohortStartYears, [2025]);
      assert.ok(version.sourceDocuments.every(doc => !doc.verified));
      const ids = new Set(classifications.map(item => item.courseUid));
      for (const rule of version.rules) {
        assert.match(rule.sourceReference, /:(s\.|decyzja|praca)/);
        if ('courseUid' in rule) assert.ok(ids.has(rule.courseUid));
        if ('equivalents' in rule) assert.ok(rule.equivalents?.every(uid => ids.has(uid)));
        if ('courseUids' in rule) assert.ok(rule.courseUids?.every(uid => ids.has(uid)));
        if (rule.kind === 'prerequisite') {
          assert.ok(ids.has(rule.requiredCourseUid) && ids.has(rule.targetCourseUid));
        }
      }
      assert.strictEqual(scenario(version.programId, [])('suma').expected, 210);
    }
  });

  it('requires 1 R by semester four and an earlier IM measure course for ISIM', () => {
    const old = scenario('isim', [[ii(407), 4]]);
    assert.strictEqual(old('prawdopodobienstwo').status, 'not-fulfilled');
    assert.strictEqual(old('miara-przed').status, 'not-applicable');
    for (const term of [undefined, 3, 4, 5]) {
      const entries: [string, number][] = [[probability, 4]];
      if (term) entries.push([measure, term]);
      const check = scenario('isim', entries);
      assert.strictEqual(check('prawdopodobienstwo').status, 'fulfilled');
      assert.strictEqual(check('miara-przed').status, term === 3 ? 'fulfilled' : 'not-fulfilled');
      assert.strictEqual(check('miara-zaliczenie').status, 'manual-review');
    }
    const late = scenario('isim', [[measure, 3], [probability, 5]]);
    assert.strictEqual(late('prawdopodobienstwo').status, 'not-fulfilled');
    assert.strictEqual(late('miara-przed').status, 'fulfilled');
  });

  it('applies equivalent courses, deadlines and limits independently', () => {
    const check = scenario('isim', [[im('oWDMR'), 1], [im('oAnMat2'), 2], [im('oAlLin2'), 2],
      [im('oAl1'), 3], [ii(265), 3], [ii(26), 4]]);
    assert.strictEqual(check('logika').status, 'fulfilled');
    assert.strictEqual(check('analiza-2').status, 'fulfilled');
    assert.strictEqual(check('limit-basic').actual, 3);
    assert.strictEqual(check('limit-basic').status, 'not-fulfilled');
    assert.strictEqual(check('limit-l').status, 'not-fulfilled');
    const advanced = scenario('isim', [[ii(257), 1], [im('oAl1-ISIM'), 2], [im('oAl2-ISIM'), 3],
      [ii(266), 3], [ii(26), 4]]);
    for (const key of ['algebra-wstep', 'algebra-kolejnosc', 'dyskretna-przed-l', 'limit-l']) {
      assert.strictEqual(advanced(key).status, 'fulfilled');
    }
    assert.strictEqual(scenario('isim', [[ii(266), 4]])('dyskretna').status, 'not-fulfilled');
    const repeated = scenario('isim', [[ii(265), 2], [ii(265), 3], [ii(266), 4], [ii(28), 4]]);
    assert.strictEqual(repeated('limit-l').actual, 1);
    assert.strictEqual(repeated('dyskretna').deadline?.firstSemester, 2);
    assert.strictEqual(repeated('dyskretna-przed-m').status, 'fulfilled');
    const simultaneous = scenario('isim', [[ii(266), 4], [ii(28), 4]]);
    assert.strictEqual(simultaneous('dyskretna-przed-m').status, 'not-fulfilled');
    assert.strictEqual(scenario('isim', [[ii(47), 3]])('numeryczna').status, 'fulfilled');
  });

  it('counts six different electives with at least two from each table, excluding the WEPPO course', () => {
    const check = scenario('isim', [[measure, 3], [im('TAl2R'), 4], [ii(58), 4], [ii(315), 5],
      [ii(346), 5], [ii(666), 6], [ii(242), 6], [ii(58), 6]]);
    assert.strictEqual(check('wybor').actual, 6);
    assert.strictEqual(check('wybor-ii').actual, 4);
    assert.strictEqual(check('wybor-im').actual, 2);
    assert.strictEqual(check('wybor').status, 'fulfilled');
  });

  it('checks cumulative points through each semester, without later entries or invented credits', () => {
    const entries: [string, number, number?][] = [['', 1, 27], ['', 2, 33], ['', 3]];
    const isim = scenario('isim', entries);
    assert.strictEqual(isim('semestr-1').status, 'fulfilled');
    assert.strictEqual(isim('semestr-2').actual, 60);
    assert.strictEqual(isim('semestr-3').status, 'unknown');
    const engineering = scenario('informatyka-inzynierska', entries);
    assert.strictEqual(engineering('semestr-1').status, 'not-fulfilled');
    assert.strictEqual(engineering('semestr-2').status, 'fulfilled');
    assert.strictEqual(engineering('semestr-7').expected, 200);
  });

  it('keeps approval of the wider WMI pool and diploma credits separate from planned totals', () => {
    const check = scenario('isim', [['', 1, 100], ['', 5, 90], ['', 6, 10]]);
    assert.strictEqual(check('semestr-6').actual, 200);
    assert.strictEqual(check('dyplom').status, 'manual-review');
    assert.strictEqual(check('kierunkowe').status, 'manual-review');
    assert.strictEqual(check('dodatkowe-im').status, 'manual-review');
  });

  it('rejects duplicate alternatives, self-dependencies, cycles through alternatives and bad cutoffs', () => {
    const { version } = programDrafts[0];
    const prereq = version.rules.find(rule => rule.id === 'miara-przed')!;
    const required = version.rules.find(rule => rule.id === 'prawdopodobienstwo')!;
    const total = version.rules.find(rule => rule.id === 'semestr-1')!;
    const reverse = { ...prereq, id: 'reverse', requiredCourseUid: probability, targetCourseUid: ii(257) };
    for (const rules of [
      [{ ...required, equivalents: [probability] }],
      [{ ...prereq, equivalents: [probability] }],
      [{ ...prereq, equivalents: [ii(257)] }, reverse],
      [{ ...total, throughSemester: 0 }],
      [{ ...total, throughSemester: 31 }],
    ]) {
      assert.throws(() => programVersionSchema.parse({ ...version, rules }));
    }
  });

  it('uses the engineering requirements and counts a multi-tag course only once', () => {
    const check = scenario('informatyka-inzynierska', [[ii(266), 3, 9], [ii(28), 4, 13],
      [ii(666), 5, 6], [ii(242), 5, 5], [ii(408), 5, 6], [ii(58), 6, 6]]);
    assert.strictEqual(check('algorytmy').status, 'fulfilled');
    assert.strictEqual(check('i').actual, 18);
    assert.strictEqual(check('i-inz').actual, 6);
    assert.strictEqual(check('k-inz').actual, 5);
    assert.strictEqual(check('kierunkowe').actual, 45);
    assert.strictEqual(check('tematy').actual, 23);
    assert.strictEqual(check('tag-IO').actual, 2);
    assert.strictEqual(check('tag-RPiS').actual, 1);
    assert.strictEqual(check('tag-SK').status, 'not-fulfilled');
    assert.strictEqual(check('zespol').status, 'manual-review');
  });
});
