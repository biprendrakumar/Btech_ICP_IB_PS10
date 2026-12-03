import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button, Input, Modal } from './index.js';
import eventService from '../services/event.service.js';

export function CreateEventModal({ isOpen, onClose, onCreated }) {
  const [form, setForm] = useState({
    name: '',
    description: '',
    startDate: '',
    endDate: '',
    teamDeadline: '',
    teamMin: 2,
    teamMax: 4,
    themesText: '',
    mode: 'HYBRID',
    location: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const errors = {};
    if (!form.name.trim()) errors.name = 'Hackathon name is required.';
    if (!form.startDate) errors.startDate = 'Start date is required.';
    if (!form.endDate) errors.endDate = 'End date is required.';
    if (Number(form.teamMin) < 1) errors.teamMin = 'Min team size must be >= 1.';
    if (Number(form.teamMax) < Number(form.teamMin)) {
      errors.teamMax = 'Max team size must be >= min team size.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (serverError) setServerError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    setServerError('');
    try {
      const themes = form.themesText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const created = await eventService.createEvent({
        name: form.name.trim(),
        description: form.description.trim(),
        startAt: new Date(form.startDate).toISOString(),
        endAt: new Date(form.endDate).toISOString(),
        teamDeadline: new Date(form.teamDeadline || form.endDate).toISOString(),
        teamMin: Number(form.teamMin),
        teamMax: Number(form.teamMax),
        themes,
      });

      onCreated?.(created);
      onClose?.();
    } catch (err) {
      setServerError(err?.message || 'Could not create hackathon.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Hackathon Space"
      maxWidth="max-w-lg"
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

      <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
        <Input
          label="Hackathon Name"
          name="name"
          placeholder="Global AI Builders Hack"
          value={form.name}
          onChange={handleChange}
          error={fieldErrors.name}
          required
        />

        <div>
          <label
            htmlFor="event-desc"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Description
          </label>
          <textarea
            id="event-desc"
            name="description"
            rows={2}
            value={form.description}
            onChange={handleChange}
            placeholder="Brief overview, judging criteria, and tracks..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 focus:outline-none"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Start Date"
            name="startDate"
            type="date"
            value={form.startDate}
            onChange={handleChange}
            error={fieldErrors.startDate}
            required
          />
          <Input
            label="End Date"
            name="endDate"
            type="date"
            value={form.endDate}
            onChange={handleChange}
            error={fieldErrors.endDate}
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Team Min"
            name="teamMin"
            type="number"
            min={1}
            value={form.teamMin}
            onChange={handleChange}
            error={fieldErrors.teamMin}
          />
          <Input
            label="Team Max"
            name="teamMax"
            type="number"
            min={1}
            value={form.teamMax}
            onChange={handleChange}
            error={fieldErrors.teamMax}
          />
          <Input
            label="Team Deadline"
            name="teamDeadline"
            type="date"
            value={form.teamDeadline}
            onChange={handleChange}
          />
        </div>

        <Input
          label="Themes (comma-separated)"
          name="themesText"
          placeholder="GenAI, FinTech, Climate"
          value={form.themesText}
          onChange={handleChange}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="event-mode"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Mode
            </label>
            <select
              id="event-mode"
              name="mode"
              value={form.mode}
              onChange={handleChange}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 focus:outline-none"
            >
              <option value="ONLINE">Online</option>
              <option value="OFFLINE">In-Person</option>
              <option value="HYBRID">Hybrid</option>
            </select>
          </div>
          <Input
            label="Location / Platform"
            name="location"
            placeholder="Bengaluru / Discord"
            value={form.location}
            onChange={handleChange}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" isLoading={submitting}>
            Create Hackathon
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default CreateEventModal;
