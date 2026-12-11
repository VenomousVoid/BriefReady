import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBrief } from '../../context/BriefContext';
import { raw, maskResult, extractResponse, auditItems } from '../../fixtures/cafe';
import { buildQuestions } from '../../lib/logic/questions';

/**
 * Test integration component - loads fixture data and navigates to review
 * This is for testing the end-to-end flow
 */
export default function TestIntegration() {
  const { setRawText, setMaskResult, setExtractResponse, setAuditItems, setQuestions } =
    useBrief();
  const navigate = useNavigate();

  useEffect(() => {
    // Load fixture data
    setRawText(raw);
    setMaskResult(maskResult);
    setExtractResponse(extractResponse);
    setAuditItems(auditItems);
    const questions = buildQuestions(auditItems);
    setQuestions(questions);

    // Navigate to review page
    setTimeout(() => {
      navigate('/review');
    }, 500);
  }, [setRawText, setMaskResult, setExtractResponse, setAuditItems, setQuestions, navigate]);

  return (
    <main className="page-content placeholder-page">
      <p className="eyebrow">Test Mode</p>
      <h1>Loading test data...</h1>
      <p className="intro">Setting up fixture data for testing the full flow.</p>
    </main>
  );
}
