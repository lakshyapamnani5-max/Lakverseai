import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Coins,
  Menu,
  Search,
  Building2,
  User,
  Settings,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import type {
  AttentionItem,
  InstitutionDataset,
  InstitutionProfile,
  NavRoute,
  UserAccount,
  UserRole,
} from '../../types/domain';

const ROUTE_META: Record<NavRoute, { section: string; title: string }> = {
  overview: { section: 'Overview', title: 'Overview' },
  evaluations: { section: 'Overview', title: 'Evaluations' },
  'ask-ai': { section: 'Overview', title: 'Ask AI' },
  analytics: { section: 'Overview', title: 'Analytics' },
  teachers: { section: 'Academic Management', title: 'Teachers' },
  students: { section: 'Academic Management', title: 'Students' },
  classes: { section: 'Academic Management', title: 'Classes' },
  batches: { section: 'Academic Management', title: 'Batches' },
  subjects: { section: 'Academic Management', title: 'Subjects' },
  examinations: { section: 'Academic Management', title: 'Examinations' },
  'question-papers': { section: 'Academic Management', title: 'Question Papers' },
  'marking-schemes': { section: 'Academic Management', title: 'Marking Schemes' },
  billing: { section: 'Administration', title: 'Billing & Credits' },
  'api-access': { section: 'Administration', title: 'API Access' },
  customisation: { section: 'Administration', title: 'Customisation' },
  'teacher-dashboard': { section: 'Workspace', title: 'Teacher Dashboard' },
  settings: { section: 'Workspace', title: 'Settings' },
  help: { section: 'Workspace', title: 'Help & Support' },
  'super-admin': { section: 'Platform Control', title: 'Super Admin' },
};

const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Platform Super Admin',
  INSTITUTION_OWNER: 'Institution Owner',
  INSTITUTION_ADMIN: 'Institution Admin',
  EXAM_COORDINATOR: 'Exam Coordinator',
  TEACHER: 'Teacher / Evaluator',
};

export function AppHeader({
  activeRoute,
  subBreadcrumb,
  dataset,
  institutions,
  user,
  attentionItems,
  onOpenMobileMenu,
  onNavigate,
  onSwitchInstitution,
  onChangeRole,
  onOpenEvaluation,
  onOpenExamination,
  onLogout,
  canPreviewRoles = false,
}: {
  activeRoute: NavRoute;
  subBreadcrumb?: string;
  dataset: InstitutionDataset | null;
  institutions: InstitutionProfile[];
  user: UserAccount;
  attentionItems: AttentionItem[];
  onOpenMobileMenu: () => void;
  onNavigate: (route: NavRoute) => void;
  onSwitchInstitution: (institutionId: string) => void;
  onChangeRole: (role: UserRole) => void;
  onOpenEvaluation: (evalId: string) => void;
  onOpenExamination: (examId: string) => void;
  onLogout: () => void;
  canPreviewRoles?: boolean;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const meta = ROUTE_META[activeRoute];

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !dataset) return [];
    const items: { id: string; category: string; label: string; sub: string; onSelect: () => void }[] = [];

    dataset.examinations.forEach((ex) => {
      if (ex.name.toLowerCase().includes(q)) {
        items.push({
          id: ex.id,
          category: 'Examination',
          label: ex.name,
          sub: `${ex.examDate} · ${ex.evaluatedSheets}/${ex.totalSheets} evaluated`,
          onSelect: () => onOpenExamination(ex.id),
        });
      }
    });

    dataset.students.forEach((s) => {
      if (s.name.toLowerCase().includes(q) || s.studentCode.toLowerCase().includes(q)) {
        items.push({
          id: s.id,
          category: 'Student',
          label: s.name,
          sub: `${s.studentCode} · Avg ${s.averageScore}%`,
          onSelect: () => onNavigate('students'),
        });
      }
    });

    dataset.teachers.forEach((t) => {
      if (t.name.toLowerCase().includes(q) || t.department.toLowerCase().includes(q)) {
        items.push({
          id: t.id,
          category: 'Teacher',
          label: t.name,
          sub: `${t.department} · ${t.pendingReviews} pending`,
          onSelect: () => onNavigate('teachers'),
        });
      }
    });

    dataset.evaluations.forEach((ev) => {
      const stu = dataset.students.find((s) => s.id === ev.studentId);
      if (ev.id.toLowerCase().includes(q) || (stu && stu.name.toLowerCase().includes(q))) {
        items.push({
          id: ev.id,
          category: 'Evaluation',
          label: `${ev.id.toUpperCase()} — ${stu?.name ?? ev.studentId}`,
          sub: `${ev.status.replace(/_/g, ' ')} · ${ev.aiMarks}/${ev.maxMarks}`,
          onSelect: () => onOpenEvaluation(ev.id),
        });
      }
    });

    return items.slice(0, 7);
  }, [searchQuery, dataset, onNavigate, onOpenEvaluation, onOpenExamination]);

  return (
    <header
      ref={headerRef}
      className="h-16 bg-white border-b border-[#E7EDF1] sticky top-0 z-30 px-4 lg:px-6 flex items-center justify-between gap-4"
    >
      {/* Left: Mobile Drawer Trigger + Breadcrumbs & Page Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 text-[#172033] hover:bg-[#F6F9FB] rounded-md"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#788391]">
            <span>
              {meta.section === meta.title
                ? dataset?.institution.name ?? 'Lakverse.ai'
                : meta.section}
            </span>
            <ChevronRight className="w-3 h-3 shrink-0" />
            <span className={subBreadcrumb ? '' : 'text-[#172033] font-medium'}>{meta.title}</span>
            {subBreadcrumb && (
              <>
                <ChevronRight className="w-3 h-3 shrink-0" />
                <span className="text-[#172033] font-medium truncate max-w-[200px]">
                  {subBreadcrumb}
                </span>
              </>
            )}
          </nav>
          <p className="text-sm font-semibold text-[#151B2B] truncate leading-tight">
            {subBreadcrumb || meta.title}
          </p>
        </div>
      </div>

      {/* Right: Global Search, Credits, Notifications, Profile */}
      <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
        {/* Global Search */}
        <div className="relative hidden md:block w-56 xl:w-72">
          <Search className="w-3.5 h-3.5 text-[#788391] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchFocused(true);
            }}
            placeholder="Search exams, students..."
            aria-label="Global search"
            className="w-full h-9 pl-8 pr-3 text-xs bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-[#172033] placeholder:text-[#788391] focus:bg-white focus:border-[#20AFBC] focus:outline-none transition-colors"
          />

          {searchFocused && searchQuery.trim().length > 0 && (
            <div className="absolute right-0 mt-1.5 w-80 bg-white border border-[#E7EDF1] rounded-lg shadow-lg py-1.5 z-40">
              {searchResults.length === 0 ? (
                <p className="px-3.5 py-3 text-xs text-[#788391]">
                  No matches found for &ldquo;{searchQuery}&rdquo;
                </p>
              ) : (
                searchResults.map((item) => (
                  <button
                    key={`${item.category}-${item.id}`}
                    type="button"
                    onClick={() => {
                      item.onSelect();
                      setSearchQuery('');
                      setSearchFocused(false);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#F6F9FB] flex flex-col gap-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#151B2B] truncate">
                        {item.label}
                      </span>
                      <span className="text-[11px] text-[#20AFBC] shrink-0">
                        {item.category}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#788391] truncate">{item.sub}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Remaining Page Credits Indicator */}
        {dataset && (
          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#151B2B] bg-[#F6F9FB] border border-[#E7EDF1] rounded-md hover:border-[#20AFBC] transition-colors whitespace-nowrap"
            title="View Billing & Credits"
          >
            <Coins className="w-3.5 h-3.5 text-[#20AFBC] shrink-0" />
            <span className="font-semibold tabular-nums">
              {dataset.wallet.pagesRemaining.toLocaleString()}
            </span>
            <span className="text-[#788391] hidden xl:inline">credits</span>
          </button>
        )}

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            aria-label={`Notifications (${attentionItems.length} alerts)`}
            aria-expanded={notifOpen}
            className="relative h-9 w-9 flex items-center justify-center rounded-md border border-[#E7EDF1] text-[#4B5565] hover:bg-[#F6F9FB] hover:text-[#151B2B] transition-colors"
          >
            <Bell className="w-4 h-4" />
            {attentionItems.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#20AFBC] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {attentionItems.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-1.5 w-80 sm:w-96 bg-white border border-[#E7EDF1] rounded-lg shadow-lg z-40">
              <div className="px-4 py-3 border-b border-[#E7EDF1] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#151B2B]">Institution Notifications</span>
                <span className="text-[11px] text-[#788391]">{attentionItems.length} active</span>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-[#E7EDF1]">
                {attentionItems.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-[#788391]">
                    No active notifications
                  </p>
                ) : (
                  attentionItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onNavigate(item.targetRoute);
                        setNotifOpen(false);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#F6F9FB] transition-colors"
                    >
                      <p className="text-xs font-semibold text-[#151B2B]">{item.title}</p>
                      <p className="text-[11px] text-[#788391] mt-0.5 line-clamp-2">
                        {item.description}
                      </p>
                      <p className="text-[11px] text-[#20AFBC] font-medium mt-1">
                        {item.actionLabel} · {item.timestamp}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Institution Avatar & Profile Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setNotifOpen(false);
            }}
            aria-expanded={profileOpen}
            aria-label="Account and institution profile menu"
            className="flex items-center gap-2.5 h-9 pl-1.5 pr-2.5 rounded-md border border-[#E7EDF1] bg-white hover:bg-[#F6F9FB] transition-colors"
          >
            <span className="w-6 h-6 rounded bg-[#151B2B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              {dataset?.institution.initials ?? user.initials}
            </span>
            <div className="hidden sm:block text-left leading-tight">
              <p className="text-xs font-semibold text-[#151B2B] max-w-[140px] truncate">
                {dataset?.institution.name ?? user.name}
              </p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#788391]" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-1.5 w-64 bg-white border border-[#E7EDF1] rounded-lg shadow-lg py-1.5 z-40">
              <div className="px-3.5 py-2.5 border-b border-[#E7EDF1]">
                <p className="text-xs font-semibold text-[#151B2B] truncate">{user.name}</p>
                <p className="text-[11px] text-[#788391] truncate">{user.email}</p>
                <p className="text-[11px] text-[#20AFBC] font-medium mt-1">
                  {ROLE_LABELS[user.role]}
                </p>
              </div>

              <div className="py-1">
                {user.role === 'SUPER_ADMIN' && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('super-admin');
                      setProfileOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#151B2B] hover:bg-[#F6F9FB] flex items-center gap-2"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#20AFBC]" />
                    <span>Super Admin Console</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('settings');
                    setProfileOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-[#172033] hover:bg-[#F6F9FB] flex items-center gap-2"
                >
                  <User className="w-3.5 h-3.5 text-[#788391]" />
                  <span>My Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('customisation');
                    setProfileOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-[#172033] hover:bg-[#F6F9FB] flex items-center gap-2"
                >
                  <Settings className="w-3.5 h-3.5 text-[#788391]" />
                  <span>Institution Settings</span>
                </button>
              </div>

              {institutions.length > 1 && (
                <div className="border-t border-[#E7EDF1] py-1.5 px-3.5">
                  <p className="text-[11px] font-medium text-[#788391] mb-1 flex items-center gap-1.5">
                    <Building2 className="w-3 h-3" />
                    Switch Institution
                  </p>
                  {institutions.map((inst) => (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => {
                        onSwitchInstitution(inst.id);
                        setProfileOpen(false);
                      }}
                      className={`w-full text-left py-1 text-xs rounded hover:text-[#20AFBC] ${
                        inst.id === dataset?.institution.id
                          ? 'font-semibold text-[#20AFBC]'
                          : 'text-[#172033]'
                      }`}
                    >
                      {inst.name}
                    </button>
                  ))}
                </div>
              )}

              {/* Role Preview for Institutional RBAC Testing (Super Admin only) */}
              {canPreviewRoles && (
                <div className="border-t border-[#E7EDF1] py-1.5 px-3.5">
                  <label className="text-[11px] font-medium text-[#788391] flex items-center gap-1.5 mb-1">
                    <ShieldCheck className="w-3 h-3" />
                    Active RBAC Role View
                  </label>
                  <select
                    value={user.role}
                    onChange={(e) => onChangeRole(e.target.value as UserRole)}
                    aria-label="Select active role"
                    className="w-full h-8 px-2 text-xs bg-[#F6F9FB] border border-[#E7EDF1] rounded text-[#172033]"
                  >
                    {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="border-t border-[#E7EDF1] pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    onLogout();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-[#D9534F] hover:bg-[#FFF5F5] flex items-center gap-2"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
