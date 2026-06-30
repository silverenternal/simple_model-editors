// src/util/logger.ts — thin wrapper around console + OutputChannel
import * as vscode from 'vscode';

export type LoggerFn = (msg: string) => void;

export interface Logger {
    info: LoggerFn;
    warn: LoggerFn;
    error: LoggerFn;
    debug: LoggerFn;
    channel: vscode.OutputChannel;
}

export function createLogger(name: string): Logger {
    const channel = vscode.window.createOutputChannel(name);
    const prefix = `[${name}]`;
    const fn = (level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG'): LoggerFn => (msg: string) => {
        const line = `${prefix} ${level}: ${msg}`;
        channel.appendLine(line);
        // Mirror to console for dev
        switch (level) {
            case 'INFO': console.log(line); break;
            case 'WARN': console.warn(line); break;
            case 'ERROR': console.error(line); break;
            case 'DEBUG': console.debug(line); break;
        }
    };
    return {
        info: fn('INFO'),
        warn: fn('WARN'),
        error: fn('ERROR'),
        debug: fn('DEBUG'),
        channel,
    };
}