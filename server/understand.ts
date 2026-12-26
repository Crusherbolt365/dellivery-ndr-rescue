import type { Payload } from "./tms.js";

export function normalizeDigits(t: string) {
  return t.replace(/[०-९௦-௯]/g, (ch) =>
    String(ch.charCodeAt(0) - (ch >= "௦" ? 0x0be6 : 0x0966)),
  );
}

export const stop = (t: string) =>
  /^(?:please\s+)?stop\b(?!\s+(?:wasting|the delivery|delivery|this order|my order))|(?<!bus )(?<!auto )(?<!railway )(?<!tram )\bstop[!. ]*$|unsubscribe|opt[\s-]?out|do(?:n't| not) (?:text|message|contact|ping)|no more messages|stop (?:sending|messaging|texting|contacting)|(?:message|msg|sms|संदेश|मैसेज).{0,16}(?:band|mat bhej|बंद|मत भेज)|^स्टॉप|செய்தி.*(?:வேண்டாம்|அனுப்பாத)|^நிறுத்து/i.test(
    t,
  );
export const abusive = (t: string) =>
  /idiot|stupid|useless|go to hell|fuck|bitch|shit|asshole|bastard|moron|pagal|bekaa?r|bakwaas|chutiya|madarchod|harami|बेवकूफ|बेकार|पागल|बकवास|பயனற்ற|முட்டாள்|தொல்லை|நாசமா/i.test(
    t,
  );
export const promise = (t: string) =>
  /refund|discount|cashback|money back|free (?:shipping|delivery)|(?:delivery|shipping) (?:is )?free|no (?:delivery|shipping) (?:fee|charge)|promo code|coupon|muft|chhoot|waive|छूट|रिफंड|मुफ्त|पैसे वापस|தள்ளுபடி|இலவச|பணம் திரும்ப|paise wapas/i.test(
    t,
  );
export const affirmative = (t: string) =>
  /^(?:yes+|y|yep|yeah|sure|ok(?:ay)?|confirm(?:ed)?|correct|right|go ahead|do it|sounds good|please proceed|ha+n*|hanji|haanji|ji|sahi|theek|thik|हाँ|हां|हा|जी|सही|ठीक|ஆம்|ஆமாம்|சரி|aama|seri)(?:[\s,!.।✅👍🙏]*(?:please|yes|ok|correct|that['’]?s|it|is|right|go ahead|do it|confirm(?:ed)?|proceed|book it|thanks|ji|sahi|hai|kar do|karo|bilkul|theek|thik|सही|है|जी|ठीक|करें|कर दो|சரி|நன்றி))*[\s,!.।✅👍🙏]*$|^👍$/iu.test(
    t,
  );
export const negative = (t: string) =>
  /^(?:no|nope|nahi|nhi|नहीं|இல்லை|wrong|incorrect|change it|cancel that)[\s!.।]*$/i.test(
    t,
  );
export const refusal = (t: string) =>
  /never (?:placed|ordered)|(?:didn't|did not|haven't|not) (?:place|order)|not (?:mine|my order|interested)|(?:don't|dont|do not|won't|can't|cannot) (?:need|want|accept|take)|refuse|send (?:it |this )?back|cancel\b|return (?:it|this|the|my|to)|^return$|stop (?:the |my )?delivery|mera order nahi|maine nahi (?:kiya|mangaya)|nahi mangaya|vendam|^rto\b|nahi chahi|nhi chahi|nahi lena|order.*(?:nahi|nhi) (?:ki|kara)|wap[ia]s|नहीं चाहिए|नही चाहिए|नहीं किया|रद्द|वापस|செய்யவில்லை|ரத்து|வேண்டாம்|திருப்பி/i.test(
    t,
  ) &&
  !/don't (?:cancel|return|send)|do not (?:cancel|return)|(?:cancel|return) (?:mat|nahi)|can i return|how (?:to|do i) return/i.test(
    t,
  );
export const online = (t: string) =>
  /pre[\s-]?paid|online|upi|pay(?:ment)? link|pay now|card payment|ऑनलाइन|भुगतान लिंक|यूपीआई|ஆன்லைன|இணைப்பு|முன்பண/i.test(
    t,
  ) &&
  !/(?:don't|not|no|cannot|can't).{0,10}(?:online|prepaid|upi)|online nahi/i.test(
    t,
  );
export const handoff = (t: string) =>
  /\b(human|operator|supervisor|representative|agent|support team|insaan)\b|इंसान|प्रतिनिधि|மனித/i.test(
    t,
  );

// Local nearest-neighbour classifier for paraphrases outside the high-precision rules.
// Character trigrams handle code switching and common transliteration variants.
const examples = {
  schedule: [
    "reschedule my delivery",
    "try another time",
    "come again later",
    "please deliver again",
    "dobara bhej do",
    "phir se delivery",
    "फिर से भेजें",
    "மீண்டும் அனுப்புங்கள்",
  ],
  address: [
    "change my delivery location",
    "wrong house number",
    "new delivery address",
    "pata badalna hai",
    "पता बदलना है",
    "முகவரி மாற்றம்",
  ],
  prepaid: [
    "send a link to pay",
    "can i pay digitally",
    "pay before delivery",
    "digital payment",
    "link se pay karna hai",
  ],
  return: [
    "take it back",
    "i no longer need this",
    "i did not buy this",
    "this is someone elses order",
    "order mera nahi hai",
    "mujhe nahi lena hai",
  ],
  desk: [
    "connect me with someone",
    "talk to a person",
    "speak to a manager",
    "let me talk to customer service",
  ],
};
function vector(t: string) {
  const s = " " + t.toLowerCase().replace(/\s+/g, " ") + " ";
  const v = new Set<string>();
  for (let i = 0; i < s.length - 2; i++) v.add(s.slice(i, i + 3));
  return v;
}
const training = Object.entries(examples).flatMap(([intent, examples]) =>
  examples.map((s) => ({ intent, v: vector(s) })),
);
export function classify(t: string) {
  const x = vector(t);
  let best = 0.59,
    label = "";
  for (const { intent, v } of training) {
    let common = 0;
    for (const token of v) if (x.has(token)) common++;
    const similarity = common / Math.sqrt(x.size * v.size);
    if (similarity > best) {
      best = similarity;
      label = intent;
    }
  }
  return label;
}

export function ist(now: number, offset = 0) {
  return new Date(now + 19800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function allowed(date: string, now: number) {
  return (
    [0, 1, 2, 3].some((i) => date === ist(now, i)) &&
    new Date(date).getUTCDay() !== 0
  );
}
export function schedule(t: string, now: number) {
  const s = t.toLowerCase();
  let date = s.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  const day = s.match(
    /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday)?\b/,
  )?.[1];
  const delta =
    /day after (?:tomorrow|tmrw)|\b(parsu|parso+n?|parson|narso|naalai marunaal)\b|परस[ोों]|நாளை\s*மறுநாள்|in (?:two|2) days/.test(
      s,
    )
      ? 2
      : /in (?:three|3) days|3 din|तीन दिन/.test(s)
        ? 3
        : /tom+or+ow|\b(tmrw|tmw|tom|kal|kl|kaal|naalai|naalaiku)\b|कल|நாளை/.test(
              s,
            )
          ? 1
          : /\b(today|tonight|aaj|aj)\b|आज|இன்று/.test(s)
            ? 0
            : undefined;
  if (!date && delta !== undefined) date = ist(now, delta);
  if (!date && day)
    date = ist(
      now,
      (["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(day) -
        new Date(ist(now)).getUTCDay() +
        7) %
        7,
    );
  if (
    /next week|next month|in (?:[4-9]|\d\d+|four|five|six|seven) days|अगले हफ्ते|agle hafte|ஞாயிறு|रविवार/.test(
      s,
    )
  )
    date = "invalid";
  const slots = [
    /morning|mrng|subha|suba+h?|subeh|savera|सुबह|காலை|kaalai/,
    /afternoon|\bnoon\b|dopahr|dopar|duphar|dop[ae]?h?[ae]?r|dupehar|दोपहर|மதியம்|mathiyam/,
    /evening|evng|tonight|sha+a?m|शाम|மாலை|maalai/,
  ];
  const matches = slots
    .map((r, i) => (r.test(s) ? ["morning", "afternoon", "evening"][i] : null))
    .filter(Boolean);
  let slot = matches.length === 1 ? matches[0] : undefined;
  const time = s.match(/\b(1[0-2]|[1-9])(?::\d\d)?\s*([ap])\.?m\b/);
  if (time)
    slot =
      time[2] === "a"
        ? "morning"
        : +time[1] >= 5 && +time[1] < 12
          ? "evening"
          : "afternoon";
  return { date, slot, ambiguous: matches.length > 1 };
}

// Remove compound day phrases before testing shorter day names.
export function severalDays(t: string) {
  const s = t
    .toLowerCase()
    .replace(/day after (?:tomorrow|tmrw)|நாளை\s*மறுநாள்/g, " +two ");
  const days = [
    /\b(today|tonight|aaj|aj)\b|आज|இன்று/,
    /\b(tomorrow|tmrw|tmw|kal|kl|naalai)\b|कल|நாளை/,
    /\+two|\bparso+n?\b|परसों/,
  ];
  const named = new Set(
    s.match(
      /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d\d-\d\d)\b/g,
    ),
  );
  return named.size + days.filter((d) => d.test(s)).length > 1;
}
const clean = (s: string) => s.replace(/^[\s,:.।-]+|[\s,:.।-]+$/g, "").trim();
export function address(t: string, old: Payload, city: string) {
  const fields = { ...old, city: old.city || city } as Payload;
  if (
    /\b(?:flat|house|plot|unit|door|block)\s*[\w-]*\d/i.test(t) &&
    old.line1
  ) {
    delete fields.landmark;
    delete fields.pincode;
  }
  const pin =
    t.match(/(?:^|[^\d])(\d{5,8})(?!\d)/)?.[1] ||
    t.match(/(?:pincode|pin|पिनकोड|பின்கோடு)\s*:?\s*(\d{1,4})\b/i)?.[1];
  if (pin) fields.pincode = pin;
  let s = clean(
    t.replace(
      /(?:pin(?:\s*code)?|zip|पिन(?:कोड)?|பின்கோடு)?\s*[:\-]?\s*\b\d{5,8}\b(?:\s*(?:hai|है))?/gi,
      "",
    ),
  );
  s = s.replace(
    /^.*(?:[।.]\s+(?=(?:flat|house|plot|block|door|unit|[a-z]-?\d|\d))|(?:full |new |my )?address(?: is|:)\s*|it is\s+|it's\s+|पता है\s*|முகவரி:\s*)/i,
    "",
  );
  const suffix = s.match(/(?:^|,)\s*([^,]+?)\s*(?:ke paas|के पास|அருகில்)\s*$/i);
  const near = s.match(
    /(?:^|[\s,])(?:near(?:by)?|opposite|beside|behind|landmark(?: is)?|next to|पास में|नज़दीक|அருகில்)\s*[:\-]?\s*(.+)$/i,
  );
  const mark = near || suffix;
  if (mark) {
    fields.landmark = clean(mark[1]);
    s = clean(s.slice(0, mark.index));
  }
  if (fields.landmark?.toLowerCase().endsWith(", " + city.toLowerCase()))
    fields.landmark = fields.landmark.slice(0, -city.length - 2);
  if (s.toLowerCase().endsWith(", " + city.toLowerCase()))
    s = s.slice(0, -city.length - 2);
  if (/\d/.test(s) && s.length >= 1) fields.line1 = clean(s);
  else if (
    !mark &&
    !pin &&
    old.line1 &&
    /^\d+$/.test(old.line1) &&
    s.length > 2
  )
    fields.line1 = old.line1 + ", " + s;
  else if (!mark && !pin && old.line1 && !old.landmark && s.length > 2)
    fields.landmark = s;
  else if (
    !mark &&
    !pin &&
    old.line1 &&
    !/[a-zA-Z\u0900-\u0bff]/.test(old.line1) &&
    s.length > 2
  )
    fields.line1 = old.line1 + ", " + s;
  return fields;
}
