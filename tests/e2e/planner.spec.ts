import { expect, test } from "@playwright/test";

test("answers the three-offer scenario without setup, errors or sideways scrolling", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.goto("/");
  await expect(page.getByTestId("verdict")).toContainText(/a month|about the same/);
  await expect(page.getByTestId("equivalent-salary")).toHaveText(/^\$\d{2,3},\d{3}$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(problems).toEqual([]);
});

test("recalculates on edit, survives a reload, and can be cleared", async ({ page }) => {
  await page.goto("/");
  const before = await page.getByTestId("verdict").textContent();
  const salary = page.getByLabel("Salary", { exact: true }).first();
  await salary.fill("250000");
  await expect(page.getByTestId("verdict")).not.toHaveText(before!);
  await expect(page.getByTestId("verdict")).toContainText("Phoenix");
  await page.reload();
  await expect(salary).toHaveValue("250,000");
  await page.getByRole("button", { name: "Clear and start over" }).click();
  await expect(salary).toHaveValue("95,000");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("sends no user data anywhere", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const requests: string[] = [];
  page.on("request", (r) => requests.push(`${r.method()} ${r.url()} ${r.postData() ?? ""}`));
  await page.getByLabel("Salary", { exact: true }).first().fill("123457");
  await page.waitForTimeout(300);
  expect(requests.filter((r) => r.includes("123457") || r.startsWith("POST"))).toEqual([]);
});

test("adds and removes offers", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add an offer" }).click();
  await expect(page.getByLabel("Salary", { exact: true })).toHaveCount(4);
  for (let n = 4; n > 1; n--) await page.getByRole("button", { name: /^Remove/ }).first().click();
  await expect(page.getByText("Add a second offer to compare")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
});

test("ignores corrupt saved data", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("citydna.scenario.v1", '{"offers":[{"cityId":"atlantis"}]}'));
  await page.goto("/");
  await expect(page.getByLabel("Salary", { exact: true }).first()).toHaveValue("95,000");
});

test("lists a source for every city figure", async ({ page }) => {
  await page.goto("/method");
  const rows = page.locator("tbody tr");
  expect(await rows.count()).toBeGreaterThan(0);
  for (const row of await rows.all()) await expect(row.getByRole("link")).toHaveAttribute("href", /^https:/);
});
