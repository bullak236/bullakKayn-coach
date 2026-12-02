import fs from 'node:fs';
import path from 'node:path';
import { syncRiotOtpStats } from '@/lib/riotOtpSync';

function loadLocalEnvFiles(): void {
  for (const filename of ['.env.local', '.env']) {
    const fullPath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(fullPath)) continue;
    if (typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(fullPath);
    } else {
      const lines = fs.readFileSync(fullPath, 'utf-8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

async function main() {
  loadLocalEnvFiles();
  console.log('=== Kayn Draft Coach — Sincronización Offline de OTPs (Match-V5) ===');

  const stats = await syncRiotOtpStats({
    onProgress: (msg) => console.log(msg),
  });

  console.log('\n=== Resumen Guardado ===');
  console.log(`Parche: ${stats.patchVersion} (prefijo ${stats.patchPrefix})`);
  console.log(`OTPs escaneados: ${stats.scannedOtpsCount}`);
  console.log(`Partidas válidas de Kayn analizadas: ${stats.totalAnalyzedMatches}`);
  console.log(
    `  BLUE   -> ${stats.forms.BLUE.games} PJ | ${stats.forms.BLUE.winrate}% WR | ${stats.forms.BLUE.pickShare}% pick`
  );
  console.log(
    `  PURPLE -> ${stats.forms.PURPLE.games} PJ | ${stats.forms.PURPLE.winrate}% WR | ${stats.forms.PURPLE.pickShare}% pick`
  );
  console.log(
    `  RED    -> ${stats.forms.RED.games} PJ | ${stats.forms.RED.winrate}% WR | ${stats.forms.RED.pickShare}% pick`
  );
}

main().catch((err) => {
  console.error('\n[sync:otp ERROR]', err instanceof Error ? err.message : err);
  process.exit(1);
});
