import { describe, it, expect, vi } from 'vitest';
import { runPipeline } from './pipeline';
import * as api from '../api';
import type { ExtractResponse } from '../../types';

describe('pipeline', () => {
  it('runs all pipeline steps', async () => {
    const mockResponse: ExtractResponse = {
      projectType: 'website',
      items: [
        {
          id: 'test',
          category: 'feature',
          field: 'style',
          text: 'Modern',
          quote: 'modern',
          unclear: false,
        },
      ],
    };

    vi.spyOn(api, 'extract').mockResolvedValue(mockResponse);

    const result = await runPipeline('modern website');

    expect(result.extractResponse).toBeDefined();
    expect(result.auditItems).toBeDefined();
    expect(result.questions).toBeDefined();
    expect(result.readiness).toBeDefined();
    expect(result.readiness.score).toBeGreaterThanOrEqual(0);
  });

  it('retries once on failure', async () => {
    const mockResponse: ExtractResponse = {
      projectType: 'website',
      items: [],
    };

    const extractSpy = vi
      .spyOn(api, 'extract')
      .mockRejectedValueOnce(new Error('First attempt failed'))
      .mockResolvedValueOnce(mockResponse);

    const result = await runPipeline('test');

    expect(extractSpy).toHaveBeenCalledTimes(2);
    expect(result.extractResponse).toBeDefined();
  });

  it('reports pipeline progress when each real stage begins', async () => {
    vi.spyOn(api, 'extract').mockResolvedValue({ projectType: 'generic', items: [] });
    const progress = vi.fn();

    await runPipeline('test', progress);

    expect(progress.mock.calls).toEqual([
      ['reading'],
      ['checking-quotes'],
      ['building-questions'],
    ]);
  });
});
