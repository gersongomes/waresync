import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://bryzdcnyhkvzhpusxgpv.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJyeXpkY255aGt2emhwdXN4Z3B2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk3MTgzNTMsImV4cCI6MjA5NTI5NDM1M30.YsGNUm-JpVbZZWEvDSIuSl-eGTU_gKINpiLtIUBdXHE";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: typeof window !== "undefined" ? window.localStorage : undefined,
  },
});

export type AppRole = "super_admin" | "admin" | "warehouse" | "employee";
