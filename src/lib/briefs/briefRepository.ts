import { supabase } from '../supabase/client';
import type { SavedBriefPayload, SavedBriefRecord } from './briefPayload';
import { deleteBriefTokenMap, saveBriefTokenMap } from './tokenMapStorage';
import { validateBriefVersions } from './scopeHistory';

function validateRecordVersions(record: Record<string, unknown>): SavedBriefRecord {
  if (record.versions !== undefined && !Array.isArray(record.versions)) {
    throw new Error('Saved scope history has an invalid format.');
  }
  const versions = validateBriefVersions(record.versions ?? []);
  if (Array.isArray(record.versions) && versions.length !== record.versions.length) {
    throw new Error('Saved scope history is invalid. Please refresh or contact the project owner.');
  }
  return { ...record, versions } as unknown as SavedBriefRecord;
}

export async function listUserBriefs(userId: string): Promise<SavedBriefRecord[]> {
  if (!supabase) {
    throw new Error('Saved briefs are not configured.');
  }

  const { data, error } = await supabase
    .from('briefs')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Could not load saved briefs.');
  }

  return (data ?? []).map((record: Record<string, unknown>) => validateRecordVersions(record));
}

export async function saveUserBrief(
  userId: string,
  payload: SavedBriefPayload,
  tokenMap: Record<string, string>,
  existingBriefId?: string | null,
): Promise<SavedBriefRecord> {
  if (!supabase) {
    throw new Error('Saved briefs are not configured.');
  }

  if (existingBriefId) {
    const { data, error } = await supabase
      .from('briefs')
      .update(payload)
      .eq('id', existingBriefId)
      .eq('user_id', userId)
      .select()
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'Could not update saved brief.');
    }

    if (data) {
      const record = validateRecordVersions(data as Record<string, unknown>);
      saveBriefTokenMap(userId, record.id, tokenMap);
      return record;
    }
  }

  const { data, error } = await supabase
    .from('briefs')
    .insert({
      ...payload,
      user_id: userId,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not save brief.');
  }

  const record = validateRecordVersions(data as Record<string, unknown>);
  saveBriefTokenMap(userId, record.id, tokenMap);
  return record;
}

export async function deleteUserBrief(userId: string, briefId: string): Promise<void> {
  if (!supabase) {
    throw new Error('Saved briefs are not configured.');
  }

  const { error } = await supabase
    .from('briefs')
    .delete()
    .eq('id', briefId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(error.message || 'Could not delete brief.');
  }

  deleteBriefTokenMap(userId, briefId);
}
