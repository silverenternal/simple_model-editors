// src/extension.ts — entry point
//
// Activated when workspace contains `struct.json` (see package.json::activationEvents).
// Wires up: settings, BootstrapCli, ajv validator, file watcher, TreeView,
// status bar, hover, commands.

import * as vscode from 'vscode';
import { createLogger } from './util/logger';
import { loadSettings } from './util/settings';
import { BootstrapCli } from './cli/bootstrapCli';
import { resolvePaths } from './cli/paths';
import { StructValidator } from './validation/structValidator';
import { PreflightRunner } from './preflight/preflightRunner';
import { AiWatcher } from './watcher/aiWatcher';
import { SimpleModelTreeProvider } from './views/treeView/simpleModelTreeProvider';
import { WaveStatusBar } from './views/statusBar/waveStatusBar';
import { registerCommands } from './commands';

let logger: ReturnType<typeof createLogger>;
let treeProvider: SimpleModelTreeProvider;
let statusBar: WaveStatusBar;
let watcher: AiWatcher;
let validator: StructValidator;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    logger = createLogger('simple_model');
    logger.info('Activating simple_model extension');

    const settings = loadSettings();
    const paths = resolvePaths(settings);

    if (!paths.structFile) {
        logger.info('No struct.json in workspace — extension stays inactive');
        return;
    }

    logger.info(`struct.json: ${paths.structFile}`);
    logger.info(`bootstrap.sh: ${paths.bootstrapFile}`);

    // Core services
    const cli = new BootstrapCli({
        bootstrapPath: paths.bootstrapFile,
        cwd: paths.workspaceRoot,
        outputDir: paths.outputDir,
        timeoutMs: settings.cli.timeoutMs,
        logger,
    });
    validator = new StructValidator(paths.structSchemaFile, logger);
    const preflight = new PreflightRunner(cli, paths, settings, logger);
    watcher = new AiWatcher(paths, () => {
        treeProvider?.refresh();
        statusBar?.update();
    }, logger);

    // UI surfaces
    treeProvider = new SimpleModelTreeProvider(paths, settings, logger);
    statusBar = new WaveStatusBar(settings, logger);
    statusBar.setPaths(paths);

    // Register views
    const treeView = vscode.window.createTreeView('simple_model.tree', {
        treeDataProvider: treeProvider,
        showCollapseAll: true,
    });
    context.subscriptions.push(treeView);

    context.subscriptions.push(statusBar.item);
    context.subscriptions.push(watcher);
    context.subscriptions.push(validator);

    // Wire up auto pre-flight on struct.json save
    context.subscriptions.push(
        vscode.workspace.onDidSaveTextDocument(async (doc) => {
            if (!settings.preflight.onSave) return;
            if (doc.uri.fsPath !== paths.structFile) return;
            logger.info('struct.json saved → pre-flight');
            await preflight.run('struct.json saved');
        })
    );

    // Register all commands
    registerCommands(context, {
        cli,
        preflight,
        validator,
        tree: treeProvider,
        statusBar,
        paths,
        settings,
        logger,
    });

    // Initial population
    await validator.revalidate(vscode.workspace.textDocuments.find(d => d.uri.fsPath === paths.structFile));
    await preflight.evaluate();
    treeProvider.refresh();
    statusBar.update();

    logger.info('simple_model extension activated');
}

export function deactivate(): void {
    logger?.info('simple_model extension deactivated');
}