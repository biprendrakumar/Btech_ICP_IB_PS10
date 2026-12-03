import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button, Input, Modal } from './index.js';
import teamService from '../services/team.service.js';
import { BUILDER_ROLES } from '../utils/constants.js';

export function CreateTeamModal({
  isOpen,
  onClose,
  onCreated,
  defaultEventId = '',
  maxLimit = 6,
}) {
  const [form, setForm] = useState({
    name: '',
    eventId: defaultEventId,
    maxSize: Math.min(4, maxLimit),
    openRoles: [],
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const toggleRole = (role) => {
    setForm((prev) => {
      const exists = prev.openRoles.includes(role);
      return {
        ...prev,
        openRoles: exists
          ? prev.openRoles.filter((r) => r !== role)
          : [...prev.openRoles, role],
      };
    });
  };

  const validate = () => {
    const errors = {};
    if (!form.name.trim()) errors.name = 'Team name is required.';
    if (!form.eventId.trim()) errors.eventId = 'Event ID is required.';
    if (Number(form.maxSize) < 2 || Number(form.maxSize) > maxLimit) {
      errors.maxSize = `Team size must be between 2 and ${maxLimit}.`;
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    setServerError('');
    try {
      const created = await teamService.createTeam({
        name: form.name.trim(),
        eventId: form.eventId.trim(),
        maxSize: Number(form.maxSize),
        openRoles: form.openRoles,
      });
      onCreated?.(created);
      onClose?.();
    } catch (err) {
      setServerError(err?.message || 'Could not create team.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create a Hackathon Team"
      maxWidth="max-w-md"
    >
      {serverError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          label="Team Name"
          name="name"
          placeholder="ByteBuilders"
          value={form.name}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          error={fieldErrors.name}
          required
        />

        {!defaultEventId && (
          <Input
            label="Hackathon Event ID"
            name="eventId"
            placeholder="Paste event ID"
            value={form.eventId}
            onChange={(e) => setForm((p) => ({ ...p, eventId: e.target.value }))}
            error={fieldErrors.eventId}
            required
          />
        )}

        <Input
          label={`Max Team Size (2–${maxLimit})`}
          name="maxSize"
          type="number"
          min={2}
          max={maxLimit}
          value={form.maxSize}
          onChange={(e) => setForm((p) => ({ ...p, maxSize: e.target.value }))}
          error={fieldErrors.maxSize}
        />

        <div>
          <span className="mb-2 block text-sm font-medium text-slate-700">
            Open Roles Needed
          </span>
          <div className="flex flex-wrap gap-1.5">
            {BUILDER_ROLES.map((role) => {
              const active = form.openRoles.includes(role);
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => toggleRole(role)}
                  className={`rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors ${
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

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" isLoading={submitting}>
            Create Team
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default CreateTeamModal;
