import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  CalendarRange,
  Compass,
  Flame,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Megaphone,
  ShieldAlert,
  Tags,
  UserCircle2,
  Users,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { ROLES } from '../utils/constants.js';
import { Button } from '../components/Button.jsx';

const NAV_BY_ROLE = {
  [ROLES.BUILDER]: [
    { to: '/events', label: 'Events', icon: CalendarRange },
    { to: '/discover', label: 'Discover', icon: Compass },
    { to: '/matches', label: 'Matches', icon: HeartHandshake },
    { to: '/teams', label: 'Teams', icon: Users },
    { to: '/onboarding', label: 'Profile', icon: UserCircle2 },
  ],
  [ROLES.ORGANISER]: [
    { to: '/organiser', label: 'Overview', icon: LayoutDashboard },
    { to: '/events', label: 'Events', icon: CalendarRange },
    { to: '/organiser/announcements', label: 'Updates', icon: Megaphone },
  ],
  [ROLES.ADMIN]: [
    { to: '/admin', label: 'Overview', icon: LayoutDashboard },
    { to: '/admin/reports', label: 'Reports', icon: ShieldAlert },
    { to: '/admin/skills', label: 'Skills', icon: Tags },
  ],
};

export function MainLayout({ children }) {
  const { user, role, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const navItems = isAuthenticated ? NAV_BY_ROLE[role] || NAV_BY_ROLE[ROLES.BUILDER] : [];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFB]">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <Link
            to="/"
            className="inline-flex shrink-0 items-center gap-2 text-lg font-extrabold tracking-tight text-slate-900"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF5A5F] text-white shadow-xs">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>TeamUp</span>
          </Link>

          {isAuthenticated && navItems.length > 0 && (
            <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
              {navItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/organiser' || to === '/admin'}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#FF5A5F]/10 text-[#FF5A5F]'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          )}

          <div className="flex items-center gap-2">
            {isAuthenticated ? (
              <>
                <span className="hidden rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-[#4F46E5] sm:inline-block">
                  {user?.name || user?.email} · {role}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                  aria-label="Log out"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Log out</span>
                </Button>
              </>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Log in
                  </Button>
                </Link>
                <Link to="/signup">
                  <Button variant="primary" size="sm">
                    Sign up
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className={`flex-1 ${isAuthenticated ? 'pb-20 md:pb-8' : ''}`}>
        {children || <Outlet />}
      </main>

      {isAuthenticated && navItems.length > 0 && (
        <nav
          aria-label="Mobile navigation"
          className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white md:hidden"
        >
          <div className="mx-auto flex max-w-md items-center justify-around px-2 py-1.5">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/organiser' || to === '/admin'}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-0.5 rounded-lg px-3 py-1.5 text-[11px] font-medium transition-colors ${
                    isActive ? 'text-[#FF5A5F]' : 'text-slate-500 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}

export default MainLayout;
