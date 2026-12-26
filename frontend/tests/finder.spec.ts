import { test, expect } from "@playwright/test";

test("compare dishes from three kitchens and choose one without changing the cart early", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Popular near you")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.keyboard.press("Control+k");
  const finder = page.getByRole("dialog");
  const input = finder.getByLabel("Find a dish or restaurant");
  await expect(input).toBeFocused();
  await input.fill("dosa");
  const rows = finder.locator(".finder-row");
  await expect(rows.first()).toContainText("Masala Dosa");
  await rows.first().locator(".save-dish").click();
  await expect(finder.locator(".compare-footer")).toContainText("1 of 3");
  await page.screenshot({ path: "../docs/screenshots/dish-search.png" });
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Shortlist Paneer Butter Masala" })
    .click();
  await page.getByRole("button", { name: "Shortlist Gulab Jamun" }).click();
  await page.getByRole("button", { name: "Shortlist 3" }).click();
  const table = finder.getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveCount(3);
  await expect(finder.locator(".dish-tradeoff")).toContainText(
    "6 min for ₹156 more",
  );
  await expect(table.getByRole("row", { name: /Allergens/ })).toContainText(
    "dairy, gluten",
  );
  await expect(page.locator(".basket .count")).toHaveText("0");
  await page.screenshot({ path: "../docs/screenshots/shortlist.png" });
  for (const [width, height] of [
    [390, 844],
    [320, 680],
    [768, 1024],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    expect(await finder.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    );
    expect(await table.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    );
  }
  await finder
    .getByRole("button", { name: "Remove Gulab Jamun from shortlist" })
    .click();
  await expect(finder.locator(".dish-tradeoff")).toContainText("lowest price");
  await finder
    .getByRole("button", { name: "Add Masala Dosa (Combo) to cart" })
    .click();
  await expect(finder).toHaveCount(0);
  await expect(page.locator(".basket .count")).toHaveText("1");
  await expect(page.locator(".basket .line-name")).toContainText("Masala Dosa");
});

test("mobile search filters real dishes and clears the shortlist when food preferences change", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".finder-trigger").click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByLabel("Find a dish or restaurant");
  await input.fill("not-a-kitchen-in-this-catalog");
  await expect(dialog.getByText(/no matching listing/i)).toBeVisible();
  await input.fill("paneer");
  await dialog.getByText("Jain friendly").click();
  await dialog.getByText("Up to ₹300").click();
  const first = dialog.locator(".finder-row").first();
  await expect(first).toBeVisible();
  await first.locator(".save-dish").click();
  await dialog.locator(".compare-footer").click();
  const table = dialog.getByRole("table");
  await expect(table.getByRole("row", { name: /Jain/ })).toContainText("Yes");
  await expect(table.getByRole("row", { name: /Diet/ })).toContainText("Veg");
  expect(
    Number(
      (
        await table
          .getByRole("row", { name: /Price/ })
          .locator("td")
          .innerText()
      ).replace("₹", ""),
    ),
  ).toBeLessThanOrEqual(300);
  await page.keyboard.press("Escape");
  await page.getByRole("switch", { name: "Veg only" }).click();
  await page.getByLabel("Open shortlist").click();
  await expect(dialog.getByText("Which dish wins?")).toBeVisible();
  await expect(dialog.getByRole("table")).toHaveCount(0);
});
