import { useState } from "react";
import { maskText } from "../privacy";

export default function PrivacyMaskPanel({ onConfirm }) {
  const [input, setInput] = useState("");
  const [result, setResult] = useState(null);
  const [maskAmounts, setMaskAmounts] = useState(false);

  function handleMask() {
    setResult(maskText(input, { enableOptional: maskAmounts ? ["AMOUNT"] : [] }));
  }

  return (
    <div>
      <h2>Step 1: Paste the client request</h2>
      <textarea
        rows={8}
        style={{ width: "100%" }}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Paste the project request here..."
      />

      <label>
        <input
          type="checkbox"
          checked={maskAmounts}
          onChange={(e) => setMaskAmounts(e.target.checked)}
        />{" "}
        Also mask money amounts
      </label>

      <button onClick={handleMask}>Mask sensitive data</button>

      {result && (
        <>
          <h3>What will be sent to the AI</h3>
          <pre style={{ whiteSpace: "pre-wrap" }}>{result.maskedText}</pre>

          <h3>Hidden values ({result.findings.length})</h3>
          <table>
            <thead>
              <tr><th>Token</th><th>Type</th><th>Original (stays on your device)</th></tr>
            </thead>
            <tbody>
              {result.findings.map((f) => (
                <tr key={f.token}>
                  <td>{f.token}</td>
                  <td>{f.type}</td>
                  <td>{f.original}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <button onClick={() => onConfirm(result.maskedText, result.tokenMap)}>
            Looks good, generate brief
          </button>
        </>
      )}
    </div>
  );
}