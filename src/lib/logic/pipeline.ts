import type { ExtractResponse, AuditItem, Question } from '../../types';
import { createAbortError, extract, ExtractApiError, isAbortError } from '../api';
import { verifyQuotes } from './verifyQuotes';
import { audit } from './audit';
import { normalizeExtractedResponse } from './itemClassification';
import { buildQuestions } from './questions';
import { readiness, type ReadinessResult } from './readiness';

export interface PipelineResult {
  extractResponse: ExtractResponse;
  auditItems: AuditItem[];
  questions: Question[];
  readiness: ReadinessResult;
}

export type PipelineStage = 'reading' | 'checking-quotes' | 'building-questions';

export type AnalysisStatus =
  | 'idle'
  | 'loading'
  | 'cancelled'
  | 'timed-out'
  | 'rate-limited'
  | 'failed';

export const PIPELINE_STAGE_LABELS: Record<PipelineStage, string> = {
  reading: 'Reading request',
  'checking-quotes': 'Checking quotes',
  'building-questions': 'Building questions',
};

export function classifyPipelineErrorStatus(
  error: unknown,
): Exclude<AnalysisStatus, 'idle' | 'loading' | 'cancelled'> {
  if (error instanceof ExtractApiError) {
    if (error.status === 429) return 'rate-limited';
    if (error.code === 'TIMEOUT' || error.status === 408) return 'timed-out';
  }
  return 'failed';
}

export function isRetryableExtractError(error: unknown): boolean {
  if (isAbortError(error)) {
    return false;
  }
  if (error instanceof ExtractApiError) {
    return error.status >= 500 && error.status < 600;
  }
  return true;
}

/**
 * Run the full pipeline: extract -> verify quotes -> audit -> questions -> readiness
 */
export async function runPipeline(
  maskedText: string,
  onProgress?: (stage: PipelineStage) => void,
  signal?: AbortSignal,
): Promise<PipelineResult> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  let extractResponse: ExtractResponse;
  onProgress?.('reading');
  try {
    extractResponse = await extract(maskedText, signal);
  } catch (error) {
    if (signal?.aborted || !isRetryableExtractError(error)) {
      throw error;
    }
    extractResponse = await extract(maskedText, signal);
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  // Verify quotes
  onProgress?.('checking-quotes');
  const verified = normalizeExtractedResponse(verifyQuotes(extractResponse, maskedText));

  // Audit
  const auditItems = audit(verified);

  // Build questions
  onProgress?.('building-questions');
  const questions = buildQuestions(auditItems);

  // Calculate readiness
  const readinessResult = readiness(auditItems);

  if (signal?.aborted) {
    throw createAbortError();
  }

  return {
    extractResponse: verified,
    auditItems,
    questions,
    readiness: readinessResult,
  };
}
