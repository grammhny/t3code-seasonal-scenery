import { useGT } from "gt-react";
import { ChevronDownIcon, Flower2Icon, LeafIcon, SnowflakeIcon, SunIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Button } from "../ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Toggle } from "../ui/toggle";
import {
  emitSeasonalAction,
  getSeasonalScenerySnapshot,
  isSeasonOverride,
  isWinterVariationOverride,
  setSeasonOverride,
  setSeasonalEnabled,
  setWinterVariationOverride,
  subscribeSeasonalScenery,
  type SeasonId,
  type SeasonOverride,
  type SeasonalSceneryState,
  type WinterVariationOverride,
} from "./seasonalStore";

const SERVER_SNAPSHOT: SeasonalSceneryState = {
  enabled: true,
  seasonOverride: "auto",
  resolvedSeason: "winter",
  autoSeason: "winter",
  winterVariationOverride: "auto",
  sessionWinterVariation: "cottage",
  activeWinterVariation: "cottage",
};

function SeasonToggleIcon({ season }: { season: SeasonId }) {
  if (season === "spring") return <Flower2Icon className="size-4" aria-hidden />;
  if (season === "summer") return <SunIcon className="size-4" aria-hidden />;
  if (season === "fall") return <LeafIcon className="size-4" aria-hidden />;
  return <SnowflakeIcon className="size-4" aria-hidden />;
}

/**
 * Top-right seasonal scenery toggle and compact native options menu
 * (season override, winter scene variation override, build snowman, reset snow).
 */
export function SeasonalSceneryControls() {
  const gt = useGT();
  const [menuOpen, setMenuOpen] = useState(false);
  const state = useSyncExternalStore(
    subscribeSeasonalScenery,
    getSeasonalScenerySnapshot,
    () => SERVER_SNAPSHOT,
  );

  const toggleTooltip = state.enabled
    ? state.resolvedSeason === "spring"
      ? gt`Hide spring scenery`
      : state.resolvedSeason === "summer"
        ? gt`Hide summer scenery`
        : state.resolvedSeason === "fall"
          ? gt`Hide fall scenery`
          : gt`Hide winter scenery`
    : state.resolvedSeason === "spring"
      ? gt`Show spring scenery`
      : state.resolvedSeason === "summer"
        ? gt`Show summer scenery`
        : state.resolvedSeason === "fall"
          ? gt`Show fall scenery`
          : gt`Show winter scenery`;

  const seasonOptions: ReadonlyArray<{ readonly value: SeasonOverride; readonly label: string }> = [
    { value: "auto", label: gt`Auto (Local Date)` },
    { value: "winter", label: gt`Winter` },
    { value: "spring", label: gt`Spring` },
    { value: "summer", label: gt`Summer` },
    { value: "fall", label: gt`Fall` },
  ];

  const winterVariationOptions: ReadonlyArray<{
    readonly value: WinterVariationOverride;
    readonly label: string;
  }> = [
    { value: "auto", label: gt`Rotate each launch` },
    { value: "cottage", label: gt`Warm-lit house` },
    { value: "igloo", label: gt`Igloo` },
    { value: "classic", label: gt`Quiet classic` },
  ];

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
          data-season={state.resolvedSeason}
          variant="ghost"
          size="sm"
        >
          <SeasonToggleIcon season={state.resolvedSeason} />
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

        <MenuPopup align="end" side="bottom" className="min-w-52">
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
                if (isSeasonOverride(value)) {
                  setSeasonOverride(value);
                }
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
            <MenuGroupLabel>{gt`Winter scene`}</MenuGroupLabel>
            <MenuRadioGroup
              value={state.winterVariationOverride}
              onValueChange={(value) => {
                if (isWinterVariationOverride(value)) {
                  setWinterVariationOverride(value);
                }
              }}
            >
              {winterVariationOptions.map((option) => (
                <MenuRadioItem
                  key={option.value}
                  value={option.value}
                  data-testid={`seasonal-option-winter-${option.value}`}
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="flex-1">{option.label}</span>
                    <MenuRadioItemIndicator />
                  </span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>

          {state.enabled && state.resolvedSeason === "winter" ? (
            <>
              <MenuSeparator />
              <MenuItem
                data-testid="seasonal-action-build-snowman"
                onClick={() => emitSeasonalAction("build-snowman")}
              >
                {gt`Build a Snowman`}
              </MenuItem>
              <MenuItem
                data-testid="seasonal-action-reset-snow"
                onClick={() => emitSeasonalAction("reset-snow")}
              >
                {gt`Reset Snow & Snowmen`}
              </MenuItem>
            </>
          ) : null}
        </MenuPopup>
      </Menu>
    </div>
  );
}
