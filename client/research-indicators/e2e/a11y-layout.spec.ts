// @akili-spec institutional-performance/kpi-reporting T-16 — NFR-RPT-004 (DC-4, DC-5): axe scan of S1 and S2 and rendered geometry at 1024 / 1440 px.
// Each check runs on the REAL server's data and on a richer stubbed state (the Dev DB holds one published KPI-year).
// KZ-017, what this cannot reach: axe finds ~a third of WCAG issues and cannot judge contrast over the progress bar or tinted chips
// (background-image / opacity cases are reported "incomplete"), nor keyboard order. Those stay the owner's human check at the HITL.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test, expect, HOME } from './fixtures';
import { ReportingFake, UNITS } from './reporting-fake';

/**
 * FINDINGS REPORTED TO THE LEADER, not fixed here (T-16 allows no production change): axe flags the PrimeNG <p-select> PLACEHOLDER text
 * as serious color-contrast on S1 (#homeArea, #homeDimension) and on S2 for an editor with no department picked (#reportUnit).
 * They are excluded from the assertion so the rest of the scan can gate; they are still printed on every run (KNOWN-DEFECT lines).
 * Remove an entry when its placeholder is fixed; every other serious/critical finding in the owned screen fails the test.
 */
const KNOWN_PLACEHOLDER_CONTRAST = ['#homeArea', '#homeDimension', '#reportUnit'];

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/**
 * Two scans. The ASSERTED one is scoped to the screen this spec owns (`scope`: .report-home / .kpi-page). The WHOLE-page one also covers the
 * platform shell (sidebar, header), which is not part of kpi-reporting: its findings are logged for the Leader, not asserted.
 */
async function scan(page: Page, label: string, scope: string) {
  const width = page.viewportSize()?.width;
  const run = async (include?: string) => {
    const builder = new AxeBuilder({ page }).withTags(TAGS);
    return (include ? builder.include(include) : builder).analyze();
  };
  const summarize = (r: Awaited<ReturnType<typeof run>>) =>
    r.violations
      .map(
        v =>
          `${v.impact}:${v.id}[${v.nodes
            .map(n => n.target.join(' '))
            .slice(0, 4)
            .join(' | ')}]`
      )
      .join('; ') || 'none';
  const whole = await run();
  const scoped = await run(scope);
  const isKnown = (v: (typeof scoped.violations)[number]) =>
    v.id === 'color-contrast' && v.nodes.every(n => n.target.length === 1 && KNOWN_PLACEHOLDER_CONTRAST.includes(String(n.target[0])));
  const seriousOrCritical = scoped.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  const blocking = seriousOrCritical.filter(v => !isKnown(v));
  for (const v of seriousOrCritical.filter(isKnown))
    console.log(`KNOWN-DEFECT ${label} @${width}: ${v.impact}:${v.id} ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  console.log(
    `AXE ${label} @${width} scoped(${scope}): serious/critical=${blocking.length} :: ${summarize(scoped)}; incomplete=[${scoped.incomplete.map(i => i.id).join(', ')}]`
  );
  console.log(
    `AXE ${label} @${width} whole page (not asserted, shell): serious/critical=${whole.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').length} :: ${summarize(whole)}`
  );
  return blocking;
}

interface Geometry {
  viewport: number;
  /** Every ancestor of the screen that scrolls or clips sideways (plus <html>), with how much wider its content is than its box. */
  pageScrollers: { who: string; clientWidth: number; scrollWidth: number }[];
  tableWidth: number | null;
  /** The nearest ancestor of the table (up to the container) that clips or scrolls horizontally. */
  scrollerClientWidth: number | null;
  scrollerScrollWidth: number | null;
  scrollerRight: number | null;
  scrollerOverflowX: string | null;
  offenders: string[];
}

/** Rendered measurement. `wrapSelector` is the table's own container (null on S2, which has none). */
async function geometry(page: Page, rootSelector: string, wrapSelector: string | null): Promise<Geometry> {
  return page.evaluate(
    ({ rootSelector, wrapSelector }) => {
      const vw = window.innerWidth;
      const wrap = wrapSelector ? (document.querySelector(wrapSelector) as HTMLElement | null) : null;
      const table = wrap?.querySelector('table') ?? null;
      let scroller: HTMLElement | null = null;
      for (let el = table?.parentElement ?? null; el && wrap?.contains(el) !== false; el = el.parentElement) {
        if (getComputedStyle(el).overflowX !== 'visible') {
          scroller = el;
          break;
        }
        if (el === wrap) break;
      }
      // The platform shell does NOT let <html> scroll sideways: measured on S1, `div.content` has overflow-x:auto and <html>.scrollWidth
      // stays at the viewport even when content is 2000 px wide, so document.documentElement.scrollWidth cannot see a page overflow.
      // The page-overflow property is therefore read on the real scroller/clipper: any ancestor with overflow-x != visible, plus <html>.
      const pageScrollers: { who: string; clientWidth: number; scrollWidth: number }[] = [];
      for (let el: HTMLElement | null = document.querySelector(rootSelector); el; el = el.parentElement) {
        if (el === document.documentElement || getComputedStyle(el).overflowX !== 'visible')
          pageScrollers.push({
            who: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`,
            clientWidth: el.clientWidth,
            scrollWidth: el.scrollWidth
          });
      }
      const offenders: string[] = [];
      document.querySelectorAll(`${rootSelector} *`).forEach(el => {
        if (wrap?.contains(el)) return; // the table may overflow, but only inside its container
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const style = getComputedStyle(el);
        if (style.position === 'fixed' || style.visibility === 'hidden' || el.closest('.sr-only')) return;
        if (r.right > vw + 1 || r.left < -1)
          offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} right=${Math.round(r.right)}`);
      });
      return {
        viewport: vw,
        pageScrollers,
        tableWidth: table ? Math.round(table.getBoundingClientRect().width) : null,
        scrollerClientWidth: scroller?.clientWidth ?? null,
        scrollerScrollWidth: scroller?.scrollWidth ?? null,
        scrollerRight: scroller ? Math.round(scroller.getBoundingClientRect().right) : null,
        scrollerOverflowX: scroller ? getComputedStyle(scroller).overflowX : null,
        offenders: offenders.slice(0, 10)
      };
    },
    { rootSelector, wrapSelector }
  );
}

function assertFits(g: Geometry, label: string) {
  console.log(`GEOMETRY ${label}: ${JSON.stringify(g)}`);
  for (const s of g.pageScrollers)
    expect(
      s.scrollWidth,
      `${label}: ${s.who} (a scrolling/clipping ancestor of the screen) must not hold content wider than its box`
    ).toBeLessThanOrEqual(s.clientWidth);
  expect(g.offenders, `${label}: nothing outside the table container may pass the viewport`).toEqual([]);
  if (g.tableWidth !== null) {
    if (g.scrollerRight === null) {
      expect(g.tableWidth, `${label}: a table with no scrolling container must fit the viewport`).toBeLessThanOrEqual(g.viewport);
    } else {
      expect(g.scrollerRight, `${label}: the table's scroll container itself fits the viewport`).toBeLessThanOrEqual(g.viewport);
      // The table may be wider than its container, but only if the container scrolls it (scrollWidth > clientWidth is allowed there).
      if (g.tableWidth > (g.scrollerClientWidth ?? 0) + 1) {
        expect(['auto', 'scroll']).toContain(g.scrollerOverflowX);
        expect(g.scrollerScrollWidth ?? 0).toBeGreaterThan(g.scrollerClientWidth ?? 0);
      }
    }
  }
}

test.describe('NFR-RPT-004 · accessibility scan and layout', () => {
  test('S1 home, real data: axe has no serious/critical violation; the page fits the viewport', async ({ page, app }) => {
    await app.open(HOME);
    await expect(page.getByTestId('home-tiles')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('kpi-row').first()).toBeVisible();
    expect(await scan(page, 'S1-real', '.report-home')).toEqual([]);
    assertFits(await geometry(page, '.report-home', '[data-testid=table-scroll]'), 'S1-real');
  });

  test('S2 KPI page, real data: axe has no serious/critical violation; the page fits the viewport', async ({ page, app }) => {
    await app.open(HOME);
    await expect(page.getByTestId('kpi-row').first()).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('kpi-row').first().click();
    await expect(page.getByTestId('other-departments')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    expect(await scan(page, 'S2-real', '.kpi-page')).toEqual([]);
    assertFits(await geometry(page, '.kpi-page', null), 'S2-real');
  });

  test('S1 home, stubbed (4 KPIs, all-departments tiles): axe and geometry', async ({ page, app }) => {
    await new ReportingFake({ isEditor: true, myUnitIds: [] }).install(page);
    await app.open(HOME);
    await expect(page.getByTestId('kpi-row')).toHaveCount(4);
    expect(await scan(page, 'S1-stub', '.report-home')).toEqual([]);
    assertFits(await geometry(page, '.report-home', '[data-testid=table-scroll]'), 'S1-stub');
  });

  test('S2 KPI page, stubbed member edit form with progress bar and other-department cards: axe and geometry', async ({ page, app }) => {
    await new ReportingFake({ isEditor: false, myUnitIds: [UNITS.POD.id] }).install(page);
    await app.open(`${HOME}/2026/3`);
    await expect(page.getByTestId('report-fields')).toBeVisible();
    await expect(page.getByTestId('other-card')).toHaveCount(2);
    expect(await scan(page, 'S2-stub', '.kpi-page')).toEqual([]);
    assertFits(await geometry(page, '.kpi-page', null), 'S2-stub');
  });
});
