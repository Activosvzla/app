/*
  CONFIGURACIÓN · lo único que hay que editar.

  En Supabase: Project Settings > API (o "Data API").
  - SUPABASE_URL: la "Project URL", termina en .supabase.co
  - SUPABASE_ANON_KEY: la clave "anon" / "public" (es pública, se puede compartir).
    NUNCA pongas aquí la clave "service_role" ni la "secret".

  Si los dos campos quedan vacíos, la app funciona en MODO DEMO
  con datos inventados guardados solo en el teléfono.
*/
window.CONFIG = {
  SUPABASE_URL: "https://xjekiuqavbyejpxgrilb.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhqZWtpdXFhdmJ5ZWpweGdyaWxiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1ODIyMjUsImV4cCI6MjEwNzE1ODIyNX0.lyzLaOjjBKCRepi7pTYNMoHc2iGVWN_yIIiJbWeCmwg",
  NOMBRE: "Activos por la Luz"
};
