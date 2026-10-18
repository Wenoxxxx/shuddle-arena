import { useEffect, useState } from 'react';
import { integrationApi } from './api';

export function useIntegrationStatus(key) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    integrationApi.status().then(({ data }) => { if (active) setEnabled(data[key] === true); })
      .catch(() => { if (active) setEnabled(false); });
    return () => { active = false; };
  }, [key]);
  return enabled;
}
