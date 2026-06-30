// src/types/lifecycle.ts — mirror specs/lifecycle.json (Todo, Wave)
export type Priority = 'low' | 'medium' | 'high';
export type TodoStatus = 'pending' | 'in_progress' | 'done';

export interface Todo {
    id: string;
    task: string;
    priority: Priority;
    status?: TodoStatus;
    blocks?: string[];
    notes?: string;
    ref?: string;
    acceptance_criteria?: string;
    /** Module + component are added by dev_queue.sh on top of lifecycle.json's Todo shape */
    module?: string;
    component?: string;
}

export interface Wave {
    wave: number;
    max_parallel?: number;
    todos: Todo[];
}

export interface DevQueue {
    schema_version: string;
    generated_at?: string;
    total_todos?: number;
    total_waves?: number;
    current_wave?: number;
    waves: Wave[];
}

// Convenience aliases (some specs use these names)
export type { DevQueue as AiQueue };