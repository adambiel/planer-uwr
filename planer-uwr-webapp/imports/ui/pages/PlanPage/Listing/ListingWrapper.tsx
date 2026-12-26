import { Button, HTMLSelect, Icon } from '@blueprintjs/core';
import React, { useMemo, useState } from 'react';
import { Draggable, Droppable } from 'react-beautiful-dnd';
import { CatalogFilter, CatalogRow, filterRows, termsFor } from '../../../../domain/catalog/view';
import { courseTypeById } from '../../../../utils';
import { CourseWrapper } from '../CourseWrapper';

const pageSize = 40;
const sources = [
  { label: 'Wszystkie źródła', value: '' },
  { label: 'Matematyka · USOSweb', value: 'uwr-usos' },
  { label: 'Informatyka · Zapisy', value: 'ii-enrolment' },
];

interface ListingWrapperProps {
  rows: CatalogRow[];
  ready: boolean;
  showTrash: boolean;
  semesterCount: number;
  add: (row: CatalogRow, semester: number) => void;
}

export const ListingWrapper = ({ rows, ready, showTrash, semesterCount, add }: ListingWrapperProps) => {
  const [filter, setFilter] = useState<CatalogFilter>({});
  const [limit, setLimit] = useState(pageSize);
  const [semester, setSemester] = useState(1);
  const sourceRows = useMemo(() => filterRows(rows, { provider: filter.provider }), [rows, filter.provider]);
  const terms = useMemo(() => termsFor(sourceRows), [sourceRows]);
  const types = useMemo(() => Array.from(new Set(sourceRows.flatMap(row =>
    row.courseType === undefined ? [] : [row.courseType]))), [sourceRows]);
  const tags = useMemo(() => Array.from(new Set(sourceRows.flatMap(row => row.tags)))
    .sort((a, b) => a - b), [sourceRows]);
  const credits = useMemo(() => Array.from(new Set(sourceRows.flatMap(row =>
    row.ects.options.map(option => option.value)))).sort((a, b) => a - b), [sourceRows]);
  const matches = useMemo(() => filterRows(sourceRows, filter), [sourceRows, filter]);
  const update = (patch: CatalogFilter) => {
    setFilter({ ...filter, ...patch });
    setLimit(pageSize);
  };

  return (
    <aside className="catalog-panel" aria-label="Katalog przedmiotów">
      <div className="listing-searchbar">
        <input className="bp3-input" type="search" aria-label="Szukaj przedmiotu"
          placeholder="Nazwa lub kod przedmiotu" value={filter.query || ''}
          onChange={event => update({ query: event.target.value })} />
        <HTMLSelect aria-label="Źródło" options={sources} value={filter.provider || ''}
          onChange={event => update({
            provider: (event.target.value || undefined) as CatalogFilter['provider'],
            term: undefined, courseType: undefined, credits: undefined, tag: undefined, discipline: undefined,
          })} />
        <HTMLSelect aria-label="Termin oferty" options={['Wszystkie terminy', ...terms]}
          value={filter.term || 'Wszystkie terminy'}
          onChange={event => update({ term: event.target.selectedIndex ? event.target.value : undefined })} />
        <details>
          <summary>Więcej filtrów</summary>
          <HTMLSelect aria-label="Dyscyplina" value={filter.discipline || ''}
            options={[{ value: '', label: 'Wszystkie dyscypliny' }, { value: 'computer-science', label: 'Informatyka' },
              { value: 'mathematics', label: 'Matematyka' }, { value: 'unknown', label: 'Brak oznaczenia dyscypliny' }]}
            onChange={event => update({ discipline: (event.target.value || undefined) as CatalogFilter['discipline'] })} />
          <HTMLSelect aria-label="Egzamin" value={filter.exam === undefined ? '' : String(filter.exam)}
            options={[{ value: '', label: 'Dowolne zaliczenie' }, { value: 'true', label: 'Egzamin' },
              { value: 'false', label: 'Bez egzaminu' }]}
            onChange={event => update({ exam: event.target.value === '' ? undefined : event.target.value === 'true' })} />
          <HTMLSelect aria-label="ECTS w źródle" value={filter.credits ?? ''}
            options={[{ value: '', label: 'Dowolne ECTS' }, ...credits.map(value => ({ value, label: value + ' ECTS' }))]}
            onChange={event => update({ credits: event.target.value === '' ? undefined : Number(event.target.value) })} />
          {types.length > 0 && <HTMLSelect aria-label="Typ zajęć" value={filter.courseType ?? ''}
            options={[{ value: '', label: 'Wszystkie typy' }, ...types.map(value => ({
              value, label: courseTypeById[value]?.fullName || 'Typ ' + value,
            }))]}
            onChange={event => update({ courseType: event.target.value === '' ? undefined : Number(event.target.value) })} />}
          {tags.length > 0 && <HTMLSelect aria-label="Tag II" value={filter.tag ?? ''}
            options={[{ value: '', label: 'Wszystkie tagi II' }, ...tags.map(value => ({
              value, label: 'Tag II ' + value,
            }))]}
            onChange={event => update({ tag: event.target.value === '' ? undefined : Number(event.target.value) })} />}
          <Button minimal onClick={() => { setFilter({}); setLimit(pageSize); }}>Wyczyść filtry</Button>
        </details>
        <label>Dodaj do <HTMLSelect aria-label="Semestr docelowy" value={semester}
          options={Array.from({ length: semesterCount }, (_, index) => ({
            value: index + 1, label: 'semestru ' + (index + 1),
          }))} onChange={event => setSemester(Number(event.target.value))} /></label>
        <small aria-live="polite">{ready ? 'Edycje: ' + matches.length : 'Wczytywanie katalogu…'}</small>
      </div>
      <div className="listing-results">
        <Droppable droppableId="listing" isDropDisabled>
          {provided => (
            <div className="listing-results-inner" ref={provided.innerRef} {...provided.droppableProps}>
              <Droppable droppableId="trash" isDropDisabled={!showTrash}>
                {trash => (
                  <div className="trash" style={{ visibility: showTrash ? 'visible' : 'hidden' }}
                    ref={trash.innerRef} {...trash.droppableProps}>
                    <div className="trash-icon"><Icon icon="trash" size={64} />
                      <div className="trash-title">Przeciągnij tutaj, aby usunąć</div>
                    </div>
                    {trash.placeholder}
                  </div>
                )}
              </Droppable>
              {ready && !matches.length && <p>{rows.length ? 'Brak wyników dla tych filtrów.' : 'Brak danych katalogu.'}</p>}
              {matches.slice(0, limit).map((row, index) => (
                <Draggable key={row.uid} draggableId={'listing-' + row.uid} index={index}>
                  {drag => <CourseWrapper row={row} provided={drag} add={() => add(row, semester)} />}
                </Draggable>
              ))}
              {provided.placeholder}
              {matches.length > limit && <Button fill onClick={() => setLimit(limit + pageSize)}>Pokaż więcej</Button>}
            </div>
          )}
        </Droppable>
      </div>
    </aside>
  );
};
