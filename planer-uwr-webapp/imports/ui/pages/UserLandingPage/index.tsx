import React from 'react';
import { CreatePlan } from './CreatePlan';
import { UserPlans } from './UserPlans';

export const UserLandingPage = () => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'space-evenly',
      alignItems: 'flex-start',
      flexWrap: 'wrap',
      gap: 24,
      padding: '4vh 2vw',
      minHeight: '90vh',
    }}
  >
    <UserPlans />
    <CreatePlan />
  </div>
);
