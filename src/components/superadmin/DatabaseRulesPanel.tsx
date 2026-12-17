import React, { useState } from 'react';
import { Check, Copy, Database, ShieldCheck } from 'lucide-react';
import { SectionCard } from '../ui/SharedUI';

export const REALTIME_DB_RULES_TEXT = `{
  "rules": {
    ".read": false,
    ".write": false,
    "lakverse": {
      "userDirectory": {
        ".read": "auth != null && auth.token.email == 'admin@lakverse.ai'",
        ".write": "auth != null && auth.token.email == 'admin@lakverse.ai'",
        "$uid": {
          ".read": "auth != null && (auth.uid == $uid || auth.token.email == 'admin@lakverse.ai')",
          ".write": "auth != null && auth.token.email == 'admin@lakverse.ai'",
          ".validate": "newData.hasChildren(['email', 'role', 'institutionId', 'status'])"
        }
      },
      "platformState": {
        ".read": "auth != null && auth.token.email == 'admin@lakverse.ai'",
        ".write": "auth != null && auth.token.email == 'admin@lakverse.ai'",
        "platformSettings": {
          ".read": "auth != null"
        },
        "datasets": {
          "$institutionId": {
            ".read": "auth != null && (auth.token.email == 'admin@lakverse.ai' || (root.child('lakverse/userDirectory/' + auth.uid + '/institutionId').val() == $institutionId && root.child('lakverse/userDirectory/' + auth.uid + '/status').val() == 'ACTIVE'))",
            ".write": "auth != null && (auth.token.email == 'admin@lakverse.ai' || (root.child('lakverse/userDirectory/' + auth.uid + '/institutionId').val() == $institutionId && root.child('lakverse/userDirectory/' + auth.uid + '/status').val() == 'ACTIVE'))"
          }
        },
        "provisionedAccounts": {
          ".read": "auth != null && auth.token.email == 'admin@lakverse.ai'",
          ".write": "auth != null && auth.token.email == 'admin@lakverse.ai'"
        },
        "auditLogs": {
          ".read": "auth != null && auth.token.email == 'admin@lakverse.ai'",
          ".write": "auth != null && auth.token.email == 'admin@lakverse.ai'"
        },
        "superAdminPaperChecks": {
          ".read": "auth != null && auth.token.email == 'admin@lakverse.ai'",
          ".write": "auth != null && auth.token.email == 'admin@lakverse.ai'"
        }
      }
    }
  }
}`;

export const FIRESTORE_RULES_TEXT = `rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() {
      return request.auth != null;
    }

    function isSuperAdmin() {
      return isSignedIn() && request.auth.token.email == 'admin@lakverse.ai';
    }

    function userDirPath(uid) {
      return /databases/$(database)/documents/userDirectory/$(uid);
    }

    function hasActiveInstitutionAccess(institutionId) {
      return isSignedIn()
        && exists(userDirPath(request.auth.uid))
        && get(userDirPath(request.auth.uid)).data.status == 'ACTIVE'
        && get(userDirPath(request.auth.uid)).data.institutionId == institutionId;
    }

    function validPdfMeta(data) {
      return data.keys().hasAll([
          'docId', 'institutionId', 'evaluationId', 'kind', 'fileName',
          'mimeType', 'byteLength', 'pageCount', 'chunkCount', 'uploadedAt'
        ])
        && data.mimeType == 'application/pdf'
        && data.kind in ['original', 'evaluated_with_report', 'question_sheet', 'answer_key']
        && data.byteLength is int && data.byteLength > 0 && data.byteLength <= 15728640
        && data.pageCount is int && data.pageCount > 0 && data.pageCount <= 500
        && data.chunkCount is int && data.chunkCount > 0 && data.chunkCount <= 100;
    }

    match /userDirectory/{uid} {
      allow read: if isSuperAdmin() || (isSignedIn() && request.auth.uid == uid);
      allow create, update, delete: if isSuperAdmin();
    }

    match /pdfDocuments/{docId} {
      allow read: if isSuperAdmin() || hasActiveInstitutionAccess(resource.data.institutionId);
      allow create, update: if (isSuperAdmin() || hasActiveInstitutionAccess(request.resource.data.institutionId))
        && validPdfMeta(request.resource.data);
      allow delete: if isSuperAdmin();

      match /chunks/{chunkId} {
        allow read: if isSuperAdmin()
          || hasActiveInstitutionAccess(
            get(/databases/$(database)/documents/pdfDocuments/$(docId)).data.institutionId
          );
        allow create, update: if (isSuperAdmin()
            || hasActiveInstitutionAccess(
              get(/databases/$(database)/documents/pdfDocuments/$(docId)).data.institutionId
            ))
          && request.resource.data.index is int
          && request.resource.data.index >= 0
          && request.resource.data.data is string
          && request.resource.data.data.size() <= 500000;
        allow delete: if isSuperAdmin();
      }
    }

    match /evaluations/{evaluationId} {
      allow read: if isSuperAdmin() || hasActiveInstitutionAccess(resource.data.institutionId);
      allow create, update: if (isSuperAdmin() || hasActiveInstitutionAccess(request.resource.data.institutionId))
        && request.resource.data.id == evaluationId
        && request.resource.data.institutionId is string
        && request.resource.data.pageCount is int
        && request.resource.data.pageCount > 0;
      allow delete: if isSuperAdmin();
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;

export function DatabaseRulesPanel() {
  const [copiedTarget, setCopiedTarget] = useState<'rtdb' | 'firestore' | null>(null);

  const handleCopy = async (target: 'rtdb' | 'firestore', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget((cur) => (cur === target ? null : cur)), 2500);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  return (
    <div className="space-y-5">
      <SectionCard
        title="Firebase Console Setup Checklist (lakverse-17ae0)"
        subtitle="Apply these 3 steps in your Firebase Console to activate cloud authentication and tenant-isolated persistence."
      >
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#4B5565]">
          <li className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md space-y-1">
            <p className="font-semibold text-[#151B2B] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#20AFBC]" />
              1. Enable Email/Password Auth
            </p>
            <p>
              Open <strong>Authentication → Sign-in method</strong> in Firebase Console and enable{' '}
              <strong>Email/Password</strong> so <code className="font-mono">admin@lakverse.ai</code>{' '}
              and provisioned institution accounts authenticate with Firebase.
            </p>
          </li>
          <li className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md space-y-1">
            <p className="font-semibold text-[#151B2B] flex items-center gap-1.5">
              <Database className="w-4 h-4 text-[#20AFBC]" />
              2. Publish Realtime DB Rules
            </p>
            <p>
              Open <strong>Realtime Database → Rules</strong>, paste the JSON rules below, and click{' '}
              <strong>Publish</strong>. Super Admin accesses all paths; tenants access only their own institution.
            </p>
          </li>
          <li className="p-3.5 bg-[#F6F9FB] border border-[#E7EDF1] rounded-md space-y-1">
            <p className="font-semibold text-[#151B2B] flex items-center gap-1.5">
              <Database className="w-4 h-4 text-[#20AFBC]" />
              3. Create &amp; Secure Firestore
            </p>
            <p>
              Create the <code className="font-mono">(default)</code> Cloud Firestore database, open{' '}
              <strong>Firestore → Rules</strong>, paste the Firestore rules below, and publish.
            </p>
          </li>
        </ol>
      </SectionCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <SectionCard
          title="Firebase Realtime Database Rules"
          subtitle="Paste into Firebase Console → Realtime Database → Rules (database.rules.json)"
          action={
            <button
              type="button"
              onClick={() => handleCopy('rtdb', REALTIME_DB_RULES_TEXT)}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              {copiedTarget === 'rtdb' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedTarget === 'rtdb' ? 'Copied' : 'Copy RTDB Rules'}</span>
            </button>
          }
        >
          <pre className="p-3.5 bg-[#151B2B] text-[#E7EDF1] rounded-md text-[11px] font-mono overflow-x-auto max-h-[460px] leading-relaxed">
            {REALTIME_DB_RULES_TEXT}
          </pre>
        </SectionCard>

        <SectionCard
          title="Cloud Firestore Security Rules"
          subtitle="Paste into Firebase Console → Cloud Firestore → Rules (firestore.rules)"
          action={
            <button
              type="button"
              onClick={() => handleCopy('firestore', FIRESTORE_RULES_TEXT)}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] rounded-md"
            >
              {copiedTarget === 'firestore' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedTarget === 'firestore' ? 'Copied' : 'Copy Firestore Rules'}</span>
            </button>
          }
        >
          <pre className="p-3.5 bg-[#151B2B] text-[#E7EDF1] rounded-md text-[11px] font-mono overflow-x-auto max-h-[460px] leading-relaxed">
            {FIRESTORE_RULES_TEXT}
          </pre>
        </SectionCard>
      </div>
    </div>
  );
}
