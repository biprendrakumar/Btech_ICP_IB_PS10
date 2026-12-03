import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  MapPin,
  Users,
} from 'lucide-react';
import {
  Button,
  Card,
  ErrorState,
  LoadingState,
  Toast,
} from '../components/index.js';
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

export function EventDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { role } = useAuth();

  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'info' });

  const loadEvent = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await eventService.getEventById(id);
      setEvent(data);
    } catch (err) {
      setError(err?.message || 'Unable to load hackathon details.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadEvent();
  }, [loadEvent]);

  const handleJoin = async () => {
    setActionLoading(true);
    try {
      await eventService.joinEvent(id);
      setToast({ message: 'You joined the hackathon!', type: 'success' });
      await loadEvent();
    } catch (err) {
      setToast({
        message: err?.message || 'Unable to join this hackathon.',
        type: 'error',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleLeave = async () => {
    setActionLoading(true);
    try {
      await eventService.leaveEvent(id);
      setToast({ message: 'You left the hackathon.', type: 'info' });
      await loadEvent();
    } catch (err) {
      setToast({
        message: err?.message || 'Unable to leave this hackathon.',
        type: 'error',
      });
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <LoadingState variant="skeleton" count={2} message="Loading hackathon..." />
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <ErrorState
          title="Hackathon unavailable"
          message={error || 'This hackathon could not be found.'}
          onRetry={loadEvent}
        />
      </div>
    );
  }

  const name = event.name || event.title || 'Hackathon';
  const teamMin = event.teamMin ?? event.minTeamSize ?? 2;
  const teamMax = event.teamMax ?? event.maxTeamSize ?? 4;
  const themes = Array.isArray(event.themes) ? event.themes : [];
  const participantCount =
    event.participantCount ??
    event.participantsCount ??
    event.participants?.length ??
    0;
  const isJoined = Boolean(event.isJoined || event.joined || event.membership);
  const teamStatus =
    event.teamStatus || event.currentTeam?.name || event.myTeam?.name || null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:py-8">
      <Link
        to="/events"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to hackathons
      </Link>

      <Card>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {event.mode && (
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#4F46E5]">
                  {event.mode}
                </span>
              )}
              {isJoined && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#22C55E]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Joined
                </span>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">
              {name}
            </h1>
          </div>

          {role === ROLES.BUILDER && (
            <div className="flex flex-wrap gap-2">
              {isJoined ? (
                <>
                  <Button
                    size="md"
                    onClick={() => navigate(`/events/${id}/swipe`)}
                  >
                    <Flame className="h-4 w-4" aria-hidden="true" />
                    Open Swipe Deck
                  </Button>
                  <Button
                    variant="outline"
                    size="md"
                    isLoading={actionLoading}
                    onClick={handleLeave}
                  >
                    Leave Event
                  </Button>
                </>
              ) : (
                <Button
                  size="md"
                  isLoading={actionLoading}
                  onClick={handleJoin}
                >
                  Join Hackathon
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Team Status Banner */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-[#FAFAFB] p-3.5 text-sm">
          {teamStatus ? (
            <p className="font-medium text-slate-800">
              Current Team Status:{' '}
              <span className="font-bold text-[#4F46E5]">{teamStatus}</span>
            </p>
          ) : isJoined ? (
            <p className="text-slate-600">
              You are registered and looking for teammates. Open the Swipe Deck
              to match with builders or open teams!
            </p>
          ) : (
            <p className="text-slate-600">
              Join this hackathon to appear in the matching pool and swipe
              potential teammates.
            </p>
          )}
        </div>

        {event.description && (
          <p className="mt-5 leading-relaxed text-slate-700">
            {event.description}
          </p>
        )}

        <div className="mt-6 grid gap-3 border-t border-slate-100 pt-5 text-sm text-slate-600 sm:grid-cols-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#4F46E5]" aria-hidden="true" />
            <span>
              {formatDate(event.startAt || event.startDate)} – {formatDate(event.endAt || event.endDate)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#4F46E5]" aria-hidden="true" />
            <span>
              Team size: {teamMin}–{teamMax} · {participantCount} participants
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#FF5A5F]" aria-hidden="true" />
            <span>Team deadline: {formatDate(event.teamDeadline)}</span>
          </div>
          {event.location && (
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <span>{event.location}</span>
            </div>
          )}
        </div>

        {themes.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {themes.map((theme) => (
              <span
                key={theme}
                className="rounded-lg bg-indigo-50 px-3 py-1 text-xs font-medium text-[#4F46E5]"
              >
                {theme}
              </span>
            ))}
          </div>
        )}
      </Card>

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default EventDetail;
