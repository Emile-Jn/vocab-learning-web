interface ImportMetaEnv {
  /** True under `vite dev` and in tests; replaced by `false` in production builds. */
  readonly DEV: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
