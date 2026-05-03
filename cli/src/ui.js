// =====================================================================
// RONIN-X CLI — High-Fidelity Terminal UI
// =====================================================================

import chalk from 'chalk';
import ora from 'ora';
import { marked } from 'marked';
import { markedTerminal } from 'marked-terminal';

// Configure marked for terminal output
marked.use(markedTerminal({
  code: chalk.yellow,
  blockquote: chalk.gray.italic,
  html: chalk.gray,
  heading: chalk.bold.greenBright,
  firstHeading: chalk.bold.redBright,
  hr: chalk.dim,
  listitem: chalk.white,
  table: chalk.white,
  paragraph: chalk.white,
  strong: chalk.bold.red,
  em: chalk.italic,
  codespan: chalk.bgGray.white,
  del: chalk.strikethrough,
  link: chalk.cyan,
  href: chalk.cyan.underline,
}));

// ── Visual Palette ───────────────────────────────────────────────────
export const C = {
  red:      chalk.hex('#FF3B30'),
  green:    chalk.hex('#4CD964'),
  blue:     chalk.hex('#007AFF'),
  cyan:     chalk.hex('#5AC8FA'),
  yellow:   chalk.hex('#FFCC00'),
  purple:   chalk.hex('#AF52DE'),
  gray:     chalk.hex('#8E8E93'),

  brand:    chalk.hex('#FF3B30'),   // Primary Red
  accent:   chalk.hex('#4CD964'),   // Primary Green

  bgTool:   chalk.bgHex('#1C1C1E'),
  border:   chalk.hex('#3A3A3C'),

  success:  chalk.hex('#4CD964'),
  warn:     chalk.hex('#FFCC00'),
  error:    chalk.hex('#FF3B30'),

  dim:      chalk.dim,
  bold:     chalk.bold,
  muted:    chalk.gray,
};

// ── Layout Helpers ───────────────────────────────────────────────────
export function box(content, title = '', color = C.border) {
  const width = Math.min(process.stdout.columns || 80, 100);
  const innerWidth = width - 4;

  const topBorder = color('╔═' + (title ? ' ' + C.bold(title) + ' ' : '') + '═'.repeat(Math.max(0, innerWidth - (title ? title.length + 2 : 0))) + '═╗');
  const bottomBorder = color('╚' + '═'.repeat(innerWidth + 2) + '╝');

  const lines = content.split('\n');
  const boxedLines = lines.map(line => {
    // Basic wrapping logic could go here, for now just simple padding
    return color('║ ') + line.padEnd(innerWidth) + color(' ║');
  });

  console.log(topBorder);
  boxedLines.forEach(l => console.log(l));
  console.log(bottomBorder);
}

// ── ASCII Banner ─────────────────────────────────────────────────────
export function printBanner() {
  const logo = `
  ${C.red('██████╗  ██████╗ ███╗   ██╗██╗███╗   ██╗     ██╗  ██╗')}
  ${C.red('██╔══██╗██╔═══██╗████╗  ██║██║████╗  ██║     ╚██╗██╔╝')}
  ${C.green('██████╔╝██║   ██║██╔██╗ ██║██║██╔██╗ ██║█████╗╚███╔╝ ')}
  ${C.green('██╔══██╗██║   ██║██║╚██╗██║██║██║╚██╗██║╚════╝ ██╔██╗ ')}
  ${C.red('██║  ██║╚██████╔╝██║ ╚████║██║██║ ╚████║     ██╔╝ ██╗')}
  ${C.red('╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═══╝╚═╝╚═╝  ╚═══╝     ╚═╝  ╚═╝')}`;

  console.log(logo);
  console.log();
  const infoLine = ` ${C.bold.white('RONIN-X')} ${C.dim('v1.2 beta')} │ ${C.green('Autonomous Intelligence')} │ ${C.red('Uncensored Protocol')} `;
  console.log(' '.repeat(Math.max(0, Math.floor((80 - 60) / 2))) + infoLine);
  console.log();
}

// ── Thinking Spinner ──────────────────────────────────────────────────
const GRADIENT_COLORS = ['#FF3B30', '#FF453A', '#FF9F0A', '#32D74B', '#30D158', '#64D2FF', '#0A84FF', '#5E5CE6', '#BF5AF2', '#FF375F'];
let colorIndex = 0;

export function createThinkingSpinner(text = 'Thinking') {
  const spinner = ora({
    text: chalk.hex(GRADIENT_COLORS[0])(text),
    spinner: 'dots',
    color: 'red',
  });

  let interval = null;
  let labelInterval = null;
  const labels = ['Thinking', 'Analyzing', 'Refining', 'Searching', 'Processing', 'Scanning'];
  let labelIdx = 0;

  function startGradient() {
    if (interval) clearInterval(interval);
    interval = setInterval(() => {
      colorIndex = (colorIndex + 1) % GRADIENT_COLORS.length;
      spinner.text = chalk.hex(GRADIENT_COLORS[colorIndex])(text);
    }, 150);

    if (labelInterval) clearInterval(labelInterval);
    labelInterval = setInterval(() => {
      labelIdx = (labelIdx + 1) % labels.length;
      text = labels[labelIdx];
    }, 2500);
  }

  const originalStart = spinner.start.bind(spinner);
  spinner.start = function (txt) {
    if (txt) text = txt;
    originalStart(txt);
    startGradient();
    return spinner;
  };

  const originalStop = spinner.stop.bind(spinner);
  spinner.stop = function () {
    if (interval) clearInterval(interval);
    if (labelInterval) clearInterval(labelInterval);
    try { originalStop(); } catch {}
    return spinner;
  };

  ['succeed', 'fail', 'warn', 'info'].forEach(method => {
    const original = spinner[method].bind(spinner);
    spinner[method] = function (txt) {
      if (interval) clearInterval(interval);
      if (labelInterval) clearInterval(labelInterval);
      try { original(txt); } catch {}
      return spinner;
    };
  });

  return spinner;
}

// ── Markdown Rendering ────────────────────────────────────────────────
export function printMarkdown(text) {
  console.log(marked.parse(text).trim());
}

// ── Section Divider ───────────────────────────────────────────────────
export function divider(label, color = C.border) {
  const width = Math.min(process.stdout.columns || 80, 100);
  if (label) {
    const pad = Math.max(0, width - label.length - 6);
    console.log('\n' + color('── ') + C.bold.white(label) + color(' ' + '─'.repeat(pad)) + '\n');
  } else {
    console.log('\n' + color('─'.repeat(width)) + '\n');
  }
}

// ── Tool Call Display ─────────────────────────────────────────────────
export function printToolCall(toolName, params) {
  console.log();
  console.log(C.cyan('┌── ') + C.bold.cyan('EXECUTION: ') + C.bold.white(toolName));
  if (params) {
    Object.entries(params).forEach(([key, val]) => {
      const displayVal = typeof val === 'string' ? val : JSON.stringify(val);
      console.log(C.cyan('│ ') + C.dim('  ' + key + ': ') + C.yellow(displayVal));
    });
  }
  console.log(C.cyan('└─────────────────────────────────────────────────'));
}

// ── Tool Result Display ───────────────────────────────────────────────
export function printToolResult(result, isError = false) {
  const color = isError ? C.red : C.green;
  const status = isError ? 'FAILED' : 'SUCCESS';

  let preview = String(result || '').trim();
  const maxLines = 15;
  const lines = preview.split('\n');

  if (lines.length > maxLines) {
    preview = lines.slice(0, maxLines).join('\n') + `\n${C.dim('... (' + (lines.length - maxLines) + ' more lines)')}`;
  }

  console.log();
  console.log(color(`┌── `) + C.bold(color(status)));
  preview.split('\n').forEach(l => {
    console.log(color('│ ') + l);
  });
  console.log(color('└─────────────────────────────────────────────────'));
  console.log();
}
