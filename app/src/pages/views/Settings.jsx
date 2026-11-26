import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { ACCOUNT_TABS, AccountSection } from '../../components/shared/AccountSettings';

/**
 * Account settings for every non-superadmin role: security, appearance and about.
 * `extraTabs` adds role-only sections as `{ value, label, render }`.
 */
export default function Settings({ extraTabs = [] }) {
  const tabs = [...ACCOUNT_TABS, ...extraTabs];
  const [tab, setTab] = useTabParam('tab', 'security');
  const current = tabs.find(item => item.value === tab) ?? tabs[0];
  return (
    <Page className="mx-auto max-w-4xl">
      <PageHeader title="Settings" description="Your password, appearance and account tools." />
      <SubTabs tabs={tabs} value={current.value} onChange={setTab} label="Settings sections" />
      {current.render ? current.render() : <AccountSection tab={current.value} />}
    </Page>
  );
}
