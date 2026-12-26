import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { testCatalog } from '../api/catalog';
import { AppRouter } from './AppRouter';

export const App = () => (
  <React.StrictMode>
    <BrowserRouter>
      {testCatalog && <div className="catalog-notice" role="status">Katalog testowy · kompletność danych niepotwierdzona</div>}
      <AppRouter />
    </BrowserRouter>
  </React.StrictMode>
);
