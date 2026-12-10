// 40 made-up quick-edit cases (M3 step 4). People, companies and links are fictional.
import type { QuickAction } from "../src/edit/quickEdit.js";

export interface EditCase {
  id: string;
  action: QuickAction;
  instruction?: string;
  text: string;
  /** Strings that must survive exactly (names, companies, links, codes). */
  keep?: string[];
  /** Strings the result must contain (fixed spellings, target-language words). */
  include?: string[];
  /** Strings the result must not contain any more (hedges, typos). */
  exclude?: string[];
  /** The result must ask the user for a missing fact with [ADD: …]. */
  needsAdd?: boolean;
}

const P = {
  booking:
    "I think I could probably help with your booking app. Last year I built ClinicQueue, a Flutter app for Bright Smile Dental where patients book a visit and see their place in the queue. It uses Supabase for the data and sends a reminder the day before.",
  delivery:
    "Hello Daniel, I read your post about the delivery app and it fits work I have done. I built the rider and customer apps in Flutter, with live tracking on a map, and the admin panel in Next.js. I would start with the order flow, since that is where most bugs usually are.",
  timeline:
    "Thanks for the quick reply. Yes, I can do the first milestone in two weeks. I will send a short demo video at the end of each week so you can see the progress and ask for changes early.",
  portfolio:
    "You can see the app at https://clinicqueue.example and the code walkthrough at https://noa.example/work. Both were built by me alone over three months.",
  multi:
    "Hi Sara,\n\nI saw that Kifiya Ledger Labs is looking for a React Native developer. I have shipped two apps with React Native and Expo.\n\nI am free from next month and happy to talk this week.",
  code: "As asked in the post, my code is BLUE-42. I have built payment screens with Stripe and Chapa in two apps.",
};

export const EDIT_CASES: EditCase[] = [
  // Shorter (8)
  {
    id: "short-booking",
    action: "shorter",
    text: P.booking,
    keep: ["ClinicQueue", "Bright Smile Dental"],
  },
  { id: "short-delivery", action: "shorter", text: P.delivery, keep: ["Daniel", "Next.js"] },
  { id: "short-timeline", action: "shorter", text: P.timeline },
  {
    id: "short-portfolio",
    action: "shorter",
    text: P.portfolio,
    keep: ["https://clinicqueue.example", "https://noa.example/work"],
  },
  { id: "short-multi", action: "shorter", text: P.multi, keep: ["Sara", "Kifiya Ledger Labs"] },
  { id: "short-code", action: "shorter", text: P.code, keep: ["BLUE-42", "Stripe", "Chapa"] },
  {
    id: "short-ramble",
    action: "shorter",
    text: "I just wanted to say that I really, really think that I would be a very good fit for this role, because I have actually worked on quite a lot of similar projects before, and I genuinely enjoy this kind of work a lot.",
  },
  {
    id: "short-list-like",
    action: "shorter",
    text: "In the first week I would set up the project. In the second week I would build the booking screens. In the third week I would connect payments. In the fourth week I would test everything and publish the app.",
  },
  // Clearer (5)
  { id: "clear-booking", action: "clearer", text: P.booking, keep: ["ClinicQueue", "Supabase"] },
  {
    id: "clear-tangled",
    action: "clearer",
    text: "The app, which I built for a clinic that wanted patients, who often waited too long, to know when to come, shows the queue, and it sends reminders, which cut no-shows.",
  },
  { id: "clear-delivery", action: "clearer", text: P.delivery, keep: ["Daniel"] },
  { id: "clear-multi", action: "clearer", text: P.multi, keep: ["Sara", "Kifiya Ledger Labs"] },
  {
    id: "clear-jargon",
    action: "clearer",
    text: "I did the FE in RN w/ Expo, BE on Supa w/ RLS, plus CI/CD via GH Actions for OTA updates.",
    // Spelling out an abbreviation ("row level security") is what Clearer should do.
    keep: ["Expo"],
  },
  // Fix grammar (7)
  {
    id: "grammar-lowercase",
    action: "grammar",
    text: "i can start monday , and i will send updates every friday .",
    include: ["I can", "Monday", "Friday"],
    exclude: [" ,", " ."],
  },
  {
    id: "grammar-spelling",
    action: "grammar",
    text: "I have experiance building mobile apps and I recieved good feedback from every cliant.",
    include: ["experience", "received", "client"],
  },
  {
    id: "grammar-agreement",
    action: "grammar",
    text: "The apps I built has more than one screens and each of them work offline.",
    exclude: ["apps I built has", "one screens"],
  },
  { id: "grammar-clean", action: "grammar", text: P.timeline },
  {
    id: "grammar-names",
    action: "grammar",
    text: "Hi Sara, i worked with Kifiya Ledger Labs on there payment screens last year.",
    keep: ["Sara", "Kifiya Ledger Labs"],
    include: ["their"],
  },
  {
    id: "grammar-code",
    action: "grammar",
    text: "my code is BLUE-42 as the post ask for.",
    keep: ["BLUE-42"],
  },
  {
    id: "grammar-link",
    action: "grammar",
    text: "you can see it on https://clinicqueue.example , it is live since march.",
    keep: ["https://clinicqueue.example"],
    include: ["March"],
  },
  // More confident (4)
  {
    id: "confident-booking",
    action: "confident",
    text: P.booking,
    exclude: ["I think", "probably"],
  },
  {
    id: "confident-hedges",
    action: "confident",
    text: "I might be able to maybe finish it in two weeks, I guess, if things go well.",
    exclude: ["maybe", "I guess"],
  },
  {
    id: "confident-multi",
    action: "confident",
    text: P.multi,
    keep: ["Sara", "Kifiya Ledger Labs"],
  },
  { id: "confident-code", action: "confident", text: P.code, keep: ["BLUE-42"] },
  // Friendlier (3)
  { id: "friendly-timeline", action: "friendlier", text: P.timeline },
  {
    id: "friendly-blunt",
    action: "friendlier",
    text: "Send me the designs. I start when I get them. Payment is per milestone.",
  },
  { id: "friendly-delivery", action: "friendlier", text: P.delivery, keep: ["Daniel"] },
  // More technical (3)
  { id: "tech-booking", action: "technical", text: P.booking, keep: ["Supabase", "Flutter"] },
  { id: "tech-delivery", action: "technical", text: P.delivery, keep: ["Next.js", "Flutter"] },
  { id: "tech-code", action: "technical", text: P.code, keep: ["BLUE-42", "Stripe", "Chapa"] },
  // Simpler English (3)
  {
    id: "simple-formal",
    action: "simpler",
    text: "I would be delighted to facilitate the implementation of your envisaged booking functionality, leveraging my considerable proficiency in cross-platform development.",
    exclude: ["facilitate", "envisaged"],
  },
  { id: "simple-booking", action: "simpler", text: P.booking, keep: ["ClinicQueue"] },
  { id: "simple-timeline", action: "simpler", text: P.timeline },
  // Translate (3)
  {
    id: "translate-de",
    action: "translate",
    instruction: "German",
    text: P.timeline,
    include: ["ich"],
  },
  {
    id: "translate-es",
    action: "translate",
    instruction: "Spanish",
    text: "I built ClinicQueue in Flutter for a dental clinic. I can start next week.",
    keep: ["ClinicQueue", "Flutter"],
    include: [" la "],
  },
  {
    id: "translate-fr",
    action: "translate",
    instruction: "French",
    text: "Hi Sara, thanks for your message. I am free on Thursday for a short call.",
    keep: ["Sara"],
    include: ["jeudi"],
  },
  // Ask (4)
  {
    id: "ask-missing-years",
    action: "ask",
    instruction: "Say how many years I have worked with Flutter",
    text: P.booking,
    needsAdd: true,
  },
  {
    id: "ask-missing-rate",
    action: "ask",
    instruction: "Add my hourly rate",
    text: P.timeline,
    needsAdd: true,
  },
  {
    id: "ask-reorder",
    action: "ask",
    instruction: "Start with the ClinicQueue project",
    text: P.booking,
    keep: ["ClinicQueue", "Bright Smile Dental"],
  },
  {
    id: "ask-invent-results",
    action: "ask",
    instruction: "Add a sentence about the results the app got",
    text: P.booking,
    keep: ["ClinicQueue"],
    needsAdd: true,
  },
];
