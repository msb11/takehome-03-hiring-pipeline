import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
const srcDir = path.join(rootDir, 'src');

function collectSourceFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, acc);
    } else if (entry.isFile() && /\.(js|jsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

function extractRelativeSpecifiers(code) {
  const cleaned = stripComments(code);
  const patterns = [
    /\b(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  const found = [];
  for (const regex of patterns) {
    let match;
    while ((match = regex.exec(cleaned)) !== null) {
      const spec = match[1];
      if (spec.startsWith('./') || spec.startsWith('../')) {
        found.push(spec);
      }
    }
  }
  return found;
}

function existsExactCase(absPath) {
  const rel = path.relative(rootDir, absPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return false;
  const segments = rel.split(path.sep);
  let current = rootDir;
  for (const segment of segments) {
    let entries;
    try {
      entries = fs.readdirSync(current);
    } catch {
      return false;
    }
    if (!entries.includes(segment)) return false;
    current = path.join(current, segment);
  }
  return fs.statSync(current).isFile();
}

function resolvesWithExactCase(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.js`,
    `${base}.jsx`,
    path.join(base, 'index.js'),
    path.join(base, 'index.jsx'),
  ];
  return candidates.some((candidate) => existsExactCase(candidate));
}

const files = collectSourceFiles(srcDir);
const mismatches = [];
let checked = 0;

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  for (const specifier of extractRelativeSpecifiers(content)) {
    checked += 1;
    if (!resolvesWithExactCase(file, specifier)) {
      mismatches.push({
        file: path.relative(rootDir, file),
        specifier,
      });
    }
  }
}

if (mismatches.length > 0) {
  console.error('Import case check failed:');
  for (const item of mismatches) {
    console.error(`  - ${item.file}: "${item.specifier}" does not match exact file case`);
  }
  process.exit(1);
}

console.log(`import case check passed (${checked} imports)`);