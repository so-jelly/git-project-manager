/* global describe, it, before, after */

//
// Note: This example test is leveraging the Mocha test framework.
// Please refer to their documentation on https://mochajs.org/ for help.
//

// You can import and use all API from the 'vscode' module
// as well as import your extension to test it
// const vscode = require('vscode');
import ProjectLocator from "../../gitProjectLocator";
import * as path from "path";
import * as fs from "fs";
import { expect } from "chai";
import * as rimraf from "rimraf";
import Config from "../../domain/config";

const noGitFolder = path.join(__dirname, "/noGit");
const gitProjFolder = path.join(__dirname, "/projects");
const bothFolders = [noGitFolder, gitProjFolder];
const config = new Config();

const projectLocator = new ProjectLocator(config);

// Defines a Mocha test suite to group tests of similar kind together

suite("gitProjectLocator Tests", function () {
    suite("#Available functions", function () {
        // Defines a Mocha unit test
        test("Should export locateGitProjects function", function (done) {
            expect(typeof projectLocator.locateGitProjects).to.be.equals(
                "function",
            );
            done();
        });
    });

    suite("#Searching without repos", function () {
        test("Shouldn't find any repositories", function (done) {
            this.timeout(30000);
            projectLocator.locateGitProjects([noGitFolder]).then((repoList) => {
                expect(repoList.dirList.length).to.be.equal(0);
                done();
            });
        });
    });

    suite("#Searching repos", function () {
        const paths = [
            path.join(gitProjFolder, "project1/.git"),
            path.join(gitProjFolder, "project2/.git"),
            path.join(gitProjFolder, "project3/.hg"),
            path.join(gitProjFolder, "project4/.hg"),
            path.join(gitProjFolder, "project5/.svn"),
            path.join(gitProjFolder, "project6/.svn"),
            path.join(gitProjFolder, "project7/.svn"),
        ];

        suiteSetup(() => {
            paths.forEach((dir) => {
                if (!fs.existsSync(path.resolve(dir, ".."))) {
                    fs.mkdirSync(path.resolve(dir, ".."), { recursive: true });
                }

                if (!fs.existsSync(dir)) {
                    fs.mkdirSync(dir);
                }
                const configPath = path.join(dir, "config");
                if (!fs.existsSync(configPath)) {
                    fs.writeFileSync(configPath, "fake", { encoding: "utf8" });
                }
            });
        });

        suiteTeardown(() => {
            paths.forEach((dir) => rimraf.sync(path.resolve(dir, "..")));
        });

        function checkFoundCount(
            locator: ProjectLocator,
            dirs: string[],
            count: number,
            done: Function,
        ) {
            locator.locateGitProjects(dirs).then((repoList) => {
                try {
                    expect(repoList.dirList.length).to.be.equal(count);
                    done();
                } catch (e) {
                    done(e);
                }
            });
        }

        test("Should find 2 repositories", function (done) {
            this.timeout(20000);
            const newConfig = new Config();
            newConfig.maxDepthRecursion = 5;
            const locator = new ProjectLocator(newConfig);
            checkFoundCount(locator, bothFolders, 2, done);
        });

        test("Should find none", function (done) {
            this.timeout(20000);
            const newConfig = new Config();
            newConfig.maxDepthRecursion = 1;

            const locator = new ProjectLocator(newConfig);

            locator.config = newConfig;
            checkFoundCount(
                locator,
                [path.resolve(path.join(__dirname, "."))],
                0,
                done,
            );
        });

        test("Should find 4 repositories", function (done) {
            this.timeout(20000);
            const newConfig = new Config();
            newConfig.maxDepthRecursion = 5;
            newConfig.supportsMercurial = true;
            const locator = new ProjectLocator(newConfig);
            checkFoundCount(locator, bothFolders, 4, done);
        });

        test("Should find 5 repositories", function (done) {
            this.timeout(20000);
            const newConfig = new Config();
            newConfig.maxDepthRecursion = 5;
            newConfig.supportsSVN = true;
            const locator = new ProjectLocator(newConfig);
            checkFoundCount(locator, bothFolders, 5, done);
        });

        test("Should find 7 repositories", function (done) {
            this.timeout(20000);
            const newConfig = new Config();
            newConfig.maxDepthRecursion = 5;
            newConfig.supportsSVN = true;
            newConfig.supportsMercurial = true;
            const locator = new ProjectLocator(newConfig);
            checkFoundCount(locator, bothFolders, 7, done);
        });
    });

    suite("#Searching worktrees", function () {
        const worktreeDir = path.join(gitProjFolder, "sitebuilder", "master");
        const dotGitFile = path.join(worktreeDir, ".git");
        const worktreeGitDir = path.join(
            gitProjFolder,
            "sitebuilder-new-94081/.bare/worktrees/master",
        );
        const worktreeHeadFile = path.join(worktreeGitDir, "HEAD");

        suiteSetup(() => {
            if (!fs.existsSync(worktreeDir)) {
                fs.mkdirSync(worktreeDir, { recursive: true });
            }

            if (!fs.existsSync(worktreeGitDir)) {
                fs.mkdirSync(worktreeGitDir, { recursive: true });
            }

            fs.writeFileSync(dotGitFile, `gitdir: ${worktreeGitDir}`, {
                encoding: "utf8",
            });

            fs.writeFileSync(worktreeHeadFile, "ref: refs/heads/master", {
                encoding: "utf8",
            });
        });

        suiteTeardown(() => {
            rimraf.sync(path.join(gitProjFolder, "sitebuilder"));
            rimraf.sync(path.join(gitProjFolder, "sitebuilder-new-94081"));
        });

        test("Should find worktree with .git file", function (done) {
            this.timeout(20000);
            const newConfig = new Config();
            newConfig.maxDepthRecursion = 5;
            newConfig.checkRemoteOrigin = false;
            const locator = new ProjectLocator(newConfig);
            locator.locateGitProjects([gitProjFolder]).then((repoList) => {
                try {
                    const found = repoList.dirList.some(
                        (r: any) => r.directory === worktreeDir,
                    );
                    expect(found).to.be.true;
                    done();
                } catch (e) {
                    done(e);
                }
            });
        });

        test("Should use parent and branch for worktree display name", function () {
            const newConfig = new Config();
            const locator = new ProjectLocator(newConfig);
            const displayName = locator.getWorktreeDisplayName(worktreeDir);
            expect(displayName).to.be.equal("sitebuilder/master");
        });

        test("Should fallback to visible parent/worktree names on detached HEAD", function () {
            fs.writeFileSync(
                worktreeHeadFile,
                "5f1f5bc3e3f8388f4a4a9d2364f4f2c355f58f7c",
                {
                    encoding: "utf8",
                },
            );

            const newConfig = new Config();
            const locator = new ProjectLocator(newConfig);
            const displayName = locator.getWorktreeDisplayName(worktreeDir);
            expect(displayName).to.be.equal("sitebuilder/master");

            fs.writeFileSync(worktreeHeadFile, "ref: refs/heads/master", {
                encoding: "utf8",
            });
        });
    });

    suite("#Searching bare repos", function () {
        const bareDir = path.join(gitProjFolder, "bare-repo.git");
        const refsDir = path.join(bareDir, "refs");

        suiteSetup(() => {
            if (!fs.existsSync(refsDir)) {
                fs.mkdirSync(refsDir, { recursive: true });
            }
            fs.writeFileSync(
                path.join(bareDir, "HEAD"),
                "ref: refs/heads/main",
                { encoding: "utf8" },
            );
            fs.writeFileSync(
                path.join(bareDir, "config"),
                "[core]\n\tbare = true",
                { encoding: "utf8" },
            );
        });

        suiteTeardown(() => {
            rimraf.sync(bareDir);
        });

        test("Should not find bare repo when supportsBareRepositories is false", function (done) {
            this.timeout(20000);
            const newConfig = new Config();
            newConfig.maxDepthRecursion = 5;
            newConfig.supportsBareRepositories = false;
            newConfig.checkRemoteOrigin = false;
            const locator = new ProjectLocator(newConfig);
            locator.locateGitProjects([gitProjFolder]).then((repoList) => {
                try {
                    const found = repoList.dirList.some(
                        (r: any) => r.directory === bareDir,
                    );
                    expect(found).to.be.false;
                    done();
                } catch (e) {
                    done(e);
                }
            });
        });

        test("Should find bare repo when supportsBareRepositories is true", function (done) {
            this.timeout(20000);
            const newConfig = new Config();
            newConfig.maxDepthRecursion = 5;
            newConfig.supportsBareRepositories = true;
            newConfig.checkRemoteOrigin = false;
            const locator = new ProjectLocator(newConfig);
            locator.locateGitProjects([gitProjFolder]).then((repoList) => {
                try {
                    const found = repoList.dirList.some(
                        (r: any) => r.directory === bareDir,
                    );
                    expect(found).to.be.true;
                    done();
                } catch (e) {
                    done(e);
                }
            });
        });
    });

    suite("MaxDepthReached", () => {
        test("show return correct depth", () => {
            expect(projectLocator.isMaxDeptReached(10, 1)).to.be.true;
        });
    });
});
