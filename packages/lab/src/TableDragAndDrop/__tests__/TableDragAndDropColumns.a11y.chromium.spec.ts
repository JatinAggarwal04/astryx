// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file TableDragAndDropColumns.a11y.chromium.spec.ts
 * @input The Lab/TableDragAndDropColumns stories in a built Storybook, driven
 *   by a real Chromium mouse, keyboard and touch input (CDP)
 * @output Browser evidence that a column drags sideways by its header's
 *   handle: its cells dim, a preview of them follows the pointer, a line
 *   marks the drop, and the columns move once, at the drop. A drag near the
 *   scroll area's edge scrolls it and drops past the columns mounted at its
 *   start. Reorder mode moves a column by keyboard, mirrored in
 *   right-to-left, keeps the focus on its handle and in view, and announces
 *   each place. Kept, pinned and windowed columns compose with it
 * @position Chromium proof for Lab's useTableDragAndDropColumns
 */

import {expect, test, type Page} from '@astryxdesign/a11y-spec/playwright';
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

test.use({viewport: {width: 1000, height: 700}});

const ROOT = '#storybook-root';

async function openStory(page: Page, id: string, globals = '') {
  await page.goto(
    `${storybook.origin}/iframe.html?id=${id}&viewMode=story${globals}`,
  );
  await expect(
    page.locator(`${ROOT} button[aria-label^="Reorder "]`).first(),
  ).toBeVisible();
}

const handleOf = (page: Page, name: string) =>
  page.locator(`${ROOT} button[aria-label="Reorder ${name}"]`);

/** Everything the page's live regions say right now. */
const announced = async (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('[aria-live], [role="status"]'))
      .map(region => region.textContent ?? '')
      .join(' | '),
  );

/** The header cells' text and inline edges, in the DOM's order. */
const headers = async (page: Page) =>
  page.evaluate(
    root =>
      Array.from(document.querySelectorAll(`${root} thead th`)).map(cell => {
        const box = cell.getBoundingClientRect();
        return {
          text: cell.textContent?.trim() ?? '',
          left: Math.round(box.left),
          right: Math.round(box.right),
        };
      }),
    ROOT,
  );

/** The insertion line's inline position, or null while it is hidden. */
const lineAt = async (page: Page) =>
  page.evaluate(root => {
    const line = document.querySelector(`${root} table`)
      ?.previousElementSibling as HTMLElement | null;
    if (line == null || line.hidden) {
      return null;
    }
    const box = line.getBoundingClientRect();
    return {center: Math.round(box.left + box.width / 2), height: box.height};
  }, ROOT);

const scrollAreaOf = (page: Page) => page.locator(`${ROOT} [role="group"]`);

test('a mouse drags a column by its handle: a line marks the drop between two header cells, and the columns move once, at the drop', async ({
  page,
}) => {
  await openStory(page, 'lab-tabledraganddropcolumns--default');
  const before = await headers(page);
  expect(before.map(cell => cell.text)).toEqual([
    'Task',
    'Owner',
    'Status',
    'Due',
    'Points',
  ]);
  const box = await handleOf(page, 'Owner').boundingBox();
  if (box == null) {
    throw new Error('The Owner handle must render.');
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y, {steps: 3});
  await page.mouse.move(x + 300, y, {steps: 10});
  // The line stands at the end edge of Due, the column the drop passes.
  const line = await lineAt(page);
  expect(line?.center).toBeGreaterThanOrEqual(before[3].right - 2);
  expect(line?.center).toBeLessThanOrEqual(before[3].right + 2);
  expect(line?.height).toBeGreaterThan(150);
  // Nothing moves until the drop.
  await expect(page.getByTestId('order')).toHaveText(
    'title owner status due points',
  );
  await page.mouse.up();
  await expect(page.getByTestId('order')).toHaveText(
    'title status due owner points',
  );
  expect((await headers(page)).map(cell => cell.text)).toEqual([
    'Task',
    'Status',
    'Due',
    'Owner',
    'Points',
  ]);
  expect(await lineAt(page)).toBeNull();
  await expect
    .poll(() => announced(page))
    .toContain('Dropped, position 4 of 5');
});

test('a drag released back on its handle drops the column in its place and turns on no reorder mode', async ({
  page,
}) => {
  await openStory(page, 'lab-tabledraganddropcolumns--default');
  const handle = handleOf(page, 'Owner');
  const box = await handle.boundingBox();
  if (box == null) {
    throw new Error('The Owner handle must render.');
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, {steps: 6});
  await page.mouse.move(x, y, {steps: 6});
  // The release on the handle also clicks it.
  await page.mouse.up();
  await expect
    .poll(() => announced(page))
    .toContain('Dropped, position 2 of 5');
  await expect(handle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('order')).toHaveText(
    'title owner status due points',
  );
});

test("a drag dims the column's cells and moves a preview of them, with their widths and row heights, with the pointer; the drop removes it", async ({
  page,
}) => {
  await openStory(page, 'lab-tabledraganddropcolumns--default');
  const box = await handleOf(page, 'Owner').boundingBox();
  if (box == null) {
    throw new Error('The Owner handle must render.');
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y, {steps: 3});
  const start = await page.evaluate(
    root =>
      document.querySelectorAll(`${root} table`)[1]?.getBoundingClientRect()
        .left ?? null,
    ROOT,
  );
  await page.mouse.move(x + 112, y, {steps: 10});
  const during = await page.evaluate(root => {
    const [table, preview] = Array.from(
      document.querySelectorAll<HTMLTableElement>(`${root} table`),
    );
    const header = Array.from(table.tHead?.rows[0].cells ?? []).find(cell =>
      cell.textContent?.includes('Owner'),
    );
    if (preview == null || header == null) {
      return null;
    }
    const source = Array.from(table.rows).map(
      row => row.cells[header.cellIndex],
    );
    return {
      hidden: preview.getAttribute('aria-hidden'),
      inert: preview.inert,
      opacity: getComputedStyle(preview).opacity,
      left: preview.getBoundingClientRect().left,
      text: Array.from(preview.rows).map(row => row.textContent?.trim()),
      sourceText: source.map(cell => cell.textContent?.trim()),
      widths: Array.from(preview.rows).map(row =>
        Math.round(row.cells[0].getBoundingClientRect().width),
      ),
      sourceWidths: source.map(cell =>
        Math.round(cell.getBoundingClientRect().width),
      ),
      heights: Array.from(preview.rows).map(row =>
        Math.round(row.getBoundingClientRect().height),
      ),
      sourceHeights: source.map(cell =>
        Math.round(cell.parentElement?.getBoundingClientRect().height ?? 0),
      ),
      sourceOpacity: source.map(cell => getComputedStyle(cell).opacity),
    };
  }, ROOT);
  expect(during).not.toBeNull();
  expect(during?.hidden).toBe('true');
  expect(during?.inert).toBe(true);
  expect(during?.opacity).toBe('0.6');
  expect(during?.text).toEqual(during?.sourceText);
  expect(during?.widths).toEqual(during?.sourceWidths);
  expect(during?.heights).toEqual(during?.sourceHeights);
  expect(new Set(during?.sourceOpacity)).toEqual(new Set(['0.6']));
  // It follows the pointer's 100 px.
  expect((during?.left ?? 0) - (start ?? 0)).toBeCloseTo(100, -1);
  await page.mouse.up();
  await expect(page.locator(`${ROOT} table`)).toHaveCount(1);
  const after = await page.evaluate(root => {
    const table = document.querySelector<HTMLTableElement>(`${root} table`);
    return Array.from(table?.rows ?? []).flatMap(row =>
      Array.from(row.cells).map(cell => getComputedStyle(cell).opacity),
    );
  }, ROOT);
  expect(new Set(after)).toEqual(new Set(['1']));
});

test('reorder mode moves a column by keyboard, keeps the focus on its handle, shows the hint and a line at the edge it came in through, and announces each place', async ({
  page,
}) => {
  await openStory(page, 'lab-tabledraganddropcolumns--default');
  const handle = handleOf(page, 'Owner');
  await handle.focus();
  await page.keyboard.press('Space');
  await expect(handle).toHaveAttribute('aria-pressed', 'true');
  for (const name of ['Move left', 'Move right', 'Done']) {
    await expect(page.getByRole('button', {name, exact: true})).toBeVisible();
  }
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('order')).toHaveText(
    'title status owner due points',
  );
  await expect(handle).toBeFocused();
  await expect
    .poll(() => announced(page))
    .toContain('Owner, position 3 of 5, after Status, before Due');
  const owner = (await headers(page))[2];
  expect((await lineAt(page))?.center).toBeLessThanOrEqual(owner.left + 2);
  // The hint's Move right does what the key does.
  await page.getByRole('button', {name: 'Move right', exact: true}).click();
  await expect(page.getByTestId('order')).toHaveText(
    'title status due owner points',
  );
  await expect(handle).toBeFocused();
  // A move toward the start moves the focused cell itself.
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('order')).toHaveText(
    'title status owner due points',
  );
  await expect(handle).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(handle).toHaveAttribute('aria-pressed', 'false');
  expect(await lineAt(page)).toBeNull();
  await expect
    .poll(() => announced(page))
    .toContain('Done, Owner at position 4 of 5');
});

test('in right-to-left, Left moves a column toward the end', async ({page}) => {
  await openStory(
    page,
    'lab-tabledraganddropcolumns--default',
    '&globals=direction:rtl',
  );
  const handle = handleOf(page, 'Owner');
  await handle.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('order')).toHaveText(
    'title status owner due points',
  );
  // Owner sits to the left of Status, which is before it in the order.
  const cells = await headers(page);
  const status = cells.find(cell => cell.text === 'Status');
  const owner = cells.find(cell => cell.text === 'Owner');
  expect(owner?.right).toBeLessThanOrEqual((status?.left ?? 0) + 1);
});

test('with column settings, a pinned column the reorderable keeps bounds the moves and stays pinned, and the selection column takes no part', async ({
  page,
}) => {
  await openStory(
    page,
    'lab-tabledraganddropcolumns--with-column-settings-selection-and-pinned-column',
  );
  await expect(
    page.locator(`${ROOT} button[aria-label="Reorder Task"]`),
  ).toHaveCount(0);
  const handle = handleOf(page, 'Status');
  await handle.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => announced(page)).toContain("Can't move past Task");
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('order')).toHaveText('title due status points');
  await expect
    .poll(() => announced(page))
    .toContain('Status, position 3 of 4, after Due, before Points');
  await page.keyboard.press('Escape');
  const task = page.locator(`${ROOT} thead th`, {hasText: 'Task'});
  const pinnedAt = (await task.boundingBox())?.x;
  await scrollAreaOf(page).evaluate(area => {
    area.scrollLeft = 200;
  });
  await expect
    .poll(() => scrollAreaOf(page).evaluate(area => area.scrollLeft))
    .toBeGreaterThan(0);
  expect((await task.boundingBox())?.x).toBe(pinnedAt);
});

test('a handle the reorderable reveals shows while its header cell is hovered or holds the focus', async ({
  page,
}) => {
  await openStory(
    page,
    'lab-tabledraganddropcolumns--with-column-settings-selection-and-pinned-column',
  );
  const handle = handleOf(page, 'Status');
  await page.mouse.move(0, 400);
  await expect(handle).toHaveCSS('opacity', '0');
  await page.locator(`${ROOT} thead th`, {hasText: 'Status'}).hover();
  await expect(handle).toHaveCSS('opacity', '1');
  await page.mouse.move(0, 400);
  await expect(handle).toHaveCSS('opacity', '0');
  await handle.focus();
  await expect(handle).toHaveCSS('opacity', '1');
});

test('windowed columns stay windowed; reorder mode keeps a moving column in view and names unmounted neighbours, and a drag near the edge scrolls and drops past the columns mounted at its start', async ({
  page,
}) => {
  await openStory(page, 'lab-tabledraganddropcolumns--windowed-columns');
  const mounted = () => page.locator(`${ROOT} thead th`).count();
  expect(await mounted()).toBeLessThan(20);
  const handle = handleOf(page, 'Metric 2');
  await handle.focus();
  await page.keyboard.press('Enter');
  for (let move = 0; move < 9; move++) {
    await page.keyboard.press('ArrowRight');
  }
  await expect
    .poll(() => announced(page))
    .toContain(
      'Metric 2, position 11 of 60, after Metric 11, before Metric 12',
    );
  await expect(handle).toBeFocused();
  await expect(handle).toBeInViewport();
  await page.keyboard.press('Escape');
  expect(await mounted()).toBeLessThan(20);

  await scrollAreaOf(page).evaluate(area => {
    area.scrollLeft = 0;
  });
  const mountedAtStart = await mounted();
  const first = handleOf(page, 'Metric 1');
  const box = await first.boundingBox();
  const area = await scrollAreaOf(page).boundingBox();
  if (box == null || area == null) {
    throw new Error('The handle and the scroll area must render.');
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y, {steps: 3});
  await page.mouse.move(area.x + area.width - 8, y, {steps: 20});
  await expect
    .poll(() => scrollAreaOf(page).evaluate(element => element.scrollLeft))
    .toBeGreaterThan(600);
  await page.mouse.move(area.x + area.width / 2, y, {steps: 5});
  await page.mouse.up();
  await expect
    .poll(() => announced(page))
    .toMatch(/Dropped, position (\d+) of 60/);
  const position = Number(
    /Dropped, position (\d+) of 60/.exec(await announced(page))?.[1],
  );
  // Past the columns mounted when the drag began.
  expect(position).toBeGreaterThan(mountedAtStart);
  expect(await mounted()).toBeLessThan(20);
});

test.describe('on a touch screen', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: {width: 390, height: 844},
    deviceScaleFactor: 3,
  });

  test('a finger drags a column sideways by its handle', async ({
    context,
    page,
  }) => {
    await openStory(page, 'lab-tabledraganddropcolumns--default');
    // The Task column scrolls away, so the drag stays clear of the edges.
    await scrollAreaOf(page).evaluate(area => {
      area.scrollLeft = 240;
    });
    const box = await handleOf(page, 'Owner').boundingBox();
    const owner = await page
      .locator(`${ROOT} thead th`, {hasText: 'Owner'})
      .boundingBox();
    const status = await page
      .locator(`${ROOT} thead th`, {hasText: 'Status'})
      .boundingBox();
    if (box == null || owner == null || status == null) {
      throw new Error('The handle and the headers must render.');
    }
    const cdp = await context.newCDPSession(page);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      points: Array<{x: number; y: number}>,
    ) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(point => ({...point, id: 1})),
      });
    await touch('touchStart', [{x, y}]);
    // To the centre of Status, the place the drop takes.
    const distance = owner.width / 2 + status.width / 2;
    for (let step = 1; step <= 10; step++) {
      await touch('touchMove', [{x: x + (distance * step) / 10, y}]);
    }
    await expect(page.getByTestId('order')).toHaveText(
      'title owner status due points',
    );
    await touch('touchEnd', []);
    await expect(page.getByTestId('order')).toHaveText(
      'title status owner due points',
    );
  });
});
