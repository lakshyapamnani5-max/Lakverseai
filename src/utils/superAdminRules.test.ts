import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSuperAdminRole,
  provisionInstitutionAccount,
  provisionInstitutionCredits,
  provisionUserAccountForInstitution,
  settlePendingRechargeOrder,
  updateInstitutionAccountStatus,
  updateProvisionedAccountFeatures,
} from './superAdminRules';
import type { InstitutionDataset, ProvisionedAccount } from '../types/domain';
import {
  INITIAL_INSTITUTIONS_DATA,
  INITIAL_PROVISIONED_ACCOUNTS,
  mergeSankalpAcademySeed,
} from '../data/superAdminSeed';

function createFixtureDataset(id = 'inst-test-01', code = 'TST-01'): InstitutionDataset {
  const provisioned = provisionInstitutionAccount(
    {},
    {
      name: 'Test Academy',
      code,
      city: 'Bengaluru',
      board: 'CBSE',
      academicYear: '2026–2027',
      email: 'admin@testacademy.edu',
      phone: '+91 80 0000 0000',
      gstin: '29AABCT1234K1Z1',
      address: 'Bengaluru',
      ownerName: 'Test Owner',
      ownerEmail: 'owner@testacademy.edu',
      ownerTitle: 'Principal',
      initialPages: 3000,
      pricePerPageInr: 4,
      allocationKind: 'ONBOARDING_GRANT',
      planName: 'Prepaid',
      reference: 'PROV-TEST-01',
      accountStatus: 'ACTIVE',
    },
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(provisioned.ok, true);
  return {
    ...provisioned.dataset!,
    institution: { ...provisioned.dataset!.institution, id },
    wallet: { ...provisioned.dataset!.wallet, institutionId: id },
  };
}

test('RBAC restricts Super Admin provisioning actions exclusively to SUPER_ADMIN', () => {
  assert.equal(isSuperAdminRole('SUPER_ADMIN'), true);
  assert.equal(isSuperAdminRole('INSTITUTION_OWNER'), false);
  assert.equal(isSuperAdminRole('INSTITUTION_ADMIN'), false);
  assert.equal(isSuperAdminRole('EXAM_COORDINATOR'), false);
  assert.equal(isSuperAdminRole('TEACHER'), false);

  const fixture = createFixtureDataset();
  const deniedProvision = provisionInstitutionAccount(
    { [fixture.institution.id]: fixture },
    {
      name: 'Unauthorized College',
      code: 'UOC-01',
      city: 'Delhi',
      board: 'CBSE',
      academicYear: '2026–2027',
      email: 'admin@uoc.edu',
      phone: '+91 11 2222 3333',
      gstin: '07AABCU9603R1ZM',
      address: 'New Delhi',
      ownerName: 'Test Owner',
      ownerEmail: 'owner@uoc.edu',
      ownerTitle: 'Principal',
      initialPages: 2000,
      pricePerPageInr: 4,
      allocationKind: 'ONBOARDING_GRANT',
      planName: 'Prepaid',
      reference: 'REF-1',
      accountStatus: 'ACTIVE',
    },
    'INSTITUTION_OWNER',
    'owner@testacademy.edu'
  );
  assert.equal(deniedProvision.ok, false);

  const deniedCredits = provisionInstitutionCredits(
    fixture,
    {
      action: 'ALLOCATE_PAID',
      pages: 1000,
      reference: 'PO-1',
      reason: 'Attempted self-credit',
    },
    'INSTITUTION_OWNER',
    'owner@testacademy.edu'
  );
  assert.equal(deniedCredits.ok, false);
});

test('provisionInstitutionAccount creates tenant dataset from empty state, owner account, wallet, and audit log', () => {
  const result = provisionInstitutionAccount(
    {},
    {
      name: 'Horizon International School',
      code: 'HIS-BLR-01',
      city: 'Bengaluru, Karnataka',
      board: 'IB / CBSE',
      academicYear: '2026–2027',
      email: 'exams@horizon.edu.in',
      phone: '+91 80 4123 9900',
      gstin: '29AABCH1234K1Z2',
      address: '42 Whitefield Campus, Bengaluru',
      ownerName: 'Dr. Kavita Rao',
      ownerEmail: 'kavita@horizon.edu.in',
      ownerTitle: 'Academic Director',
      initialPages: 5000,
      pricePerPageInr: 3.5,
      allocationKind: 'ALLOCATE_PAID',
      planName: 'Enterprise Prepaid',
      reference: 'PO-HIS-2026-01',
      accountStatus: 'ACTIVE',
    },
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );

  assert.equal(result.ok, true);
  assert.ok(result.dataset);
  assert.ok(result.account);
  assert.ok(result.auditLog);
  assert.equal(result.dataset.institution.code, 'HIS-BLR-01');
  assert.equal(result.dataset.wallet.pagesRemaining, 5000);
  assert.equal(result.dataset.wallet.pagesPurchased, 5000);
  assert.equal(result.dataset.wallet.pricePerPageInr, 3.5);
  assert.equal(result.dataset.creditTransactions.length, 1);
  assert.equal(result.dataset.payments.length, 1);
  assert.equal(result.dataset.payments[0].amountInr, 17500);
  assert.equal(result.dataset.payments[0].gstInr, 3150);
  assert.equal(result.account.role, 'INSTITUTION_OWNER');
  assert.equal(result.auditLog.action, 'INSTITUTION_PROVISIONED');

  // Duplicate code must be rejected
  const duplicate = provisionInstitutionAccount(
    { [result.institutionId!]: result.dataset },
    {
      name: 'Duplicate Horizon',
      code: 'his-blr-01',
      city: 'Bengaluru',
      board: 'CBSE',
      academicYear: '2026–2027',
      email: 'dup@horizon.edu.in',
      phone: '',
      gstin: '',
      address: 'Bengaluru',
      ownerName: 'Other Owner',
      ownerEmail: 'other@horizon.edu.in',
      ownerTitle: 'Principal',
      initialPages: 1000,
      pricePerPageInr: 4,
      allocationKind: 'ONBOARDING_GRANT',
      planName: 'Standard',
      reference: '',
      accountStatus: 'ACTIVE',
    },
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(duplicate.ok, false);
});

test('provisionInstitutionCredits handles grants, paid allocations, and prevents negative balance', () => {
  const base = createFixtureDataset();
  const initialRemaining = base.wallet.pagesRemaining;

  const paidRes = provisionInstitutionCredits(
    base,
    {
      action: 'ALLOCATE_PAID',
      pages: 2500,
      pricePerPageInr: 4,
      reference: 'PO-TST-900',
      reason: 'Term II mid-semester top-up',
    },
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(paidRes.ok, true);
  assert.equal(paidRes.dataset!.wallet.pagesRemaining, initialRemaining + 2500);
  assert.equal(paidRes.dataset!.payments[0].invoiceNumber, 'PO-TST-900');
  assert.equal(paidRes.dataset!.payments[0].status, 'PAID');

  const overDebit = provisionInstitutionCredits(
    paidRes.dataset!,
    {
      action: 'DEBIT_ADJUSTMENT',
      pages: paidRes.dataset!.wallet.pagesRemaining + 1,
      reference: 'ADJ-ERR',
      reason: 'Should fail over-debit',
    },
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(overDebit.ok, false);

  const validDebit = provisionInstitutionCredits(
    paidRes.dataset!,
    {
      action: 'DEBIT_ADJUSTMENT',
      pages: 500,
      reference: 'ADJ-01',
      reason: 'Reversal of duplicate manual entry',
    },
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(validDebit.ok, true);
  assert.equal(validDebit.dataset!.wallet.pagesRemaining, initialRemaining + 2000);
  assert.equal(validDebit.dataset!.creditTransactions[0].pages, -500);
});

test('settlePendingRechargeOrder credits pages once and blocks double-settlement', () => {
  const base = createFixtureDataset();
  const withPending: InstitutionDataset = {
    ...base,
    payments: [
      {
        id: 'pay-pending-1',
        institutionId: base.institution.id,
        invoiceNumber: 'ORD-LKV-123456',
        date: '2026-12-15',
        pagesPurchased: 3000,
        amountInr: 12000,
        gstInr: 2160,
        totalInr: 14160,
        method: 'Awaiting Payment Gateway Webhook',
        status: 'PENDING_GATEWAY',
      },
      ...base.payments,
    ],
    creditTransactions: [
      {
        id: 'tx-pending-1',
        institutionId: base.institution.id,
        timestamp: '2026-12-15 06:00',
        type: 'PURCHASE',
        pages: 3000,
        balanceAfter: base.wallet.pagesRemaining,
        reference: 'ORD-LKV-123456',
        description: 'Recharge order initiated',
        status: 'PENDING_VERIFICATION',
      },
      ...base.creditTransactions,
    ],
  };

  const approved = settlePendingRechargeOrder(
    withPending,
    'pay-pending-1',
    true,
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(approved.ok, true);
  assert.equal(approved.dataset!.wallet.pagesRemaining, base.wallet.pagesRemaining + 3000);
  assert.equal(approved.dataset!.payments[0].status, 'PAID');
  assert.equal(approved.dataset!.creditTransactions[0].status, 'POSTED');

  const doubleApprove = settlePendingRechargeOrder(
    approved.dataset!,
    'pay-pending-1',
    true,
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(doubleApprove.ok, false);
});


test('provisionUserAccountForInstitution and status changes enforce uniqueness and audit trail', () => {
  const fixture = createFixtureDataset();
  const datasets = { [fixture.institution.id]: fixture };
  const accounts: ProvisionedAccount[] = [];

  const created = provisionUserAccountForInstitution(
    accounts,
    datasets,
    {
      institutionId: fixture.institution.id,
      name: 'Prof. Sunita Menon',
      email: 's.menon@testacademy.edu',
      role: 'EXAM_COORDINATOR',
      title: 'Senior Exam Coordinator',
    },
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(created.ok, true);
  assert.equal(created.account!.email, 's.menon@testacademy.edu');

  const dup = provisionUserAccountForInstitution(
    [created.account!],
    datasets,
    {
      institutionId: fixture.institution.id,
      name: 'Duplicate',
      email: 'S.MENON@testacademy.edu',
      role: 'TEACHER',
      title: 'Faculty',
    },
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(dup.ok, false);

  const suspended = updateInstitutionAccountStatus(
    fixture,
    'SUSPENDED',
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(suspended.ok, true);
  assert.equal(suspended.dataset!.institution.accountStatus, 'SUSPENDED');

  const emptyFeatures = updateProvisionedAccountFeatures(
    [created.account!],
    datasets,
    created.account!.id,
    [],
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(emptyFeatures.ok, false);

  const nonSuperUpdate = updateProvisionedAccountFeatures(
    [created.account!],
    datasets,
    created.account!.id,
    ['create_examinations', 'evaluate_papers'],
    'INSTITUTION_OWNER',
    'owner@testacademy.edu'
  );
  assert.equal(nonSuperUpdate.ok, false);

  const updatedFeatures = updateProvisionedAccountFeatures(
    [created.account!],
    datasets,
    created.account!.id,
    ['create_examinations', 'evaluate_papers', 'request_credits'],
    'SUPER_ADMIN',
    'superadmin@lakverse.ai'
  );
  assert.equal(updatedFeatures.ok, true);
  assert.deepEqual(updatedFeatures.updatedAccount!.features, [
    'create_examinations',
    'evaluate_papers',
    'request_credits',
  ]);
  assert.equal(updatedFeatures.auditLog!.action, 'ACCOUNT_FEATURES_UPDATED');
});

test('Sankalp Academy initial institution seed starts clean and merges idempotently', () => {
  const sankalpEntries = Object.values(INITIAL_INSTITUTIONS_DATA);
  assert.equal(sankalpEntries.length, 1);
  assert.equal(sankalpEntries[0].institution.name, 'Sankalp Academy');
  assert.equal(sankalpEntries[0].institution.code, 'SNK-01');
  assert.equal(sankalpEntries[0].wallet.pagesRemaining, 1000);
  assert.equal(sankalpEntries[0].students.length, 0);
  assert.equal(sankalpEntries[0].evaluations.length, 0);
  assert.equal(INITIAL_PROVISIONED_ACCOUNTS.length, 1);
  assert.equal(INITIAL_PROVISIONED_ACCOUNTS[0].email, 'owner@sankalpacademy.edu.in');

  const mergedOnce = mergeSankalpAcademySeed({
    datasets: {},
    provisionedAccounts: [],
    auditLogs: [],
  });
  assert.equal(Object.keys(mergedOnce.datasets).length, 1);
  assert.equal(mergedOnce.provisionedAccounts.length, 1);

  const mergedTwice = mergeSankalpAcademySeed(mergedOnce);
  assert.equal(Object.keys(mergedTwice.datasets).length, 1);
  assert.equal(mergedTwice.provisionedAccounts.length, 1);
});
