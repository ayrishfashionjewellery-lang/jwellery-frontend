import { createContext, useContext } from 'react';

export const BusinessAdapterContext = createContext(null);

export function useBusinessAdapter() {
  const ctx = useContext(BusinessAdapterContext);
  if (!ctx) {
    throw new Error('useBusinessAdapter must be used within a DataAdapterProvider');
  }
  return ctx;
}
