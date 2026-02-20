import Config from "./domain/config";

// @ts-check
import * as cp from "child_process";
import { existsSync, readFileSync, statSync } from "fs";
import * as path from "path";
import * as vscode from "vscode";
import * as walker from "walker";
import DirList from "./domain/dirList";

export default class ProjectLocator {
    dirList: DirList;
    config: Config;
    constructor(config: Config) {
        this.dirList = new DirList();
        this.config = config || new Config();
    }
    /**
     * Returns the depth of the directory path
     *
     * @param {String} s The path to be processed
     * @returns Number
     */
    getPathDepth(s: string): number {
        return s.split(path.sep).length;
    }
    isMaxDeptReached(currentDepth: number, initialDepth: number) {
        return (
            this.config.maxDepthRecursion > 0 &&
            currentDepth - initialDepth > this.config.maxDepthRecursion
        );
    }
    isFolderIgnored(folder: string) {
        return this.config.ignoredFolders.indexOf(folder) !== -1;
    }
    /**
     * Returs true if the *directory* param refers to a folder that is nested to an already found project and
     * _gitProjectManager.searchInsideProjects_ is true
     *
     * @param {string} directory
     */
    isNestedIgnoredFolder(directory: string) {
        return (
            !this.config.searchInsideProjects &&
            this.dirList.directories.some((dir) => directory.includes(dir))
        );
    }
    checkFolderExists(folderPath: string) {
        const exists = existsSync(folderPath);
        if (!exists && this.config.warnIfFolderNotFound) {
            vscode.window.showWarningMessage(
                `Directory ${folderPath} does not exists.`,
            );
        }

        return exists;
    }
    filterDir(dir: string, depth: number) {
        if (this.isFolderIgnored(path.basename(dir))) {
            return false;
        }
        if (this.isMaxDeptReached(this.getPathDepth(dir), depth)) {
            return false;
        }
        if (this.isNestedIgnoredFolder(dir)) {
            return false;
        }

        return true;
    }
    walkDirectory(dir: string): Promise<DirList> {
        var depth = this.getPathDepth(dir);

        return new Promise((resolve, reject) => {
            try {
                walker(dir)
                    .filterDir((dir: string) => this.filterDir(dir, depth))
                    .on("dir", (absPath: string) =>
                        this.processDirectory(absPath),
                    )
                    .on("symlink", (absPath: string) =>
                        this.processDirectory(absPath),
                    )
                    .on("error", (e: string) => this.handleError(e))
                    .on("end", () => {
                        resolve(this.dirList);
                    });
            } catch (error) {
                reject(error);
            }
        });
    }
    async locateGitProjects(projectsDirList: string[]): Promise<DirList> {
        /** @type {string[]} */
        var promises: Promise<DirList>[] = [];

        projectsDirList.forEach((projectBasePath) => {
            if (!this.checkFolderExists(projectBasePath)) {
                return;
            }

            promises.push(this.walkDirectory(projectBasePath));
        });

        await Promise.all(promises);

        return this.dirList;
    }

    clearDirList() {
        this.dirList = new DirList();
    }

    extractRepoInfo(basePath: string): string | undefined {
        if (!this.config.checkRemoteOrigin) {
            return;
        }

        let originList = cp.execSync("git remote ", {
            cwd: basePath,
            encoding: "utf8",
        });

        let firstOrigin = originList?.split("\n").shift()?.trim();
        if (firstOrigin === "") {
            return;
        }

        return cp
            .execSync(`git remote get-url ${firstOrigin}`, {
                cwd: basePath,
                encoding: "utf8",
            })
            ?.split("\n")
            .shift()
            ?.trim();
    }
    /**
     * Checks if the given path is a git worktree.
     * Worktrees have a .git *file* (not directory) containing "gitdir: <path>".
     */
    isGitWorktree(absPath: string): boolean {
        const dotGitPath = path.join(absPath, ".git");
        try {
            if (existsSync(dotGitPath) && statSync(dotGitPath).isFile()) {
                const content = readFileSync(dotGitPath, "utf8").trim();
                return content.startsWith("gitdir:");
            }
        } catch (e) {
            // ignore read/stat errors
        }
        return false;
    }

    getWorktreeGitDir(absPath: string): string | undefined {
        try {
            const dotGitPath = path.join(absPath, ".git");
            const content = readFileSync(dotGitPath, "utf8").trim();
            const gitdir = content.replace(/^gitdir:\s*/, "").trim();
            return path.resolve(absPath, gitdir);
        } catch (e) {
            return;
        }
    }

    getWorktreeBranchName(gitdir: string): string | undefined {
        try {
            const headPath = path.join(gitdir, "HEAD");
            const headContent = readFileSync(headPath, "utf8").trim();

            if (!headContent.startsWith("ref:")) {
                return;
            }

            const ref = headContent.replace(/^ref:\s*/, "").trim();
            if (ref.startsWith("refs/heads/")) {
                return ref.substring("refs/heads/".length);
            }

            return path.basename(ref);
        } catch (e) {
            return;
        }
    }

    getWorktreeParentName(gitdir: string): string | undefined {
        const worktreesDir = path.dirname(gitdir);
        if (path.basename(worktreesDir) !== "worktrees") {
            return;
        }

        let parentPath = path.dirname(worktreesDir);
        if (parentPath.endsWith(`${path.sep}.git`)) {
            parentPath = parentPath.substring(0, parentPath.length - 5);
        } else if (parentPath.endsWith(`${path.sep}.bare`)) {
            parentPath = parentPath.substring(0, parentPath.length - 6);
        }

        const parentName = path.basename(parentPath);
        return parentName || undefined;
    }

    /**
     * Extracts the parent project name for a worktree.
     * Reads the .git file's gitdir path and finds the bare/parent repo directory name.
     * Returns "parentName/worktreeName" (e.g. "cloud/main").
     */
    getWorktreeDisplayName(absPath: string): string {
        const worktreeName = path.basename(absPath);
        const gitdir = this.getWorktreeGitDir(absPath);
        if (!gitdir) {
            return worktreeName;
        }

        const pathParentName = path.basename(path.dirname(absPath));
        const parentName = pathParentName || this.getWorktreeParentName(gitdir);
        const branchName = this.getWorktreeBranchName(gitdir);

        if (parentName && branchName) {
            return `${parentName}/${branchName}`;
        }

        if (parentName) {
            return `${parentName}/${worktreeName}`;
        }

        return worktreeName;
    }

    /**
     * Checks if the given path is a bare git repository.
     * Bare repos have HEAD, config, and refs directly in the directory.
     */
    isBareGitRepo(absPath: string): boolean {
        try {
            const headPath = path.join(absPath, "HEAD");
            const configPath = path.join(absPath, "config");
            const refsPath = path.join(absPath, "refs");
            if (
                existsSync(headPath) &&
                existsSync(configPath) &&
                existsSync(refsPath)
            ) {
                const headContent = readFileSync(headPath, "utf8").trim();
                return (
                    headContent.startsWith("ref:") ||
                    /^[0-9a-f]{40}$/i.test(headContent)
                );
            }
        } catch (e) {
            // ignore errors
        }
        return false;
    }

    processDirectory(absPath: string) {
        vscode.window.setStatusBarMessage(absPath, 600);
        if (existsSync(path.join(absPath, ".git", "config"))) {
            // Standard git repo with .git directory
            this.dirList.add(absPath, this.extractRepoInfo(absPath));
        } else if (this.isGitWorktree(absPath)) {
            // Git worktree (.git is a file pointing to the bare repo)
            const displayName = this.getWorktreeDisplayName(absPath);
            this.dirList.add(
                absPath,
                this.extractRepoInfo(absPath),
                displayName,
            );
        } else if (
            this.config.supportsBareRepositories &&
            this.isBareGitRepo(absPath)
        ) {
            // Bare git repository
            this.dirList.add(absPath, this.extractRepoInfo(absPath));
        } else if (
            this.config.supportsMercurial &&
            existsSync(path.join(absPath, ".hg"))
        ) {
            this.dirList.add(absPath, undefined);
        } else if (
            this.config.supportsSVN &&
            existsSync(path.join(absPath, ".svn"))
        ) {
            this.dirList.add(absPath, undefined);
        }
    }
    handleError(err: string) {
        console.log("Error walker:", err);
    }
}
