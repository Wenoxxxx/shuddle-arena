import React, { useEffect, useMemo, useRef, useState } from 'react';
import './SidebarV1.css';

const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
  box: '<path d="M21 8v8a2 2 0 0 1-1 1.7l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 16V8a2 2 0 0 1 1-1.7l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  layers: '<path d="m12 3 9 4.5-9 4.5-9-4.5z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>',
  bag: '<path d="M6 2 3 6v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  gift: '<path d="M20 12v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9M12 22V12"/><g class="lid"><rect x="2" y="7" width="20" height="5" rx="1.5"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></g>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>'
};

const NAV = [
  { k: 'Overview', i: 'grid', h: 'Good morning, Ajendra', p: 'Here is what moved overnight.' },
  { k: 'Products', i: 'box', h: 'Products', p: '214 products across 18 categories.' },
  { k: 'Categories', i: 'layers', h: 'Categories', p: '18 categories, 3 need a cover image.' },
  { k: 'Orders', i: 'bag', b: 12, h: 'Orders', p: '12 orders are waiting to be fulfilled.' },
  { k: 'Customers', i: 'users', h: 'Customers', p: '1,942 customers, 38 joined this week.' },
  { k: 'Sales offers', i: 'gift', h: 'Sales offers', p: '3 offers are live. One ends on Friday.' },
  { k: 'Locations', i: 'pin', h: 'Locations', p: '4 warehouses and 2 pickup points.' },
  { k: 'Settings', i: 'sliders', h: 'Settings', p: 'Workspace, billing and team access.' }
];

const INITIAL_THEME = () => {
  if (typeof window === 'undefined') return 'light';

  try {
    const saved = localStorage.getItem('morrow-theme');
    return saved || 'light';
  } catch {
    return 'light';
  }
};

function SidebarV1() {
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState(INITIAL_THEME);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const navRefs = useRef([]);
  const pillRef = useRef(null);
  const ghostRef = useRef(null);
  const profileRef = useRef(null);
  const searchButtonRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;

    try {
      localStorage.setItem('morrow-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const items = useMemo(() => {
    const base = NAV.map((navItem, index) => ({
      t: `Go to ${navItem.k}`,
      r: String(index + 1),
      f: () => setActiveIndex(index),
      type: 'nav'
    }));

    const actions = [
      { t: 'Switch theme', r: 'T', f: () => setTheme(prev => prev === 'dark' ? 'light' : 'dark'), type: 'action' },
      { t: 'Collapse or expand sidebar', r: 'Ctrl B', f: () => setCollapsed(prev => !prev), type: 'action' }
    ];

    const value = searchText.trim().toLowerCase();
    if (!value) return [...base, ...actions];

    return [...base, ...actions].filter(item => item.t.toLowerCase().includes(value));
  }, [searchText]);

  useEffect(() => {
    if (selectedIndex >= items.length) {
      setSelectedIndex(0);
    }
  }, [items.length, selectedIndex]);

  const moveHighlight = (index, instant = false) => {
    const item = navRefs.current[index];
    const pill = pillRef.current;
    const ghost = ghostRef.current;

    if (!item || !pill || !ghost) return;

    const targetY = item.offsetTop;

    if (instant) {
      pill.style.transition = 'none';
      ghost.style.transition = 'none';
    }

    pill.style.transform = `translateY(${targetY}px)`;
    ghost.style.transform = `translateY(${targetY}px)`;

    if (instant) {
      requestAnimationFrame(() => {
        pill.style.transition = '';
        ghost.style.transition = '';
      });
    }
  };

  useEffect(() => {
    moveHighlight(activeIndex, true);
  }, [activeIndex]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      const isMeta = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (isMeta && key === 'k') {
        event.preventDefault();
        setPaletteOpen(prev => !prev);
        return;
      }

      if (isMeta && key === 'b') {
        event.preventDefault();
        setCollapsed(prev => !prev);
        return;
      }

      if (key === 'escape') {
        setPaletteOpen(false);
        setProfileOpen(false);
        return;
      }

      if (paletteOpen) {
        if (key === 'arrowdown' || key === 'arrowup') {
          event.preventDefault();
          const lastIndex = Math.max(items.length, 1) - 1;
          const step = key === 'arrowdown' ? 1 : -1;
          setSelectedIndex(prev => (prev + step + (items.length === 0 ? 1 : items.length)) % Math.max(items.length, 1));
        }

        if (key === 'enter') {
          const activeItem = items[selectedIndex];
          if (activeItem) {
            activeItem.f();
            setPaletteOpen(false);
          }
        }
        return;
      }

      if (isMeta || event.altKey) return;

      if (/^[1-8]$/.test(key)) {
        setActiveIndex(Number(key) - 1);
      }

      if (key === 't') {
        setTheme(prev => prev === 'dark' ? 'light' : 'dark');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items, paletteOpen, selectedIndex]);

  const handleNavSelect = (index) => {
    setActiveIndex(index);
  };

  const handlePaletteOpen = (open) => {
    setPaletteOpen(open);

    if (open) {
      setSearchText('');
      setSelectedIndex(0);
      requestAnimationFrame(() => {
        const input = document.getElementById('sidebar-v1-search-input');
        input?.focus();
      });
    }
  };

  const activeNav = NAV[activeIndex] || NAV[0];

  return (
    <div className="sidebar-v1" data-theme={theme}>
      <aside className={`side ${collapsed ? 'min' : ''}`} aria-label="Main navigation">
        <div className="head">
          <svg
            className={`logo ${collapsed ? 'collapse-trigger' : ''}`}
            viewBox="0 0 32 32"
            data-tip="Expand sidebar"
            role="img"
            aria-label="Morrow"
            onClick={() => collapsed && setCollapsed(false)}
          >
            <rect width="32" height="32" rx="10" fill="#C6F135"/>
            <path d="M9 23v-8a4 4 0 0 1 8 0v8M15 23v-8a4 4 0 0 1 8 0v8" stroke="#12150A" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>

          <div className="brand fade">
            <b>Morrow</b>
            <span>Home and living</span>
          </div>

          <button
            className="collapse"
            id="sidebar-collapse"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title="Collapse (Ctrl/Cmd + B)"
            onClick={() => setCollapsed(prev => !prev)}
          >
            <svg className="i" viewBox="0 0 24 24">
              <rect x="3" y="3" width="18" height="18" rx="4"/>
              <path d="M9 3v18"/>
            </svg>
          </button>
        </div>

        <button ref={searchButtonRef} className="search" onClick={() => handlePaletteOpen(true)} data-tip="Search">
          <svg className="i" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="7"/>
            <path d="m21 21-4.3-4.3"/>
          </svg>
          <span className="fade">Search</span>
          <span className="end fade"><kbd>Ctrl K</kbd></span>
        </button>

        <nav className="nav" aria-label="Sidebar navigation">
          <div className="ghost" ref={ghostRef} />
          <div className="pill" ref={pillRef} />

          {NAV.map((navItem, index) => {
            const isFirst = index === 0;
            const isSectionBreak = index === 6;

            return (
              <React.Fragment key={navItem.k}>
                {isFirst && <div className="sec fade">Workspace</div>}
                {isSectionBreak && <div className="sec fade">Account</div>}
                <button
                  ref={(el) => {
                    navRefs.current[index] = el;
                  }}
                  className={`item ${activeIndex === index ? 'on' : ''}`}
                  type="button"
                  onClick={() => handleNavSelect(index)}
                  onMouseEnter={() => {
                    const ghost = ghostRef.current;
                    if (!ghost) return;
                    setActiveIndex(index);
                    if (ghost.style.opacity !== '1') {
                      ghost.style.transition = 'none';
                      ghost.style.transform = `translateY(${navRefs.current[index].offsetTop}px)`;
                      ghost.offsetWidth;
                      ghost.style.transition = '';
                    } else {
                      ghost.style.transform = `translateY(${navRefs.current[index].offsetTop}px)`;
                    }
                    ghost.style.opacity = '1';
                  }}
                  data-tip={navItem.k}
                  data-badge={navItem.b ? true : undefined}
                  aria-current={activeIndex === index ? 'page' : undefined}
                >
                  <svg className="i" viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: ICONS[navItem.i] }} />
                  <span className="fade" style={{ '--d': index }}>{navItem.k}</span>
                  <span className="end fade" style={{ '--d': index }}>
                    {navItem.b ? <span className="badge">{navItem.b}</span> : <kbd>{index + 1}</kbd>}
                  </span>
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        <div className="foot">
          <button
            className="item plain"
            type="button"
            data-tip="Dark mode"
            role="switch"
            aria-label="Dark mode"
            aria-checked={theme === 'dark'}
            onClick={() => setTheme(prev => prev === 'dark' ? 'light' : 'dark')}
          >
            <svg className="i moon" viewBox="0 0 24 24">
              <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>
            </svg>
            <svg className="i sun" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="4"/>
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>
            </svg>
            <span className="fade">Dark mode</span>
            <span className="end fade">
              <span className="sw" />
            </span>
          </button>

          <div ref={profileRef} className="profile-wrap">
            <button className="me" type="button" data-tip="Ajendra S." aria-haspopup="menu" onClick={(event) => { event.stopPropagation(); setProfileOpen(prev => !prev); }}>
              <span className="av">AS</span>
              <span className="who fade">
                <b>Ajendra S.</b>
                <span>UI/UX Designer</span>
              </span>
              <svg className="i fade" style={{ width: '16px', height: '16px' }} viewBox="0 0 24 24">
                <path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>
              </svg>
            </button>

            <div className={`pop ${profileOpen ? 'open' : ''}`} role="menu">
              <p><b>Ajendra S.</b>ajendra@morrow.studio</p>
              <button className="pi" type="button" role="menuitem">
                <svg className="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
                Your profile
              </button>
              <button className="pi" type="button" role="menuitem">
                <svg className="i" viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/></svg>
                Billing and plan
              </button>
              <button className="pi" type="button" role="menuitem">
                <svg className="i" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>
                Sign out
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main>
        <div className="hd" aria-live="polite">
          <h1>{activeNav.h}</h1>
          <p className="sub">{activeNav.p}</p>
        </div>

        <section className="list" aria-label="Latest orders">
          <h2>Latest orders</h2>
          <div className="row"><div><b>Priya Raman</b><small>Curved lounge chair</small></div><span className="st ok">Shipped</span><span className="amt">$482.00</span></div>
          <div className="row"><div><b>Tomás Aguilar</b><small>Ceramic pour-over set</small></div><span className="st ok">Shipped</span><span className="amt">$74.50</span></div>
          <div className="row"><div><b>Hannah Okafor</b><small>Walnut wall shelf</small></div><span className="st">Paid</span><span className="amt">$212.00</span></div>
          <div className="row"><div><b>Jun Park</b><small>Wool throw, Oat</small></div><span className="st ok">Shipped</span><span className="amt">$96.00</span></div>
          <div className="row"><div><b>Elise Moreau</b><small>Brass desk lamp</small></div><span className="st">Pending</span><span className="amt">$164.00</span></div>
        </section>

        <p className="hint">Try Ctrl/Cmd+B to collapse, Ctrl/Cmd+K to search, keys 1 to 8 to jump, T to flip the theme.</p>
      </main>

      <div className={`pal ${paletteOpen ? 'open' : ''}`} onClick={(event) => { if (event.target === event.currentTarget) setPaletteOpen(false); }}>
        <div className="box">
          <input
            id="sidebar-v1-search-input"
            type="text"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search pages and actions"
            aria-label="Search"
          />
          <ul className="res">
            {items.length ? items.map((item, index) => (
              <li key={`${item.t}-${index}`} className={index === selectedIndex ? 'sel' : ''} onClick={() => { item.f(); setPaletteOpen(false); }}>
                <span>{item.t}</span>
                <kbd>{item.r}</kbd>
              </li>
            )) : <li className="no-results">No results</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default SidebarV1;
