// Collegamento al progetto Supabase "vicini-di-banco".
// La chiave "anon" è pubblica per natura: è fatta per stare nell'app.
// La protezione dei dati la fanno le regole RLS del database (supabase/schema.sql).
// NON mettere mai qui la chiave "service_role" / "secret".

export const SUPABASE_URL = 'https://pkhudyumweosjvziamac.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBraHVkeXVtd2Vvc2p2emlhbWFjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNzQ3MjksImV4cCI6MjExMTk1MDcyOX0.HYA3SVq6Iu9sQmksR1ekcD4_DN9uPlgMpWzvlxBJQtY';

// Chiave pubblica per le notifiche sul telefono (quella privata è solo su Supabase, nei Secrets)
export const VAPID_PUBLIC_KEY = 'BImK8UHtdZ5AQPVRawoAStY3GVmIoVLLvkv4EGYgTbcwJc1Ba_Xaim1_R3lKlUfLkiATZFpnWoGcMDNjZwm00QE';
