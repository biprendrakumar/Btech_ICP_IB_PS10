import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import profileService from '../services/profile.service.js';
import { LoadingState } from './LoadingState.jsx';

export function SkillPicker({ value = [], onChange, maxSkills = 12 }) {
  const [taxonomy, setTaxonomy] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    async function loadSkills() {
      setLoading(true);
      setError('');
      try {
        const list = await profileService.getSkills();
        if (active) setTaxonomy(list);
      } catch (err) {
        if (active) {
          setError(
            err?.message || 'Unable to load skills taxonomy from server.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadSkills();
    return () => {
      active = false;
    };
  }, []);

  const normalizedTaxonomy = useMemo(
    () =>
      taxonomy.map((item) =>
        typeof item === 'string'
          ? { id: item, name: item, category: 'General' }
          : {
              id: item._id || item.id || item.name,
              name: item.name || item.label || String(item),
              category: item.category || 'General',
            }
      ),
    [taxonomy]
  );

  const selectedNames = useMemo(
    () => new Set(value.map((s) => s.name.toLowerCase())),
    [value]
  );

  const filteredSuggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return normalizedTaxonomy
      .filter((item) => !selectedNames.has(item.name.toLowerCase()))
      .filter((item) => !q || item.name.toLowerCase().includes(q))
      .slice(0, 12);
  }, [normalizedTaxonomy, selectedNames, query]);

  const handleAddSkill = (skillItem) => {
    if (value.length >= maxSkills) return;
    if (selectedNames.has(skillItem.name.toLowerCase())) return;
    onChange([
      ...value,
      {
        skillId: skillItem.id,
        name: skillItem.name,
        level: 3,
      },
    ]);
    setQuery('');
  };

  const handleLevelChange = (skillName, level) => {
    onChange(
      value.map((item) =>
        item.name === skillName ? { ...item, level } : item
      )
    );
  };

  const handleRemoveSkill = (skillName) => {
    onChange(value.filter((item) => item.name !== skillName));
  };

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search skills (e.g. React, Python, Figma)..."
          aria-label="Search skills taxonomy"
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 focus:outline-none"
        />
      </div>

      {loading ? (
        <LoadingState variant="spinner" message="Loading skills taxonomy..." />
      ) : error ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
          {error}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {filteredSuggestions.length > 0 ? (
            filteredSuggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleAddSkill(item)}
                disabled={value.length >= maxSkills}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-[#4F46E5] hover:bg-indigo-50 hover:text-[#4F46E5] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.name}</span>
              </button>
            ))
          ) : (
            <p className="text-xs text-slate-500">
              {query
                ? 'No matching skills found in taxonomy.'
                : 'All suggested skills added.'}
            </p>
          )}
        </div>
      )}

      {value.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Selected skills ({value.length}/{maxSkills})</span>
            <span>Rate 1 (basic) – 5 (expert)</span>
          </div>
          {value.map((skill) => (
            <div
              key={skill.name}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
            >
              <span className="text-sm font-semibold text-slate-800">
                {skill.name}
              </span>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1" role="group" aria-label={`Proficiency for ${skill.name}`}>
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => handleLevelChange(skill.name, lvl)}
                      className={`h-7 w-7 rounded-lg text-xs font-bold transition-colors ${
                        skill.level >= lvl
                          ? 'bg-[#4F46E5] text-white'
                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveSkill(skill.name)}
                  aria-label={`Remove ${skill.name}`}
                  className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default SkillPicker;
