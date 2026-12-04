import { expect, test } from "@playwright/test";
import { playsOf } from "./api";
import { bonus, count, pickSkullKing, playRound, standings, startGame } from "./keepScore";

/*
 * A two-round game used across these tests:
 *   Round 1 (1 card):  Alex bids 1, takes 1 = 20, +30 bonus = 50. Sam and Jo bid 0, take 0 = 10 each.
 *   Round 2 (2 cards): Alex bids 1, takes 0 = −10. Sam bids 1, takes 1 = 20. Jo bids 0, takes 1 = −20, −10 penalty = −30.
 *   Totals: Alex 40, Sam 30, Jo −20.
 */
async function playRoundOne(page: import("@playwright/test").Page) {
  await playRound(page, { Alex: 1 }, { Alex: 1 });
  await bonus(page, "Alex", 30);
  await expect(page.getByRole("button", { name: /Alex's bonus: \+30/ })).toBeVisible();
  await page.getByRole("button", { name: "Finish round 1" }).click();
}

async function playRoundTwo(page: import("@playwright/test").Page) {
  await expect(page.getByRole("heading", { name: /^Round 2\b/ })).toBeVisible();
  await playRound(page, { Alex: 1, Sam: 1 }, { Sam: 1, Jo: 1 });
  await bonus(page, "Jo", -10);
}

test("score a whole Skull King game and save it", async ({ page, request }) => {
  const before = await playsOf(request, "Skull King");
  await startGame(page, [1, 2]);
  await playRoundOne(page);

  // Standings after round 1, leader first (Sam and Jo tie, in either order).
  await expect(standings(page)).toContainText(/Alex\D*50\D*(Sam\D*10\D*Jo\D*10|Jo\D*10\D*Sam\D*10)/);

  await playRoundTwo(page);
  await page.getByRole("button", { name: "Finish and save the game" }).click();

  await expect(page.getByRole("heading", { name: "Alex wins!" })).toBeVisible();
  await expect(page.getByText("40 points")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Sam" })).toContainText("30");
  await expect(page.getByRole("listitem").filter({ hasText: "Jo" })).toContainText("−20");
  expect(await playsOf(request, "Skull King")).toBe(before + 1);

  // Saved, so nothing is left in progress on Home.
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page.getByRole("heading", { name: "Results" })).toBeVisible();
  await expect(page.getByText("In progress")).toHaveCount(0);
});

test("a game in progress survives a reload and can be carried on from Home", async ({ page }) => {
  await startGame(page, [1, 2]);
  await playRoundOne(page);
  await count(page, "Alex", "bid", 2);

  await page.reload();
  await expect(page.getByRole("heading", { name: /^Round 2\b/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "Alex's bid" }).locator("output")).toHaveText("2");

  await page.goto("/");
  const card = page.getByRole("article").filter({ hasText: "In progress" });
  await expect(card).toContainText("Skull King");
  await expect(card).toContainText(/Round 2 \(2 of 2\)/);
  await expect(card).toContainText(/Alex.*50/s);
  await card.getByRole("link", { name: "Carry on scoring" }).click();
  await expect(page.getByRole("heading", { name: /^Round 2\b/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "Alex's bid" }).locator("output")).toHaveText("2");
});

test("abandoning a game in progress throws it away", async ({ page }) => {
  await startGame(page, [1]);
  await page.goto("/");
  const card = page.getByRole("article").filter({ hasText: "In progress" });
  await card.getByRole("button", { name: "Abandon game" }).click();
  await card.getByRole("button", { name: "Yes, abandon" }).click();
  await expect(page.getByText("In progress")).toHaveCount(0);
  await page.goto("/keep-score/live");
  await expect(page.getByText("There's no game being scored on this device.")).toBeVisible();
});

test("starting a new game over one in progress asks first", async ({ page }) => {
  await startGame(page, [1]);
  await page.goto("/keep-score");
  await pickSkullKing(page);
  await page.getByRole("button", { name: /^Start:/ }).click();
  await expect(page.getByRole("alert")).toContainText("throws away the Skull King game in progress");
  await page.getByRole("button", { name: "Keep the game in progress" }).click();
  await expect(page.getByRole("button", { name: /^Start:/ })).toBeVisible();
});

test("a failed save keeps the scores, and a retry after a lost reply saves once", async ({ page, request }) => {
  const before = await playsOf(request, "Skull King");
  await startGame(page, [1]);
  await playRound(page, { Alex: 1 }, { Alex: 1 });

  // No connection: nothing reaches the server.
  await page.route("**/api/plays", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.getByRole("button", { name: "Finish and save the game" }).click();
  await expect(page.getByRole("alert")).toContainText("Your scores are safe on this device");
  expect(await playsOf(request, "Skull King")).toBe(before);

  // Still there after a reload.
  await page.reload();
  await expect(page.getByRole("group", { name: "Alex's tricks" }).locator("output")).toHaveText("1");

  // The server saves it but the reply is lost.
  await page.unrouteAll();
  await page.route("**/api/plays", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: "Finish and save the game" }).click();
  await expect(page.getByRole("alert")).toContainText("Your scores are safe on this device");
  expect(await playsOf(request, "Skull King")).toBe(before + 1);

  // Back online: the retry gets the saved game back instead of saving a second one.
  await page.unrouteAll();
  await page.getByRole("button", { name: "Finish and save the game" }).click();
  await expect(page.getByRole("heading", { name: "Alex wins!" })).toBeVisible();
  expect(await playsOf(request, "Skull King")).toBe(before + 1);
});

const tricksCounted = (page: import("@playwright/test").Page) => page.getByRole("status").filter({ hasText: "Tricks counted" });

test("counters stop at the cards dealt, and too many tricks can't finish the round", async ({ page }) => {
  await startGame(page, [1, 2]);
  const alexBid = page.getByRole("group", { name: "Alex's bid" });
  await alexBid.getByRole("button", { name: "One more" }).click();
  await expect(alexBid.getByRole("button", { name: "One more" })).toBeDisabled();
  await expect(alexBid.getByRole("button", { name: "One less" })).toBeEnabled();

  await page.getByRole("button", { name: "Bids are in" }).click();
  await count(page, "Alex", "tricks", 1);
  await count(page, "Sam", "tricks", 1);
  await expect(tricksCounted(page)).toContainText("2 of 1");
  await expect(page.getByText("That's more tricks than the 1 dealt")).toBeVisible();
  await expect(page.getByRole("button", { name: "Finish round 1" })).toBeDisabled();

  await page.getByRole("group", { name: "Sam's tricks" }).getByRole("button", { name: "One less" }).click();
  await expect(tricksCounted(page)).toContainText("1 of 1");
  await expect(page.getByRole("button", { name: "Finish round 1" })).toBeEnabled();
});

test("back steps from tricks to bids, and to the round before", async ({ page }) => {
  await startGame(page, [1, 2]);
  await playRound(page, { Alex: 1 }, { Alex: 1 });
  await page.getByRole("button", { name: "‹ Back to bids" }).click();
  await expect(page.getByRole("tab", { name: "1 · Bids" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("group", { name: "Alex's bid" }).locator("output")).toHaveText("1");

  await page.getByRole("button", { name: "Bids are in" }).click();
  await page.getByRole("button", { name: "Finish round 1" }).click();
  await expect(page.getByRole("heading", { name: /^Round 2\b/ })).toBeVisible();
  await page.getByRole("button", { name: "‹ Back to round 1" }).click();
  await expect(page.getByRole("heading", { name: /^Round 1\b/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "Alex's tricks" }).locator("output")).toHaveText("1");
});
