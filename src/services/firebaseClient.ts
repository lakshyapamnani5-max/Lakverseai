import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { PDFDocument } from 'pdf-lib';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import { getDatabase, get, onValue, ref, set, type Database } from 'firebase/database';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  orderBy,
  query,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import type {
  AnswerSheetEvaluation,
  InstitutionDataset,
  PlatformSettings,
  ProvisionedAccount,
  SuperAdminAuditLog,
  UserRole,
} from '../types/domain';

// User-configured Firebase project (lakverse-17ae0)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDG7h_4D1TO_YlJ1TQoLHu2mDBgvWve_WA',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'lakverse-17ae0.firebaseapp.com',
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    'https://lakverse-17ae0-default-rtdb.firebaseio.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'lakverse-17ae0',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'lakverse-17ae0.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '537036189616',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID || '1:537036189616:web:f64fba58993753eebb7075',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-X4NCCLDFEG',
};

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let rtdbInstance: Database | null = null;
let firestoreInstance: Firestore | null = null;
let analyticsInitStarted = false;

export function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    const existingDefault = getApps().find((a) => a.name === '[DEFAULT]');
    appInstance = existingDefault ? getApp() : initializeApp(firebaseConfig);
  }
  if (!analyticsInitStarted && typeof window !== 'undefined') {
    analyticsInitStarted = true;
    isAnalyticsSupported()
      .then((supported) => {
        if (supported && appInstance) {
          getAnalytics(appInstance);
        }
      })
      .catch(() => {
        // Ignore analytics init errors in restricted iframes or ad-blocked browsers
      });
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    authInstance = getAuth(getFirebaseApp());
  }
  return authInstance;
}

function getSecondaryProvisioningAuth(): Auth {
  const existing = getApps().find((a) => a.name === 'lakverse-provisioning-worker');
  const secondaryApp = existing ?? initializeApp(firebaseConfig, 'lakverse-provisioning-worker');
  return getAuth(secondaryApp);
}

export function getRealtimeDb(): Database {
  if (!rtdbInstance) {
    rtdbInstance = getDatabase(getFirebaseApp());
  }
  return rtdbInstance;
}

export function getFirestoreDb(): Firestore {
  if (!firestoreInstance) {
    firestoreInstance = getFirestore(getFirebaseApp());
  }
  return firestoreInstance;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/* ============================================================================
 * FIREBASE AUTHENTICATION HELPERS (Email/Password + Secondary Provisioning)
 * ========================================================================== */

export async function signInWithGooglePopup(): Promise<{
  ok: boolean;
  uid?: string;
  email?: string;
  displayName?: string;
  idToken?: string;
  error?: string;
}> {
  try {
    const auth = getFirebaseAuth();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    const idToken = await cred.user.getIdToken();
    return {
      ok: true,
      uid: cred.user.uid,
      email: cred.user.email || undefined,
      displayName: cred.user.displayName || undefined,
      idToken,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Google Sign-In failed',
    };
  }
}

export async function signInFirebaseEmailPassword(
  email: string,
  password: string
): Promise<{ ok: boolean; uid?: string; idToken?: string; error?: string }> {
  try {
    const auth = getFirebaseAuth();
    const cred = await withTimeout(
      signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password),
      5000,
      'Firebase Auth sign-in'
    );
    const idToken = await cred.user.getIdToken();
    return { ok: true, uid: cred.user.uid, idToken };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Firebase Auth sign-in unavailable';
    return { ok: false, error: msg };
  }
}

export async function ensureSuperAdminFirebaseAccount(
  email: string,
  password: string
): Promise<{ ok: boolean; uid?: string; idToken?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  try {
    const auth = getFirebaseAuth();
    const cred = await withTimeout(
      createUserWithEmailAndPassword(auth, normalized, password),
      5000,
      'Firebase Auth Super Admin create'
    );
    const idToken = await cred.user.getIdToken();
    return { ok: true, uid: cred.user.uid, idToken };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/email-already-in-use') {
      return signInFirebaseEmailPassword(normalized, password);
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Firebase Auth setup unavailable',
    };
  }
}

/**
 * Provisions a new Firebase Auth Email/Password user using a secondary Firebase App instance
 * so the active Super Admin session is never signed out.
 */
export async function provisionFirebaseAuthAccount(
  email: string,
  password: string
): Promise<{ ok: boolean; uid?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  const secondaryAuth = getSecondaryProvisioningAuth();
  try {
    const cred = await withTimeout(
      createUserWithEmailAndPassword(secondaryAuth, normalized, password),
      5500,
      'Firebase Auth account provision'
    );
    const uid = cred.user.uid;
    await signOut(secondaryAuth).catch(() => {});
    return { ok: true, uid };
  } catch (err) {
    await signOut(secondaryAuth).catch(() => {});
    const msg = err instanceof Error ? err.message : 'Firebase Auth provisioning skipped';
    return { ok: false, error: msg };
  }
}

export async function signOutFirebaseClient(): Promise<void> {
  try {
    await signOut(getFirebaseAuth());
  } catch {
    // Ignore if Firebase Auth was not signed in
  }
}

export interface UserDirectoryEntry {
  uid: string;
  email: string;
  name: string;
  role: Exclude<UserRole, 'SUPER_ADMIN'>;
  institutionId: string;
  title: string;
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
  updatedAt: string;
}

/**
 * Syncs a user's tenant mapping into BOTH Realtime DB (`lakverse/userDirectory/{uid}`)
 * and Cloud Firestore (`userDirectory/{uid}`) so production security rules enforce
 * strict tenant isolation.
 */
export async function syncUserDirectoryEntry(
  entry: UserDirectoryEntry
): Promise<{ rtdbSynced: boolean; firestoreSynced: boolean }> {
  const cleaned = stripUndefinedDeep(entry);
  let rtdbSynced = false;
  let firestoreSynced = false;

  try {
    const db = getRealtimeDb();
    await withTimeout(
      set(ref(db, `lakverse/userDirectory/${entry.uid}`), cleaned),
      4000,
      'RTDB userDirectory sync'
    );
    rtdbSynced = true;
  } catch {
    rtdbSynced = false;
  }

  try {
    const fsDb = getFirestoreDb();
    await withTimeout(
      setDoc(doc(fsDb, 'userDirectory', entry.uid), cleaned),
      4000,
      'Firestore userDirectory sync'
    );
    firestoreSynced = true;
  } catch {
    firestoreSynced = false;
  }

  return { rtdbSynced, firestoreSynced };
}

export async function loadUserDirectoryEntryFromRtdb(
  uid: string
): Promise<UserDirectoryEntry | null> {
  try {
    const db = getRealtimeDb();
    const snap = await withTimeout(
      get(ref(db, `lakverse/userDirectory/${uid}`)),
      4000,
      'RTDB userDirectory read'
    );
    if (!snap.exists()) return null;
    return snap.val() as UserDirectoryEntry;
  } catch {
    return null;
  }
}

/* ============================================================================
 * REALTIME DATABASE PLATFORM & TENANT PERSISTENCE
 * ========================================================================== */

export interface PersistedPlatformPayload {
  datasets: Record<string, InstitutionDataset>;
  provisionedAccounts: ProvisionedAccount[];
  auditLogs: SuperAdminAuditLog[];
  platformSettings: PlatformSettings;
  superAdminPaperChecks?: AnswerSheetEvaluation[];
  updatedAt?: string;
}

/**
 * Recursively strips `undefined` values because Firebase RTDB and Firestore reject them.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function normalizeEvaluation(ev: AnswerSheetEvaluation): AnswerSheetEvaluation {
  return {
    ...ev,
    pages: Array.isArray(ev.pages) ? ev.pages : [],
    questionEvaluations: Array.isArray(ev.questionEvaluations)
      ? ev.questionEvaluations.map((q) => ({
          ...q,
          criteria: Array.isArray(q.criteria) ? q.criteria : [],
        }))
      : [],
  };
}

/**
 * Firebase RTDB converts empty arrays to omitted keys; normalize arrays on read.
 */
export function normalizeDataset(raw: Partial<InstitutionDataset>): InstitutionDataset {
  return {
    institution: raw.institution!,
    teachers: Array.isArray(raw.teachers) ? raw.teachers : [],
    students: Array.isArray(raw.students) ? raw.students : [],
    classes: Array.isArray(raw.classes) ? raw.classes : [],
    batches: Array.isArray(raw.batches) ? raw.batches : [],
    subjects: Array.isArray(raw.subjects) ? raw.subjects : [],
    questionPapers: Array.isArray(raw.questionPapers) ? raw.questionPapers : [],
    markingSchemes: Array.isArray(raw.markingSchemes) ? raw.markingSchemes : [],
    examinations: Array.isArray(raw.examinations) ? raw.examinations : [],
    evaluations: Array.isArray(raw.evaluations) ? raw.evaluations.map(normalizeEvaluation) : [],
    activity7d: Array.isArray(raw.activity7d) ? raw.activity7d : [],
    activity30d: Array.isArray(raw.activity30d) ? raw.activity30d : [],
    activity90d: Array.isArray(raw.activity90d) ? raw.activity90d : [],
    wallet: {
      ...(raw.wallet ?? {
        institutionId: raw.institution?.id ?? '',
        pagesPurchased: 0,
        pagesConsumed: 0,
        pagesReserved: 0,
        pagesRemaining: 0,
        currentMonthUsage: 0,
        pricePerPageInr: 4,
        chargedPageIds: [],
      }),
      chargedPageIds: Array.isArray(raw.wallet?.chargedPageIds) ? raw.wallet!.chargedPageIds : [],
    },
    creditTransactions: Array.isArray(raw.creditTransactions) ? raw.creditTransactions : [],
    payments: Array.isArray(raw.payments) ? raw.payments : [],
    apiKeys: Array.isArray(raw.apiKeys) ? raw.apiKeys : [],
  };
}

function normalizePlatformPayload(
  raw: Partial<PersistedPlatformPayload>
): PersistedPlatformPayload {
  const datasets: Record<string, InstitutionDataset> = {};
  if (raw.datasets && typeof raw.datasets === 'object') {
    for (const [id, ds] of Object.entries(raw.datasets)) {
      if (ds && ds.institution) {
        datasets[id] = normalizeDataset(ds);
      }
    }
  }
  return {
    datasets,
    provisionedAccounts: Array.isArray(raw.provisionedAccounts) ? raw.provisionedAccounts : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    platformSettings: raw.platformSettings ?? {
      defaultPricePerPageInr: 4,
      defaultOnboardingGrantPages: 1000,
      lowCreditWarningThreshold: 1500,
    },
    superAdminPaperChecks: Array.isArray(raw.superAdminPaperChecks)
      ? raw.superAdminPaperChecks.map(normalizeEvaluation)
      : [],
    updatedAt: raw.updatedAt,
  };
}

const RTDB_ROOT_PATH = 'lakverse/platformState';

export async function loadPlatformStateFromRtdb(): Promise<{
  ok: boolean;
  data?: PersistedPlatformPayload;
  error?: string;
}> {
  try {
    const db = getRealtimeDb();
    const snapshot = await withTimeout(get(ref(db, RTDB_ROOT_PATH)), 4500, 'RTDB load');
    if (!snapshot.exists()) {
      return { ok: true, data: undefined };
    }
    return {
      ok: true,
      data: normalizePlatformPayload(snapshot.val() as Partial<PersistedPlatformPayload>),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to read Realtime Database';
    return { ok: false, error: msg };
  }
}

export async function savePlatformStateToRtdb(
  payload: PersistedPlatformPayload
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!getFirebaseAuth().currentUser) {
      return { ok: false, error: 'Firebase Auth session not active' };
    }
    const db = getRealtimeDb();
    const cleaned = stripUndefinedDeep({
      ...payload,
      updatedAt: new Date().toISOString(),
    });
    await set(ref(db, RTDB_ROOT_PATH), cleaned);
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to write Realtime Database';
    return { ok: false, error: msg };
  }
}

export async function loadInstitutionDatasetFromRtdb(
  institutionId: string
): Promise<{ ok: boolean; data?: InstitutionDataset; error?: string }> {
  try {
    const db = getRealtimeDb();
    const snapshot = await withTimeout(
      get(ref(db, `${RTDB_ROOT_PATH}/datasets/${institutionId}`)),
      4500,
      'RTDB tenant load'
    );
    if (!snapshot.exists()) return { ok: true, data: undefined };
    const raw = snapshot.val() as Partial<InstitutionDataset>;
    if (!raw || !raw.institution) return { ok: true, data: undefined };
    return { ok: true, data: normalizeDataset(raw) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to read tenant dataset',
    };
  }
}

export async function saveInstitutionDatasetToRtdb(
  institutionId: string,
  dataset: InstitutionDataset
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!getFirebaseAuth().currentUser) {
      return { ok: false, error: 'Firebase Auth session not active' };
    }
    const db = getRealtimeDb();
    await set(ref(db, `${RTDB_ROOT_PATH}/datasets/${institutionId}`), stripUndefinedDeep(dataset));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to write tenant dataset',
    };
  }
}

export function subscribePlatformStateFromRtdb(
  onUpdate: (data: PersistedPlatformPayload) => void,
  onError?: (err: string) => void
): () => void {
  try {
    const db = getRealtimeDb();
    return onValue(
      ref(db, RTDB_ROOT_PATH),
      (snapshot) => {
        if (snapshot.exists()) {
          onUpdate(normalizePlatformPayload(snapshot.val() as Partial<PersistedPlatformPayload>));
        }
      },
      (err) => {
        onError?.(err.message);
      }
    );
  } catch (err) {
    onError?.(err instanceof Error ? err.message : 'RTDB subscription failed');
    return () => {};
  }
}

/* ============================================================================
 * FIRESTORE PDF UPLOAD & DOCUMENT STORAGE (Chunked for >1 MiB PDFs)
 * ========================================================================== */

const PDF_CHUNK_SIZE = 450_000; // Base64 chars (~337 KB raw) safely below Firestore's 1 MiB doc cap
const memoryPdfCache = new Map<string, string>(); // docId -> base64 PDF

const IDB_NAME = 'lakverse_pdf_cache_v1';
const IDB_STORE = 'pdfs';

function openPdfIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function savePdfToLocalCache(docId: string, base64: string): Promise<void> {
  memoryPdfCache.set(docId, base64);
  const db = await openPdfIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(base64, docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function readPdfFromLocalCache(docId: string): Promise<string | null> {
  const inMem = memoryPdfCache.get(docId);
  if (inMem) return inMem;
  const db = await openPdfIdb();
  if (!db) return null;
  return new Promise<string | null>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(docId);
      req.onsuccess = () => {
        const val = typeof req.result === 'string' ? req.result : null;
        if (val) memoryPdfCache.set(docId, val);
        resolve(val);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export type PdfDocumentKind =
  | 'original'
  | 'evaluated_with_report'
  | 'question_sheet'
  | 'answer_key';

export interface PdfFirestoreMeta {
  docId: string;
  institutionId: string;
  evaluationId: string;
  kind: PdfDocumentKind;
  fileName: string;
  mimeType: 'application/pdf';
  byteLength: number;
  pageCount: number;
  chunkCount: number;
  uploadedAt: string;
  studentName?: string;
  examTitle?: string;
}

export interface UploadPdfFirestoreResult {
  docId: string;
  firestoreSynced: boolean;
  error?: string;
}

/**
 * Splits a base64 PDF string into Firestore-safe chunks and persists metadata + chunks
 * in `pdfDocuments/{docId}` and `pdfDocuments/{docId}/chunks/{idx}`.
 * Also caches locally in IndexedDB for instant rendering & offline resilience.
 */
async function compressPdfBase64(pdfBase64: string): Promise<string> {
  try {
    const clean = pdfBase64.includes(',') ? pdfBase64.slice(pdfBase64.indexOf(',') + 1) : pdfBase64;
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const compressedBytes = await pdfDoc.save({
      useObjectStreams: true,
      addDefaultPage: false,
      updateFieldAppearances: false,
    });
    if (compressedBytes.byteLength >= bytes.byteLength) {
      return clean;
    }
    let out = '';
    const chunk = 0x8000;
    for (let i = 0; i < compressedBytes.length; i += chunk) {
      out += String.fromCharCode(...compressedBytes.subarray(i, i + chunk));
    }
    return btoa(out);
  } catch {
    return pdfBase64;
  }
}

export async function uploadPdfToFirestore(params: {
  docId?: string;
  institutionId: string;
  evaluationId: string;
  kind: PdfDocumentKind;
  fileName: string;
  pdfBase64: string;
  pageCount: number;
  studentName?: string;
  examTitle?: string;
}): Promise<UploadPdfFirestoreResult> {
  const prefix =
    params.kind === 'evaluated_with_report'
      ? 'rep'
      : params.kind === 'question_sheet'
      ? 'qp'
      : params.kind === 'answer_key'
      ? 'key'
      : 'orig';
  const docId =
    params.docId ??
    `pdf-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const compressedBase64 = await compressPdfBase64(params.pdfBase64);
  await savePdfToLocalCache(docId, compressedBase64);

  const chunks: string[] = [];
  for (let i = 0; i < compressedBase64.length; i += PDF_CHUNK_SIZE) {
    chunks.push(compressedBase64.slice(i, i + PDF_CHUNK_SIZE));
  }

  const approxBytes = Math.floor((compressedBase64.length * 3) / 4);
  const meta: PdfFirestoreMeta = stripUndefinedDeep({
    docId,
    institutionId: params.institutionId,
    evaluationId: params.evaluationId,
    kind: params.kind,
    fileName: params.fileName,
    mimeType: 'application/pdf',
    byteLength: approxBytes,
    pageCount: params.pageCount,
    chunkCount: chunks.length,
    uploadedAt: new Date().toISOString(),
    studentName: params.studentName,
    examTitle: params.examTitle,
  });

  try {
    const db = getFirestoreDb();
    await withTimeout(setDoc(doc(db, 'pdfDocuments', docId), meta), 4500, 'Firestore metadata write');
    for (let idx = 0; idx < chunks.length; idx++) {
      await withTimeout(
        setDoc(doc(db, 'pdfDocuments', docId, 'chunks', String(idx).padStart(4, '0')), {
          index: idx,
          data: chunks[idx],
        }),
        4500,
        `Firestore chunk ${idx} write`
      );
    }
    return { docId, firestoreSynced: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Firestore write failed';
    return { docId, firestoreSynced: false, error: msg };
  }
}

export async function downloadPdfFromFirestore(docId: string): Promise<{
  ok: boolean;
  pdfBase64?: string;
  fileName?: string;
  error?: string;
}> {
  if (!docId) return { ok: false, error: 'Missing PDF document ID.' };

  const cached = await readPdfFromLocalCache(docId);
  if (cached) {
    return { ok: true, pdfBase64: cached };
  }

  try {
    const db = getFirestoreDb();
    const metaSnap = await getDoc(doc(db, 'pdfDocuments', docId));
    if (!metaSnap.exists()) {
      return { ok: false, error: 'PDF document not found in Firestore.' };
    }
    const meta = metaSnap.data() as PdfFirestoreMeta;
    const chunksQuery = query(
      collection(db, 'pdfDocuments', docId, 'chunks'),
      orderBy('index', 'asc')
    );
    const chunksSnap = await getDocs(chunksQuery);
    const parts: string[] = [];
    chunksSnap.forEach((snap) => {
      const row = snap.data() as { data?: string };
      if (row.data) parts.push(row.data);
    });
    const combined = parts.join('');
    if (!combined) {
      return { ok: false, error: 'PDF chunks were empty in Firestore.' };
    }
    await savePdfToLocalCache(docId, combined);
    return { ok: true, pdfBase64: combined, fileName: meta.fileName };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load PDF from Firestore.',
    };
  }
}

export async function saveEvaluationRecordToFirestore(
  evaluation: AnswerSheetEvaluation
): Promise<{ ok: boolean; error?: string }> {
  try {
    const db = getFirestoreDb();
    await withTimeout(
      setDoc(
        doc(db, 'evaluations', evaluation.id),
        stripUndefinedDeep({
          ...evaluation,
          syncedAt: new Date().toISOString(),
        })
      ),
      4000,
      'Firestore evaluation write'
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save evaluation in Firestore',
    };
  }
}

export async function listInstitutionPdfsFromFirestore(
  institutionId: string
): Promise<PdfFirestoreMeta[]> {
  try {
    const db = getFirestoreDb();
    const q = query(
      collection(db, 'pdfDocuments'),
      where('institutionId', '==', institutionId)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PdfFirestoreMeta);
  } catch {
    return [];
  }
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
