import React, { useState } from 'react';
import { Button, HTMLSelect } from '@blueprintjs/core';
import { CatalogRow } from '../../../domain/catalog/view';
import { CourseEntry, MAX_ECTS } from '../../../domain/plans/schema';
import { CreditSource } from './CourseWrapper';

export type ChangeCredits = (entryId: string, selection?: CourseEntry['ectsSelection']) => boolean;

interface Props {
  entry: CourseEntry;
  row?: CatalogRow;
  changeCredits: ChangeCredits;
}

export const CreditEditor = ({ entry, row, changeCredits }: Props) => {
  const selection = entry.ectsSelection;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const options = row?.ects.options || [];
  const available = options.filter(option => option.value >= 0 && option.value <= MAX_ECTS);
  const optionExists = selection?.kind === 'source' && available.some(option => option.id === selection.optionId);
  const current = selection?.kind === 'source' ? (optionExists ? selection.optionId : 'saved') :
    selection?.kind === 'manual' ? 'manual' : '';
  const display = editing ? 'manual' : current;
  return (
    <div className="credit-editor">
      {row && <CreditSource row={row} />}
      {available.length !== options.length && <small>Wybierz wartość z zakresu 0–{MAX_ECTS} ECTS.</small>}
      <HTMLSelect aria-label={'ECTS · ' + entry.name} value={display} onChange={event => {
        const id = event.target.value;
        if (id === 'manual') {
          setValue(selection ? String(selection.value) : '');
          setEditing(true);
        } else if (id === '') {
          if (changeCredits(entry.entryId)) setEditing(false);
        } else {
          const option = available.find(item => item.id === id);
          if (option && row && changeCredits(entry.entryId, {
            kind: 'source', value: option.value, optionId: option.id, provenance: row.ects.provenance,
          })) setEditing(false);
        }
      }}>
        <option value="">Brak wyboru ECTS</option>
        {available.map(option => <option key={option.id} value={option.id}>{option.rawLabel} ECTS · źródło</option>)}
        {current === 'saved' && <option value="saved" disabled>{selection?.value} ECTS · zapisano wcześniej</option>}
        <option value="manual">Wartość ręczna</option>
      </HTMLSelect>
      {editing ? (
        <form onSubmit={event => {
          event.preventDefault();
          if (changeCredits(entry.entryId, { kind: 'manual', value: Number(value) })) setEditing(false);
        }}>
          <input type="number" step="any" min={0} max={MAX_ECTS} required className="bp3-input"
            aria-label="Własne ECTS" value={value} onChange={event => setValue(event.target.value)} />
          <Button type="submit" small>Zapisz</Button>
          <Button type="button" small onClick={() => setEditing(false)}>Anuluj</Button>
        </form>
      ) : selection?.kind === 'manual' && (
        <Button small onClick={() => { setValue(String(selection.value)); setEditing(true); }}>
          Zmień {selection.value.toLocaleString('pl-PL')} ECTS
        </Button>
      )}
    </div>
  );
};
