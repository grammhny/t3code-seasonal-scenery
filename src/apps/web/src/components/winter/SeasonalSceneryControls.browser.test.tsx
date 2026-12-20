import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { SeasonalSceneryControls } from "./SeasonalSceneryControls";
import {
  getSeasonalScenerySnapshot,
  setMotionPreference,
  setSceneOverride,
  setSeasonOverride,
} from "./seasonalStore";

function restoreSceneryPrefs(): Disposable {
  return {
    [Symbol.dispose]() {
      setSeasonOverride("auto");
      setSceneOverride("spring", "auto");
      setSceneOverride("winter", "auto");
      setMotionPreference("system");
    },
  };
}

it("lists only the resolved season's scenes and applies the picked one", async () => {
  using _prefs = restoreSceneryPrefs();
  setSeasonOverride("spring");
  await using screen = await render(<SeasonalSceneryControls />, { router: false });
  await userEvent.click(screen.getByRole("button", { name: "Seasonal scenery options" }));

  await expect.element(page.getByText("Spring scene")).toBeVisible();
  await expect.element(page.getByTestId("seasonal-option-scene-spring-easter")).toBeVisible();
  await expect.element(page.getByTestId("seasonal-option-winter-igloo")).not.toBeInTheDocument();

  await userEvent.click(page.getByTestId("seasonal-option-scene-spring-tulips"));
  expect(getSeasonalScenerySnapshot().sceneOverrides.spring).toBe("tulips");
  expect(getSeasonalScenerySnapshot().activeScene).toBe("tulips");
});

it("moves through the menu with the keyboard and toggles reduced motion", async () => {
  using _prefs = restoreSceneryPrefs();
  setSeasonOverride("winter");
  await using screen = await render(<SeasonalSceneryControls />, { router: false });
  const trigger = screen.getByRole("button", { name: "Seasonal scenery options" });
  await userEvent.click(trigger);
  await expect
    .element(page.getByTestId("seasonal-option-winter-auto"))
    .toHaveAttribute("aria-checked", "true");

  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByTestId("seasonal-option-winter-auto")).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();

  await userEvent.keyboard("{ArrowDown}");
  await expect
    .element(page.getByRole("menuitemcheckbox", { name: "Seasonal scenery" }))
    .toHaveFocus();
  await userEvent.keyboard("{ArrowDown}");
  await expect
    .element(page.getByRole("menuitemradio", { name: "Auto (Local Date)" }))
    .toHaveFocus();

  await userEvent.keyboard("{End}");
  await userEvent.keyboard("{ArrowUp}{ArrowUp}");
  await expect.element(page.getByRole("menuitemcheckbox", { name: "Reduce motion" })).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  expect(getSeasonalScenerySnapshot().motion).toBe("reduced");
});
