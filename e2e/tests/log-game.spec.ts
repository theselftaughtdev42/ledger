import { expect, test, type Page } from "@playwright/test";
import { PLAYERS } from "./api";
import { onlyPlaying } from "./keepScore";

/** Logs a game through the three steps. `away` are tapped out on the players step. */
async function logGame(page: Page, game: string, away: string[], enter: (page: Page) => Promise<void>) {
  await page.goto("/log");
  await expect(page.getByRole("heading", { name: "What did you play?" })).toBeVisible();
  await page.getByRole("group", { name: "Game" }).getByRole("button", { name: game, exact: true }).click();
  await page.getByRole("button", { name: "Next: who played" }).click();
  await expect(page.getByRole("heading", { name: "Who played?" })).toBeVisible();
  await onlyPlaying(page, "Who played", PLAYERS.filter((p) => !away.includes(p)));
  await page.getByRole("button", { name: /^Next: / }).click();
  await enter(page);
  await page.getByRole("button", { name: "Save game" }).click();
}

const scores = (s: Record<string, number>) => async (page: Page) => {
  await expect(page.getByRole("heading", { name: "Final scores" })).toBeVisible();
  for (const [who, n] of Object.entries(s)) await page.getByRole("textbox", { name: who, exact: true }).fill(String(n));
};

test("highest score wins, and a tie shares the win", async ({ page }) => {
  await logGame(page, "Catan", [], scores({ Alex: 10, Sam: 12, Jo: 12 }));
  await expect(page.getByRole("heading", { name: /^(Sam & Jo|Jo & Sam) share the win!$/ })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Alex" })).toContainText("10");
});

test("lowest score wins, with someone away", async ({ page }) => {
  await logGame(page, "Golf", ["Jo"], scores({ Alex: 3, Sam: 5 }));
  await expect(page.getByRole("heading", { name: "Alex wins!" })).toBeVisible();
  await expect(page.getByText("3 points")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Sam" })).toContainText("5");
});

test("pick the winner, then the game is on Home", async ({ page }) => {
  await logGame(page, "Risk", [], async (page) => {
    await expect(page.getByRole("heading", { name: "Who won?" })).toBeVisible();
    await page.getByRole("group", { name: "Who won" }).getByRole("button", { name: "Jo" }).click();
  });
  await expect(page.getByRole("heading", { name: "Jo wins!" })).toBeVisible();
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page.getByRole("heading", { name: "Results" })).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Risk" }).first()).toContainText("Jo");
});

test("a score is needed for everyone who played", async ({ page }) => {
  await logGame(page, "Catan", [], scores({ Alex: 10 }));
  await expect(page.getByRole("alert")).toContainText("Enter a whole-number score for everyone.");
});
