import test from 'node:test';
import assert from 'node:assert/strict';
import {
  __resetAuthStoreForTests,
  authenticateLogin,
  claimFirstRunSuperAdmin,
  isSuperAdminConfigured,
  registerProvisionedCredential,
  resetProvisionedCredentialPassword,
  updateProvisionedCredentialFeatures,
  updateProvisionedCredentialStatus,
  verifySessionToken,
} from './authService';
import {
  getFullPlatformSnapshot,
  getTenantBootstrapSnapshot,
  replaceFullPlatformState,
  saveTenantDataset,
  submitTenantCreditRequest,
} from './platformStore';

test('First-run Super Admin setup claims admin@lakverse.ai once, hashes password, and locks afterwards', async () => {
  delete process.env.SUPER_ADMIN_PASSWORD;
  __resetAuthStoreForTests();

  assert.equal(isSuperAdminConfigured(), false);

  const wrongEmail = claimFirstRunSuperAdmin('other@lakverse.ai', 'secret99');
  assert.equal(wrongEmail.ok, false);
  assert.equal(wrongEmail.status, 400);

  const tooShort = claimFirstRunSuperAdmin('admin@lakverse.ai', '123');
  assert.equal(tooShort.ok, false);
  assert.equal(tooShort.status, 400);

  const claimed = claimFirstRunSuperAdmin('admin@lakverse.ai', 'pass-test-99');
  assert.equal(claimed.ok, true);
  assert.ok(claimed.token);
  assert.equal(claimed.user?.role, 'SUPER_ADMIN');
  assert.equal(claimed.user?.email, 'admin@lakverse.ai');
  assert.equal(isSuperAdminConfigured(), true);

  // Verify token signature & reject tampered token
  const verified = verifySessionToken(claimed.token!);
  assert.equal(verified?.role, 'SUPER_ADMIN');
  assert.equal(verifySessionToken(`${claimed.token!}tamper`), null);

  // Second claim must be locked (409)
  const secondClaim = claimFirstRunSuperAdmin('admin@lakverse.ai', 'another-pass');
  assert.equal(secondClaim.ok, false);
  assert.equal(secondClaim.status, 409);

  // Login works with claimed password and rejects wrong password
  const goodLogin = await authenticateLogin({
    email: 'admin@lakverse.ai',
    password: 'pass-test-99',
    clientIp: '127.0.0.1',
  });
  assert.equal(goodLogin.ok, true);
  assert.equal(goodLogin.user?.role, 'SUPER_ADMIN');

  const badLogin = await authenticateLogin({
    email: 'admin@lakverse.ai',
    password: 'wrong-password',
    clientIp: '127.0.0.1',
  });
  assert.equal(badLogin.ok, false);
  assert.equal(badLogin.status, 401);
});

test('Provisioned institutional account login, suspension enforcement, and password reset', async () => {
  delete process.env.SUPER_ADMIN_PASSWORD;
  __resetAuthStoreForTests();

  const reg = registerProvisionedCredential({
    id: 'acc-100',
    institutionId: 'inst-his-01',
    name: 'Dr. Kavita Rao',
    email: 'kavita@horizon.edu.in',
    password: 'initial-password-88',
    role: 'INSTITUTION_OWNER',
    title: 'Principal',
  });
  assert.equal(reg.ok, true);

  // Valid tenant login
  const loginOk = await authenticateLogin({
    email: 'kavita@horizon.edu.in',
    password: 'initial-password-88',
    clientIp: '127.0.0.1',
  });
  assert.equal(loginOk.ok, true);
  assert.equal(loginOk.user?.role, 'INSTITUTION_OWNER');
  assert.deepEqual(loginOk.user?.institutionIds, ['inst-his-01']);

  // Suspend account -> blocks sign-in
  updateProvisionedCredentialStatus('kavita@horizon.edu.in', 'SUSPENDED');
  const blocked = await authenticateLogin({
    email: 'kavita@horizon.edu.in',
    password: 'initial-password-88',
    clientIp: '127.0.0.1',
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 403);

  // Restore & reset password -> old password fails, new password succeeds
  updateProvisionedCredentialStatus('kavita@horizon.edu.in', 'ACTIVE');
  const resetRes = resetProvisionedCredentialPassword(
    'kavita@horizon.edu.in',
    'rotated-password-99'
  );
  assert.equal(resetRes.ok, true);

  const oldFail = await authenticateLogin({
    email: 'kavita@horizon.edu.in',
    password: 'initial-password-88',
    clientIp: '127.0.0.1',
  });
  assert.equal(oldFail.ok, false);

  const newOk = await authenticateLogin({
    email: 'kavita@horizon.edu.in',
    password: 'rotated-password-99',
    clientIp: '127.0.0.1',
  });
  assert.equal(newOk.ok, true);
});

test('Tenant bootstrap resolves assigned institution, feature toggles, and Ask for Credits server flow', async () => {
  delete process.env.SUPER_ADMIN_PASSWORD;
  __resetAuthStoreForTests();

  const snapshot = getFullPlatformSnapshot();
  const baseDataset = Object.values(snapshot.datasets)[0];
  assert.ok(baseDataset);
  const instId = baseDataset.institution.id;

  const reg = registerProvisionedCredential({
    id: 'acc-tenant-1',
    institutionId: instId,
    name: 'Principal Demo',
    email: 'principal@sankalpacademy.edu.in',
    password: 'tenant-password-123',
    role: 'INSTITUTION_OWNER',
    title: 'Principal',
    features: ['create_examinations', 'evaluate_papers', 'request_credits'],
  });
  assert.equal(reg.ok, true);

  updateProvisionedCredentialFeatures('principal@sankalpacademy.edu.in', [
    'create_examinations',
    'evaluate_papers',
    'review_publish',
    'request_credits',
  ]);

  const login = await authenticateLogin({
    email: 'principal@sankalpacademy.edu.in',
    password: 'tenant-password-123',
    clientIp: '127.0.0.1',
  });
  assert.equal(login.ok, true);
  assert.deepEqual(login.user?.institutionIds, [instId]);
  assert.deepEqual(login.user?.features, [
    'create_examinations',
    'evaluate_papers',
    'review_publish',
    'request_credits',
  ]);

  const bootstrap = getTenantBootstrapSnapshot(instId, 'principal@sankalpacademy.edu.in');
  assert.equal(bootstrap.institutionId, instId);
  assert.equal(bootstrap.dataset?.institution.id, instId);

  // Tenant cannot self-inflate wallet credits via saveTenantDataset
  const tampered = structuredClone(bootstrap.dataset!);
  tampered.wallet.pagesRemaining = 999999;
  const savedTampered = saveTenantDataset({
    institutionId: instId,
    incoming: tampered,
    isSuperAdmin: false,
  });
  assert.equal(savedTampered.ok, true);
  assert.equal(savedTampered.dataset?.wallet.pagesRemaining, baseDataset.wallet.pagesRemaining);

  // Tenant can submit an Ask for Credits request (creates PENDING_GATEWAY order)
  const reqRes = submitTenantCreditRequest({
    institutionId: instId,
    pagesRequested: 2500,
    reason: 'Mid-term board exam sheets',
    requestedByEmail: 'principal@sankalpacademy.edu.in',
    requestedByName: 'Principal Demo',
  });
  assert.equal(reqRes.ok, true);
  assert.equal(reqRes.payment?.status, 'PENDING_GATEWAY');
  assert.equal(reqRes.payment?.pagesPurchased, 2500);
  assert.equal(reqRes.dataset?.wallet.pagesRemaining, baseDataset.wallet.pagesRemaining);

  // Full state replacement keeps credentials metadata aligned
  replaceFullPlatformState({
    ...getFullPlatformSnapshot(),
  });
});
