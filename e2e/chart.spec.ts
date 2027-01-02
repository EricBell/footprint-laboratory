import { expect, test } from '@playwright/test';

/** Session 1 at 14:29:14, the moment of Figure 1. */
const SECOND = 17_954;

test('the chart looks as it did', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // The dates and the playback position follow the clock, so it is faked.
  await page.clock.install({ time: new Date('2027-01-04T12:00:00') });
  await page.goto('/');

  const start = page.getByRole('button', { name: 'Start' });
  await expect(async () => {
    await page.clock.runFor(200);
    await expect(start).toBeEnabled({ timeout: 100 });
  }).toPass({ timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready);

  await start.click();
  await page.clock.fastForward(SECOND * 1000);
  await page.clock.runFor(1500);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.clock.runFor(1500);

  expect(errors).toEqual([]);
  await expect(page).toHaveScreenshot('chart.png', {
    // The version numbers change with every release.
    mask: [page.locator('.versions')],
  });
});
