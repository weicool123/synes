
import { createClient } from '@supabase/supabase-js';

// Credentials are read from environment variables (see .env.example).
// Create your own Supabase project and set VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
