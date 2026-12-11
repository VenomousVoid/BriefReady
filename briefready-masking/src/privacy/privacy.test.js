import { maskText, restoreText } from "./index.js";

const sample = `Hi, my name is Rahul Mehta from Acme Solutions Pvt Ltd.
Email rahul.mehta@acme.com or call +91 98765 43210.
PAN ABCDE1234F, Aadhaar 1234 5678 9012, card 4111 1111 1111 1111.
Please share with Mr. Sharma. Budget is ₹5,00,000. rahul.mehta@acme.com again.`;

const { maskedText, tokenMap, findings } = maskText(sample);

console.log("--- MASKED ---\n" + maskedText);
console.log("\n--- FINDINGS ---");
console.table(findings);

const restored = restoreText(maskedText, tokenMap);
console.log("\nRound trip OK?", restored === sample);