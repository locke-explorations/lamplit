// made by Lamplit's maker
const TOP = 3;
const KEYS = ["lamp0","lamp1","lamp2"];

const id = "EVENT_LAMPLIT_LANTERNS";
const name = "Lamplit: Lanterns";
const groups = ["EVENT_GROUP_SCENE", "EVENT_GROUP_COLOR"];

const autoLabel = (fetchArg) => "Lanterns: " + KEYS.map((key) => key.replace(/lamp(\d)/, (_, i) => ["amber","rose","teal"][i]) + " " + fetchArg(key)).join(", ");

const fields = [
  { label: "Shows the glowing scene \"Lanterns\". Put it into the scene's \"On Init\" script first. Use it again anywhere to change the lamps." },
  {"key":"lamp0","label":"amber","description":"0 is off, 3 is the brightest","type":"value","min":0,"max":3,"width":"50%","defaultValue":{"type":"number","value":3}},
  {"key":"lamp1","label":"rose","description":"0 is off, 3 is the brightest","type":"value","min":0,"max":3,"width":"50%","defaultValue":{"type":"number","value":0}},
  {"key":"lamp2","label":"teal","description":"0 is off, 3 is the brightest","type":"value","min":0,"max":3,"width":"50%","defaultValue":{"type":"number","value":0}},
];

const number = (value) => ({ type: "number", value });

const compile = (input, helpers) => {
  const { _addComment, _stackPushScriptValue, _stackPushConst, _callNative, _stackPop } = helpers;
  // which of the baked pictures: amber + rose * 4 + teal * 16
  let look = number(0);
  KEYS.forEach((key, i) => {
    const level = { type: "min", valueA: { type: "max", valueA: input[key] || number(0), valueB: number(0) }, valueB: number(TOP) };
    look = i === 0 ? level : { type: "add", valueA: look, valueB: { type: "mul", valueA: level, valueB: number((TOP + 1) ** i) } };
  });
  _addComment("Lamplit: Lanterns");
  _stackPushScriptValue(look);
  _stackPushConst("___bank_lamplit_lanterns");
  _stackPushConst("_lamplit_lanterns");
  _callNative("glow_show");
  _stackPop(3);
};

module.exports = { id, name, description: "The glowing scene \"Lanterns\", made with Lamplit", autoLabel, groups, fields, compile, allowedBeforeInitFade: true, waitUntilAfterInitFade: false };
