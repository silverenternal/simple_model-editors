// src/extension.ts — entry point
//
// Official VSCode Extension API:
//   - registerWebviewViewProvider for Dashboard (sidebar)
//   - TreeDataProvider for Project tree
//   - FileSystemWatcher for auto-refresh
//
// Activation: workspaceContains:struct.json, onStartupFinished, onView:simple_model.dashboard

import * as vscode from 'vscode';
import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import { createLogger } from './util/logger';
import { loadSettings } from './util/settings';
import { BootstrapCli } from './cli/bootstrapCli';
import { resolvePaths } from './cli/paths';
import { StructValidator } from './validation/structValidator';
import { PreflightRunner } from './preflight/preflightRunner';
import { AiWatcher } from './watcher/aiWatcher';
import { DashboardProvider } from './views/dashboard/dashboardProvider';
import { SimpleModelTreeProvider } from './views/treeView/simpleModelTreeProvider';
import { registerCommands } from './commands';

// ── DIAGNOSTIC: write to file so we can see what happened even if icon never appears ──
const DIAG_PATH = path.join(os.tmpdir(), 'simple-model-diagnostic.log');
function diag(msg: string): void {
    const line = `[${new Date().toISOString()}] ${msg}\n`;
    try { fs.appendFileSync(DIAG_PATH, line); } catch {}
}
// This runs at MODULE LOAD TIME — if you see this, the module loaded
diag('=== MODULE LOADED ===');
diag(`DIAG_PATH = ${DIAG_PATH}`);

let logger: ReturnType<typeof createLogger>;
let dashboardProvider: DashboardProvider;
let treeProvider: SimpleModelTreeProvider;
let watcher: AiWatcher;
let validator: StructValidator;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    diag('=== ACTIVATE START ===');
    diag(`process.cwd() = ${process.cwd()}`);
    diag(`__dirname = ${__dirname}`);
    diag(`context.extensionPath = ${context.extensionPath}`);
    diag(`workspaceFolders = ${JSON.stringify(vscode.workspace.workspaceFolders?.map(f => f.uri.fsPath))}`);

    try {
        logger = createLogger('simple_model');
        diag('Logger created OK');
    } catch (e) {
        diag(`LOGGER ERROR: ${(e as Error).message}`);
        throw e;
    }

    logger.info('Activating simple_model extension');
    diag('activate() entered');

    let settings, paths;
    try {
        settings = loadSettings();
        diag(`settings.structPath = ${settings.structPath}`);
        paths = resolvePaths(settings);
        diag(`paths.structFile = ${paths.structFile}`);
        diag(`paths.workspaceRoot = ${paths.workspaceRoot}`);
    } catch (e) {
        diag(`SETTINGS/PATHS ERROR: ${(e as Error).message}`);
        throw e;
    }

    // ── Register views FIRST (always — so Activity Bar icon is visible) ──
    try {
        dashboardProvider = new DashboardProvider(paths, logger);
        diag('DashboardProvider created OK');
    } catch (e) {
        diag(`DashboardProvider ERROR: ${(e as Error).message}`);
        throw e;
    }

    try {
        treeProvider = new SimpleModelTreeProvider(paths, settings, logger);
        diag('SimpleModelTreeProvider created OK');
    } catch (e) {
        diag(`SimpleModelTreeProvider ERROR: ${(e as Error).message}`);
        throw e;
    }

    try {
        context.subscriptions.push(
            vscode.window.registerWebviewViewProvider(DashboardProvider.viewType, dashboardProvider),
        );
        diag(`registerWebviewViewProvider("${DashboardProvider.viewType}") OK`);
        logger.info(`registerWebviewViewProvider("${DashboardProvider.viewType}") done`);
    } catch (e) {
        diag(`registerWebviewViewProvider ERROR: ${(e as Error).message}`);
        throw e;
    }

    try {
        const treeView = vscode.window.createTreeView('simple_model.tree', {
            treeDataProvider: treeProvider,
            showCollapseAll: true,
        });
        context.subscriptions.push(treeView);
        context.subscriptions.push(dashboardProvider);
        diag('createTreeView("simple_model.tree") OK');
    } catch (e) {
        diag(`createTreeView ERROR: ${(e as Error).message}`);
        throw e;
    }

    // ── Dump manifest contributions for verification ──
    try {
        const ext = vscode.extensions.getExtension(context.extension.id);
        const pkg = ext?.packageJSON;
        diag(`Extension ID: ${context.extension.id}`);
        diag(`Extension isActive: ${ext?.isActive}`);
        diag(`viewsContainers.activitybar: ${JSON.stringify(pkg?.contributes?.viewsContainers?.activitybar)}`);
        diag(`views keys: ${Object.keys(pkg?.contributes?.views || {})}`);
        diag(`views[0] ids: ${JSON.stringify(Object.values(pkg?.contributes?.views || {}).flat().map((v: any) => v.id))}`);
        diag(`activationEvents: ${JSON.stringify(pkg?.activationEvents)}`);
    } catch (e) {
        diag(`MANIFEST DUMP ERROR: ${(e as Error).message}`);
    }

    diag('=== ACTIVATE END (views registered) ===');
    diag(`Diagnostic log: ${DIAG_PATH}`);

    if (!paths.structFile) {
        logger.info('No struct.json in workspace — views registered but services not started');
        diag('No struct.json — early return');
        return;
    }

    logger.info(`struct.json: ${paths.structFile}`);
    logger.info(`bootstrap.sh: ${paths.bootstrapFile}`);

    if (os.platform() === 'win32') {
        logger.warn('Running on Windows — some bash features may not work.');
    }

    // Core services
    const cli = new BootstrapCli({
        bootstrapPath: paths.bootstrapFile,
        cwd: paths.workspaceRoot,
        outputDir: paths.outputDir,
        timeoutMs: settings.cli.timeoutMs,
        bashPath: settings.cli.bashPath,
        logger,
    });
    validator = new StructValidator(paths.structSchemaFile, logger);
    const preflight = new PreflightRunner(cli, paths, settings, logger);

    // File watcher — auto-refresh dashboard + tree
    watcher = new AiWatcher(paths, () => {
        dashboardProvider?.update();
        treeProvider?.refresh();
    }, logger);

    context.subscriptions.push(watcher);
    context.subscriptions.push(validator);

    // Auto pre-flight on struct.json save
    context.subscriptions.push(
        vscode.workspace.onDidSaveTextDocument(async (doc) => {
            if (!settings.preflight.onSave) return;
            if (doc.uri.fsPath !== paths.structFile) return;
            logger.info('struct.json saved → pre-flight');
            await preflight.run('struct.json saved');
        }),
    );

    // Register commands
    registerCommands(context, {
        cli,
        preflight,
        validator,
        dashboard: dashboardProvider,
        tree: treeProvider,
        paths,
        settings,
        logger,
    });

    // Initial validation
    await validator.revalidate(vscode.workspace.textDocuments.find(d => d.uri.fsPath === paths.structFile));

    // Background pre-flight
    const preflightPromise = preflight.evaluate();

    // Initial UI refresh
    dashboardProvider.update();
    treeProvider.refresh();

    logger.info('simple_model extension activated');

    preflightPromise.then(didRun => {
        if (didRun) {
            logger.info('pre-flight completed, refreshing UI');
            dashboardProvider.update();
            treeProvider.refresh();
        }
    }).catch(err => {
        logger.error(`pre-flight error: ${(err as Error).message}`);
    });
}

export function deactivate(): void {
    logger?.info('simple_model extension deactivated');
}
