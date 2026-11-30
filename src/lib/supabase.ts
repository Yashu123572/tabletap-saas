import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { validateSupabaseConfig } from '../utils/supabaseConfig';

export const supabaseConfig = validateSupabaseConfig(
  import.meta.env.VITE_SUPABASE_URL as string | undefined,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
);

export const isSupabaseConfigured = supabaseConfig.configured;

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!clientInstance) {
    clientInstance = createClient(supabaseConfig.supabaseUrl, supabaseConfig.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return clientInstance;
}

export async function uploadMenuImageToSupabase(
  restaurantId: string,
  file: File
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase Storage is unavailable because backend credentials are not configured.');
  }

  const safeExt = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${restaurantId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;

  const { error } = await client.storage.from('menu-images').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });

  if (error) {
    throw new Error(`Image upload failed: ${error.message}`);
  }

  const { data } = client.storage.from('menu-images').getPublicUrl(path);
  return data.publicUrl;
}
