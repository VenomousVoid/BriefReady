import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { maskText, restoreText } from "./index.js";
const rl = readline.createInterface({ input, output });
// Step 1: you type a client request (one line)
const original = await rl.question("\nPaste a client request (one line):\n> ");
const { maskedText, tokenMap, findings } = maskText(original);
console.log("\n--- SENT TO AI (masked) ---");
console.log(maskedText);
console.log("\n--- TOKEN MAP (stays on your device) ---");
console.table(findings);
// Step 2: you play the AI and reply using the tokens you see above
const aiReply = await rl.question(
  "\nType a fake AI reply using the tokens above, e.g. Please confirm with [PERSON_1] at [EMAIL_1]:\n> "
);
console.log("\n--- RESTORED (shown to user) ---");
console.log(restoreText(aiReply, tokenMap));
rl.close();