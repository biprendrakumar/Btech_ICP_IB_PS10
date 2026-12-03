import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Toast,
} from '../components/index.js';
import { CreateEventModal } from '../components/CreateEventModal.jsx';
import { useAuth } from '../hooks/useAuth.js';
import eventService from '../services/event.service.js';
import { ROLES } from '../utils/constants.js';

function formatDate(value) {
  if (!value) return 'TBA';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function Events() {
  const { role } = useAuth();
  const isOrganiser = role === ROLES.ORGANISER;

  const [events, setEvents] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'info' });

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await eventService.getEvents({
        page,
        limit: 9,
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      setEvents(result.events || []);
      setPagination(result.pagination);
    } catch (err) {
      setError(err?.message || 'Unable to load hackathon events.');
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchEvents();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Hackathon Events</h1>
          <p className="text-sm text-slate-500">
            Join an active hackathon space to unlock its swipe deck and form a
            team.
          </p>
        </div>

        {isOrganiser && (
          <Button size="sm" onClick={() => setIsCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Hackathon
          </Button>
        )}
      </div>

      {/* Search */}
      <form onSubmit={handleSearchSubmit} className="mb-6 flex gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search hackathons by name or theme..."
            aria-label="Search hackathons"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 focus:outline-none"
          />
        </div>
        <Button type="submit" variant="outline" size="md">
          Search
        </Button>
      </form>

      {loading ? (
        <LoadingState variant="skeleton" count={4} message="Loading hackathons..." />
      ) : error ? (
        <ErrorState
          title="Could not load events"
          message={error}
          onRetry={fetchEvents}
        />
      ) : events.length === 0 ? (
        <EmptyState
          title="No hackathons found"
          description={
            search
              ? 'Try clearing your search filter to see all available events.'
              : 'No active hackathon spaces yet. Check back soon!'
          }
          action={
            isOrganiser ? (
              <Button size="sm" onClick={() => setIsCreateOpen(true)}>
                Create Hackathon
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {events.map((event) => {
              const id = event._id || event.id;
              const name = event.name || event.title || 'Untitled Hackathon';
              const teamMin = event.teamMin ?? event.minTeamSize ?? 2;
              const teamMax = event.teamMax ?? event.maxTeamSize ?? 4;
              const themes = Array.isArray(event.themes) ? event.themes : [];
              const participantCount =
                event.participantCount ??
                event.participantsCount ??
                event.participants?.length ??
                0;

              return (
                <Card
                  key={id}
                  className="flex flex-col justify-between gap-4 transition-shadow hover:shadow-md"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Calendar className="h-3.5 w-3.5 text-[#4F46E5]" aria-hidden="true" />
                        {formatDate(event.startAt || event.startDate)} – {formatDate(event.endAt || event.endDate)}
                      </span>
                      {event.mode && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {event.mode}
                        </span>
                      )}
                    </div>

                    <h2 className="mt-2.5 text-lg font-bold text-slate-900">
                      {name}
                    </h2>

                    {event.description && (
                      <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">
                        {event.description}
                      </p>
                    )}

                    {themes.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {themes.slice(0, 4).map((theme) => (
                          <span
                            key={theme}
                            className="rounded-lg bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-[#4F46E5]"
                          >
                            {theme}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {participantCount} builders · Team {teamMin}–{teamMax}
                      </span>
                      {event.teamDeadline && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          Due {formatDate(event.teamDeadline)}
                        </span>
                      )}
                    </div>

                    <Link to={`/events/${id}`} className="block">
                      <Button variant="outline" size="sm" fullWidth>
                        View Hackathon
                      </Button>
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>

          {pagination && pagination.totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs font-medium text-slate-600">
                Page {page} of {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      {isOrganiser && (
        <CreateEventModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          onCreated={() => {
            setToast({
              message: 'Hackathon created successfully!',
              type: 'success',
            });
            fetchEvents();
          }}
        />
      )}

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default Events;
