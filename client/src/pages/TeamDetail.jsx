import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Crown,
  LogOut,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  ErrorState,
  Input,
  LoadingState,
  Toast,
} from '../components/index.js';
import { useAuth } from '../hooks/useAuth.js';
import teamService from '../services/team.service.js';

export function TeamDetail() {
  const { id: teamId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [team, setTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [inviteTarget, setInviteTarget] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'info' });

  const loadTeam = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await teamService.getTeamById(teamId);
      setTeam(data);
    } catch (err) {
      setError(err?.message || 'Unable to load team details.');
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const handleApiError = (err, fallback) => {
    if (err?.status === 409 || err?.code === 'TEAM_FULL') {
      setToast({
        message: 'Team is already full (409 TEAM_FULL). This invite/request is no longer valid.',
        type: 'error',
      });
    } else {
      setToast({ message: err?.message || fallback, type: 'error' });
    }
  };

  const handleSendInvite = async (e) => {
    e.preventDefault();
    if (!inviteTarget.trim()) return;
    setActionBusy(true);
    try {
      await teamService.inviteToTeam(teamId, { target: inviteTarget.trim() });
      setInviteTarget('');
      setToast({ message: 'Invite sent!', type: 'success' });
      await loadTeam();
    } catch (err) {
      handleApiError(err, 'Could not send invite.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRespondInvite = async (inviteId, action) => {
    setActionBusy(true);
    try {
      await teamService.respondToInvite(inviteId, action);
      setToast({
        message: action === 'ACCEPT' ? 'Invite accepted!' : 'Invite declined.',
        type: 'info',
      });
      await loadTeam();
    } catch (err) {
      handleApiError(err, 'Could not respond to invite.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRespondRequest = async (requestId, action) => {
    setActionBusy(true);
    try {
      await teamService.respondToJoinRequest(requestId, action);
      setToast({
        message: action === 'ACCEPT' ? 'Member added to team!' : 'Request declined.',
        type: action === 'ACCEPT' ? 'success' : 'info',
      });
      await loadTeam();
    } catch (err) {
      handleApiError(err, 'Could not respond to join request.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleLeaveTeam = async () => {
    setActionBusy(true);
    try {
      await teamService.leaveTeam(teamId);
      setToast({ message: 'You left the team.', type: 'info' });
      navigate('/teams');
    } catch (err) {
      handleApiError(err, 'Could not leave team.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleTransferCaptain = async (memberId) => {
    setActionBusy(true);
    try {
      await teamService.transferCaptain(teamId, memberId);
      setToast({ message: 'Captaincy transferred!', type: 'success' });
      await loadTeam();
    } catch (err) {
      handleApiError(err, 'Could not transfer captaincy.');
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <LoadingState variant="skeleton" count={2} message="Loading team..." />
      </div>
    );
  }

  if (error || !team) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <ErrorState
          title="Team unavailable"
          message={error || 'This team could not be found.'}
          onRetry={loadTeam}
        />
      </div>
    );
  }

  const members = Array.isArray(team.members) ? team.members : [];
  const openRoles = Array.isArray(team.openRoles) ? team.openRoles : [];
  const pendingInvites = Array.isArray(team.pendingInvites || team.invites)
    ? team.pendingInvites || team.invites
    : [];
  const joinRequests = Array.isArray(team.joinRequests || team.requests)
    ? team.joinRequests || team.requests
    : [];

  const currentUserId = user?._id || user?.id;
  const captainId =
    team.captainId?._id || team.captainId?.id || team.captainId || team.captain?._id || team.captain;
  const isCaptain = Boolean(currentUserId && captainId && String(captainId) === String(currentUserId));

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:py-8">
      <Link
        to="/teams"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to teams
      </Link>

      <div className="space-y-6">
        <Card>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">{team.name}</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                {members.length} / {team.maxSize ?? 4} members
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              isLoading={actionBusy}
              onClick={handleLeaveTeam}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Leave Team
            </Button>
          </div>

          {openRoles.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <p className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
                Open Role Slots
              </p>
              <div className="flex flex-wrap gap-1.5">
                {openRoles.map((role) => (
                  <span
                    key={role}
                    className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-[#4F46E5]"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Current Members */}
        <Card>
          <h2 className="mb-4 text-base font-bold text-slate-900">
            Team Members
          </h2>
          <div className="space-y-3">
            {members.map((member) => {
              const memberObj = member.user || member;
              const memberId = memberObj._id || memberObj.id;
              const memberName = memberObj.name || 'Builder';
              const memberIsCaptain = Boolean(
                memberId && captainId && String(memberId) === String(captainId)
              );

              return (
                <div
                  key={memberId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#FAFAFB] p-3"
                >
                  <div className="flex items-center gap-3">
                    <Avatar
                      src={memberObj.photoUrl}
                      name={memberName}
                      size="sm"
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-slate-900">
                          {memberName}
                        </span>
                        {memberIsCaptain && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                            <Crown className="h-3 w-3" aria-hidden="true" />
                            Captain
                          </span>
                        )}
                      </div>
                      {member.role && (
                        <p className="text-xs text-slate-500">{member.role}</p>
                      )}
                    </div>
                  </div>

                  {isCaptain && !memberIsCaptain && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={actionBusy}
                      onClick={() => handleTransferCaptain(memberId)}
                    >
                      Make Captain
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {/* Invite Teammate (Captain) */}
        {isCaptain && (
          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
              <UserPlus className="h-4 w-4 text-[#4F46E5]" aria-hidden="true" />
              Invite a Matched Builder
            </h2>
            <form onSubmit={handleSendInvite} className="flex gap-2">
              <Input
                placeholder="Username or User ID"
                value={inviteTarget}
                onChange={(e) => setInviteTarget(e.target.value)}
                aria-label="Builder username or ID to invite"
              />
              <Button type="submit" size="md" isLoading={actionBusy}>
                <Send className="h-4 w-4" aria-hidden="true" />
                Invite
              </Button>
            </form>
          </Card>
        )}

        {/* Incoming Join Requests */}
        <Card>
          <h2 className="mb-3 text-base font-bold text-slate-900">
            Incoming Join Requests
          </h2>
          {joinRequests.length === 0 ? (
            <p className="text-sm text-slate-500">No pending join requests.</p>
          ) : (
            <div className="space-y-2.5">
              {joinRequests.map((req) => {
                const reqId = req._id || req.id;
                const applicant = req.user || req.applicant || req.fromUser || {};
                return (
                  <div
                    key={reqId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#FAFAFB] p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {applicant.name || 'Builder'}
                      </p>
                      {req.role && (
                        <p className="text-xs text-slate-500">
                          Applying for: {req.role}
                        </p>
                      )}
                    </div>
                    {isCaptain && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actionBusy}
                          onClick={() => handleRespondRequest(reqId, 'DECLINE')}
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                          Decline
                        </Button>
                        <Button
                          size="sm"
                          disabled={actionBusy}
                          onClick={() => handleRespondRequest(reqId, 'ACCEPT')}
                          className="bg-[#22C55E] hover:bg-emerald-600"
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                          Accept
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Pending Invites */}
        <Card>
          <h2 className="mb-3 text-base font-bold text-slate-900">
            Pending Invites
          </h2>
          {pendingInvites.length === 0 ? (
            <p className="text-sm text-slate-500">No pending invites.</p>
          ) : (
            <div className="space-y-2.5">
              {pendingInvites.map((inv) => {
                const invId = inv._id || inv.id;
                const invitee = inv.user || inv.invitee || inv.toUser || {};
                const inviteeId = invitee._id || invitee.id || inv.toUser;
                const isInvitee = Boolean(
                  currentUserId && inviteeId && String(inviteeId) === String(currentUserId)
                );
                return (
                  <div
                    key={invId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#FAFAFB] p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {invitee.name || inv.target || 'Invited Builder'}
                      </p>
                      <p className="text-xs text-slate-500">
                        Status: {inv.status || 'PENDING'}
                      </p>
                    </div>
                    {isInvitee && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actionBusy}
                          onClick={() => handleRespondInvite(invId, 'DECLINE')}
                        >
                          Decline
                        </Button>
                        <Button
                          size="sm"
                          disabled={actionBusy}
                          onClick={() => handleRespondInvite(invId, 'ACCEPT')}
                        >
                          Accept
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default TeamDetail;
