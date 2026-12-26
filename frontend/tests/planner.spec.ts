import { test, expect, type Page } from "@playwright/test";

async function start(page: Page) {
  await page.goto("/");
  await expect(page.getByText("Popular near you")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test("meal comparison refines an untouched cart and previews a chosen plan", async ({
  page,
}) => {
  await start(page);
  await page.getByLabel("More people").click();
  await page.getByLabel("Fewer people").click();
  await page.getByRole("switch", { name: "Veg only" }).click();
  await expect(page.getByText("Popular near you")).toBeVisible();
  await page.getByLabel("Total meal budget").fill("900");
  await page.getByRole("button", { name: "Compare meals" }).click();
  await expect(page.locator(".meal-option").first()).toBeVisible();
  await page.getByRole("button", { name: "No peanuts", exact: true }).click();
  await expect(page.locator(".assistant")).toHaveCount(2);
  const latest = page.locator(".assistant").last();
  await expect(
    latest.getByRole("button", { name: "Add fastest plan" }),
  ).toBeVisible();
  await expect(latest.locator(".meal-option")).toHaveCount(3);
  await expect(page.getByText("Your cart is empty")).toBeVisible();
  await latest.locator(".meal-split summary").first().click();
  await expect(latest.getByText(/Suggested shares/).first()).toBeVisible();
  await page.screenshot({ path: "../docs/screenshots/meal-comparison.png" });
  await page.reload();
  await expect(latest.locator(".meal-option")).toHaveCount(3);
  for (const width of [320, 390, 768, 1051, 1280, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    expect(
      await latest
        .locator(".meal-items button b")
        .evaluateAll((nodes) =>
          nodes.every(
            (n) =>
              n.clientHeight <=
              Math.ceil(parseFloat(getComputedStyle(n).lineHeight)),
          ),
        ),
    ).toBe(true);
    expect(
      await page
        .locator(".scroll")
        .evaluate((e) => e.scrollWidth <= e.clientWidth),
    ).toBe(true);
  }
  await latest.getByRole("button", { name: "Add fastest plan" }).click();
  await expect(page.locator(".basket .count")).toHaveText("3");
  await expect(latest.getByText(/Shall I place/)).toBeVisible();
  await expect(latest.getByText("No peanut listed")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Yes, place the order" }),
  ).toBeVisible();
});

test("browser SDK checks a scoped bearer, then access can be revoked", async ({
  page,
}) => {
  await start(page);
  await page.getByRole("button", { name: "Connect AI" }).click();
  await page.getByRole("radio", { name: /Edit cart/ }).check();
  await page.getByRole("button", { name: "Create access token" }).click();
  await expect(page.getByLabel("Temporary MCP token")).toHaveAttribute(
    "type",
    "password",
  );
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(/9 tools discovered/)).toBeVisible({
    timeout: 12000,
  });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Assistant linked" }).click();
  await expect(page.getByLabel("Temporary MCP token")).toHaveCount(0);
  await page.getByRole("button", { name: "Revoke access" }).click();
  await expect(page.getByText("Access revoked.")).toBeVisible();
});
