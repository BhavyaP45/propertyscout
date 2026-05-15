/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly WXT_PUBLIC_WEB_APP_URL?: string;
  readonly WXT_PUBLIC_WORKER_URL?: string;
  readonly WXT_PUBLIC_GEOCODER_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
