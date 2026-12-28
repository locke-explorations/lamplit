// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// GB Studio 4.3.3 script event: explicit $C3 control ($00/$01 one-set vs $02/$03 two-set).

const id = "EVENT_LAMPLIT_LIVE_CONTROL";
const name = "Lamplit Live: Control";
const description = "Enables, pauses, or disables live lighting with an explicit One-Set ($00/$01) or Two-Set ($02/$03) mode so two-set scenes keep bit 1 set.";
const groups = ["EVENT_GROUP_COLOR", "EVENT_GROUP_SCENE"];

const MODE_LABELS = {
  0: "Off — One-Set ($00)",
  1: "On — One-Set ($01)",
  2: "Pause / Off — Two-Set ($02)",
  3: "On — Two-Set ($03)",
};

const parseMode = (raw) => {
  if (raw === undefined || raw === null) {
    return 3;
  }
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (!Number.isInteger(n) || n < 0 || n > 3) {
    throw new Error(`Invalid Lamplit Live control mode: ${String(raw)} (expected 0, 1, 2, or 3)`);
  }
  return n;
};

const autoLabel = (fetchArg) => {
  const raw = fetchArg("mode");
  const n = Number(raw);
  return `Lamplit Live Control: ${MODE_LABELS[n] || raw}`;
};

const fields = [
  {
    label: "Writes control register $C3 (bit 0: light on, bit 1: second mark set). In two-set scenes, pause with $02 and resume with $03 so attribute bit 4 stays bound to Set 2.",
  },
  {
    key: "mode",
    label: "Control Mode ($C3)",
    description: "Explicitly selects one-set ($00/$01) or two-set ($02/$03) behavior",
    type: "select",
    options: [
      ["0", "Off — One-Set ($00)"],
      ["1", "On — One-Set ($01)"],
      ["2", "Pause / Off — Two-Set ($02, keeps bit 1)"],
      ["3", "On — Two-Set ($03)"],
    ],
    defaultValue: "3",
  },
];

const compile = (input, helpers) => {
  const { _addComment, _stackPushConst, _callNative, _stackPop } = helpers;
  const mode = parseMode(input.mode);
  _addComment(`Lamplit Live: Control (${MODE_LABELS[mode]})`);
  _stackPushConst(mode);
  _callNative("lamplit_live_vm_control");
  _stackPop(1);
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
