// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// GB Studio 4.3.3 script event: set live ambient RGB (0..255) on Lamplit format-1 hardware.

const id = "EVENT_LAMPLIT_LIVE_AMBIENT";
const name = "Lamplit Live: Set Ambient Light";
const description = "Sets the live ambient light color (RGB 0..255) when Lamplit format-1 hardware is present. Does nothing on stock consoles.";
const groups = ["EVENT_GROUP_COLOR", "EVENT_GROUP_SCENE"];

const autoLabel = (fetchArg) =>
  `Lamplit Live Ambient: R ${fetchArg("r")}, G ${fetchArg("g")}, B ${fetchArg("b")}`;

const fields = [
  {
    label: "Sets ambient light everywhere ($C0-$C2). 0 is dark, 255 is full daylight. Harmless on stock GBC.",
  },
  {
    key: "r",
    label: "Red",
    description: "0 is none, 255 is full daylight",
    type: "value",
    min: 0,
    max: 255,
    width: "33%",
    defaultValue: { type: "number", value: 255 },
  },
  {
    key: "g",
    label: "Green",
    description: "0 is none, 255 is full daylight",
    type: "value",
    min: 0,
    max: 255,
    width: "33%",
    defaultValue: { type: "number", value: 255 },
  },
  {
    key: "b",
    label: "Blue",
    description: "0 is none, 255 is full daylight",
    type: "value",
    min: 0,
    max: 255,
    width: "33%",
    defaultValue: { type: "number", value: 255 },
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

const compile = (input, helpers) => {
  const { _addComment, _stackPushScriptValue, _callNative, _stackPop } = helpers;
  _addComment("Lamplit Live: Set Ambient Light");
  _stackPushScriptValue(clamp(input.r, 0, 255));
  _stackPushScriptValue(clamp(input.g, 0, 255));
  _stackPushScriptValue(clamp(input.b, 0, 255));
  _callNative("lamplit_live_vm_ambient");
  _stackPop(3);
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
