import { NavLink, Outlet } from 'react-router-dom';
import { PageHeader } from '../../components/ui';

const TABS = [
  { to: '/knowledge/glossary', label: 'Term glossary' },
  { to: '/knowledge/about', label: 'About this Project' },
  { to: '/knowledge/tools', label: 'Tools & Frameworks' },
  { to: '/knowledge/code', label: 'Code explainer' },
];

/** Shared frame for the Knowledge Base pages. The Code explainer is a tab here, not a menu item. */
export function KnowledgeLayout() {
  return (
    <>
      <PageHeader eyebrow="Knowledge Base" title="Learn this project" subtitle="Terms, scope, tools and the code, all taken from this repository." />
      <nav className="tabbar" aria-label="Knowledge Base tabs">
        {TABS.map((tab) => (
          <NavLink key={tab.to} to={tab.to} className={({ isActive }) => `tab ${isActive ? 'tab-active' : ''}`}>
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  );
}
