// src/commands/index.ts — central registration for every command
import * as vscode from 'vscode';
import type { Logger } from '../util/logger';
import type { SimpleModelSettings } from '../util/settings';
import type { ResolvedPaths } from '../cli/paths';
import type { BootstrapCli } from '../cli/bootstrapCli';
import type { PreflightRunner } from '../preflight/preflightRunner';
import type { StructValidator } from '../validation/structValidator';
import type { SimpleModelTreeProvider } from '../views/treeView/simpleModelTreeProvider';
import type { WaveStatusBar } from '../views/statusBar/waveStatusBar';

import { registerInitProject } from './initProject';
import { registerValidateStruct } from './validateStruct';
import { registerPlanGenerate } from './planGenerate';
import { registerGenerateAll } from './generateAll';
import { registerGenerateTarget } from './generateTarget';
import { registerStatusReport } from './statusReport';
import { registerExplainComponent } from './explainComponent';
import { registerOpenAgentsMd } from './openAgentsMd';
import { registerOpenDevQueue } from './openDevQueue';
import { registerRefreshTree } from './refreshTree';
import { registerRunPreFlight } from './runPreFlight';
import { registerNextTodo } from './nextTodo';
import { registerClaimTodo } from './claimTodo';
import { registerCompleteTodo } from './completeTodo';
import { registerResetTodo } from './resetTodo';

// Phase 3
import { registerOpenArchitecture } from './openArchitecture';
import { registerDriftCheck } from './driftCheck';
import { registerLintCheck } from './lintCheck';
import { registerFixAll } from './fixAll';
import { registerCheckImports } from './checkImports';
import { registerCheckImpl } from './checkImpl';
import { registerCheckAll } from './checkAll';
import { registerMigrateSchema } from './migrateSchema';

export interface CommandDeps {
    cli: BootstrapCli;
    preflight: PreflightRunner;
    validator: StructValidator;
    tree: SimpleModelTreeProvider;
    statusBar: WaveStatusBar;
    paths: ResolvedPaths;
    settings: SimpleModelSettings;
    logger: Logger;
}

export function registerCommands(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    registerInitProject(ctx, deps);
    registerValidateStruct(ctx, deps);
    registerPlanGenerate(ctx, deps);
    registerGenerateAll(ctx, deps);
    registerGenerateTarget(ctx, deps);
    registerStatusReport(ctx, deps);
    registerExplainComponent(ctx, deps);
    registerOpenAgentsMd(ctx, deps);
    registerOpenDevQueue(ctx, deps);
    registerRefreshTree(ctx, deps);
    registerRunPreFlight(ctx, deps);
    registerNextTodo(ctx, deps);
    registerClaimTodo(ctx, deps);
    registerCompleteTodo(ctx, deps);
    registerResetTodo(ctx, deps);

    // Phase 3
    registerOpenArchitecture(ctx, deps);
    registerDriftCheck(ctx, deps);
    registerLintCheck(ctx, deps);
    registerFixAll(ctx, deps);
    registerCheckImports(ctx, deps);
    registerCheckImpl(ctx, deps);
    registerCheckAll(ctx, deps);
    registerMigrateSchema(ctx, deps);
}
