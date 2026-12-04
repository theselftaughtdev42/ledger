import { expect, test } from "@playwright/test";
import { pickSkullKing } from "./keepScore";

/** Games built into Ledger (game modules): only they can be scored live, and admins can turn them off. */

type Game = { id: number; name: string; built_in: string | null; enabled: boolean };

test.afterEach(async ({ request }) => {
  // Leave Skull King on for the other tests, even if this one fails half way.
  const games = (await (await request.get("/api/games")).json()) as Game[];
  const sk = games.find((g) => g.built_in === "skull_king")!;
  if (!sk.enabled) await request.patch(`/api/games/${sk.id}`, { data: { enabled: true } });
});

test("Keep score only offers built-in games, not hand-made ones scored the same way", async ({ page, request }) => {
  const games = (await (await request.get("/api/games")).json()) as Game[];
  expect(games.find((g) => g.name === "Skull King")?.built_in).toBe("skull_king");
  expect(games.find((g) => g.name === "Catan")?.built_in).toBeNull();

  await page.goto("/keep-score");
  await pickSkullKing(page);
  await expect(page.getByText("Score Skull King round by round")).toBeVisible();
  await expect(page.getByRole("button", { name: "Catan" })).toHaveCount(0);
});

test("turning a built-in game off hides it until it's turned back on", async ({ page }) => {
  await page.goto("/admin");
  await page.getByRole("tab", { name: /^Games/ }).click();
  const row = page.locator(".list-row").filter({ hasText: "Skull King" });
  await expect(row).toContainText("Built in");
  await row.getByRole("button", { name: "Turn off Skull King" }).click();
  await expect(row).toContainText("Off");

  // Built in: its scoring type is fixed and it can't be deleted.
  await row.getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit game" });
  await expect(edit).toContainText("built into Ledger, so how it's scored is fixed");
  await expect(edit.getByRole("radio")).toHaveCount(1);
  await expect(edit.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await edit.getByRole("button", { name: "Cancel" }).click();

  await page.goto("/keep-score");
  // Either the setup (other built-in games) or "nothing to score" (Skull King was the only one).
  await expect(page.getByText(/^(Keep score|Keeping score needs .*)$/).first()).toBeVisible();
  await expect(page.getByText("Score Skull King round by round")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Skull King" })).toHaveCount(0);
  await page.goto("/log");
  await expect(page.getByRole("group", { name: "Game" }).getByRole("button", { name: "Skull King" })).toHaveCount(0);

  await page.goto("/admin");
  await page.getByRole("tab", { name: /^Games/ }).click();
  await page.locator(".list-row").filter({ hasText: "Skull King" }).getByRole("button", { name: "Turn on Skull King" }).click();
  await page.goto("/keep-score");
  await expect(page.getByRole("button", { name: /^Start:/ })).toBeVisible();
});

test("a game in progress from before game modules carries on", async ({ page }) => {
  // How the app kept a Skull King game on the phone before this change.
  await page.goto("/");
  const games = (await (await page.request.get("/api/games")).json()) as Game[];
  const sk = games.find((g) => g.built_in === "skull_king")!;
  const players = (await (await page.request.get("/api/players")).json()) as { id: number; name: string }[];
  const [alex, sam] = ["Alex", "Sam"].map((n) => players.find((p) => p.name === n)!.id);
  await page.evaluate(
    (old) => localStorage.setItem("ledger.liveGame", JSON.stringify(old)),
    {
      version: 1, id: "old-device-game-1", gameId: sk.id, gameName: "Skull King", playedOn: "2026-12-02",
      playerIds: [alex, sam],
      rounds: [
        { cards: 1, bids: { [alex]: 1, [sam]: 0 }, tricks: { [alex]: 1, [sam]: 0 }, bonus: { [alex]: 30 } },
        { cards: 2, bids: { [alex]: 2, [sam]: 0 }, tricks: { [alex]: 0, [sam]: 0 }, bonus: {} },
      ],
      current: 1, phase: "bids", savedAt: "2026-12-02T21:00:00.000Z",
    },
  );
  await page.goto("/keep-score/live");
  await expect(page.getByRole("heading", { name: /^Round 2\b/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "Alex's bid" }).locator("output")).toHaveText("2");
  await page.getByRole("button", { name: "‹ Back to round 1" }).click();
  await expect(page.getByRole("button", { name: /Alex's bonus: \+30/ })).toBeVisible();
});
