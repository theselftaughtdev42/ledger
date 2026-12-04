import { expect, type Page } from "@playwright/test";
import { PLAYERS } from "./api";

/** Helpers for Keep score, written the way a person reads the screen. */

export async function startGame(page: Page, rounds: number[]) {
  await page.goto("/keep-score");
  await pickSkullKing(page);
  await onlyPlaying(page, "Who's playing");
  await pickRounds(page, rounds);
  await page.getByRole("button", { name: new RegExp(`^Start: 3 players, ${rounds.length} rounds?$`) }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`^Round ${rounds[0]}\\b`) })).toBeVisible();
}

/** Opens Keep score with Skull King picked. The game is only asked when more than one can be scored live. */
export async function pickSkullKing(page: Page) {
  await expect(page.getByRole("heading", { name: "Keep score" })).toBeVisible();
  const pick = page.getByRole("group", { name: "Game" }).getByRole("button", { name: "Skull King" });
  if (await pick.isVisible()) await pick.click();
}

/** Marks everyone but the seeded players as away, whoever else other tests have added. */
export async function onlyPlaying(page: Page, group: string, playing: readonly string[] = PLAYERS) {
  const tiles = page.getByRole("group", { name: group, exact: true }).getByRole("button");
  await expect(tiles.first()).toBeVisible();
  for (const tile of await tiles.all()) {
    const name = (await tile.textContent())?.trim() ?? "";
    const on = (await tile.getAttribute("aria-pressed")) === "true";
    if (on !== playing.includes(name)) await tile.click();
  }
}

export async function pickRounds(page: Page, rounds: number[]) {
  const grid = page.getByRole("group", { name: "Rounds" });
  for (let n = 1; n <= 10; n++) {
    const tile = grid.getByRole("button", { name: new RegExp(`^${n}\\b`) });
    if ((await tile.getAttribute("aria-pressed")) === "true" !== rounds.includes(n)) await tile.click();
  }
}

/** Steps a player's bid or tricks counter up from 0 to `n`. */
export async function count(page: Page, who: string, what: "bid" | "tricks", n: number) {
  const counter = page.getByRole("group", { name: `${who}'s ${what}` });
  for (let i = 0; i < n; i++) await counter.getByRole("button", { name: "One more" }).click();
  await expect(counter.locator("output")).toHaveText(String(n));
}

/** Types a bonus (or, when negative, a penalty) in the bonus sheet. */
export async function bonus(page: Page, who: string, points: number) {
  await page.getByRole("button", { name: `Add a bonus or penalty for ${who}` }).click();
  const sheet = page.getByRole("dialog", { name: `Bonus for ${who}` });
  await sheet.getByRole("textbox", { name: "Bonus points" }).fill(String(Math.abs(points)));
  if (points < 0) await sheet.getByRole("button", { name: "Negative (a penalty)" }).click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
}

/** The running totals, wherever this screen size shows them. */
export const standings = (page: Page) => page.getByLabel("Standings", { exact: true }).filter({ visible: true }).first();

/** Plays a whole round: everyone's bid, then tricks. Bonuses are left to the test. */
export async function playRound(page: Page, bids: Record<string, number>, tricks: Record<string, number>) {
  for (const [who, n] of Object.entries(bids)) await count(page, who, "bid", n);
  await page.getByRole("button", { name: "Bids are in" }).click();
  for (const [who, n] of Object.entries(tricks)) await count(page, who, "tricks", n);
}
