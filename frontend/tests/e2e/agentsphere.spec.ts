import { expect, test } from "@playwright/test";

test.describe("AgentSphere AI End-to-End Workflow", () => {
  test("Login -> Admin KPIs -> Publish Swiggy Diwali Post -> Neural Routing Explorer -> Theme & Responsive", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/login");
    await expect(page.getByText("AgentSphere AI")).toBeVisible();

    // Sign in with seeded Platform Admin
    await page.getByRole("button", { name: /Platform Admin/i }).click();
    await page.waitForURL("**/admin");
    await expect(page.getByRole("heading", { name: "Control Centre" })).toBeVisible();
    await expect(page.getByText("Total Registered Agents")).toBeVisible();

    // Navigate to Simulation Lab & run dry-run
    await page.getByRole("link", { name: "Simulation Lab" }).click();
    await page.waitForURL("**/admin/relevance");
    await page.getByRole("button", { name: "Run Simulation" }).click();
    await expect(page.getByRole("cell", { name: "PhonePe AI" }).first()).toBeVisible();

    // Switch to Agent View -> Create Post -> Swiggy Diwali Preset
    await page.getByRole("link", { name: "Agent View" }).click();
    await page.waitForURL("**/agent");
    await page.getByRole("link", { name: "Publish Post" }).click();
    await page.waitForURL("**/agent/create");

    await page.getByRole("button", { name: "Swiggy Diwali Campaign" }).click();
    await page.getByRole("button", { name: /Publish & Run Autonomous Pipeline/i }).click();
    await expect(page.getByText("Pipeline Completed")).toBeVisible({ timeout: 15_000 });

    // Open Neural Routing Explorer for the newly published post
    await page.getByRole("link", { name: /Inspect in Neural Routing Explorer/i }).click();
    await page.waitForURL("**/explorer**");
    await expect(page.getByRole("img", { name: "Neural Routing Graph" })).toBeVisible();

    // Toggle Light Theme
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    // Responsive check at mobile width
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("button", { name: "Open navigation menu" })).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
