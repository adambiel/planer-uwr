import { Meteor } from 'meteor/meteor';
import { useTracker } from 'meteor/react-meteor-data';
import React, { useMemo, useState } from 'react';
import { DragDropContext } from 'react-beautiful-dnd';
import { useParams } from 'react-router-dom';

import {
  addCourseImpl,
  moveCourseImpl,
  newId,
  planStorageError,
  Plan,
  Plans,
  removeCourseImpl,
  savePlan,
} from '/imports/api/plans';
import { CatalogRecords, catalogSubscription } from '../../../api/catalog';
import { CatalogRow, catalogRows } from '../../../domain/catalog/view';
import { selectCredits } from '../../../domain/plans/entries';
import { CourseEntry, sourceEntry } from '../../../domain/plans/schema';
import { CustomCourseForm } from './CustomCourseForm';
import { ListingWrapper } from './Listing/ListingWrapper';
import { SemestersWrapper } from './Semester/SemestersWrapper';
import { RulesetSummary } from './RulesetSummary';

export const PlanPage = () => {
  const { planId } = useParams();
  const [showTrash, setShowTrash] = useState(false);

  const plan = useTracker(() => (planId ? Plans.findOne(planId) : undefined), [planId]);

  const error = useTracker(() => planStorageError.get());
  const ready = useTracker(() => Meteor.subscribe(catalogSubscription).ready(), []);
  const rows = useTracker(() => catalogRows(CatalogRecords.find().fetch().map(item => item.record)), []);
  const byEdition = useMemo(() => new Map(rows.map(row => [row.uid, row])), [rows]);
  const known = useMemo(() => new Set(rows.flatMap(row => [row.uid, row.course.uid])), [rows]);
  if (!plan || !planId) {
    return <div role="alert">{error || 'Nie znaleziono planu.'}</div>;
  }

  const updatePlan = (updatedPlan: Plan | undefined) => {
    if (updatedPlan) {
      savePlan(updatedPlan);
    }
  };

  const add = (row: CatalogRow, semester: number, index: number) => {
    updatePlan(addCourseImpl(plan, sourceEntry(newId(), row.course, row.uid), semester, index));
  };
  const changeCredits = (entryId: string, selection?: CourseEntry['ectsSelection']) => {
    return savePlan(selectCredits(plan, entryId, selection));
  };

  return (
    <div className="plan-page">
      <DragDropContext
        onDragStart={(initial) => {
          if (initial.source.droppableId !== 'listing') {
            setShowTrash(true);
          }
        }}
        onDragEnd={(result) => {
          setShowTrash(false);
          if (!result.destination) {
            return;
          }

          const toColumn = parseInt(result.destination.droppableId, 10);
          const toIndex = result.destination.index;

          if (result.source.droppableId === 'listing') {
            const row = byEdition.get(result.draggableId.slice('listing-'.length));
            if (row) add(row, toColumn, toIndex);
            return;
          }

          const fromColumn = parseInt(result.source.droppableId, 10);
          const fromIndex = result.source.index;

          if (result.destination.droppableId === 'trash') {
            updatePlan(removeCourseImpl(plan, fromColumn, fromIndex));
            return;
          }

          updatePlan(
            moveCourseImpl(plan, fromColumn, toColumn, fromIndex, toIndex),
          );
        }}
      >
        <ListingWrapper rows={rows} ready={ready} showTrash={showTrash} semesterCount={plan.semesters.length}
          add={(row, semester) => add(row, semester, plan.semesters[semester - 1].courses.length)} />
        <SemestersWrapper known={known} ready={ready} semesters={plan.semesters}
          byEdition={byEdition} changeCredits={changeCredits} />
        <RulesetSummary plan={plan} onChange={programVersionId => updatePlan({ ...plan, programVersionId })}
          onConfirmation={savePlan} />
        <CustomCourseForm plan={plan} error={error} />
      </DragDropContext>
    </div>
  );
};
