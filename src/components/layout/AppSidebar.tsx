import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  FileCheck2,
  FileText,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessageSquareText,
  Palette,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import lakverseMark from '../../assets/lakverse-mark.svg';

const LAKVERSE_LOGO_URL = '/assets/aistudio/Screenshot_2026-12-17_172040_56a81a2b.png';
import type {
  InstitutionProfile,
  InstitutionalFeature,
  NavRoute,
  UserRole,
} from '../../types/domain';
import { hasAccountFeature, hasUserPermission } from '../../utils/evaluationRules';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: React.ReactNode;
  badgeCount?: number;
  requiredPermission?: Parameters<typeof hasUserPermission>[1];
  requiredFeaturesAny?: InstitutionalFeature[];
}

export function AppSidebar({
  activeRoute,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  institutions,
  activeInstitution,
  onSwitchInstitution,
  pendingReviewCount,
  pendingCreditOrderCount = 0,
  userRole,
  userFeatures,
  onLogout,
}: {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  institutions: InstitutionProfile[];
  activeInstitution: InstitutionProfile | null;
  onSwitchInstitution: (institutionId: string) => void;
  pendingReviewCount: number;
  pendingCreditOrderCount?: number;
  userRole: UserRole;
  userFeatures?: InstitutionalFeature[];
  onLogout: () => void;
}) {
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const navGroups: { title: string; items: NavItem[] }[] = [
    {
      title: 'Platform Control',
      items: [
        {
          id: 'super-admin',
          label: 'Super Admin',
          icon: <ShieldCheck className="w-4 h-4" />,
          badgeCount: pendingCreditOrderCount,
          requiredPermission: 'manage_platform_super_admin',
        },
      ],
    },
    {
      title: 'Overview',
      items: [
        { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
        {
          id: 'evaluations',
          label: 'Evaluations',
          icon: <FileCheck2 className="w-4 h-4" />,
          badgeCount: pendingReviewCount,
          requiredFeaturesAny: ['evaluate_papers', 'review_publish'],
        },
        {
          id: 'ask-ai',
          label: 'Ask AI',
          icon: <MessageSquareText className="w-4 h-4" />,
          requiredFeaturesAny: ['analytics_ai'],
        },
        {
          id: 'analytics',
          label: 'Analytics',
          icon: <BarChart3 className="w-4 h-4" />,
          requiredPermission: 'view_analytics',
        },
      ],
    },
    {
      title: 'Academic Management',
      items: [
        {
          id: 'teachers',
          label: 'Teachers',
          icon: <UserCheck className="w-4 h-4" />,
          requiredPermission: 'manage_teachers',
        },
        {
          id: 'students',
          label: 'Students',
          icon: <GraduationCap className="w-4 h-4" />,
          requiredPermission: 'manage_students',
        },
        {
          id: 'classes',
          label: 'Classes',
          icon: <Building2 className="w-4 h-4" />,
          requiredPermission: 'manage_academics',
        },
        {
          id: 'batches',
          label: 'Batches',
          icon: <Layers className="w-4 h-4" />,
          requiredPermission: 'manage_academics',
        },
        {
          id: 'subjects',
          label: 'Subjects',
          icon: <BookOpen className="w-4 h-4" />,
          requiredPermission: 'manage_academics',
        },
        {
          id: 'examinations',
          label: 'Examinations',
          icon: <ClipboardCheck className="w-4 h-4" />,
          requiredFeaturesAny: ['create_examinations', 'evaluate_papers'],
        },
        {
          id: 'question-papers',
          label: 'Question Papers',
          icon: <FileText className="w-4 h-4" />,
          requiredFeaturesAny: ['create_examinations'],
        },
        {
          id: 'marking-schemes',
          label: 'Marking Schemes',
          icon: <ListChecks className="w-4 h-4" />,
          requiredFeaturesAny: ['create_examinations'],
        },
      ],
    },
    {
      title: 'Administration',
      items: [
        {
          id: 'billing',
          label: 'Billing & Credits',
          icon: <CreditCard className="w-4 h-4" />,
          requiredPermission: 'manage_billing',
        },
        {
          id: 'api-access',
          label: 'API Access',
          icon: <KeyRound className="w-4 h-4" />,
          requiredPermission: 'manage_api_keys',
        },
        {
          id: 'customisation',
          label: 'Customisation',
          icon: <Palette className="w-4 h-4" />,
          requiredPermission: 'manage_customisation',
        },
      ],
    },
  ];

  const bottomItems: NavItem[] = [
    {
      id: 'teacher-dashboard',
      label: 'Teacher Dashboard',
      icon: <Users className="w-4 h-4" />,
      requiredFeaturesAny: ['review_publish', 'evaluate_papers'],
    },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
    { id: 'help', label: 'Help & Support', icon: <HelpCircle className="w-4 h-4" /> },
  ];

  const SUPER_ADMIN_ALLOWED_ROUTES = new Set<NavRoute>([
    'super-admin',
    'evaluations',
    'api-access',
    'settings',
  ]);

  const canSeeNavItem = (item: NavItem) => {
    if (userRole === 'SUPER_ADMIN' && !SUPER_ADMIN_ALLOWED_ROUTES.has(item.id)) {
      return false;
    }
    if (item.requiredPermission && !hasUserPermission(userRole, item.requiredPermission, userFeatures)) {
      return false;
    }
    if (
      item.requiredFeaturesAny &&
      item.requiredFeaturesAny.length > 0 &&
      !item.requiredFeaturesAny.some((f) => hasAccountFeature(userRole, f, userFeatures))
    ) {
      return false;
    }
    return true;
  };

  const handleSelect = (route: NavRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  const sidebarContent = (isMobileDrawer: boolean) => {
    const isCompact = collapsed && !isMobileDrawer;

    return (
      <div className="flex flex-col h-full bg-white border-r border-[#E7EDF1] select-none">
        {/* Sidebar Brand Header on crisp white background */}
        <div
          className={`h-16 flex items-center border-b border-[#E7EDF1] bg-white shrink-0 ${
            isCompact ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            aria-label="Lakverse.ai Overview"
            className="flex items-center focus:outline-none rounded"
          >
            {isCompact ? (
              <img
                src={lakverseMark}
                alt="Lakverse.ai"
                className="w-8 h-8 object-contain"
              />
            ) : (
              <img
                src={LAKVERSE_LOGO_URL}
                alt="LakVerse AI"
                className="h-9 w-auto object-contain"
              />
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-1.5 text-[#788391] hover:text-[#151B2B] rounded-md hover:bg-[#F6F9FB]"
            >
              <X className="w-4 h-4" />
            </button>
          ) : !isCompact ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="p-1.5 text-[#788391] hover:text-[#151B2B] rounded-md hover:bg-[#F6F9FB] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        {/* Expand toggle when collapsed */}
        {isCompact && (
          <div className="flex justify-center py-2 border-b border-[#E7EDF1]">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="p-1.5 text-[#788391] hover:text-[#151B2B] rounded-md hover:bg-[#F6F9FB]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Institution Switcher */}
        {activeInstitution && institutions.length >= 1 ? (
          <div className={`px-3 py-3 border-b border-[#E7EDF1] relative ${isCompact ? 'flex justify-center' : ''}`}>
            <button
              type="button"
              onClick={() => institutions.length > 1 && setSwitcherOpen((prev) => !prev)}
              aria-expanded={institutions.length > 1 ? switcherOpen : undefined}
              aria-label="Switch institution"
              title={activeInstitution.name}
              className={`flex items-center gap-2.5 rounded-md border border-[#E7EDF1] bg-[#F6F9FB] transition-colors ${
                institutions.length > 1 ? 'hover:border-[#20AFBC]/50 cursor-pointer' : 'cursor-default'
              } ${isCompact ? 'p-1.5 justify-center' : 'w-full px-2.5 py-2 text-left'}`}
            >
              <span className="w-7 h-7 rounded-md bg-[#151B2B] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {activeInstitution.initials}
              </span>
              {!isCompact && (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#151B2B] truncate">
                      {activeInstitution.name}
                    </p>
                    <p className="text-[11px] text-[#788391] truncate">
                      {activeInstitution.code} · {activeInstitution.academicYear}
                    </p>
                  </div>
                  {institutions.length > 1 && (
                    <ChevronDown className="w-3.5 h-3.5 text-[#788391] shrink-0" />
                  )}
                </>
              )}
            </button>

            {switcherOpen && institutions.length > 1 && (
              <div
                className="absolute left-3 right-3 top-[calc(100%-4px)] z-30 bg-white border border-[#E7EDF1] rounded-lg shadow-md py-1.5 min-w-[220px]"
                role="menu"
              >
                <p className="px-3 py-1 text-[11px] font-medium text-[#788391]">
                  Switch Institution
                </p>
                {institutions.map((inst) => {
                  const selected = inst.id === activeInstitution.id;
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSwitchInstitution(inst.id);
                        setSwitcherOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-[#F6F9FB]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#151B2B] truncate">{inst.name}</p>
                        <p className="text-[11px] text-[#788391] truncate">{inst.city}</p>
                      </div>
                      {selected && <Check className="w-3.5 h-3.5 text-[#20AFBC] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : !isCompact && userRole === 'SUPER_ADMIN' ? (
          <div className="px-3 py-3 border-b border-[#E7EDF1]">
            <button
              type="button"
              onClick={() => handleSelect('super-admin')}
              className="w-full px-2.5 py-2 text-left rounded-md border border-dashed border-[#CBD5E1] bg-[#F6F9FB] hover:border-[#20AFBC] transition-colors"
            >
              <p className="text-xs font-semibold text-[#151B2B]">No Institution Provisioned</p>
              <p className="text-[11px] text-[#20AFBC] font-medium mt-0.5">
                Provision via Super Admin
              </p>
            </button>
          </div>
        ) : null}

        {/* Main Navigation Sections */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5" aria-label="Primary navigation">
          {navGroups.map((group) => {
            const visibleItems = group.items.filter(canSeeNavItem);
            if (visibleItems.length === 0) return null;

            return (
              <div key={group.title}>
                {!isCompact && (
                  <p className="px-2.5 mb-1.5 text-[11px] font-semibold text-[#788391] tracking-[0.01em]">
                    {group.title}
                  </p>
                )}
                <ul className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const active = activeRoute === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleSelect(item.id)}
                          aria-current={active ? 'page' : undefined}
                          title={isCompact ? item.label : undefined}
                          className={`w-full flex items-center gap-2.5 rounded-md text-[13px] transition-colors whitespace-nowrap ${
                            isCompact ? 'justify-center px-2 py-2.5' : 'px-2.5 py-2'
                          } ${
                            active
                              ? 'bg-[#20AFBC]/10 text-[#151B2B] font-semibold'
                              : 'text-[#4B5565] hover:bg-[#F6F9FB] hover:text-[#151B2B] font-medium'
                          }`}
                        >
                          <span className={active ? 'text-[#20AFBC]' : 'text-[#788391]'}>
                            {item.icon}
                          </span>
                          {!isCompact && (
                            <>
                              <span className="flex-1 text-left truncate">{item.label}</span>
                              {item.badgeCount !== undefined && item.badgeCount > 0 && (
                                <span className="text-[11px] font-semibold tabular-nums text-[#20AFBC]">
                                  {item.badgeCount}
                                </span>
                              )}
                            </>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Bottom Navigation */}
        <div className="border-t border-[#E7EDF1] px-2.5 py-3 space-y-0.5 shrink-0">
          {bottomItems.filter(canSeeNavItem).map((item) => {
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                title={isCompact ? item.label : undefined}
                className={`w-full flex items-center gap-2.5 rounded-md text-[13px] transition-colors whitespace-nowrap ${
                  isCompact ? 'justify-center px-2 py-2' : 'px-2.5 py-1.5'
                } ${
                  active
                    ? 'bg-[#20AFBC]/10 text-[#151B2B] font-semibold'
                    : 'text-[#4B5565] hover:bg-[#F6F9FB] hover:text-[#151B2B] font-medium'
                }`}
              >
                <span className={active ? 'text-[#20AFBC]' : 'text-[#788391]'}>
                  {item.icon}
                </span>
                {!isCompact && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}

          <button
            type="button"
            onClick={onLogout}
            title={isCompact ? 'Logout' : undefined}
            className={`w-full flex items-center gap-2.5 rounded-md text-[13px] font-medium text-[#788391] hover:bg-[#FFF5F5] hover:text-[#D9534F] transition-colors whitespace-nowrap ${
              isCompact ? 'justify-center px-2 py-2' : 'px-2.5 py-1.5'
            }`}
          >
            <LogOut className="w-4 h-4" />
            {!isCompact && <span>Logout</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-150 ${
          collapsed ? 'w-[68px]' : 'w-[252px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#111827]/45"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[272px] max-w-[85vw] h-full z-10 shadow-xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
