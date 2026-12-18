import { Button, Card, Elevation } from '@blueprintjs/core';
import { useTracker } from 'meteor/react-meteor-data';
import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { exportPlans, importPlans, Plans } from '../../../api/plans';

export const UserPlans = () => {
  const plans = useTracker(() => Plans.find({}, { sort: { name: 1 } }).fetch());
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');

  const downloadPlans = () => {
    const blob = new Blob([exportPlans()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'planer-uwr-plany.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Plany zostały wyeksportowane.');
  };

  const readPlans = async (file?: File) => {
    if (!file) {
      return;
    }
    try {
      const contents = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Nie udało się odczytać pliku.'));
          }
        };
        reader.onerror = () => reject(reader.error || new Error('Błąd odczytu pliku.'));
        reader.readAsText(file);
      });
      const count = importPlans(contents);
      setMessage(`Zaimportowano ${count} planów.`);
    } catch (error) {
      console.error('Nie udało się zaimportować planów.', error);
      setMessage('Nie udało się zaimportować pliku. Upewnij się, że pochodzi z Planera UWr.');
    } finally {
      if (fileInput.current) {
        fileInput.current.value = '';
      }
    }
  };

  return (
    <Card elevation={Elevation.TWO} style={{ minWidth: 300, maxWidth: 520 }}>
      <h2 style={{ textAlign: 'center', marginTop: 0 }}>Twoje plany</h2>
      {plans.length === 0 ? (
        <p>Nie masz jeszcze żadnych planów.</p>
      ) : (
        plans.map((plan) => (
          <Link to={`/plan/${plan._id}`} key={plan._id}>
            <Card style={{ marginBottom: 8 }}>
              <h3>{plan.name}</h3>
            </Card>
          </Link>
        ))
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
        <Button icon="export" onClick={downloadPlans} disabled={plans.length === 0}>
          Eksportuj JSON
        </Button>
        <Button icon="import" onClick={() => fileInput.current?.click()}>
          Importuj JSON
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={(event) => void readPlans(event.target.files?.[0])}
        />
      </div>
      {message && <p style={{ marginBottom: 0, marginTop: 12 }}>{message}</p>}
    </Card>
  );
};
