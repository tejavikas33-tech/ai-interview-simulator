import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Sparkles,
  PlayCircle,
  Trophy,
  Target,
  BarChart3,
  Clock,
  ArrowRight,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Code2,
  Cpu,
  Users2,
  Calendar,
  Layers,
  Eye,
  Edit3,
  Trash2,
  RefreshCw,
  X,
  Save,
  Filter,
  ArrowUpDown,
  Star
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';

export default function DashboardPage({
  onStartNew,
  onViewResults,
  onResumeInterview,
  onViewDetails
}) {
  const { user } = useAuth();
  const [interviews, setInterviews] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [editingItem, setEditingItem] = useState(null);
  const [editForm, setEditForm] = useState({
    roleTitle: '',
    category: 'technical',
    difficulty: 'mid',
    topicsText: '',
    durationMinutes: 30,
    status: 'in_progress'
  });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // Filter & sort state (purely frontend — does not mutate interviews array)
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, analyticsRes] = await Promise.all([
        api.getInterviews(),
        api.getAnalytics().catch(() => ({ analytics: null }))
      ]);
      setInterviews(listRes.interviews || []);
      setAnalytics(analyticsRes.analytics || null);
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
      setError(err.message || 'Failed to load your interviews.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Derived filtered + sorted list — never mutates interviews state
  const filteredInterviews = useMemo(() => {
    let list = [...interviews];

    if (filterStatus !== 'all') {
      list = list.filter(i => i.status === filterStatus);
    }
    if (filterCategory !== 'all') {
      list = list.filter(i => i.category === filterCategory);
    }

    switch (sortBy) {
      case 'oldest':
        list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        break;
      case 'score_desc':
        list.sort((a, b) => (b.overall_score ?? -1) - (a.overall_score ?? -1));
        break;
      case 'score_asc':
        list.sort((a, b) => (a.overall_score ?? 101) - (b.overall_score ?? 101));
        break;
      case 'newest':
      default:
        list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        break;
    }

    return list;
  }, [interviews, filterStatus, filterCategory, sortBy]);

  const openEditModal = (item) => {
    setEditingItem(item);
    setEditError(null);
    setEditForm({
      roleTitle: item.role_title || '',
      category: item.category || 'technical',
      difficulty: item.difficulty || 'mid',
      topicsText: Array.isArray(item.topics) ? item.topics.join(', ') : '',
      durationMinutes: item.duration_minutes || 30,
      status: item.status || 'in_progress'
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingItem) return;
    setEditError(null);

    const trimmedRole = editForm.roleTitle.trim();
    const parsedTopics = editForm.topicsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const durationNum = Number(editForm.durationMinutes);

    if (trimmedRole.length < 2) {
      setEditError('Role title must be at least 2 characters.');
      return;
    }
    if (parsedTopics.length === 0) {
      setEditError('Please specify at least one topic.');
      return;
    }
    if (Number.isNaN(durationNum) || durationNum < 5 || durationNum > 90) {
      setEditError('Duration must be between 5 and 90 minutes.');
      return;
    }

    setEditSaving(true);
    try {
      await api.updateInterview(editingItem.id, {
        roleTitle: trimmedRole,
        category: editForm.category,
        difficulty: editForm.difficulty,
        topics: parsedTopics,
        durationMinutes: durationNum,
        status: editForm.status
      });
      setEditingItem(null);
      await loadData();
    } catch (err) {
      setEditError(err.message || 'Failed to update interview.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setError(null);
    setDeletingId(id);
    try {
      await api.deleteInterview(id);
      setConfirmDeleteId(null);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to delete interview.');
    } finally {
      setDeletingId(null);
    }
  };

  const avgScore = analytics?.averageScore || 0;
  const completedCount = analytics?.completedCount || 0;
  const totalCount = analytics?.totalInterviews || interviews.length;

  // Track icon helper
  const getTrackIcon = (category) => {
    switch (category) {
      case 'coding':
        return <Code2 className="w-4 h-4 text-emerald-400" />;
      case 'hr':
        return <Users2 className="w-4 h-4 text-purple-400" />;
      default:
        return <Cpu className="w-4 h-4 text-brand-400" />;
    }
  };

  // Explicit interview status badge helper
  const getStatusBadge = (status) => {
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
  };

  // Score badge color helper
  const getScoreBadge = (score) => {
    if (score === null || score === undefined) {
      return null;
    }
    if (score >= 85) {
      return (
        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          {score}% Strong Hire
        </span>
      );
    }
    if (score >= 70) {
      return (
        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-brand-500/10 text-brand-400 border border-brand-500/20">
          {score}% Hire
        </span>
      );
    }
    if (score >= 55) {
      return (
        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
          {score}% Leaning Hire
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
        {score}% Needs Work
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      
      {/* Welcome Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10 pb-8 border-b border-slate-800/80">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-brand-400 uppercase tracking-wider mb-1">
            <Sparkles className="w-4 h-4" />
            <span>Student Practice Portal</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Welcome back, {user?.full_name?.split(' ')[0] || 'Candidate'} 👋
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Track your simulation trajectory, target weak areas, and rehearse technical & HR scenarios.
          </p>
        </div>

        <button
          onClick={onStartNew}
          className="px-6 py-3.5 rounded-xl font-semibold bg-gradient-to-r from-brand-600 to-brand-500 hover:from-brand-500 hover:to-brand-400 text-white shadow-xl shadow-brand-600/30 flex items-center justify-center gap-2.5 transition-all text-sm shrink-0 group"
        >
          <PlayCircle className="w-5 h-5 group-hover:scale-110 transition-transform" />
          <span>Start New Interview</span>
        </button>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
        
        {/* Total Interviews */}
        <div className="glass-panel rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Sessions</span>
            <Layers className="w-4 h-4 text-brand-400" />
          </div>
          <div className="text-3xl font-extrabold text-white">{totalCount}</div>
          <div className="text-xs text-slate-400 mt-1 flex items-center gap-1">
            <span>{completedCount} evaluated to completion</span>
          </div>
        </div>

        {/* Average Score */}
        <div className="glass-panel rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider">Average Score</span>
            <Trophy className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-3xl font-extrabold text-white">
            {avgScore > 0 ? `${avgScore}%` : '—'}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {avgScore >= 75 ? 'Above typical hire benchmark' : 'Keep practicing to hit 75%+'}
          </div>
        </div>

        {/* Readiness Index */}
        <div className="glass-panel rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider">Readiness Tier</span>
            <Target className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">
            {avgScore >= 80 ? 'Interview Ready' : avgScore >= 60 ? 'Developing' : 'Foundational'}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Based on Gemini scoring criteria
          </div>
        </div>

        {/* Active Engine */}
        <div className="glass-panel rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider">AI Evaluator</span>
            <Sparkles className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-extrabold text-white">Gemini 2.5</div>
          <div className="text-xs text-slate-400 mt-1">
            Structured JSON Rubric & Feedback
          </div>
        </div>

      </div>

      {/* Analytics: Score Trend + Weak Areas + Strengths */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-10">

        {/* Score Trend History — 2 cols */}
        <div className="lg:col-span-2 glass-panel rounded-2xl p-6 border border-slate-800">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-brand-400" />
                <span>Score Progress History</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Trajectory of evaluated interview sessions
              </p>
            </div>
          </div>

          {analytics?.scoreHistory && analytics.scoreHistory.length > 0 ? (
            <div className="space-y-3 pt-2">
              <div className="flex items-end gap-3 h-44 px-2 border-b border-slate-800">
                {analytics.scoreHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex-1 flex flex-col items-center gap-1 h-full justify-end group"
                    title={`${item.role} · ${item.score}%`}
                  >
                    {/* Score label — always visible, not hover-only */}
                    <div className="text-[10px] font-mono font-bold text-slate-300">
                      {item.score}%
                    </div>
                    <div
                      style={{ height: `${Math.max(item.score, 10)}%` }}
                      className={`w-full max-w-[42px] rounded-t-lg transition-all ${
                        item.score >= 80
                          ? 'bg-gradient-to-t from-emerald-600 to-emerald-400'
                          : item.score >= 65
                          ? 'bg-gradient-to-t from-brand-600 to-brand-400'
                          : 'bg-gradient-to-t from-amber-600 to-amber-400'
                      }`}
                    />
                    {/* Date label */}
                    <div className="text-[10px] text-slate-500 font-mono truncate max-w-full">
                      {item.date}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 pt-1 font-mono">
                <span>Earliest Session</span>
                <span>Latest Session</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <BarChart3 className="w-8 h-8 text-slate-700 mb-3" />
              <p className="text-slate-500 text-xs">
                Complete your first interview simulation to start tracking score trends!
              </p>
            </div>
          )}
        </div>

        {/* Right column: Weak Areas + Strengths stacked */}
        <div className="flex flex-col gap-5">

          {/* Priority Weak Areas */}
          <div className="glass-panel rounded-2xl p-5 border border-slate-800 flex flex-col flex-1">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-1">
                <TrendingUp className="w-4 h-4 text-amber-400" />
                <span>Priority Weak Areas</span>
              </h3>
              <p className="text-xs text-slate-400 mb-3">
                Identified by Gemini AI from your past responses
              </p>

              {analytics?.recentWeakAreas && analytics.recentWeakAreas.length > 0 ? (
                <div className="space-y-1.5">
                  {analytics.recentWeakAreas.map((area, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300 flex items-start gap-2"
                    >
                      <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>{area}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-5 text-center text-slate-500 text-xs">
                  No weak areas flagged yet. Complete an interview to analyze gaps.
                </div>
              )}
            </div>

            <div className="pt-4 mt-auto border-t border-slate-800/80">
              <button
                onClick={onStartNew}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-brand-300 flex items-center justify-center gap-2 transition-all"
              >
                <span>Practice Targeted Topics</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Demonstrated Strengths */}
          <div className="glass-panel rounded-2xl p-5 border border-slate-800">
            <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-1">
              <Star className="w-4 h-4 text-emerald-400" />
              <span>Demonstrated Strengths</span>
            </h3>
            <p className="text-xs text-slate-400 mb-3">
              Positive signals from your recent evaluations
            </p>

            {analytics?.recentStrengths && analytics.recentStrengths.length > 0 ? (
              <div className="space-y-1.5">
                {analytics.recentStrengths.map((strength, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-emerald-500/5 border border-emerald-500/15 text-xs text-slate-300 flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{strength}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-5 text-center text-slate-500 text-xs">
                No strengths recorded yet. Complete an interview to track your wins.
              </div>
            )}
          </div>

        </div>
      </div>

      {/* Past Interviews Table / List */}
      <div className="glass-panel rounded-2xl border border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-800/80">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-white">Interview History</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Review questions, submitted answers, and Gemini critiques
              </p>
            </div>

            {/* Filter & Sort controls */}
            {interviews.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">

                {/* Status filter buttons */}
                <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
                  {[
                    { value: 'all', label: 'All' },
                    { value: 'in_progress', label: 'In Progress' },
                    { value: 'completed', label: 'Completed' },
                    { value: 'abandoned', label: 'Abandoned' }
                  ].map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => setFilterStatus(opt.value)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                        filterStatus === opt.value
                          ? 'bg-brand-600 text-white shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Category filter */}
                <select
                  value={filterCategory}
                  onChange={e => setFilterCategory(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-[11px] text-slate-300 focus:outline-none focus:border-brand-500"
                  aria-label="Filter by category"
                >
                  <option value="all">All Tracks</option>
                  <option value="technical">Technical</option>
                  <option value="coding">Coding</option>
                  <option value="hr">HR & Behavioral</option>
                  <option value="mixed">Mixed</option>
                </select>

                {/* Sort */}
                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="w-3 h-3 text-slate-500 shrink-0" />
                  <select
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value)}
                    className="px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-[11px] text-slate-300 focus:outline-none focus:border-brand-500"
                    aria-label="Sort interviews"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="score_desc">Highest Score</option>
                    <option value="score_asc">Lowest Score</option>
                  </select>
                </div>

              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="m-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
            <button
              onClick={loadData}
              className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold flex items-center gap-1 shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading interview records...</div>
        ) : interviews.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-slate-400 text-sm mb-4">You have not taken any interview simulations yet.</p>
            <button
              onClick={onStartNew}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white transition-all shadow-md shadow-brand-600/30"
            >
              Launch Your First Simulation
            </button>
          </div>
        ) : filteredInterviews.length === 0 ? (
          <div className="p-10 text-center">
            <Filter className="w-7 h-7 text-slate-700 mx-auto mb-3" />
            <p className="text-slate-400 text-sm mb-1">No interviews match the current filters.</p>
            <p className="text-slate-500 text-xs mb-4">Try adjusting the status or track filter above.</p>
            <button
              onClick={() => { setFilterStatus('all'); setFilterCategory('all'); }}
              className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-all border border-slate-700"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/60">
            {filteredInterviews.map((item) => (
              <div
                key={item.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-900/40 transition-colors"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                    {getTrackIcon(item.category)}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white text-sm">{item.role_title}</span>
                      <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 font-mono border border-slate-700">
                        {item.difficulty}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(item.created_at).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </span>
                      <span>•</span>
                      <span>{item.question_count} Questions</span>
                      <span>•</span>
                      <span className="capitalize">{item.category} Track</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 self-end lg:self-center">
                  {getStatusBadge(item.status)}
                  {getScoreBadge(item.overall_score)}

                  {onViewDetails && (
                    <button
                      onClick={() => onViewDetails(item.id)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white transition-colors flex items-center gap-1.5"
                      title="Interview Details"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Details</span>
                    </button>
                  )}

                  <button
                    onClick={() => openEditModal(item)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white transition-colors flex items-center gap-1.5"
                    title="Edit Interview"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-brand-400" />
                    <span>Edit</span>
                  </button>

                  {confirmDeleteId === item.id ? (
                    <div className="flex items-center gap-1.5 bg-rose-950/50 border border-rose-500/30 rounded-lg px-2 py-1">
                      <button
                        onClick={() => handleDelete(item.id)}
                        disabled={deletingId === item.id}
                        className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold disabled:opacity-50"
                      >
                        {deletingId === item.id ? 'Deleting...' : 'Confirm'}
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={deletingId === item.id}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-xs font-semibold text-rose-300 transition-colors flex items-center gap-1.5"
                      title="Delete Interview"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}

                  {item.status === 'completed' ? (
                    <button
                      onClick={() => onViewResults(item.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 hover:text-white transition-colors flex items-center gap-1.5"
                    >
                      <span>View Evaluation</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      onClick={() => onResumeInterview(item.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-xs font-semibold text-white transition-colors flex items-center gap-1.5"
                    >
                      <span>Resume</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Edit Interview Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleEditSubmit}
            className="glass-panel rounded-2xl p-6 border border-slate-800 max-w-lg w-full space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Edit Interview</h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{editError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1">Role Title</label>
                <input
                  type="text"
                  required
                  value={editForm.roleTitle}
                  onChange={(e) => setEditForm({ ...editForm, roleTitle: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
                >
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                  <option value="abandoned">Abandoned</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                <select
                  value={editForm.category}
                  onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
                >
                  <option value="technical">Technical</option>
                  <option value="coding">Coding</option>
                  <option value="hr">HR & Behavioral</option>
                  <option value="mixed">Mixed</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Difficulty</label>
                <select
                  value={editForm.difficulty}
                  onChange={(e) => setEditForm({ ...editForm, difficulty: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
                >
                  <option value="entry">Entry</option>
                  <option value="mid">Mid</option>
                  <option value="senior">Senior</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Duration (Mins)</label>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={editForm.durationMinutes}
                  onChange={(e) => setEditForm({ ...editForm, durationMinutes: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Topics (comma-separated)
                </label>
                <input
                  type="text"
                  value={editForm.topicsText}
                  onChange={(e) => setEditForm({ ...editForm, topicsText: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{editSaving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
}
