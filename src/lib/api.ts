import { demoApi } from './demo';
import { supabaseApi } from './supabase';
import type { Api } from './types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

// Without a Supabase project the app runs on made-up data kept in memory.
export const api: Api = url && key ? supabaseApi(url, key) : demoApi();
