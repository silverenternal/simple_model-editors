// src/validation/structValidator.ts
//
// Real-time JSON Schema validation of `struct.json` against `struct.schema.json`.
// Uses `ajv` + `ajv-formats`. Surfaces diagnostics via a DiagnosticCollection.
//
// Two layers:
//   - real-time: debounced 500 ms after any text change
//   - on-save: synchronous re-validation
//
// Compiled validator is cached and recompiled only when schema file changes.

import Ajv2020 from 'ajv/dist/2020';
import type { ValidateFunction, ErrorObject } from 'ajv';
import addFormats from 'ajv-formats';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import type { Logger } from '../util/logger';

const DEBOUNCE_MS = 500;

export class StructValidator implements vscode.Disposable {
    private readonly collection: vscode.DiagnosticCollection;
    private readonly debounceTimers = new Map<string, NodeJS.Timeout>();
    private ajv: Ajv2020 | null = null;
    private schemaMtime = 0;
    private validateFn: ValidateFunction | null = null;
    private errorFormatter: ((err: ErrorObject) => string) | null = null;

    constructor(
        private readonly schemaPath: string,
        private readonly logger: Logger,
    ) {
        this.collection = vscode.languages.createDiagnosticCollection('simple_model');
        this.tryLoadSchema();
    }

    /**
     * Validate a document (real-time path). Schedules a debounced re-validate.
     */
    schedule(doc: vscode.TextDocument): void {
        if (doc.languageId !== 'json') return;
        if (!doc.uri.fsPath.endsWith('struct.json')) return;
        if (!doc.uri.fsPath.endsWith(path.sep + 'struct.json') && path.basename(doc.uri.fsPath) !== 'struct.json') return;

        const key = doc.uri.toString();
        clearTimeout(this.debounceTimers.get(key));
        this.debounceTimers.set(key, setTimeout(() => {
            this.debounceTimers.delete(key);
            this.validate(doc);
        }, DEBOUNCE_MS));
    }

    /**
     * Validate a document synchronously (on-save path).
     */
    async revalidate(doc: vscode.TextDocument | undefined): Promise<void> {
        if (!doc) return;
        await this.validate(doc);
    }

    private async validate(doc: vscode.TextDocument): Promise<void> {
        if (!doc.uri.fsPath.endsWith('struct.json')) return;
        this.tryLoadSchema();
        if (!this.validateFn) return;

        let parsed: unknown;
        try {
            parsed = JSON.parse(doc.getText());
        } catch (e) {
            this.collection.set(doc.uri, [new vscode.Diagnostic(
                new vscode.Range(0, 0, 0, 1),
                `struct.json: invalid JSON — ${(e as Error).message}`,
                vscode.DiagnosticSeverity.Error,
            )]);
            return;
        }

        const ok = this.validateFn(parsed);
        if (ok) {
            this.collection.set(doc.uri, []);
            return;
        }

        const errors = (this.validateFn.errors ?? []).map(err => {
            const jsonPointer = err.instancePath || '(root)';
            const lineCol = this.lookupPosition(parsed, err.instancePath ?? '');
            const range = lineCol
                ? new vscode.Range(lineCol.line, lineCol.col, lineCol.line, lineCol.col + 1)
                : new vscode.Range(0, 0, 0, 1);
            const formatted = this.errorFormatter ? this.errorFormatter(err) : `${err.message}`;
            const d = new vscode.Diagnostic(
                range,
                `${jsonPointer}: ${formatted}`,
                err.keyword === 'required' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
            );
            d.source = 'simple_model';
            return d;
        });

        this.collection.set(doc.uri, errors);
        this.logger.warn(`struct.json: ${errors.length} schema violation(s)`);
    }

    private lookupPosition(_root: unknown, pointer: string): { line: number; col: number } | null {
        // Best-effort: return line 0 col 0; full AST-based lookup is future work.
        if (!pointer) return { line: 0, col: 0 };
        return { line: 0, col: 0 };
    }

    private tryLoadSchema(): void {
        try {
            const stat = fs.statSync(this.schemaPath);
            if (this.ajv && stat.mtimeMs === this.schemaMtime) return;
            const raw = fs.readFileSync(this.schemaPath, 'utf8');
            const schema = JSON.parse(raw);
            const ajv = new Ajv2020({ allErrors: true, strict: false, allowUnionTypes: true });
            addFormats(ajv);
            this.validateFn = ajv.compile(schema) as ValidateFunction;
            this.errorFormatter = (err) => `${err.message}${err.params ? ' (' + JSON.stringify(err.params) + ')' : ''}`;
            this.ajv = ajv;
            this.schemaMtime = stat.mtimeMs;
            this.logger.debug(`struct schema loaded: ${this.schemaPath}`);
        } catch (e) {
            this.logger.warn(`Failed to load struct.schema.json: ${(e as Error).message}`);
            this.validateFn = null;
        }
    }

    dispose(): void {
        for (const t of this.debounceTimers.values()) clearTimeout(t);
        this.debounceTimers.clear();
        this.collection.dispose();
    }
}