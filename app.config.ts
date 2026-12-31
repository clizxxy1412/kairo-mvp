import type { ConfigContext, ExpoConfig } from 'expo/config';
import brand from './src/lib/brand.json';

// The slug, scheme and bundle identifiers in app.json still say "kairo". They
// identify the app to the stores and to phones that have it, so they never change.
//
// The website may live in a folder, such as /kairo-mvp on GitHub Pages. Only the
// website build sets this, so the iPhone and Android apps are not affected.
export default ({ config }: ConfigContext): ExpoConfig => {
  const baseUrl = process.env.KAIRO_BASE_URL;
  const named = JSON.parse(JSON.stringify(config).replaceAll('%APP_NAME%', brand.name)) as ExpoConfig;
  return { ...named, experiments: { ...config.experiments, ...(baseUrl && { baseUrl }) } };
};
