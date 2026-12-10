/// <reference types="vite/client" />
/// <reference types="google.maps" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string
  readonly VITE_APP_URL: string
  /** Llave de navegador de Google Maps (restringida por dominio). Vacía = sin mapas. */
  readonly VITE_GOOGLE_MAPS_KEY?: string
  /** Map ID para marcadores avanzados. Vacío = 'DEMO_MAP_ID'. */
  readonly VITE_GOOGLE_MAPS_MAP_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
