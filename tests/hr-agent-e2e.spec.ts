import { test, expect, Page } from '@playwright/test';

async function loginWithOtp(page: Page, email: string) {
  await page.goto('/');
  const emailInput = page.getByPlaceholder(/cbala@techygeekhub\.com/i);
  await expect(emailInput).toBeVisible({ timeout: 15000 });
  await emailInput.fill(email);

  await page.getByRole('button', { name: /Send 6-Digit OTP/i }).click();

  const otpBoxes = page.locator('input[inputmode="numeric"]');
  await expect(otpBoxes).toHaveCount(6, { timeout: 15000 });

  const digits = ['1', '2', '3', '4', '5', '6'];
  for (let i = 0; i < 6; i += 1) {
    await otpBoxes.nth(i).fill(digits[i]);
  }

  // Wait for dashboard navbar to appear
  await expect(page.getByRole('button', { name: /Sign Out/i }).or(page.locator('button[title="Sign Out"]'))).toBeVisible({
    timeout: 15000,
  });
}

test.describe('HR Agent UI - E2E Functionality & Security Tests', () => {
  test('Security: Unauthenticated user is gated at AuthPage and cannot access Admin Portal', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByPlaceholder(/cbala@techygeekhub\.com/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Admin Portal/i })).toHaveCount(0);
  });

  test('Security: Non-corporate email is blocked on UI and rejected by backend API', async ({ page, request }) => {
    await page.goto('/');
    const emailInput = page.getByPlaceholder(/cbala@techygeekhub\.com/i);
    await emailInput.fill('attacker@gmail.com');
    await page.getByRole('button', { name: /Send 6-Digit OTP/i }).click();

    await expect(page.getByText(/Only official company email addresses/i)).toBeVisible();

    // Direct API check (bypassing UI) must also reject non-company email (403)
    const apiRes = await request.post('/api/auth.php?action=send-otp', {
      data: { email: 'attacker@gmail.com' },
    });
    expect(apiRes.status()).toBe(403);

    // Unauthenticated admin/quota endpoints must return 401
    const unauthList = await request.get('/api/auth.php?action=list-users');
    expect(unauthList.status()).toBe(401);

    const unauthAdd = await request.post('/api/auth.php?action=add-user', {
      data: { email: 'someone@techygeekhub.com', full_name: 'Unauth', department: 'IT', role: 'admin' },
    });
    expect(unauthAdd.status()).toBe(401);

    const unauthReset = await request.post('/api/quota.php?action=reset-user', {
      data: { employeeName: 'Sai Kumar', employeeEmail: 'sai.kumar@techygeekhub.com' },
    });
    expect(unauthReset.status()).toBe(401);

    const unauthResetAll = await request.post('/api/quota.php?action=reset-all', { data: {} });
    expect(unauthResetAll.status()).toBe(401);
  });

  test('Security: SQLi-like email payload and unprovisioned user cannot obtain OTP or session', async ({ request }) => {
    const sqliRes = await request.post('/api/auth.php?action=send-otp', {
      data: { email: "' OR 1=1 --@techygeekhub.com" },
    });
    expect(sqliRes.ok()).toBeFalsy();

    const unknownRes = await request.post('/api/auth.php?action=verify-otp', {
      data: { email: 'nonexistent.e2e@techygeekhub.com', otp: '123456' },
    });
    // Either 4xx/5xx or success: false, never a valid session
    if (unknownRes.ok()) {
      const json = await unknownRes.json();
      expect(json.success).toBeFalsy();
    }
  });

  test('RBAC & Tamper Resistance: Technical user cannot see Admin Portal, gets 403 on admin APIs, and localStorage role tampering is neutralized', async ({ page, request }) => {
    await loginWithOtp(page, 'demo@techygeekhub.com');
    await expect(page.getByRole('button', { name: 'Admin Portal', exact: true })).toHaveCount(0);

    // Extract technical user token and verify backend rejects admin actions with 403
    const token = await page.evaluate(() => {
      const raw = localStorage.getItem('tgh_hostinger_user_session');
      return raw ? JSON.parse(raw).token : '';
    });
    expect(token).toBeTruthy();

    const techAddRes = await request.post('/api/auth.php?action=add-user', {
      headers: { Authorization: `Bearer ${token}` },
      data: { email: 'escalate@techygeekhub.com', full_name: 'Escalate', department: 'IT', role: 'admin' },
    });
    expect(techAddRes.status()).toBe(403);

    const techResetRes = await request.post('/api/quota.php?action=reset-user', {
      headers: { Authorization: `Bearer ${token}` },
      data: { employeeName: 'Sai Kumar', employeeEmail: 'sai.kumar@techygeekhub.com' },
    });
    expect(techResetRes.status()).toBe(403);

    // Tamper localStorage role to 'admin' and reload -> verify-session must restore 'technical'
    await page.evaluate(() => {
      const raw = localStorage.getItem('tgh_hostinger_user_session');
      const parsed = raw ? JSON.parse(raw) : {};
      if (parsed.user) parsed.user.role = 'admin';
      localStorage.setItem('tgh_hostinger_user_session', JSON.stringify(parsed));
    });
    await page.reload();
    await expect(page.locator('button[title="Sign Out"]')).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Admin Portal', exact: true })).toHaveCount(0);
  });

  test('Functionality + XSS Security: Admin login, single user add, inline edit, bulk CSV upload, and XSS sanitization', async ({ page }) => {
    await loginWithOtp(page, 'admin@techygeekhub.com');

    const adminBtn = page.getByRole('button', { name: 'Admin Portal', exact: true });
    await expect(adminBtn).toBeVisible();
    await adminBtn.click();

    await expect(page.getByText(/TGH Executive Admin Portal/i)).toBeVisible();

    // 1. XSS test in Directory Search input
    const searchInput = page.getByPlaceholder(/Search employees by name, email, role/i);
    await searchInput.fill('<img src=x onerror="window.__xssTriggered=true">');
    const xssFromSearch = await page.evaluate(() => (window as any).__xssTriggered);
    expect(xssFromSearch).toBeUndefined();
    await searchInput.fill('');

    // 2. Single User Provisioning
    await page.getByRole('button', { name: /Provision New User/i }).click();
    await page.getByPlaceholder(/Cherukuri Bala Rama Krishna/i).fill('E2E Single User');
    await page.getByPlaceholder(/cbala@techygeekhub\.com/i).fill('e2e.single@techygeekhub.com');
    await page.getByRole('button', { name: /Confirm & Save User/i }).click();

    await expect(page.getByRole('cell', { name: 'e2e.single@techygeekhub.com' })).toBeVisible({ timeout: 10000 });

    // 3. Inline Edit User Details
    const singleUserRow = page.locator('tr', { hasText: 'e2e.single@techygeekhub.com' });
    await singleUserRow.locator('button[title="Edit user details"]').click();
    await singleUserRow.locator('input[type="text"]').first().fill('E2E Updated User');
    await singleUserRow.locator('button[title="Save changes"]').click();
    await expect(page.getByRole('cell', { name: 'E2E Updated User' })).toBeVisible({ timeout: 10000 });

    // 4. Bulk CSV Upload with live preview edit + XSS payload + invalid domain + duplicate
    await page.getByRole('button', { name: /Bulk Upload CSV/i }).click();
    const csvContent = [
      'Full Name,Corporate Email,Department,Role',
      '"<img src=x onerror=""window.__xssCsv=true"">",e2e.bulk1@techygeekhub.com,Engineering & IT,technical',
      'E2E Bulk Two,e2e.bulk2@techygeekhub.com,Finance,admin',
      'Duplicate User,e2e.single@techygeekhub.com,HR,technical',
      'Invalid Domain,outside@gmail.com,Sales,technical',
    ].join('\n');

    const fileInput = page.locator('input[type="file"][accept*=".csv"]');
    await fileInput.setInputFiles({
      name: 'e2e-users.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvContent, 'utf-8'),
    });

    await expect(page.getByText('Ready: 2')).toBeVisible();
    await expect(page.getByText('Duplicates: 1')).toBeVisible();
    await expect(page.getByText('Invalid: 1')).toBeVisible();

    // Edit first CSV preview row role from technical to admin in the UI
    const firstPreviewSelect = page.locator('tr', { hasText: 'Ready' }).first().locator('select');
    await firstPreviewSelect.selectOption('admin');

    await page.getByRole('button', { name: /Import 2 Valid User\(s\)/i }).click();

    await expect(page.getByRole('cell', { name: 'e2e.bulk1@techygeekhub.com' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('cell', { name: 'e2e.bulk2@techygeekhub.com' })).toBeVisible({ timeout: 10000 });

    const xssFromCsv = await page.evaluate(() => (window as any).__xssCsv);
    expect(xssFromCsv).toBeUndefined();

    // 5. Cleanup test users
    page.on('dialog', (dialog) => dialog.accept());
    for (const email of ['e2e.single@techygeekhub.com', 'e2e.bulk1@techygeekhub.com', 'e2e.bulk2@techygeekhub.com']) {
      const row = page.locator('tr', { hasText: email });
      if ((await row.count()) > 0) {
        await row.locator('button[title="Remove user"]').click();
        await expect(page.locator('tr', { hasText: email })).toHaveCount(0, { timeout: 10000 });
      }
    }
  });

  test('Functionality: Quota tab loads and single-user reset isolates only the target user', async ({ page, request }) => {
    await loginWithOtp(page, 'admin@techygeekhub.com');
    await page.getByRole('button', { name: 'Admin Portal', exact: true }).click();
    await page.getByRole('button', { name: /Daily Quotas & Teams Alerts/i }).click();
    await expect(page.getByText(/Daily Quota Thresholds/i)).toBeVisible();

    const adminToken = await page.evaluate(() => {
      const raw = localStorage.getItem('tgh_hostinger_user_session');
      return raw ? JSON.parse(raw).token : '';
    });
    expect(adminToken).toBeTruthy();

    // Reset only Sai Kumar via authenticated Admin API and verify only Sai Kumar is recorded in resets
    const resetRes = await request.post('/api/quota.php?action=reset-user', {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { employeeName: 'Sai Kumar', employeeEmail: 'sai.kumar@techygeekhub.com' },
    });
    expect(resetRes.ok()).toBeTruthy();

    const cfgRes = await request.get('/api/quota.php?action=get-config');
    expect(cfgRes.ok()).toBeTruthy();
    const cfgJson = await cfgRes.json();
    expect(cfgJson.config?.resets?.['sai.kumar@techygeekhub.com']).toBeTruthy();
    expect(cfgJson.config?.resets?.['anil.kumar@techygeekhub.com']).toBeUndefined();
  });

  test('RBAC & Functionality: HR role sees org analytics + JIRA Tickets tab, but NOT Admin Portal or Employee Token Consumption', async ({ page, request }) => {
    await loginWithOtp(page, 'admin@techygeekhub.com');

    // Admin sees JIRA Tickets tab
    const jiraTabBtn = page.getByRole('button', { name: /JIRA Tickets/i });
    await expect(jiraTabBtn).toBeVisible();
    await jiraTabBtn.click();
    await expect(page.getByText('JIRA Escalation Tickets')).toBeVisible();

    const adminToken = await page.evaluate(() => {
      const raw = localStorage.getItem('tgh_hostinger_user_session');
      return raw ? JSON.parse(raw).token : '';
    });

    // Provision an HR user
    const hrEmail = `e2e.hr.${Date.now()}@techygeekhub.com`;
    const addRes = await request.post('/api/auth.php?action=add-user', {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { full_name: 'E2E HR Specialist', email: hrEmail, department: 'Human Resources', role: 'hr' },
    });
    expect(addRes.ok()).toBeTruthy();
    const addJson = await addRes.json();
    expect(addJson.user?.role).toBe('hr');

    // Sign out and log in as the HR user
    await page.getByRole('button', { name: /Sign Out/i }).click();
    await loginWithOtp(page, hrEmail);

    // HR sees org-wide Analytics & JIRA Tickets tab, but NOT Admin Portal or Employee Token Consumption
    await expect(page.getByText('HR', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Admin Portal', exact: true })).toHaveCount(0);
    await expect(page.getByText(/Employee Token Consumption/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /JIRA Tickets/i })).toBeVisible();
    await page.getByRole('button', { name: /JIRA Tickets/i }).click();
    await expect(page.getByText('JIRA Escalation Tickets')).toBeVisible();

    // HR token must still be rejected (403) on Admin-only APIs
    const hrToken = await page.evaluate(() => {
      const raw = localStorage.getItem('tgh_hostinger_user_session');
      return raw ? JSON.parse(raw).token : '';
    });
    const listRes = await request.get('/api/auth.php?action=list-users', {
      headers: { Authorization: `Bearer ${hrToken}` },
    });
    expect(listRes.status()).toBe(403);

    // Cleanup HR test user
    await request.post('/api/auth.php?action=delete-user', {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { email: hrEmail },
    });
  });
});
