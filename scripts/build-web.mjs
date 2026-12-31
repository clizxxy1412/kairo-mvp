// Builds the website. Uses .env.local; pass --demo for made-up data and no server.
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const demo = process.argv.includes('--demo');
const out = demo ? 'dist-demo' : 'dist';
const env = { ...process.env, ...(demo && { EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_KEY: '', EXPO_NO_DOTENV: '1' }) };
execSync(`npx expo export --platform web --clear --output-dir ${out}`, { stdio: 'inherit', env });
if (!demo) fs.rmSync(`${out}/demo`, { recursive: true, force: true });

const { name } = JSON.parse(fs.readFileSync('src/lib/brand.json', 'utf8'));
const fill = (file) => fs.readFileSync(`${out}/${file}`, 'utf8').replaceAll('%WEB_BASE%', process.env.KAIRO_BASE_URL ?? '').replaceAll('%APP_NAME%', name);
fs.writeFileSync(`${out}/manifest.json`, fill('manifest.json'));
const page = fill('index.html');
fs.writeFileSync(`${out}/index.html`, page);
// GitHub Pages serves this for addresses that are not files, such as invite links.
fs.writeFileSync(`${out}/404.html`, page);
fs.writeFileSync(`${out}/.nojekyll`, '');

// Some hosts skip any folder called node_modules, which is where Expo
// puts the fonts, so move them and point the code at the new place.
if (fs.existsSync(`${out}/assets/node_modules`)) {
  fs.renameSync(`${out}/assets/node_modules`, `${out}/assets/vendor`);
  const js = `${out}/_expo/static/js/web`;
  for (const f of fs.readdirSync(js)) {
    const code = fs.readFileSync(`${js}/${f}`, 'utf8');
    fs.writeFileSync(`${js}/${f}`, code.replaceAll('/assets/node_modules/', '/assets/vendor/'));
  }
}
