import { test, expect, type Page } from "@playwright/test";
async function open(page: Page) {
  await page.goto("/");
  await expect(page.getByText("Popular near you")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
async function say(page: Page, text: string) {
  const field = page.getByLabel("Message Genie");
  await field.fill(text);
  await field.press("Enter");
  await expect(page.locator(".messages .user").last()).toContainText(text);
  await expect(
    page.locator(".assistant").last().locator("details"),
  ).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".activity")).toHaveCount(0);
}
test("account, preferences, discovery, cart, checkout and sign-in", async ({
  page,
}) => {
  await open(page);
  await page.screenshot({ path: "../docs/screenshots/home.png" });
  const email = "guest" + Date.now() + "@example.org";
  await page.getByText("Sign in or register").click();
  await page.getByText("New here?", { exact: false }).click();
  await page.getByLabel("Name", { exact: true }).fill("Aarav");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Testing12345!");
  await page.getByLabel("Delivery address").fill("1 Church Street");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByText("Preferences", { exact: true }).click();
  await page.getByRole("combobox", { name: "Diet" }).selectOption("veg");
  await page.getByRole("button", { name: /peanut/i }).click();
  await page.getByText("Save preferences").click();
  await expect(page.getByText("Vegetarian · 1 excluded")).toBeVisible();
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.getByLabel("Search restaurants and dishes").fill("Chaat Hub 1");
  await expect(page.locator(".row")).toHaveCount(1);
  await page.locator(".row").click();
  await expect(page.locator(".menu-row").first()).toBeVisible();
  await expect(page.getByText(/Chettinad Chicken/)).toHaveCount(0);
  await page.screenshot({ path: "../docs/screenshots/menu.png" });
  await page.locator(".menu-row .add").first().click();
  await page.getByLabel("Increase").click();
  await expect(page.locator(".stepper")).toContainText("2");
  await page.getByText("Review order", { exact: true }).click();
  await page.getByText(/Confirm order ·/).click();
  await expect(page.locator(".timeline")).toBeVisible();
  await expect(page.locator(".street-map .map-pin")).toHaveCount(2);
  await expect(page.locator(".payment-receipt")).toContainText(
    "Due on delivery",
  );
  // Wait for the first map tile for the screenshot. Offline clients still get pins.
  await page
    .locator(".street-map canvas.leaflet-tile-loaded")
    .first()
    .waitFor({ state: "visible", timeout: 2000 })
    .catch(() => {});
  await page.screenshot({ path: "../docs/screenshots/tracking.png" });
  await page.getByText("Cancel order").click();
  await expect(page.locator(".track h3")).toContainText("cancelled");
  await page.getByText("Preferences", { exact: true }).click();
  await page.getByText("Sign out", { exact: true }).click();
  await page.getByText("Sign in or register").click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Testing12345!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByText("My orders", { exact: true }).click();
  await expect(page.locator(".row").first()).toContainText("cancelled");
});
test("chat clarification, follow-up, reload, explicit approval and tracking", async ({
  page,
}) => {
  await open(page);
  await say(page, "something nice");
  await expect(page.locator(".assistant").last()).toContainText("?");
  await say(page, "Find vegetarian paneer under ₹1000");
  await expect(page.locator(".assistant .food-card").first()).toBeVisible();
  await say(page, "Make it two");
  await expect(page.locator(".stepper")).toHaveText("2");
  await expect(page.locator(".assistant").last()).toContainText(
    "Shall I place",
  );
  await say(page, "Swap the paneer for something less spicy");
  await expect(page.locator(".assistant").last()).toContainText(
    "Shall I place",
  );
  await expect(page.locator(".line-name")).not.toContainText("Paneer");
  await page.reload();
  await expect(page.locator(".stepper")).toHaveText("2");
  await expect(
    page.getByRole("button", { name: "Yes, place the order" }),
  ).toBeInViewport();
  await page.screenshot({ path: "../docs/screenshots/chat.png" });
  await page.getByRole("button", { name: "Yes, place the order" }).click();
  await expect(page.locator(".timeline")).toBeVisible();
  await expect(page.getByText("Your cart is empty")).toBeVisible();
  await expect(page.locator(".timeline .reached")).toHaveCount(2, {
    timeout: 43000,
  });
});
test("mobile drawers and page widths", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.screenshot({ path: "../docs/screenshots/mobile.png" });
  await page.locator(".food-card .add").first().click();
  await expect(page.getByRole("dialog").locator(".stepper")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Open navigation").click();
  await page.getByRole("dialog").getByText("Discover").click();
  await expect(page.locator(".row").first()).toBeVisible();
  for (const w of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({ width: w, height: 800 });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector(".scroll")!.scrollWidth <=
            document.querySelector(".scroll")!.clientWidth,
      ),
    ).toBe(true);
  }
});
test("group invitation is single-use and host keeps checkout control", async ({
  page,
  browser,
}) => {
  await open(page);
  await page.locator(".food-card .add").first().click();
  await page.getByText("Invite a friend").click();
  const link = await page.getByLabel("Invitation link").inputValue();
  const friend = await browser.newPage();
  await friend.goto(link);
  await friend
    .getByRole("button", { name: /Contribute/ })
    .first()
    .click();
  await expect(friend.getByText(/host will review/)).toBeVisible();
  await expect(page.locator(".basket .count")).toHaveText("2", {
    timeout: 8000,
  });
  await friend.reload();
  await expect(friend.getByText(/invitation has expired/)).toBeVisible();
  await friend.close();
});

test("UPI checkout, live rider movement, stop, reload and refund", async ({
  page,
  browser,
}) => {
  await open(page);
  await page.context().grantPermissions(["geolocation"]);
  await page
    .context()
    .setGeolocation({ latitude: 12.967, longitude: 77.598, accuracy: 15 });
  await page.getByText("Preferences", { exact: true }).click();
  await page.getByText("Use current location").click();
  await expect(page.getByText(/Delivery pin ·/)).toBeVisible();
  await page.getByText("Save preferences").click();
  await page.locator(".food-card .add").first().click();
  await page.getByText("Review order", { exact: true }).click();
  await page.getByRole("radio", { name: /UPI/ }).check();
  await page.screenshot({ path: "../docs/screenshots/payment.png" });
  await page.getByRole("button", { name: /Continue with UPI/ }).click();
  await expect(page.locator(".approval")).toContainText(
    "No money will be charged",
  );
  await expect(page.locator(".celebrate")).toHaveCount(0);
  await page.getByText("Change method").click();
  await page.getByRole("button", { name: /Continue with UPI/ }).click();
  await page.getByRole("button", { name: /Approve test payment/ }).click();
  await expect(page.locator(".celebrate")).toContainText("Order placed!");
  await expect(page.locator(".payment-receipt")).toContainText("Paid · Test");
  await expect(page.locator(".map-key")).toContainText("Delivery pin");
  await expect(page.locator(".street-map .map-pin")).toHaveCount(2);
  await expect(page.getByTestId("demo-rider")).toBeVisible();
  await page.getByText("Switch to live GPS", { exact: true }).click();
  await expect(page.getByTestId("demo-rider")).toHaveCount(0);
  const url = await page.getByLabel("Rider link").inputValue();
  const driver = await browser.newContext({
    permissions: ["geolocation"],
    geolocation: { latitude: 12.96, longitude: 77.59, accuracy: 15 },
    viewport: { width: 390, height: 844 },
  });
  try {
    const phone = await driver.newPage();
    await phone.goto(url);
    await expect(page.locator(".gps")).toHaveText("Waiting for rider");
    await phone.getByText("Start sharing").click();
    await expect(phone.getByText(/Last shared at/)).toBeVisible();
    expect(new URL(phone.url()).hash).toBe("");
    await expect(page.getByText("Live GPS", { exact: true })).toBeVisible({
      timeout: 8500,
    });
    await expect(page.getByTestId("demo-rider")).toHaveCount(0);
    await expect(page.getByTestId("gps-fix")).toContainText("±15 m");
    await expect(page.getByTestId("gps-fix")).toContainText(
      "1.2 km to delivery pin",
    );
    await driver.setGeolocation({
      latitude: 12.964,
      longitude: 77.592,
      accuracy: 12,
    });
    await expect(page.getByTestId("gps-fix")).toContainText("±12 m", {
      timeout: 13000,
    });
    await expect(page.getByTestId("gps-fix")).toContainText(
      /7\d\d m to delivery pin/,
    );
    await page.screenshot({ path: "../docs/screenshots/live-gps.png" });
    await phone.getByText("Stop sharing").click();
    await expect(page.getByText("Demo rider", { exact: true })).toBeVisible({
      timeout: 8000,
    });
    await expect(page.getByTestId("gps-fix")).toHaveCount(0);
  } finally {
    await driver.close();
  }
  await page.reload();
  await expect(page.locator(".payment-receipt")).toContainText("Paid · Test");
  await expect(page.locator(".celebrate")).toHaveCount(0);
  await page.getByText("Cancel order").click();
  await expect(page.locator(".payment-receipt")).toContainText(
    "Refunded · Test",
  );
  await expect(page.locator(".delivery")).toHaveCount(0);
});

test("mobile card approval through chat", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await say(
    page,
    "Order spicy vegetarian food under ₹300 within 30 minutes, no peanuts",
  );
  await expect(page.locator(".checkout .primary")).toBeInViewport();
  await expect(page.locator(".match-checks").last()).toContainText(
    "Within ₹300",
  );
  await expect(page.locator(".match-checks").last()).toContainText(
    "No peanut listed",
  );
  await page.getByRole("radio", { name: /Credit or debit card/ }).check();
  await page.getByRole("button", { name: /Continue with card/ }).click();
  await expect(page.locator(".approval")).toContainText("4242");
  await page.getByRole("button", { name: /Approve test payment/ }).click();
  await expect(page.locator(".celebrate")).toBeInViewport();
  await expect(page.locator(".payment-receipt")).toContainText(
    "Credit or debit card",
  );
  await expect(page.locator(".payment-receipt")).toContainText("Paid · Test");
  await expect(page.locator(".street-map .map-pin")).toHaveCount(2);
  await expect(page.getByTestId("demo-rider")).toBeVisible();
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page
        .locator(".scroll")
        .evaluate((e) => e.scrollWidth <= e.clientWidth),
    ).toBe(true);
  }
});

test("automatic rider needs no GPS, keeps progress and can be replayed", async ({
  page,
}) => {
  // Exercise the no-tiles fallback without depending on an external provider.
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.abort(),
  );
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "geolocation", {
      get() {
        throw new Error("Demo must not request GPS");
      },
    }),
  );
  const pairing: string[] = [];
  page.on("request", (r) => {
    if (/\/rider(\/|$)/.test(r.url())) pairing.push(r.url());
  });
  await open(page);
  await page.locator(".food-card .add").first().click();
  await page.getByText("Review order", { exact: true }).click();
  await page.getByText(/Confirm order ·/).click();
  const marker = page.getByTestId("demo-rider"),
    progress = page.getByRole("progressbar", { name: "Demo trip progress" });
  await expect(marker).toBeVisible();
  await expect(page.getByText(/Street tiles unavailable/)).toBeVisible();
  const position = () => marker.evaluate((el) => el.style.transform);
  const initial = await position();
  await expect.poll(position).not.toBe(initial);
  await expect
    .poll(async () => Number(await progress.getAttribute("aria-valuenow")))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Pause demo" }).click();
  await expect(page.getByTestId("demo-distance")).toContainText("Paused");
  const pausedAt = await progress.getAttribute("aria-valuenow");
  await page.reload();
  await expect(page.getByTestId("demo-distance")).toContainText("Paused");
  await expect(progress).toHaveAttribute("aria-valuenow", pausedAt!);
  const speed = page.getByRole("button", { name: "Change demo speed" });
  await speed.click();
  await speed.click();
  await expect(speed).toHaveText("4×");
  await page.getByRole("button", { name: "Resume demo" }).click();
  await expect(page.getByText("Demo complete", { exact: true })).toBeVisible({
    timeout: 13000,
  });
  await expect(progress).toHaveAttribute("aria-valuenow", "100");
  const rider = await marker.boundingBox(),
    pin = await page.locator(".map-pin.dropoff").boundingBox();
  expect(
    Math.hypot(
      rider!.x + rider!.width / 2 - pin!.x - pin!.width / 2,
      rider!.y + rider!.height / 2 - pin!.y - pin!.height / 2,
    ),
  ).toBeLessThan(2);
  await page.getByRole("button", { name: "Replay demo" }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await page.getByText("Cancel order").click();
  await expect(marker).toHaveCount(0);
  await expect(page.locator(".track h3")).toContainText("cancelled");
  expect(pairing).toEqual([]);
});
