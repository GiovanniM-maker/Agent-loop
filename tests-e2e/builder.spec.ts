import { test, expect } from "@playwright/test";

/**
 * E2E smoke test of the dashboard against the mock provider. Creates a project
 * through the UI and verifies the orchestrator drives it to completion with
 * live activity streaming — no real API calls.
 */
test("create a project and watch it reach completed", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();

  await page.getByRole("button", { name: "New project" }).click();
  const unique = `E2E ${Date.now()}`;
  await page.locator('input').first().fill(unique);
  await page.locator("textarea").fill("A local todo list app with categories and end-to-end tests for the e2e run.");
  await page.getByRole("button", { name: /Create & start/ }).click();

  // The new project appears in the list; open it.
  const row = page.getByRole("row", { name: new RegExp(unique) });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.getByRole("link", { name: /Open/ }).click();

  // Project page shows the name and eventually the completed phase.
  await expect(page.getByRole("heading", { name: unique })).toBeVisible();
  await expect(page.getByTestId("phase-badge")).toHaveText("completed", { timeout: 30_000 });

  // Live activity streamed at least one event, and the review was approved.
  await expect(page.getByText("Live activity")).toBeVisible();
  await expect(page.getByText(/approved \(\d+\)/).first()).toBeVisible({ timeout: 30_000 });
});
