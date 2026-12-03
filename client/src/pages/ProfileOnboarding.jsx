import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  ErrorState,
  Input,
  LoadingState,
  SkillPicker,
  Toast,
} from '../components/index.js';
import { useAuth } from '../hooks/useAuth.js';
import profileService from '../services/profile.service.js';
import {
  AVAILABILITY_SLOTS,
  BUILDER_ROLES,
  EXPERIENCE_LEVELS,
  MIN_SWIPE_COMPLETENESS,
} from '../utils/constants.js';

const WIZARD_STEPS = [
  { id: 1, title: 'Identity' },
  { id: 2, title: 'Skills & Roles' },
  { id: 3, title: 'Availability' },
  { id: 4, title: 'Links & Review' },
];

function computeCompleteness(form) {
  let score = 0;
  if (form.name.trim().length >= 2) score += 10;
  if (form.headline.trim().length >= 4) score += 10;
  if (form.college.trim() || form.city.trim()) score += 10;
  if (form.skills.length >= 1) score += 20;
  if (form.roles.length >= 1) score += 15;
  if (form.lookingForRoles.length >= 1) score += 10;
  if (form.availability.length >= 1) score += 10;
  if (form.whatIWantToBuild.trim().length >= 10) score += 10;
  if (
    form.links.github.trim() ||
    form.links.linkedin.trim() ||
    form.links.portfolio.trim()
  ) {
    score += 5;
  }
  return Math.min(100, score);
}

export function ProfileOnboarding() {
  const { user } = useAuth();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState({ message: '', type: 'info' });
  const [interestInput, setInterestInput] = useState('');

  const [form, setForm] = useState({
    name: user?.name || '',
    headline: '',
    photoUrl: '',
    skills: [],
    roles: [],
    lookingForRoles: [],
    interests: [],
    availability: [],
    experienceLevel: 2,
    college: '',
    city: '',
    whatIWantToBuild: '',
    links: {
      github: '',
      linkedin: '',
      portfolio: '',
    },
  });

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      setLoading(true);
      setLoadError('');
      try {
        const data = await profileService.getMyProfile();
        if (!active || !data) return;
        setForm((prev) => ({
          ...prev,
          name: data.name ?? prev.name,
          headline: data.headline ?? '',
          photoUrl: data.photoUrl ?? data.avatarUrl ?? '',
          skills: Array.isArray(data.skills) ? data.skills : [],
          roles: Array.isArray(data.roles) ? data.roles : [],
          lookingForRoles: Array.isArray(data.lookingForRoles)
            ? data.lookingForRoles
            : [],
          interests: Array.isArray(data.interests) ? data.interests : [],
          availability: Array.isArray(data.availability) ? data.availability : [],
          experienceLevel: data.experienceLevel ?? 2,
          college: data.college ?? '',
          city: data.city ?? '',
          whatIWantToBuild: data.whatIWantToBuild ?? data.bio ?? '',
          links: {
            github: data.links?.github ?? '',
            linkedin: data.links?.linkedin ?? '',
            portfolio: data.links?.portfolio ?? '',
          },
        }));
      } catch (err) {
        if (!active) return;
        if (err?.status === 404) {
          // New profile not created yet; keep defaults cleanly.
          setLoadError('');
        } else {
          setLoadError(
            err?.message || 'Could not fetch your profile. You can still fill it out.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadProfile();
    return () => {
      active = false;
    };
  }, []);

  const completeness = useMemo(() => computeCompleteness(form), [form]);
  const canSwipe = completeness >= MIN_SWIPE_COMPLETENESS;

  const toggleArrayItem = (field, item) => {
    setForm((prev) => {
      const exists = prev[field].includes(item);
      return {
        ...prev,
        [field]: exists
          ? prev[field].filter((v) => v !== item)
          : [...prev[field], item],
      };
    });
  };

  const handleAddInterest = () => {
    const trimmed = interestInput.trim();
    if (!trimmed) return;
    if (!form.interests.includes(trimmed)) {
      setForm((prev) => ({
        ...prev,
        interests: [...prev.interests, trimmed],
      }));
    }
    setInterestInput('');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await profileService.updateMyProfile(form);
      setToast({
        message: 'Profile saved successfully!',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err?.message || 'Failed to save profile.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <LoadingState variant="skeleton" count={3} message="Loading profile..." />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Builder Profile Wizard
          </h1>
          <p className="text-sm text-slate-500">
            Complete your profile so compatibility ranking finds your best squad.
          </p>
        </div>
        <div className="text-right">
          <span className="text-xs font-semibold text-slate-500">
            Completeness:{' '}
          </span>
          <span
            className={`text-sm font-bold ${
              canSwipe ? 'text-[#22C55E]' : 'text-[#FF5A5F]'
            }`}
          >
            {completeness}%
          </span>
        </div>
      </div>

      {/* Completeness Meter & Banner */}
      <div className="mb-6 space-y-3">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              canSwipe ? 'bg-[#22C55E]' : 'bg-[#FF5A5F]'
            }`}
            style={{ width: `${completeness}%` }}
          />
        </div>

        {!canSwipe ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              Profiles below <strong>{MIN_SWIPE_COMPLETENESS}%</strong> cannot
              swipe in hackathon decks. Add your skills, roles, and availability
              to unlock swiping.
            </span>
          </div>
        ) : (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" aria-hidden="true" />
            <span>Your profile is ready for compatibility matching and swiping!</span>
          </div>
        )}
      </div>

      {loadError && (
        <div className="mb-6">
          <ErrorState title="Offline or sync issue" message={loadError} />
        </div>
      )}

      {/* Stepper */}
      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {WIZARD_STEPS.map((item) => {
          const active = step === item.id;
          const completed = step > item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setStep(item.id)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                active
                  ? 'border-[#4F46E5] bg-indigo-50 text-[#4F46E5]'
                  : completed
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  active
                    ? 'bg-[#4F46E5] text-white'
                    : completed
                    ? 'bg-[#22C55E] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {item.id}
              </span>
              <span className="truncate">{item.title}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Wizard Form */}
        <Card className="lg:col-span-7">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">
                1. Identity & Background
              </h2>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                <Avatar src={form.photoUrl} name={form.name} size="lg" />
                <Input
                  label="Photo URL"
                  name="photoUrl"
                  placeholder="https://..."
                  value={form.photoUrl}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, photoUrl: e.target.value }))
                  }
                  helperText="Optional — initials are shown automatically if empty."
                />
              </div>

              <Input
                label="Full Name"
                name="name"
                value={form.name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, name: e.target.value }))
                }
                required
              />

              <Input
                label="Headline"
                name="headline"
                placeholder="Full-stack builder · React + Node.js"
                value={form.headline}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, headline: e.target.value }))
                }
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="College / Organisation"
                  name="college"
                  placeholder="IIT Delhi"
                  value={form.college}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, college: e.target.value }))
                  }
                />
                <Input
                  label="City"
                  name="city"
                  placeholder="Bengaluru"
                  value={form.city}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, city: e.target.value }))
                  }
                />
              </div>

              <div>
                <span className="mb-1.5 block text-sm font-medium text-slate-700">
                  Experience Level (1–4)
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {EXPERIENCE_LEVELS.map((lvl) => {
                    const selected = form.experienceLevel === lvl.value;
                    return (
                      <button
                        key={lvl.value}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            experienceLevel: lvl.value,
                          }))
                        }
                        className={`rounded-xl border p-2.5 text-left transition-colors ${
                          selected
                            ? 'border-[#4F46E5] bg-indigo-50 text-[#4F46E5]'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <p className="text-xs font-bold">{lvl.label}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {lvl.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  2. Skills & Team Roles
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Pick your skills from the taxonomy and rate proficiency 1–5.
                </p>
              </div>

              <SkillPicker
                value={form.skills}
                onChange={(skills) => setForm((prev) => ({ ...prev, skills }))}
              />

              <div>
                <span className="mb-2 block text-sm font-medium text-slate-700">
                  Your Roles
                </span>
                <div className="flex flex-wrap gap-2">
                  {BUILDER_ROLES.map((role) => {
                    const active = form.roles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleArrayItem('roles', role)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#FF5A5F] bg-[#FF5A5F] text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="mb-2 block text-sm font-medium text-slate-700">
                  Roles You Are Looking For
                </span>
                <div className="flex flex-wrap gap-2">
                  {BUILDER_ROLES.map((role) => {
                    const active = form.lookingForRoles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleArrayItem('lookingForRoles', role)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#4F46E5] bg-[#4F46E5] text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <h2 className="text-lg font-bold text-slate-900">
                3. Availability & Interests
              </h2>

              <div>
                <span className="mb-2 block text-sm font-medium text-slate-700">
                  Availability Slots
                </span>
                <div className="grid gap-2 sm:grid-cols-2">
                  {AVAILABILITY_SLOTS.map((slot) => {
                    const active = form.availability.includes(slot.value);
                    return (
                      <button
                        key={slot.value}
                        type="button"
                        onClick={() => toggleArrayItem('availability', slot.value)}
                        className={`rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#4F46E5] bg-indigo-50 text-[#4F46E5]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {slot.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="interest-input"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Hackathon Interests / Themes
                </label>
                <div className="flex gap-2">
                  <input
                    id="interest-input"
                    type="text"
                    value={interestInput}
                    onChange={(e) => setInterestInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddInterest();
                      }
                    }}
                    placeholder="e.g. GenAI, FinTech, Climate"
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 focus:outline-none"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddInterest}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add
                  </Button>
                </div>
                {form.interests.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {form.interests.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-[#4F46E5]"
                      >
                        {tag}
                        <button
                          type="button"
                          onClick={() => toggleArrayItem('interests', tag)}
                          aria-label={`Remove ${tag}`}
                          className="hover:text-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="what-to-build"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  What I want to build
                </label>
                <textarea
                  id="what-to-build"
                  rows={3}
                  value={form.whatIWantToBuild}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      whatIWantToBuild: e.target.value,
                    }))
                  }
                  placeholder="Share the kind of hackathon project or problem space you're excited about..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 focus:outline-none"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  4. Private Links & Save
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Your GitHub, LinkedIn, and Portfolio stay hidden until a mutual
                  match.
                </p>
              </div>

              <Input
                label="GitHub URL"
                name="github"
                placeholder="https://github.com/username"
                value={form.links.github}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    links: { ...prev.links, github: e.target.value },
                  }))
                }
              />
              <Input
                label="LinkedIn URL"
                name="linkedin"
                placeholder="https://linkedin.com/in/username"
                value={form.links.linkedin}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    links: { ...prev.links, linkedin: e.target.value },
                  }))
                }
              />
              <Input
                label="Portfolio / Website"
                name="portfolio"
                placeholder="https://yourdomain.dev"
                value={form.links.portfolio}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    links: { ...prev.links, portfolio: e.target.value },
                  }))
                }
              />
            </div>
          )}

          {/* Step Navigation */}
          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>

            <div className="flex items-center gap-2">
              {step < WIZARD_STEPS.length ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setStep((s) => Math.min(WIZARD_STEPS.length, s + 1))
                  }
                >
                  Next
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  isLoading={saving}
                  onClick={handleSave}
                >
                  Save Profile
                </Button>
              )}
            </div>
          </div>
        </Card>

        {/* Live Preview Card */}
        <div className="lg:col-span-5">
          <div className="sticky top-20 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-500 uppercase">
              <Sparkles className="h-3.5 w-3.5 text-[#FF5A5F]" aria-hidden="true" />
              <span>Live Card Preview</span>
            </div>

            <Card>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-bold text-slate-900">
                    {form.name || 'Your Name'}
                  </h3>
                  <p className="truncate text-xs font-medium text-[#4F46E5]">
                    {form.headline || 'Add a short builder headline'}
                  </p>
                  {(form.college || form.city) && (
                    <p className="mt-1 text-xs text-slate-500">
                      {[form.college, form.city].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <Avatar src={form.photoUrl} name={form.name} size="md" />
              </div>

              {form.whatIWantToBuild && (
                <p className="mt-3 text-sm text-slate-600">
                  {form.whatIWantToBuild}
                </p>
              )}

              {form.roles.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {form.roles.map((r) => (
                    <span
                      key={r}
                      className="rounded-full bg-[#FF5A5F]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#FF5A5F]"
                    >
                      {r}
                    </span>
                  ))}
                </div>
              )}

              {form.skills.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {form.skills.slice(0, 6).map((skill) => (
                    <span
                      key={skill.name}
                      className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                    >
                      {skill.name} ({skill.level}/5)
                    </span>
                  ))}
                </div>
              )}

              {form.interests.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                  {form.interests.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-[#4F46E5]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default ProfileOnboarding;
