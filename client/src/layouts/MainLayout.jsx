import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarRange,
  CheckCheck,
  Compass,
  Flame,
  HeartHandshake,
  LayoutDashboard,
  Loader2,
  LogOut,
  Megaphone,
  MessageSquare,
  ShieldAlert,
  Tags,
  UserCircle2,
  Users,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { useSocket } from '../hooks/useSocket.js';
import {
  getNotifications,
  markNotificationsRead,
} from '../services/notification.service.js';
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

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

function formatNotifTime(dateInput) {
  if (!dateInput) return '';
  const diffSec = Math.floor((Date.now() - new Date(dateInput).getTime()) / 1000);
  if (Number.isNaN(diffSec) || diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(dateInput).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getNotificationTarget(notif) {
  const data = notif?.data || {};
  if (typeof data.link === 'string' && data.link.startsWith('/')) {
    return data.link;
  }
  if (data.matchId) return `/chat/${data.matchId}`;
  if (notif?.type === 'MATCH_NEW') return '/matches';
  if (data.teamId) return `/teams/${data.teamId}`;
  if (
    notif?.type === 'TEAM_INVITE' ||
    notif?.type === 'TEAM_UPDATED' ||
    notif?.type === 'JOIN_REQUEST'
  ) {
    return '/teams';
  }
  if (notif?.type === 'MESSAGE') return '/matches';
  if (data.eventId) return `/events/${data.eventId}`;
  return null;
}

function getNotificationIcon(type) {
  switch (type) {
    case 'MATCH_NEW':
      return { Icon: HeartHandshake, color: 'bg-[#FF5A5F]/10 text-[#FF5A5F]' };
    case 'TEAM_INVITE':
    case 'TEAM_UPDATED':
    case 'JOIN_REQUEST':
      return { Icon: Users, color: 'bg-indigo-50 text-[#4F46E5]' };
    case 'MESSAGE':
      return { Icon: MessageSquare, color: 'bg-emerald-50 text-emerald-600' };
    default:
      return { Icon: Bell, color: 'bg-slate-100 text-slate-600' };
  }
}

export function MainLayout({ children }) {
  const { user, role, isAuthenticated, logout } = useAuth();
  const {
    notifications,
    unreadCount,
    syncNotifications,
    markNotificationsReadLocal,
  } = useSocket();
  const navigate = useNavigate();

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState('');
  const [markingRead, setMarkingRead] = useState(false);
  const notifContainerRef = useRef(null);

  const navItems = isAuthenticated ? NAV_BY_ROLE[role] || NAV_BY_ROLE[ROLES.BUILDER] : [];

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    setNotifLoading(true);
    setNotifError('');
    try {
      const list = await getNotifications();
      syncNotifications(list);
    } catch (err) {
      setNotifError(err?.message || 'Unable to load notifications.');
    } finally {
      setNotifLoading(false);
    }
  }, [isAuthenticated, syncNotifications]);

  useEffect(() => {
    if (isAuthenticated) {
      loadNotifications();
    }
  }, [isAuthenticated, loadNotifications]);

  useEffect(() => {
    if (!notifOpen) return undefined;

    const handleClickOutside = (event) => {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(event.target)
      ) {
        setNotifOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setNotifOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [notifOpen]);

  const handleToggleNotifs = () => {
    const nextOpen = !notifOpen;
    setNotifOpen(nextOpen);
    if (nextOpen) {
      loadNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    if (markingRead) return;
    setMarkingRead(true);
    markNotificationsReadLocal();
    try {
      await markNotificationsRead();
    } catch {
      // Optimistic local state already updated
    } finally {
      setMarkingRead(false);
    }
  };

  const handleNotificationClick = async (notif) => {
    const nid = notif._id || notif.id;
    if (!notif.isRead && nid) {
      markNotificationsReadLocal([nid]);
      if (OBJECT_ID_RE.test(String(nid))) {
        markNotificationsRead([nid]).catch(() => {});
      }
    }
    const target = getNotificationTarget(notif);
    setNotifOpen(false);
    if (target) {
      navigate(target);
    }
  };

  const handleLogout = () => {
    setNotifOpen(false);
    logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#FAFAFB]">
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

          <div className="flex items-center gap-1.5 sm:gap-2">
            {isAuthenticated ? (
              <>
                <span className="hidden rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-[#4F46E5] sm:inline-block">
                  {user?.name || user?.email} · {role}
                </span>

                <div ref={notifContainerRef} className="relative">
                  <button
                    type="button"
                    onClick={handleToggleNotifs}
                    aria-label={
                      unreadCount > 0
                        ? `Notifications (${unreadCount} unread)`
                        : 'Notifications'
                    }
                    aria-expanded={notifOpen}
                    aria-haspopup="true"
                    className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#FF5A5F]/40"
                  >
                    <Bell className="h-5 w-5" aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1 right-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[#FF5A5F] px-1 text-[10px] font-bold leading-none text-white">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div
                      role="dialog"
                      aria-label="Notifications"
                      className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-bold text-slate-900">
                            Notifications
                          </h2>
                          {unreadCount > 0 && (
                            <span className="rounded-full bg-[#FF5A5F]/10 px-2 py-0.5 text-[11px] font-semibold text-[#FF5A5F]">
                              {unreadCount} new
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          disabled={unreadCount === 0 || markingRead}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#4F46E5] transition-colors hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Mark all as read</span>
                        </button>
                      </div>

                      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                        {notifLoading && notifications.length === 0 ? (
                          <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin text-[#FF5A5F]" aria-hidden="true" />
                            <span>Loading notifications...</span>
                          </div>
                        ) : notifError && notifications.length === 0 ? (
                          <div className="px-4 py-6 text-center">
                            <p className="text-xs text-rose-600">{notifError}</p>
                            <button
                              type="button"
                              onClick={loadNotifications}
                              className="mt-2 text-xs font-semibold text-[#4F46E5] hover:underline"
                            >
                              Try again
                            </button>
                          </div>
                        ) : notifications.length === 0 ? (
                          <div className="px-4 py-8 text-center">
                            <Bell className="mx-auto h-7 w-7 text-slate-300" aria-hidden="true" />
                            <p className="mt-2 text-sm font-medium text-slate-600">
                              No notifications yet
                            </p>
                            <p className="mt-0.5 text-xs text-slate-400">
                              Matches, team invites, and updates will show up here.
                            </p>
                          </div>
                        ) : (
                          notifications.map((notif, idx) => {
                            const { Icon, color } = getNotificationIcon(notif.type);
                            const isUnread = !notif.isRead;
                            const target = getNotificationTarget(notif);
                            return (
                              <button
                                key={notif._id || notif.id || idx}
                                type="button"
                                onClick={() => handleNotificationClick(notif)}
                                className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                                  isUnread
                                    ? 'bg-[#FF5A5F]/[0.04] hover:bg-[#FF5A5F]/[0.08]'
                                    : 'hover:bg-slate-50'
                                } ${target ? 'cursor-pointer' : 'cursor-default'}`}
                              >
                                <span
                                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${color}`}
                                >
                                  <Icon className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <p
                                      className={`truncate text-xs ${
                                        isUnread
                                          ? 'font-semibold text-slate-900'
                                          : 'font-medium text-slate-700'
                                      }`}
                                    >
                                      {notif.title}
                                    </p>
                                    <span className="shrink-0 text-[10px] text-slate-400">
                                      {formatNotifTime(notif.createdAt)}
                                    </span>
                                  </div>
                                  {notif.body && (
                                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                                      {notif.body}
                                    </p>
                                  )}
                                </div>
                                {isUnread && (
                                  <span
                                    className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#FF5A5F]"
                                    aria-label="Unread"
                                  />
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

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
                  `flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[11px] font-medium transition-colors sm:px-3 ${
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
