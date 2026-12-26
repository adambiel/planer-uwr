import React from 'react';
import { Semester, summarizeEcts } from '../../../../domain/plans/schema';
import { SemesterWrapper } from './SemesterWrapper';

interface SemestersWrapperProps {
  known: Set<string>;
  ready: boolean;
  semesters: Semester[];
}

export const SemestersWrapper = React.memo(({ known, ready, semesters }: SemestersWrapperProps) => {
  let total = 0;
  return (
    <div className="semesters-wrapper">
      {semesters.map(semester => {
        const { total: ects, missing } = summarizeEcts([semester]);
        total += ects;
        return (
          <SemesterWrapper key={semester.semesterNumber} semester={semester}
            known={known} ready={ready} ects={ects} missing={missing} totalEcts={total} />
        );
      })}
    </div>
  );
});
