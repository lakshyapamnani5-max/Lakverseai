import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  FileCheck2,
  GraduationCap,
  Plus,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AttentionItem,
  Examination,
  InstitutionDataset,
  NavRoute,
} from '../../types/domain';
import {
  EmptyState,
  ExamStatusLabel,
  PageHeader,
  SearchFilterBar,
  SectionCard,
  StatCard,
} from '../ui/SharedUI';

type TimeRange = '7d' | '30d' | '90d' | 'custom';

export function OverviewPage({
  dataset,
  attentionItems,
  canCreateExams = true,
  canEvaluatePapers = true,
  canRequestCredits = true,
  canManageAcademics = true,
  onNavigate,
  onOpenNewExamModal,
  onOpenUploadEvaluationModal,
  onOpenInviteTeacherModal,
  onOpenExamination,
  onStartQuickReview,
}: {
  dataset: InstitutionDataset;
  attentionItems: AttentionItem[];
  canCreateExams?: boolean;
  canEvaluatePapers?: boolean;
  canRequestCredits?: boolean;
  canManageAcademics?: boolean;
  onNavigate: (route: NavRoute, filter?: string) => void;
  onOpenNewExamModal: () => void;
  onOpenUploadEvaluationModal?: () => void;
  onOpenInviteTeacherModal: () => void;
  onOpenExamination: (examId: string) => void;
  onStartQuickReview: () => void;
}) {
  const [range, setRange] = useState<TimeRange>('7d');
  const [customStart, setCustomStart] = useState('2026-12-05');
  const [customEnd, setCustomEnd] = useState('2026-12-11');
  const [examSearch, setExamSearch] = useState('');
  const [examStatusFilter, setExamStatusFilter] = useState<string>('ALL');
  const [examSort, setExamSort] = useState<'date' | 'pending' | 'sheets'>('date');

  const totalStudents = useMemo(
    () => dataset.classes.reduce((acc, c) => acc + c.studentCount, 0),
    [dataset.classes]
  );

  const totalPapersEvaluated = useMemo(
    () => dataset.examinations.reduce((acc, e) => acc + e.evaluatedSheets, 0),
    [dataset.examinations]
  );

  const pendingReviewsTotal = useMemo(() => {
    const examPending = dataset.examinations.reduce((acc, e) => acc + e.pendingReviewSheets, 0);
    const liveQueue = dataset.evaluations.filter((e) => e.status === 'REVIEW_REQUIRED').length;
    return Math.max(examPending, liveQueue);
  }, [dataset.examinations, dataset.evaluations]);

  const activitySeries = useMemo(() => {
    if (range === '30d') return dataset.activity30d;
    if (range === '90d') return dataset.activity90d;
    if (range === 'custom') {
      const filtered = dataset.activity7d.filter(
        (d) => d.date >= customStart && d.date <= customEnd
      );
      return filtered.length > 0 ? filtered : dataset.activity7d;
    }
    return dataset.activity7d;
  }, [range, customStart, customEnd, dataset]);

  const activitySummary = useMemo(() => {
    const total = activitySeries.reduce((s, d) => s + d.totalPages, 0);
    const success = activitySeries.reduce((s, d) => s + d.successfulPages, 0);
    const failed = activitySeries.reduce((s, d) => s + d.failedPages, 0);
    const pctChange = total === 0 ? '—' : range === '7d' ? '+0.0%' : range === '30d' ? '+0.0%' : '+0.0%';
    return { total, success, failed, pctChange };
  }, [activitySeries, range]);

  const filteredExams = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    return [...dataset.examinations]
      .filter((exam) => {
        if (examStatusFilter !== 'ALL' && exam.status !== examStatusFilter) return false;
        if (!q) return true;
        const subjectName =
          dataset.subjects.find((s) => s.id === exam.subjectId)?.name.toLowerCase() ?? '';
        const className =
          dataset.classes.find((c) => c.id === exam.classId)?.name.toLowerCase() ?? '';
        return (
          exam.name.toLowerCase().includes(q) ||
          subjectName.includes(q) ||
          className.includes(q)
        );
      })
      .sort((a, b) => {
        if (examSort === 'pending') return b.pendingReviewSheets - a.pendingReviewSheets;
        if (examSort === 'sheets') return b.totalSheets - a.totalSheets;
        return b.examDate.localeCompare(a.examDate);
      });
  }, [dataset.examinations, dataset.subjects, dataset.classes, examSearch, examStatusFilter, examSort]);

  const sortedSubjects = useMemo(
    () => [...dataset.subjects].sort((a, b) => a.averageScore - b.averageScore),
    [dataset.subjects]
  );

  const getSubjectName = (id: string) =>
    dataset.subjects.find((s) => s.id === id)?.name ?? '—';
  const getClassName = (id: string) =>
    dataset.classes.find((c) => c.id === id)?.name ?? '—';
  const getBatchName = (id: string) =>
    dataset.batches.find((b) => b.id === id)?.name ?? '—';

  const todayFormatted = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* A. Welcome Header */}
      <PageHeader
        title={`Good morning, ${dataset.institution.name}`}
        description="Institutional overview and evaluation queues."
        meta={
          <>
            <span>{todayFormatted}</span>
            <span aria-hidden="true">·</span>
            <span>Academic Year {dataset.institution.academicYear}</span>
          </>
        }
        actions={
          <div className="flex items-center gap-2">
            {canEvaluatePapers && onOpenUploadEvaluationModal && (
              <button
                type="button"
                onClick={onOpenUploadEvaluationModal}
                className="inline-flex items-center gap-2 h-9 px-3.5 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded-md transition-colors whitespace-nowrap"
              >
                <FileCheck2 className="w-4 h-4 text-[#20AFBC]" />
                <span>Evaluate Papers</span>
              </button>
            )}
            {canCreateExams && (
              <button
                type="button"
                onClick={onOpenNewExamModal}
                className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>New Examination</span>
              </button>
            )}
          </div>
        }
      />

      {/* B. Four Compact KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Students"
          value={totalStudents.toLocaleString()}
          delta={totalStudents > 0 ? `${dataset.classes.length} classes` : undefined}
          deltaTone="neutral"
          description="Across all active classes"
          icon={<GraduationCap className="w-4 h-4" />}
        />
        <StatCard
          label="Papers Evaluated"
          value={totalPapersEvaluated.toLocaleString()}
          delta={dataset.examinations.length > 0 ? `${dataset.examinations.length} exams` : undefined}
          deltaTone="neutral"
          description="Successfully evaluated papers"
          icon={<FileCheck2 className="w-4 h-4" />}
        />
        <StatCard
          label="Pending Reviews"
          value={pendingReviewsTotal}
          delta={pendingReviewsTotal >= 15 ? 'High queue' : 'On track'}
          deltaTone={pendingReviewsTotal >= 15 ? 'warning' : 'neutral'}
          description="Sheets awaiting approval"
          icon={<AlertTriangle className="w-4 h-4" />}
          warning={pendingReviewsTotal >= 15}
          footerAction={
            <button
              type="button"
              onClick={onStartQuickReview}
              className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5] whitespace-nowrap"
            >
              Review queue
            </button>
          }
        />
        <StatCard
          label="Pages Remaining"
          value={dataset.wallet.pagesRemaining.toLocaleString()}
          delta={`${dataset.wallet.pagesReserved} reserved`}
          deltaTone="neutral"
          description="Prepaid page credits"
          icon={<Coins className="w-4 h-4" />}
          footerAction={
            canRequestCredits ? (
              <button
                type="button"
                onClick={() => onNavigate('billing')}
                className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5] whitespace-nowrap"
              >
                Ask for credits
              </button>
            ) : undefined
          }
        />
      </div>

      {/* C. Attention Required */}
      <SectionCard
        title="Attention Required"
        subtitle="Workflows and academic flags awaiting review"
        action={
          <span className="text-xs text-[#788391] tabular-nums">
            {attentionItems.length} active
          </span>
        }
        noPadding
      >
        {attentionItems.length === 0 ? (
          <EmptyState
            title="All institutional workflows are up to date"
            description="There are no pending approvals, failed evaluation jobs, or unresolved alerts right now."
            icon={<CheckCircle2 className="w-5 h-5 text-[#16865B]" />}
          />
        ) : (
          <ul className="divide-y divide-[#E7EDF1]">
            {attentionItems.map((item) => (
              <li
                key={item.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F6F9FB]/70 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      item.severity === 'error'
                        ? 'text-[#D9534F]'
                        : item.severity === 'warning'
                        ? 'text-[#D99428]'
                        : 'text-[#20AFBC]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="text-sm font-semibold text-[#151B2B]">{item.title}</p>
                      <span className="text-xs text-[#788391] tabular-nums">
                        · {item.affectedCount} affected
                      </span>
                      <span className="text-xs text-[#788391]">· {item.timestamp}</span>
                    </div>
                    <p className="text-xs text-[#788391] mt-0.5">{item.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(item.targetRoute, item.targetFilter)}
                  className="self-start sm:self-center px-3 py-1.5 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] hover:text-[#20AFBC] rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  {item.actionLabel}
                </button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      {/* D. Evaluation Activity + E. Teacher Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Evaluation Activity (8 cols) */}
        <SectionCard
          className="xl:col-span-8 flex flex-col"
          title="Evaluation Activity"
          subtitle="Handwritten answer-sheet pages processed over time"
          action={
            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
              {(
                [
                  { id: '7d', label: '7 days' },
                  { id: '30d', label: '30 days' },
                  { id: '90d', label: '90 days' },
                  { id: 'custom', label: 'Custom' },
                ] as { id: TimeRange; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRange(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    range === tab.id
                      ? 'bg-white text-[#151B2B] shadow-xs border border-[#E7EDF1]'
                      : 'text-[#788391] hover:text-[#151B2B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          }
        >
          {range === 'custom' && (
            <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-[#788391]">
              <label className="flex items-center gap-1.5">
                <span>From</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-8 px-2 bg-[#F6F9FB] border border-[#E7EDF1] rounded text-[#172033]"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span>To</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-8 px-2 bg-[#F6F9FB] border border-[#E7EDF1] rounded text-[#172033]"
                />
              </label>
            </div>
          )}

          {/* Metric Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 mb-4 border-b border-[#E7EDF1]">
            <div>
              <p className="text-xs text-[#788391]">Total processed</p>
              <p className="text-lg font-bold text-[#151B2B] tabular-nums mt-0.5">
                {activitySummary.total.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#788391]">Successfully evaluated</p>
              <p className="text-lg font-bold text-[#16865B] tabular-nums mt-0.5">
                {activitySummary.success.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#788391]">Failed pages</p>
              <p className="text-lg font-bold text-[#D9534F] tabular-nums mt-0.5">
                {activitySummary.failed.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#788391]">vs previous period</p>
              <p className="text-lg font-bold text-[#20AFBC] tabular-nums mt-0.5">
                {activitySummary.pctChange}
              </p>
            </div>
          </div>

          {activitySeries.length === 0 ? (
            <EmptyState
              title="No evaluation activity yet"
              description="Processed handwritten answer-sheet volumes will be plotted here once examinations begin."
              icon={<FileCheck2 className="w-5 h-5" />}
            />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activitySeries} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7EDF1" />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#788391', fontSize: 12 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#788391', fontSize: 12 }}
                  />
                  <Tooltip
                    cursor={{ fill: '#F6F9FB' }}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E7EDF1',
                      borderRadius: 6,
                      fontSize: 12,
                      color: '#172033',
                    }}
                  />
                  <Bar
                    dataKey="successfulPages"
                    name="Evaluated pages"
                    fill="#20AFBC"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="failedPages"
                    name="Failed pages"
                    fill="#D9534F"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>

        {/* Teacher Activity (4 cols) */}
        <SectionCard
          className="xl:col-span-4 flex flex-col"
          title="Teacher Activity"
          subtitle="Evaluator review throughput & queues"
          action={
            canManageAcademics ? (
              <button
                type="button"
                onClick={onOpenInviteTeacherModal}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5] whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Invite teacher</span>
              </button>
            ) : undefined
          }
          noPadding
        >
          {dataset.teachers.length === 0 ? (
            <EmptyState
              title="No teachers added yet"
              description="Invite faculty evaluators to assign examinations and approve AI-evaluated answer sheets."
              icon={<Users className="w-5 h-5" />}
              action={
                canManageAcademics ? (
                  <button
                    type="button"
                    onClick={onOpenInviteTeacherModal}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
                  >
                    Invite first teacher
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <ul className="divide-y divide-[#E7EDF1] flex-1">
                {dataset.teachers.slice(0, 5).map((teacher) => (
                  <li
                    key={teacher.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#F6F9FB]/60 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-md bg-[#F6F9FB] border border-[#E7EDF1] text-[#151B2B] text-xs font-semibold flex items-center justify-center shrink-0">
                        {teacher.initials}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#151B2B] truncate">
                          {teacher.name}
                        </p>
                        <p className="text-[11px] text-[#788391] truncate tabular-nums">
                          {teacher.papersEvaluated} papers · {teacher.pagesEvaluated.toLocaleString()} pages · {teacher.lastActive}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-xs font-semibold tabular-nums ${
                          teacher.pendingReviews > 5 ? 'text-[#D99428]' : 'text-[#172033]'
                        }`}
                      >
                        {teacher.pendingReviews} pending
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="px-5 py-3 border-t border-[#E7EDF1] bg-[#F6F9FB]/50">
                <button
                  type="button"
                  onClick={() => onNavigate('teachers')}
                  className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5]"
                >
                  View all teachers ({dataset.teachers.length})
                </button>
              </div>
            </>
          )}
        </SectionCard>
      </div>

      {/* F. Subject Performance */}
      <SectionCard
        title="Subject Performance"
        subtitle="Average attainment sorted lowest first"
        action={
          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5]"
          >
            Full analytics
          </button>
        }
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                <th className="py-2.5 px-5">Subject</th>
                <th className="py-2.5 px-4 text-right">Students</th>
                <th className="py-2.5 px-4 text-right">Papers Evaluated</th>
                <th className="py-2.5 px-4">Average Score</th>
                <th className="py-2.5 px-5 text-right">Performance Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EDF1] text-[13px]">
              {sortedSubjects.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-[#788391]">
                    No subjects configured yet for this institution. Add subjects under Academic Management to track performance.
                  </td>
                </tr>
              ) : (
                sortedSubjects.map((sub) => {
                  const isLow = sub.averageScore < 70;
                  return (
                    <tr key={sub.id} className="hover:bg-[#F6F9FB]/70 transition-colors">
                    <td className="py-3 px-5">
                      <p className="font-semibold text-[#151B2B]">{sub.name}</p>
                      <p className="text-[11px] text-[#788391] font-mono">
                        {sub.code} · {sub.department}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#172033]">
                      {sub.totalStudents.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#172033]">
                      {sub.papersEvaluated.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 min-w-[180px]">
                      <div className="flex items-center gap-3">
                        <span
                          className={`text-xs font-semibold tabular-nums w-11 ${
                            isLow ? 'text-[#D99428]' : 'text-[#151B2B]'
                          }`}
                        >
                          {sub.averageScore.toFixed(1)}%
                        </span>
                        <div className="flex-1 h-1.5 bg-[#E7EDF1] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isLow ? 'bg-[#D99428]' : 'bg-[#20AFBC]'
                            }`}
                            style={{ width: `${Math.min(100, sub.averageScore)}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <span
                        className={`inline-flex items-center justify-end gap-1 text-xs font-semibold tabular-nums ${
                          sub.trendDelta >= 0 ? 'text-[#16865B]' : 'text-[#D9534F]'
                        }`}
                      >
                        {sub.trendDelta >= 0 ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        )}
                        {sub.trendDelta >= 0 ? '+' : ''}
                        {sub.trendDelta.toFixed(1)}%
                      </span>
                    </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* G. Recent Examinations */}
      <SectionCard
        title="Recent Examinations"
        subtitle="Evaluation progress and approval queues"
        action={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('examinations')}
              className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5] whitespace-nowrap"
            >
              View all examinations
            </button>
            {canCreateExams && (
              <button
                type="button"
                onClick={onOpenNewExamModal}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#151B2B] hover:bg-[#111827] rounded-md whitespace-nowrap"
              >
                Create examination
              </button>
            )}
          </div>
        }
        noPadding
      >
        <div className="px-5 py-3 border-b border-[#E7EDF1]">
          <SearchFilterBar
            value={examSearch}
            onChange={setExamSearch}
            placeholder="Filter examinations by name, subject, or class..."
          >
            <select
              value={examStatusFilter}
              onChange={(e) => setExamStatusFilter(e.target.value)}
              aria-label="Filter examinations by status"
              className="h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md text-[#172033]"
            >
              <option value="ALL">All statuses</option>
              <option value="EVALUATING">Evaluating</option>
              <option value="REVIEW_IN_PROGRESS">In Review</option>
              <option value="PUBLISHED">Published</option>
              <option value="DRAFT">Draft</option>
            </select>
            <button
              type="button"
              onClick={() =>
                setExamSort((prev) =>
                  prev === 'date' ? 'pending' : prev === 'pending' ? 'sheets' : 'date'
                )
              }
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#172033] bg-white border border-[#E7EDF1] rounded-md hover:bg-[#F6F9FB]"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-[#788391]" />
              <span>
                Sort: {examSort === 'date' ? 'Date' : examSort === 'pending' ? 'Pending' : 'Sheets'}
              </span>
            </button>
          </SearchFilterBar>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                <th className="py-2.5 px-5">Examination</th>
                <th className="py-2.5 px-4">Subject</th>
                <th className="py-2.5 px-4">Class / Batch</th>
                <th className="py-2.5 px-4 text-right">Total Sheets</th>
                <th className="py-2.5 px-4 text-right">Evaluated</th>
                <th className="py-2.5 px-4 text-right">Pending</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EDF1] text-[13px]">
              {filteredExams.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-[#788391]">
                    No examinations match your current search or filter.
                  </td>
                </tr>
              ) : (
                filteredExams.map((exam: Examination) => (
                  <tr key={exam.id} className="hover:bg-[#F6F9FB]/70 transition-colors">
                    <td className="py-3 px-5">
                      <button
                        type="button"
                        onClick={() => onOpenExamination(exam.id)}
                        className="text-left font-semibold text-[#151B2B] hover:text-[#20AFBC] transition-colors"
                      >
                        {exam.name}
                      </button>
                      <p className="text-[11px] text-[#788391] tabular-nums">
                        {exam.examDate} · {exam.totalMarks} marks
                      </p>
                    </td>
                    <td className="py-3 px-4 text-[#172033]">{getSubjectName(exam.subjectId)}</td>
                    <td className="py-3 px-4">
                      <p className="text-[#172033]">{getClassName(exam.classId)}</p>
                      <p className="text-[11px] text-[#788391]">{getBatchName(exam.batchId)}</p>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#172033]">
                      {exam.totalSheets}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#16865B] font-medium">
                      {exam.evaluatedSheets}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      <span
                        className={
                          exam.pendingReviewSheets > 0
                            ? 'text-[#D99428] font-semibold'
                            : 'text-[#788391]'
                        }
                      >
                        {exam.pendingReviewSheets}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <ExamStatusLabel status={exam.status} />
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenExamination(exam.id)}
                        className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5]"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
