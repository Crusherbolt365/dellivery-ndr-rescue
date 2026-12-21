import type { Language, Reason, Action } from "./tms.ts";

export const languages: Language[] = ["en", "hinglish", "hi", "ta"];
type Policy = {
  tone: "warm" | "formal";
  languages: Language[];
  actions: Action[];
};
const standard: Policy = {
  tone: "warm",
  languages,
  actions: ["reattempt", "address", "payment-mode", "rto", "opt-out"],
};
export const policies: Record<string, Policy> = {
  Wakefit: { ...standard, tone: "formal" },
  "Lenskart Lite": { ...standard, tone: "formal" },
};
export const policy = (brand: string) =>
  Object.hasOwn(policies, brand) ? policies[brand] : standard;
export function language(t: string, last: Language): Language {
  if (/[\u0b80-\u0bff]/.test(t)) return "ta";
  if (/[\u0900-\u097f]/.test(t)) return "hi";
  if (
    /\b(ha+n?|ji|nahi|nhi|abhi|aaj|kal|kl|parso+n?|subah|shaa?m|dopahar|bhej|karo|mera|tha|hai|chahiye|kya|sahi|karo|batao|achha|theek|lunga|bhai|yaar|galat|kardo|band|kyun|mat|log)\b/i.test(
      t,
    )
  )
    return "hinglish";
  if (
    /\b(tomorrow|today|yes|no|please|want|send|come|i|you|what|can|never|correct|wrong|it's|thank|thanks|don't|give|my|the)\b/i.test(
      t,
    )
  )
    return "en";
  return last;
}
export const copy = {
  greeting: ["Hi", "Namaste", "नमस्ते", "வணக்கம்"],
  formal: ["Hello", "Namaskar", "नमस्कार", "வணக்கம்"],
  failed: [
    "We couldn’t deliver your",
    "Aapka order deliver nahi ho paya",
    "आपका ऑर्डर डिलीवर नहीं हो पाया",
    "உங்கள் ஆர்டரை வழங்க முடியவில்லை",
  ],
  CUSTOMER_NOT_REACHABLE: [
    "We couldn’t reach you.",
    "Aapse baat nahi ho paayi.",
    "आपसे संपर्क नहीं हो पाया।",
    "உங்களைத் தொடர்பு கொள்ள முடியவில்லை.",
  ],
  FUTURE_DELIVERY_REQUESTED: [
    "You asked for delivery later.",
    "Aapne baad mein delivery maangi thi.",
    "आपने बाद में डिलीवरी मांगी थी।",
    "பிறகு வரச் சொன்னீர்கள்.",
  ],
  CUSTOMER_REFUSED: [
    "The courier marked it refused. Do you still want the order, or should we return it?",
    "Courier ne refused mark kiya hai. Order chahiye ya wapas bhejein?",
    "कूरियर ने मना करने की सूचना दी है। ऑर्डर चाहिए या वापस भेजें?",
    "ஆர்டர் மறுக்கப்பட்டதாக பதிவு உள்ளது. மீண்டும் வேண்டுமா, திருப்பி அனுப்பவா?",
  ],
  NOT_ORDERED: [
    "Our courier heard you didn’t order this. Could someone at home have placed it, or should we return it?",
    "Kya ghar mein kisi ne order kiya tha ya wapas bhejein?",
    "क्या घर में किसी ने ऑर्डर किया था या वापस भेजें?",
    "வீட்டில் யாராவது ஆர்டர் செய்தார்களா அல்லது திருப்பி அனுப்பவா?",
  ],
  ADDRESS_ISSUE: [
    "The courier couldn’t locate your address. Please send the house number and street, nearby landmark and six-digit PIN.",
    "Address nahi mila. House number, street, landmark aur 6 digit PIN bhej dein.",
    "पता नहीं मिला। मकान नंबर, गली, नज़दीकी पहचान और 6 अंकों का पिनकोड भेजें।",
    "முகவரி கிடைக்கவில்லை. வீட்டு எண், தெரு, அருகிலுள்ள அடையாளம் மற்றும் 6 இலக்க பின்கோடு அனுப்பவும்.",
  ],
  COD_NOT_READY: [
    "Cash wasn’t ready. Would you like to pay online or choose another delivery time?",
    "Cash ready nahi tha. Online pay karna hai ya naya time chahiye?",
    "नकद तैयार नहीं था। ऑनलाइन भुगतान करेंगे या नया समय चुनेंगे?",
    "பணம் தயாராக இல்லை. ஆன்லைனில் செலுத்தலாமா அல்லது வேறு நேரம் வேண்டுமா?",
  ],
  schedule: [
    "Which day and time work for you? Morning, afternoon or evening?",
    "Kaunsa din aur time theek rahega? Subah, dopahar ya shaam?",
    "कौन सा दिन और समय ठीक रहेगा? सुबह, दोपहर या शाम?",
    "எந்த நாள், எந்த நேரம் வசதி? காலை, மதியம் அல்லது மாலை?",
  ],
  date: [
    "Which day works for you?",
    "Kaunsa din theek hai?",
    "कौन सा दिन ठीक है?",
    "எந்த நாள் வசதி?",
  ],
  slot: [
    "Morning, afternoon or evening?",
    "Subah, dopahar ya shaam?",
    "सुबह, दोपहर या शाम?",
    "காலை, மதியம் அல்லது மாலை?",
  ],
  invalid: [
    "Please choose today or the next three days, excluding Sunday.",
    "Aaj se 3 din ke andar ka din chunein, Sunday chhod kar.",
    "आज से अगले तीन दिनों तक, रविवार के अलावा कोई दिन चुनें।",
    "இன்று முதல் அடுத்த மூன்று நாட்களுக்குள் ஞாயிறு தவிர ஒரு நாளைத் தேர்ந்தெடுக்கவும்.",
  ],
  line: [
    "Please share your house or flat number and street.",
    "House ya flat number aur street bhejein.",
    "मकान या फ्लैट नंबर और गली बताएं।",
    "வீட்டு எண் மற்றும் தெருவைக் கூறுங்கள்.",
  ],
  landmark: [
    "What’s a nearby landmark?",
    "Paas ka landmark kya hai?",
    "पास की कोई पहचान बताएं।",
    "அருகில் உள்ள அடையாளம் என்ன?",
  ],
  pin: [
    "Please send a valid six-digit PIN.",
    "Sahi 6 digit PIN bhejein.",
    "सही 6 अंकों का पिनकोड भेजें।",
    "சரியான 6 இலக்க பின்கோடு அனுப்பவும்.",
  ],
  unavailable: [
    "We can’t serve that PIN. Please check it or send another six-digit PIN.",
    "Is PIN par delivery nahi hai. Dusra 6 digit PIN bhejein.",
    "इस पिनकोड पर डिलीवरी नहीं है। दूसरा पिनकोड भेजें।",
    "இந்தப் பின்கோடுக்கு சேவை இல்லை. வேறு பின்கோடு அனுப்பவும்.",
  ],
  confirm: [
    "Reply YES to confirm or tell me what to change.",
    "Confirm karne ke liye HAAN likhein ya badlav batayein.",
    "पुष्टि के लिए हाँ लिखें या बदलाव बताएं।",
    "உறுதி செய்ய ஆம் என அனுப்பவும் அல்லது மாற்றம் கூறவும்.",
  ],
  reattempt: [
    "Schedule delivery for",
    "Delivery is din rakhein",
    "इस दिन डिलीवरी रखें",
    "இந்த நாளில் வழங்கலாமா",
  ],
  morning: ["morning", "subah", "सुबह", "காலை"],
  afternoon: ["afternoon", "dopahar", "दोपहर", "மதியம்"],
  evening: ["evening", "shaam", "शाम", "மாலை"],
  address: [
    "Update the delivery address to",
    "Naya address",
    "नया पता",
    "புதிய முகவரி",
  ],
  "payment-mode": [
    "Switch from cash to prepaid? Dellivery will send the payment link.",
    "COD se prepaid karein? Payment link Dellivery bhejega.",
    "नकद की जगह प्रीपेड करें? भुगतान लिंक Dellivery भेजेगा।",
    "முன்பண முறைக்கு மாற்றவா? Dellivery பணம் செலுத்தும் இணைப்பை அனுப்பும்.",
  ],
  rto: [
    "Return this order to the seller?",
    "Order seller ko wapas bhej dein?",
    "ऑर्डर विक्रेता को वापस भेजें?",
    "ஆர்டரை விற்பனையாளருக்குத் திருப்பி அனுப்பவா?",
  ],
  booked: [
    "Delivery scheduled for",
    "Delivery book ho gayi",
    "डिलीवरी तय हो गई",
    "விநியோகம் உறுதி செய்யப்பட்டது",
  ],
  updated: [
    "Your delivery address has been updated. Thank you!",
    "Address update ho gaya. Dhanyavaad!",
    "आपका पता बदल दिया गया है। धन्यवाद!",
    "முகவரி மாற்றப்பட்டது. நன்றி!",
  ],
  paid: [
    "Dellivery has sent the payment link. Your prepaid payment is pending.",
    "Dellivery ne payment link bheja hai. Payment abhi pending hai.",
    "Dellivery ने भुगतान लिंक भेजा है। भुगतान अभी बाकी है।",
    "Dellivery பணம் செலுத்தும் இணைப்பை அனுப்பியுள்ளது. கட்டணம் நிலுவையில் உள்ளது.",
  ],
  returned: [
    "Return to seller confirmed. Thank you for letting us know.",
    "Return confirm ho gaya. Batane ke liye shukriya.",
    "वापसी की पुष्टि हो गई है। बताने के लिए धन्यवाद।",
    "திருப்பி அனுப்புவது உறுதியானது. நன்றி.",
  ],
  stopped: [
    "You’ve opted out. We won’t message you again.",
    "Messages band kar diye hain.",
    "अब आपको संदेश नहीं भेजेंगे।",
    "இனி உங்களுக்கு செய்தி அனுப்ப மாட்டோம்.",
  ],
  close: [
    "Sorry for the trouble. I’ll end this chat. Our delivery support desk is available if you need help.",
    "Takleef ke liye sorry. Chat yahin band karte hain. Zaroorat ho toh support team se baat karein.",
    "असुविधा के लिए खेद है। बातचीत यहीं रोकते हैं। मदद के लिए सहायता टीम से संपर्क करें।",
    "சிரமத்திற்கு மன்னிக்கவும். இத்துடன் முடிக்கிறேன். உதவிக்கு ஆதரவுக் குழுவை அணுகவும்.",
  ],
  boundary: [
    "I can’t offer refunds, discounts or free delivery. Would you like another attempt or a return?",
    "Refund, discount ya free delivery nahi de sakte. Dobara delivery ya return?",
    "रिफंड, छूट या मुफ्त डिलीवरी नहीं दे सकते। दोबारा डिलीवरी या वापसी?",
    "பணத்தைத் திருப்பித் தரவோ, தள்ளுபடி அல்லது இலவச விநியோகம் தரவோ முடியாது. மீண்டும் வழங்கவா அல்லது திருப்பி அனுப்பவா?",
  ],
  redirect: [
    "I can help with this delivery. Would you like a new slot, an address change, online payment or a return?",
    "Main delivery mein help kar sakta hoon. Naya time, address change, online payment ya return?",
    "मैं डिलीवरी में मदद कर सकता हूँ। नया समय, पता बदलना, ऑनलाइन भुगतान या वापसी?",
    "விநியோகத்திற்கு உதவ முடியும். புதிய நேரம், முகவரி மாற்றம், ஆன்லைன் கட்டணம் அல்லது திருப்பி அனுப்ப வேண்டுமா?",
  ],
  reminder: [
    "A quick reminder about your delivery. Do you still need help?",
    "Delivery ke baare mein ek reminder. Madad chahiye?",
    "डिलीवरी की याद दिला रहे हैं। मदद चाहिए?",
    "விநியோகம் பற்றிய நினைவூட்டல். உதவி வேண்டுமா?",
  ],
  desk: [
    "I’ve passed this to our delivery team for review.",
    "Delivery team ko bata diya hai.",
    "मैंने डिलीवरी टीम को बता दिया है।",
    "விநியோகக் குழுவிடம் தெரிவித்துள்ளேன்.",
  ],
  pending: [
    "I’m checking with the courier. This change isn’t confirmed yet.",
    "Courier se check kar rahe hain. Abhi confirm nahi hua.",
    "कूरियर से जाँच जारी है। अभी पुष्टि नहीं हुई है।",
    "சரிபார்க்கிறோம். இன்னும் உறுதி செய்யப்படவில்லை.",
  ],
};
export const say = (l: Language, key: keyof typeof copy) =>
  copy[key][languages.indexOf(l)];
export function opening(l: Language, brand: string, reason: Reason) {
  const intro =
    say(l, policy(brand).tone === "formal" ? "formal" : "greeting") +
    "! " +
    (l === "en"
      ? say(l, "failed") + " " + brand + " order."
      : brand + " · " + say(l, "failed") + ".");
  return (
    intro +
    " " +
    say(l, Object.hasOwn(copy, reason) ? reason : "NOT_ORDERED") +
    (["CUSTOMER_NOT_REACHABLE", "FUTURE_DELIVERY_REQUESTED"].includes(reason)
      ? " " + say(l, "schedule")
      : "")
  );
}
