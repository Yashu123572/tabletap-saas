export interface SupabaseConfigStatus {
  configured: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  missingVars: string[];
  issues: string[];
}

const PLACEHOLDER_URL_PATTERNS = [
  'YOUR_PROJECT',
  'YOUR-PROJECT',
  'EXAMPLE.SUPABASE.CO',
  'MY_SUPABASE_URL',
];

const PLACEHOLDER_KEY_PATTERNS = [
  'YOUR_ANON_KEY',
  'YOUR_SUPABASE',
  'MY_SUPABASE_ANON_KEY',
];

/**
 * Strictly validates build-time Supabase client configuration.
 * Never falls back to demo mode or mock credentials.
 */
export function validateSupabaseConfig(
  rawUrl?: string,
  rawAnonKey?: string
): SupabaseConfigStatus {
  const supabaseUrl = (rawUrl || '').trim();
  const supabaseAnonKey = (rawAnonKey || '').trim();
  const missingVars: string[] = [];
  const issues: string[] = [];

  if (!supabaseUrl) {
    missingVars.push('VITE_SUPABASE_URL');
  } else {
    const upperUrl = supabaseUrl.toUpperCase();
    if (PLACEHOLDER_URL_PATTERNS.some((p) => upperUrl.includes(p))) {
      issues.push('VITE_SUPABASE_URL still contains a placeholder value.');
    } else if (!supabaseUrl.startsWith('https://')) {
      issues.push('VITE_SUPABASE_URL must start with https://.');
    } else {
      try {
        const parsed = new URL(supabaseUrl);
        if (!parsed.hostname || !parsed.hostname.includes('.')) {
          issues.push('VITE_SUPABASE_URL must be a valid Supabase project URL.');
        }
      } catch {
        issues.push('VITE_SUPABASE_URL is not a valid URL.');
      }
    }
  }

  if (!supabaseAnonKey) {
    missingVars.push('VITE_SUPABASE_ANON_KEY');
  } else {
    const upperKey = supabaseAnonKey.toUpperCase();
    if (PLACEHOLDER_KEY_PATTERNS.some((p) => upperKey.includes(p))) {
      issues.push('VITE_SUPABASE_ANON_KEY still contains a placeholder value.');
    } else if (supabaseAnonKey.length < 20) {
      issues.push('VITE_SUPABASE_ANON_KEY appears truncated or invalid.');
    }
  }

  const configured = missingVars.length === 0 && issues.length === 0;

  return {
    configured,
    supabaseUrl,
    supabaseAnonKey,
    missingVars,
    issues,
  };
}
