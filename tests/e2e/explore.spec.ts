import { expect, test, type Page } from "@playwright/test";

const openSliders = async (page: Page) => {
  const summary = page.locator("aside summary", { hasText: "What matters to you" });
  if (await summary.isVisible()) await summary.click();
};
const slider = (page: Page, name: string) => page.locator("aside").getByRole("slider", { name, exact: true }).locator("visible=true");
const first = (page: Page) => page.getByTestId("ranking").getByRole("listitem").first();

for (const path of ["/cities", "/what-if"])
  test(`${path} loads without errors or sideways scrolling`, async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
    page.on("pageerror", (e) => problems.push(String(e)));
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
  });

test("reranks as sliders move and remembers them", async ({ page }) => {
  await page.goto("/cities");
  await expect(page.getByTestId("ranking").getByRole("listitem")).toHaveCount(10);
  await openSliders(page);
  for (const name of ["Cash left over", "Affordable housing", "Short commute", "Weather", "Nightlife", "Parks and nature", "Restaurants", "Walking and biking", "Airport size"])
    await slider(page, name).fill("0");
  await slider(page, "Public transit").fill("5");
  await expect(first(page)).toContainText("New York");
  await expect(page.getByTestId("best-city")).toContainText("New York");
  await page.reload();
  await expect(page.getByTestId("best-city")).toContainText("New York");
});

test("sets cities aside when they miss a limit, and says why", async ({ page }) => {
  await page.goto("/cities");
  await page.getByLabel("Rent up to").fill("1600");
  await expect(page.getByText("Set aside: rent is over your cap.").first()).toBeVisible();
  await page.getByLabel("Rent up to").fill("500");
  await expect(page.getByTestId("best-city")).toHaveText("No city meets every limit.");
  await page.getByRole("button", { name: "Clear 1 limit" }).click();
  await expect(page.getByTestId("best-city")).toContainText("fit");
});

test("the map picks a city by click or keyboard", async ({ page }) => {
  await page.goto("/cities");
  const boston = page.getByRole("button", { name: /^(\d+|–) Boston \d+ of 100/ });
  await boston.focus();
  await page.keyboard.press("Enter");
  await expect(boston).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("ranking").getByRole("button", { name: /Boston/, expanded: true })).toBeVisible();
});

test("an explored city becomes an offer", async ({ page }) => {
  await page.goto("/cities");
  await page.getByRole("button", { name: /^(\d+|–) Seattle \d+ of 100/ }).click();
  await page.getByRole("link", { name: "Compare Seattle in detail" }).click();
  await expect(page.getByLabel("Salary", { exact: true })).toHaveCount(4);
  await expect(page.getByTestId("strands")).toContainText("Seattle");
});

test("what-if changes update the result, and undo clears them", async ({ page }) => {
  await page.goto("/what-if");
  await expect(page.getByTestId("whatif")).toHaveText(/^You would have \$\d+ more a month\.$/);
  await page.getByLabel("Roommates to add").selectOption("0");
  await page.getByLabel("Move to").selectOption({ label: "San Francisco, CA" });
  await expect(page.getByTestId("whatif")).toContainText("less");
  await page.getByRole("button", { name: "Undo all changes" }).click();
  await expect(page.getByTestId("whatif")).toHaveText("What would you change?");
});
