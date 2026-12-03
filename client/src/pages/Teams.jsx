import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Plus, Users, X } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Toast,
} from '../components/index.js';
import { CreateTeamModal } from '../components/CreateTeamModal.jsx';
import teamService from '../services/team.service.js';

export function Teams() {
  const navigate = useNavigate();
  const [teams, setTeams] = useState([]);
  const [invites, setInvites] = useState([]);
  const [inviteBusyId, setInviteBusyId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'info' });

  const loadTeams = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, myInvites] = await Promise.all([
        teamService.getMyTeams(),
        teamService.getMyInvites().catch(() => []),
      ]);
      setTeams(list);
      setInvites(myInvites.filter((inv) => inv.status === 'PENDING'));
    } catch (err) {
      setError(err?.message || 'Unable to load your teams.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRespondInvite = async (inviteId, action) => {
    setInviteBusyId(inviteId);
    try {
      await teamService.respondToInvite(inviteId, action);
      setToast({
        message: action === 'ACCEPT' ? 'Joined team!' : 'Invitation declined.',
        type: action === 'ACCEPT' ? 'success' : 'info',
      });
      await loadTeams();
    } catch (err) {
      setToast({
        message:
          err?.code === 'TEAM_FULL'
            ? 'Team is already full (409 TEAM_FULL).'
            : err?.message || 'Could not respond to invitation.',
        type: 'error',
      });
    } finally {
      setInviteBusyId('');
    }
  };

  useEffect(() => {
    loadTeams();
  }, [loadTeams]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
      <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Your Teams</h1>
          <p className="text-sm text-slate-500">
            Manage squad members, open roles, invites, and join requests.
          </p>
        </div>
        <Button size="sm" onClick={() => setIsCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Team
        </Button>
      </div>

      {invites.length > 0 && (
        <div className="mb-6 space-y-3">
          <h2 className="text-sm font-bold tracking-wider text-slate-500 uppercase">
            Pending Team Invitations ({invites.length})
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {invites.map((inv) => {
              const invId = inv._id || inv.id;
              const teamName = inv.teamId?.name || 'Hackathon Team';
              const fromName = inv.fromUser?.name || 'Team Captain';
              return (
                <Card key={invId} className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{teamName}</p>
                    <p className="text-xs text-slate-500">
                      Invited by {fromName}
                      {inv.role ? ` · Role: ${inv.role}` : ''}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={inviteBusyId === invId}
                      onClick={() => handleRespondInvite(invId, 'DECLINE')}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      isLoading={inviteBusyId === invId}
                      onClick={() => handleRespondInvite(invId, 'ACCEPT')}
                      className="bg-[#22C55E] hover:bg-emerald-600"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Accept
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState variant="skeleton" count={3} message="Loading teams..." />
      ) : error ? (
        <ErrorState
          title="Could not load teams"
          message={error}
          onRetry={loadTeams}
        />
      ) : teams.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No teams yet"
          description="Create a team for an active hackathon or match with open teams in the Swipe Deck."
          action={
            <Button size="sm" onClick={() => setIsCreateOpen(true)}>
              Create Team
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map((team) => {
            const id = team._id || team.id;
            const memberCount = team.members?.length ?? 1;
            const maxSize = team.maxSize ?? 4;
            const openRoles = Array.isArray(team.openRoles) ? team.openRoles : [];

            return (
              <Card key={id} className="flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-slate-900">
                      {team.name}
                    </h2>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#4F46E5]">
                      {memberCount}/{maxSize} members
                    </span>
                  </div>
                  {openRoles.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {openRoles.map((r) => (
                        <span
                          key={r}
                          className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
                        >
                          Need: {r}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <Link to={`/teams/${id}`}>
                  <Button variant="outline" size="sm" fullWidth>
                    Manage Team
                  </Button>
                </Link>
              </Card>
            );
          })}
        </div>
      )}

      <CreateTeamModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={(created) => {
          setToast({ message: 'Team created!', type: 'success' });
          const newId = created?._id || created?.id;
          if (newId) {
            navigate(`/teams/${newId}`);
          } else {
            loadTeams();
          }
        }}
      />

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default Teams;
