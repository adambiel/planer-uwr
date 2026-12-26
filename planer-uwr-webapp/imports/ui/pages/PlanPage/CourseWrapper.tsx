import React from 'react';
import { Button } from '@blueprintjs/core';
import { DraggableProvided } from 'react-beautiful-dnd';
import { CatalogRow } from '../../../domain/catalog/view';
import { courseTypeById } from '../../../utils';

const statuses: Record<string, string> = {
  IN_OFFER: 'W ofercie', IN_VOTE: 'Głosowanie', WITHDRAWN: 'Wycofany',
};

export function CourseSource({ row }: { row: CatalogRow }) {
  const math = row.course.provider === 'uwr-usos';
  return (
    <div className="course-source">
      <span>{math ? 'IM · USOSweb' : 'II · Zapisy'} · {row.term}</span>
      {row.sourceUrl && <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer">Źródło</a>}
    </div>
  );
}

export function CreditSource({ row }: { row: CatalogRow }) {
  const { ects } = row;
  const scope = ects.sourceScope === 'course' ? 'kursu' : 'edycji';
  return (
    <div className="credit-source">
      ECTS {scope}: {ects.rawValue || 'brak danych'}
      {ects.sourceStatus === 'reported' && <small>Wartość źródłowa · wymaga potwierdzenia</small>}
      {ects.sourceStatus === 'unparsed' && <small>Wpisz wartość ręcznie</small>}
    </div>
  );
}

interface CourseWrapperProps {
  row: CatalogRow;
  provided: DraggableProvided;
  add: () => void;
}

export const CourseWrapper = ({ row, provided, add }: CourseWrapperProps) => (
  <article className="course-wrapper" ref={provided.innerRef} {...provided.draggableProps} {...provided.dragHandleProps}>
    <div className="course-wrapper-inner">
      <div className="course-title">{row.course.name}</div>
      <CourseSource row={row} />
      <CreditSource row={row} />
      <div className="course-actions">
        <Button small onClick={add} aria-label={'Dodaj ' + row.course.name + ' · ' + row.term}>Dodaj</Button>
        <span>{row.status ? statuses[row.status] : row.exam === true ? 'Egzamin' : ''}</span>
      </div>
      <details>
        <summary>Szczegóły</summary>
        <div>{row.course.externalId}</div>
        <div>Dyscyplina: {row.discipline === 'mathematics' ? 'Matematyka' :
          row.discipline === 'computer-science' ? 'Informatyka' : 'brak oznaczenia'}</div>
        {row.tags.length > 0 && <div>Tagi II: {row.tags.join(', ')}</div>}
        {row.period && <div>{row.period}</div>}
        {row.courseType !== undefined && <div>{courseTypeById[row.courseType]?.fullName}</div>}
        <div>{row.hours || 'Brak danych o godzinach'}</div>
        <div>{row.assessment || (row.exam === null ? 'Brak danych o egzaminie' : row.exam ? 'Egzamin' : 'Bez egzaminu')}</div>
        <p>{row.description || 'Brak opisu'}</p>
      </details>
    </div>
  </article>
);
