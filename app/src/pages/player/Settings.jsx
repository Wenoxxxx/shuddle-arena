import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import RecoveryPage from './Recovery';

export default function PlayerSettings() {
  const [tab, setTab] = useTabParam('tab', 'recovery');

  return (
    <Page>
      <PageHeader eyebrow="Account" title="Settings" description="Manage your account settings." />
      <SubTabs
        tabs={[{ value: 'recovery', label: 'Recover account' }]}
        value={tab}
        onChange={setTab}
        label="Settings sections"
      />
      {tab === 'recovery' ? <RecoveryPage embedded /> : null}
    </Page>
  );
}
