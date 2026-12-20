import { useGT, useLocale } from "gt-react";
import { ChevronDownIcon, Flower2Icon, LeafIcon, SnowflakeIcon, SunIcon } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";

import { Button } from "../ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemDetail,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Toggle } from "../ui/toggle";
import { HOLIDAY_SCENES, REGULAR_SCENES, holidayWindowFor, type SceneId } from "./sceneCatalog";
import {
  emitSeasonalAction,
  getSeasonalScenerySnapshot,
  isSceneOverrideForSeason,
  isSeasonOverride,
  setHolidaySpecialsEnabled,
  setMotionPreference,
  setSceneOverride,
  setSeasonOverride,
  setSeasonalEnabled,
  subscribeSeasonalScenery,
  type SceneOverride,
  type SeasonId,
  type SeasonOverride,
  type SeasonalSceneryState,
} from "./seasonalStore";

const SERVER_SNAPSHOT: SeasonalSceneryState = {
  enabled: true,
  seasonOverride: "auto",
  resolvedSeason: "winter",
  autoSeason: "winter",
  sceneOverrides: { winter: "auto", spring: "auto", summer: "auto", fall: "auto" },
  sceneOverride: "auto",
  activeScene: "cottage",
  activeHolidayScenes: [],
  holidaySpecials: true,
  motion: "system",
};

function SeasonToggleIcon({ season }: { season: SeasonId }) {
  if (season === "spring") return <Flower2Icon className="size-4" aria-hidden />;
  if (season === "summer") return <SunIcon className="size-4" aria-hidden />;
  if (season === "fall") return <LeafIcon className="size-4" aria-hidden />;
  return <SnowflakeIcon className="size-4" aria-hidden />;
}

function sceneOptionTestId(season: SeasonId, value: SceneOverride): string {
  return season === "winter"
    ? `seasonal-option-winter-${value}`
    : `seasonal-option-scene-${season}-${value}`;
}

function formatHolidayHint(scene: SceneId, locale: string): string {
  const range = holidayWindowFor(scene, new Date());
  if (!range) return "";
  try {
    const fmt = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" });
    return fmt.formatRange(range.start, range.end);
  } catch {
    return "";
  }
}

/**
 * Top-right seasonal scenery toggle and compact options menu: season, the resolved
 * season's scene (rotation, named scenes, holiday specials), motion and season actions.
 */
export function SeasonalSceneryControls() {
  const gt = useGT();
  const locale = useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const state = useSyncExternalStore(
    subscribeSeasonalScenery,
    getSeasonalScenerySnapshot,
    () => SERVER_SNAPSHOT,
  );
  const season = state.resolvedSeason;

  const toggleTooltip = state.enabled
    ? season === "spring"
      ? gt`Hide spring scenery`
      : season === "summer"
        ? gt`Hide summer scenery`
        : season === "fall"
          ? gt`Hide fall scenery`
          : gt`Hide winter scenery`
    : season === "spring"
      ? gt`Show spring scenery`
      : season === "summer"
        ? gt`Show summer scenery`
        : season === "fall"
          ? gt`Show fall scenery`
          : gt`Show winter scenery`;

  const seasonOptions: ReadonlyArray<{ readonly value: SeasonOverride; readonly label: string }> = [
    { value: "auto", label: gt`Auto (Local Date)` },
    { value: "winter", label: gt`Winter` },
    { value: "spring", label: gt`Spring` },
    { value: "summer", label: gt`Summer` },
    { value: "fall", label: gt`Fall` },
  ];

  const sceneLabels: Readonly<Record<SceneId, string>> = {
    cottage: gt`Warm-lit house`,
    igloo: gt`Igloo`,
    classic: gt`Quiet classic`,
    pines: gt`Pine grove`,
    pond: gt`Frozen pond`,
    "holiday-lights": gt`Holiday lights`,
    "new-year": gt`New Year's Eve`,
    "lunar-new-year": gt`Lunar New Year`,
    valentines: gt`Valentine's Day`,
    blossom: gt`Blossoms & daisies`,
    tulips: gt`Tulip garden`,
    showers: gt`Spring showers`,
    "st-patricks": gt`St. Patrick's Day`,
    easter: gt`Easter`,
    beach: gt`Sandy beach`,
    sandcastle: gt`Sandcastle`,
    tidepool: gt`Tide pool`,
    midsummer: gt`Midsummer`,
    fireworks: gt`Summer fireworks`,
    leaves: gt`Leaf carpet`,
    orchard: gt`Apple orchard`,
    woodland: gt`Woodland`,
    halloween: gt`Halloween`,
    harvest: gt`Harvest`,
  };

  const sceneGroupLabel =
    season === "spring"
      ? gt`Spring scene`
      : season === "summer"
        ? gt`Summer scene`
        : season === "fall"
          ? gt`Fall scene`
          : gt`Winter scene`;

  const resetLabel =
    season === "spring"
      ? gt`Reset Petals`
      : season === "summer"
        ? gt`Reset Sand`
        : season === "fall"
          ? gt`Reset Leaves`
          : gt`Reset Snow & Snowmen`;
  const activeNowLabel = gt`Active now`;

  const onSceneChange = (value: unknown): void => {
    if (isSceneOverrideForSeason(season, value)) setSceneOverride(season, value);
  };

  const renderSceneItem = (value: SceneOverride, label: string, detail?: ReactNode) => (
    <MenuRadioItem key={value} value={value} data-testid={sceneOptionTestId(season, value)}>
      <span className="flex items-center justify-between gap-3">
        <span className="flex-1">{label}</span>
        {detail}
        <MenuRadioItemIndicator />
      </span>
    </MenuRadioItem>
  );

  return (
    <div className="flex h-full shrink-0 items-center gap-0.5 [-webkit-app-region:no-drag]">
      <SharedTooltipTrigger
        render={<span className="flex shrink-0" />}
        label={toggleTooltip}
        side="bottom"
      >
        <Toggle
          className="relative z-10 shrink-0 pointer-coarse:after:inset-x-0! pointer-coarse:after:min-w-0! [-webkit-app-region:no-drag]"
          pressed={state.enabled}
          onPressedChange={setSeasonalEnabled}
          aria-label={gt`Toggle seasonal scenery`}
          data-testid="winter-scenery-toggle"
          data-season={season}
          variant="ghost"
          size="sm"
        >
          <SeasonToggleIcon season={season} />
        </Toggle>
      </SharedTooltipTrigger>

      <Menu open={menuOpen} onOpenChange={setMenuOpen}>
        <SharedTooltipTrigger
          render={
            <MenuTrigger
              render={
                <Button
                  className="h-8 w-5 shrink-0 pointer-coarse:after:hidden! sm:h-7 sm:w-5 [-webkit-app-region:no-drag]"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={gt`Seasonal scenery options`}
                  data-testid="seasonal-scenery-menu-trigger"
                />
              }
            />
          }
          label={gt`Seasonal scenery options`}
          side="bottom"
          disabled={menuOpen}
        >
          <ChevronDownIcon className="size-3 opacity-75" aria-hidden />
        </SharedTooltipTrigger>

        <MenuPopup align="end" side="bottom" className="min-w-56">
          <MenuCheckboxItem
            variant="switch"
            checked={state.enabled}
            onCheckedChange={setSeasonalEnabled}
            data-testid="seasonal-scenery-menu-enabled"
          >
            {gt`Seasonal scenery`}
          </MenuCheckboxItem>

          <MenuSeparator />

          <MenuGroup>
            <MenuGroupLabel>{gt`Season`}</MenuGroupLabel>
            <MenuRadioGroup
              value={state.seasonOverride}
              onValueChange={(value) => {
                if (isSeasonOverride(value)) setSeasonOverride(value);
              }}
            >
              {seasonOptions.map((option) => (
                <MenuRadioItem
                  key={option.value}
                  value={option.value}
                  data-testid={`seasonal-option-season-${option.value}`}
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="flex-1">{option.label}</span>
                    <MenuRadioItemIndicator />
                  </span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>

          <MenuSeparator />

          <MenuGroup>
            <MenuGroupLabel>{sceneGroupLabel}</MenuGroupLabel>
            <MenuRadioGroup value={state.sceneOverride} onValueChange={onSceneChange}>
              {renderSceneItem("auto", gt`Rotate each launch`)}
              {REGULAR_SCENES[season].map((scene) => renderSceneItem(scene, sceneLabels[scene]))}
            </MenuRadioGroup>
          </MenuGroup>

          <MenuGroup>
            <MenuGroupLabel>{gt`Holiday specials`}</MenuGroupLabel>
            <MenuRadioGroup value={state.sceneOverride} onValueChange={onSceneChange}>
              {HOLIDAY_SCENES[season].map((scene) =>
                renderSceneItem(
                  scene,
                  sceneLabels[scene],
                  <MenuItemDetail>
                    {state.activeHolidayScenes.includes(scene) ? (
                      <span
                        className="me-1.5 inline-block size-1.5 rounded-full bg-primary align-middle"
                        role="img"
                        aria-label={activeNowLabel}
                        data-testid={`seasonal-holiday-active-${scene}`}
                      />
                    ) : null}
                    {formatHolidayHint(scene, locale)}
                  </MenuItemDetail>,
                ),
              )}
            </MenuRadioGroup>
          </MenuGroup>

          <MenuSeparator />

          <MenuCheckboxItem
            checked={state.holidaySpecials}
            onCheckedChange={setHolidaySpecialsEnabled}
            data-testid="seasonal-scenery-holiday-specials"
          >
            {gt`Holiday specials in rotation`}
          </MenuCheckboxItem>
          <MenuCheckboxItem
            checked={state.motion === "reduced"}
            onCheckedChange={(checked) => setMotionPreference(checked ? "reduced" : "system")}
            data-testid="seasonal-scenery-reduce-motion"
          >
            {gt`Reduce motion`}
          </MenuCheckboxItem>

          {state.enabled ? (
            <>
              <MenuSeparator />
              {season === "winter" ? (
                <MenuItem
                  data-testid="seasonal-action-build-snowman"
                  onClick={() => emitSeasonalAction("build-snowman")}
                >
                  {gt`Build a Snowman`}
                </MenuItem>
              ) : null}
              <MenuItem
                data-testid="seasonal-action-reset-snow"
                onClick={() => emitSeasonalAction("reset-snow")}
              >
                {resetLabel}
              </MenuItem>
            </>
          ) : null}
        </MenuPopup>
      </Menu>
    </div>
  );
}
