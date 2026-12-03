import { useCallback, useEffect, useState } from 'react';
import { Check, Plus, ShieldAlert, Tags, UserCheck, X } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Toast,
} from '../components/index.js';
import organiserService from '../services/organiser.service.js';

const TABS = [
  { id: 'reports', label: 'Reports Queue', icon: ShieldAlert },
  { id: 'organisers', label: 'Organiser Approvals', icon: UserCheck },
  { id: 'skills', label: 'Skills Taxonomy', icon: Tags },
];

export function AdminDashboard() {
  const [activeTab, setActiveTab] = useState('reports');
  const [reports, setReports] = useState([]);
  const [organisers, setOrganisers] = useState([]);
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCategory, setNewSkillCategory] = useState('Frontend');
  const [toast, setToast] = useState({ message: '', type: 'info' });

  const loadTab = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (activeTab === 'reports') {
        const list = await organiserService.getAdminReports();
        setReports(list);
      } else if (activeTab === 'organisers') {
        const list = await organiserService.getPendingOrganisers();
        setOrganisers(list);
      } else {
        const list = await organiserService.getAdminSkills();
        setSkills(list);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  const handleResolveReport = async (reportId, status) => {
    setBusyId(reportId);
    try {
      await organiserService.resolveAdminReport(reportId, { status });
      setToast({ message: `Report marked ${status}.`, type: 'success' });
      await loadTab();
    } catch (err) {
      setToast({
        message: err?.message || 'Failed to update report.',
        type: 'error',
      });
    } finally {
      setBusyId('');
    }
  };

  const handleBanUser = async (userId) => {
    if (!userId) return;
    setBusyId(userId);
    try {
      await organiserService.updateAdminUser(userId, { banned: true });
      setToast({ message: 'User has been banned.', type: 'info' });
      await loadTab();
    } catch (err) {
      setToast({
        message: err?.message || 'Failed to ban user.',
        type: 'error',
      });
    } finally {
      setBusyId('');
    }
  };

  const handleOrganiserApproval = async (userId, approved) => {
    setBusyId(userId);
    try {
      await organiserService.updateAdminUser(userId, {
        organiserApproved: approved,
      });
      setToast({
        message: approved ? 'Organiser approved!' : 'Organiser rejected.',
        type: approved ? 'success' : 'info',
      });
      await loadTab();
    } catch (err) {
      setToast({
        message: err?.message || 'Failed to update organiser status.',
        type: 'error',
      });
    } finally {
      setBusyId('');
    }
  };

  const handleAddSkill = async (e) => {
    e.preventDefault();
    if (!newSkillName.trim()) return;
    setBusyId('add-skill');
    try {
      await organiserService.createAdminSkill({
        name: newSkillName.trim(),
        category: newSkillCategory.trim() || 'General',
      });
      setNewSkillName('');
      setToast({ message: 'Skill added to taxonomy!', type: 'success' });
      await loadTab();
    } catch (err) {
      setToast({
        message: err?.message || 'Could not add skill.',
        type: 'error',
      });
    } finally {
      setBusyId('');
    }
  };

  const handleToggleSkill = async (skill) => {
    const id = skill._id || skill.id;
    setBusyId(id);
    try {
      await organiserService.updateAdminSkill(id, {
        active: !(skill.active ?? true),
      });
      await loadTab();
    } catch (err) {
      setToast({
        message: err?.message || 'Could not update skill.',
        type: 'error',
      });
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Admin Console</h1>
        <p className="text-sm text-slate-500">
          Moderate safety reports, approve organisers, and manage skills.
        </p>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap gap-2">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[#4F46E5] bg-[#4F46E5] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <LoadingState variant="skeleton" count={3} message="Loading..." />
      ) : error ? (
        <ErrorState title="Admin view unavailable" message={error} onRetry={loadTab} />
      ) : activeTab === 'reports' ? (
        reports.length === 0 ? (
          <EmptyState
            title="No open reports"
            description="The safety queue is clear."
          />
        ) : (
          <div className="space-y-3">
            {reports.map((rep) => {
              const id = rep._id || rep.id;
              const targetId = rep.targetUserId?._id || rep.targetUserId;
              return (
                <Card key={id} className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                      {rep.reason || 'REPORT'}
                    </span>
                    <p className="mt-1.5 text-sm font-semibold text-slate-900">
                      Target: {rep.targetUserId?.name || targetId || 'User'}
                    </p>
                    {rep.details && (
                      <p className="mt-1 text-xs text-slate-600">{rep.details}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={busyId === id}
                      onClick={() => handleResolveReport(id, 'DISMISSED')}
                    >
                      Dismiss
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      isLoading={busyId === id}
                      onClick={() => handleResolveReport(id, 'RESOLVED')}
                    >
                      Resolve
                    </Button>
                    {targetId && (
                      <Button
                        size="sm"
                        variant="danger"
                        isLoading={busyId === targetId}
                        onClick={() => handleBanUser(targetId)}
                      >
                        Ban User
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : activeTab === 'organisers' ? (
        organisers.length === 0 ? (
          <EmptyState
            title="No pending organiser approvals"
            description="All organiser requests have been reviewed."
          />
        ) : (
          <div className="space-y-3">
            {organisers.map((org) => {
              const id = org._id || org.id;
              return (
                <Card key={id} className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{org.name}</p>
                    <p className="text-xs text-slate-500">{org.email}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={busyId === id}
                      onClick={() => handleOrganiserApproval(id, false)}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Reject
                    </Button>
                    <Button
                      size="sm"
                      isLoading={busyId === id}
                      onClick={() => handleOrganiserApproval(id, true)}
                      className="bg-[#22C55E] hover:bg-emerald-600"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Approve
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-5">
          <Card>
            <h2 className="mb-3 text-base font-bold text-slate-900">
              Add Skill to Taxonomy
            </h2>
            <form onSubmit={handleAddSkill} className="flex flex-col gap-3 sm:flex-row">
              <Input
                placeholder="Skill name (e.g. PyTorch)"
                value={newSkillName}
                onChange={(e) => setNewSkillName(e.target.value)}
                required
              />
              <Input
                placeholder="Category (e.g. ML)"
                value={newSkillCategory}
                onChange={(e) => setNewSkillCategory(e.target.value)}
              />
              <Button
                type="submit"
                size="md"
                isLoading={busyId === 'add-skill'}
                className="shrink-0"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Skill
              </Button>
            </form>
          </Card>

          <Card>
            <h2 className="mb-3 text-base font-bold text-slate-900">
              Master Skills ({skills.length})
            </h2>
            {skills.length === 0 ? (
              <p className="text-sm text-slate-500">No skills configured yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {skills.map((skill) => {
                  const id = skill._id || skill.id || skill.name;
                  const active = skill.active ?? true;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={busyId === id}
                      onClick={() => handleToggleSkill(skill)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-indigo-200 bg-indigo-50 text-[#4F46E5]'
                          : 'border-slate-200 bg-slate-100 text-slate-400 line-through'
                      }`}
                    >
                      {skill.name}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default AdminDashboard;
