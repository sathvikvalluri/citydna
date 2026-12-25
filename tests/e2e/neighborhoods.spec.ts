import { expect, test, type Page } from "@playwright/test";

const openFilters = async (page: Page) => {
  const summary = page.locator("aside summary", { hasText: "City, workplace and filters" });
  if (await summary.isVisible()) await summary.click();
};
const field = (page: Page, name: string) => page.locator("aside").getByLabel(name, { exact: true }).locator("visible=true");
const count = async (page: Page) => Number((await page.getByText(/census areas in and around/).innerText()).split(" of ")[0]!.replace(",", ""));
const ready = (page: Page) => expect(page.getByTestId("area-verdict")).toContainText("fit");

test("loads without errors, outside requests or sideways scrolling", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("request", (r) => { if (!r.url().startsWith("http://localhost") && !r.url().startsWith("data:")) problems.push(r.url()); });
  await page.goto("/neighborhoods");
  await ready(page);
  await expect(page.getByTestId("area-map")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(problems).toEqual([]);
});

test("tighter filters never add areas, and an impossible one says so", async ({ page }) => {
  await page.goto("/neighborhoods");
  await ready(page);
  await openFilters(page);
  let before = await count(page);
  for (const [name, value] of [["Commute up to", "30"], ["Rent up to", "2000"]] as const) {
    await field(page, name).fill(value);
    const now = await count(page);
    expect(now).toBeLessThanOrEqual(before);
    before = now;
  }
  await field(page, "Restaurants nearby").selectOption({ label: "At least 40" });
  expect(await count(page)).toBeLessThanOrEqual(before);
  await field(page, "Rent up to").fill("100");
  await expect(page.getByTestId("area-verdict")).toContainText("Nothing around Chicago");
  await page.locator("aside").getByRole("button", { name: "Clear filters" }).locator("visible=true").click();
  await ready(page);
});

test("changing the workplace changes the commutes, and is remembered", async ({ page }) => {
  await page.goto("/neighborhoods");
  await ready(page);
  await openFilters(page);
  const before = await page.getByTestId("area-list").innerText();
  await field(page, "You work near").selectOption({ label: "Hyde Park" });
  await expect(page.getByText(/minutes of Hyde Park/)).toBeVisible();
  await expect(page.getByTestId("area-list")).not.toHaveText(before);
  await page.reload();
  await expect(page.getByText(/minutes of Hyde Park/)).toBeVisible();
});

test("an area's rent and commute can be used in the matching offer", async ({ page }) => {
  await page.goto("/neighborhoods");
  await ready(page);
  await page.getByTestId("area-list").getByRole("button").first().click();
  const detail = page.getByTestId("area-detail");
  await expect(detail.getByRole("heading")).toBeFocused();
  const left = (await detail.locator(".text-4xl").innerText()).replace(/[^0-9]/g, "");
  await detail.getByRole("button", { name: "Use in my Chicago offer" }).click();
  await detail.getByRole("link", { name: "See it in your offers" }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("citydna.scenario.v1")!).offers.find((o: { cityId: string }) => o.cityId === "chicago"));
  expect(saved.monthlyRent).toBeGreaterThan(0);
  expect(saved.oneWayCommuteMinutes).toBeGreaterThan(0);
  expect(saved.travelMode).toBe("transit");
  expect(Number(left)).toBeGreaterThan(0);
});

test("clicking the map picks an area, and zooming works", async ({ page }) => {
  await page.goto("/neighborhoods");
  await ready(page);
  const map = page.getByTestId("area-map");
  const box = (await map.boundingBox())!;
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.getByRole("button", { name: "Zoom out" })).toBeEnabled();
  await map.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.getByTestId("area-detail")).toBeVisible();
  await page.getByTestId("area-detail").getByRole("button", { name: "I work here" }).click();
  await expect(page.getByRole("button", { name: "You work here" })).toBeDisabled();
});

test("a failed download offers a retry that works", async ({ page }) => {
  await page.route("**/areas/chicago/areas.json", (r) => r.abort());
  await page.goto("/neighborhoods");
  await expect(page.getByTestId("area-verdict")).toHaveText("The map data did not load.");
  await page.unroute("**/areas/chicago/areas.json");
  await page.getByRole("button", { name: "Try again" }).click();
  await ready(page);
});

test("shows which sliders would change first place", async ({ page }) => {
  await page.goto("/cities");
  const sway = page.getByTestId("sway");
  await expect(sway.getByRole("listitem").first()).toContainText("leads.");
  await expect(sway.getByRole("listitem").first()).toContainText("Now “");
});
