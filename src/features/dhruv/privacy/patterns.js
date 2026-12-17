import { WB_END, WB_START } from "./wordBoundary.js";

// Each rule: { type, regex, group?, optional?, normalizeDigits? }
// type            -> becomes the token name, e.g. [[EMAIL_1]]
// group           -> if set, only that capture group is masked (not the whole match)
// optional        -> only runs if you turn it on in maskText options
// normalizeDigits -> normalize Devanagari digits (०-९) to ASCII for detection only
// ORDER MATTERS: specific patterns first.

// Builds "[Ss]olutions|[Tt]echnologies..." so "Solutions" and "solutions" both match
const anyCase = (words) =>
  words.map((w) => `[${w[0].toUpperCase()}${w[0].toLowerCase()}]${w.slice(1)}`).join("|");

// Words that usually end a company name even without "Pvt Ltd"
const COMPANY_WORDS = anyCase([
  "solutions", "technologies", "technology", "tech", "systems", "labs", "studio", "studios",
  "services", "software", "consulting", "enterprises", "industries", "group", "agency",
  "infotech", "digital", "ventures", "networks", "media", "works", "global", "softwares",
]);

// Sentence-starting words that must not be swallowed into a name
const NOT_A_NAME_START =
  "Contact|Please|Dear|Our|The|We|With|From|Hi|Hello|Thanks|Regards|Call|Email|Mail|At|For|To|And|Also|Client|Company|Visit|Ask|Send|Meet";

// Common English / brief words that must not be detected as person names
export const COMMON_NON_NAME_WORDS = [
  "Now", "Today", "Tomorrow", "Tonight", "Yesterday", "Soon", "Later", "Asap", "Anytime", "Immediately", "Urgent",
  "Back", "Me", "Us", "You", "Him", "Her", "Them", "It", "This", "That", "These", "Those",
  "My", "Our", "Your", "His", "Their", "Its", "The", "A", "An", "All", "Any", "Some", "Each", "Every", "Both", "No", "None",
  "One", "Two", "First", "Next", "Last", "At", "On", "In", "To", "For", "From", "With", "By", "Of", "About",
  "Before", "After", "Between", "During", "Until", "Via", "As", "If", "Or", "And", "But",
  "Sir", "Sirs", "Madam", "Mam", "Maam", "Team", "Folks", "Guys", "Everyone", "Everybody", "Anyone", "Someone",
  "Friend", "Friends", "Partner", "Partners", "Colleague", "Designer", "Developer", "Engineer", "Freelancer",
  "Agency", "Vendor", "Staff", "Support", "Sales", "Admin", "Help", "Care", "Desk", "Center", "Centre", "Office",
  "Department", "World", "There", "Here", "Again", "So", "Much", "Very", "More", "Most", "New", "Old",
  "Good", "Great", "Best", "Warm", "Kind", "Happy", "Glad", "Sorry", "Please", "Welcome", "Note", "Update",
  "Check", "Confirm", "Send", "Get", "Make", "Build", "Building", "Create", "Design", "Start", "Open", "Close",
  "Button", "Booking", "Feature", "Features", "Option", "Options", "Request", "Requests",
  "Form", "Forms", "Page", "Pages", "Site", "Sites", "Website", "Websites", "Web", "App", "Apps",
  "Logo", "Logos", "Screen", "Screens", "Section", "Sections", "Reason", "Reasons", "Point", "Points",
  "Thing", "Things", "Part", "Parts", "Idea", "Ideas", "Goal", "Goals", "Issue", "Issues", "Problem", "Problems",
  "User", "Users", "Client", "Clients", "Customer", "Customers", "Order", "Orders", "Payment", "Payments",
  "Content", "Copy", "Text", "Photo", "Photos", "Image", "Images", "Picture", "Pictures", "Domain", "Hosting",
  "Portal", "Dashboard", "Login", "Account", "Accounts", "Profile", "Side", "Review", "Reviews", "Feedback",
  "Reply", "Details", "Detail", "Info", "Information", "Brief", "Scope", "Project", "Projects", "Work", "Service", "Services",
  "Product", "Products", "Brand", "Card", "List", "Data", "File", "Files", "Needs", "Need", "Wants", "Want",
  "Requires", "Has", "Have", "Had", "Is", "Are", "Was", "Were", "Will", "Would", "Can", "Could", "Should",
  "Must", "May", "Might", "Do", "Does", "Did", "Yes", "No", "Nope", "Yep", "Yeah", "Dear", "Respected",
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
  "Saturday", "Sunday", "Morning", "Afternoon", "Evening", "Number", "Email", "Phone", "Flat", "House", "Plot",
];

// Stop words that terminate 1-2 token name capture and prevent non-name words from being captured via cues
export const HINGLISH_STOP_WORDS = [
  // Core Hindi/Hinglish auxiliaries, postpositions, and cue words
  "hai", "hain", "hoon", "hu", "hun", "tha", "thi", "the", "ho", "hoga", "hogi", "honge",
  "bol", "bola", "boli", "bolna", "raha", "rahi", "rahe", "ka", "ki", "ke", "ko", "se", "ne",
  "me", "mein", "pe", "par", "tak", "aur", "ya", "bhi", "to", "toh", "hi", "na", "nahi", "nhi",
  "haan", "han", "ha", "ji", "bhai", "bhaiya", "didi", "sir", "madam", "mam", "maam", "sahab", "saab",
  // Pronouns & particles
  "main", "mai", "hum", "aap", "tum", "ye", "yeh", "wo", "woh", "mera", "meri", "mere",
  "apna", "apni", "apne", "hamara", "humara", "aapka", "aapki", "usko", "unse", "unhe", "inhe",
  "humko", "humse", "aapko", "aapse", "mujhko", "mujhse", "kisi", "kisiko", "sab", "sabko", "sabse",
  "kuch", "koi", "kya", "kyu", "kyun", "kaise", "kab", "kahan", "kaun", "kitna", "kitne", "kitni",
  // Common Hinglish verbs, relations & chat words
  "kar", "karo", "karna", "kijiye", "dena", "de", "du", "dunga", "dungi", "lo", "lena",
  "bata", "batao", "batana", "puch", "puchh", "puchho", "puchhna", "puchna",
  "bhej", "bhejo", "bhejna", "rakhna", "rakho", "banana", "banwana", "banwa", "bana", "banane", "banani", "banwani",
  "karwa", "karwana", "likh", "likhna", "dekh", "dekho", "chahiye", "chahta", "chahti", "milega", "mil",
  "sakta", "sakti", "hona", "kal", "aaj", "parso", "abhi", "jaldi", "thoda", "bahut", "bohot",
  "accha", "acha", "theek", "thik", "badhiya", "badiya", "sasta", "mehenga", "naya", "nayi", "purana",
  "chota", "choti", "bada", "badi", "sirf", "bas", "matlab", "agar", "lekin", "magar",
  "ok", "okay", "pls", "plz", "thanks", "thank", "regards", "hi", "hello", "hey", "namaste", "namaskar",
  "arre", "arey", "are", "oye", "chalo", "sun", "suno", "bilkul", "zaroor",
  "dost", "yaar", "mitra", "boss", "owner", "manager", "founder", "teacher", "doctor", "uncle", "aunty",
  "kaam", "naam", "baat", "log", "paise", "paisa", "rupaye", "rupees", "hazaar", "lakh",
  "dukan", "dukaan", "ghar", "cafe", "school", "bakery", "clinic", "hospital", "hotel", "restaurant",
  "salon", "gym", "college", "coaching", "business", "company", "shop", "store", "menu", "gallery",
  "photo", "photos", "video", "videos", "design", "colour", "color", "colours", "colors", "style",
  "budget", "whatsapp", "msg", "message", "call", "email", "mail", "hindi", "english", "hinglish",
  "agle", "pichle", "hafte", "mahine", "saal", "din", "raat", "subah", "shaam", "baje",
  "ek", "do", "teen", "char", "paanch", "chhah", "saat", "aath", "nau", "das",
  "lot", "much", "regarding", "really", "quite", "just", "still", "already", "almost", "done", "ready",
  "calling", "speaking", "talking", "writing", "working", "here", "there", "simple", "modern", "dark", "premium",
  // Devanagari equivalents
  "है", "हैं", "हूँ", "हु", "था", "थी", "थे", "हो", "होगा", "होगी", "होंगे",
  "बोल", "बोला", "बोली", "बोलना", "रहा", "रही", "रहे", "का", "की", "के", "को", "से", "ने",
  "में", "पे", "पर", "तक", "और", "या", "भी", "तो", "ही", "न", "नहीं", "हाँ", "हां",
  "जी", "भैया", "भाई", "दीदी", "सर", "मैडम", "साहब",
  "मैं", "हम", "आप", "तुम", "ये", "यह", "वो", "वह", "मेरा", "मेरी", "मेरे",
  "अपना", "अपनी", "अपने", "हमारा", "आपका", "उसको", "उनसे", "उन्हें", "इन्हें", "मुझसे", "आपसे", "हमसे",
  "किसी", "सब", "सबको", "कुछ", "कोई", "क्या", "क्यों", "कैसे", "कब", "कहाँ", "कौन", "कितना", "कितने",
  "कर", "करो", "करना", "कीजिए", "देना", "दो", "लो", "लेना", "बता", "बताओ", "बताना", "पूछ", "पूछो",
  "भेज", "भेजो", "भेजना", "रखना", "रखो", "बनाना", "बनवाना", "बनवा", "बना", "बनाने", "करवा", "करवाना",
  "चाहिए", "चाहता", "चाहती", "सकता", "सकती", "होना", "दूंगा", "दूंगी",
  "आज", "कल", "परसों", "अभी", "जल्दी", "थोड़ा", "बहुत", "अच्छा", "ठीक", "बढ़िया",
  "नया", "नई", "पुराना", "छोटा", "बड़ा", "सिर्फ", "बस", "अगर", "लेकिन",
  "ओके", "अरे", "ओये", "चलो", "सुनो", "नमस्ते", "नमस्कार", "हैलो", "हेलो", "हाय",
  "दोस्त", "यार", "बॉस", "मैनेजर", "क्लाइंट", "टीचर", "डॉक्टर", "अंकल", "आंटी",
  "काम", "नाम", "बात", "लोग", "पैसे", "पैसा", "रुपये", "रुपए",
  "दुकान", "घर", "कैफे", "स्कूल", "बेकरी", "क्लिनिक", "होटल", "रेस्टोरेंट", "कॉलेज", "कोचिंग", "बिजनेस",
  "मेनू", "गैलरी", "फोटो", "वीडियो", "डिजाइन", "बजट", "वेबसाइट", "ऐप", "लोगो", "फॉर्म", "कॉन्टैक्ट",
  "हिंदी", "अंग्रेजी", "अगले", "हफ्ते", "महीने", "साल", "दिन", "रात", "एक", "दो", "तीन", "चार",
];

// Names that are also common everyday words: masked only with a supporting cue or mid-sentence capitalization
export const AMBIGUOUS_NAMES = [
  "sagar", "kamal", "sunny", "sundar", "anand", "ravi", "prem", "aman", "asha", "deep",
  "raj", "rani", "raja", "amar", "akash", "suraj", "pawan", "varsha", "megha", "ritu",
  "khushi", "muskan", "roshan", "roshni", "prakash", "vikas", "vijay", "shanti", "maya", "jyoti",
  "kiran", "pooja", "puja", "gita", "tarun", "lucky", "happy", "honey", "prince", "angel",
  "pari", "sona", "heera", "moti", "bharat", "bhumi", "pragati", "shobha", "chhaya", "kajal",
  "payal", "mehak", "diya", "chirag", "deepak", "kalpana", "bhavna", "seema", "rekha", "lata",
  "daya", "dev", "hari", "ram", "sita", "krishna", "ganesh", "shiva", "ganga", "tulsi",
  "सागर", "कमल", "सनी", "सुंदर", "आनंद", "रवि", "प्रेम", "अमन", "आशा", "दीप",
  "राज", "रानी", "राजा", "अमर", "आकाश", "सूरज", "पवन", "वर्षा", "मेघा", "ऋतु",
  "खुशी", "मुस्कान", "रोशन", "रोशनी", "प्रकाश", "विकास", "विजय", "शांति", "माया", "ज्योति",
  "किरण", "पूजा", "गीता", "भारत", "भूमि", "प्रगति", "काजल", "पायल", "महक", "दीया",
  "चिराग", "दीपक", "कल्पना", "भावना", "सीमा", "रेखा", "लता", "दया", "देव", "हरि",
  "राम", "सीता", "कृष्ण", "गणेश", "शिव", "गंगा", "तुलसी",
];

export const BEFORE_NAME_CUES = [
  "mera naam",
  "my name is",
  "main",
  "ye",
  "this is",
  "regards",
  "thanks",
  "मेरा नाम",
  "मैं",
];

export const AFTER_NAME_CUES = [
  "ji",
  "bhaiya",
  "bhai",
  "didi",
  "sir",
  "madam",
  "mam",
  "sahab",
  "जी",
  "भैया",
  "सर",
  "मैडम",
];

export const ACTION_TARGET_CUES = [
  "se baat karo",
  "se baat kar lo",
  "se baat karna",
  "ko bol dena",
  "ko bata dena",
  "ko bolna",
  "ko call karna",
  "ko call karo",
  "se puchh lo",
  "se puch lo",
  "से बात करो",
  "से बात कर लो",
  "से बात करना",
  "को बता देना",
  "को बोल देना",
  "को कॉल करना",
  "से पूछ लो",
];

const NOT_A_PERSON_WORD = COMMON_NON_NAME_WORDS.join("|");

export const PATTERNS = [
  {
    type: "EMAIL",
    reason: "email pattern",
    regex: new RegExp(`${WB_START}[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}${WB_END}`, "gu"),
  },
  {
    type: "UPI",
    reason: "UPI ID pattern",
    regex: new RegExp(`${WB_START}[A-Za-z0-9._-]+@[A-Za-z][A-Za-z0-9.-]*${WB_END}`, "gu"),
  },

  // URL: last character must not be punctuation, so "www.acme.in." keeps its full stop
  {
    type: "URL",
    reason: "link pattern",
    regex: new RegExp(`${WB_START}(?:https?:\\/\\/|www\\.)[^\\s<>"')]*[^\\s<>"')\\].,;:!?]`, "giu"),
  },

  // Indian IDs (support Devanagari digits normalized for detection)
  {
    type: "GSTIN",
    reason: "GSTIN pattern",
    normalizeDigits: true,
    regex: new RegExp(`${WB_START}\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]${WB_END}`, "gu"),
  },
  {
    type: "PAN",
    reason: "PAN pattern",
    normalizeDigits: true,
    regex: new RegExp(`${WB_START}[A-Z]{5}\\d{4}[A-Z]${WB_END}`, "gu"),
  },
  {
    type: "IFSC",
    reason: "IFSC pattern",
    normalizeDigits: true,
    regex: new RegExp(`${WB_START}[A-Z]{4}0[A-Z0-9]{6}${WB_END}`, "gu"),
  },

  // Card BEFORE Aadhaar (16 digits vs 12 digits)
  {
    type: "CARD",
    reason: "card number pattern",
    normalizeDigits: true,
    regex: new RegExp(`${WB_START}(?:\\d{4}[\\s-]?){3}\\d{4}${WB_END}`, "gu"),
  },
  {
    type: "AADHAAR",
    reason: "Aadhaar pattern",
    normalizeDigits: true,
    regex: new RegExp(`${WB_START}\\d{4}[\\s-]?\\d{4}[\\s-]?\\d{4}${WB_END}`, "gu"),
  },

  // Phones: Indian (+91 or leading 0 optional, starts with 6-9) and international, including Devanagari digits ०-९
  {
    type: "PHONE",
    reason: "phone pattern",
    normalizeDigits: true,
    regex: /(?<!\d)(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/gu,
  },
  {
    type: "PHONE",
    reason: "phone pattern",
    normalizeDigits: true,
    regex: new RegExp(`(?<!\\d)\\+\\d{1,3}[\\s-]?\\(?\\d{1,4}\\)?[\\s-]?\\d{3,4}[\\s-]?\\d{3,4}${WB_END}`, "gu"),
  },

  // Companies ending in Pvt Ltd / LLP / Inc etc. The first word may not be a common
  // sentence word (Contact, Please...). The final full stop is NOT included.
  {
    type: "COMPANY",
    reason: "company suffix",
    regex: new RegExp(
      `${WB_START}(?!(?:${NOT_A_NAME_START})${WB_END})(?:[A-Z][A-Za-z0-9&-]*[ \\t]+){1,4}(?:Pvt\\.?[ \\t]*Ltd|Private[ \\t]+Limited|Limited|Ltd|LLP|Inc|LLC|Corp)${WB_END}`,
      "gu",
    ),
  },

  // Companies without Pvt Ltd: "Promito solutions", "Zenith Labs", "Acme Technologies"
  {
    type: "COMPANY",
    reason: "company suffix",
    regex: new RegExp(
      `${WB_START}(?!(?:${NOT_A_NAME_START})${WB_END})(?:[A-Z][A-Za-z0-9&-]*[ \\t]+){0,3}[A-Z][A-Za-z0-9&-]*[ \\t]+(?:${COMPANY_WORDS})${WB_END}`,
      "gu",
    ),
  },

  // Company after a trigger word: "from Promito", "company is Acme" (one or two words)
  {
    type: "COMPANY",
    reason: "matched company cue",
    regex: new RegExp(
      `${WB_START}(?:[Ff]rom|[Ff]ro|[Cc]ompany(?: name)? is|[Ww]orking (?:at|for)|[Ww]ork (?:at|for))[ \\t]+(?!(?:The|A|An|My|Our|Your|Home|Here|There|India|Gujarat)${WB_END})([A-Z][A-Za-z0-9&-]*(?:[ \\t]+[A-Z][A-Za-z0-9&-]*)?)`,
      "gu",
    ),
    group: 1,
  },

  // Address-style street and building lines; requires a real number or address structure.
  {
    type: "ADDRESS",
    reason: "address pattern",
    normalizeDigits: true,
    regex: new RegExp(
      `${WB_START}(?:\\d{1,5}[A-Z]?\\s+(?:[A-Za-z0-9.'#-]+\\s+){0,4}(?:Road|Rd|Street|St|Avenue|Ave|Lane|Ln|Boulevard|Blvd|Drive|Marg|Nagar|Colony|Society)${WB_END}(?:,\\s*[\\w -]+){0,2}|(?:Flat|House|Plot|Building)[ \\t]+(?:No\\.?[ \\t]*|#[ \\t]*)?(?=[A-Za-z0-9/-]*\\d)[A-Za-z0-9/-]+(?![ \\t]+(?:pages?|websites?|sites?|apps?|screens?|features?|logos?|designs?|items?|days?|weeks?|months?|years?|hours?|rounds?|concepts?|versions?|people|users|clients?)${WB_END})(?:,[ \\t]*[A-Za-z0-9.#/-]+(?:[ \\t]+[A-Za-z0-9.#/-]+){0,2}){0,4})`,
      "giu",
    ),
  },

  // People with a title: "Mr. Sharma", "Dr Anita Rao"
  {
    type: "PERSON",
    reason: "matched title",
    regex: new RegExp(
      `${WB_START}(?:Mr|Mrs|Ms|Miss|Dr|Prof|Shri|Smt)\\.?[ \\t]+[A-Z][a-z]+(?:[ \\t]+[A-Z][a-z]+)?${WB_END}`,
      "gu",
    ),
  },

  // "my name is raghav chaudhary" - strong signal, so lowercase names are accepted too
  {
    type: "PERSON",
    reason: "matched cue: my name is",
    regex: new RegExp(
      `${WB_START}[Mm]y name is[ \\t]+(?!(?:${anyCase(COMMON_NON_NAME_WORDS)})${WB_END})([A-Za-z]+(?:[ \\t]+(?!(?:${anyCase(COMMON_NON_NAME_WORDS)})${WB_END})[A-Za-z]+)?)(?=[ \\t]*[,.;!]|[ \\t]*$|[ \\t]+(?:from|fro|of|at|and|here)${WB_END})`,
      "gmu",
    ),
    group: 1,
  },

  // "i am Raghav chaudhary," (trigger in any case).
  // 1st name word must be Capitalised. A 2nd word may be lowercase, but only if a comma,
  // full stop, end of line or a word like "from" follows it.
  {
    type: "PERSON",
    reason: "matched cue: i am",
    regex: new RegExp(
      `${WB_START}(?:[Ii] am|[Ii]['’]m)[ \\t]+(?!(?:Not|Very|Interested|Looking|Writing|Reaching|Working|Planning|Excited|Available|Currently|Also|Urgent|Important|Contacting|Hoping|Wondering|Trying|Sure|Fine|Ready|Based|Responsible|Part|Just|Still|Calling|Representing|Running|Owner|${NOT_A_PERSON_WORD})${WB_END})([A-Z][a-z]+(?:[ \\t]+(?!(?:${anyCase(COMMON_NON_NAME_WORDS)})${WB_END})[A-Za-z]+(?=[ \\t]*[,.;!]|[ \\t]*$|[ \\t]+(?:from|fro|of|at|here|calling|writing|working|and I|and my)${WB_END}))?)`,
      "gmu",
    ),
    group: 1,
  },

  // Labels: "Name: Rahul", "Regards, Sneha", "Dear Priya", "Hi Amit"
  {
    type: "PERSON",
    reasonFromGroupPrefix: true,
    regex: new RegExp(
      `${WB_START}(?:Name|Client|Customer|Contact person|Attn|Regards|Thanks|Thank you|Sincerely|Dear|Hi|Hello|Call)${WB_END}[ \\t]*[:,-]?[ \\t]*(?!(?:${NOT_A_PERSON_WORD})${WB_END})([A-Z][a-z]+(?:[ \\t]+(?!(?:${NOT_A_PERSON_WORD})${WB_END})[A-Z][a-z]+)?)`,
      "gu",
    ),
    group: 1,
  },

  // OPTIONAL: budgets. Off by default because the brief needs the budget.
  {
    type: "AMOUNT",
    reason: "amount pattern",
    optional: true,
    normalizeDigits: true,
    regex: new RegExp(
      `(?:(?:₹|\\$|${WB_START}(?:Rs\\.?|INR|USD|rupees?|rupaye|रुपये|रुपए))[ \\t]*\\d+(?:,\\d+)*(?:\\.\\d+)?(?:[ \\t]*(?:lakhs?|crores?|crones?|hazaar|hajar|hazar|लाख|करोड़|हज़ार|हजार|k|m)${WB_END})?|${WB_START}\\d+(?:,\\d+)*(?:\\.\\d+)?(?:[ \\t]*[km]${WB_END}|(?:[ \\t]*(?:lakhs?|crores?|crones?|hazaar|hajar|hazar|लाख|करोड़|हज़ार|हजार)${WB_END})(?:[ \\t]*(?:rs\\.?|inr|rupees?|rupaye|रुपये|रुपए)${WB_END})?|[ \\t]*(?:rs\\.?|inr|rupees?|rupaye|रुपये|रुपए)${WB_END}))`,
      "giu",
    ),
  },
];