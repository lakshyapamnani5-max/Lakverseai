import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  GraduationCap,
  Layers,
  Plus,
  Upload,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type {
  Batch,
  InstitutionDataset,
  SchoolClass,
  Student,
  Subject,
  Teacher,
} from '../../types/domain';
import { parseStudentsCsv } from '../../utils/evaluationRules';
import {
  EmptyState,
  ModalDialog,
  PageHeader,
  SearchFilterBar,
  SectionCard,
} from '../ui/SharedUI';

/* ============================================================================
 * 1. TEACHERS MODULE
 * ========================================================================== */
export function TeachersPage({
  dataset,
  onAddTeacher,
  onToggleTeacherActive,
  onUpdateTeacherRole,
}: {
  dataset: InstitutionDataset;
  onAddTeacher: (teacher: Omit<Teacher, 'id' | 'institutionId' | 'papersEvaluated' | 'pagesEvaluated' | 'pendingReviews' | 'avgReviewMinutes' | 'lastActive'>) => void;
  onToggleTeacherActive: (teacherId: string) => void;
  onUpdateTeacherRole: (teacherId: string, role: Teacher['role']) => void;
}) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Physical Sciences');
  const [role, setRole] = useState<Teacher['role']>('TEACHER');
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>(
    dataset.subjects[0] ? [dataset.subjects[0].id] : []
  );
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(
    dataset.classes[0] ? [dataset.classes[0].id] : []
  );
  const [formError, setFormError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.teachers.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q)
    );
  }, [dataset.teachers, search]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !email.includes('@')) {
      setFormError('Please provide a valid teacher name and institutional email.');
      return;
    }
    const initials = name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? '')
      .join('');
    onAddTeacher({
      name: name.trim(),
      email: email.trim(),
      department: department.trim() || 'Academics',
      subjectIds: selectedSubjectIds,
      classIds: selectedClassIds,
      batchIds: dataset.batches[0] ? [dataset.batches[0].id] : [],
      active: true,
      role,
      initials: initials || 'TR',
    });
    setName('');
    setEmail('');
    setFormError('');
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Teachers"
        description="Manage faculty evaluators, subject assignments, examination queues, and account permissions."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add / Invite Teacher</span>
          </button>
        }
      />

      <SectionCard noPadding>
        <div className="px-5 py-3.5 border-b border-[#E7EDF1]">
          <SearchFilterBar
            value={search}
            onChange={setSearch}
            placeholder="Search teachers by name, email, or department..."
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No teachers found"
            description="Invite evaluators to assign examination batches and approve AI-evaluated marks."
            icon={<UserCheck className="w-5 h-5" />}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                  <th className="py-2.5 px-5">Teacher</th>
                  <th className="py-2.5 px-4">Subjects & Classes</th>
                  <th className="py-2.5 px-4">Role / Permissions</th>
                  <th className="py-2.5 px-4 text-right">Papers / Pages</th>
                  <th className="py-2.5 px-4 text-right">Pending Reviews</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Account</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EDF1] text-[13px]">
                {filtered.map((t) => {
                  const subNames = t.subjectIds
                    .map((id) => dataset.subjects.find((s) => s.id === id)?.name)
                    .filter(Boolean)
                    .join(', ');
                  const clsNames = t.classIds
                    .map((id) => dataset.classes.find((c) => c.id === id)?.name)
                    .filter(Boolean)
                    .join(', ');
                  return (
                    <tr key={t.id} className="hover:bg-[#F6F9FB]/60">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-3">
                          <span className="w-8 h-8 rounded-md bg-[#F6F9FB] border border-[#E7EDF1] text-[#151B2B] text-xs font-semibold flex items-center justify-center shrink-0">
                            {t.initials}
                          </span>
                          <div>
                            <p className="font-semibold text-[#151B2B]">{t.name}</p>
                            <p className="text-[11px] text-[#788391]">
                              {t.email} · {t.department}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-[220px]">
                        <p className="text-xs font-medium text-[#172033] truncate">
                          {subNames || 'Unassigned'}
                        </p>
                        <p className="text-[11px] text-[#788391] truncate">
                          {clsNames || 'No classes'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={t.role}
                          aria-label={`Role for ${t.name}`}
                          onChange={(e) => onUpdateTeacherRole(t.id, e.target.value as Teacher['role'])}
                          className="h-8 px-2 text-xs bg-[#F6F9FB] border border-[#E7EDF1] rounded text-[#172033]"
                        >
                          <option value="TEACHER">Teacher / Evaluator</option>
                          <option value="EXAM_COORDINATOR">Exam Coordinator</option>
                          <option value="INSTITUTION_ADMIN">Institution Admin</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        <p className="font-semibold text-[#151B2B]">{t.papersEvaluated} papers</p>
                        <p className="text-[#788391]">{t.pagesEvaluated.toLocaleString()} pages</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <span
                          className={
                            t.pendingReviews > 5
                              ? 'text-[#D99428] font-semibold'
                              : 'text-[#172033]'
                          }
                        >
                          {t.pendingReviews}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            t.active ? 'text-[#16865B]' : 'text-[#788391]'
                          }`}
                        >
                          {t.active ? 'Active' : 'Deactivated'}
                        </span>
                        <p className="text-[11px] text-[#788391]">{t.lastActive}</p>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleTeacherActive(t.id)}
                          className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5]"
                        >
                          {t.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <ModalDialog
        open={modalOpen}
        title="Add / Invite Teacher"
        subtitle="Assign evaluator permissions, subjects, and classes for answer-sheet review."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && <p className="text-xs text-[#D9534F]">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="teacher-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Full Name
              </label>
              <input
                id="teacher-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dr. Rajeshwari Iyer"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
            <div>
              <label htmlFor="teacher-email" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Institutional Email
              </label>
              <input
                id="teacher-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="r.iyer@institution.edu"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="teacher-dept" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Department
              </label>
              <input
                id="teacher-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
            <div>
              <label htmlFor="teacher-role" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Role
              </label>
              <select
                id="teacher-role"
                value={role}
                onChange={(e) => setRole(e.target.value as Teacher['role'])}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                <option value="TEACHER">Teacher / Evaluator</option>
                <option value="EXAM_COORDINATOR">Exam Coordinator</option>
                <option value="INSTITUTION_ADMIN">Institution Admin</option>
              </select>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#151B2B] mb-1.5">Assign Subjects</p>
            <div className="flex flex-wrap gap-2">
              {dataset.subjects.map((sub) => {
                const checked = selectedSubjectIds.includes(sub.id);
                return (
                  <label
                    key={sub.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs cursor-pointer ${
                      checked
                        ? 'border-[#20AFBC] bg-[#20AFBC]/10 text-[#151B2B] font-medium'
                        : 'border-[#E7EDF1] text-[#4B5565]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedSubjectIds((prev) =>
                          prev.includes(sub.id)
                            ? prev.filter((id) => id !== sub.id)
                            : [...prev, sub.id]
                        )
                      }
                      className="accent-[#20AFBC]"
                    />
                    <span>{sub.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#151B2B] mb-1.5">Assign Classes</p>
            <div className="flex flex-wrap gap-2">
              {dataset.classes.map((cls) => {
                const checked = selectedClassIds.includes(cls.id);
                return (
                  <label
                    key={cls.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs cursor-pointer ${
                      checked
                        ? 'border-[#20AFBC] bg-[#20AFBC]/10 text-[#151B2B] font-medium'
                        : 'border-[#E7EDF1] text-[#4B5565]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedClassIds((prev) =>
                          prev.includes(cls.id)
                            ? prev.filter((id) => id !== cls.id)
                            : [...prev, cls.id]
                        )
                      }
                      className="accent-[#20AFBC]"
                    />
                    <span>{cls.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              Send Invite & Add Teacher
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

/* ============================================================================
 * 2. STUDENTS MODULE (with Bulk CSV Import & Performance Drawer)
 * ========================================================================== */
export function StudentsPage({
  dataset,
  initialFilter,
  onAddStudents,
}: {
  dataset: InstitutionDataset;
  initialFilter?: string;
  onAddStudents: (students: Student[]) => void;
}) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [onlyAttention, setOnlyAttention] = useState(initialFilter === 'ATTENTION');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  // Add student state
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [classId, setClassId] = useState(dataset.classes[0]?.id ?? '');
  const [batchId, setBatchId] = useState(dataset.batches[0]?.id ?? '');
  const [addError, setAddError] = useState('');

  // CSV import state
  const [csvText, setCsvText] = useState(
    'StudentCode,Name,Class,Email,GuardianPhone,Batch\nSXA-26-0211,Neha Kulkarni,Grade 12 Science,neha.k@stxaviersacademy.edu.in,+91 98210 44512,Batch 12-A (JEE / Honours)\nSXA-26-0212,Devansh Mehta,Grade 11 Science,devansh.m@stxaviersacademy.edu.in,+91 98211 90342,Batch 11-A (Foundation)'
  );
  const [csvFeedback, setCsvFeedback] = useState<{ imported: number; errors: string[] } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.students.filter((s) => {
      if (classFilter !== 'ALL' && s.classId !== classFilter) return false;
      if (onlyAttention && !s.needsAttention) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [dataset.students, search, classFilter, onlyAttention]);

  const handleAddStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim() || !email.includes('@')) {
      setAddError('Student ID, full name, and valid email are required.');
      return;
    }
    onAddStudents([
      {
        id: `stu-${Date.now()}`,
        institutionId: dataset.institution.id,
        studentCode: code.trim(),
        name: name.trim(),
        classId,
        batchId,
        email: email.trim(),
        guardianPhone: phone.trim() || '+91 98000 00000',
        examsTaken: 0,
        averageScore: 0,
        trendDelta: 0,
        needsAttention: false,
        weakTopics: [],
      },
    ]);
    setCode('');
    setName('');
    setEmail('');
    setPhone('');
    setAddError('');
    setAddModalOpen(false);
  };

  const handleImportCsv = () => {
    const classMap: Record<string, string> = {};
    dataset.classes.forEach((c) => {
      classMap[c.name.toLowerCase()] = c.id;
    });
    const batchMap: Record<string, string> = {};
    dataset.batches.forEach((b) => {
      batchMap[b.name.toLowerCase()] = b.id;
    });
    const result = parseStudentsCsv(
      csvText,
      dataset.institution.id,
      dataset.classes[0]?.id ?? '',
      dataset.batches[0]?.id ?? '',
      classMap,
      batchMap
    );
    if (result.students.length > 0) {
      onAddStudents(result.students);
    }
    setCsvFeedback({ imported: result.students.length, errors: result.errors });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Students"
        description="Student directory, bulk CSV onboarding, academic risk flags, and examination performance history."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setCsvFeedback(null);
                setCsvModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#151B2B] bg-white border border-[#E7EDF1] hover:border-[#20AFBC] rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#20AFBC]" />
              <span>Bulk CSV Import</span>
            </button>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Student</span>
            </button>
          </>
        }
      />

      <SectionCard noPadding>
        <div className="px-5 py-3.5 border-b border-[#E7EDF1]">
          <SearchFilterBar
            value={search}
            onChange={setSearch}
            placeholder="Search students by ID, name, or email..."
          >
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label="Filter students by class"
              className="h-9 px-2.5 text-xs bg-white border border-[#E7EDF1] rounded-md text-[#172033]"
            >
              <option value="ALL">All classes</option>
              {dataset.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setOnlyAttention((prev) => !prev)}
              className={`h-9 px-3 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                onlyAttention
                  ? 'border-[#D99428] bg-[#FFFDF7] text-[#D99428]'
                  : 'border-[#E7EDF1] bg-white text-[#4B5565]'
              }`}
            >
              Needs attention ({dataset.students.filter((s) => s.needsAttention).length})
            </button>
          </SearchFilterBar>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No matching students"
            description="Add students individually or import a roster CSV to populate this directory."
            icon={<GraduationCap className="w-5 h-5" />}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                  <th className="py-2.5 px-5">Student ID & Name</th>
                  <th className="py-2.5 px-4">Class / Batch</th>
                  <th className="py-2.5 px-4">Contact</th>
                  <th className="py-2.5 px-4 text-right">Exams Taken</th>
                  <th className="py-2.5 px-4 text-right">Average Score</th>
                  <th className="py-2.5 px-5 text-right">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EDF1] text-[13px]">
                {filtered.map((s) => {
                  const cls = dataset.classes.find((c) => c.id === s.classId);
                  const batch = dataset.batches.find((b) => b.id === s.batchId);
                  return (
                    <tr key={s.id} className="hover:bg-[#F6F9FB]/60">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#151B2B]">{s.name}</span>
                          {s.needsAttention && (
                            <AlertTriangle
                              className="w-3.5 h-3.5 text-[#D99428]"
                              aria-label="Needs academic attention"
                            />
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-[#788391]">{s.studentCode}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-[#172033]">{cls?.name ?? '—'}</p>
                        <p className="text-[11px] text-[#788391]">{batch?.name ?? '—'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="text-[#172033]">{s.email}</p>
                        <p className="text-[#788391] font-mono tabular-nums">{s.guardianPhone}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#172033]">
                        {s.examsTaken}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <span
                          className={`font-semibold ${
                            s.averageScore > 0 && s.averageScore < 65
                              ? 'text-[#D99428]'
                              : 'text-[#151B2B]'
                          }`}
                        >
                          {s.examsTaken ? `${s.averageScore.toFixed(1)}%` : '—'}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedStudent(s)}
                          className="text-xs font-semibold text-[#20AFBC] hover:text-[#1799A5]"
                        >
                          View history
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Add Student Modal */}
      <ModalDialog open={addModalOpen} title="Add Student" onClose={() => setAddModalOpen(false)}>
        <form onSubmit={handleAddStudent} className="space-y-3.5">
          {addError && <p className="text-xs text-[#D9534F]">{addError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="stu-code" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Student ID
              </label>
              <input
                id="stu-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="SXA-26-0220"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
              />
            </div>
            <div>
              <label htmlFor="stu-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Full Name
              </label>
              <input
                id="stu-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Rohan Kulkarni"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="stu-class" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Class
              </label>
              <select
                id="stu-class"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                {dataset.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="stu-batch" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Batch
              </label>
              <select
                id="stu-batch"
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                {dataset.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="stu-email" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Email
              </label>
              <input
                id="stu-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@institution.edu"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
            <div>
              <label htmlFor="stu-phone" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Guardian Contact
              </label>
              <input
                id="stu-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98200 12345"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              Add Student
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk CSV Import Modal */}
      <ModalDialog
        open={csvModalOpen}
        title="Bulk CSV Student Import"
        subtitle="Paste comma-separated rows: StudentCode, Name, Class, Email, GuardianPhone, Batch"
        onClose={() => setCsvModalOpen(false)}
      >
        <div className="space-y-3.5">
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            aria-label="CSV student rows"
            className="w-full p-3 text-xs font-mono border border-[#E7EDF1] rounded-md bg-[#F6F9FB]"
          />
          {csvFeedback && (
            <div className="p-3 rounded-md border border-[#E7EDF1] bg-white text-xs space-y-1">
              <p className="font-semibold text-[#16865B]">
                Imported {csvFeedback.imported} student(s) into {dataset.institution.name}.
              </p>
              {csvFeedback.errors.map((err, i) => (
                <p key={i} className="text-[#D9534F]">
                  {err}
                </p>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCsvModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleImportCsv}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              Parse & Import Rows
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Student Performance Summary Modal */}
      <ModalDialog
        open={Boolean(selectedStudent)}
        title={selectedStudent?.name ?? 'Student Summary'}
        subtitle={
          selectedStudent
            ? `${selectedStudent.studentCode} · ${selectedStudent.email}`
            : undefined
        }
        onClose={() => setSelectedStudent(null)}
      >
        {selectedStudent && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                <p className="text-[11px] text-[#788391]">Average Score</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#151B2B]">
                  {selectedStudent.averageScore.toFixed(1)}%
                </p>
              </div>
              <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                <p className="text-[11px] text-[#788391]">Exams Taken</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#151B2B]">
                  {selectedStudent.examsTaken}
                </p>
              </div>
              <div className="p-3 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md">
                <p className="text-[11px] text-[#788391]">Term Trend</p>
                <p
                  className={`text-lg font-bold font-mono tabular-nums ${
                    selectedStudent.trendDelta >= 0 ? 'text-[#16865B]' : 'text-[#D9534F]'
                  }`}
                >
                  {selectedStudent.trendDelta >= 0 ? '+' : ''}
                  {selectedStudent.trendDelta.toFixed(1)}%
                </p>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#151B2B] mb-1">Identified Learning Gaps</p>
              <p className="text-xs text-[#788391]">
                {selectedStudent.weakTopics.length > 0
                  ? selectedStudent.weakTopics.join(' · ')
                  : 'No recurring learning gaps flagged across evaluated papers.'}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#151B2B] mb-1.5">Recorded Evaluations</p>
              {dataset.evaluations.filter((e) => e.studentId === selectedStudent.id).length === 0 ? (
                <p className="text-xs text-[#788391]">No evaluated answer sheets linked yet.</p>
              ) : (
                <ul className="divide-y divide-[#E7EDF1] border border-[#E7EDF1] rounded-md">
                  {dataset.evaluations
                    .filter((e) => e.studentId === selectedStudent.id)
                    .map((ev) => {
                      const exam = dataset.examinations.find((x) => x.id === ev.examinationId);
                      return (
                        <li key={ev.id} className="px-3 py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-semibold text-[#151B2B]">{exam?.name ?? ev.examinationId}</p>
                            <p className="text-[#788391]">{ev.uploadedAt}</p>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-[#151B2B]">
                            {ev.finalMarks ?? ev.aiMarks} / {ev.maxMarks}
                          </span>
                        </li>
                      );
                    })}
                </ul>
              )}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}

/* ============================================================================
 * 3. CLASSES MODULE
 * ========================================================================== */
export function ClassesPage({
  dataset,
  onAddClass,
}: {
  dataset: InstitutionDataset;
  onAddClass: (cls: Omit<SchoolClass, 'id' | 'institutionId'>) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [section, setSection] = useState('Section A');
  const [studentCount, setStudentCount] = useState('45');
  const [error, setError] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Class name is required.');
      return;
    }
    onAddClass({
      name: name.trim(),
      section: section.trim() || 'Section A',
      academicYear: dataset.institution.academicYear,
      studentCount: Math.max(1, Number(studentCount) || 40),
      subjectIds: dataset.subjects.slice(0, 3).map((s) => s.id),
      averageScore: 75,
      highestScore: 94,
      lowestScore: 45,
    });
    setName('');
    setError('');
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Classes"
        description="Organize academic cohorts, subject mappings, and class-wide examination averages."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Class</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {dataset.classes.map((cls) => {
          const examCount = dataset.examinations.filter((e) => e.classId === cls.id).length;
          const subjectList = cls.subjectIds
            .map((id) => dataset.subjects.find((s) => s.id === id)?.name)
            .filter(Boolean)
            .join(' · ');
          return (
            <SectionCard key={cls.id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#151B2B]">{cls.name}</h3>
                  <p className="text-xs text-[#788391] mt-0.5">
                    {cls.section} · {cls.academicYear}
                  </p>
                </div>
                <span className="p-2 rounded-md bg-[#F6F9FB] border border-[#E7EDF1] text-[#20AFBC]">
                  <Building2 className="w-4 h-4" />
                </span>
              </div>

              <div className="grid grid-cols-4 gap-3 mt-4 pt-4 border-t border-[#E7EDF1]">
                <div>
                  <p className="text-[11px] text-[#788391]">Students</p>
                  <p className="text-sm font-bold font-mono tabular-nums text-[#151B2B]">
                    {cls.studentCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#788391]">Average</p>
                  <p className="text-sm font-bold font-mono tabular-nums text-[#20AFBC]">
                    {cls.averageScore.toFixed(1)}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#788391]">Range</p>
                  <p className="text-sm font-bold font-mono tabular-nums text-[#172033]">
                    {cls.lowestScore}–{cls.highestScore}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#788391]">Exams</p>
                  <p className="text-sm font-bold font-mono tabular-nums text-[#151B2B]">
                    {examCount}
                  </p>
                </div>
              </div>

              <p className="text-xs text-[#788391] mt-3 pt-3 border-t border-[#E7EDF1] truncate">
                <strong className="text-[#172033] font-medium">Subjects:</strong>{' '}
                {subjectList || 'None assigned'}
              </p>
            </SectionCard>
          );
        })}
      </div>

      <ModalDialog open={modalOpen} title="Create Class" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3.5">
          {error && <p className="text-xs text-[#D9534F]">{error}</p>}
          <div>
            <label htmlFor="cls-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Class Name
            </label>
            <input
              id="cls-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Grade 11 Commerce"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="cls-sec" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Section
              </label>
              <input
                id="cls-sec"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
            <div>
              <label htmlFor="cls-count" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Student Capacity
              </label>
              <input
                id="cls-count"
                type="number"
                min={1}
                value={studentCount}
                onChange={(e) => setStudentCount(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              Save Class
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

/* ============================================================================
 * 4. BATCHES MODULE
 * ========================================================================== */
export function BatchesPage({
  dataset,
  onAddBatch,
}: {
  dataset: InstitutionDataset;
  onAddBatch: (batch: Omit<Batch, 'id' | 'institutionId'>) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [classId, setClassId] = useState(dataset.classes[0]?.id ?? '');
  const [studentCount, setStudentCount] = useState('40');
  const [error, setError] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Batch name is required.');
      return;
    }
    onAddBatch({
      name: name.trim(),
      classId,
      academicYear: dataset.institution.academicYear,
      studentCount: Math.max(1, Number(studentCount) || 40),
      teacherIds: dataset.teachers.slice(0, 2).map((t) => t.id),
      subjectIds: dataset.subjects.slice(0, 3).map((s) => s.id),
      averageScore: 76.0,
    });
    setName('');
    setError('');
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Batches"
        description="Manage examination streams, evaluator cohorts, and batch-level performance metrics."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Batch</span>
          </button>
        }
      />

      <SectionCard noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                <th className="py-2.5 px-5">Batch</th>
                <th className="py-2.5 px-4">Parent Class</th>
                <th className="py-2.5 px-4">Assigned Teachers</th>
                <th className="py-2.5 px-4">Linked Subjects</th>
                <th className="py-2.5 px-4 text-right">Students</th>
                <th className="py-2.5 px-5 text-right">Avg Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EDF1] text-[13px]">
              {dataset.batches.map((b) => {
                const cls = dataset.classes.find((c) => c.id === b.classId);
                const teacherNames = b.teacherIds
                  .map((id) => dataset.teachers.find((t) => t.id === id)?.name)
                  .filter(Boolean)
                  .join(', ');
                const subNames = b.subjectIds
                  .map((id) => dataset.subjects.find((s) => s.id === id)?.name)
                  .filter(Boolean)
                  .join(', ');
                return (
                  <tr key={b.id} className="hover:bg-[#F6F9FB]/60">
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-[#20AFBC] shrink-0" />
                        <span className="font-semibold text-[#151B2B]">{b.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#172033]">{cls?.name ?? '—'}</td>
                    <td className="py-3 px-4 text-xs text-[#4B5565] max-w-[220px] truncate">
                      {teacherNames || 'Unassigned'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4B5565] max-w-[220px] truncate">
                      {subNames || 'None'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#172033]">
                      {b.studentCount}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-[#151B2B]">
                      {b.averageScore.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <ModalDialog open={modalOpen} title="Create Batch" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3.5">
          {error && <p className="text-xs text-[#D9534F]">{error}</p>}
          <div>
            <label htmlFor="bat-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Batch Name
            </label>
            <input
              id="bat-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Batch 12-D (Evening Prep)"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="bat-class" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Class
              </label>
              <select
                id="bat-class"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-[#E7EDF1] rounded-md bg-white"
              >
                {dataset.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="bat-count" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Students
              </label>
              <input
                id="bat-count"
                type="number"
                min={1}
                value={studentCount}
                onChange={(e) => setStudentCount(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              Create Batch
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

/* ============================================================================
 * 5. SUBJECTS MODULE
 * ========================================================================== */
export function SubjectsPage({
  dataset,
  onAddSubject,
}: {
  dataset: InstitutionDataset;
  onAddSubject: (subject: Omit<Subject, 'id' | 'institutionId'>) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('Sciences');
  const [error, setError] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) {
      setError('Subject code and name are required.');
      return;
    }
    onAddSubject({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      department: department.trim() || 'General',
      classIds: dataset.classes[0] ? [dataset.classes[0].id] : [],
      teacherIds: dataset.teachers[0] ? [dataset.teachers[0].id] : [],
      totalStudents: 120,
      papersEvaluated: 0,
      averageScore: 0,
      trendDelta: 0,
    });
    setCode('');
    setName('');
    setError('');
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Subjects"
        description="Configure subject catalog codes, assigned faculty evaluators, and examination averages."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Subject</span>
          </button>
        }
      />

      <SectionCard noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7EDF1] bg-[#F6F9FB]/60 text-[11px] font-semibold text-[#788391]">
                <th className="py-2.5 px-5">Subject & Code</th>
                <th className="py-2.5 px-4">Department</th>
                <th className="py-2.5 px-4">Assigned Teachers</th>
                <th className="py-2.5 px-4 text-right">Students</th>
                <th className="py-2.5 px-4 text-right">Papers Evaluated</th>
                <th className="py-2.5 px-5 text-right">Average Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EDF1] text-[13px]">
              {dataset.subjects.map((sub) => {
                const teachers = sub.teacherIds
                  .map((id) => dataset.teachers.find((t) => t.id === id)?.name)
                  .filter(Boolean)
                  .join(', ');
                return (
                  <tr key={sub.id} className="hover:bg-[#F6F9FB]/60">
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-[#20AFBC] shrink-0" />
                        <div>
                          <p className="font-semibold text-[#151B2B]">{sub.name}</p>
                          <p className="text-[11px] font-mono text-[#788391]">{sub.code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4B5565]">{sub.department}</td>
                    <td className="py-3 px-4 text-xs text-[#172033]">{teachers || 'Unassigned'}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {sub.totalStudents}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {sub.papersEvaluated}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold">
                      <span className={sub.averageScore > 0 && sub.averageScore < 70 ? 'text-[#D99428]' : 'text-[#151B2B]'}>
                        {sub.papersEvaluated ? `${sub.averageScore.toFixed(1)}%` : '—'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <ModalDialog open={modalOpen} title="Create Subject" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3.5">
          {error && <p className="text-xs text-[#D9534F]">{error}</p>}
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="sub-code" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Subject Code
              </label>
              <input
                id="sub-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="CSC-1208"
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md font-mono"
              />
            </div>
            <div>
              <label htmlFor="sub-dept" className="block text-xs font-semibold text-[#151B2B] mb-1">
                Department
              </label>
              <input
                id="sub-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
              />
            </div>
          </div>
          <div>
            <label htmlFor="sub-name" className="block text-xs font-semibold text-[#151B2B] mb-1">
              Subject Name
            </label>
            <input
              id="sub-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Computer Science"
              className="w-full h-9 px-3 text-xs border border-[#E7EDF1] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#172033] border border-[#E7EDF1] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              Save Subject
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
