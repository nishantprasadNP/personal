import { expect, test, type Page } from "@playwright/test";
import { SETUP_PORTS } from "./ports.ts";

// The real reader over synthetic PDFs. Every word in them is an invented TEST token.
test.describe.configure({ mode: "serial" });

async function add(page: Page, kind: string, year: string, series: string, file: string) {
  await page.getByRole("button", { name: "Add local PDF" }).click();
  const form = page.getByRole("form", { name: "Add local PDF" });
  await form.getByLabel("What is it?").selectOption(kind);
  await form.getByLabel("Exam year").selectOption(year);
  await form.getByRole("combobox", { name: "Booklet series" }).selectOption(series);
  await form.getByLabel("PDF in your papers folder").selectOption(file);
  await form.getByRole("button", { name: "Add this PDF" }).click();
  await expect(form).toHaveCount(0);
}

test("source panel: add a paper, see problems, then add the matching key", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const base = `http://127.0.0.1:${SETUP_PORTS[info.project.name]}`;
  await page.goto(`${base}/#/question-papers`);
  await expect(page.getByText(/^78 questions can be scored/)).toBeVisible();
  await page.getByText("Past papers and answer keys").click();
  await expect(page.getByRole("row", { name: /^2025/ })).toContainText("Checked and scored");

  await add(page, "prelims", "2018", "A", "test-2018-a.pdf");
  await add(page, "prelims", "2019", "A", "test-2019-b.pdf");
  await page.getByRole("button", { name: "Read papers" }).click();
  const paper = page.getByRole("row", { name: /^2018/ });
  await expect(paper).toContainText("Key needed", { timeout: 20_000 });
  await expect(page.getByRole("row", { name: /^2019/ })).toContainText("Check booklet series");
  await expect(page.getByText(/Another 99 can be practised/)).toBeVisible();

  await paper.getByRole("button", { name: /^Check 1 problems/ }).click();
  await page.getByRole("button", { name: /View PDF page 2/ }).click();
  const image = page.getByRole("img", { name: "2018 Prelims GS I, PDF page 2" });
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(500);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/setup-${info.project.name}.png`, fullPage: true });

  await add(page, "key", "2018", "A", "test-2018-key.pdf");
  await page.getByRole("button", { name: "Read papers" }).click();
  await expect(paper).toContainText("Scored with your key", { timeout: 20_000 });
  await expect(page.getByText(/^177 questions can be scored, from UPSC Prelims GS I 2018, 2025/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("the source API gives no answers or full paths and refuses unsafe input", async ({ request }, info) => {
  const base = `http://127.0.0.1:${SETUP_PORTS[info.project.name]}`;
  const text = await (await request.get(`${base}/api/papers/sources`)).text();
  expect(text).not.toMatch(/\/Users\/|\/private\/|\/tmp\/|TESTSTEM|"choice"/);
  const entry = { kind: "prelims", year: 2018, paper: "PRE_GS1", series: "A" };
  expect((await request.post(`${base}/api/papers/register`, { data: { ...entry, file: "../data/papers.pdf" } })).status()).toBe(400);
  expect((await request.post(`${base}/api/papers/register`, { data: { ...entry, year: 2015, file: "a.pdf" } })).status()).toBe(400);
  expect((await request.post(`${base}/api/papers/register`, { data: { ...entry, year: 2025, file: "test-2018-a.pdf" } })).status()).toBe(409);
  expect((await request.get(`${base}/api/papers/page?id=file/2018/Prelims/GS%20I&page=9999`)).status()).toBe(404);
});
