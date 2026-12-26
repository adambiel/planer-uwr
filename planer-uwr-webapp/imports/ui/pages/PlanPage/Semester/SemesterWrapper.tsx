import React from 'react';
import { Draggable, Droppable } from 'react-beautiful-dnd';
import { isUnresolved, Semester } from '../../../../domain/plans/schema';

const formatCredits = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 8 });

interface SemesterWrapperProps {
  semester: Semester;
  known: Set<string>;
  ready: boolean;
  ects: number;
  missing: number;
  totalEcts: number;
}

export const SemesterWrapper = React.memo(({
  semester, known, ready, ects, missing, totalEcts,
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
              semester.courses.map((course, courseIndex) => (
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
                        <span>{course.ectsSelection ? formatCredits.format(course.ectsSelection.value) + ' ECTS' : 'Brak wyboru ECTS'}</span>
                        {course.courseUid.startsWith('manual:') ? <div>Przedmiot własny</div> :
                          ready && isUnresolved(course, known) &&
                          <div>Poza aktualnym katalogiem</div>}
                      </div>
                    </div>
                  )}
                </Draggable>
              ))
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
