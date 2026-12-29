// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// GB Studio 4.3.3 script event: set one palette entry's live-light mark (BG/Sprite, Set 1/Set 2).

const id = "EVENT_LAMPLIT_LIVE_MARK";
const name = "Lamplit Live: Set Palette Mark";
const description = "Sets glow (0..15) and cover (0..14), or Plain ($0F), for one background or sprite palette entry in Set 1 or Set 2.";
const groups = ["EVENT_GROUP_COLOR", "EVENT_GROUP_SCENE"];

const BASES = {
  first: { bkg: 0x80, sprite: 0xa0 },
  second: { bkg: 0x40, sprite: 0x60 },
};

const autoLabel = (fetchArg) => {
  const target = fetchArg("target") === "sprite" ? "Sprite" : "BG";
  const setLabel = fetchArg("set") === "second" ? "Set 2" : "Set 1";
  const pal = fetchArg("palette");
  const col = fetchArg("color");
  if (fetchArg("plain") === "true" || fetchArg("plain") === true) {
    return `Lamplit Live Mark: ${target} ${setLabel} P${pal}:C${col} Plain ($0F)`;
  }
  return `Lamplit Live Mark: ${target} ${setLabel} P${pal}:C${col} Glow ${fetchArg("glow")} Cover ${fetchArg("cover")}`;
};

const fields = [
  {
    label: "Sets one palette entry mark ($40-$BF). Enable Plain ($0F) for text and menus so they stay unmodified and cast/receive no light.",
  },
  {
    key: "target",
    label: "Target",
    type: "select",
    options: [
      ["bkg", "Background ($80/$40)"],
      ["sprite", "Sprite ($A0/$60)"],
    ],
    width: "50%",
    defaultValue: "bkg",
  },
  {
    key: "set",
    label: "Mark Set",
    type: "select",
    options: [
      ["first", "Set 1 (default)"],
      ["second", "Set 2 (attr bit 4)"],
    ],
    width: "50%",
    defaultValue: "first",
  },
  {
    key: "palette",
    label: "Palette (0-7)",
    description: "Palette index 0 to 7",
    type: "value",
    min: 0,
    max: 7,
    width: "50%",
    defaultValue: { type: "number", value: 0 },
  },
  {
    key: "color",
    label: "Color (0-3)",
    description: "Color index 0 to 3 within the palette",
    type: "value",
    min: 0,
    max: 3,
    width: "50%",
    defaultValue: { type: "number", value: 0 },
  },
  {
    key: "plain",
    label: "Plain ($0F: unmodified, for text/menus)",
    description: "Shows the exact color with no lighting, emission, or shadow casting",
    type: "checkbox",
    defaultValue: false,
  },
  {
    key: "glow",
    label: "Glow (0-15)",
    description: "0 is none, 8 lantern, 12 street lamp, 15 flash",
    type: "value",
    min: 0,
    max: 15,
    width: "50%",
    defaultValue: { type: "number", value: 0 },
    conditions: [{ key: "plain", ne: true }],
  },
  {
    key: "cover",
    label: "Cover (0-14)",
    description: "0 lets all light through, 10 wall, 14 nearly opaque (capped at 14 so Plain is explicit)",
    type: "value",
    min: 0,
    max: 14,
    width: "50%",
    defaultValue: { type: "number", value: 0 },
    conditions: [{ key: "plain", ne: true }],
  },
];

const number = (value) => ({ type: "number", value });

const clamp = (value, min, max) => {
  const input = value && typeof value === "object" ? value : number(Number(value) || 0);
  if (input.type === "number") {
    const n = Number(input.value);
    return number(Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : min);
  }
  return {
    type: "min",
    valueA: { type: "max", valueA: input, valueB: number(min) },
    valueB: number(max),
  };
};

const addScaled = (base, factor, val) => {
  if (base.type === "number" && val.type === "number") {
    return number(base.value + factor * val.value);
  }
  return {
    type: "add",
    valueA: base,
    valueB: factor === 1 ? val : { type: "mul", valueA: val, valueB: number(factor) },
  };
};

const compile = (input, helpers) => {
  const { _addComment, _stackPushScriptValue, _callNative, _stackPop } = helpers;
  const target = input.target === "sprite" ? "sprite" : "bkg";
  const setName = input.set === "second" ? "second" : "first";
  if (input.target !== undefined && input.target !== "bkg" && input.target !== "sprite") {
    throw new Error(`Invalid Lamplit Live mark target: ${String(input.target)}`);
  }
  if (input.set !== undefined && input.set !== "first" && input.set !== "second") {
    throw new Error(`Invalid Lamplit Live mark set: ${String(input.set)}`);
  }

  const pal = clamp(input.palette, 0, 7);
  const col = clamp(input.color, 0, 3);
  const addr = addScaled(addScaled(number(BASES[setName][target]), 4, pal), 1, col);

  const mark = input.plain
    ? number(0x0f)
    : addScaled(addScaled(number(0), 16, clamp(input.glow, 0, 15)), 1, clamp(input.cover, 0, 14));

  _addComment("Lamplit Live: Set Palette Mark");
  _stackPushScriptValue(addr);
  _stackPushScriptValue(mark);
  _callNative("lamplit_live_vm_mark");
  _stackPop(2);
};

module.exports = {
  id,
  name,
  description,
  autoLabel,
  groups,
  fields,
  compile,
  allowedBeforeInitFade: true,
  waitUntilAfterInitFade: false,
};
