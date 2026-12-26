import { Meteor } from 'meteor/meteor';
import { useTracker } from 'meteor/react-meteor-data';
import React, { useState } from 'react';
import { DragDropContext } from 'react-beautiful-dnd';
import { useParams } from 'react-router-dom';

import { Courses } from '/imports/api/courses';
import {
  addCourseImpl,
  moveCourseImpl,
  Plan,
  Plans,
  removeCourseImpl,
  savePlan,
} from '/imports/api/plans';
import { CatalogRecords } from '../../../api/catalog';
import { sourceEntry } from '../../../domain/plans/schema';
import { newId, planStorageError } from '../../../api/plans';
import { CustomCourseForm } from './CustomCourseForm';
import { ListingWrapper } from './Listing/ListingWrapper';
import { SemestersWrapper } from './Semester/SemestersWrapper';

export const PlanPage = () => {
  const { planId } = useParams();
  const [showTrash, setShowTrash] = useState(false);

  const plan = useTracker(() => (planId ? Plans.findOne(planId) : undefined), [planId]);

  const error = useTracker(() => planStorageError.get());
  const ready = useTracker(() => Meteor.subscribe('catalog.active').ready(), []);
  const known = useTracker(() => new Set(CatalogRecords.find().fetch().map(item => item.record.uid)), []);
  useTracker(() => Meteor.subscribe('courses').ready(), []);
  if (!plan || !planId) {
    return <div role="alert">{error || 'Nie znaleziono planu.'}</div>;
  }

  const updatePlan = (updatedPlan: Plan | undefined) => {
    if (updatedPlan) {
      savePlan(updatedPlan);
    }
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
            const courseId = result.draggableId.split('-').slice(1).join('-');
            const course = Courses.findOne(courseId);
            if (!course) {
              return;
            }
            const entry = sourceEntry(newId(), { uid: 'ii-enrolment:' + course.id, name: course.name });
            updatePlan(addCourseImpl(plan, entry, toColumn, toIndex));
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
        <ListingWrapper showTrash={showTrash} />
        <SemestersWrapper known={known} ready={ready} semesters={plan.semesters} />
        <CustomCourseForm plan={plan} error={error} />
      </DragDropContext>
    </div>
  );
};
