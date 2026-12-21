// Optional and explicit. Sends simulated customer replies to the configured sandbox.
import { load, pilot, turn } from "../server/service.ts";
import { allowed, ist } from "../server/understand.ts";
if (!process.argv.includes("--simulate"))
  throw Error("Use --simulate to modify your sandbox");
const cases = Object.values((await load(pilot)).cases);
const tomorrow = allowed(ist(Date.now(), 1), Date.now())
  ? "tomorrow"
  : "day after tomorrow";
const plans: [number, string[]][] = [
  [0, ["I was at work. Can you deliver " + tomorrow + " morning?", "Yes"]],
  [1, ["Please come " + tomorrow + " evening", "Confirm"]],
  [2, ["कल शाम को भेज देना", "हाँ"]],
  [5, ["ऑनलाइन भुगतान कर सकता हूँ?", "हाँ"]],
  [6, ["I never ordered this", "Yes"]],
  [7, ["நாளை காலை வாருங்கள்", "ஆம்"]],
  [10, ["Can I pay online?", "Yes"]],
  [11, ["Please deliver " + tomorrow + " afternoon.", "Yes"]],
  [9, ["नहीं चाहिए, वापस ले जाइए।", "हाँ"]],
  [15, ["நாளை மாலை அனுப்புங்கள்.", "ஆம்"]],
  [18, ["I was away, please try " + tomorrow + " evening", "Yes"]],
  [21, ["Can I speak to a human?"]],
  [8, ["What is the delivery discount?"]],
  [3, ["मैं घर पर नहीं था। कल सुबह भेजें।"]],
  [13, ["My address has changed."]],
  [
    16,
    ["I missed your call. Can you come " + tomorrow + "?", "Evening please."],
  ],
];
for (const [i, turns] of plans) {
  const c = cases[i];
  if (c?.phase !== "waiting") continue;
  for (const t of turns) {
    const r = await turn(pilot, c.id, "customer", t);
    console.log(i, r.c.phase, r.c.commands.at(-1)?.error || "");
  }
}
