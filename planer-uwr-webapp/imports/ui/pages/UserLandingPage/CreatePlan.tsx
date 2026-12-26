import { Button, Card, Classes, Elevation, FormGroup } from '@blueprintjs/core';
import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { createPlan } from '../../../api/plans';

export const CreatePlan = () => {
  const [name, setName] = useState('');
  const [semesterCount, setSemesterCount] = useState(6);
  const navigate = useNavigate();

  return (
    <Card elevation={Elevation.TWO} style={{ minWidth: 300, maxWidth: 520 }}>
      <h2>Stwórz nowy plan</h2>
      <form onSubmit={event => {
        event.preventDefault();
        const id = createPlan({ name, semesterCount });
        if (id) navigate('/plan/' + id);
      }}>
        <FormGroup label="Nazwa planu" labelFor="plan-name">
          <input id="plan-name" className={Classes.INPUT} required minLength={4} maxLength={64}
            value={name} onChange={event => setName(event.target.value)} />
        </FormGroup>
        <FormGroup label="Liczba semestrów" labelFor="semester-count">
          <input id="semester-count" className={Classes.INPUT} type="number" required min={1} max={30}
            value={semesterCount || ''} onChange={event => setSemesterCount(Number(event.target.value))} />
        </FormGroup>
        <Button type="submit" disabled={name.trim().length < 4} intent="primary">Utwórz plan</Button>
      </form>
    </Card>
  );
};
