import { expect, test, type Page } from "@playwright/test";
import { FIXTURE_PORTS } from "./ports.ts";

// Runs against a test-only server holding ten TEST doubles: keys B for slots 1–8, pending for 9–10.
test.describe.configure({ mode: "serial" });

const baseFor = (project: string) => `http://127.0.0.1:${FIXTURE_PORTS[project]}`;
const DAY = "2026-12-28";

async function quizState(page: Page, base: string) {
  return (await page.request.get(`${base}/api/quiz`)).json();
}

test("opening the tab reveals nothing until Start", async ({ page }, info) => {
  const base = baseFor(info.project.name);
  await page.goto(`${base}/#/question-papers`);
  await expect(page.getByRole("button", { name: "Start today’s 10" })).toBeVisible();
  expect(await page.content()).not.toContain("TEST_ONLY_STEM");
  await page.reload();
  expect(await quizState(page, base)).toMatchObject({ day: DAY, status: "ready", shown: 0 });
});

test("a synthetic ten: six right, two wrong, two pending → 75%", async ({ page }, info) => {
  const base = baseFor(info.project.name);
  const reveals: Record<string, unknown>[] = [];
  page.on("response", async (r) => {
    if (r.url().endsWith("/api/quiz/reveal")) reveals.push(await r.json());
  });

  await page.goto(`${base}/#/question-papers`);
  await page.getByRole("button", { name: "Start today’s 10" }).click();

  const plan: Record<number, "B" | "A" | "C"> = { 1: "B", 2: "B", 3: "B", 4: "B", 5: "B", 6: "B", 7: "A", 8: "A", 9: "C", 10: "C" };
  for (let slot = 1; slot <= 10; slot++) {
    const heading = page.getByRole("heading", { name: `Question ${slot} of 10` });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();

    // Nothing about the answer or later questions exists before submitting.
    const submit = page.getByRole("button", { name: "Submit answer" });
    await expect(submit).toBeDisabled();
    const html = await page.content();
    expect(html).not.toContain(`TEST_ONLY_STEM_${String(slot + 1).padStart(2, "0")}`);
    expect(html).not.toContain("Official answer");
    const payload = reveals.at(-1)!;
    expect(payload.slot).toBe(slot);
    expect(JSON.stringify(payload)).not.toMatch(/"key"|correctChoice|verdict/);
    expect(payload.attempt).toBeNull();

    const radio = (c: string) => page.getByRole("radio", { name: new RegExp(`^${c}\\.`) });
    if (slot === 1) {
      await radio("A").check(); // change of mind before submitting is allowed
      await radio("B").check();
      await submit.click();
    } else if (slot === 9) {
      await radio("A").focus(); // keyboard only: arrows move the choice, Enter submits
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await expect(radio("C")).toBeChecked();
      await page.keyboard.press("Enter");
    } else {
      await radio(plan[slot]).check();
      await submit.click();
    }

    if (slot <= 6) await expect(page.getByText("Correct.")).toBeVisible();
    else if (slot <= 8) await expect(page.getByText("Not correct.")).toBeVisible();
    else await expect(page.getByText("Key pending")).toBeVisible();
    await expect(page.getByText("Book explanation unavailable.")).toBeVisible();
    await expect(radio(plan[slot])).toBeDisabled();

    if (slot === 1) {
      await expect(page.getByRole("link", { name: /Read the original paper · p\. 3/ })).toBeVisible();
      const pdf = await page.request.get(`${base}/api/quiz/paper/1`);
      expect(pdf.headers()["content-type"]).toContain("application/pdf");
    }

    if (slot === 5) {
      // Reload midway: the same item and saved answer come back, nothing is counted twice.
      await page.reload();
      await expect(page.getByRole("heading", { name: "Question 5 of 10" })).toBeVisible();
      await expect(page.getByText("Correct.")).toBeVisible();
      expect(await quizState(page, base)).toMatchObject({ status: "answered", slot: 5, shown: 5 });
    }

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    if (slot < 10) await page.getByRole("button", { name: "Next question" }).click();
  }

  await expect(page.getByRole("button", { name: "Next question" })).toHaveCount(0);
  await page.getByRole("button", { name: "View summary" }).click();
  const summary = page.getByRole("region", { name: "Today’s 10 are done" });
  const row = (label: string) => summary.locator("div", { has: page.locator("dt", { hasText: new RegExp(`^${label}`) }) }).locator("dd");
  await expect(row("Attempted")).toHaveText("10");
  await expect(row("Scored")).toHaveText("8");
  await expect(row("Correct")).toHaveText("6");
  await expect(row("Key pending")).toHaveText("2");
  await expect(row("Accuracy")).toHaveText("75%");

  // No eleventh question, and a changed answer is refused.
  expect((await page.request.post(`${base}/api/quiz/reveal`, { data: { day: DAY, slot: 11 } })).status()).toBe(400);
  expect((await page.request.post(`${base}/api/quiz/answer`, { data: { day: DAY, slot: 7, choice: "B" } })).status()).toBe(409);
  expect(await quizState(page, base)).toMatchObject({ shown: 10, summary: { attempted: 10, scored: 8, correct: 6, pending: 2 } });
});
