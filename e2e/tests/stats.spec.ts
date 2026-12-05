import { expect, test } from "@playwright/test";
import { ensureGame, logPlay, playerIds, unique } from "./api";

test("total wins for one game, shared wins counting for each winner", async ({ page, request }, info) => {
  const ids = await playerIds(request);
  const gameId = await ensureGame(request, unique("Stats game", info));
  await logPlay(request, gameId, [{ player_id: ids.Alex, score: 10 }, { player_id: ids.Sam, score: 5 }]);
  await logPlay(request, gameId, [{ player_id: ids.Alex, score: 7 }, { player_id: ids.Sam, score: 7 }, { player_id: ids.Jo, score: 1 }]);

  await page.goto(`/stats?game=${gameId}`);
  const tile = page.getByRole("region", { name: /Total wins/ });
  const rows = tile.getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText(/Alex.*2 wins/s);
  await expect(rows.nth(0).getByLabel("Winner")).toBeVisible();
  await expect(rows.nth(1)).toContainText(/Sam.*1 win/s);
  await expect(rows.nth(2)).toContainText(/Jo.*0 wins/s);
});
