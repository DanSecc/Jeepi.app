// src/lib/supabase.js
import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL  = "https://bpvprvucejnnfcglcyfb.supabase.co";
export const SUPABASE_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJwdnBydnVjZWpubmZjZ2xjeWZiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ5MDU3NzUsImV4cCI6MjA5MDQ4MTc3NX0.8qTcHpf6mep1hyQc8B9zcI1DzMB0z0mleS4mvgbBwEM";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON);