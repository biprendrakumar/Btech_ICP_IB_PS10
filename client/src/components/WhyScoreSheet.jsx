import { CheckCircle2 } from 'lucide-react';
import { Button, Modal } from './index.js';

const SCORE_BREAKDOWN_FIELDS = [
  { key: 'complementarity', label: 'Skill Complementarity', max: 40 },
  { key: 'interests', label: 'Shared Interests', max: 20 },
  { key: 'availability', label: 'Schedule Overlap', max: 20 },
  { key: 'experience', label: 'Experience Balance', max: 10 },
  { key: 'proximity', label: 'Location / Mode Fit', max: 10 },
];

export function WhyScoreSheet({ isOpen, onClose, card }) {
  if (!card) return null;

  const scoreObj = typeof card.score === 'object' && card.score !== null ? card.score : {};
  const breakdown = scoreObj.breakdown || card.breakdown || scoreObj;
  const total =
    typeof card.score === 'number'
      ? card.score
      : scoreObj.total ?? card.compatibilityScore ?? card.matchScore ?? 0;
  const reasons = Array.isArray(card.reasons)
    ? card.reasons
    : Array.isArray(scoreObj.reasons)
    ? scoreObj.reasons
    : [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Why ${card.name || 'this match'}? (${Math.round(total)}/100)`}
      maxWidth="max-w-md"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          Got it
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="space-y-3">
          {SCORE_BREAKDOWN_FIELDS.map(({ key, label, max }) => {
            const rawVal = Number(breakdown?.[key] ?? 0);
            const value = Math.min(max, Math.max(0, rawVal));
            const pct = Math.round((value / max) * 100);

            return (
              <div key={key}>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>{label}</span>
                  <span className="text-[#4F46E5]">
                    {value}/{max}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#4F46E5] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {reasons.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <p className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
              Match Highlights
            </p>
            <ul className="space-y-1.5">
              {reasons.map((reason, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs text-slate-700"
                >
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#22C55E]"
                    aria-hidden="true"
                  />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default WhyScoreSheet;
