import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, MessageCircle } from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/index.js';
import chatService from '../services/chat.service.js';

function formatRelativeTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function Matches() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await chatService.getMatches();
      setMatches(list);
    } catch (err) {
      setError(err?.message || 'Unable to load your matches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Your Matches</h1>
        <p className="text-sm text-slate-500">
          Chat with mutually matched builders and invite them to your squad.
        </p>
      </div>

      {loading ? (
        <LoadingState variant="skeleton" count={4} message="Loading matches..." />
      ) : error ? (
        <ErrorState
          title="Could not load matches"
          message={error}
          onRetry={loadMatches}
        />
      ) : matches.length === 0 ? (
        <EmptyState
          icon={MessageCircle}
          title="No matches yet"
          description="Join a hackathon and swipe right on compatible builders to unlock chat."
          action={
            <Link to="/events">
              <Button size="sm">
                <Flame className="h-4 w-4" aria-hidden="true" />
                Explore Hackathons
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {matches.map((match) => {
            const matchId = match._id || match.id;
            const other = match.otherUser || match.user || {};
            const name = other.name || 'Matched Builder';
            const lastMsg = match.lastMessage?.text || 'Say hi to start chatting!';
            const timestamp =
              match.lastMessage?.createdAt || match.updatedAt || match.createdAt;
            const unread = Number(match.unreadCount || 0);
            const eventName = match.event?.name || match.eventName;

            return (
              <Link key={matchId} to={`/chat/${matchId}`} className="block">
                <Card
                  padding="p-4"
                  className="flex items-center justify-between gap-3 transition-shadow hover:shadow-md"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      src={other.photoUrl || other.avatarUrl}
                      name={name}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-sm font-bold text-slate-900">
                          {name}
                        </h2>
                        {eventName && (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-[#4F46E5]">
                            {eventName}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {lastMsg}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {timestamp && (
                      <span className="text-[11px] text-slate-400">
                        {formatRelativeTime(timestamp)}
                      </span>
                    )}
                    {unread > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FF5A5F] px-1.5 text-[11px] font-bold text-white">
                        {unread}
                      </span>
                    )}
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default Matches;
