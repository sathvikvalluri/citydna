import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const path of ["/", "/cities/", "/neighborhoods/", "/what-if/", "/method/", "/nowhere/"])
  test(`${path} has no accessibility violations`, async ({ page }) => {
    await page.goto(path);
    if (path === "/neighborhoods/") {
      await expect(page.getByTestId("area-verdict")).toContainText("fit");
      await page.getByTestId("area-list").getByRole("button").first().click();
    }
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });

test("every page fits a 320 pixel wide screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/", "/cities/", "/neighborhoods/", "/what-if/", "/method/"]) {
    await page.goto(path);
    if (path === "/neighborhoods/") await expect(page.getByTestId("area-verdict")).toContainText("fit");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
});

test("unknown addresses get a helpful page", async ({ page }) => {
  const response = await page.goto("/nowhere/");
  expect(response!.status()).toBe(404);
  await page.getByRole("link", { name: "Compare offers" }).click();
  await expect(page.getByTestId("verdict")).toBeVisible();
});

test("the security policy blocks other sites and allows the app", async ({ page }) => {
  const response = await page.goto("/");
  expect(response!.headers()["content-security-policy"]).toContain("connect-src 'self'");
  await expect(page.getByTestId("verdict")).toBeVisible();
  const blocked = await page.evaluate(() => fetch("https://example.com").then(() => false, () => true));
  expect(blocked).toBe(true);
});

test("warns when the data is more than a year old", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
  await page.goto("/");
  await expect(page.getByText(/City data from/)).not.toContainText("may have changed");
  await page.clock.setFixedTime(new Date("2028-06-01T12:00:00Z"));
  await page.goto("/");
  await expect(page.getByText(/City data from/)).toContainText("may have changed");
});

test("link previews and the sitemap share one public address", async ({ page, request }) => {
  await page.goto("/");
  const image = new URL((await page.locator('meta[property="og:image"]').getAttribute("content"))!);
  expect(image.protocol).toBe("https:");
  expect((await request.get(image.pathname)).headers()["content-type"]).toBe("image/png");
  expect(await (await request.get("/sitemap.xml")).text()).toContain(`<loc>${image.origin}/cities/</loc>`);
});
