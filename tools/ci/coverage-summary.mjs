/**
 * The coverage of each part as a Markdown table, for a CI run's summary page:
 *
 *   node tools/ci/coverage-summary.mjs "Shared packages=coverage/packages" "Server=server/coverage" >> "$GITHUB_STEP_SUMMARY"
 *
 * Each argument is a part's name and the folder where Vitest wrote its `coverage-summary.json`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const METRICS = ['lines', 'statements', 'functions', 'branches'];

const rows = process.argv.slice(2).map(argument => {
  const [name, folder] = argument.split('=');
  const total = JSON.parse(readFileSync(join(folder, 'coverage-summary.json'), 'utf8')).total;
  return `| ${name} | ${METRICS.map(metric => `${total[metric].pct.toFixed(1)} % (${total[metric].covered}/${total[metric].total})`).join(' | ')} |`;
});

console.log(['## Test coverage', '', `| Part | ${METRICS.map(metric => metric[0].toUpperCase() + metric.slice(1)).join(' | ')} |`, `|${' --- |'.repeat(METRICS.length + 1)}`, ...rows].join('\n'));
