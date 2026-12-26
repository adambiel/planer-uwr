import React, { useState } from 'react';
import { Button, Classes } from '@blueprintjs/core';
import { MAX_ECTS, summarizeEcts } from '../../../domain/plans/schema';
import { addCustomCourse, Plan } from '../../../api/plans';

export const CustomCourseForm = ({ plan, error }: { plan: Plan; error: string | null }) => {
  const summary = summarizeEcts(plan.semesters);
  const [name, setName] = useState('');
  const [credits, setCredits] = useState('');
  const [semester, setSemester] = useState(1);
  return (
    <form style={{ gridColumn: '1 / -1', padding: 8 }} onSubmit={event => {
      event.preventDefault();
      if (addCustomCourse(plan, semester, name, credits === '' ? undefined : Number(credits))) {
        setName('');
        setCredits('');
      }
    }}>
      <h3>{plan.name}</h3>
      <p>Razem: {summary.total.toLocaleString('pl-PL', { maximumFractionDigits: 8 })} ECTS · Bez wyboru: {summary.missing}</p>
      <label>Przedmiot własny <input required maxLength={512} className={Classes.INPUT}
        value={name} onChange={event => setName(event.target.value)} /></label>
      <label> Semestr <select className={Classes.INPUT} value={semester} onChange={event => setSemester(Number(event.target.value))}>
        {plan.semesters.map(({ semesterNumber }) =>
          <option key={semesterNumber} value={semesterNumber}>{semesterNumber}</option>)}
      </select></label>
      <label> ECTS (opcjonalnie) <input className={Classes.INPUT} type="number" step="any" min={0} max={MAX_ECTS}
        value={credits} onChange={event => setCredits(event.target.value)} /></label>
      <Button type="submit" disabled={!name.trim()}>Dodaj przedmiot</Button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
};
