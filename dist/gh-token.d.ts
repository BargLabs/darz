export declare const GH_TIMEOUT_MS = 5000;
export interface GhExecOptions {
    encoding: "utf8";
    timeout: number;
    shell: false;
    windowsHide: true;
    maxBuffer: number;
}
export type ExecFileLike = (file: string, args: readonly string[], options: GhExecOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => unknown;
export declare function ghAuthToken(host: string, run?: ExecFileLike): Promise<string | undefined>;
