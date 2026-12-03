import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Megaphone, UserCheck, Users } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Toast,
} from '../components/index.js';
import organiserService from '../services/organiser.service.js';
import eventService from '../services/event.service.js';

export function OrganiserDashboard() {
  const { id: paramEventId } = useParams();

  const [eventsList, setEventsList] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(paramEventId || '');
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [sendingAnn, setSendingAnn] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'info' });

  useEffect(() => {
    if (paramEventId) {
      setSelectedEventId(paramEventId);
    }
  }, [paramEventId]);

  useEffect(() => {
    if (selectedEventId) return;
    let active = true;
    async function loadEvents() {
      try {
        const res = await eventService.getEvents({ limit: 20 });
        if (!active) return;
        const list = res.events || [];
        setEventsList(list);
        if (list.length > 0) {
          setSelectedEventId(list[0]._id || list[0].id);
        } else {
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(err?.message || 'Unable to load your hackathon events.');
          setLoading(false);
        }
      }
    }
    loadEvents();
    return () => {
      active = false;
    };
  }, [selectedEventId]);

  const loadStats = useCallback(async () => {
    if (!selectedEventId) return;
    setLoading(true);
    setError('');
    try {
      const data = await organiserService.getEventStats(selectedEventId);
      setStats(data);
    } catch (err) {
      setError(err?.message || 'Unable to load event analytics.');
    } finally {
      setLoading(false);
    }
  }, [selectedEventId]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleExportCsv = async () => {
    if (!selectedEventId) return;
    setExporting(true);
    try {
      await organiserService.exportEventCsv(selectedEventId);
      setToast({ message: 'CSV exported!', type: 'success' });
    } catch (err) {
      setToast({
        message: err?.message || 'Unable to export CSV.',
        type: 'error',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleSendAnnouncement = async (e) => {
    e.preventDefault();
    if (!announcementTitle.trim() || !announcementBody.trim()) return;
    setSendingAnn(true);
    try {
      await organiserService.sendAnnouncement(selectedEventId, {
        title: announcementTitle.trim(),
        message: announcementBody.trim(),
      });
      setAnnouncementTitle('');
      setAnnouncementBody('');
      setToast({ message: 'Announcement broadcast sent!', type: 'success' });
    } catch (err) {
      setToast({
        message: err?.message || 'Could not send announcement.',
        type: 'error',
      });
    } finally {
      setSendingAnn(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <LoadingState variant="skeleton" count={3} message="Loading analytics..." />
      </div>
    );
  }

  if (!selectedEventId) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <EmptyState
          title="No hackathon spaces yet"
          description="Create your first hackathon event to track team formation stats and send announcements."
          action={
            <Link to="/events">
              <Button size="sm">Go to Events</Button>
            </Link>
          }
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <ErrorState
          title="Organiser stats unavailable"
          message={error}
          onRetry={loadStats}
        />
      </div>
    );
  }

  const totalBuilders =
    stats?.totalBuilders ?? stats?.participantCount ?? stats?.participantsCount ?? 0;
  const teamsFormed =
    stats?.teamsFormed ?? stats?.teams?.total ?? stats?.teamsCount ?? 0;
  const soloBuilders =
    stats?.soloBuilders ?? stats?.unassignedParticipants ?? stats?.unmatchedCount ?? 0;
  const roleChartData = Array.isArray(stats?.roleSupplyDemand)
    ? stats.roleSupplyDemand
    : stats?.roleDistribution
    ? Object.entries(stats.roleDistribution).map(([role, supply]) => ({
        role,
        supply,
        demand: 0,
      }))
    : [];
  const teams = Array.isArray(stats?.teamsList)
    ? stats.teamsList
    : Array.isArray(stats?.teams)
    ? stats.teams
    : [];
  const soloList = Array.isArray(stats?.soloBuildersList)
    ? stats.soloBuildersList
    : [];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:py-8">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Organiser Dashboard
          </h1>
          <p className="text-sm text-slate-500">
            Monitor team formation, role balance, and broadcast updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {eventsList.length > 1 && (
            <select
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              aria-label="Select hackathon event"
              className="max-w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              {eventsList.map((ev) => (
                <option key={ev._id || ev.id} value={ev._id || ev.id}>
                  {ev.name || ev.title}
                </option>
              ))}
            </select>
          )}
          <Button
            variant="outline"
            size="sm"
            isLoading={exporting}
            onClick={handleExportCsv}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              Total Builders
            </span>
            <Users className="h-4 w-4 text-[#4F46E5]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">
            {totalBuilders}
          </p>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              Teams Formed
            </span>
            <UserCheck className="h-4 w-4 text-[#22C55E]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-[#22C55E]">
            {teamsFormed}
          </p>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              Solo Builders
            </span>
            <Users className="h-4 w-4 text-[#FF5A5F]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-[#FF5A5F]">
            {soloBuilders}
          </p>
        </Card>
      </div>

      {/* Recharts Role Supply vs Demand */}
      <Card>
        <h2 className="mb-4 text-base font-bold text-slate-900">
          Role Supply vs. Demand
        </h2>
        {roleChartData.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Role supply/demand chart will appear once builders join this event.
          </p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roleChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="role" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar
                  dataKey="supply"
                  name="Builder Supply"
                  fill="#4F46E5"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="demand"
                  name="Team Demand"
                  fill="#FF5A5F"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Teams & Solo Builders Table */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-base font-bold text-slate-900">
            Formed Teams ({teams.length})
          </h2>
          {teams.length === 0 ? (
            <p className="text-sm text-slate-500">No teams formed yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Team</th>
                    <th className="py-2 pr-3 font-semibold">Members</th>
                    <th className="py-2 font-semibold">Open Roles</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teams.map((t) => (
                    <tr key={t._id || t.id}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">
                        {t.name}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {t.members?.length ?? t.memberCount ?? 0}/{t.maxSize ?? 4}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        {Array.isArray(t.openRoles) && t.openRoles.length > 0
                          ? t.openRoles.join(', ')
                          : 'Full'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-base font-bold text-slate-900">
            Solo Builders ({soloList.length})
          </h2>
          {soloList.length === 0 ? (
            <p className="text-sm text-slate-500">No unmatched solo builders.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Builder</th>
                    <th className="py-2 font-semibold">Roles</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {soloList.map((b) => (
                    <tr key={b._id || b.id}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">
                        {b.name}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        {Array.isArray(b.roles) ? b.roles.join(', ') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Announcement Broadcast */}
      <Card>
        <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
          <Megaphone className="h-4 w-4 text-[#FF5A5F]" aria-hidden="true" />
          Broadcast Announcement
        </h2>
        <form onSubmit={handleSendAnnouncement} className="space-y-3">
          <Input
            label="Subject"
            placeholder="Team formation closes in 2 hours!"
            value={announcementTitle}
            onChange={(e) => setAnnouncementTitle(e.target.value)}
            required
          />
          <div>
            <label
              htmlFor="ann-body"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Message
            </label>
            <textarea
              id="ann-body"
              rows={3}
              value={announcementBody}
              onChange={(e) => setAnnouncementBody(e.target.value)}
              placeholder="Write an update for all participants in this hackathon..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4F46E5] focus:outline-none"
              required
            />
          </div>
          <Button type="submit" size="sm" isLoading={sendingAnn}>
            Send Announcement
          </Button>
        </form>
      </Card>

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default OrganiserDashboard;
