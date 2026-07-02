import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
    vscode.window.registerTreeDataProvider('testView', {
        getTreeItem: (e: vscode.TreeItem) => e,
        getChildren: () => [new vscode.TreeItem('Hello from test')]
    });
}
