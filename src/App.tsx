import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import {
  INITIAL_INSTITUTIONS_DATA,
  INITIAL_PLATFORM_SETTINGS,
  INITIAL_PROVISIONED_ACCOUNTS,
  INITIAL_SUPER_ADMIN_AUDIT_LOGS,
  mergeSankalpAcademySeed,
} from './data/superAdminSeed';
import {
  bootstrapPlatformFromServer,
  clearAuthToken,
  provisionAccountOnServer,
  requestCreditsOnServer,
  resetAccountPasswordOnServer,
  savePlatformStateToServer,
  saveTenantDatasetToServer,
  updateAccountFeaturesOnServer,
  updateAccountStatusOnServer,
} from './services/authClient';
import {
  loadInstitutionDatasetFromRtdb,
  loadPlatformStateFromRtdb,
  provisionFirebaseAuthAccount,
  saveEvaluationRecordToFirestore,
  saveInstitutionDatasetToRtdb,
  savePlatformStateToRtdb,
  signOutFirebaseClient,
  syncUserDirectoryEntry,
} from './services/firebaseClient';
import { billingService } from './services/platformServices';
import type {
  AnswerSheetEvaluation,
  ApiKeyRecord,
  AttentionItem,
  Batch,
  Examination,
  InstitutionAccountStatus,
  InstitutionDataset,
  InstitutionalFeature,
  InstitutionProfile,
  MarkingScheme,
  NavRoute,
  PlatformSettings,
  ProvisionedAccount,
  QuestionItem,
  QuestionPaper,
  SchoolClass,
  Student,
  Subject,
  SuperAdminAuditLog,
  Teacher,
  UserAccount,
  UserRole,
} from './types/domain';
import {
  canPublishEvaluation,
  computeSheetTotals,
  hasAccountFeature,
  reservePageCredits,
  resolveAccountFeatures,
  settleEvaluatedPage,
} from './utils/evaluationRules';
import {
  isSuperAdminRole,
  provisionInstitutionAccount,
  provisionInstitutionCredits,
  provisionUserAccountForInstitution,
  settlePendingRechargeOrder,
  updateInstitutionAccountStatus,
  updateProvisionedAccountFeatures,
  type ProvisionAccountInput,
  type ProvisionCreditsInput,
  type ProvisionInstitutionInput,
} from './utils/superAdminRules';
import { LandingPage } from './components/auth/LandingPage';
import { LoginScreen } from './components/auth/LoginScreen';
import { AppHeader } from './components/layout/AppHeader';
import { AppSidebar } from './components/layout/AppSidebar';
import { OverviewPage } from './components/pages/OverviewPage';
import { EvaluationsPage } from './components/pages/EvaluationsPage';
import {
  BatchesPage,
  ClassesPage,
  StudentsPage,
  SubjectsPage,
  TeachersPage,
} from './components/pages/AcademicManagementPages';
import { ExaminationsPage } from './components/pages/ExaminationsPage';
import {
  MarkingSchemesPage,
  QuestionPapersPage,
} from './components/pages/PapersAndSchemesPages';
import { AnalyticsPage } from './components/pages/AnalyticsPage';
import { AskAiPage } from './components/pages/AskAiPage';
import { ApiAccessPage, BillingPage } from './components/pages/BillingAndApiPages';
import {
  CustomisationPage,
  HelpSupportPage,
  SettingsPage,
  TeacherDashboardPage,
} from './components/pages/SettingsAndAdminPages';
import { SuperAdminPage } from './components/pages/SuperAdminPage';
import type { SharedCredentialPayload } from './components/superadmin/ProvisionModals';
import { CreateExaminationModal } from './components/examinations/CreateExaminationModal';
import { UploadPdfEvaluationModal } from './components/evaluations/UploadPdfEvaluationModal';
import { ConfirmDialog, EmptyState, SectionCard } from './components/ui/SharedUI';

const STORAGE_KEY = 'lakverse_platform_state_v4';

interface PersistedPlatformState {
  datasets: Record<string, InstitutionDataset>;
  provisionedAccounts: ProvisionedAccount[];
  auditLogs: SuperAdminAuditLog[];
  platformSettings: PlatformSettings;
  superAdminPaperChecks: AnswerSheetEvaluation[];
}

const SANKALP_SEED_FLAG = 'lakverse_seeded_sankalp_v1';

function loadInitialPlatformState(): PersistedPlatformState {
  try {
    window.localStorage.removeItem('lakverse_institution_state_v2');
    window.localStorage.removeItem('lakverse_platform_state_v3');
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const alreadySeededSankalp = window.localStorage.getItem(SANKALP_SEED_FLAG) === '1';
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedPlatformState>;
      if (parsed && parsed.datasets && typeof parsed.datasets === 'object') {
        const baseState: PersistedPlatformState = {
          datasets: parsed.datasets,
          provisionedAccounts: Array.isArray(parsed.provisionedAccounts)
            ? parsed.provisionedAccounts
            : INITIAL_PROVISIONED_ACCOUNTS,
          auditLogs: Array.isArray(parsed.auditLogs)
            ? parsed.auditLogs
            : INITIAL_SUPER_ADMIN_AUDIT_LOGS,
          platformSettings: parsed.platformSettings ?? INITIAL_PLATFORM_SETTINGS,
          superAdminPaperChecks: Array.isArray(parsed.superAdminPaperChecks)
            ? parsed.superAdminPaperChecks
            : [],
        };
        if (!alreadySeededSankalp) {
          window.localStorage.setItem(SANKALP_SEED_FLAG, '1');
          return mergeSankalpAcademySeed(baseState);
        }
        return baseState;
      }
    }
    window.localStorage.setItem(SANKALP_SEED_FLAG, '1');
  } catch {
    // Fallback cleanly to initial state
  }
  return {
    datasets: INITIAL_INSTITUTIONS_DATA,
    provisionedAccounts: INITIAL_PROVISIONED_ACCOUNTS,
    auditLogs: INITIAL_SUPER_ADMIN_AUDIT_LOGS,
    platformSettings: INITIAL_PLATFORM_SETTINGS,
    superAdminPaperChecks: [],
  };
}

export default function App() {
  const initialPlatform = useMemo(() => loadInitialPlatformState(), []);
  const initialIds = Object.keys(initialPlatform.datasets);

  const [datasets, setDatasets] = useState<Record<string, InstitutionDataset>>(
    initialPlatform.datasets
  );
  const [provisionedAccounts, setProvisionedAccounts] = useState<ProvisionedAccount[]>(
    initialPlatform.provisionedAccounts
  );
  const [auditLogs, setAuditLogs] = useState<SuperAdminAuditLog[]>(initialPlatform.auditLogs);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(
    initialPlatform.platformSettings
  );
  const [standalonePaperChecks, setStandalonePaperChecks] = useState<AnswerSheetEvaluation[]>(
    initialPlatform.superAdminPaperChecks
  );

  // Authentication state (app opens on LandingPage -> LoginScreen until authenticated)
  const [showLoginScreen, setShowLoginScreen] = useState(false);
  const [authenticatedUser, setAuthenticatedUser] = useState<UserAccount | null>(null);
  const [isSuperAdminSession, setIsSuperAdminSession] = useState(false);
  const [signedOutNotice, setSignedOutNotice] = useState(false);
  const [hydratingWorkspace, setHydratingWorkspace] = useState(false);

  const [activeInstitutionId, setActiveInstitutionId] = useState<string | null>(
    initialIds[0] ?? null
  );
  const [activeRoute, setActiveRoute] = useState<NavRoute>('super-admin');
  const [routeFilter, setRouteFilter] = useState<string | undefined>(undefined);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectedEvaluationId, setSelectedEvaluationId] = useState<string | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [newExamModalOpen, setNewExamModalOpen] = useState(false);
  const [uploadPdfModalOpen, setUploadPdfModalOpen] = useState(false);
  const [uploadPdfExamId, setUploadPdfExamId] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const rtdbHydratedRef = useRef(false);
  const rtdbWriteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3800);
  };

  // Hydrate workspace from persistent server store & Firebase RTDB after sign-in
  useEffect(() => {
    if (!authenticatedUser) {
      rtdbHydratedRef.current = false;
      setHydratingWorkspace(false);
      return;
    }

    let active = true;
    rtdbHydratedRef.current = false;
    setHydratingWorkspace(true);

    if (isSuperAdminSession) {
      Promise.all([
        bootstrapPlatformFromServer().catch(() => ({ ok: false as const })),
        loadPlatformStateFromRtdb().catch(() => ({ ok: false as const })),
      ])
        .then(([serverRes, rtdbRes]) => {
          if (!active) return;

          const serverData =
            serverRes.ok && serverRes.datasets && Object.keys(serverRes.datasets).length > 0
              ? {
                  datasets: serverRes.datasets,
                  provisionedAccounts: serverRes.provisionedAccounts ?? [],
                  auditLogs: serverRes.auditLogs ?? [],
                  platformSettings: serverRes.platformSettings ?? INITIAL_PLATFORM_SETTINGS,
                  superAdminPaperChecks: serverRes.superAdminPaperChecks ?? [],
                }
              : null;

          const rtdbData =
            rtdbRes.ok && 'data' in rtdbRes && rtdbRes.data && Object.keys(rtdbRes.data.datasets).length > 0
              ? rtdbRes.data
              : null;

          const chosen = serverData
            ? {
                ...serverData,
                datasets: {
                  ...(rtdbData?.datasets ?? {}),
                  ...serverData.datasets,
                },
              }
            : rtdbData;

          if (chosen) {
            const merged = mergeSankalpAcademySeed({
              datasets: chosen.datasets,
              provisionedAccounts: chosen.provisionedAccounts,
              auditLogs: chosen.auditLogs,
            });
            const mergedIds = Object.keys(merged.datasets);
            setDatasets(merged.datasets);
            setProvisionedAccounts(merged.provisionedAccounts);
            setAuditLogs(merged.auditLogs);
            setPlatformSettings(chosen.platformSettings);
            setStandalonePaperChecks(chosen.superAdminPaperChecks ?? []);
            setActiveInstitutionId((cur) =>
              cur && merged.datasets[cur] ? cur : mergedIds[0] ?? null
            );
          }
        })
        .finally(() => {
          if (active) {
            rtdbHydratedRef.current = true;
            setHydratingWorkspace(false);
          }
        });
    } else {
      const initialInstId = authenticatedUser.institutionIds[0];
      bootstrapPlatformFromServer()
        .catch(() => ({ ok: false as const }))
        .then(async (serverRes) => {
          if (!active) return;
          const resolvedInstId =
            (serverRes.ok && serverRes.institutionId) || initialInstId;

          if (serverRes.ok && serverRes.datasets && resolvedInstId && serverRes.datasets[resolvedInstId]) {
            const serverDataset = serverRes.datasets[resolvedInstId];
            setDatasets((prev) => ({ ...prev, [resolvedInstId]: serverDataset }));
            setActiveInstitutionId(resolvedInstId);
            if (serverRes.platformSettings) {
              setPlatformSettings(serverRes.platformSettings);
            }
            const accountRole = serverRes.myAccount?.role ?? authenticatedUser.role;
            const resolvedFeatures = resolveAccountFeatures(
              accountRole,
              serverRes.myAccount?.features ?? authenticatedUser.features
            );
            setAuthenticatedUser((prev) =>
              prev
                ? {
                    ...prev,
                    role: accountRole,
                    institutionIds: [resolvedInstId],
                    features: resolvedFeatures,
                  }
                : prev
            );
            return;
          }

          if (resolvedInstId) {
            const rtdbRes = await loadInstitutionDatasetFromRtdb(resolvedInstId).catch(() => ({
              ok: false as const,
            }));
            if (!active) return;
            if (rtdbRes.ok && 'data' in rtdbRes && rtdbRes.data) {
              setDatasets((prev) => ({ ...prev, [resolvedInstId]: rtdbRes.data! }));
              setActiveInstitutionId(resolvedInstId);
            }
          }
        })
        .finally(() => {
          if (active) {
            rtdbHydratedRef.current = true;
            setHydratingWorkspace(false);
          }
        });
    }

    return () => {
      active = false;
    };
  }, [authenticatedUser?.id, isSuperAdminSession]);

  // Persist locally & debounced-sync to server store + Firebase Realtime Database
  useEffect(() => {
    const payload: PersistedPlatformState = {
      datasets,
      provisionedAccounts,
      auditLogs,
      platformSettings,
      superAdminPaperChecks: standalonePaperChecks,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues in restricted iframes
    }

    if (!authenticatedUser || !rtdbHydratedRef.current) return;
    if (rtdbWriteTimerRef.current) clearTimeout(rtdbWriteTimerRef.current);

    rtdbWriteTimerRef.current = setTimeout(() => {
      if (isSuperAdminSession) {
        savePlatformStateToServer(payload).catch(() => {});
        savePlatformStateToRtdb(payload).catch(() => {});
      } else {
        const assignedInstId = authenticatedUser.institutionIds[0];
        if (assignedInstId && datasets[assignedInstId]) {
          saveTenantDatasetToServer(assignedInstId, datasets[assignedInstId]).catch(() => {});
          saveInstitutionDatasetToRtdb(assignedInstId, datasets[assignedInstId]).catch(() => {});
        }
      }
    }, 350);

    return () => {
      if (rtdbWriteTimerRef.current) clearTimeout(rtdbWriteTimerRef.current);
    };
  }, [
    authenticatedUser,
    isSuperAdminSession,
    datasets,
    provisionedAccounts,
    auditLogs,
    platformSettings,
    standalonePaperChecks,
  ]);

  // Scope visible institutions to all tenants for Super Admin, or strictly the assigned tenant otherwise
  const visibleInstitutions = useMemo(() => {
    const all = Object.values(datasets).map((d) => d.institution);
    if (!authenticatedUser) return [];
    if (isSuperAdminSession) return all;
    return all.filter((inst) => authenticatedUser.institutionIds.includes(inst.id));
  }, [datasets, authenticatedUser, isSuperAdminSession]);

  const activeDataset: InstitutionDataset | null = useMemo(() => {
    if (!authenticatedUser) return null;
    if (!isSuperAdminSession) {
      const assigned = authenticatedUser.institutionIds[0];
      return assigned ? datasets[assigned] ?? null : null;
    }
    if (activeInstitutionId && datasets[activeInstitutionId]) {
      return datasets[activeInstitutionId];
    }
    const first = Object.values(datasets)[0];
    return first ?? null;
  }, [datasets, activeInstitutionId, authenticatedUser, isSuperAdminSession]);

  const updateDatasetById = (
    targetId: string,
    updater: (prev: InstitutionDataset) => InstitutionDataset
  ) => {
    setDatasets((all) => {
      const current = all[targetId];
      if (!current) return all;
      return {
        ...all,
        [targetId]: updater(current),
      };
    });
  };

  const updateActiveDataset = (updater: (prev: InstitutionDataset) => InstitutionDataset) => {
    if (!activeDataset) return;
    updateDatasetById(activeDataset.institution.id, updater);
  };

  // Compute live Attention Required items from active institution state
  const attentionItems = useMemo<AttentionItem[]>(() => {
    if (!activeDataset) return [];
    const items: AttentionItem[] = [];
    const pendingSheets = activeDataset.evaluations.filter((e) => e.status === 'REVIEW_REQUIRED');
    const pendingTotal = Math.max(
      pendingSheets.length,
      activeDataset.examinations.reduce((s, e) => s + e.pendingReviewSheets, 0)
    );
    if (pendingTotal > 0) {
      items.push({
        id: 'att-approval',
        category: 'approval',
        title: 'Waiting for teacher approval',
        description: `${pendingTotal} answer sheets have been evaluated by AI but are not yet approved by an authorised teacher.`,
        timestamp: 'Updated 10 mins ago',
        affectedCount: pendingTotal,
        actionLabel: 'Review now',
        targetRoute: 'evaluations',
        targetFilter: 'REVIEW_REQUIRED',
        severity: 'warning',
      });
    }

    const incompleteExams = activeDataset.examinations.filter(
      (e) => e.evaluatedSheets < e.totalSheets
    );
    if (incompleteExams.length > 0) {
      const remaining = incompleteExams.reduce(
        (s, e) => s + (e.totalSheets - e.evaluatedSheets),
        0
      );
      items.push({
        id: 'att-incomplete',
        category: 'incomplete',
        title: 'Examinations with incomplete evaluation',
        description: `${incompleteExams.length} examination(s) still have answer sheets moving through OCR and rubric evaluation.`,
        timestamp: 'Updated 24 mins ago',
        affectedCount: remaining,
        actionLabel: 'View progress',
        targetRoute: 'examinations',
        severity: 'info',
      });
    }

    const failedEvals = activeDataset.evaluations.filter((e) => e.status === 'FAILED');
    if (failedEvals.length > 0) {
      items.push({
        id: 'att-failed',
        category: 'failed',
        title: 'Failed evaluation jobs',
        description: `${failedEvals.length} scanned answer sheet(s) failed skew/contrast preprocessing. Reserved credits were automatically released.`,
        timestamp: 'Updated 1 hour ago',
        affectedCount: failedEvals.length,
        actionLabel: 'Inspect failed',
        targetRoute: 'evaluations',
        targetFilter: 'FAILED',
        severity: 'error',
      });
    }

    const attentionStudents = activeDataset.students.filter((s) => s.needsAttention);
    if (attentionStudents.length > 0) {
      items.push({
        id: 'att-students',
        category: 'student',
        title: 'Students requiring academic attention',
        description: `${attentionStudents.length} students dropped below 65% across recent evaluated examinations.`,
        timestamp: 'Term II cohort',
        affectedCount: attentionStudents.length,
        actionLabel: 'View students',
        targetRoute: 'students',
        targetFilter: 'ATTENTION',
        severity: 'warning',
      });
    }

    return items;
  }, [activeDataset]);

  const pendingReviewBadgeCount = useMemo(
    () =>
      activeDataset
        ? activeDataset.evaluations.filter((e) => e.status === 'REVIEW_REQUIRED').length
        : 0,
    [activeDataset]
  );

  const pendingCreditOrderCount = useMemo(
    () =>
      isSuperAdminSession
        ? Object.values(datasets).reduce(
            (sum, d) => sum + d.payments.filter((p) => p.status === 'PENDING_GATEWAY').length,
            0
          )
        : 0,
    [datasets, isSuperAdminSession]
  );

  const handleAuthenticated = (
    authedUser: UserAccount,
    meta: { firebaseUid?: string; isFirstRun?: boolean }
  ) => {
    const isSuper = authedUser.role === 'SUPER_ADMIN';
    const instIds = isSuper ? Object.keys(datasets) : authedUser.institutionIds;
    const enrichedUser: UserAccount = { ...authedUser, institutionIds: instIds };

    setSignedOutNotice(false);
    setAuthenticatedUser(enrichedUser);
    setIsSuperAdminSession(isSuper);

    if (isSuper) {
      setActiveInstitutionId((cur) => (cur && datasets[cur] ? cur : instIds[0] ?? null));
      setActiveRoute('super-admin');
    } else {
      const assigned = instIds[0] ?? null;
      setActiveInstitutionId(assigned);
      const canReview = hasAccountFeature(authedUser.role, 'review_publish', authedUser.features);
      setActiveRoute(
        authedUser.role === 'TEACHER' && canReview && !hasAccountFeature(authedUser.role, 'create_examinations', authedUser.features)
          ? 'teacher-dashboard'
          : 'overview'
      );
    }

    showToast(
      meta.isFirstRun
        ? `Super Admin password secured for ${authedUser.email}`
        : `Signed in as ${authedUser.name} (${authedUser.email})`
    );
  };

  const handleSignOut = async () => {
    setLogoutConfirmOpen(false);
    clearAuthToken();
    await signOutFirebaseClient();
    setAuthenticatedUser(null);
    setIsSuperAdminSession(false);
    setSelectedEvaluationId(null);
    setSelectedExamId(null);
    setSignedOutNotice(true);
  };

  // Show landing page or authentication screen until signed in
  if (!authenticatedUser) {
    if (!showLoginScreen && !signedOutNotice) {
      return <LandingPage onGetStarted={() => setShowLoginScreen(true)} />;
    }
    return (
      <LoginScreen
        signedOutNotice={signedOutNotice}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const user = authenticatedUser;

  // Navigation handler
  const handleNavigate = (route: NavRoute, filter?: string) => {
    if (route === 'super-admin' && !isSuperAdminSession) return;
    setActiveRoute(route);
    setRouteFilter(filter);
    if (route !== 'evaluations') setSelectedEvaluationId(null);
    if (route !== 'examinations') setSelectedExamId(null);
  };

  const handleSwitchInstitution = (institutionId: string) => {
    if (!isSuperAdminSession && !user.institutionIds.includes(institutionId)) return;
    if (!datasets[institutionId]) return;
    setActiveInstitutionId(institutionId);
    setSelectedEvaluationId(null);
    setSelectedExamId(null);
    setActiveRoute('overview');
    showToast(`Switched to ${datasets[institutionId].institution.name}`);
  };

  // --- EVALUATION REVIEW HANDLERS ---
  const handleSaveQuestionReview = (
    evaluationId: string,
    questionId: string,
    updates: {
      teacherFinalMarks: number;
      teacherFeedback: string;
      approved: boolean;
      flaggedForReevaluation: boolean;
    }
  ) => {
    updateActiveDataset((prev) => {
      let newlyApprovedExamId: string | null = null;
      const nextEvals = prev.evaluations.map((ev) => {
        if (ev.id !== evaluationId) return ev;
        const wasPending = ev.status === 'REVIEW_REQUIRED';
        const nextQuestions = ev.questionEvaluations.map((q) =>
          q.id === questionId ? { ...q, ...updates } : q
        );
        const totals = computeSheetTotals(nextQuestions);
        const nextStatus = totals.anyFlagged
          ? 'REVIEW_REQUIRED'
          : totals.allApproved
          ? 'APPROVED'
          : 'REVIEW_REQUIRED';
        const nextApproval = totals.anyFlagged
          ? 'FLAGGED'
          : totals.allApproved
          ? 'APPROVED'
          : 'PENDING';

        if (wasPending && nextStatus === 'APPROVED') {
          newlyApprovedExamId = ev.examinationId;
        }

        return {
          ...ev,
          questionEvaluations: nextQuestions,
          finalMarks: totals.finalTotal,
          status: nextStatus,
          approvalStatus: nextApproval,
        } as AnswerSheetEvaluation;
      });

      const nextExams = newlyApprovedExamId
        ? prev.examinations.map((ex) =>
            ex.id === newlyApprovedExamId
              ? { ...ex, pendingReviewSheets: Math.max(0, ex.pendingReviewSheets - 1) }
              : ex
          )
        : prev.examinations;

      return { ...prev, evaluations: nextEvals, examinations: nextExams };
    });

    showToast(
      updates.flaggedForReevaluation
        ? 'Question flagged for re-evaluation'
        : 'Teacher marks and feedback saved'
    );
  };

  const handleApproveEntireSheet = (evaluationId: string) => {
    updateActiveDataset((prev) => {
      let approvedExamId: string | null = null;
      const nextEvals = prev.evaluations.map((ev) => {
        if (ev.id !== evaluationId) return ev;
        if (ev.status === 'REVIEW_REQUIRED') approvedExamId = ev.examinationId;
        const nextQuestions = ev.questionEvaluations.map((q) => ({
          ...q,
          teacherFinalMarks: q.teacherFinalMarks ?? q.aiSuggestedMarks,
          approved: true,
          flaggedForReevaluation: false,
        }));
        const totals = computeSheetTotals(nextQuestions);
        return {
          ...ev,
          questionEvaluations: nextQuestions,
          finalMarks: totals.finalTotal,
          status: 'APPROVED' as const,
          approvalStatus: 'APPROVED' as const,
        };
      });

      const nextExams = approvedExamId
        ? prev.examinations.map((ex) =>
            ex.id === approvedExamId
              ? { ...ex, pendingReviewSheets: Math.max(0, ex.pendingReviewSheets - 1) }
              : ex
          )
        : prev.examinations;

      return { ...prev, evaluations: nextEvals, examinations: nextExams };
    });
    showToast('Answer sheet approved by teacher — ready to publish');
  };

  const handlePublishSheet = (evaluationId: string) => {
    if (!activeDataset) return;
    const target = activeDataset.evaluations.find((e) => e.id === evaluationId);
    if (!target) return;
    const gate = canPublishEvaluation(target);
    if (!gate.allowed) {
      showToast(gate.reason ?? 'Teacher approval is required before publishing.');
      return;
    }

    updateActiveDataset((prev) => ({
      ...prev,
      evaluations: prev.evaluations.map((ev) =>
        ev.id === evaluationId ? { ...ev, status: 'PUBLISHED' } : ev
      ),
      examinations: prev.examinations.map((ex) =>
        ex.id === target.examinationId
          ? { ...ex, publishedSheets: Math.min(ex.totalSheets, ex.publishedSheets + 1) }
          : ex
      ),
    }));
    showToast('Teacher-approved result published');
  };

  const handleRetryFailedEvaluation = (evaluationId: string) => {
    updateActiveDataset((prev) => ({
      ...prev,
      evaluations: prev.evaluations.map((ev) =>
        ev.id === evaluationId ? { ...ev, status: 'QUEUED', failureReason: undefined } : ev
      ),
    }));
    showToast('Failed evaluation re-queued');
  };

  const handleOpenUploadPdfModal = (examId?: string) => {
    setUploadPdfExamId(examId ?? null);
    setUploadPdfModalOpen(true);
  };

  const recordTenantEvaluation = (
    institutionId: string,
    newEval: AnswerSheetEvaluation,
    pagesUsed: number,
    firestoreSynced: boolean,
    navigateToEval: boolean
  ) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayLabel = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
    });

    const bumpActivity = (series: InstitutionDataset['activity7d']) => {
      const idx = series.findIndex((pt) => pt.date === todayIso);
      if (idx >= 0) {
        return series.map((pt, i) =>
          i === idx
            ? {
                ...pt,
                totalPages: pt.totalPages + pagesUsed,
                successfulPages: pt.successfulPages + pagesUsed,
              }
            : pt
        );
      }
      return [
        ...series,
        {
          date: todayIso,
          label: todayLabel,
          totalPages: pagesUsed,
          successfulPages: pagesUsed,
          failedPages: 0,
        },
      ];
    };

    updateDatasetById(institutionId, (prev) => {
      const reservation = reservePageCredits(
        prev.wallet,
        pagesUsed,
        `PDF-${newEval.id.toUpperCase()}`
      );
      let nextWallet = reservation.ok ? reservation.wallet : prev.wallet;
      const newTransactions = reservation.transaction ? [reservation.transaction] : [];

      if (reservation.ok) {
        for (let p = 1; p <= pagesUsed; p++) {
          const charged = settleEvaluatedPage(
            nextWallet,
            `${newEval.id}-p${p}`,
            true,
            `PDF-${newEval.id.toUpperCase()}`
          );
          nextWallet = charged.wallet;
          if (charged.transaction) {
            newTransactions.unshift(charged.transaction);
          }
        }
      }

      return {
        ...prev,
        wallet: nextWallet,
        creditTransactions: [...newTransactions, ...prev.creditTransactions],
        evaluations: [newEval, ...prev.evaluations],
        activity7d: bumpActivity(prev.activity7d),
        activity30d: bumpActivity(prev.activity30d),
        activity90d: bumpActivity(prev.activity90d),
        examinations: prev.examinations.map((ex) =>
          ex.id === newEval.examinationId
            ? {
                ...ex,
                totalSheets: ex.totalSheets + 1,
                evaluatedSheets: ex.evaluatedSheets + 1,
                pendingReviewSheets: ex.pendingReviewSheets + 1,
              }
            : ex
        ),
      };
    });

    if (navigateToEval) {
      setActiveInstitutionId(institutionId);
      setActiveRoute('evaluations');
      setSelectedEvaluationId(newEval.id);
    }

    showToast(
      `Evaluated ${pagesUsed}p PDF & appended question report${
        firestoreSynced ? ' (saved to Firestore)' : ''
      }`
    );
  };

  const handlePdfEvaluationCreated = (
    newEval: AnswerSheetEvaluation,
    pagesUsed: number,
    firestoreSynced: boolean,
    options?: { navigate?: boolean }
  ) => {
    if (!activeDataset) return;
    recordTenantEvaluation(
      activeDataset.institution.id,
      newEval,
      pagesUsed,
      firestoreSynced,
      options?.navigate ?? true
    );
  };

  const handleStandalonePaperCheckCreated = (
    newEval: AnswerSheetEvaluation,
    firestoreSynced: boolean
  ) => {
    setStandalonePaperChecks((prev) => [newEval, ...prev]);
    showToast(
      `Checked ${newEval.pageCount}p PDF with Gemini & appended last-page report${
        firestoreSynced ? ' (saved to Firestore)' : ''
      }`
    );
  };

  const handleUpdateEvaluatedPdf = (
    evaluationId: string,
    evaluatedPdfDocId: string,
    reportGeneratedAt: string
  ) => {
    let updatedEval: AnswerSheetEvaluation | null = null;
    updateActiveDataset((prev) => ({
      ...prev,
      evaluations: prev.evaluations.map((ev) => {
        if (ev.id !== evaluationId) return ev;
        updatedEval = { ...ev, evaluatedPdfDocId, reportGeneratedAt };
        return updatedEval;
      }),
    }));
    if (updatedEval) {
      saveEvaluationRecordToFirestore(updatedEval).catch(() => {});
    }
    showToast('Updated last-page evaluation report PDF');
  };

  // --- ACADEMIC & ADMIN MUTATION HANDLERS ---
  const handleCreateExamination = (exam: Omit<Examination, 'id' | 'institutionId'>) => {
    if (!activeDataset) return;
    const created: Examination = {
      ...exam,
      id: `exam-${Date.now()}`,
      institutionId: activeDataset.institution.id,
    };
    updateActiveDataset((prev) => ({
      ...prev,
      examinations: [created, ...prev.examinations],
    }));
    showToast(`Examination "${created.name}" created`);
  };

  const handleUpdateExaminationPdfs = (
    examId: string,
    updates: Partial<
      Pick<
        Examination,
        | 'questionSheetPdfDocId'
        | 'questionSheetFileName'
        | 'questionSheetPageCount'
        | 'answerKeyPdfDocId'
        | 'answerKeyFileName'
        | 'answerKeyPageCount'
      >
    >
  ) => {
    updateActiveDataset((prev) => ({
      ...prev,
      examinations: prev.examinations.map((ex) =>
        ex.id === examId ? { ...ex, ...updates } : ex
      ),
    }));
    showToast('Examination reference PDFs updated in Firestore');
  };

  const handleAddTeacher = (
    teacher: Omit<
      Teacher,
      'id' | 'institutionId' | 'papersEvaluated' | 'pagesEvaluated' | 'pendingReviews' | 'avgReviewMinutes' | 'lastActive'
    >
  ) => {
    if (!activeDataset) return;
    const created: Teacher = {
      ...teacher,
      id: `tch-${Date.now()}`,
      institutionId: activeDataset.institution.id,
      papersEvaluated: 0,
      pagesEvaluated: 0,
      pendingReviews: 0,
      avgReviewMinutes: 0,
      lastActive: 'Invited just now',
    };
    updateActiveDataset((prev) => ({ ...prev, teachers: [created, ...prev.teachers] }));
    showToast(`Invitation sent to ${created.name}`);
  };

  const handleToggleTeacherActive = (teacherId: string) => {
    updateActiveDataset((prev) => ({
      ...prev,
      teachers: prev.teachers.map((t) =>
        t.id === teacherId ? { ...t, active: !t.active } : t
      ),
    }));
  };

  const handleUpdateTeacherRole = (teacherId: string, role: Teacher['role']) => {
    updateActiveDataset((prev) => ({
      ...prev,
      teachers: prev.teachers.map((t) => (t.id === teacherId ? { ...t, role } : t)),
    }));
    showToast('Teacher role permissions updated');
  };

  const handleAddStudents = (students: Student[]) => {
    updateActiveDataset((prev) => ({
      ...prev,
      students: [...students, ...prev.students],
      classes: prev.classes.map((c) => {
        const addedInClass = students.filter((s) => s.classId === c.id).length;
        return addedInClass > 0 ? { ...c, studentCount: c.studentCount + addedInClass } : c;
      }),
    }));
    showToast(`Added ${students.length} student(s)`);
  };

  const handleAddClass = (cls: Omit<SchoolClass, 'id' | 'institutionId'>) => {
    updateActiveDataset((prev) => ({
      ...prev,
      classes: [
        { ...cls, id: `cls-${Date.now()}`, institutionId: prev.institution.id },
        ...prev.classes,
      ],
    }));
    showToast(`Class "${cls.name}" created`);
  };

  const handleAddBatch = (batch: Omit<Batch, 'id' | 'institutionId'>) => {
    updateActiveDataset((prev) => ({
      ...prev,
      batches: [
        { ...batch, id: `bat-${Date.now()}`, institutionId: prev.institution.id },
        ...prev.batches,
      ],
    }));
    showToast(`Batch "${batch.name}" created`);
  };

  const handleAddSubject = (subject: Omit<Subject, 'id' | 'institutionId'>) => {
    updateActiveDataset((prev) => ({
      ...prev,
      subjects: [
        { ...subject, id: `sub-${Date.now()}`, institutionId: prev.institution.id },
        ...prev.subjects,
      ],
    }));
    showToast(`Subject "${subject.name}" created`);
  };

  const handleAddQuestionPaper = (paper: Omit<QuestionPaper, 'id' | 'institutionId'>) => {
    updateActiveDataset((prev) => ({
      ...prev,
      questionPapers: [
        { ...paper, id: `qp-${Date.now()}`, institutionId: prev.institution.id },
        ...prev.questionPapers,
      ],
    }));
    showToast(`Question paper "${paper.title}" added`);
  };

  const handleAddQuestionToPaper = (paperId: string, question: Omit<QuestionItem, 'id'>) => {
    updateActiveDataset((prev) => ({
      ...prev,
      questionPapers: prev.questionPapers.map((p) =>
        p.id === paperId
          ? { ...p, questions: [...p.questions, { ...question, id: `q-${Date.now()}` }] }
          : p
      ),
    }));
    showToast(`Question ${question.number} added`);
  };

  const handleAddMarkingScheme = (scheme: Omit<MarkingScheme, 'id' | 'institutionId'>) => {
    updateActiveDataset((prev) => ({
      ...prev,
      markingSchemes: [
        { ...scheme, id: `ms-${Date.now()}`, institutionId: prev.institution.id },
        ...prev.markingSchemes,
      ],
    }));
    showToast(`Marking scheme "${scheme.title}" saved`);
  };

  const handleCreateRechargeIntent = async (pagesRequested: number, reason?: string) => {
    if (!activeDataset) return;
    const serverRes = await requestCreditsOnServer(
      activeDataset.institution.id,
      pagesRequested,
      reason
    );
    if (serverRes.ok && serverRes.dataset) {
      setDatasets((prev) => ({
        ...prev,
        [activeDataset.institution.id]: serverRes.dataset!,
      }));
      showToast(
        `Credit request (${pagesRequested.toLocaleString()} pages) sent to Platform Super Admin`
      );
      return;
    }

    const intent = billingService.createServerRechargeIntent(
      activeDataset.institution.id,
      pagesRequested,
      activeDataset.wallet.pricePerPageInr,
      activeDataset.wallet.pagesRemaining
    );
    updateActiveDataset((prev) => ({
      ...prev,
      creditTransactions: [
        {
          ...intent.pendingLedgerEntry,
          description: reason
            ? `${intent.pendingLedgerEntry.description} — ${reason}`
            : intent.pendingLedgerEntry.description,
        },
        ...prev.creditTransactions,
      ],
      payments: [
        {
          id: `pay-${Date.now()}`,
          institutionId: prev.institution.id,
          invoiceNumber: intent.intentId,
          date: new Date().toISOString().slice(0, 10),
          pagesPurchased: pagesRequested,
          amountInr: intent.subtotalInr,
          gstInr: intent.gstInr,
          totalInr: intent.totalInr,
          method: reason ? `Credit Request — ${reason}` : 'Credit Request awaiting Super Admin approval',
          status: 'PENDING_GATEWAY',
        },
        ...prev.payments,
      ],
    }));
    showToast(`Credit request ${intent.intentId} submitted (awaiting Super Admin approval)`);
  };

  const handleCreateApiKey = (name: string, scopes: string[]) => {
    const rand =
      Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
    const rawSecretOnce = `lkv_live_${rand}`;
    const record: ApiKeyRecord = {
      id: `key-${Date.now()}`,
      institutionId: activeDataset?.institution.id ?? '',
      name,
      prefix: `${rawSecretOnce.slice(0, 13)}…${rawSecretOnce.slice(-4)}`,
      createdAt: new Date().toISOString().slice(0, 10),
      lastUsed: 'Never',
      requests30d: 0,
      scopes,
      status: 'ACTIVE',
    };
    updateActiveDataset((prev) => ({ ...prev, apiKeys: [record, ...prev.apiKeys] }));
    return { record, rawSecretOnce };
  };

  const handleRevokeApiKey = (keyId: string) => {
    updateActiveDataset((prev) => ({
      ...prev,
      apiKeys: prev.apiKeys.map((k) => (k.id === keyId ? { ...k, status: 'REVOKED' } : k)),
    }));
    showToast('API key revoked');
  };

  const handleSaveInstitution = (updates: Partial<InstitutionProfile>) => {
    updateActiveDataset((prev) => ({
      ...prev,
      institution: { ...prev.institution, ...updates },
    }));
    showToast('Institution configuration updated');
  };

  const handleChangeRole = (role: UserRole) => {
    if (!isSuperAdminSession) return;
    setAuthenticatedUser((prev) => (prev ? { ...prev, role } : prev));
    showToast(`Active RBAC role view switched to ${role.replace(/_/g, ' ')}`);
  };

  // --- SUPER ADMIN PROVISIONING HANDLERS (EMAIL + PASSWORD + CREDENTIAL SHARING) ---
  const handleProvisionInstitution = async (
    input: ProvisionInstitutionInput
  ): Promise<{ ok: boolean; error?: string; credentials?: SharedCredentialPayload }> => {
    const res = provisionInstitutionAccount(datasets, input, user.role, user.email);
    if (!res.ok || !res.institutionId || !res.dataset || !res.account || !res.auditLog) {
      return { ok: false, error: res.error ?? 'Failed to provision institution.' };
    }

    const password = input.ownerPassword?.trim() || '';
    if (password.length < 6) {
      return { ok: false, error: 'Owner login password must be at least 6 characters.' };
    }

    // 1. Provision in Firebase Auth via secondary worker app (never signs out Super Admin)
    const fbRes = await provisionFirebaseAuthAccount(res.account.email, password);

    // 2. Register salted scrypt credentials on backend server
    const serverRes = await provisionAccountOnServer({
      id: res.account.id,
      institutionId: res.institutionId,
      name: res.account.name,
      email: res.account.email,
      password,
      role: res.account.role,
      title: res.account.title,
      features: res.account.features,
      authUid: fbRes.uid,
    });
    if (!serverRes.ok) {
      return { ok: false, error: serverRes.error ?? 'Failed to register login credentials.' };
    }

    // 3. Sync userDirectory entry to RTDB + Firestore if Firebase Auth UID was created
    if (fbRes.ok && fbRes.uid) {
      await syncUserDirectoryEntry({
        uid: fbRes.uid,
        email: res.account.email,
        name: res.account.name,
        role: res.account.role,
        institutionId: res.institutionId,
        title: res.account.title,
        status: 'ACTIVE',
        updatedAt: new Date().toISOString(),
      });
    }

    const enrichedAccount: ProvisionedAccount = {
      ...res.account,
      authUid: fbRes.uid,
      authSynced: fbRes.ok,
    };

    const nextDatasets = { ...datasets, [res.institutionId!]: res.dataset! };
    const nextAccounts = [enrichedAccount, ...provisionedAccounts];
    const nextLogs = [res.auditLog!, ...auditLogs];

    setDatasets(nextDatasets);
    setProvisionedAccounts(nextAccounts);
    setAuditLogs(nextLogs);
    setActiveInstitutionId((cur) => cur ?? res.institutionId!);
    setAuthenticatedUser((prev) =>
      prev
        ? {
            ...prev,
            institutionIds: prev.institutionIds.includes(res.institutionId!)
              ? prev.institutionIds
              : [...prev.institutionIds, res.institutionId!],
          }
        : prev
    );

    const immediatePayload = {
      datasets: nextDatasets,
      provisionedAccounts: nextAccounts,
      auditLogs: nextLogs,
      platformSettings,
      superAdminPaperChecks: standalonePaperChecks,
    };
    await savePlatformStateToServer(immediatePayload).catch(() => {});
    savePlatformStateToRtdb(immediatePayload).catch(() => {});

    showToast(
      `Provisioned ${res.dataset.institution.name} & login credentials for ${enrichedAccount.email}`
    );

    return {
      ok: true,
      credentials: {
        institutionName: res.dataset.institution.name,
        institutionCode: res.dataset.institution.code,
        accountName: enrichedAccount.name,
        role: enrichedAccount.role,
        email: enrichedAccount.email,
        password,
        firebaseSynced: fbRes.ok,
      },
    };
  };

  const handleProvisionCredits = (institutionId: string, input: ProvisionCreditsInput) => {
    const target = datasets[institutionId];
    if (!target) return { ok: false, error: 'Target institution not found.' };
    const res = provisionInstitutionCredits(target, input, user.role, user.email);
    if (!res.ok || !res.dataset || !res.auditLog) {
      return { ok: false, error: res.error ?? 'Failed to provision credits.' };
    }
    const nextDatasets = { ...datasets, [institutionId]: res.dataset! };
    const nextLogs = [res.auditLog!, ...auditLogs];
    setDatasets(nextDatasets);
    setAuditLogs(nextLogs);

    const immediatePayload = {
      datasets: nextDatasets,
      provisionedAccounts,
      auditLogs: nextLogs,
      platformSettings,
      superAdminPaperChecks: standalonePaperChecks,
    };
    savePlatformStateToServer(immediatePayload).catch(() => {});
    savePlatformStateToRtdb(immediatePayload).catch(() => {});

    showToast(
      `Updated ${target.institution.name} credits — balance now ${res.dataset.wallet.pagesRemaining.toLocaleString()} pages`
    );
    return { ok: true };
  };

  const handleSettlePendingOrder = (
    institutionId: string,
    paymentId: string,
    approve: boolean
  ) => {
    const target = datasets[institutionId];
    if (!target) return { ok: false, error: 'Target institution not found.' };
    const res = settlePendingRechargeOrder(target, paymentId, approve, user.role, user.email);
    if (!res.ok || !res.dataset || !res.auditLog) {
      showToast(res.error ?? 'Unable to settle recharge order.');
      return { ok: false, error: res.error };
    }
    const nextDatasets = { ...datasets, [institutionId]: res.dataset! };
    const nextLogs = [res.auditLog!, ...auditLogs];
    setDatasets(nextDatasets);
    setAuditLogs(nextLogs);

    const immediatePayload = {
      datasets: nextDatasets,
      provisionedAccounts,
      auditLogs: nextLogs,
      platformSettings,
      superAdminPaperChecks: standalonePaperChecks,
    };
    savePlatformStateToServer(immediatePayload).catch(() => {});
    savePlatformStateToRtdb(immediatePayload).catch(() => {});

    showToast(
      approve
        ? `Order approved — ${target.institution.name} balance is now ${res.dataset.wallet.pagesRemaining.toLocaleString()} pages`
        : `Pending credit request rejected for ${target.institution.name}`
    );
    return { ok: true };
  };

  const handleProvisionAccount = async (
    input: ProvisionAccountInput
  ): Promise<{ ok: boolean; error?: string; credentials?: SharedCredentialPayload }> => {
    const res = provisionUserAccountForInstitution(
      provisionedAccounts,
      datasets,
      input,
      user.role,
      user.email
    );
    if (!res.ok || !res.account || !res.auditLog) {
      return { ok: false, error: res.error ?? 'Unable to provision account.' };
    }

    const password = input.password?.trim() || '';
    if (password.length < 6) {
      return { ok: false, error: 'Login password must be at least 6 characters.' };
    }

    const fbRes = await provisionFirebaseAuthAccount(res.account.email, password);
    const serverRes = await provisionAccountOnServer({
      id: res.account.id,
      institutionId: res.account.institutionId,
      name: res.account.name,
      email: res.account.email,
      password,
      role: res.account.role,
      title: res.account.title,
      features: res.account.features,
      authUid: fbRes.uid,
    });
    if (!serverRes.ok) {
      return { ok: false, error: serverRes.error ?? 'Unable to register login credentials.' };
    }

    if (fbRes.ok && fbRes.uid) {
      await syncUserDirectoryEntry({
        uid: fbRes.uid,
        email: res.account.email,
        name: res.account.name,
        role: res.account.role,
        institutionId: res.account.institutionId,
        title: res.account.title,
        status: 'ACTIVE',
        updatedAt: new Date().toISOString(),
      });
    }

    const enrichedAccount: ProvisionedAccount = {
      ...res.account,
      authUid: fbRes.uid,
      authSynced: fbRes.ok,
    };
    const inst = datasets[res.account.institutionId]?.institution;
    const nextAccounts = [enrichedAccount, ...provisionedAccounts];
    const nextLogs = [res.auditLog!, ...auditLogs];

    setProvisionedAccounts(nextAccounts);
    setAuditLogs(nextLogs);

    const immediatePayload = {
      datasets,
      provisionedAccounts: nextAccounts,
      auditLogs: nextLogs,
      platformSettings,
      superAdminPaperChecks: standalonePaperChecks,
    };
    await savePlatformStateToServer(immediatePayload).catch(() => {});
    savePlatformStateToRtdb(immediatePayload).catch(() => {});

    showToast(
      `Provisioned ${enrichedAccount.role.replace(/_/g, ' ')} login for ${enrichedAccount.email}`
    );

    return {
      ok: true,
      credentials: {
        institutionName: inst?.name ?? res.account.institutionId,
        institutionCode: inst?.code ?? 'TENANT',
        accountName: enrichedAccount.name,
        role: enrichedAccount.role,
        email: enrichedAccount.email,
        password,
        firebaseSynced: fbRes.ok,
      },
    };
  };

  const handleResetAccountPassword = async (
    account: ProvisionedAccount,
    newPassword: string
  ): Promise<{ ok: boolean; error?: string; credentials?: SharedCredentialPayload }> => {
    if (!isSuperAdminRole(user.role)) {
      return { ok: false, error: 'Platform Super Admin permission required.' };
    }

    let authUid = account.authUid;
    let authSynced = Boolean(account.authSynced);
    if (!authSynced) {
      const fbRes = await provisionFirebaseAuthAccount(account.email, newPassword);
      if (fbRes.ok && fbRes.uid) {
        authUid = fbRes.uid;
        authSynced = true;
        await syncUserDirectoryEntry({
          uid: fbRes.uid,
          email: account.email,
          name: account.name,
          role: account.role,
          institutionId: account.institutionId,
          title: account.title,
          status: account.status,
          updatedAt: new Date().toISOString(),
        });
      }
    }

    const serverRes = await resetAccountPasswordOnServer({
      email: account.email,
      newPassword,
      accountMeta: {
        id: account.id,
        institutionId: account.institutionId,
        name: account.name,
        role: account.role,
        title: account.title,
        features: account.features,
      },
    });
    if (!serverRes.ok) {
      return { ok: false, error: serverRes.error };
    }

    if (authUid && authSynced && (!account.authUid || !account.authSynced)) {
      setProvisionedAccounts((prev) =>
        prev.map((a) => (a.id === account.id ? { ...a, authUid, authSynced: true } : a))
      );
    }

    const inst = datasets[account.institutionId]?.institution;
    showToast(`Updated login password for ${account.email}`);
    return {
      ok: true,
      credentials: {
        institutionName: inst?.name ?? account.institutionId,
        institutionCode: inst?.code ?? 'TENANT',
        accountName: account.name,
        role: account.role,
        email: account.email,
        password: newPassword,
        firebaseSynced: authSynced,
      },
    };
  };

  const handleUpdateAccountFeatures = async (
    account: ProvisionedAccount,
    features: InstitutionalFeature[]
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = updateProvisionedAccountFeatures(
      provisionedAccounts,
      datasets,
      account.id,
      features,
      user.role,
      user.email
    );
    if (!res.ok || !res.accounts || !res.updatedAccount || !res.auditLog) {
      return { ok: false, error: res.error ?? 'Unable to update features.' };
    }

    const serverRes = await updateAccountFeaturesOnServer(account.email, res.updatedAccount.features!);
    if (!serverRes.ok) {
      return { ok: false, error: serverRes.error };
    }

    const nextAccounts = res.accounts;
    const nextLogs = [res.auditLog, ...auditLogs];
    setProvisionedAccounts(nextAccounts);
    setAuditLogs(nextLogs);

    const immediatePayload = {
      datasets,
      provisionedAccounts: nextAccounts,
      auditLogs: nextLogs,
      platformSettings,
      superAdminPaperChecks: standalonePaperChecks,
    };
    savePlatformStateToServer(immediatePayload).catch(() => {});
    savePlatformStateToRtdb(immediatePayload).catch(() => {});

    showToast(`Updated enabled features for ${account.name}`);
    return { ok: true };
  };

  const handleToggleAccountStatus = (accountId: string) => {
    if (!isSuperAdminRole(user.role)) {
      showToast('Platform Super Admin permission required.');
      return;
    }
    const target = provisionedAccounts.find((a) => a.id === accountId);
    if (!target) return;
    const nextStatus = target.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';

    const nextAccounts = provisionedAccounts.map((a) =>
      a.id === accountId ? { ...a, status: nextStatus as ProvisionedAccount['status'] } : a
    );
    const instName = datasets[target.institutionId]?.institution.name ?? target.institutionId;
    const nextLogs = [
      {
        id: `sal-${Date.now()}`,
        timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
        actorEmail: user.email,
        actorRole: user.role,
        action: 'ACCOUNT_STATUS_CHANGED' as const,
        targetInstitutionId: target.institutionId,
        targetInstitutionName: instName,
        summary: `Changed account status for ${target.name} (${target.email}) to ${nextStatus}.`,
        reference: target.id.toUpperCase(),
      },
      ...auditLogs,
    ];
    setProvisionedAccounts(nextAccounts);
    setAuditLogs(nextLogs);

    updateAccountStatusOnServer(target.email, nextStatus).catch(() => {});
    const immediatePayload = {
      datasets,
      provisionedAccounts: nextAccounts,
      auditLogs: nextLogs,
      platformSettings,
      superAdminPaperChecks: standalonePaperChecks,
    };
    savePlatformStateToServer(immediatePayload).catch(() => {});
    savePlatformStateToRtdb(immediatePayload).catch(() => {});

    if (target.authUid) {
      syncUserDirectoryEntry({
        uid: target.authUid,
        email: target.email,
        name: target.name,
        role: target.role,
        institutionId: target.institutionId,
        title: target.title,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }

    showToast(`Account ${target.email} set to ${nextStatus}`);
  };

  const handleToggleInstitutionStatus = (
    institutionId: string,
    nextStatus: InstitutionAccountStatus
  ) => {
    const target = datasets[institutionId];
    if (!target) return;
    const res = updateInstitutionAccountStatus(target, nextStatus, user.role, user.email);
    if (!res.ok || !res.dataset || !res.auditLog) {
      showToast(res.error ?? 'Unable to update institution status.');
      return;
    }
    setDatasets((prev) => ({ ...prev, [institutionId]: res.dataset! }));
    setAuditLogs((prev) => [res.auditLog!, ...prev]);
    showToast(`${target.institution.name} status updated to ${nextStatus}`);
  };

  const handleUpdatePlatformSettings = (next: PlatformSettings) => {
    if (!isSuperAdminRole(user.role)) return;
    setPlatformSettings(next);
    setAuditLogs((prev) => [
      {
        id: `sal-${Date.now()}`,
        timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
        actorEmail: user.email,
        actorRole: user.role,
        action: 'PRICING_UPDATED',
        targetInstitutionId: 'platform',
        targetInstitutionName: 'Lakverse.ai Platform',
        summary: `Updated defaults: ₹${next.defaultPricePerPageInr.toFixed(2)}/page, ${next.defaultOnboardingGrantPages.toLocaleString()} grant pages, ${next.lowCreditWarningThreshold.toLocaleString()} alert threshold.`,
        reference: 'PLATFORM-DEFAULTS',
      },
      ...prev,
    ]);
    showToast('Platform default pricing and quotas saved');
  };

  const subBreadcrumb =
    activeRoute === 'evaluations' && selectedEvaluationId
      ? `Review ${selectedEvaluationId.toUpperCase()}`
      : activeRoute === 'examinations' && selectedExamId && activeDataset
      ? activeDataset.examinations.find((e) => e.id === selectedExamId)?.name
      : undefined;

  const canCreateExams = hasAccountFeature(user.role, 'create_examinations', user.features);
  const canEvaluatePapers = hasAccountFeature(user.role, 'evaluate_papers', user.features);
  const canRequestCredits = hasAccountFeature(user.role, 'request_credits', user.features);
  const canManageAcademics = hasAccountFeature(user.role, 'manage_academics', user.features);

  return (
    <div className="min-h-screen bg-[#F6F9FB] text-[#172033] flex">
      {/* Persistent Collapsible Left Sidebar */}
      <AppSidebar
        activeRoute={activeRoute}
        onNavigate={(route) => handleNavigate(route)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        institutions={visibleInstitutions}
        activeInstitution={activeDataset?.institution ?? null}
        onSwitchInstitution={handleSwitchInstitution}
        pendingReviewCount={pendingReviewBadgeCount}
        pendingCreditOrderCount={pendingCreditOrderCount}
        userRole={user.role}
        userFeatures={user.features}
        onLogout={() => setLogoutConfirmOpen(true)}
      />

      {/* Right Main Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <AppHeader
          activeRoute={activeRoute}
          subBreadcrumb={subBreadcrumb}
          dataset={activeDataset}
          institutions={visibleInstitutions}
          user={user}
          attentionItems={attentionItems}
          canPreviewRoles={isSuperAdminSession}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={(route) => handleNavigate(route)}
          onSwitchInstitution={handleSwitchInstitution}
          onChangeRole={handleChangeRole}
          onOpenEvaluation={(evalId) => {
            setActiveRoute('evaluations');
            setSelectedEvaluationId(evalId);
          }}
          onOpenExamination={(examId) => {
            setActiveRoute('examinations');
            setSelectedExamId(examId);
          }}
          onLogout={() => setLogoutConfirmOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1600px] w-full mx-auto">
          {activeRoute === 'super-admin' ? (
            <SuperAdminPage
              user={user}
              datasets={datasets}
              provisionedAccounts={provisionedAccounts}
              auditLogs={auditLogs}
              platformSettings={platformSettings}
              standalonePaperChecks={standalonePaperChecks}
              activeInstitutionId={activeDataset?.institution.id ?? null}
              onProvisionInstitution={handleProvisionInstitution}
              onProvisionCredits={handleProvisionCredits}
              onSettlePendingOrder={handleSettlePendingOrder}
              onProvisionAccount={handleProvisionAccount}
              onToggleAccountStatus={handleToggleAccountStatus}
              onResetAccountPassword={handleResetAccountPassword}
              onUpdateAccountFeatures={handleUpdateAccountFeatures}
              onToggleInstitutionStatus={handleToggleInstitutionStatus}
              onUpdatePlatformSettings={handleUpdatePlatformSettings}
              onOpenTenantDashboard={handleSwitchInstitution}
              onStandalonePaperCheckCreated={handleStandalonePaperCheckCreated}
              onTenantPaperCheckCreated={(instId, ev, pages, synced) =>
                recordTenantEvaluation(instId, ev, pages, synced, false)
              }
              onOpenTenantEvaluation={(instId, evalId) => {
                setActiveInstitutionId(instId);
                setActiveRoute('evaluations');
                setSelectedEvaluationId(evalId);
              }}
            />
          ) : hydratingWorkspace && !activeDataset ? (
            <SectionCard>
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-[#788391]">
                <div className="w-6 h-6 rounded-full border-2 border-[#E7EDF1] border-t-[#20AFBC] animate-spin" />
                <span>Loading your institution workspace...</span>
              </div>
            </SectionCard>
          ) : !activeDataset ? (
            <SectionCard>
              <EmptyState
                title={
                  user.role === 'SUPER_ADMIN'
                    ? 'No institution provisioned yet'
                    : 'No institution assigned to this account'
                }
                description={
                  user.role === 'SUPER_ADMIN'
                    ? 'Provision your first institution account and allocate opening prepaid page credits in the Super Admin Console to unlock institutional modules.'
                    : 'Your account is not linked to an active institution workspace yet. Please contact your Platform Super Admin to assign an institution.'
                }
                icon={<Building2 className="w-5 h-5" />}
                action={
                  user.role === 'SUPER_ADMIN' ? (
                    <button
                      type="button"
                      onClick={() => handleNavigate('super-admin')}
                      className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Open Super Admin Console</span>
                    </button>
                  ) : undefined
                }
              />
            </SectionCard>
          ) : (
            <>
              {activeRoute === 'overview' && (
                <OverviewPage
                  dataset={activeDataset}
                  attentionItems={attentionItems}
                  canCreateExams={canCreateExams}
                  canEvaluatePapers={canEvaluatePapers}
                  canRequestCredits={canRequestCredits}
                  canManageAcademics={canManageAcademics}
                  onNavigate={handleNavigate}
                  onOpenNewExamModal={() => setNewExamModalOpen(true)}
                  onOpenUploadEvaluationModal={() => handleOpenUploadPdfModal()}
                  onOpenInviteTeacherModal={() => handleNavigate('teachers')}
                  onOpenExamination={(examId) => {
                    setActiveRoute('examinations');
                    setSelectedExamId(examId);
                  }}
                  onStartQuickReview={() => {
                    const firstPending = activeDataset.evaluations.find(
                      (e) => e.status === 'REVIEW_REQUIRED'
                    );
                    setActiveRoute('evaluations');
                    if (firstPending) {
                      setSelectedEvaluationId(firstPending.id);
                    } else {
                      setRouteFilter('REVIEW_REQUIRED');
                    }
                  }}
                />
              )}

              {activeRoute === 'evaluations' && (
                <EvaluationsPage
                  dataset={activeDataset}
                  initialFilter={routeFilter}
                  selectedEvaluationId={selectedEvaluationId}
                  onSelectEvaluation={setSelectedEvaluationId}
                  onSaveQuestionReview={handleSaveQuestionReview}
                  onApproveEntireSheet={handleApproveEntireSheet}
                  onPublishSheet={handlePublishSheet}
                  onRetryFailedEvaluation={handleRetryFailedEvaluation}
                  onOpenUploadModal={() => handleOpenUploadPdfModal()}
                  onUpdateEvaluatedPdf={handleUpdateEvaluatedPdf}
                />
              )}

              {activeRoute === 'ask-ai' && <AskAiPage dataset={activeDataset} />}

              {activeRoute === 'analytics' && <AnalyticsPage dataset={activeDataset} />}

              {activeRoute === 'teachers' && (
                <TeachersPage
                  dataset={activeDataset}
                  onAddTeacher={handleAddTeacher}
                  onToggleTeacherActive={handleToggleTeacherActive}
                  onUpdateTeacherRole={handleUpdateTeacherRole}
                />
              )}

              {activeRoute === 'students' && (
                <StudentsPage
                  dataset={activeDataset}
                  initialFilter={routeFilter}
                  onAddStudents={handleAddStudents}
                />
              )}

              {activeRoute === 'classes' && (
                <ClassesPage dataset={activeDataset} onAddClass={handleAddClass} />
              )}

              {activeRoute === 'batches' && (
                <BatchesPage dataset={activeDataset} onAddBatch={handleAddBatch} />
              )}

              {activeRoute === 'subjects' && (
                <SubjectsPage dataset={activeDataset} onAddSubject={handleAddSubject} />
              )}

              {activeRoute === 'examinations' && (
                <ExaminationsPage
                  dataset={activeDataset}
                  selectedExamId={selectedExamId}
                  onSelectExam={setSelectedExamId}
                  onOpenNewExamModal={() => setNewExamModalOpen(true)}
                  onOpenEvaluation={(evalId) => {
                    setActiveRoute('evaluations');
                    setSelectedEvaluationId(evalId);
                  }}
                  onUploadSheetForExam={(examId) => handleOpenUploadPdfModal(examId)}
                  onUpdateExaminationPdfs={handleUpdateExaminationPdfs}
                />
              )}

              {activeRoute === 'question-papers' && (
                <QuestionPapersPage
                  dataset={activeDataset}
                  onAddQuestionPaper={handleAddQuestionPaper}
                  onAddQuestionToPaper={handleAddQuestionToPaper}
                />
              )}

              {activeRoute === 'marking-schemes' && (
                <MarkingSchemesPage
                  dataset={activeDataset}
                  onAddMarkingScheme={handleAddMarkingScheme}
                />
              )}

              {activeRoute === 'billing' && (
                <BillingPage
                  dataset={activeDataset}
                  userRole={user.role}
                  onCreateRechargeIntent={handleCreateRechargeIntent}
                  onOpenSuperAdmin={() => handleNavigate('super-admin')}
                />
              )}

              {activeRoute === 'api-access' && (
                <ApiAccessPage
                  dataset={activeDataset}
                  onCreateApiKey={handleCreateApiKey}
                  onRevokeApiKey={handleRevokeApiKey}
                />
              )}

              {activeRoute === 'customisation' && (
                <CustomisationPage
                  institution={activeDataset.institution}
                  onSaveInstitution={handleSaveInstitution}
                />
              )}

              {activeRoute === 'teacher-dashboard' && (
                <TeacherDashboardPage
                  dataset={activeDataset}
                  onOpenEvaluation={(evalId) => {
                    setActiveRoute('evaluations');
                    setSelectedEvaluationId(evalId);
                  }}
                />
              )}

              {activeRoute === 'settings' && (
                <SettingsPage
                  user={user}
                  institution={activeDataset.institution}
                  onChangeRole={handleChangeRole}
                  canPreviewRoles={isSuperAdminSession}
                />
              )}

              {activeRoute === 'help' && (
                <HelpSupportPage institution={activeDataset.institution} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Global Create Examination & Upload PDF Modals */}
      {activeDataset && (
        <>
          <CreateExaminationModal
            open={newExamModalOpen}
            dataset={activeDataset}
            onClose={() => setNewExamModalOpen(false)}
            onCreate={handleCreateExamination}
          />
          <UploadPdfEvaluationModal
            open={uploadPdfModalOpen}
            dataset={activeDataset}
            initialExamId={uploadPdfExamId}
            onClose={() => setUploadPdfModalOpen(false)}
            onEvaluationCreated={handlePdfEvaluationCreated}
          />
        </>
      )}

      {/* Logout Confirmation */}
      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Logout of Lakverse.ai"
        description={`Sign out of ${user.email}? Your session token will be cleared safely.`}
        confirmLabel="Logout"
        tone="danger"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={handleSignOut}
      />

      {/* Restrained Feedback Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-[#151B2B] text-white px-4 py-2.5 rounded-md shadow-lg border border-white/10 flex items-center gap-2.5 text-xs"
        >
          <CheckCircle2 className="w-4 h-4 text-[#20AFBC] shrink-0" />
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-white/70 hover:text-white ml-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
