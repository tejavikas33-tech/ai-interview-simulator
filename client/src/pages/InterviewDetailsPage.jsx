import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Calendar,
  Clock,
  Layers,
  Edit3,
  Trash2,
  PlayCircle,
  Trophy,
  AlertCircle,
  CheckCircle2,
  X,
  Save,
  RefreshCw,
  Tag,
  ChevronDown,
  ChevronUp,
  Bot
} from 'lucide-react';
import { api } from '../api';

function StatusBadge({ status }) {
  if (status === 'completed') {
    return (
      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
        Completed
      </span>
    );
  }
  if (status === 'abandoned') {
    return (
      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
        Abandoned
      </span>
    );
  }
  return (
    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/20">
      In Progress
    </span>
  );
}

export default function InterviewDetailsPage({
  interviewId,
  onBackDashboard,
  onResumeInterview,
  onViewResults
}) {
  const [interview, setInterview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [isEditing, setIsEditing] = useState(false);
  const [formState, setFormState] = useState({
    roleTitle: '',
    category: 'technical',
    difficulty: 'mid',
    topicsText: '',
    durationMinutes: 30,
    status: 'in_progress'
  });
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Expanded state for per-question answer reveal (completed interviews only)
  const [expandedAnswers, setExpandedAnswers] = useState({});
  const toggleAnswer = (qId) =>
    setExpandedAnswers(prev => ({ ...prev, [qId]: !prev[qId] }));

  const syncFormFromInterview = (data) => {
    setFormState({
      roleTitle: data.role_title || '',
      category: data.category || 'technical',
      difficulty: data.difficulty || 'mid',
      topicsText: Array.isArray(data.topics) ? data.topics.join(', ') : '',
      durationMinutes: data.duration_minutes || 30,
      status: data.status || 'in_progress'
    });
  };

  const loadInterview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getInterview(interviewId);
      if (res?.interview) {
        setInterview(res.interview);
        syncFormFromInterview(res.interview);
      } else {
        setError('Interview session not found.');
      }
    } catch (err) {
      setError(err.message || 'Failed to load interview details.');
    } finally {
      setLoading(false);
    }
  }, [interviewId]);

  useEffect(() => {
    loadInterview();
  }, [loadInterview]);

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setActionError(null);

    const trimmedRole = formState.roleTitle.trim();
    const parsedTopics = formState.topicsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const durationNum = Number(formState.durationMinutes);

    if (trimmedRole.length < 2) {
      setActionError('Role title must be at least 2 characters.');
      return;
    }
    if (parsedTopics.length === 0) {
      setActionError('Please enter at least one topic (comma-separated).');
      return;
    }
    if (Number.isNaN(durationNum) || durationNum < 5 || durationNum > 90) {
      setActionError('Duration must be between 5 and 90 minutes.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateInterview(interview.id, {
        roleTitle: trimmedRole,
        category: formState.category,
        difficulty: formState.difficulty,
        topics: parsedTopics,
        durationMinutes: durationNum,
        status: formState.status
      });
      if (res?.interview) {
        setInterview(res.interview);
        syncFormFromInterview(res.interview);
      }
      setIsEditing(false);
    } catch (err) {
      setActionError(err.message || 'Failed to update interview.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setActionError(null);
    setDeleting(true);
    try {
      await api.deleteInterview(interview.id);
      onBackDashboard();
    } catch (err) {
      setActionError(err.message || 'Failed to delete interview.');
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4">
        <div className="glass-panel p-8 rounded-2xl border border-slate-800 text-center max-w-sm">
          <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin mx-auto mb-3" />
          <p className="text-slate-300 text-sm font-semibold">Loading interview details...</p>
        </div>
      </div>
    );
  }

  if (error || !interview) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 text-center">
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-sm mb-4 flex items-center justify-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error || 'Unable to locate interview record'}</span>
        </div>
        <div className="flex items-center justify-center gap-3">
          <button
            onClick={loadInterview}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-500 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
          <button
            onClick={onBackDashboard}
            className="px-4 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-300 hover:text-white"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const questions = interview.questions || [];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <button
          onClick={onBackDashboard}
          className="text-slate-400 hover:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
        >
          <LayoutDashboard className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setActionError(null);
              syncFormFromInterview(interview);
              setIsEditing(!isEditing);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5 text-brand-400" />
            <span>{isEditing ? 'Cancel Edit' : 'Edit Interview'}</span>
          </button>

          {!confirmDelete ? (
            <button
              onClick={() => {
                setActionError(null);
                setConfirmDelete(true);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-xs font-semibold text-rose-300 flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-rose-950/50 border border-rose-500/30 rounded-lg px-2.5 py-1">
              <span className="text-[11px] text-rose-200">Delete permanently?</span>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Confirm'}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {actionError && (
        <div className="mb-6 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Details Summary Card */}
      <div className="glass-panel rounded-2xl p-6 sm:p-8 border border-slate-800 mb-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-6">
          <div>
            <div className="flex flex-wrap items-center gap-2.5 mb-2">
              <StatusBadge status={interview.status} />
              <span className="text-[11px] uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono border border-slate-700">
                {interview.difficulty}
              </span>
              <span className="text-[11px] uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-900 text-brand-300 font-mono border border-slate-800 capitalize">
                {interview.category} Track
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              {interview.role_title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {interview.status === 'completed' ? (
              <button
                onClick={() => onViewResults(interview.id)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-emerald-600/20"
              >
                <Trophy className="w-4 h-4" />
                <span>View Full Evaluation</span>
              </button>
            ) : (
              <button
                onClick={() => onResumeInterview(interview.id)}
                className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-brand-600/20"
              >
                <PlayCircle className="w-4 h-4" />
                <span>Resume Interview</span>
              </button>
            )}
          </div>
        </div>

        {/* Metadata Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-800/80 text-xs">
          <div>
            <div className="text-slate-500 mb-1 flex items-center gap-1">
              <Layers className="w-3.5 h-3.5" />
              <span>Questions</span>
            </div>
            <div className="font-semibold text-slate-200">{interview.question_count} Questions</div>
          </div>
          <div>
            <div className="text-slate-500 mb-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Duration</span>
            </div>
            <div className="font-semibold text-slate-200">
              {interview.duration_minutes} mins
              {interview.time_spent_seconds > 0 && (
                <span className="text-slate-400 font-normal">
                  {' '}({Math.floor(interview.time_spent_seconds / 60)}m spent)
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-slate-500 mb-1 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              <span>Created</span>
            </div>
            <div className="font-semibold text-slate-200">
              {new Date(interview.created_at).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric'
              })}
            </div>
          </div>
          <div>
            <div className="text-slate-500 mb-1 flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5" />
              <span>Score / Verdict</span>
            </div>
            <div className="font-semibold text-slate-200">
              {interview.overall_score !== null && interview.overall_score !== undefined
                ? `${interview.overall_score}% (${interview.hiring_verdict || 'Evaluated'})`
                : 'Not evaluated yet'}
            </div>
          </div>
        </div>

        {/* Topics */}
        {Array.isArray(interview.topics) && interview.topics.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 flex items-center gap-1 mr-1">
              <Tag className="w-3.5 h-3.5" />
              Topics:
            </span>
            {interview.topics.map((topic, i) => (
              <span
                key={i}
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300"
              >
                {topic}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Inline Edit Form */}
      {isEditing && (
        <form
          onSubmit={handleSaveEdit}
          className="glass-panel rounded-2xl p-6 border border-brand-500/30 mb-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Edit Interview Details</h2>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="text-slate-400 hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Role Title</label>
              <input
                type="text"
                required
                value={formState.roleTitle}
                onChange={(e) => setFormState({ ...formState, roleTitle: e.target.value })}
                className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Status</label>
              <select
                value={formState.status}
                onChange={(e) => setFormState({ ...formState, status: e.target.value })}
                className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
              >
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="abandoned">Abandoned</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
              <select
                value={formState.category}
                onChange={(e) => setFormState({ ...formState, category: e.target.value })}
                className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
              >
                <option value="technical">Technical</option>
                <option value="coding">Coding</option>
                <option value="hr">HR & Behavioral</option>
                <option value="mixed">Mixed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Difficulty</label>
              <select
                value={formState.difficulty}
                onChange={(e) => setFormState({ ...formState, difficulty: e.target.value })}
                className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
              >
                <option value="entry">Entry</option>
                <option value="mid">Mid</option>
                <option value="senior">Senior</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Duration (Minutes)
              </label>
              <input
                type="number"
                min={5}
                max={90}
                value={formState.durationMinutes}
                onChange={(e) => setFormState({ ...formState, durationMinutes: e.target.value })}
                className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Topics (comma-separated)
              </label>
              <input
                type="text"
                value={formState.topicsText}
                onChange={(e) => setFormState({ ...formState, topicsText: e.target.value })}
                className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Questions Preview */}
      <div className="glass-panel rounded-2xl border border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-800/80">
          <h2 className="text-base font-bold text-white">Interview Questions ({questions.length})</h2>
        </div>
        {questions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No questions recorded for this interview session.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/60">
            {questions.map((q, idx) => {
              const hasAnswer = Boolean((q.user_answer || '').trim());
              const isCompleted = interview.status === 'completed';
              const hasScore = typeof q.score === 'number';
              const hasFeedback = Boolean((q.feedback || '').trim());
              const hasStrengths = Boolean((q.strengths || '').trim());
              const hasWeaknesses = Boolean((q.weaknesses || '').trim());
              const isExpanded = Boolean(expandedAnswers[q.id]);

              return (
                <div key={q.id} className="p-5 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-brand-400">
                        Q{q.order_index || idx + 1}
                      </span>
                      <span className="text-[11px] uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400 font-mono">
                        {q.question_type}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      {hasAnswer ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Answered
                        </span>
                      ) : (
                        <span className="text-slate-500">Not answered</span>
                      )}
                      {hasScore && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-mono text-[11px]">
                          {q.score}/100
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-slate-200 leading-relaxed">{q.question_text}</p>

                  {isCompleted && (hasScore || hasAnswer || hasFeedback || hasStrengths || hasWeaknesses) && (
                    <div className="mt-1 space-y-2.5 text-xs">
                      {hasScore && (
                        <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${Math.min(100, Math.max(0, q.score))}%` }}
                            className={`h-full rounded-full ${
                              q.score >= 80
                                ? 'bg-emerald-400'
                                : q.score >= 60
                                ? 'bg-brand-400'
                                : 'bg-amber-400'
                            }`}
                          />
                        </div>
                      )}

                      {hasAnswer && (
                        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
                              Your Answer
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleAnswer(q.id)}
                              className="text-[11px] text-brand-400 hover:text-brand-300 flex items-center gap-1 font-medium"
                            >
                              <span>{isExpanded ? 'Show less' : 'Show more'}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                          <p
                            className={`text-slate-300 font-mono whitespace-pre-wrap leading-relaxed ${
                              isExpanded ? '' : 'line-clamp-3'
                            }`}
                          >
                            {q.user_answer}
                          </p>
                        </div>
                      )}

                      {(hasFeedback || hasStrengths || hasWeaknesses) && (
                        <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5">
                          {hasFeedback && (
                            <div className="flex items-start gap-2 text-slate-300 leading-relaxed">
                              <Bot className="w-3.5 h-3.5 text-brand-400 shrink-0 mt-0.5" />
                              <span>{q.feedback}</span>
                            </div>
                          )}
                          {hasStrengths && (
                            <div className="text-emerald-400 text-[11px]">
                              <span className="font-semibold">Strength: </span>
                              {q.strengths}
                            </div>
                          )}
                          {hasWeaknesses && (
                            <div className="text-amber-400 text-[11px]">
                              <span className="font-semibold">Area to Refine: </span>
                              {q.weaknesses}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
