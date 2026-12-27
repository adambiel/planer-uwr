import assert from 'assert';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createPlanData, sourceEntry } from '../imports/domain/plans/schema';
import { moveCourseImpl } from '../imports/domain/plans/entries';
import { programDrafts } from '../imports/domain/programs';
import { RulesetSummary } from '../imports/ui/pages/PlanPage/RulesetSummary';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

describe('Wymagania w planie', () => {
  it('offers confirmation and undo only on manual rows', () => {
    const plan = createPlanData(id(1), 'ISIM', 6);
    const { version } = programDrafts[0];
    plan.programVersionId = version.id;
    const render = () => renderToStaticMarkup(
      <RulesetSummary plan={plan} onChange={() => {}} onConfirmation={() => true} />,
    ).split('<details class="requirement">').slice(1);
    const rows = render();
    version.rules.forEach((rule, index) => {
      assert.strictEqual(rows[index].includes('Potwierdź spełnienie'), rule.kind === 'manual-module', rule.id);
    });
    plan.manualConfirmations = [{ programVersionId: version.id, cohort: 2025, ruleId: 'miara-zaliczenie' }];
    const confirmed = render().find(row => row.includes('Zaliczenie Miary i całki'))!;
    assert.ok(confirmed.includes('Spełnione · potwierdzone ręcznie'));
    assert.ok(confirmed.includes('Cofnij potwierdzenie'));
    assert.ok(!confirmed.includes('Potwierdź spełnienie'));
  });

  it('shows draft, all statuses, missing credits and the changed prerequisite after a move', () => {
    const plan = createPlanData(id(1), 'ISIM', 6);
    plan.programVersionId = programDrafts[0].version.id;
    plan.semesters[2].courses.push(sourceEntry(id(2), {
      uid: 'uwr-usos:28-MT-S-tMiarCalk', name: 'Miara i całka',
    }));
    plan.semesters[3].courses.push(sourceEntry(id(3), {
      uid: 'uwr-usos:28-MT-S-oRPrawd1R', name: 'Rachunek prawdopodobieństwa 1 R',
    }));
    const render = (value: typeof plan) => renderToStaticMarkup(
      <RulesetSummary plan={value} onChange={() => {}} onConfirmation={() => true} />,
    );
    const before = render(plan);
    for (const label of ['Wersja robocza', '2025', 'Spełnione', 'Niespełnione', 'Brak danych',
      'Do weryfikacji', 'Nie dotyczy', 'Najpóźniej w semestrze 4', 'Brak ECTS', 'Miara i całka']) {
      assert.ok(before.includes(label), label);
    }
    const rows = before.split('<details class="requirement">').slice(1);
    for (const status of ['fulfilled', 'not-fulfilled', 'unknown', 'manual-review', 'not-applicable']) {
      assert.ok(rows.some(row => row.includes('requirement-status ' + status)), status);
    }
    const prerequisite = (html: string) => html.split('<details class="requirement">')
      .find(row => row.includes('Miara i całka przed'))!;
    assert.ok(prerequisite(before).includes('requirement-status fulfilled'));
    assert.ok(prerequisite(before).includes('przed każdym wystąpieniem'));
    const after = render(moveCourseImpl(plan, 3, 4, 0, 0)!);
    assert.ok(prerequisite(after).includes('requirement-status not-fulfilled'));
    assert.ok(prerequisite(after).includes('Naruszenie w semestrach: 4'));
    assert.ok(!prerequisite(after).includes('przed każdym wystąpieniem'));
  });

  it('handles an imported plan with an unavailable version without assigning a different one', () => {
    const plan = createPlanData(id(1), 'Plan', 7);
    plan.programVersionId = 'unknown-version';
    const html = renderToStaticMarkup(<RulesetSummary plan={plan} onChange={() => {}} onConfirmation={() => true} />);
    assert.ok(html.includes('unknown-version'));
    assert.ok(html.includes('Niedostępna wersja'));
  });
});
