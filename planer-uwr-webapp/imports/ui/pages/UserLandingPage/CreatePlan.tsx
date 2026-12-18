import { Button, Card, Classes, Elevation, FormGroup } from '@blueprintjs/core';
import { Meteor } from 'meteor/meteor';
import { useTracker } from 'meteor/react-meteor-data';
import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { createPlan } from '../../../api/plans';
import { Rulesets } from '../../../api/rulesets';

export const CreatePlan = () => {
  const [planName, setPlanName] = useState('');
  const navigate = useNavigate();

  const rulesets = useTracker(() => {
    Meteor.subscribe('rulesets');
    return Rulesets.find().fetch();
  });

  return (
    <Card elevation={Elevation.TWO} style={{ minWidth: 300, maxWidth: 520 }}>
      <h2 style={{ textAlign: 'center', marginTop: 0 }}>Stwórz nowy plan</h2>
      <FormGroup label="Nazwa planu">
        <input
          className={Classes.INPUT}
          type="text"
          name="name"
          placeholder="Mój nowy plan"
          value={planName}
          minLength={4}
          maxLength={64}
          onChange={(e) => setPlanName(e.target.value)}
        />
      </FormGroup>
      <FormGroup label="Wybierz program studiów">
        {rulesets.map(({ name, semesterCount, _id }) => (
          <Card key={_id} style={{ marginBottom: 8 }}>
            <h3>
              {name} - ({semesterCount} semestrów)
            </h3>
            <Button
              disabled={planName.trim().length < 4 || !_id}
              intent="primary"
              onClick={() => {
                try {
                  const id = createPlan({ name: planName.trim(), rulesetId: _id! });
                  if (id) {
                    navigate(`/plan/${id}`);
                  }
                } catch (error) {
                  console.error('Nie udało się utworzyć planu.', error);
                }
              }}
            >
              Utwórz plan
            </Button>
          </Card>
        ))}
      </FormGroup>
    </Card>
  );
};
