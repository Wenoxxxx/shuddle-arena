import { NAME_SUFFIXES } from '../../../shared/player-name.mjs';

export function playerInitials(name = '', profile) {
  if (profile?.firstName && profile?.lastName) return (profile.firstName[0] + profile.lastName[0]).toUpperCase();
  const [surname, given] = name.trim().split(', ');
  if (given) return (given[0] + (surname[0] ?? '')).toUpperCase();
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (NAME_SUFFIXES.includes(words.at(-1))) words.pop();
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words.at(-1)[0] : '')).toUpperCase();
}
