import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, CheckCircle2, ClipboardCheck, FileCheck2 } from 'lucide-react';
import type { InstitutionDataset } from '../../types/domain';
import { PageHeader, SectionCard, StatCard } from '../ui/SharedUI';

type AnalyticsView = 'institution' | 'students' | 'questions' | 'classes' | 'teachers';

export function AnalyticsPage({ dataset }: { dataset: InstitutionDataset }) {
  const [view, setView] = useState<AnalyticsView>('institution');
  const [classFilter, setClassFilter] = useState('ALL');
  const [batchFilter, setBatchFilter] = useState('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [examFilter, setExamFilter] = useState('ALL');

  const filteredExams = useMemo(() => {
    return dataset.examinations.filter((ex) => {
      if (classFilter !== 'ALL' && ex.classId !== classFilter) return false;
      if (batchFilter !== 'ALL' && ex.batchId !== batchFilter) return false;
      if (subjectFilter !== 'ALL' && ex.subjectId !== subjectFilter) return false;
      if (examFilter !== 'ALL' && ex.id !== examFilter) return false;
      return true;
    });
  }, [dataset.examinations, classFilter, batchFilter, subjectFilter, examFilter]);

  const metrics = useMemo(() => {
    const totalSheets = filteredExams.reduce((s, e) => s + e.totalSheets, 0);
    const evalSheets = filteredExams.reduce((s, e) => s + e.evaluatedSheets, 0);
    const avgScore =
      filteredExams.length > 0
        ? filteredExams.reduce((s, e) => s + e.averageScore, 0) / filteredExams.length
        : 0;
    const completionRate = totalSheets > 0 ? (evalSheets / totalSheets) * 100 : 0;
    return { totalExams: filteredExams.length, evalSheets, avgScore, completionRate };
  }, [filteredExams]);

  const questionAnalytics = useMemo(() => {
    const rows = [
      {
        question: 'Q1 (Gauss Law Proof)',
        subject: 'Physics',
        avgPct: 74.2,
        failureRate: 21,
        missedConcept: 'Unit vector dot product (r̂ · r̂ = 1) & Gaussian symmetry',
        partialFull: 38,
        partialMid: 41,
        partialLow: 21,
      },
      {
        question: 'Q2 (Definite Integration by Parts)',
        subject: 'Mathematics',
        avgPct: 79.5,
        failureRate: 14,
        missedConcept: 'Lower-bound exponential sign evaluation (e⁰ = 1)',
        partialFull: 49,
        partialMid: 37,
        partialLow: 14,
      },
      {
        question: 'Q3 (SN1 vs SN2 Stereochemistry)',
        subject: 'Organic Chemistry',
        avgPct: 61.8,
        failureRate: 34,
        missedConcept: 'Walden inversion wedge-dash notation & oxonium deprotonation',
        partialFull: 26,
        partialMid: 40,
        partialLow: 34,
      },
      {
        question: 'Q4 (Infinite Charged Wire Flux)',
        subject: 'Physics',
        avgPct: 66.4,
        failureRate: 29,
        missedConcept: 'Cylindrical end-cap zero-flux justification',
        partialFull: 31,
        partialMid: 40,
        partialLow: 29,
      },
    ];
    if (subjectFilter === 'ALL') return rows;
    const subName = dataset.subjects.find((s) => s.id === subjectFilter)?.name ?? '';
    return rows.filter((r) => subName.toLowerCase().includes(r.subject.toLowerCase()));
  }, [subjectFilter, dataset.subjects]);

  const studentTrendSeries = [
    { exam: 'Unit 1', avg: 68.4 },
    { exam: 'Midterm 1', avg: 71.2 },
    { exam: 'Unit 2', avg: 73.5 },
    { exam: 'Term I', avg: 74.8 },
    { exam: 'Term II', avg: 76.4 },
  ];

  const tabs: { id: AnalyticsView; label: string }[] = [
    { id: 'institution', label: 'Institution Performance' },
    { id: 'students', label: 'Student Analytics' },
    { id: 'questions', label: 'Question Analytics' },
    { id: 'classes', label: 'Class Analytics' },
    { id: 'teachers', label: 'Teacher Analytics' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Analytics"
        description="Institution-wide academic insights across examinations, question rubrics, cohorts, and faculty evaluation speed."
      />

      {/* Global Analytics Filters */}
      <div className="bg-white border border-[#E7EDF1] rounded-lg p-3.5 flex flex-wrap items-center gap-2.5">
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          aria-label="Filter analytics by class"
          className="h-9 px-2.5 text-xs bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-[#172033]"
        >
          <option value="ALL">All classes</option>
          {dataset.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
          aria-label="Filter analytics by batch"
          className="h-9 px-2.5 text-xs bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-[#172033]"
        >
          <option value="ALL">All batches</option>
          {dataset.batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          aria-label="Filter analytics by subject"
          className="h-9 px-2.5 text-xs bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-[#172033]"
        >
          <option value="ALL">All subjects</option>
          {dataset.subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={examFilter}
          onChange={(e) => setExamFilter(e.target.value)}
          aria-label="Filter analytics by examination"
          className="h-9 px-2.5 text-xs bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-[#172033]"
        >
          <option value="ALL">All examinations</option>
          {dataset.examinations.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>

        {(classFilter !== 'ALL' ||
          batchFilter !== 'ALL' ||
          subjectFilter !== 'ALL' ||
          examFilter !== 'ALL') && (
          <button
            type="button"
            onClick={() => {
              setClassFilter('ALL');
              setBatchFilter('ALL');
              setSubjectFilter('ALL');
              setExamFilter('ALL');
            }}
            className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5] px-2"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Analytics View Switcher */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E7EDF1] rounded-lg">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setView(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              view === t.id
                ? 'bg-[#151B2B] text-white'
                : 'text-[#4B5565] hover:bg-[#F6F9FB] hover:text-[#151B2B]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* INSTITUTION PERFORMANCE */}
      {view === 'institution' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              label="Total Examinations"
              value={metrics.totalExams}
              description="Matching selected filters"
              icon={<ClipboardCheck className="w-4 h-4" />}
            />
            <StatCard
              label="Papers Evaluated"
              value={metrics.evalSheets.toLocaleString()}
              description="Processed across cohorts"
              icon={<FileCheck2 className="w-4 h-4" />}
            />
            <StatCard
              label="Average Marks"
              value={`${metrics.avgScore.toFixed(1)}%`}
              delta="+2.4%"
              deltaTone="positive"
              description="Institution mean score"
              icon={<BarChart3 className="w-4 h-4" />}
            />
            <StatCard
              label="Completion Rate"
              value={`${metrics.completionRate.toFixed(1)}%`}
              description="Sheets evaluated vs uploaded"
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <SectionCard title="Subject-Wise Average Attainment" subtitle="Percentage score across active subjects">
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dataset.subjects}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7EDF1" />
                    <XAxis dataKey="code" axisLine={false} tickLine={false} tick={{ fill: '#788391', fontSize: 11 }} />
                    <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fill: '#788391', fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="averageScore" name="Avg Score (%)" fill="#20AFBC" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SectionCard>

            <SectionCard title="Institutional Attainment Trend" subtitle="Progression across term examinations">
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={studentTrendSeries}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7EDF1" />
                    <XAxis dataKey="exam" axisLine={false} tickLine={false} tick={{ fill: '#788391', fontSize: 12 }} />
                    <YAxis domain={[50, 90]} axisLine={false} tickLine={false} tick={{ fill: '#788391', fontSize: 12 }} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="avg"
                      name="Mean Score (%)"
                      stroke="#20AFBC"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#151B2B' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {/* STUDENT ANALYTICS */}
      {view === 'students' && (
        <SectionCard
          title="Individual Student Performance & Learning Gaps"
          subtitle="Track cohort progression and flag recurring conceptual deficits"
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                  <th className="py-2.5 px-5">Student</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4 text-right">Average Score</th>
                  <th className="py-2.5 px-4 text-right">Improvement</th>
                  <th className="py-2.5 px-5">Identified Learning Gaps</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EDF1]">
                {dataset.students.map((s) => {
                  const cls = dataset.classes.find((c) => c.id === s.classId);
                  return (
                    <tr key={s.id} className="hover:bg-[#F6F9FB]/60">
                      <td className="py-3 px-5">
                        <p className="font-semibold text-[#151B2B]">{s.name}</p>
                        <p className="text-[11px] font-mono text-[#788391]">{s.studentCode}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4B5565]">{cls?.name ?? '—'}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#151B2B]">
                        {s.averageScore.toFixed(1)}%
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                          s.trendDelta >= 0 ? 'text-[#16865B]' : 'text-[#D9534F]'
                        }`}
                      >
                        {s.trendDelta >= 0 ? '+' : ''}
                        {s.trendDelta.toFixed(1)}%
                      </td>
                      <td className="py-3 px-5 text-xs text-[#788391]">
                        {s.weakTopics.length ? s.weakTopics.join(' · ') : 'On track across rubrics'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* QUESTION ANALYTICS */}
      {view === 'questions' && (
        <div className="space-y-5">
          <SectionCard
            title="Question-Wise Failure Rate & Partial-Mark Distribution"
            subtitle="Percentage of students receiving full, partial, or low marks per question"
          >
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={questionAnalytics}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7EDF1" />
                  <XAxis dataKey="question" axisLine={false} tickLine={false} tick={{ fill: '#788391', fontSize: 11 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#788391', fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="partialFull" name="Full Marks (%)" stackId="a" fill="#20AFBC" maxBarSize={42} />
                  <Bar dataKey="partialMid" name="Partial Marks (%)" stackId="a" fill="#151B2B" maxBarSize={42} />
                  <Bar dataKey="partialLow" name="Low / Missed (%)" stackId="a" fill="#D99428" radius={[4, 4, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard title="Commonly Missed Concepts" noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                    <th className="py-2.5 px-5">Question</th>
                    <th className="py-2.5 px-4">Subject</th>
                    <th className="py-2.5 px-4 text-right">Avg Marks (%)</th>
                    <th className="py-2.5 px-4 text-right">Failure Rate</th>
                    <th className="py-2.5 px-5">Most Commonly Missed Concept</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EDF1]">
                  {questionAnalytics.map((q) => (
                    <tr key={q.question}>
                      <td className="py-3 px-5 font-semibold text-[#151B2B]">{q.question}</td>
                      <td className="py-3 px-4 text-xs text-[#4B5565]">{q.subject}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{q.avgPct.toFixed(1)}%</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#D9534F] font-semibold">
                        {q.failureRate}%
                      </td>
                      <td className="py-3 px-5 text-xs text-[#4B5565]">{q.missedConcept}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      )}

      {/* CLASS ANALYTICS */}
      {view === 'classes' && (
        <SectionCard title="Class Attainment & Score Spread" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                  <th className="py-2.5 px-5">Class</th>
                  <th className="py-2.5 px-4 text-right">Students</th>
                  <th className="py-2.5 px-4 text-right">Average Marks</th>
                  <th className="py-2.5 px-4 text-right">Highest</th>
                  <th className="py-2.5 px-5 text-right">Lowest</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EDF1]">
                {dataset.classes.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-5 font-semibold text-[#151B2B]">
                      {c.name} <span className="text-xs font-normal text-[#788391]">· {c.section}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{c.studentCount}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#20AFBC]">
                      {c.averageScore.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#16865B]">
                      {c.highestScore}%
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-[#D9534F]">
                      {c.lowestScore}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* TEACHER ANALYTICS */}
      {view === 'teachers' && (
        <SectionCard title="Evaluator Throughput & Review Velocity" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                  <th className="py-2.5 px-5">Teacher</th>
                  <th className="py-2.5 px-4 text-right">Papers Evaluated</th>
                  <th className="py-2.5 px-4 text-right">Pages Evaluated</th>
                  <th className="py-2.5 px-4 text-right">Avg Review Time</th>
                  <th className="py-2.5 px-5 text-right">Pending Approvals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EDF1]">
                {dataset.teachers.map((t) => (
                  <tr key={t.id}>
                    <td className="py-3 px-5">
                      <p className="font-semibold text-[#151B2B]">{t.name}</p>
                      <p className="text-[11px] text-[#788391]">{t.department}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{t.papersEvaluated}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {t.pagesEvaluated.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#172033]">
                      {t.avgReviewMinutes.toFixed(1)} min / paper
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold">
                      <span className={t.pendingReviews > 5 ? 'text-[#D99428]' : 'text-[#16865B]'}>
                        {t.pendingReviews}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
