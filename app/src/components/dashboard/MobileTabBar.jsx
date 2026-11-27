import { NavLink } from 'react-router-dom';

/** Bottom tab bar for phones and tablets, where the sidebar is a drawer. */
export default function MobileTabBar({ tabs }) {
  return (
    <nav aria-label="Quick navigation" className="mobile-tab-bar">
      {tabs.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to}>
          <Icon size={20} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
