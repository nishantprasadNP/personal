import { expect, test } from "@playwright/test";
import { SCAN_PORTS } from "./ports.ts";

// Synthetic PYQ bank: labelled test images, every key is B.
test.describe.configure({ mode: "serial" });

test("scan quiz: ten questions, reload, zoom, feedback and My Progress totals", async ({ page }, info) => {
  const base = `http://127.0.0.1:${SCAN_PORTS[info.project.name]}`;
  await page.goto(`${base}/#/question-papers`);
  await page.getByRole("button", { name: "Start today’s 10" }).click();
  for (let slot = 1; slot <= 10; slot++) {
    await expect(page.getByRole("heading", { name: `Question ${slot} of 10` })).toBeFocused();
    const image = page.getByRole("img", { name: /Scan of the original question/ });
    await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(758);
    expect(await page.content()).not.toMatch(/TEST_TOPIC|TEST_FOCUS|Official answer/);
    if (slot === 1) {
      const before = (await image.boundingBox())!.width;
      await page.getByRole("button", { name: "Zoom in" }).click();
      expect((await image.boundingBox())!.width).toBeGreaterThan(before * 1.4);
      await page.reload();
      await expect(page.getByRole("heading", { name: "Question 1 of 10" })).toBeVisible();
    }
    const radio = page.getByRole("radio", { name: slot <= 6 ? /^B\./ : /^A\./ });
    await radio.focus();
    await page.keyboard.press("Space");
    await page.getByRole("button", { name: "Submit answer" }).click();
    await expect(page.getByText(slot <= 6 ? "Correct." : "Not correct.", { exact: true })).toBeVisible();
    await expect(page.getByText(`TEST_TOPIC_${slot}.`)).toBeVisible();
    await expect(page.getByRole("link", { name: /Official UPSC answer key: 2025 Prelims GS I, Series A/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (slot === 1) await page.screenshot({ path: `test-results/scan-${info.project.name}.png`, fullPage: true });
    if (slot < 10) await page.getByRole("button", { name: "Next question" }).click();
  }
  await page.getByRole("button", { name: "View summary" }).click();
  await expect(page.getByRole("region", { name: "Today’s 10 are done" })).toContainText("60%");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My Progress" }).click();
  const totals = page.getByRole("complementary", { name: "Study totals" });
  await expect(totals).toContainText("Questions opened10");
  await expect(totals).toContainText("6 of 10 scored");
  await expect(totals).toContainText("60%");
  await page.screenshot({ path: `test-results/progress-${info.project.name}.png`, fullPage: true });
});

test("source scans are collapsed, filter by source, stage and year, and count nothing", async ({ page }, info) => {
  const base = `http://127.0.0.1:${SCAN_PORTS[info.project.name]}`;
  const before = await (await page.request.get(`${base}/api/progress`)).json();
  await page.goto(`${base}/#/question-papers`);
  await expect(page.getByLabel("Stage")).toHaveCount(0);
  await page.getByText("Browse source scans").click();
  await expect(page.getByText("Scan 1 of 3")).toBeVisible();
  await page.getByLabel("Year").selectOption({ label: "Unknown" });
  await expect(page.getByText("Scan 1 of 2")).toBeVisible();
  await page.getByLabel("Stage").selectOption("Mains");
  await expect(page.getByText("Scan 1 of 1")).toBeVisible();
  await page.getByRole("combobox", { name: "Source" }).selectOption({ label: "Topicwise" });
  await expect(page.getByText("No scans match these filters.")).toBeVisible();
  await page.getByLabel("Year").selectOption({ label: "2016" });
  await expect(page.getByRole("img", { name: /2016 · Mains GS II · exam paper page 2/ })).toBeVisible();
  await page.screenshot({ path: `test-results/viewer-${info.project.name}.png`, fullPage: true });
  expect(await (await page.request.get(`${base}/api/progress`)).json()).toEqual(before);
});

test("missing papers: setup help and a retry inside the tab", async ({ page }) => {
  await page.goto("/#/question-papers");
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("alert")).toContainText("The folder was not found.");
});

test("the page drops yesterday's question when the local day changes", async ({ page }, info) => {
  const base = `http://127.0.0.1:${SCAN_PORTS[info.project.name]}`;
  await page.clock.install({ time: new Date("2026-12-28T23:59:50+05:30") });
  await page.goto(`${base}/#/question-papers`);
  await expect(page.getByRole("heading", { name: "Question 10 of 10" })).toBeVisible();
  await page.route("**/api/today", () => {}); // the server has not answered yet
  await page.clock.runFor(15_000);
  await expect(page.getByRole("heading", { name: "Question 10 of 10" })).toHaveCount(0);
});
