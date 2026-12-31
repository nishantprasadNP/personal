import { expect, test, type Page } from "@playwright/test";

const TABS = [
  { name: "Current Affairs", hash: "#/current-affairs", empty: /No Vision IAS edition loaded|Today’s briefing/ },
  { name: "Daily Book Notes", hash: "#/book-notes", empty: "Connect a basic book and a past question" },
  { name: "Question Paper Notes", hash: "#/question-papers", empty: "Add a Prelims paper to begin" },
  { name: "My Progress", hash: "#/progress", empty: null },
];

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test("first visit opens My Progress with zero activity and real countdowns", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/#\/progress$/);
  await expect(page.getByRole("heading", { level: 1, name: "My Progress" })).toBeVisible();
  await expect(page.getByText("146 days").first()).toBeVisible();
  await expect(page.getByText("0 / 60 min")).toBeVisible();
  await expect(page.getByText(/2026 edition · Provisional/)).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("all four tabs are reachable, reload keeps the tab, Back returns to progress", async ({ page }) => {
  await page.goto("/");
  await expect(nav(page).getByRole("link")).toHaveCount(4);
  for (const t of TABS) {
    await nav(page).getByRole("link", { name: t.name }).click();
    await expect(page).toHaveURL(new RegExp(`${t.hash}$`));
    await expect(page.getByRole("heading", { level: 1, name: t.name })).toBeVisible();
    if (t.empty) await expect(page.getByRole("heading", { name: t.empty })).toBeVisible();
    await expectNoHorizontalScroll(page);
  }

  await page.goto("/#/question-papers");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Question Paper Notes" })).toBeVisible();

  await page.goto("/");
  await nav(page).getByRole("link", { name: "Question Paper Notes" }).click();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "My Progress" })).toBeVisible();
});

test("plan rows open their tab", async ({ page }) => {
  await page.goto("/#/progress");
  await page.getByRole("main").getByRole("link", { name: /Daily Book Notes/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Daily Book Notes" })).toBeVisible();
});

test("keyboard: tabs open with Enter and focus is visible", async ({ page }) => {
  await page.goto("/");
  const link = nav(page).getByRole("link", { name: "Current Affairs" });
  await link.focus();
  const outline = await link.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Current Affairs" })).toBeFocused();
});

test("subject filter toggles and clears without dead buttons", async ({ page }) => {
  await page.goto("/#/book-notes");
  await page.getByRole("button", { name: "Polity" }).click();
  await expect(page.getByRole("button", { name: "Polity" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Showing: Polity.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(page.getByText("Showing all five subjects.")).toBeVisible();
});
