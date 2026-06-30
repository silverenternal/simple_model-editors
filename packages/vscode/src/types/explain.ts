// src/types/explain.ts — mirror specs/explain-output.json
import type { Todo, Priority, TodoStatus } from './lifecycle';

export interface ExplainExport {
    name: string;
    type_hint?: string;             // e.g. "class", "interface", "function"
    description?: string;
}

export interface ExplainImport {
    name: string;
    module: string;
    type_hint?: string;
}

export interface ExplainCallableMethod {
    name: string;
    signature?: string;              // e.g. "def foo(self, x: int) -> int"
    required?: boolean;
}

export interface ExplainTodoItem extends Todo {
    priority: Priority;
    status: TodoStatus;
}

export interface ExplainComponent {
    component: string;
    module: string;
    schema_version?: string;
    generated_at?: string;
    token_estimate?: number;
    description?: string;
    interface?: {
        exports?: ExplainExport[];
        imports?: ExplainImport[];
        callable_methods?: ExplainCallableMethod[];
        todos?: {
            pending?: ExplainTodoItem[];
            in_progress?: ExplainTodoItem[];
            done?: ExplainTodoItem[];
        };
    };
    relations?: {
        wave?: number;
        critical_path?: boolean;
        fan_in?: number;
        fan_out?: number;
        upstream_callers?: string[];
        downstream_callees?: string[];
    };
    files_to_read?: string[];
    files_to_create?: string[];
    implementation_pattern?: string;
    estimated_complexity?: 'low' | 'medium' | 'high';
    common_pitfalls?: string[];
    conventions_to_follow?: string[];
    example_test?: string;
}

export interface ExplainOutput {
    component: ExplainComponent;
}