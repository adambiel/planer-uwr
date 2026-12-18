import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { UserLandingPage } from './pages/UserLandingPage';
import { PlanPage } from './pages/PlanPage';

export const AppRouter = () => (
  <Routes>
    <Route path="/" element={<UserLandingPage />} />
    <Route path="/plan/:planId" element={<PlanPage />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);
