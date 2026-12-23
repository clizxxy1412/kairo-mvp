import type { ConfigContext, ExpoConfig } from 'expo/config';

// The website may live in a folder, such as /kairo-mvp on GitHub Pages. Only the
// website build sets this, so the iPhone and Android apps are not affected.
export default ({ config }: ConfigContext): ExpoConfig => {
  const baseUrl = process.env.KAIRO_BASE_URL;
  return { ...(config as ExpoConfig), experiments: { ...config.experiments, ...(baseUrl && { baseUrl }) } };
};
