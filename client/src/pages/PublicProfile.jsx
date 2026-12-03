import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Clock,
  ExternalLink,
  Github,
  Globe,
  GraduationCap,
  Linkedin,
  Lock,
  Mail,
  MapPin,
} from 'lucide-react';
import {
  Avatar,
  Card,
  ErrorState,
  LoadingState,
} from '../components/index.js';
import profileService from '../services/profile.service.js';
import { AVAILABILITY_SLOTS } from '../utils/constants.js';

const SLOT_LABELS = Object.fromEntries(
  AVAILABILITY_SLOTS.map((s) => [s.value, s.label])
);

export function PublicProfile() {
  const { username } = useParams();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await profileService.getPublicProfile(username);
      setProfile(data);
    } catch (err) {
      setError(err?.message || 'Unable to load builder profile.');
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <LoadingState variant="skeleton" count={2} message="Loading builder profile..." />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <ErrorState
          title="Profile unavailable"
          message={error || 'This builder profile could not be found.'}
          onRetry={loadProfile}
        />
      </div>
    );
  }

  const isMatched = Boolean(profile.isMatched || profile.matched);
  const skills = Array.isArray(profile.skills) ? profile.skills : [];
  const roles = Array.isArray(profile.roles) ? profile.roles : [];
  const interests = Array.isArray(profile.interests) ? profile.interests : [];
  const availability = Array.isArray(profile.availability)
    ? profile.availability
    : Array.isArray(profile.availability?.slots)
    ? profile.availability.slots
    : [];
  const links = profile.links || {};

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
      <Card>
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Avatar
            src={profile.photoUrl || profile.avatarUrl}
            name={profile.name || username}
            size="xl"
          />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-bold text-slate-900">
              {profile.name || username}
            </h1>
            {profile.headline && (
              <p className="mt-0.5 text-sm font-medium text-[#4F46E5]">
                {profile.headline}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
              {profile.college && (
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                  {profile.college}
                </span>
              )}
              {profile.city && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {profile.city}
                </span>
              )}
            </div>
          </div>
        </div>

        {(profile.whatIWantToBuild || profile.bio) && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              What I Want To Build
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
              {profile.whatIWantToBuild || profile.bio}
            </p>
          </div>
        )}

        {/* Roles */}
        {roles.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              Roles
            </h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {roles.map((role) => (
                <span
                  key={role}
                  className="rounded-full bg-[#FF5A5F]/10 px-3 py-1 text-xs font-semibold text-[#FF5A5F]"
                >
                  {role}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Skills with 1-5 level bars */}
        {skills.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              Skills
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {skills.map((skill) => {
                const name = skill.name || skill.skill?.name || 'Skill';
                const level = Math.min(5, Math.max(1, Number(skill.level) || 1));
                return (
                  <div
                    key={name}
                    className="rounded-xl border border-slate-100 bg-[#FAFAFB] p-3"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                      <span>{name}</span>
                      <span className="text-[#4F46E5]">{level}/5</span>
                    </div>
                    <div
                      className="mt-2 grid grid-cols-5 gap-1"
                      aria-label={`${name} proficiency ${level} out of 5`}
                    >
                      {[1, 2, 3, 4, 5].map((step) => (
                        <div
                          key={step}
                          className={`h-1.5 rounded-full ${
                            step <= level ? 'bg-[#4F46E5]' : 'bg-slate-200'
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
        {(availability.length > 0 || interests.length > 0) && (
          <div className="mt-5 grid gap-5 border-t border-slate-100 pt-4 sm:grid-cols-2">
            {availability.length > 0 && (
              <div>
                <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-500 uppercase">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Availability
                </h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {availability.map((slot) => (
                    <span
                      key={slot}
                      className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                    >
                      {SLOT_LABELS[slot] || slot}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {interests.length > 0 && (
              <div>
                <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                  Interests
                </h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {interests.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-[#4F46E5]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Private Contact Links (Privacy Rule) */}
        <div className="mt-6 border-t border-slate-100 pt-4">
          <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
            Contact & Links
          </h2>

          {isMatched ? (
            <div className="mt-3 flex flex-wrap gap-2.5">
              {profile.email && (
                <a
                  href={`mailto:${profile.email}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Mail className="h-4 w-4 text-[#FF5A5F]" aria-hidden="true" />
                  {profile.email}
                </a>
              )}
              {links.github && (
                <a
                  href={links.github}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Github className="h-4 w-4" aria-hidden="true" />
                  GitHub
                  <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                </a>
              )}
              {links.linkedin && (
                <a
                  href={links.linkedin}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Linkedin className="h-4 w-4 text-[#4F46E5]" aria-hidden="true" />
                  LinkedIn
                  <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                </a>
              )}
              {links.portfolio && (
                <a
                  href={links.portfolio}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Globe className="h-4 w-4 text-[#22C55E]" aria-hidden="true" />
                  Portfolio
                  <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                </a>
              )}
            </div>
          ) : (
            <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <Lock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span>
                GitHub, LinkedIn, Portfolio, and Email are private and unlock
                automatically once you mutually match.
              </span>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

export default PublicProfile;
