import React from 'react';
import { CatalogRow } from '../../../../domain/catalog/view';
import { ChangeCredits, CreditEditor } from '../CreditEditor';
import { CourseSource } from '../CourseWrapper';
import { Draggable, Droppable } from 'react-beautiful-dnd';
import { isUnresolved, Semester } from '../../../../domain/plans/schema';

const formatCredits = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 8 });

interface SemesterWrapperProps {
  semester: Semester;
  known: Set<string>;
  byEdition: Map<string, CatalogRow>;
  changeCredits: ChangeCredits;
  ready: boolean;
  ects: number;
  missing: number;
  totalEcts: number;
}

export const SemesterWrapper = React.memo(({
  semester, known, ready, ects, missing, totalEcts, byEdition, changeCredits,
}: SemesterWrapperProps) => {
  return (
    <>
      <div className="semester-heading">
        <div className="semester-title">Semestr {semester.semesterNumber}</div>
        <div>
          <div className="ects">{formatCredits.format(ects)}</div>
          <div className="desc">ECTS w tym semestrze</div>
        </div>
        <div>
          <div className="ects">{formatCredits.format(totalEcts)}</div>
          <div className="desc">ECTS do tej pory</div>
        </div>
        {missing > 0 && <div>Bez wybranych ECTS: {missing}</div>}
      </div>
      <Droppable droppableId={semester.semesterNumber.toString()}>
        {(provided) => (
          <div
            className="semester-wrapper"
            ref={provided.innerRef}
            {...provided.droppableProps}
          >
            {semester.courses.length ? (
              semester.courses.map((course, courseIndex) => {
                const row = course.editionUid ? byEdition.get(course.editionUid) : undefined;
                const current = row?.course.uid === course.courseUid ? row : undefined;
                return (
                  <Draggable
                    draggableId={course.entryId}
                    index={courseIndex}
                    key={course.entryId}
                  >
                    {(provided) => (
                      <div className="course-wrapper" ref={provided.innerRef}
                        {...provided.draggableProps} {...provided.dragHandleProps}>
                        <div className="course-wrapper-inner">
                          <div className="course-title">{course.name}</div>
                          {current && <CourseSource row={current} />}
                          {course.courseUid.startsWith('manual:') ? <div>Przedmiot własny</div> :
                            ready && isUnresolved(course, known) &&
                            <div>Poza aktualnym katalogiem</div>}
                          <CreditEditor entry={course} row={current} changeCredits={changeCredits} />
                        </div>
                      </div>
                    )}
                  </Draggable>
                );
              })
            ) : (
              <span className="empty-semester">Brak przedmiotów</span>
            )}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </>
  );
});
