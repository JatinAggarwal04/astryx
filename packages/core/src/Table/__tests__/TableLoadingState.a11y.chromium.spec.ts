// Copyright (c) Meta Platforms, Inc. and affiliates.
// @pr-a11y scope ^(packages/core/src/Table/|packages/core/src/Skeleton/|apps/storybook/stories/TableLoadingState\.stories)

/**
 * @file TableLoadingState.a11y.chromium.spec.ts
 * @input The built Table loading-state stories, in Chromium
 * @output Evidence that placeholder rows are hidden from the accessibility
 *   tree, that the table is busy, and that a placeholder row is as tall as a
 *   row of text
 * @position Real-engine proof for the placeholder rows; jsdom has no layout
 */

import {expect, test} from '@astryxdesign/a11y-spec/playwright';
import {
  DEFAULT_STORYBOOK_DIR,
  serveStorybook,
  type StaticServer,
} from '@astryxdesign/a11y-spec/storybook';

let storybook: StaticServer;
test.beforeAll(async () => {
  storybook = await serveStorybook(
    process.env.ASTRYX_STORYBOOK_DIR ?? DEFAULT_STORYBOOK_DIR,
  );
});
test.afterAll(async () => {
  await storybook?.close();
});

function storyUrl(id: string): string {
  return `${storybook.origin}/iframe.html?id=${id}&viewMode=story`;
}

test('placeholder rows are hidden, the table is busy, and each row is one text line tall', async ({
  page,
}) => {
  await page.goto(storyUrl('core-table-loading-state--reload-keeps-rows'));
  const loaded = page.getByRole('table');
  await expect(loaded.getByRole('row')).toHaveCount(5);
  const rowHeight = await loaded
    .locator('tbody > tr')
    .first()
    .evaluate(row => row.getBoundingClientRect().height);

  await page.goto(storyUrl('core-table-loading-state--loading-with-no-rows'));
  const table = page.getByRole('table');
  await expect(table).toHaveAttribute('aria-busy', 'true');
  // Only the header row is in the accessibility tree.
  await expect(table.getByRole('row')).toHaveCount(1);
  await expect(table.getByRole('columnheader')).toHaveCount(2);
  const placeholders = table.locator('tbody > tr[aria-hidden="true"]');
  await expect(placeholders).toHaveCount(5);
  const heights = await placeholders.evaluateAll(rows =>
    rows.map(row => row.getBoundingClientRect().height),
  );
  for (const height of heights) {
    expect(Math.abs(height - rowHeight)).toBeLessThanOrEqual(1);
  }
});
