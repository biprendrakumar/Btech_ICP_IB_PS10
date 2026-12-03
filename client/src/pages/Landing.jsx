import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Code2,
  Flame,
  Heart,
  Layers,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { Button, Card } from '../components/index.js';
import { useAuth } from '../hooks/useAuth.js';
import { getDefaultRouteForRole } from '../utils/constants.js';

const STEPS = [
  {
    step: '01',
    title: 'Rate Your Stack & Role',
    description:
      'Add your core skills (1–5), preferred roles, timezone availability, and hackathon tracks in under two minutes.',
    icon: Code2,
  },
  {
    step: '02',
    title: 'Swipe Compatibility-Ranked Cards',
    description:
      'Browse builders and open teams ranked by complementary skills, schedule overlap, and shared interests.',
    icon: Layers,
  },
  {
    step: '03',
    title: 'Match, Unlock & Ship',
    description:
      'Mutual right-swipes unlock GitHub/LinkedIn links, real-time chat, and one-click team formation.',
    icon: Users,
  },
];

const PREVIEW_HACKATHONS = [
  {
    name: 'Global AI Builders Hack',
    dates: 'Dec 12 – Dec 14',
    mode: 'Remote · 48h',
    builders: 340,
    openTeams: 42,
    tags: ['LLMs', 'Full-Stack', 'Design'],
  },
  {
    name: 'FinTech Sprint 2026',
    dates: 'Jan 09 – Jan 11',
    mode: 'Hybrid · 36h',
    builders: 185,
    openTeams: 24,
    tags: ['APIs', 'Security', 'React'],
  },
];

export function Landing() {
  const { isAuthenticated, role } = useAuth();
  const dashboardRoute = getDefaultRouteForRole(role);

  return (
    <div className="w-full">
      {/* Hero */}
      <section className="mx-auto max-w-6xl px-4 pt-10 pb-14 sm:pt-16 sm:pb-20">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#FF5A5F]/20 bg-[#FF5A5F]/10 px-3.5 py-1 text-xs font-semibold text-[#FF5A5F]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Compatibility-first hackathon team matching</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.1]">
              Swipe into your{' '}
              <span className="text-[#FF5A5F]">dream hackathon team</span> before
              the clock starts.
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              TeamUp pairs builders by complementary skills, availability, and
              hackathon goals. Skip awkward Discord cold-DMs—match mutually,
              unlock profiles, and start building.
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              {isAuthenticated ? (
                <Link to={dashboardRoute} className="w-full sm:w-auto">
                  <Button size="lg" fullWidth>
                    Go to Dashboard
                    <ArrowRight className="ml-1 inline h-4 w-4" aria-hidden="true" />
                  </Button>
                </Link>
              ) : (
                <>
                  <Link to="/signup" className="w-full sm:w-auto">
                    <Button size="lg" fullWidth>
                      Get Started Free
                    </Button>
                  </Link>
                  <Link to="/login" className="w-full sm:w-auto">
                    <Button variant="outline" size="lg" fullWidth>
                      Log In
                    </Button>
                  </Link>
                </>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#22C55E]" aria-hidden="true" />
                Skill-weighted ranking
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#22C55E]" aria-hidden="true" />
                Private contact unlock
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#22C55E]" aria-hidden="true" />
                Organiser analytics
              </span>
            </div>
          </div>

          {/* Sample Swipe Card Preview */}
          <div className="lg:col-span-5">
            <Card className="relative mx-auto max-w-sm border-slate-200 shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#22C55E]">
                    94% Match
                  </span>
                  <h2 className="mt-2 text-lg font-bold text-slate-900">
                    Aarav Mehta
                  </h2>
                  <p className="text-xs font-medium text-[#4F46E5]">
                    Backend & AI Engineer · Full Weekend
                  </p>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-sm font-bold text-[#4F46E5]">
                  AM
                </div>
              </div>

              <p className="mt-3 text-sm text-slate-600">
                Looking for a frontend & UI builder to ship an AI code-review
                assistant in 48h.
              </p>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {['Node.js (5/5)', 'Python (4/5)', 'MongoDB (4/5)'].map((skill) => (
                  <span
                    key={skill}
                    className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {skill}
                  </span>
                ))}
              </div>

              <div className="mt-5 flex items-center justify-center gap-5 border-t border-slate-100 pt-4">
                <span
                  aria-label="Pass preview"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-[#94A3B8] shadow-xs"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </span>
                <span
                  aria-label="Match preview"
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FF5A5F] text-white shadow-sm"
                >
                  <Heart className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* How Compatibility Matching Works */}
      <section className="border-y border-slate-200/80 bg-white py-14">
        <div className="mx-auto max-w-6xl px-4">
          <div className="max-w-2xl">
            <p className="text-xs font-bold tracking-wider text-[#4F46E5] uppercase">
              How it works
            </p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
              From solo builder to balanced squad in minutes
            </h2>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-3">
            {STEPS.map(({ step, title, description, icon: Icon }) => (
              <Card key={step} className="flex flex-col justify-between bg-[#FAFAFB]">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4F46E5]/10 text-[#4F46E5]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-bold text-slate-400">{step}</span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">
                    {title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {description}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Live Hackathon Preview */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold tracking-wider text-[#FF5A5F] uppercase">
              Live Hackathon Preview
            </p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">
              Active spaces looking for teammates
            </h2>
          </div>
          {!isAuthenticated && (
            <Link
              to="/signup"
              className="text-sm font-semibold text-[#4F46E5] hover:underline"
            >
              Join an event →
            </Link>
          )}
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {PREVIEW_HACKATHONS.map((event) => (
            <Card key={event.name} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <Calendar className="h-3.5 w-3.5 text-[#4F46E5]" aria-hidden="true" />
                    {event.dates}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {event.mode}
                  </span>
                </div>
                <h3 className="mt-2.5 text-lg font-bold text-slate-900">
                  {event.name}
                </h3>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {event.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-[#4F46E5]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium text-slate-600">
                <span>{event.builders} builders active</span>
                <span className="text-[#22C55E]">{event.openTeams} open teams</span>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row">
          <div className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <Flame className="h-4 w-4 text-[#FF5A5F]" aria-hidden="true" />
            <span>TeamUp</span>
          </div>
          <p>Built for hackathon builders & organisers.</p>
        </div>
      </footer>
    </div>
  );
}

export default Landing;
