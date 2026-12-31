import { expect, test, type Page } from "@playwright/test";
import { SCAN_PORTS } from "./ports.ts";

// Runs only with playwright.cloud.config.ts.
test("a hosted copy explains itself truthfully before any import", async ({ page }) => {
  await page.goto("/#/question-papers");
  await expect(page.getByText("run the import tool on your laptop, then check again")).toBeVisible();
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("alert")).toContainText("No papers have been imported into this private copy yet.");
  expect(await page.content()).not.toMatch(/on this\s+laptop/);
});

test("the hosted paper list is for reading only and opens problem pages", async ({ page }, info) => {
  await page.goto(`http://127.0.0.1:${SCAN_PORTS[info.project.name]}/#/question-papers`);
  await page.getByText("Past papers and answer keys").click();
  const row = page.getByRole("row", { name: /^2018/ });
  await expect(row).toContainText("Scored with your key");
  await expect(page.getByText("This is a private copy for reading.")).toBeVisible();
  for (const name of ["Add local PDF", "Read papers", "Add key"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
  await row.getByRole("button", { name: /^Check/ }).click();
  await page.getByRole("button", { name: /View PDF page 2/ }).click();
  const image = page.getByRole("img", { name: "2018 Prelims GS I, PDF page 2" });
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(500);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results-cloud/papers-${info.project.name}.png`, fullPage: true });
});

const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("the study timer starts, pauses and pauses itself when the page is hidden", async ({ page }) => {
  await page.goto("/#/progress");
  await page.getByRole("button", { name: /Start timer|Resume timer/ }).click();
  await expect(page.getByText(/Timer running/)).toBeVisible();
  await page.getByRole("link", { name: /Question Paper Notes|PYQs/ }).first().click();
  await page.getByRole("link", { name: /My Progress|Progress/ }).last().click();
  await page.getByRole("button", { name: "Pause timer" }).click(); // it kept running across tabs
  await page.getByRole("button", { name: /Start timer|Resume timer/ }).click();
  await expect(page.getByText(/Timer running/)).toBeVisible();
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await expect(page.getByText("Paused because this page was hidden.")).toBeVisible();
});

test("a book note opens its cited page and returns to the note", async ({ page }, info) => {
  await page.goto(`http://127.0.0.1:${SCAN_PORTS[info.project.name]}/#/book-notes`);
  const note = page.getByRole("article", { name: "TEST_TOPIC_1", exact: true });
  await expect(note.getByText("Label K means blue.")).toBeVisible({ timeout: 20_000 });
  const cite = note.getByRole("button", { name: /Open TEST BOOK, TEST EDITION, PDF page 2, printed page 1/ }).first();
  await cite.click();
  const image = page.getByRole("img", { name: /TEST BOOK, TEST EDITION, PDF page 2, printed page 1/ });
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Back to note" }).click();
  await expect(cite).toBeFocused();
  await page.getByLabel("Search your books").fill("red label");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("button", { name: "TEST BOOK, PDF page 2, printed page 1" })).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results-cloud/notes-${info.project.name}.png`, fullPage: true });
});

test("every story of the edition can be opened, and a typed summary joins the others", async ({ page }, info) => {
  const ai: string[] = [];
  page.on("request", (r) => { if (/prepare|discuss/.test(r.url())) ai.push(r.url()); });
  await page.goto(`http://127.0.0.1:${SCAN_PORTS[info.project.name]}/#/current-affairs`);
  const card = page.getByRole("region", { name: "Today’s edition" });
  const title = (name: string | RegExp) => card.getByRole("button", { name });
  await expect(card.getByText("28 December 2026")).toBeVisible();
  await expect(title(/TEST story number 1/)).toHaveAttribute("aria-expanded", "true");
  await expect(card.getByText("This is TEST answer 1.2 about nothing real.")).toBeVisible();
  await title(/TEST story number 2/).focus();
  await page.keyboard.press("Enter");
  await expect(card.getByText("What is TEST point 2.1?")).toBeVisible();
  await title(/TEST story number 1/).click(); // closes again
  await expect(card.getByText("This is TEST answer 1.2 about nothing real.")).toHaveCount(0);
  await expect(card.getByRole("link", { name: "Read Vision IAS article" })).toHaveAttribute("href", /item-2$/);
  await expect(card.getByText("14 stories available")).toBeVisible();
  await expect(card.getByRole("heading", { name: "More from this edition" })).toBeVisible();
  await title(/TEST brief number 14/).click();
  await expect(card.getByText("This is TEST brief answer 14.")).toBeInViewport();
  await expect(card.getByRole("link", { name: "Read Vision IAS short items page" })).toHaveAttribute("href", /also-in-news$/);
  await page.getByText("Add a Vision IAS summary").click();
  await page.getByLabel("Article link").fill("https://visionias.in/current-affairs/test/polity/test-item");
  await page.getByLabel("Short title").fill("TEST village assembly");
  await page.getByLabel(/Facts/).first().fill("The TEST assembly has 40 members.\nThe TEST assembly checks local plans.");
  await page.getByLabel(/my own words/).check();
  await page.getByRole("button", { name: "Save summary" }).click();
  await expect(card.getByText("15 stories available")).toBeVisible();
  await page.reload();
  for (const t of ["TEST story number 1", "TEST story number 2", "TEST brief number 14", "TEST village assembly"]) await expect(card.getByText(t, { exact: true })).toHaveCount(1);
  await title(/TEST village assembly/).click();
  await expect(card.getByText("The TEST assembly checks local plans.")).toBeVisible();
  await expect(card.getByText("Your own summary of the linked article.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Environment" }).last().click(); // the subject filter
  await expect(card.getByRole("article")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(card.getByRole("article")).toHaveCount(15);
  expect(ai).toEqual([]);
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results-cloud/news-${info.project.name}.png`, fullPage: true });
});

test("the daily briefing is read safely, keeps its date and survives a reload", async ({ page }, info) => {
  await page.goto(`http://127.0.0.1:${SCAN_PORTS[info.project.name]}/#/current-affairs`);
  await expect(page.getByText(/current affairs briefing is pending|briefing is ready/)).toBeVisible();
  const outside: string[] = [];
  page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1")) outside.push(r.url()); });
  if (await page.getByText("briefing is pending").isVisible()) {
    await expect(page.getByText("Last available briefing: none yet.")).toBeVisible();
    await page.getByRole("button", { name: "Refresh Current Affairs" }).click();
  }
  await expect(page.getByText("Today’s briefing is ready.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Individual topics could not be matched")).toBeVisible();
  const reader = page.getByRole("article", { name: "Briefing for 28 December 2026" });
  await expect(reader.getByRole("heading", { name: "FIXTURE village assembly" })).toBeVisible();
  await expect(reader.getByText("Vision IAS published it on 27 December 2026.")).toBeVisible();
  await expect(reader.getByRole("cell", { name: "Assembly" })).toBeVisible();
  await expect(reader.getByText("Forty, as the first section says.")).toBeHidden();
  await reader.getByText("Answers (tap to show)").click();
  await expect(reader.getByText("Forty, as the first section says.")).toBeVisible();
  await expect(reader.getByText("<u>not a tag</u>")).toBeVisible();
  await expect(reader.getByRole("link", { name: "outside" })).toHaveCount(0);
  await expect(reader.getByRole("link", { name: /visionias\.in\/current-affairs/ })).toHaveAttribute("rel", "noopener noreferrer");
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  expect(outside).toEqual([]);
  await page.screenshot({ path: `test-results-cloud/briefing-${info.project.name}.png`, fullPage: true });
});

test("every past question can be browsed and practised without touching progress", async ({ page }, info) => {
  const base = `http://127.0.0.1:${SCAN_PORTS[info.project.name]}`;
  const before = await (await page.request.get(`${base}/api/progress`)).json();
  await page.goto(`${base}/#/question-papers`);
  await page.getByText("Browse all past questions").click();
  await page.getByRole("button", { name: "Question 10", exact: true }).click();
  const image = page.getByRole("img", { name: /Original page 3 of UPSC 2018 Prelims GS I, with question 10/ });
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(758);
  expect(await page.content()).not.toMatch(/TEST_WHY/);
  await page.getByRole("article", { name: "2018 Prelims GS I question 10" }).getByRole("radio", { name: /^A\./ }).check({ force: true });
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText("The key says C.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Study explanation" })).toContainText("TEST_WHY_10");
  await page.screenshot({ path: `test-results-cloud/bank-${info.project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Question 3, dropped" }).click();
  await expect(page.getByText("Dropped by UPSC.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check answer" })).toHaveCount(0);
  await page.getByLabel("Exam paper").selectOption("Mains GS I");
  await expect(page.getByText("Mains question, for reading only.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check answer" })).toHaveCount(0);
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  expect(await (await page.request.get(`${base}/api/progress`)).json()).toEqual(before);
});
