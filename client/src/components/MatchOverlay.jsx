import { motion } from 'framer-motion';
import { ExternalLink, Github, Linkedin, MessageCircle, Sparkles } from 'lucide-react';
import { Avatar } from './Avatar.jsx';
import { Button } from './Button.jsx';

export function MatchOverlay({
  isOpen,
  currentUser,
  matchedTarget,
  matchId,
  unlockedLinks,
  onSayHi,
  onKeepSwiping,
}) {
  if (!isOpen || !matchedTarget) return null;

  const links = unlockedLinks || matchedTarget.links || {};

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="It's a match"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-sm"
    >
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
        className="w-full max-w-md rounded-3xl border border-[#22C55E]/40 bg-white p-6 text-center shadow-2xl sm:p-8"
      >
        <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3.5 py-1 text-xs font-bold tracking-wider text-[#22C55E] uppercase">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>Mutual Match!</span>
        </div>

        <h2 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
          You & {matchedTarget.name || 'your teammate'} matched!
        </h2>
        <p className="mt-1.5 text-sm text-slate-500">
          Private contact links are now unlocked. Start chatting or keep swiping.
        </p>

        {/* Both Avatars */}
        <div className="my-6 flex items-center justify-center gap-4">
          <Avatar
            src={currentUser?.photoUrl}
            name={currentUser?.name || 'You'}
            size="xl"
            className="ring-4 ring-[#22C55E]/30"
          />
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#22C55E] text-sm font-extrabold text-white shadow-md">
            ✓
          </span>
          <Avatar
            src={matchedTarget.photoUrl || matchedTarget.avatarUrl}
            name={matchedTarget.name || 'Match'}
            size="xl"
            className="ring-4 ring-[#22C55E]/30"
          />
        </div>

        {/* Unlocked Contact Links */}
        {(links.github || links.linkedin || links.portfolio) && (
          <div className="mb-6 flex flex-wrap justify-center gap-2">
            {links.github && (
              <a
                href={links.github}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Github className="h-3.5 w-3.5" aria-hidden="true" />
                GitHub
                <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
              </a>
            )}
            {links.linkedin && (
              <a
                href={links.linkedin}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Linkedin className="h-3.5 w-3.5 text-[#4F46E5]" aria-hidden="true" />
                LinkedIn
                <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          <Button
            fullWidth
            size="lg"
            onClick={() => onSayHi?.(matchId)}
            className="bg-[#22C55E] hover:bg-emerald-600 focus-visible:ring-[#22C55E]"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            Say Hi
          </Button>
          <Button variant="outline" fullWidth size="md" onClick={onKeepSwiping}>
            Keep Swiping
          </Button>
        </div>
      </motion.div>
    </div>
  );
}

export default MatchOverlay;
