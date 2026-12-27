import React, { useMemo, useState } from 'react';
import { Plan } from '../../../domain/plans/schema';
import { evaluateProgram, programDrafts, Requirement, RequirementResult, RequirementStatus } from '../../../domain/programs';

const labels: Record<RequirementStatus, string> = {
  fulfilled: 'Spełnione',
  'not-fulfilled': 'Niespełnione',
  unknown: 'Brak danych',
  'manual-review': 'Do weryfikacji',
  'not-applicable': 'Nie dotyczy',
};

const missingLabels: Record<string, string> = {
  ects: 'Brak ECTS lub sprzeczne wartości',
  classification: 'Brak klasyfikacji',
  variant: 'Brak wariantu',
  exam: 'Brak informacji o egzaminie',
};

function semesters(terms: number[]) {
  return terms.length ? 'sem. ' + terms.join(', ') : 'brak w planie';
}

function RuleDetails({ rule, result, name }: {
  rule: Requirement;
  result: RequirementResult;
  name: (uid: string) => string;
}) {
  const { deadline, prerequisite, missingData, contributingCourseUids } = result;
  return (
    <details className="requirement">
      <summary>
        <span className={'requirement-status ' + result.status}>{labels[result.status]}</span>
        <strong>{rule.title}</strong>
        {rule.severity === 'advisory' && <small>Informacyjne</small>}
        {deadline && <span>Najpóźniej w semestrze {deadline.maxSemester} · {
          deadline.firstSemester === null ? 'Brak w planie' : 'Pierwszy wpis w semestrze ' + deadline.firstSemester
        }</span>}
        {prerequisite && <span>{name(prerequisite.requiredCourseUid)} ({semesters(prerequisite.requiredSemesters)})
          {' → '}{name(prerequisite.targetCourseUid)} ({semesters(prerequisite.targetSemesters)})</span>}
        {!deadline && <span>{result.explanation}</span>}
      </summary>
      <div className="requirement-details">
        <p>{rule.description}</p>
        {deadline && <p>{result.explanation}</p>}
        {deadline && deadline.firstSemester !== null && <p>Pierwszy wpis · {name(deadline.courseUid)}</p>}
        {!deadline && !prerequisite && rule.kind !== 'manual-module' && (
          <p>Uwzględnione kursy · {contributingCourseUids.map(name).join(', ') || 'brak'}</p>
        )}
        {missingData.map(item => {
          const separator = item.indexOf(':');
          return <p key={item}>{missingLabels[item.slice(0, separator)]} · {name(item.slice(separator + 1))}</p>;
        })}
        <small>Źródło · {result.sourceReference}</small>
      </div>
    </details>
  );
}

type Draft = typeof programDrafts[number];

function Requirements({ draft, plan }: { draft: Draft; plan: Plan }) {
  const [filter, setFilter] = useState('');
  const { version, classifications } = draft;
  const cohort = version.cohortStartYears[0];
  const evaluation = useMemo(() => evaluateProgram({ plan, version, classifications, cohort }),
    [plan, version, classifications, cohort]);
  const names = new Map(classifications.map(item => [item.courseUid, item.notes]));
  for (const semester of plan.semesters) {
    for (const entry of semester.courses) names.set(entry.courseUid, entry.name);
  }
  const name = (uid: string) => names.get(uid) || uid;
  const rules = new Map(version.rules.map(rule => [rule.id, rule]));
  const visible = evaluation.results.filter(result => !filter || result.status === filter);
  return (
    <>
      <div className="requirements-toolbar">
        <span>Rocznik {cohort} · {version.id}</span>
        <strong className="draft-label">Wersja robocza</strong>
        <span>Wynik planu · {labels[evaluation.status]}</span>
        <label>Filtr <select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">Wszystkie ({evaluation.results.length})</option>
          {Object.entries(labels).map(([status, label]) => (
            <option key={status} value={status}>{label} ({evaluation.results.filter(r => r.status === status).length})</option>
          ))}
        </select></label>
      </div>
      <div className="requirements-list" tabIndex={0} role="region" aria-label="Wymagania programu">
        {visible.map(result => (
          <RuleDetails key={result.requirementId} rule={rules.get(result.requirementId)!} result={result} name={name} />
        ))}
        {!visible.length && <p>Brak wymagań z tym statusem.</p>}
      </div>
    </>
  );
}

export function RulesetSummary({ plan, onChange }: { plan: Plan; onChange: (versionId: string | null) => void }) {
  const [open, setOpen] = useState(true);
  const draft = programDrafts.find(item => item.version.id === plan.programVersionId);
  return (
    <section className="requirements" aria-label="Program studiów">
      <div className="requirements-toolbar">
        <label>Program <select value={plan.programVersionId || ''} onChange={event => {
          onChange(event.target.value || null);
          setOpen(true);
        }}>
          <option value="">Bez programu</option>
          {plan.programVersionId && !draft && <option disabled value={plan.programVersionId}>
            Niedostępna wersja · {plan.programVersionId}
          </option>}
          {programDrafts.map(({ program, version }) => (
            <option key={version.id} value={version.id}>
              {program.id === 'isim' ? 'ISIM' : program.name} · {version.cohortStartYears[0]} · wersja robocza
            </option>
          ))}
        </select></label>
        {draft && <button className="bp3-button bp3-small" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Ukryj wymagania' : 'Pokaż wymagania'}
        </button>}
        {draft && plan.semesters.length !== draft.program.durationSemesters &&
          <span role="status">Program trwa {draft.program.durationSemesters} semestrów. Plan ma {plan.semesters.length}.</span>}
      </div>
      {draft && open && <Requirements key={draft.version.id} draft={draft} plan={plan} />}
    </section>
  );
}
