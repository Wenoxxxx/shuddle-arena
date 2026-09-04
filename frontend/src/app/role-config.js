import { CalendarDays, ClipboardCheck, DollarSign, FileText, Home, LayoutDashboard, Settings, Trophy, UserCircle, Users } from 'lucide-react';

const superadminNavigation = [
  { name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard },
  { name: 'Users', segment: 'users', icon: Users },
  { name: 'Courts', segment: 'courts', icon: Home },
  { name: 'Tournaments', segment: 'tournaments', icon: Trophy },
  { name: 'Reports', segment: 'reports', icon: FileText },
  { name: 'Settings', segment: 'settings', icon: Settings },
  { name: 'Profile', segment: 'profile', icon: UserCircle },
];

const courtOwnerNavigation = [
  { name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard },
  { name: 'My Courts', segment: 'courts', icon: Home },
  { name: 'Bookings', segment: 'bookings', icon: ClipboardCheck },
  { name: 'Schedule', segment: 'schedule', icon: CalendarDays },
  { name: 'Earnings', segment: 'earnings', icon: DollarSign },
  { name: 'Settings', segment: 'settings', icon: Settings },
  { name: 'Profile', segment: 'profile', icon: UserCircle },
];

const staffNavigation = [
  { name: 'Dashboard', segment: 'dashboard', icon: LayoutDashboard },
  { name: 'Check-ins', segment: 'check-ins', icon: ClipboardCheck },
  { name: 'Court Schedule', segment: 'schedule', icon: CalendarDays },
  { name: 'Members', segment: 'members', icon: Users },
  { name: 'Reports', segment: 'reports', icon: FileText },
  { name: 'Settings', segment: 'settings', icon: Settings },
  { name: 'Profile', segment: 'profile', icon: UserCircle },
];

export const roleConfig = {
  superadmin: {
    label: 'Superadmin',
    displayName: 'Admin User',
    homePath: '/superadmin/dashboard',
    searchPlaceholder: 'Search users, courts, tournaments...',
    navigation: superadminNavigation,
  },
  courtOwner: {
    label: 'Court owner',
    displayName: 'Court Owner',
    homePath: '/court-owner/dashboard',
    searchPlaceholder: 'Search bookings, courts, members...',
    navigation: courtOwnerNavigation,
  },
  staff: {
    label: 'Staff',
    displayName: 'Arena Staff',
    homePath: '/staff/dashboard',
    searchPlaceholder: 'Search members, bookings, courts...',
    navigation: staffNavigation,
  },
};

export function getRoleConfig(role) {
  const config = roleConfig[role];

  if (!config) {
    throw new Error(`Unknown dashboard role: ${role}`);
  }

  return config;
}