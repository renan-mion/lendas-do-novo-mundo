import { spawnSync } from 'node:child_process';
import { existsSync, chmodSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '..');
const androidDir = resolve(projectRoot, 'android');

export function resolveGradleCommand(
  platform = process.platform,
  rootDir = androidDir,
  gradleArgs = ['assembleDebug']
) {
  const isWindows = platform === 'win32';
  const scriptName = isWindows ? 'gradlew.bat' : 'gradlew';
  const scriptPath = resolve(rootDir, scriptName);
  const command = isWindows ? scriptPath : 'sh';
  const args = isWindows ? [...gradleArgs] : ['./gradlew', ...gradleArgs];

  return {
    platform,
    isWindows,
    scriptName,
    scriptPath,
    command,
    args,
    cwd: rootDir
  };
}

export function runGradle(args = ['assembleDebug'], options = {}) {
  const platform = options.platform || process.platform;
  const rootDir = options.cwd || androidDir;
  const spawner = options.spawnSyncFn || spawnSync;
  const resolved = resolveGradleCommand(platform, rootDir, args);

  if (!existsSync(resolved.scriptPath)) {
    throw new Error(`Script do Gradle Wrapper não encontrado em: ${resolved.scriptPath}`);
  }

  const wrapperJarPath = resolve(rootDir, 'gradle', 'wrapper', 'gradle-wrapper.jar');
  if (!existsSync(wrapperJarPath)) {
    throw new Error(
      `Arquivo gradle-wrapper.jar ausente em ${wrapperJarPath}. ` +
        `Obtenha o JAR oficial do Gradle 8.7 ('gradle wrapper --gradle-version 8.7') ou abra a pasta android/ no Android Studio antes de compilar.`
    );
  }

  if (!resolved.isWindows) {
    try {
      chmodSync(resolved.scriptPath, 0o755);
    } catch {
      // Ignora caso o sistema de arquivos não suporte chmod; execução via `sh ./gradlew` permanece garantida
    }
  }

  const result = spawner(resolved.command, resolved.args, {
    cwd: rootDir,
    stdio: options.stdio || 'inherit',
    shell: resolved.isWindows
  });

  if (result.error) {
    throw new Error(`Falha ao iniciar o Gradle Wrapper (${resolved.scriptName}): ${result.error.message}`);
  }

  return result.status ?? 0;
}

const isDirectExecution =
  process.argv[1] && resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  const cliArgs = process.argv.slice(2);
  const tasks = cliArgs.length > 0 ? cliArgs : ['assembleDebug'];
  try {
    const exitCode = runGradle(tasks);
    process.exit(exitCode);
  } catch (err) {
    console.error(`[GradleWrapper] ${err.message}`);
    process.exit(1);
  }
}
