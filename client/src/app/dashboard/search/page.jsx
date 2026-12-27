"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_ENDPOINTS } from '../../../constants';
import { api } from '../../../lib/api';
import { useProjects } from '../../../contexts/ProjectsContext';
import styles from './search.module.scss';

const SAVED_VIEWS_KEY = 'taskero-saved-search-views';

const INITIAL_FILTERS = {
  type: 'all',
  status: '',
  priority: '',
  tag: '',
  due_after: '',
  due_before: '',
};

const SCOPE_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'tasks', label: 'Tasks' },
  { value: 'projects', label: 'Projects' },
  { value: 'comments', label: 'Comments' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'Any status' },
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
];

const PRIORITY_OPTIONS = [
  { value: '', label: 'Any priority' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export default function SearchPage() {
  const router = useRouter();
  const { selectProject } = useProjects();

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [results, setResults] = useState([]);
  const [counts, setCounts] = useState({ total: 0, tasks: 0, projects: 0, comments: 0 });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const [savedViews, setSavedViews] = useState([]);
  const [viewName, setViewName] = useState('');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_VIEWS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedViews(parsed);
      }
    } catch {
      // Ignore malformed localStorage state
    }
  }, []);

  const persistViews = (nextViews) => {
    setSavedViews(nextViews);
    try {
      localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(nextViews));
    } catch {
      // Ignore quota errors
    }
  };

  const executeSearch = useCallback(async (searchQuery, activeFilters) => {
    setIsLoading(true);
    setError('');
    setHasSearched(true);

    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (activeFilters.type && activeFilters.type !== 'all') params.set('type', activeFilters.type);
    if (activeFilters.status) params.set('status', activeFilters.status);
    if (activeFilters.priority) params.set('priority', activeFilters.priority);
    if (activeFilters.tag.trim()) params.set('tag', activeFilters.tag.trim());
    if (activeFilters.due_after) params.set('due_after', activeFilters.due_after);
    if (activeFilters.due_before) params.set('due_before', activeFilters.due_before);

    try {
      const data = await api(`${API_ENDPOINTS.SEARCH.ALL}?${params.toString()}`, undefined, false);
      setResults(data?.results || []);
      setCounts(data?.counts || { total: 0, tasks: 0, projects: 0, comments: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Debounced autocomplete suggestions
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ q: query.trim() }).toString();
        const data = await api(`${API_ENDPOINTS.SEARCH.SUGGESTIONS}?${qs}`, undefined, false);
        setSuggestions(data?.suggestions || []);
      } catch {
        setSuggestions([]);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSubmit = (e) => {
    e.preventDefault();
    executeSearch(query, filters);
  };

  const updateFilter = (key, value) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    if (hasSearched) {
      executeSearch(query, next);
    }
  };

  const handleSaveView = (e) => {
    e.preventDefault();
    const name = viewName.trim();
    if (!name) return;
    const nextView = {
      id: `${Date.now()}`,
      name,
      query: query.trim(),
      filters,
    };
    persistViews([nextView, ...savedViews.filter((v) => v.name !== name)]);
    setViewName('');
  };

  const handleApplyView = (view) => {
    setQuery(view.query || '');
    const nextFilters = { ...INITIAL_FILTERS, ...(view.filters || {}) };
    setFilters(nextFilters);
    executeSearch(view.query || '', nextFilters);
  };

  const handleDeleteView = (id) => {
    persistViews(savedViews.filter((v) => v.id !== id));
  };

  const handleOpenResult = (item) => {
    if (item.type === 'project') {
      selectProject(item.id);
      router.push(`/dashboard/projects/${item.id}`);
      return;
    }
    if (item.project_id) {
      selectProject(item.project_id);
    }
    router.push('/dashboard');
  };

  const activeChips = [
    filters.status && { key: 'status', label: `Status: ${filters.status.replace('_', ' ')}` },
    filters.priority && { key: 'priority', label: `Priority: ${filters.priority}` },
    filters.tag && { key: 'tag', label: `Tag: ${filters.tag}` },
    filters.due_after && { key: 'due_after', label: `After: ${filters.due_after}` },
    filters.due_before && { key: 'due_before', label: `Before: ${filters.due_before}` },
  ].filter(Boolean);

  return (
    <div className={styles.searchPage}>
      <div className={styles.header}>
        <h1>Search</h1>
        <p>Find tasks, projects, and comments using keywords, quotes, boolean operators (AND, OR, NOT, -term), tags, and dates.</p>
      </div>

      <form role="search" className={styles.searchForm} onSubmit={handleSubmit}>
          <div className={styles.searchBarRow}>
            <input
              type="search"
              className={styles.searchInput}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Search e.g. "auth redirect" OR Kanban -draft tag:backend'
              aria-label="Search tasks, projects, and comments"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            <button type="submit" className={styles.searchBtn} disabled={isLoading}>
              {isLoading ? 'Searching...' : 'Search'}
            </button>
            <button
              type="button"
              className={styles.toggleBtn}
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((prev) => !prev)}
            >
              {showAdvanced ? 'Hide filters' : 'Filters'}
            </button>
          </div>

          {suggestions.length > 0 && (
            <div className={styles.suggestionsRow} aria-label="Search suggestions">
              {suggestions.map((s) => (
                <button
                  key={`${s.kind}-${s.value}`}
                  type="button"
                  className={styles.suggestionChip}
                  onClick={() => {
                    const nextQuery = s.value.endsWith(':') ? `${query.trim()} ${s.value}`.trim() : s.value;
                    setQuery(nextQuery);
                    if (!s.value.endsWith(':')) {
                      executeSearch(nextQuery, filters);
                    }
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          <div className={styles.chipsRow} role="group" aria-label="Result type filter">
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`${styles.filterChip} ${filters.type === opt.value ? styles.filterChipActive : ''}`}
                aria-pressed={filters.type === opt.value}
                onClick={() => updateFilter('type', opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {showAdvanced && (
            <div className={styles.advancedPanel}>
              <div className={styles.filterField}>
                <label htmlFor="search-status">Status</label>
                <select
                  id="search-status"
                  value={filters.status}
                  onChange={(e) => updateFilter('status', e.target.value)}
                >
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o.value || 'any'} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div className={styles.filterField}>
                <label htmlFor="search-priority">Priority</label>
                <select
                  id="search-priority"
                  value={filters.priority}
                  onChange={(e) => updateFilter('priority', e.target.value)}
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value || 'any'} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div className={styles.filterField}>
                <label htmlFor="search-tag">Tag / Category</label>
                <input
                  id="search-tag"
                  type="text"
                  value={filters.tag}
                  onChange={(e) => updateFilter('tag', e.target.value)}
                  placeholder="e.g. backend"
                />
              </div>
              <div className={styles.filterField}>
                <label htmlFor="search-due-after">Due after</label>
                <input
                  id="search-due-after"
                  type="date"
                  value={filters.due_after}
                  onChange={(e) => updateFilter('due_after', e.target.value)}
                />
              </div>
              <div className={styles.filterField}>
                <label htmlFor="search-due-before">Due before</label>
                <input
                  id="search-due-before"
                  type="date"
                  value={filters.due_before}
                  onChange={(e) => updateFilter('due_before', e.target.value)}
                />
              </div>
            </div>
          )}

          {activeChips.length > 0 && (
            <div className={styles.chipsRow} aria-label="Active filters">
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  className={styles.activeChip}
                  onClick={() => updateFilter(chip.key, '')}
                  aria-label={`Remove ${chip.label}`}
                >
                  {chip.label} ×
                </button>
              ))}
            </div>
          )}
        </form>

      <section className={styles.savedViewsSection} aria-label="Saved search views">
        <form className={styles.saveViewForm} onSubmit={handleSaveView}>
          <input
            type="text"
            className={styles.saveViewInput}
            value={viewName}
            onChange={(e) => setViewName(e.target.value)}
            placeholder="Name this view..."
            aria-label="Saved view name"
          />
          <button type="submit" className={styles.toggleBtn} disabled={!viewName.trim()}>
            Save view
          </button>
        </form>

        {savedViews.length > 0 && (
          <div className={styles.chipsRow}>
            {savedViews.map((view) => (
              <div key={view.id} className={styles.savedViewPill}>
                <button
                  type="button"
                  className={styles.savedViewBtn}
                  onClick={() => handleApplyView(view)}
                >
                  {view.name}
                </button>
                <button
                  type="button"
                  className={styles.savedViewDelete}
                  aria-label={`Delete view ${view.name}`}
                  onClick={() => handleDeleteView(view.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      {hasSearched && !isLoading && (
        <section className={styles.resultsSection} aria-label="Search results">
          <div className={styles.resultsHeader} role="status" aria-live="polite">
            {counts.total} result{counts.total === 1 ? '' : 's'} ({counts.tasks} tasks, {counts.projects} projects, {counts.comments} comments)
          </div>
          {results.length === 0 ? (
            <div className={styles.emptyState}>
              No matching results. Try broadening your query or clearing active filters.
            </div>
          ) : (
            <ul className={styles.resultsList}>
              {results.map((item) => (
                <li key={`${item.type}-${item.id}`} className={styles.resultItem}>
                  <button
                    type="button"
                    className={styles.resultButton}
                    onClick={() => handleOpenResult(item)}
                  >
                    <div className={styles.resultTop}>
                      <span className={styles.typeBadge}>{item.type}</span>
                      <span className={styles.resultTitle}>{item.title}</span>
                      {item.project_name && (
                        <span className={styles.resultMeta}>{item.project_name}</span>
                      )}
                    </div>
                    {item.snippet && <p className={styles.resultSnippet}>{item.snippet}</p>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
