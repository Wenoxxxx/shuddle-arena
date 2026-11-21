import CourtsBoard from '../../components/shared/CourtsBoard';
import { adminApi } from '../../lib/api';

const api = {
  list: async () => (await adminApi.courts()).data.courts,
  create: adminApi.createCourt,
  setRate: adminApi.setCourtRate,
  setAllRates: adminApi.setAllCourtRates,
  setStatus: adminApi.setCourtStatus,
};

export default function CourtsPage() {
  return <CourtsBoard api={api} description="Manage playable courts and take them offline for maintenance." />;
}
