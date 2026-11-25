import { Building2, CalendarDays, CalendarPlus, ChartNoAxesColumn, ClipboardCheck, ClipboardList, Crown, DollarSign, FileText, Home, KeyRound, LayoutDashboard, Medal, Network, Radio, Settings, ShieldAlert, ShieldCheck, Star, Swords, Trophy, UserCircle, Users, Wallet } from 'lucide-react';

// A category with several pages becomes a sidebar dropdown and needs an icon; a one-page category is a plain link.
const superadminNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Management', icon: Building2, items: [
    { name: 'Users', segment: 'users', icon: Users },
    { name: 'Recovery', segment: 'recovery', icon: KeyRound },
    { name: 'Staff oversight', segment: 'staff', icon: ClipboardCheck },
    { name: 'Courts', segment: 'courts', icon: Home },
    { name: 'Problems', segment: 'problems', icon: ShieldAlert },
    { name: 'Tournaments', segment: 'tournaments', icon: Trophy },
  ] },
  { label: 'Insights', icon: ChartNoAxesColumn, items: [{ name: 'Reports', segment: 'reports', icon: FileText }, { name: 'Audit history', segment: 'audit', icon: ClipboardList }] },
  { label: 'Account', icon: UserCircle, items: [
    { name: 'Settings', segment: 'settings', icon: Settings },
    { name: 'Profile', segment: 'profile', icon: UserCircle },
  ] },
];

const courtOwnerNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Finance', items: [{ name: 'Earnings', segment: 'earnings', icon: DollarSign }] },
  { label: 'Facility', icon: Home, items: [{ name: 'My Courts', segment: 'courts', icon: Home }, { name: 'Staff', segment: 'staff', icon: Users }] },
  { label: 'Operations', icon: CalendarDays, items: [
    { name: 'Bookings', segment: 'bookings', icon: ClipboardCheck },
    { name: 'Schedule', segment: 'schedule', icon: CalendarDays },
  ] },
  { label: 'Account', icon: UserCircle, items: [
    { name: 'Settings', segment: 'settings', icon: Settings },
    { name: 'Profile', segment: 'profile', icon: UserCircle },
  ] },
];

const staffNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Operations', icon: CalendarDays, items: [
    { name: 'Check-in & Schedules', segment: 'schedule', icon: CalendarDays },
    { name: 'Courts', segment: 'courts', icon: Home },
    { name: 'Problems', segment: 'problems', icon: ShieldAlert },
  ] },
  { label: 'People', icon: Users, items: [
    { name: 'Members', segment: 'members', icon: Users },
    { name: 'Verifications', segment: 'verifications', icon: ShieldCheck },
  ] },
  { label: 'Insights', items: [{ name: 'Reports', segment: 'reports', icon: FileText }] },
  { label: 'Account', icon: UserCircle, items: [
    { name: 'Settings', segment: 'settings', icon: Settings },
    { name: 'Profile', segment: 'profile', icon: UserCircle },
  ] },
];

const organizerNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Events', icon: Trophy, items: [
    { name: 'Tournaments', segment: 'tournaments', icon: Trophy },
    { name: 'Registrations', segment: 'registrations', icon: ClipboardList },
    { name: 'Payments', segment: 'payments', icon: Wallet },
  ] },
  { label: 'Competition', icon: Swords, items: [
    { name: 'Draws', segment: 'brackets', icon: Network },
    { name: 'Schedule', segment: 'schedule', icon: CalendarDays },
    { name: 'Matches', segment: 'matches', icon: Swords },
  ] },
  { label: 'People', items: [{ name: 'Players', segment: 'players', icon: Users }] },
  { label: 'Insights', items: [{ name: 'Reports', segment: 'reports', icon: FileText }] },
  { label: 'Account', icon: UserCircle, items: [
    { name: 'Settings', segment: 'settings', icon: Settings },
    { name: 'Profile', segment: 'profile', icon: UserCircle },
  ] },
];

const playerNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Play', icon: CalendarDays, items: [
    { name: 'Book a Court', segment: 'book', icon: CalendarPlus },
    { name: 'My Bookings', segment: 'bookings', icon: ClipboardCheck },
  ] },
  { label: 'Compete', icon: Trophy, items: [
    { name: 'Tournaments', segment: 'tournaments', icon: Trophy },
    { name: 'My Entries', segment: 'entries', icon: ClipboardList },
    { name: 'Matches', segment: 'matches', icon: Swords },
    { name: 'Live Scores', segment: 'live', icon: Radio },
    { name: 'History', segment: 'history', icon: Medal },
  ] },
  { label: 'Community', icon: Users, items: [
    { name: 'Organizer', segment: 'organizer', icon: Crown },
    { name: 'Umpire', segment: 'umpire', icon: ClipboardCheck },
    { name: 'Reviews', segment: 'reviews', icon: Star },
  ] },
  { label: 'Account', icon: UserCircle, items: [
    { name: 'Settings', segment: 'settings', icon: Settings },
    { name: 'Profile', segment: 'profile', icon: UserCircle },
  ] },
];

export const roleConfig = {
  superadmin: {
    label: 'Superadmin',
    homePath: '/superadmin/dashboard',
    searchPlaceholder: 'Search users, courts, tournaments...',
    navigationGroups: superadminNavigationGroups,
  },
  courtOwner: {
    label: 'Court owner',
    homePath: '/court-owner/dashboard',
    searchPlaceholder: 'Search bookings, courts, members...',
    navigationGroups: courtOwnerNavigationGroups,
  },
  staff: {
    label: 'Staff',
    homePath: '/staff/dashboard',
    searchPlaceholder: 'Search members, bookings, courts...',
    navigationGroups: staffNavigationGroups,
  },
  organizer: {
    label: 'Organizer',
    homePath: '/organizer/dashboard',
    searchPlaceholder: 'Search tournaments, players, matches...',
    navigationGroups: organizerNavigationGroups,
  },
  player: {
    label: 'Player',
    homePath: '/player/dashboard',
    searchPlaceholder: 'Search pages...',
    navigationGroups: playerNavigationGroups,
    mobileTabs: [
      { to: '/player/dashboard', label: 'Home', icon: LayoutDashboard },
      { to: '/player/book', label: 'Book', icon: CalendarPlus },
      { to: '/player/tournaments', label: 'Compete', icon: Trophy },
      { to: '/player/matches', label: 'Matches', icon: Swords },
      { to: '/player/entries', label: 'Entries', icon: ClipboardList },
    ],
  },
};

/** Sidebar group label for a dashboard URL, or undefined when the page is not in the sidebar. */
export function pageCategory(pathname) {
  const [, base, segment] = pathname.split('/');
  const config = Object.values(roleConfig).find(({ homePath }) => homePath.startsWith(`/${base}/`));
  return config?.navigationGroups.find(({ items }) => items.some(item => item.segment === segment))?.label;
}

export function getRoleConfig(role) {
  const config = roleConfig[role];

  if (!config) {
    throw new Error(`Unknown dashboard role: ${role}`);
  }

  return config;
}
