import type { ExtractResponse, AuditItem, Question } from '../../types';
import { extract } from '../api';
import { verifyQuotes } from './verifyQuotes';
import { audit } from './audit';
import { buildQuestions } from './questions';
import { readiness, type ReadinessResult } from './readiness';

export interface PipelineResult {
  extractResponse: ExtractResponse;
  auditItems: AuditItem[];
  questions: Question[];
  readiness: ReadinessResult;
}

export type PipelineStage = 'reading' | 'checking-quotes' | 'building-questions';

/**
 * Run the full pipeline: extract -> verify quotes -> audit -> questions -> readiness
 */
export async function runPipeline(
  maskedText: string,
  onProgress?: (stage: PipelineStage) => void,
): Promise<PipelineResult> {
  // Call extract with retry once on failure
  let extractResponse: ExtractResponse;
  onProgress?.('reading');
  try {
    extractResponse = await extract(maskedText);
  } catch (error) {
    // Retry once
    extractResponse = await extract(maskedText);
  }

  // Verify quotes
  onProgress?.('checking-quotes');
  const verified = verifyQuotes(extractResponse, maskedText);

  // Audit
  const auditItems = audit(verified);

  // Build questions
  onProgress?.('building-questions');
  const questions = buildQuestions(auditItems);

  // Calculate readiness
  const readinessResult = readiness(auditItems);

  return {
    extractResponse: verified,
    auditItems,
    questions,
    readiness: readinessResult,
  };
}
