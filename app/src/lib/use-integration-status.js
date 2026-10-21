import { useEffect, useState } from 'react';
import { integrationApi } from './api';

export function useIntegrationStatus(key, initialValue = false) {
  const [enabled, setEnabled] = useState(initialValue);
  useEffect(() => {
    let active = true;
    integrationApi.status().then(({ data }) => { if (active) setEnabled(data[key] === true); })
      .catch(() => { if (active) setEnabled(false); });
    return () => { active = false; };
  }, [key]);
  return enabled;
}
