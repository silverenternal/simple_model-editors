// src/cli/commandIds.ts — central registry of command ids
export const CMD = {
    initProject:     'simple_model.initProject',
    validateStruct:  'simple_model.validateStruct',
    planGenerate:    'simple_model.planGenerate',
    generateAll:     'simple_model.generateAll',
    generateTarget:  'simple_model.generateTarget',
    statusReport:    'simple_model.statusReport',
    nextTodo:        'simple_model.nextTodo',
    claimTodo:       'simple_model.claimTodo',
    completeTodo:    'simple_model.completeTodo',
    resetTodo:       'simple_model.resetTodo',
    explainComponent:'simple_model.explainComponent',
    openAgentsMd:    'simple_model.openAgentsMd',
    openDevQueue:    'simple_model.openDevQueue',
    refreshTree:     'simple_model.refreshTree',
    runPreFlight:    'simple_model.runPreFlight',

    // Phase 3
    openArchitecture:'simple_model.openArchitecture',
    driftCheck:      'simple_model.driftCheck',
    lintCheck:       'simple_model.lintCheck',
    fixAll:          'simple_model.fixAll',
    checkImports:    'simple_model.checkImports',
    checkImpl:       'simple_model.checkImpl',
    checkAll:        'simple_model.checkAll',
    migrateSchema:   'simple_model.migrateSchema',

    // Pre-flight control
    cancelPreflight: 'simple_model.cancelPreflight',

    // Phase 4: Live Canvas
    openCanvas:      'simple_model.openCanvas',

    // Phase 4: Real-Time Preview
    openPreview:     'simple_model.openPreview',

    // Phase 4: Auto Test Panel
    openTestPanel:   'simple_model.openTestPanel',

    // Phase 4: AI Companion (sidebar integrated)
    openCompanion:   'simple_model.openCompanion',

    // Phase 4: 3D Dependency Graph
    openGraph3d:     'simple_model.openGraph3d',
} as const;

export type CommandId = typeof CMD[keyof typeof CMD];