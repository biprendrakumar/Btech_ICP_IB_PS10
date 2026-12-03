import { motion, useMotionValue, useTransform } from 'framer-motion';
import { Clock, HelpCircle, Sparkles, Users } from 'lucide-react';
import { Avatar } from './Avatar.jsx';
import { AVAILABILITY_SLOTS } from '../utils/constants.js';

const SLOT_LABELS = Object.fromEntries(
  AVAILABILITY_SLOTS.map((s) => [s.value, s.label])
);

const SWIPE_THRESHOLD = 110;

export function SwipeCard({
  card,
  isTop = false,
  stackIndex = 0,
  onSwipe,
  onOpenWhy,
}) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 0, 220], [-14, 0, 14]);
  const likeOpacity = useTransform(x, [25, 110], [0, 1]);
  const passOpacity = useTransform(x, [-110, -25], [1, 0]);

  const targetType = card.targetType || (card.openRoles ? 'TEAM' : 'USER');
  const isTeam = targetType === 'TEAM';
  const score =
    typeof card.score === 'number'
      ? card.score
      : card.score?.total ?? card.compatibilityScore ?? card.matchScore ?? 0;

  const name = card.name || card.title || 'Builder';
  const headline = card.headline || card.description || '';
  const roles = Array.isArray(card.roles) ? card.roles : [];
  const openRoles = Array.isArray(card.openRoles) ? card.openRoles : [];
  const skills = Array.isArray(card.skills) ? card.skills : [];
  const interests = Array.isArray(card.interests) ? card.interests : [];
  const availability = Array.isArray(card.availability)
    ? card.availability
    : Array.isArray(card.availability?.slots)
    ? card.availability.slots
    : [];

  const handleDragEnd = (_event, info) => {
    if (!isTop) return;
    if (info.offset.x > SWIPE_THRESHOLD || info.velocity.x > 500) {
      onSwipe?.('LIKE', card);
    } else if (info.offset.x < -SWIPE_THRESHOLD || info.velocity.x < -500) {
      onSwipe?.('PASS', card);
    }
  };

  return (
    <motion.div
      style={{
        x: isTop ? x : 0,
        rotate: isTop ? rotate : 0,
        zIndex: 20 - stackIndex,
      }}
      initial={{ scale: 0.96, opacity: 0, y: 12 }}
      animate={{
        scale: 1 - stackIndex * 0.03,
        opacity: stackIndex > 2 ? 0 : 1,
        y: stackIndex * 8,
      }}
      exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.18 } }}
      transition={{ type: 'spring', stiffness: 320, damping: 26 }}
      drag={isTop ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      onDragEnd={handleDragEnd}
      className={`absolute inset-0 select-none ${
        isTop ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
      }`}
    >
      <div className="relative flex h-full flex-col justify-between overflow-y-auto rounded-3xl border border-slate-200 bg-[#FFFFFF] p-5 shadow-lg sm:p-6">
        {/* Dynamic Drag Stamps */}
        {isTop && (
          <>
            <motion.div
              style={{ opacity: likeOpacity }}
              className="pointer-events-none absolute top-5 left-5 z-10 -rotate-12 rounded-xl border-4 border-[#22C55E] bg-emerald-50/90 px-3 py-1 text-lg font-extrabold tracking-wider text-[#22C55E]"
            >
              LIKE
            </motion.div>
            <motion.div
              style={{ opacity: passOpacity }}
              className="pointer-events-none absolute top-5 right-5 z-10 rotate-12 rounded-xl border-4 border-[#94A3B8] bg-slate-100/90 px-3 py-1 text-lg font-extrabold tracking-wider text-[#94A3B8]"
            >
              PASS
            </motion.div>
          </>
        )}

        <div className="space-y-4">
          {/* Top Row: Type + Compatibility Score */}
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                isTeam
                  ? 'bg-indigo-50 text-[#4F46E5]'
                  : 'bg-[#FF5A5F]/10 text-[#FF5A5F]'
              }`}
            >
              {isTeam ? (
                <>
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Team</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Builder</span>
                </>
              )}
            </span>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenWhy?.(card);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-[#22C55E] transition-colors hover:bg-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E]"
            >
              <span>{Math.round(score)}% Match</span>
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="underline">Why?</span>
            </button>
          </div>

          {/* Identity */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-xl font-extrabold text-slate-900">
                {name}
              </h2>
              {headline && (
                <p className="mt-0.5 line-clamp-2 text-sm font-medium text-[#4F46E5]">
                  {headline}
                </p>
              )}
              {(card.college || card.city) && (
                <p className="mt-1 text-xs text-slate-500">
                  {[card.college, card.city].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
            <Avatar src={card.photoUrl || card.avatarUrl} name={name} size="lg" />
          </div>

          {/* Roles / Open Roles */}
          {isTeam && openRoles.length > 0 ? (
            <div>
              <p className="mb-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Open Roles Needed
              </p>
              <div className="flex flex-wrap gap-1.5">
                {openRoles.map((role) => (
                  <span
                    key={role}
                    className="rounded-full bg-[#4F46E5] px-2.5 py-0.5 text-xs font-semibold text-white"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>
          ) : roles.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {roles.map((role) => (
                <span
                  key={role}
                  className="rounded-full bg-[#FF5A5F]/10 px-2.5 py-0.5 text-xs font-semibold text-[#FF5A5F]"
                >
                  {role}
                </span>
              ))}
            </div>
          ) : null}

          {/* Skills with level bars */}
          {skills.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Top Skills
              </p>
              <div className="grid grid-cols-2 gap-2">
                {skills.slice(0, 4).map((skill) => {
                  const skillName = skill.name || skill.skill?.name || 'Skill';
                  const level = Math.min(5, Math.max(1, Number(skill.level) || 1));
                  return (
                    <div
                      key={skillName}
                      className="rounded-xl border border-slate-100 bg-[#FAFAFB] px-2.5 py-2"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                        <span className="truncate">{skillName}</span>
                        <span className="ml-1 text-[#4F46E5]">{level}/5</span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-5 gap-0.5">
                        {[1, 2, 3, 4, 5].map((lvl) => (
                          <div
                            key={lvl}
                            className={`h-1 rounded-full ${
                              lvl <= level ? 'bg-[#4F46E5]' : 'bg-slate-200'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Availability & Interests */}
          {availability.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {availability.slice(0, 3).map((slot) => (
                <span
                  key={slot}
                  className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                >
                  {SLOT_LABELS[slot] || slot}
                </span>
              ))}
            </div>
          )}

          {interests.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {interests.slice(0, 5).map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-[#4F46E5]"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        <p className="mt-4 border-t border-slate-100 pt-2.5 text-center text-[11px] text-slate-400">
          Drag left to pass, right to like — or use ← / → keys
        </p>
      </div>
    </motion.div>
  );
}

export default SwipeCard;
