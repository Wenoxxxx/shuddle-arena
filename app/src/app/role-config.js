import { CalendarDays, CalendarPlus, ClipboardCheck, ClipboardList, Crown, DollarSign, FileText, Home, KeyRound, LayoutDashboard, Medal, Network, Radio, Settings, ShieldAlert, ShieldCheck, Star, Swords, Trophy, UserCircle, Users, Wallet } from 'lucide-react';

const superadminNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Management', items: [
    { name: 'Users', segment: 'users', icon: Users },
    { name: 'Recovery', segment: 'recovery', icon: KeyRound },
    { name: 'Staff oversight', segment: 'staff', icon: ClipboardCheck },
    { name: 'Courts', segment: 'courts', icon: Home },
    { name: 'Problems', segment: 'problems', icon: ShieldAlert },
    { name: 'Tournaments', segment: 'tournaments', icon: Trophy },
  ] },
  { label: 'Insights', items: [{ name: 'Reports', segment: 'reports', icon: FileText }, { name: 'Audit history', segment: 'audit', icon: ClipboardList }] },
  { label: 'Account', items: [
    { name: 'Settings', segment: 'settings', icon: Settings },
    { name: 'Profile', segment: 'profile', icon: UserCircle },
  ] },
];

const courtOwnerNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Finance', items: [{ name: 'Earnings', segment: 'earnings', icon: DollarSign }] },
  { label: 'Facility', items: [{ name: 'My Courts', segment: 'courts', icon: Home }, { name: 'Staff', segment: 'staff', icon: Users }] },
  { label: 'Operations', items: [
    { name: 'Bookings', segment: 'bookings', icon: ClipboardCheck },
    { name: 'Schedule', segment: 'schedule', icon: CalendarDays },
  ] },
  { label: 'Account', items: [
    { name: 'Settings', segment: 'settings', icon: Settings },
    { name: 'Profile', segment: 'profile', icon: UserCircle },
  ] },
];

const staffNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Operations', items: [
    { name: 'Check-in & Schedules', segment: 'schedule', icon: CalendarDays },
    { name: 'Courts', segment: 'courts', icon: Home },
    { name: 'Problems', segment: 'problems', icon: ShieldAlert },
  ] },
  { label: 'People', items: [
    { name: 'Members', segment: 'members', icon: Users },
    { name: 'Verifications', segment: 'verifications', icon: ShieldCheck },
  ] },
  { label: 'Insights', items: [{ name: 'Reports', segment: 'reports', icon: FileText }] },
  { label: 'Account', items: [
    { name: 'Settings', segment: 'settings', icon: Settings },
    { name: 'Profile', segment: 'profile', icon: UserCircle },
  ] },
];

const organizerNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Events', items: [
    { name: 'Tournaments', segment: 'tournaments', icon: Trophy },
    { name: 'Registrations', segment: 'registrations', icon: ClipboardList },
    { name: 'Payments', segment: 'payments', icon: Wallet },
  ] },
  { label: 'Competition', items: [
    { name: 'Draws', segment: 'brackets', icon: Network },
    { name: 'Schedule', segment: 'schedule', icon: CalendarDays },
    { name: 'Matches', segment: 'matches', icon: Swords },
  ] },
  { label: 'People', items: [{ name: 'Players', segment: 'players', icon: Users }] },
  { label: 'Insights', items: [{ name: 'Reports', segment: 'reports', icon: FileText }] },
  { label: 'Account', items: [
    { name: 'Settings', segment: 'settings', icon: Settings },
    { name: 'Profile', segment: 'profile', icon: UserCircle },
  ] },
];

const playerNavigationGroups = [
  { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard }] },
  { label: 'Play', items: [
    { name: 'Book a Court', segment: 'book', icon: CalendarPlus },
    { name: 'My Bookings', segment: 'bookings', icon: ClipboardCheck },
    { name: 'Tournaments', segment: 'tournaments', icon: Trophy },
    { name: 'Matches', segment: 'matches', icon: Swords },
    { name: 'My Entries', segment: 'entries', icon: ClipboardList },
    { name: 'Organizer', segment: 'organizer', icon: Crown },
  ] },
  { label: 'Compete', items: [
    { name: 'Live Scores', segment: 'live', icon: Radio },
    { name: 'Umpire', segment: 'umpire', icon: ClipboardCheck },
    { name: 'History', segment: 'history', icon: Medal },
  ] },
  { label: 'Feedback', items: [{ name: 'Reviews', segment: 'reviews', icon: Star }] },
  { label: 'Account', items: [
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
    searchPlaceholder: 'Search courts, tournaments, matches...',
    navigationGroups: playerNavigationGroups,
  },
};

export function getRoleConfig(role) {
  const config = roleConfig[role];

  if (!config) {
    throw new Error(`Unknown dashboard role: ${role}`);
  }

  return config;
}
