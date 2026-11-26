import Settings from '../views/Settings';
import RecoveryPage from './Recovery';

const recoveryTab = [{ value: 'recovery', label: 'Recover account', render: () => <RecoveryPage embedded /> }];

export default function PlayerSettings() {
  return <Settings extraTabs={recoveryTab} />;
}
