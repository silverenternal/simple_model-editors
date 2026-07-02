/**
 * patch_generators.js — Replace bash process substitutions with temp files
 * Makes simple_model generators compatible with Windows Git Bash.
 *
 * For `while ... done < <(cmd)`, inserts temp file creation BEFORE the matching while/for.
 * Handles nested loops correctly.
 */
const fs = require('fs');
const path = require('path');

const GEN_DIR = 'E:\\github\\simple_model\\generators';
const MARKER = '# _compat_patched';

function extractBalancedParens(cmdStart, lines, startLine) {
    let depth = 1, cmd = cmdStart, lineIdx = startLine;
    for (const ch of cmdStart) { if (ch === '(') depth++; else if (ch === ')') depth--; }
    if (depth === 0) { cmd = cmd.replace(/\)\s*$/, ''); return { cmd, endLine: lineIdx }; }
    while (depth > 0 && lineIdx + 1 < lines.length) {
        lineIdx++;
        const nextLine = lines[lineIdx];
        cmd += '\n' + nextLine;
        for (const ch of nextLine) { if (ch === '(') depth++; else if (ch === ')') depth--; }
    }
    cmd = cmd.replace(/\)\s*$/, '');
    return { cmd, endLine: lineIdx };
}

/**
 * Find the matching while/for line for a given 'done' line.
 * Tracks do/done nesting to handle nested loops.
 */
function findMatchingLoop(resultLines, doneIdx) {
    let nesting = 0; // tracks do/done pairs
    for (let j = doneIdx - 1; j >= 0; j--) {
        const rline = resultLines[j];
        // Count 'done' keywords (at word boundary)
        const doneCount = (rline.match(/\bdone\b/g) || []).length;
        nesting -= doneCount;
        // Count 'do' keywords (at word boundary, but not 'done')
        const doCount = (rline.match(/\bdo\b(?!ne)/g) || []).length;
        nesting += doCount;
        if (nesting > 0) {
            // This line has more 'do' than 'done' — it's the matching loop line
            return j;
        }
    }
    return -1;
}

function patchFile(filePath) {
    let content = fs.readFileSync(filePath, 'utf-8');
    if (content.includes(MARKER)) {
        console.log(`  SKIP (already patched): ${path.basename(filePath)}`);
        return 0;
    }
    if (!content.includes('< <(')) return 0;

    const eol = content.includes('\r\n') ? '\r\n' : '\n';
    content = content.replace(/\r\n/g, '\n');
    const lines = content.split('\n');
    const result = [];
    let counter = 0;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // Pattern: done < <(cmd)
        const doneMatch = line.match(/^(\s*)done\s+<\s*<\((.*)/);
        if (doneMatch) {
            const indent = doneMatch[1];
            const fullCmd = extractBalancedParens(doneMatch[2], lines, i);
            counter++;
            const v = `_compat_tmp_${counter}`;

            // Find the matching while/for loop
            const loopIdx = findMatchingLoop(result, result.length);
            if (loopIdx >= 0) {
                const loopIndent = result[loopIdx].match(/^(\s*)/)[1];
                // Insert temp file creation before the while/for loop
                result.splice(loopIdx, 0,
                    `${loopIndent}${v}=$(mktemp "\${TMPDIR:-/tmp}/sm_compat.XXXXXX")`,
                    `${loopIndent}${fullCmd.cmd} > "\${${v}}" 2>/dev/null || true`
                );
                // Replace done line (adjusted for splice offset)
                result.push(`${indent}done < "\${${v}}"`);
                result.push(`${indent}rm -f "\${${v}}"`);
            } else {
                // Fallback
                result.push(`${indent}${v}=$(mktemp "\${TMPDIR:-/tmp}/sm_compat.XXXXXX")`);
                result.push(`${indent}${fullCmd.cmd} > "\${${v}}" 2>/dev/null || true`);
                result.push(`${indent}done < "\${${v}}"`);
                result.push(`${indent}rm -f "\${${v}}"`);
            }
            i = fullCmd.endLine;
            continue;
        }

        // Pattern: mapfile -t arr < <(cmd)
        const mapfileMatch = line.match(/^(\s*)mapfile\s+(-t\s+\w+)\s+<\s*<\((.*)/);
        if (mapfileMatch) {
            const indent = mapfileMatch[1];
            const mapfileArgs = mapfileMatch[2];
            const fullCmd = extractBalancedParens(mapfileMatch[3], lines, i);
            counter++;
            const v = `_compat_tmp_${counter}`;
            result.push(`${indent}${v}=$(mktemp "\${TMPDIR:-/tmp}/sm_compat.XXXXXX")`);
            result.push(`${indent}${fullCmd.cmd} > "\${${v}}" 2>/dev/null || true`);
            result.push(`${indent}mapfile ${mapfileArgs} < "\${${v}}"`);
            result.push(`${indent}rm -f "\${${v}}"`);
            i = fullCmd.endLine;
            continue;
        }

        result.push(line);
    }

    if (counter === 0) return 0;

    let patched = result.join('\n');
    if (patched.includes('set -euo pipefail')) {
        patched = patched.replace('set -euo pipefail', `set -euo pipefail\n${MARKER}`);
    } else {
        patched = patched.replace(/^#!.*\n/, `$&${MARKER}\n`);
    }

    if (eol === '\r\n') patched = patched.replace(/\n/g, '\r\n');
    fs.writeFileSync(filePath, patched, { mode: 0o755 });
    console.log(`  PATCHED: ${path.basename(filePath)} (${counter} substitutions)`);
    return counter;
}

console.log('=== Patching simple_model generators for Windows compatibility ===\n');
const scripts = fs.readdirSync(GEN_DIR).filter(f => f.endsWith('.sh'));
let totalPatched = 0, totalSubs = 0;
for (const script of scripts) {
    if (script === '_compat.sh') continue;
    const subs = patchFile(path.join(GEN_DIR, script));
    if (subs > 0) { totalPatched++; totalSubs += subs; }
}
console.log(`\nDone: ${totalPatched} files patched, ${totalSubs} process substitutions replaced.`);
