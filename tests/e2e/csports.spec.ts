import { expect, test, type Page } from '@playwright/test';

function attachDiagnostics(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const api500s: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('401') && !txt.includes('403') && !txt.includes('ObjectMultiplex')) {
        consoleErrors.push(txt);
      }
    }
  });

  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 500) {
      api500s.push(`${res.status()} ${res.url()}`);
    }
  });

  return { pageErrors, consoleErrors, api500s };
}

test.describe('CSPORTS Full-Stack E2E & Cross-Browser Verification', () => {
  test('renders homepage with Arabic RTL, language/theme toggles, images, and zero JS errors', async ({
    page,
    isMobile,
  }) => {
    const diag = attachDiagnostics(page);

    await page.goto('/');
    await expect(page.locator('header')).toBeVisible();
    await expect(page.locator('footer')).toBeVisible();
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.locator('article').first()).toBeVisible();

    const initialDir = await page.evaluate(() => document.documentElement.dir);
    expect(initialDir).toBe('rtl');

    const brokenImages = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs
        .filter((img) => img.complete && img.naturalWidth === 0)
        .map((img) => img.getAttribute('src'));
    });
    expect(brokenImages).toEqual([]);

    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth - window.innerWidth;
    });
    expect(overflow).toBeLessThanOrEqual(2);

    if (isMobile) {
      await expect(page.getByRole('navigation', { name: 'Mobile Navigation' })).toBeVisible();
    }

    await page.getByRole('button', { name: 'Switch Language' }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dir)).toBe('ltr');
    await page.getByRole('button', { name: 'Switch Language' }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dir)).toBe('rtl');

    const hadDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    await page.getByRole('button', { name: 'Toggle Theme' }).click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(!hadDark);

    expect(diag.pageErrors).toEqual([]);
    expect(diag.api500s).toEqual([]);
    expect(diag.consoleErrors).toEqual([]);
  });

  test('navigates across Live, Categories, Replays, Highlights, Search, Watch Gate, and Info pages', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/');

    await page.goto('/#/live');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('article').first()).toBeVisible();

    await page.goto('/#/categories');
    await expect(page.locator('h1')).toBeVisible();

    await page.goto('/#/replays');
    await expect(page.locator('h1')).toBeVisible();
    await page.goto('/#/highlights');
    await expect(page.locator('h1')).toBeVisible();

    await page.goto('/#/search');
    const searchInput = page.locator('input[type="search"]');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('CSPORTS');
    await expect(page.locator('article').first()).toBeVisible();

    await page.locator('article [role="button"]').first().click();
    await expect(page).toHaveURL(/#\/watch\//);
    await expect(page.locator('h1')).toBeVisible();

    for (const infoRoute of ['about', 'faq', 'privacy', 'terms', 'contact']) {
      await page.goto(`/#/${infoRoute}`);
      await expect(page.locator('h1')).toBeVisible();
    }

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);

    expect(diag.pageErrors).toEqual([]);
    expect(diag.api500s).toEqual([]);
  });

  test('backend API health, security headers, input validation, and auth boundaries', async ({
    request,
  }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    const healthJson = await health.json();
    expect(healthJson.ok).toBe(true);
    expect(healthJson.wsPath).toBe('/ws');

    expect(health.headers()['x-content-type-options']).toBe('nosniff');
    expect(health.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');

    const missing = await request.get('/api/does-not-exist');
    expect(missing.status()).toBe(404);
    expect(missing.headers()['content-type']).toContain('application/json');

    expect((await request.get('/api/profile')).status()).toBe(401);
    expect((await request.get('/api/favorites')).status()).toBe(401);
    expect((await request.get('/api/history')).status()).toBe(401);
    expect((await request.get('/api/admin/overview')).status()).toBe(401);
    expect((await request.get('/api/channels/csports-1-hd/stream')).status()).toBe(401);

    const sqli = await request.get(`/api/channels?q=${encodeURIComponent("' OR '1'='1; DROP TABLE users;--")}`);
    expect(sqli.status()).toBe(200);
    const sqliJson = await sqli.json();
    expect(Array.isArray(sqliJson.channels)).toBe(true);

    if (!process.env['E2E_SKIP_MUTATIONS']) {
      const uniq = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const email = `e2e_${uniq}@csports-test.local`;
      const reg = await request.post('/api/auth/register', {
        data: {
          fullName: 'Playwright Tester',
          email,
          password: 'StrongPassword123!',
          country: 'SA',
          preferredLang: 'en',
        },
      });
      expect(reg.status()).toBe(201);
      const regJson = await reg.json();
      expect(regJson.token).toBeTruthy();
      expect(regJson.user.role).toBe('user');

      const adminDenied = await request.get('/api/admin/overview', {
        headers: { Authorization: `Bearer ${regJson.token}` },
      });
      expect(adminDenied.status()).toBe(403);

      if (regJson.verificationPreviewCode) {
        const ver = await request.post('/api/auth/verify-email', {
          headers: { Authorization: `Bearer ${regJson.token}` },
          data: { code: regJson.verificationPreviewCode },
        });
        expect(ver.status()).toBe(200);

        const streamRes = await request.get('/api/channels/csports-1-hd/stream', {
          headers: { Authorization: `Bearer ${regJson.token}` },
        });
        expect(streamRes.status()).toBe(200);
        const streamData = await streamRes.json();
        expect(streamData.streamUrl).toMatch(/^https?:\/\//);
      }

      const logoutRes = await request.post('/api/auth/logout', {
        headers: { Authorization: `Bearer ${regJson.token}` },
      });
      expect(logoutRes.status()).toBe(200);

      const postLogoutProfile = await request.get('/api/profile', {
        headers: { Authorization: `Bearer ${regJson.token}` },
      });
      expect(postLogoutProfile.status()).toBe(401);
    }
  });

  test('authenticated UI workflow: sign in modal, verification, profile, WebSocket, and video player mount', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium' || Boolean(process.env['E2E_SKIP_MUTATIONS']), 'Runs on Chromium local/staging');

    const diag = attachDiagnostics(page);
    const uniq = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const email = `ui_${uniq}@csports-test.local`;

    await page.goto('/');

    const wsConnected = await page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
          const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
          const timer = setTimeout(() => {
            ws.close();
            resolve(false);
          }, 5000);
          ws.onopen = () => {
            clearTimeout(timer);
            ws.close();
            resolve(true);
          };
          ws.onerror = () => {
            clearTimeout(timer);
            resolve(false);
          };
        }),
    );
    expect(wsConnected).toBe(true);

    const dir = await page.evaluate(() => document.documentElement.dir);
    if (dir === 'rtl') {
      await page.getByRole('button', { name: 'Switch Language' }).click();
    }

    await page.getByRole('button', { name: 'Sign In' }).click();
    await page.getByRole('button', { name: 'Register' }).click();

    await page.getByPlaceholder('Full Name').fill('UI E2E Viewer');
    await page.getByPlaceholder('Email Address').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill('ViewerPass123!');
    await page.getByRole('button', { name: 'Create Account & Enter' }).click();

    const noticeBox = page.locator('text=/Account created and signed in\\. Email verification code:/');
    await expect(noticeBox).toBeVisible();
    const noticeText = (await noticeBox.textContent()) || '';
    const codeMatch = noticeText.match(/(\d{6})/);

    await page.getByRole('button', { name: 'Continue to platform' }).click();

    if (codeMatch) {
      const code = codeMatch[1];
      await page.goto('/#/account');
      await page.getByRole('button', { name: 'Security' }).click();
      await page.getByPlaceholder('Enter 6-digit verification code').fill(code);
      await page.getByRole('button', { name: 'Verify Email' }).click();
      await expect(page.locator('text=Email Verified').first()).toBeVisible();

      await page.goto('/#/watch/csports-1-hd');
      await expect(page.locator('video')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Fullscreen' })).toBeVisible();
    } else {
      await page.goto('/#/watch/csports-1-hd');
      await expect(page.getByRole('heading', { name: /Email Verification Required/i })).toBeVisible();
    }

    expect(diag.pageErrors).toEqual([]);
    expect(diag.api500s).toEqual([]);
  });
});
