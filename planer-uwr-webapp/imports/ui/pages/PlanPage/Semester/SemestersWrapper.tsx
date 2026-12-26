import React from 'react';
import { CatalogRow } from '../../../../domain/catalog/view';
import type { ChangeCredits } from '../CreditEditor';
import { Semester, summarizeEcts } from '../../../../domain/plans/schema';
import { SemesterWrapper } from './SemesterWrapper';

interface SemestersWrapperProps {
  known: Set<string>;
  byEdition: Map<string, CatalogRow>;
  changeCredits: ChangeCredits;
  ready: boolean;
  semesters: Semester[];
}

export const SemestersWrapper = React.memo(({ known, ready, semesters, byEdition, changeCredits }: SemestersWrapperProps) => {
  let total = 0;
  return (
    <div className="semesters-wrapper">
      {semesters.map(semester => {
        const { total: ects, missing } = summarizeEcts([semester]);
        total += ects;
        return (
          <SemesterWrapper key={semester.semesterNumber} semester={semester}
            known={known} ready={ready} byEdition={byEdition} changeCredits={changeCredits} ects={ects} missing={missing} totalEcts={total} />
        );
      })}
    </div>
  );
});
