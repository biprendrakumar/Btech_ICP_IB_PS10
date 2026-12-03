import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Heart,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Toast,
} from '../components/index.js';
import { SwipeCard } from '../components/SwipeCard.jsx';
import { WhyScoreSheet } from '../components/WhyScoreSheet.jsx';
import { MatchOverlay } from '../components/MatchOverlay.jsx';
import { useAuth } from '../hooks/useAuth.js';
import deckService from '../services/deck.service.js';
import swipeService from '../services/swipe.service.js';
import { AVAILABILITY_SLOTS, BUILDER_ROLES } from '../utils/constants.js';

const INITIAL_FILTERS = {
  role: '',
  minSkillLevel: '',
  availability: '',
  remote: '',
};

export function SwipeDeck() {
  const { id: eventId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [cards, setCards] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const [loading, setLoading] = useState(true);
  const [fetchingMore, setFetchingMore] = useState(false);
  const [error, setError] = useState('');
  const [swiping, setSwiping] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  const [whyCard, setWhyCard] = useState(null);
  const [matchModal, setMatchModal] = useState(null);
  const [toast, setToast] = useState({ message: '', type: 'info' });

  const prefetchingRef = useRef(false);

  const loadDeck = useCallback(
    async (cursor = '', append = false) => {
      if (append) {
        if (prefetchingRef.current) return;
        prefetchingRef.current = true;
        setFetchingMore(true);
      } else {
        setLoading(true);
        setError('');
      }

      try {
        const result = await deckService.getEventDeck(eventId, {
          ...filters,
          cursor,
        });
        setCards((prev) =>
          append ? [...prev, ...(result.cards || [])] : result.cards || []
        );
        setNextCursor(result.nextCursor ?? null);
      } catch (err) {
        if (!append) {
          setError(err?.message || 'Unable to load swipe deck.');
        }
      } finally {
        if (append) {
          setFetchingMore(false);
          prefetchingRef.current = false;
        } else {
          setLoading(false);
        }
      }
    },
    [eventId, filters]
  );

  useEffect(() => {
    loadDeck('', false);
  }, [loadDeck]);

  // Auto-prefetch next cursor page before stack runs out
  useEffect(() => {
    if (!loading && !fetchingMore && nextCursor && cards.length <= 2) {
      loadDeck(nextCursor, true);
    }
  }, [cards.length, nextCursor, loading, fetchingMore, loadDeck]);

  const handleSwipe = useCallback(
    async (action, targetCard = cards[0]) => {
      if (!targetCard || swiping) return;
      const targetId = targetCard._id || targetCard.id || targetCard.targetId;
      const targetType =
        targetCard.targetType || (targetCard.openRoles ? 'TEAM' : 'USER');

      setSwiping(true);
      setCards((prev) => prev.slice(1));

      try {
        const result = await swipeService.submitSwipe(eventId, {
          targetType,
          targetId,
          action,
        });

        if (action === 'PASS') {
          setCanUndo(true);
        }

        if (result.matched) {
          setMatchModal({
            target: targetCard,
            matchId: result.matchId,
            unlockedLinks: result.unlockedLinks,
          });
        }
      } catch (err) {
        // Restore card on failure
        setCards((prev) => [targetCard, ...prev]);
        if (err?.status === 429) {
          setToast({
            message:
              err?.message ||
              'Daily swipe limit reached. Come back tomorrow or upgrade!',
            type: 'error',
          });
        } else {
          setToast({
            message: err?.message || 'Could not record swipe. Please retry.',
            type: 'error',
          });
        }
      } finally {
        setSwiping(false);
      }
    },
    [cards, eventId, swiping]
  );

  const handleUndo = useCallback(async () => {
    if (swiping) return;
    setSwiping(true);
    try {
      const result = await swipeService.undoLastSwipe(eventId);
      const restored = result?.card || result?.target;
      if (restored) {
        setCards((prev) => [restored, ...prev]);
      } else {
        await loadDeck('', false);
      }
      setCanUndo(false);
      setToast({ message: 'Last pass undone.', type: 'info' });
    } catch (err) {
      setToast({
        message: err?.message || 'Nothing to undo right now.',
        type: 'error',
      });
    } finally {
      setSwiping(false);
    }
  }, [eventId, loadDeck, swiping]);

  // Keyboard shortcuts: ArrowLeft (Pass), ArrowRight (Like)
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (whyCard || matchModal) return;
      const tag = event.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      if (cards.length === 0) return;

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handleSwipe('PASS', cards[0]);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleSwipe('LIKE', cards[0]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cards, handleSwipe, matchModal, whyCard]);

  const resetFilters = () => {
    setFilters(INITIAL_FILTERS);
  };

  return (
    <div className="mx-auto max-w-xl overflow-x-hidden px-4 py-5 sm:py-8">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          to={`/events/${eventId}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Event</span>
        </Link>

        <h1 className="text-base font-bold text-slate-900 sm:text-lg">
          Swipe Deck
        </h1>

        <Button
          variant={showFilters ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>Filters</span>
        </Button>
      </div>

      {/* Filters Drawer/Bar */}
      {showFilters && (
        <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="filter-role"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Role
              </label>
              <select
                id="filter-role"
                value={filters.role}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, role: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#4F46E5] focus:outline-none"
              >
                <option value="">All Roles</option>
                {BUILDER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-skill"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Min Skill Level
              </label>
              <select
                id="filter-skill"
                value={filters.minSkillLevel}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, minSkillLevel: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#4F46E5] focus:outline-none"
              >
                <option value="">Any Level</option>
                {[1, 2, 3, 4, 5].map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}+ / 5
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-avail"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Availability
              </label>
              <select
                id="filter-avail"
                value={filters.availability}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, availability: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#4F46E5] focus:outline-none"
              >
                <option value="">Any Schedule</option>
                {AVAILABILITY_SLOTS.map((slot) => (
                  <option key={slot.value} value={slot.value}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-remote"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Mode
              </label>
              <select
                id="filter-remote"
                value={filters.remote}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, remote: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#4F46E5] focus:outline-none"
              >
                <option value="">Remote & In-Person</option>
                <option value="true">Remote Only</option>
                <option value="false">In-Person Only</option>
              </select>
            </div>
          </div>

          <div className="mt-3 flex justify-end">
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Reset Filters
            </Button>
          </div>
        </div>
      )}

      {/* Deck Area */}
      {loading ? (
        <LoadingState variant="skeleton" count={1} message="Loading deck..." />
      ) : error ? (
        <ErrorState
          title="Could not load swipe deck"
          message={error}
          onRetry={() => loadDeck('', false)}
        />
      ) : cards.length === 0 ? (
        <EmptyState
          title="No more candidates"
          description="No more candidates—relax filters or check back later."
          action={
            <Button variant="outline" size="sm" onClick={resetFilters}>
              Reset Filters
            </Button>
          }
        />
      ) : (
        <>
          <div className="relative h-[430px] w-full sm:h-[500px]">
            <AnimatePresence>
              {cards.slice(0, 3).map((card, index) => (
                <SwipeCard
                  key={card._id || card.id || card.targetId || index}
                  card={card}
                  isTop={index === 0}
                  stackIndex={index}
                  onSwipe={handleSwipe}
                  onOpenWhy={(c) => setWhyCard(c)}
                />
              ))}
            </AnimatePresence>
          </div>

          {/* Action Buttons */}
          <div className="mt-4 flex items-center justify-center gap-5 sm:mt-6">
            <button
              type="button"
              onClick={() => handleSwipe('PASS', cards[0])}
              disabled={swiping}
              aria-label="Pass (Left Arrow)"
              className="flex h-14 w-14 items-center justify-center rounded-full border border-slate-200 bg-white text-[#94A3B8] shadow-md transition-transform hover:scale-105 hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#94A3B8] disabled:opacity-50"
            >
              <X className="h-7 w-7" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={swiping || !canUndo}
              aria-label="Undo last pass"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-transform hover:scale-105 hover:text-[#4F46E5] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleSwipe('LIKE', cards[0])}
              disabled={swiping}
              aria-label="Like (Right Arrow)"
              className="flex h-16 w-16 items-center justify-center rounded-full bg-[#FF5A5F] text-white shadow-lg transition-transform hover:scale-105 hover:bg-[#E0484D] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A5F] disabled:opacity-50"
            >
              <Heart className="h-7 w-7" aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      <WhyScoreSheet
        isOpen={Boolean(whyCard)}
        onClose={() => setWhyCard(null)}
        card={whyCard}
      />

      <MatchOverlay
        isOpen={Boolean(matchModal)}
        currentUser={user}
        matchedTarget={matchModal?.target}
        matchId={matchModal?.matchId}
        unlockedLinks={matchModal?.unlockedLinks}
        onSayHi={(matchId) => {
          setMatchModal(null);
          navigate(matchId ? `/chat/${matchId}` : '/matches');
        }}
        onKeepSwiping={() => setMatchModal(null)}
      />

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default SwipeDeck;
