import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '../components/dashboard/Sidebar';
import Topbar from '../components/dashboard/Topbar';
import { dashboardService } from '../services/dashboardService';
import '../styles/dashboard.css';

const PAGE_TITLES = {
  '/dashboard': 'Overview',
  '/dashboard/interviews': 'AI Interviews',
  '/dashboard/resume': 'Resume Analyzer',
  '/dashboard/coding': 'Coding Practice',
  '/dashboard/analytics': 'Analytics',
  '/dashboard/history': 'Interview History',
  '/dashboard/profile': 'My Profile',
  '/dashboard/settings': 'Settings',
};

function StudentLayout() {
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [student, setStudent] = useState(null);
  const pageTitle = PAGE_TITLES[location.pathname] || 'Overview';

  useEffect(() => {
    if (!isSidebarOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isSidebarOpen]);

  useEffect(() => {
    let active = true;
    dashboardService.getProfile()
      .then((response) => { if (active) setStudent(response.data); })
      .catch(() => { if (active) setStudent(null); });
    return () => { active = false; };
  }, []);

  return (
    <div className={`dashboard-shell${isSidebarCollapsed ? ' dashboard-shell--collapsed' : ''}`}>
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((collapsed) => !collapsed)}
      />
      <div className="dashboard-main">
        <Topbar title={pageTitle} onMenuClick={() => setIsSidebarOpen(true)} student={student} />
        <main className="dashboard-content">
          <Outlet context={{ student, setStudent }} />
        </main>
      </div>
    </div>
  );
}

export default StudentLayout;
