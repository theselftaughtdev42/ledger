import { expect, test } from "@playwright/test";
import { ensureGame, logPlay, playerIds, unique } from "./api";

// Leave no extra players behind for the other tests, even if a test fails half way.
test.afterEach(async ({ request }) => {
  for (const [name, id] of Object.entries(await playerIds(request))) {
    if (name.startsWith("Zed")) await request.delete(`/api/players/${id}`);
  }
});

test("add, rename and delete a player", async ({ page }, info) => {
  const name = unique("Zed", info);
  await page.goto("/admin");
  await page.getByRole("textbox", { name: "New player name" }).fill(name);
  await page.getByRole("button", { name: "Add player" }).click();
  const row = page.locator(".list-row").filter({ hasText: name });
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("textbox", { name: "Player name", exact: true }).fill(`${name}d`);
  await page.getByRole("button", { name: "Save" }).click();
  const renamed = page.locator(".list-row").filter({ hasText: `${name}d` });
  await expect(renamed).toBeVisible();

  await renamed.getByRole("button", { name: "Delete" }).click();
  await renamed.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByText(`${name}d`)).toHaveCount(0);
});

test("a player with scores can't be deleted", async ({ page, request }) => {
  const ids = await playerIds(request);
  await logPlay(request, await ensureGame(request, "Catan"), [{ player_id: ids.Alex, score: 1 }, { player_id: ids.Sam, score: 2 }]);
  await page.goto("/admin");
  const row = page.locator(".list-row").filter({ hasText: "Alex" });
  await row.getByRole("button", { name: "Delete" }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByText("Alex has scores logged, so they can't be deleted")).toBeVisible();
});

test("add, rename and delete a game", async ({ page }, info) => {
  const name = unique("Temp game", info);
  await page.goto("/admin");
  await page.getByRole("tab", { name: /^Games/ }).click();
  await page.getByRole("button", { name: "Add game" }).click();
  const add = page.getByRole("dialog", { name: "Add game" });
  await add.getByRole("textbox", { name: "Name" }).fill(name);
  await add.getByRole("radio", { name: /Pick the winner/ }).check();
  await add.getByRole("button", { name: "Save" }).click();
  await expect(add).toBeHidden();
  const row = page.locator(".list-row").filter({ hasText: name });
  await expect(row).toContainText("Pick the winner");

  await row.getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit game" });
  await edit.getByRole("textbox", { name: "Name" }).fill(`${name} 2`);
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".list-row").filter({ hasText: `${name} 2` })).toBeVisible();

  await page.locator(".list-row").filter({ hasText: `${name} 2` }).getByRole("button", { name: "Edit" }).click();
  await edit.getByRole("button", { name: "Delete" }).click();
  await edit.getByRole("button", { name: "Yes, delete" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByText(`${name} 2`)).toHaveCount(0);
});

test("a game that has been played can't be deleted", async ({ page, request }, info) => {
  const name = unique("Played game", info);
  const ids = await playerIds(request);
  await logPlay(request, await ensureGame(request, name), [{ player_id: ids.Alex, score: 1 }, { player_id: ids.Sam, score: 2 }]);
  await page.goto("/admin");
  await page.getByRole("tab", { name: /^Games/ }).click();
  await page.locator(".list-row").filter({ hasText: name }).getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit game" });
  await edit.getByRole("button", { name: "Delete" }).click();
  await edit.getByRole("button", { name: "Yes, delete" }).click();
  await expect(edit).toContainText(`${name} has been played, so it can't be deleted`);
});
