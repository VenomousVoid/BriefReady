// Each rule: { type, regex, group?, optional? }
// type     -> becomes the token name, e.g. [EMAIL_1]
// group    -> if set, only that capture group is masked (not the whole match)
// optional -> only runs if you turn it on in maskText options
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
  "Button", "Booking", "Feature", "Option", "Request", "Form", "Page", "Site", "Website", "Web", "App", "Logo",
  "Portal", "Dashboard", "Login", "Account", "Accounts", "Profile", "Side", "Review", "Reviews", "Feedback",
  "Reply", "Details", "Detail", "Info", "Information", "Brief", "Scope", "Project", "Work", "Service", "Services",
  "Product", "Products", "Brand", "Card", "List", "Data", "File", "Files", "Needs", "Need", "Wants", "Want",
  "Requires", "Has", "Have", "Had", "Is", "Are", "Was", "Were", "Will", "Would", "Can", "Could", "Should",
  "Must", "May", "Might", "Do", "Does", "Did", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
  "Saturday", "Sunday", "Morning", "Afternoon", "Evening", "Number", "Email", "Phone", "Flat", "House", "Plot",
];

const NOT_A_PERSON_WORD = COMMON_NON_NAME_WORDS.join("|");

export const PATTERNS = [
  { type: "EMAIL", regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { type: "UPI", regex: /\b[A-Za-z0-9._-]+@[A-Za-z][A-Za-z0-9.-]*\b/g },

  // URL: last character must not be punctuation, so "www.acme.in." keeps its full stop
  { type: "URL", regex: /\b(?:https?:\/\/|www\.)[^\s<>"')]*[^\s<>"')\].,;:!?]/gi },

  // Indian IDs
  { type: "GSTIN", regex: /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g },
  { type: "PAN", regex: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
  { type: "IFSC", regex: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g },

  // Card BEFORE Aadhaar (16 digits vs 12 digits)
  { type: "CARD", regex: /\b(?:\d{4}[\s-]?){3}\d{4}\b/g },
  { type: "AADHAAR", regex: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g },

  // Phones: Indian (+91 or leading 0 optional, starts with 6-9) and international
  { type: "PHONE", regex: /(?<!\d)(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g },
  { type: "PHONE", regex: /\+\d{1,3}[\s-]?\(?\d{1,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}\b/g },

  // Companies ending in Pvt Ltd / LLP / Inc etc. The first word may not be a common
  // sentence word (Contact, Please...). The final full stop is NOT included.
  {
    type: "COMPANY",
    regex:
      /\b(?!(?:Contact|Please|Dear|Our|The|We|With|From|Hi|Hello|Thanks|Regards|Call|Email|Mail|At|For|To|And|Also|Client|Company|Visit|Ask|Send|Meet)\b)(?:[A-Z][A-Za-z0-9&-]*[ \t]+){1,4}(?:Pvt\.?[ \t]*Ltd|Private[ \t]+Limited|Limited|Ltd|LLP|Inc|LLC|Corp)\b/g,
  },

  // Companies without Pvt Ltd: "Promito solutions", "Zenith Labs", "Acme Technologies"
  {
    type: "COMPANY",
    regex: new RegExp(
      `\\b(?!(?:${NOT_A_NAME_START})\\b)(?:[A-Z][A-Za-z0-9&-]*[ \\t]+){0,3}[A-Z][A-Za-z0-9&-]*[ \\t]+(?:${COMPANY_WORDS})\\b`,
      "g"
    ),
  },

  // Company after a trigger word: "from Promito", "company is Acme" (one or two words)
  {
    type: "COMPANY",
    regex: /\b(?:[Ff]rom|[Ff]ro|[Cc]ompany(?: name)? is|[Ww]orking (?:at|for)|[Ww]ork (?:at|for))[ \t]+(?!(?:The|A|An|My|Our|Your|Home|Here|There|India|Gujarat)\b)([A-Z][A-Za-z0-9&-]*(?:[ \t]+[A-Z][A-Za-z0-9&-]*)?)/g,
    group: 1,
  },

  // Address-style street and building lines; requires a real number or address structure.
  {
    type: "ADDRESS",
    regex:
      /\b(?:\d{1,5}[A-Z]?\s+(?:[A-Za-z0-9.'#-]+\s+){0,4}(?:Road|Rd|Street|St|Avenue|Ave|Lane|Ln|Boulevard|Blvd|Drive|Marg|Nagar|Colony|Society)\b(?:,\s*[\w -]+){0,2}|(?:Flat|House|Plot|Building)[ \t]+(?:No\.?[ \t]*|#[ \t]*)?(?=[A-Za-z0-9/-]*\d)[A-Za-z0-9/-]+(?![ \t]+(?:pages?|websites?|sites?|apps?|screens?|features?|logos?|designs?|items?|days?|weeks?|months?|years?|hours?|rounds?|concepts?|versions?|people|users|clients?)\b)(?:,[ \t]*[A-Za-z0-9.#/-]+(?:[ \t]+[A-Za-z0-9.#/-]+){0,2}){0,4})/gi,
  },

  // People with a title: "Mr. Sharma", "Dr Anita Rao"
  {
    type: "PERSON",
    regex: /\b(?:Mr|Mrs|Ms|Miss|Dr|Prof|Shri|Smt)\.?[ \t]+[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)?/g,
  },

  // "my name is raghav chaudhary" - strong signal, so lowercase names are accepted too
  {
    type: "PERSON",
    regex: new RegExp(
      `\\b[Mm]y name is[ \\t]+(?!(?:${anyCase(COMMON_NON_NAME_WORDS)})\\b)([A-Za-z]+(?:[ \\t]+(?!(?:${anyCase(COMMON_NON_NAME_WORDS)})\\b)[A-Za-z]+)?)(?=[ \\t]*[,.;!]|[ \\t]*$|[ \\t]+(?:from|fro|of|at|and|here)\\b)`,
      "gm"
    ),
    group: 1,
  },

  // "i am Raghav chaudhary," (trigger in any case).
  // 1st name word must be Capitalised. A 2nd word may be lowercase, but only if a comma,
  // full stop, end of line or a word like "from" follows it.
  {
    type: "PERSON",
    regex: new RegExp(
      `\\b(?:[Ii] am|[Ii]['’]m)[ \\t]+(?!(?:Not|Very|Interested|Looking|Writing|Reaching|Working|Planning|Excited|Available|Currently|Also|Urgent|Important|Contacting|Hoping|Wondering|Trying|Sure|Fine|Ready|Based|Responsible|Part|Just|Still|Calling|Representing|Running|Owner|${NOT_A_PERSON_WORD})\\b)([A-Z][a-z]+(?:[ \\t]+(?!(?:${anyCase(COMMON_NON_NAME_WORDS)})\\b)[A-Za-z]+(?=[ \\t]*[,.;!]|[ \\t]*$|[ \\t]+(?:from|fro|of|at|here|calling|writing|working|and I|and my)\\b))?)`,
      "gm"
    ),
    group: 1,
  },

  // Labels: "Name: Rahul", "Regards, Sneha", "Dear Priya", "Hi Amit"
  {
    type: "PERSON",
    regex: new RegExp(
      `\\b(?:Name|Client|Customer|Contact person|Attn|Regards|Thanks|Thank you|Sincerely|Dear|Hi|Hello|Call)\\b[ \\t]*[:,-]?[ \\t]*(?!(?:${NOT_A_PERSON_WORD})\\b)([A-Z][a-z]+(?:[ \\t]+(?!(?:${NOT_A_PERSON_WORD})\\b)[A-Z][a-z]+)?)`,
      "g"
    ),
    group: 1,
  },

  // OPTIONAL: budgets. Off by default because the brief needs the budget.
  {
    type: "AMOUNT",
    optional: true,
    regex: /(?:₹|Rs\.?|INR|\$|USD)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:lakhs?|crones?|k|K|M))?/g,
  },
];