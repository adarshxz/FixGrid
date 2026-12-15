import { expect, test, type Page } from '@playwright/test';

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

async function login(page: Page, account: 'customer' | 'technician' | 'admin') {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(`${account}@demo.fixgrid.test`);
  await page
    .getByLabel('Password', { exact: true })
    .fill((account === 'admin' ? process.env.DEMO_ADMIN_PASSWORD : process.env.DEMO_PASSWORD)!);
  await page.getByRole('button', { name: /^sign in$|^log in$/i }).click();
  await expect(page).toHaveURL(/\/dashboard\b/);
}

test('incorrect credentials are denied and the local recovery limitation is visible', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('nobody@demo.fixgrid.test');
  await page.getByLabel('Password').fill(crypto.randomUUID());
  await button(page, 'Log in').click();
  await expect(page.getByRole('alert').filter({ hasText: /invalid sign-in/i })).toBeVisible();
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
  await page.getByLabel('Email').fill('nobody@demo.fixgrid.test');
  await button(page, 'Send reset link').click();
  await expect(
    page.getByRole('alert').filter({ hasText: /requires a configured Supabase project/i }),
  ).toBeVisible();
});

test('customer signup respects role boundaries and signing out invalidates dashboard access', async ({
  page,
}) => {
  await page.goto('/signup');
  await page.getByLabel('Full name').fill('Test customer');
  await page.getByLabel('Email').fill('signup@demo.fixgrid.test');
  await page.getByLabel('Password').fill(crypto.randomUUID());
  await button(page, 'Create account').click();
  await expect(page.getByRole('heading', { name: /Welcome, Test/ })).toBeVisible();
  await page.goto('/dashboard/users');
  await expect(page.getByRole('heading', { name: /unavailable for your role/ })).toBeVisible();
  await button(page, 'Sign out').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('laptop intake, diagnosis, reservation, handover and verified review', async ({
  browser,
  page: customer,
  baseURL,
}) => {
  const shop = await browser.newPage({ baseURL });
  await login(customer, 'customer');
  await customer.goto('/dashboard/devices');
  await button(customer, 'Add device').click();
  await customer.getByLabel('Device type').selectOption('LAPTOP');
  await customer.getByLabel('Brand').fill('Dell');
  await customer.getByLabel('Model').fill('Inspiron 15 3520');
  await customer.getByLabel('Purchase date').fill('2024-02-08');
  await button(customer, 'Save device').click();
  await expect(customer.getByText(/Inspiron 15 3520/).first()).toBeVisible();

  await customer.goto('/dashboard/requests/new');
  await customer.getByRole('button', { name: /Inspiron 15 3520/ }).click();
  await button(customer, 'Continue').click();
  await customer.getByRole('button', { name: /battery/i }).click();
  await button(customer, 'Continue').click();
  await customer
    .getByLabel(/symptoms/i)
    .fill('The laptop only runs when plugged into its charger.');
  await button(customer, 'Continue').click();
  await button(customer, 'Continue').click();
  await customer.getByRole('button', { name: /Circuit House/i }).click();
  await button(customer, 'Continue').click();
  await button(customer, 'Submit request').click();
  await expect(customer).toHaveURL(/\/dashboard\/requests\/[\da-f-]{36}$/);
  const repair = customer.url();
  await login(shop, 'technician');
  await shop.goto(repair);
  await button(shop, 'Start review').click();
  await shop.getByLabel(/findings/i).fill('Demo test result: the pack failed the capacity test.');
  await button(shop, 'Save diagnosis').click();
  await button(shop, 'Create quote').click();
  await shop.getByLabel(/labor cost/i).fill('500');
  await shop.getByLabel(/estimated days/i).fill('2');
  await shop.getByLabel(/expected use after repair/i).fill('18');
  await shop.getByLabel(/warranty days/i).fill('90');
  await shop.getByLabel(/warranty terms/i).fill('Covers the replacement pack for ordinary use.');
  await button(shop, 'Add part').click();
  const select = shop.getByRole('combobox', { name: /^Part 1/i });
  const option = select.locator('option').filter({ hasText: '41 Wh battery' });
  await expect(option).toHaveCount(1);
  await select.selectOption((await option.getAttribute('value'))!);
  await button(shop, 'Submit quote').click();
  await expect(shop.getByText(/quote pending/i).first()).toBeVisible();

  await customer.reload();
  await customer.getByLabel(/replacement estimate/i).fill('10000');
  await button(customer, 'Compare costs').click();
  await expect(customer.getByRole('heading', { name: 'Repair recommended' })).toBeVisible();
  await expect(customer.getByText('35%', { exact: true })).toBeVisible();
  await customer.getByText('Factors and assumptions').click();
  await expect(customer.getByText(/configured cost thresholds/).last()).toBeVisible();
  await button(customer, 'Accept quote').click();
  await button(customer, 'Confirm acceptance').click();
  await expect(customer.getByText(/quote accepted/i).first()).toBeVisible();
  await shop.reload();
  await expect(shop.getByText(/reserved/i).first()).toBeVisible();
  await button(shop, 'Start repair').click();
  await button(shop, 'Start quality check').click();
  await button(shop, 'Mark ready for handover').click();
  await shop.getByLabel(/work performed/i).fill('Installed the new battery and checked charging.');
  await shop.getByLabel(/final cost/i).fill('3500');
  await button(shop, 'Complete repair').click();
  await expect(shop.getByRole('heading', { name: /service record/i })).toBeVisible();

  await customer.reload();
  await expect(customer.getByRole('heading', { name: /service record/i })).toBeVisible();
  await expect(customer.getByText(/Installed the new battery/).first()).toBeVisible();
  await customer.getByLabel('Rating').selectOption('5');
  const review = 'Demo review for the completed battery replacement.';
  await customer.getByLabel('Review', { exact: true }).fill(review);
  await button(customer, 'Submit review').click();
  await expect(customer.getByText(review)).toBeVisible();
  await shop.close();
});

test('admin can access shop verification at phone width without horizontal scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'admin');
  await page.goto('/dashboard/shops');
  await expect(page.getByRole('heading', { name: /Kite Electronics/ })).toBeVisible();
  await button(page, 'Show all shops').click();
  await expect(page.getByText(/Circuit House/i).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('shop registration, admin approval, public listing and private evidence', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/signup?role=technician');
  await expect(button(page, 'Repair shop')).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Full name').fill('Test technician');
  await page.getByLabel('Email').fill('register-shop@demo.fixgrid.test');
  await page.getByLabel('Password').fill(crypto.randomUUID());
  await button(page, 'Create account').click();
  await expect(page.getByRole('heading', { name: 'Register your repair shop' })).toBeVisible();
  await page.getByRole('link', { name: /Set up shop profile/i }).click();
  await page.getByLabel('Shop name').fill('Example Care Lab');
  await page.getByLabel('Contact number').fill('0000000000');
  await page.getByLabel('Location').fill('Pune');
  await page.getByLabel('Street address').fill('16 Example Street');
  await page.getByLabel('Public description').fill('Fictional display repair service.');
  await page.getByLabel('Smartphone').check();
  await page.getByLabel('Display').check();
  await page
    .getByLabel(/Verification details/i)
    .fill('Synthetic private details for shop verification.');
  await button(page, 'Submit for verification').click();
  await expect(page.getByRole('heading', { name: 'Example Care Lab' })).toBeVisible();
  await expect(page.getByText('Pending', { exact: true })).toBeVisible();
  await expect(page.getByText('Synthetic private details for shop verification.')).toBeVisible();

  const guest = await browser.newPage({ baseURL });
  await guest.goto('/shops');
  await guest.getByLabel('Shop name').fill('Example Care Lab');
  await button(guest, 'Search').click();
  await expect(guest.getByText(/No verified shops match/)).toBeVisible();

  const admin = await browser.newPage({ baseURL });
  await login(admin, 'admin');
  await admin.goto('/dashboard/shops');
  const application = admin.locator('section').filter({
    has: admin.getByRole('heading', { name: 'Example Care Lab' }),
  });
  await expect(
    application.getByText('Synthetic private details for shop verification.'),
  ).toBeVisible();
  await application.getByRole('button', { name: 'Approve shop' }).click();
  const reason = 'Verified the fictional business details for this test application.';
  await admin.getByLabel(/Reason for decision/).fill(reason);
  await button(admin, 'Confirm approve shop').click();
  await expect(application).toHaveCount(0);
  await admin.goto('/dashboard/audit');
  await expect(admin.getByText(reason)).toBeVisible();
  await admin.close();

  await page.goto('/dashboard/notifications');
  await expect(page.getByText('Shop approved', { exact: true })).toBeVisible();
  await button(page, 'Mark as read').click();
  await expect(button(page, 'Mark as read')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Shop approved', { exact: true })).toBeVisible();
  await expect(button(page, 'Mark as read')).toHaveCount(0);

  await guest.goto('/shops');
  await guest.getByLabel('Shop name').fill('Example Care Lab');
  await guest.getByLabel('Location').fill('Pune');
  await guest.getByLabel('Device').selectOption('SMARTPHONE');
  await guest.getByLabel('Service').selectOption({ label: 'Display' });
  await button(guest, 'Search').click();
  await expect(guest.getByText(/1 shop found/)).toBeVisible();
  await guest.getByRole('link', { name: /Example Care Lab/ }).click();
  await expect(guest.getByRole('link', { name: 'Request an estimate' })).toBeVisible();
  await expect(guest.getByText('Synthetic private details for shop verification.')).toHaveCount(0);
  await expect(guest.getByText(reason)).toHaveCount(0);
  await guest.close();
});

test('mobile guest keeps their theme and chosen shop through estimate sign-in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await button(page, 'Toggle color theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('main').getByRole('link', { name: 'Find repair services' }).click();
  await page.getByRole('link', { name: /Circuit House/ }).click();
  const action = page.getByRole('link', { name: 'Request an estimate' });
  await expect(action).toBeVisible();
  const intended = await action.getAttribute('href');
  expect(intended).toMatch(/^\/dashboard\/requests\/new\?shopId=[\da-f-]{36}$/);
  await action.click();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get('next')).toEqual(intended);
  await page.getByLabel('Email').fill('customer@demo.fixgrid.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await button(page, 'Log in').click();
  await expect(page).toHaveURL(intended!);
  await expect(page.getByRole('heading', { name: /Which device needs a repair/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('theme reveal runs in both directions and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/login');
  const toggle = button(page, 'Toggle color theme');
  const root = page.locator('html');
  await page.evaluate(() => {
    document.addEventListener('animationstart', (event) => {
      if (event.animationName === 'theme-reveal')
        document.documentElement.dataset.revealed = document.documentElement.dataset.theme;
    });
  });
  for (const theme of ['light', 'dark']) {
    await toggle.click();
    await expect(root).toHaveAttribute('data-revealed', theme);
    await expect(root).not.toHaveClass(/theme-changing/);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toggle.press('Enter');
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(root).not.toHaveClass(/theme-changing/);
  await expect(root).toHaveAttribute('data-revealed', 'dark');
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', 'light');
});
