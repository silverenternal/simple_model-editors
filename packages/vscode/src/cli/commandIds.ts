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
} as const;

export type CommandId = typeof CMD[keyof typeof CMD];