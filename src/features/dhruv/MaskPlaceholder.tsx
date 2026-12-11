import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBrief } from '../../context/BriefContext';
import { extract } from '../../lib/api';

export default function MaskPlaceholder() {
  const { rawText, setMaskResult, setExtractResponse } = useBrief();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Allow viewing mask page even without text
  }, [rawText]);

  async function skipMaskingAndContinue() {
    if (!rawText) {
      setError('Please go to home and paste a request first, or use the Load Test Data button.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // For now, bypass masking and use raw text directly
      // This is a temporary workaround until Dhruv's masking is complete
      const mockMaskResult = {
        maskedText: rawText,
        tokenMap: {},
        suggestions: [],
      };
      
      setMaskResult(mockMaskResult);

      // Call the extraction API
      const response = await extract(rawText);
      setExtractResponse(response);

      // Navigate to review
      navigate('/review');
    } catch (err) {
      console.error('Extraction failed:', err);
      setError(err instanceof Error ? err.message : 'Extraction failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page-content placeholder-page">
      <p className="eyebrow">Step 2 · Privacy</p>
      <h1>Review what gets hidden.</h1>
      <p className="intro">
        Masking and the private-text preview will be connected here.
        <br />
        <strong>For now, skip to review to test the core screens.</strong>
      </p>
      
      <div className="placeholder-card">
        <p>Masking screen placeholder</p>
        <p style={{ marginTop: '1rem', fontSize: '0.9rem', color: '#6b6962' }}>
          Dhruv's masking implementation (Turn 2) will go here.
        </p>
      </div>

      {error && (
        <div style={{ marginTop: '1rem', padding: '1rem', background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '8px', color: '#b91c1c' }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      <div style={{ marginTop: '2rem', display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
        {rawText ? (
          <button 
            className="primary-button" 
            onClick={skipMaskingAndContinue}
            disabled={loading}
          >
            {loading ? 'Processing...' : 'Skip Masking & Continue →'}
          </button>
        ) : (
          <>
            <button 
              className="primary-button" 
              onClick={() => navigate('/')}
            >
              ← Go to Home
            </button>
            <button 
              className="primary-button" 
              onClick={() => navigate('/test')}
            >
              Load Test Data
            </button>
          </>
        )}
      </div>

      <p className="helper-text">
        This temporary button will process your request and take you to the review screen.
      </p>
    </main>
  );
}
