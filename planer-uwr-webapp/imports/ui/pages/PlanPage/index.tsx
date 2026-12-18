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
import { Rulesets } from '../../../api/rulesets';
import { ListingWrapper } from './Listing/ListingWrapper';
import { RulesetSummary } from './RulesetSummary';
import { SemestersWrapper } from './Semester/SemestersWrapper';

export const PlanPage = () => {
  const { planId } = useParams();
  const [showTrash, setShowTrash] = useState(false);

  const plan = useTracker(() => (planId ? Plans.findOne(planId) : undefined), [planId]);

  const [ruleset, rulesetReady] = useTracker(() => {
    const subscription = Meteor.subscribe('rulesets');
    return [
      plan ? Rulesets.findOne(plan.rulesetId) : undefined,
      subscription.ready(),
    ] as const;
  }, [plan?.rulesetId]);

  const coursesReady = useTracker(() => Meteor.subscribe('courses').ready(), []);

  const allCourses = useTracker(
    () => Object.fromEntries(
      Courses.find()
        .fetch()
        .map((course) => [course.id, course]),
    ),
    [],
  );

  if (!coursesReady || !rulesetReady) {
    return <div>Wczytywanie planu...</div>;
  }

  if (!plan || !ruleset || !planId) {
    return <div>Nie znaleziono planu :(</div>;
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
            updatePlan(addCourseImpl(plan, course, toColumn, toIndex));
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
        <SemestersWrapper courses={allCourses} semesters={plan.semesters} />
        <RulesetSummary ruleset={ruleset} planId={plan._id!} />
      </DragDropContext>
    </div>
  );
};
