import { supabase } from '../supabase/client';
import type { SavedBriefPayload, SavedBriefRecord } from './briefPayload';
import { deleteBriefTokenMap, saveBriefTokenMap } from './tokenMapStorage';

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

  return (data ?? []) as SavedBriefRecord[];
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
      const record = data as SavedBriefRecord;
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

  const record = data as SavedBriefRecord;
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
