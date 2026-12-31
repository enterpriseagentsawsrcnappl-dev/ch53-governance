import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useSession } from '../session/SessionContext';
import type { Role } from '../api/types';
import { Icon, type IconName } from './icons';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

/** Left navigation. Order matters: it is the order users see on screen. */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'main',
    label: 'Audit log',
    items: [
      { to: '/', label: 'Overview', icon: 'dashboard', end: true },
      { to: '/api', label: 'API reference', icon: 'api' },
    ],
  },
  {
    id: 'knowledge',
    label: 'Knowledge Base',
    items: [
      { to: '/knowledge/glossary', label: 'Term glossary', icon: 'glossary' },
      { to: '/knowledge/about', label: 'About this Project', icon: 'about' },
      { to: '/knowledge/tools', label: 'Tools & Frameworks', icon: 'tools' },
    ],
  },
];

/** Check My Understanding is pinned to the bottom of the left menu. */
export const LEARN_ITEM: NavItem = { to: '/learn', label: 'Check My Understanding', icon: 'learn' };

export function AppShell() {
  const { session, setRole } = useSession();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const linkClass = ({ isActive }: { isActive: boolean }) => `nav-link ${isActive ? 'nav-link-active' : ''}`;

  return (
    <div className={`shell ${navOpen ? 'nav-open' : ''}`}>
      <aside className="sidebar" id="primary-nav" aria-label="Primary">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Icon name="shield" size={20} />
          </span>
          <div>
            <strong>Audit Log</strong>
            <span className="brand-sub">Append-only, hash-chained (ch53)</span>
          </div>
        </div>
        <nav aria-label="Main navigation" className="nav">
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.id}>
              <p className="nav-label" id={`nav-${group.id}`}>{group.label}</p>
              <ul aria-labelledby={`nav-${group.id}`}>
                {group.items.map((item) => (
                  <li key={item.to}>
                    <NavLink to={item.to} end={item.end} className={linkClass} onClick={() => setNavOpen(false)}>
                      <Icon name={item.icon} />
                      <span>{item.label}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="nav-footer">
          <hr className="nav-divider" />
          <NavLink to={LEARN_ITEM.to} className={linkClass} onClick={() => setNavOpen(false)}>
            <Icon name={LEARN_ITEM.icon} />
            <span>{LEARN_ITEM.label}</span>
          </NavLink>
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <button
            type="button"
            className="btn btn-ghost btn-icon nav-toggle"
            aria-expanded={navOpen}
            aria-controls="primary-nav"
            onClick={() => setNavOpen((v) => !v)}
            aria-label="Toggle navigation"
          >
            <Icon name="menu" />
          </button>
          <div className="topbar-meta">
            <span className="chip" title="Tenant sent as X-Tenant-Id">
              <span className="chip-label">Tenant</span> {session.tenant}
            </span>
            <span className="chip chip-muted" title="Current path">{location.pathname}</span>
          </div>
          <div className="topbar-user">
            <label className="who">
              <span className="role">Role sent as X-Role</span>
              <select
                aria-label="Role"
                value={session.role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="role-select"
              >
                <option value="auditor">auditor (read, verify)</option>
                <option value="compliance">compliance (read, verify, export)</option>
              </select>
            </label>
          </div>
        </header>
        <main id="main" className="content" key={location.pathname.split('/')[1] ?? 'root'} tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
