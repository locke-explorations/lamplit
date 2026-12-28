// SPDX-License-Identifier: MIT
// Copyright (C) 2026 locke-explorations
// GB Studio 4.3.3 script event: branch on Lamplit format-1 hardware ($FF78==$4C && $FF79==$01).

const id = "EVENT_LAMPLIT_LIVE_BRANCH";
const name = "If Modded Light Hardware Present (Format 1)";
const description = "Runs the True branch only when Lamplit format-1 hardware is detected ($FF78 == $4C and $FF79 == $01); otherwise runs Else with zero writes.";
const groups = ["EVENT_GROUP_CONTROL_FLOW", "EVENT_GROUP_COLOR"];
const subGroups = {
  EVENT_GROUP_CONTROL_FLOW: "EVENT_GROUP_DEVICE",
  EVENT_GROUP_COLOR: "EVENT_GROUP_CONTROL_FLOW",
};

const fields = [
  {
    label: "Use True to load daytime palettes and configure live lighting; use Else to load stock night palettes for ordinary Game Boy Color hardware.",
  },
  {
    key: "true",
    label: "True (Format 1 hardware present)",
    description: "Runs when $FF78 == $4C and $FF79 == $01",
    type: "events",
  },
  {
    key: "__collapseElse",
    label: "Else",
    type: "collapsable",
    defaultValue: true,
    conditions: [
      {
        key: "__disableElse",
        ne: true,
      },
    ],
  },
  {
    key: "false",
    label: "False (stock GBC / unsupported format)",
    description: "Runs when hardware is absent or reports a format other than 1",
    conditions: [
      {
        key: "__collapseElse",
        ne: true,
      },
      {
        key: "__disableElse",
        ne: true,
      },
    ],
    type: "events",
  },
];

const compile = (input, helpers) => {
  const {
    _addComment,
    _stackPushConst,
    _callNative,
    _ifConst,
    _jump,
    _label,
    getNextLabel,
    compileEvents,
  } = helpers;
  const truePath = input.true || [];
  const falsePath = input.__disableElse ? [] : input.false || [];
  const falseLabel = getNextLabel();
  const endLabel = getNextLabel();

  _addComment("If Modded Light Hardware Present (Format 1)");
  _stackPushConst(0);
  _callNative("lamplit_live_vm_found");
  _ifConst(".EQ", ".ARG0", 0, falseLabel, 1);
  compileEvents(truePath);
  _jump(endLabel);
  _label(falseLabel);
  compileEvents(falsePath);
  _label(endLabel);
};

module.exports = {
  id,
  name,
  description,
  groups,
  subGroups,
  fields,
  compile,
  allowedBeforeInitFade: true,
  waitUntilAfterInitFade: false,
};
