/* global describe, it, beforeEach, afterEach */

import { expect } from "chai";
import { createSandbox, SinonSandbox } from "sinon";
import * as vscode from "vscode";

import ProjectManager from "../../gitProjectManager";
import Config from "../../domain/config";
import StateMock from "./stateMock";
import ProjectQuickPick from "../../domain/ProjectQuickPick";
const projectManager = new ProjectManager(new Config(), new StateMock());

suite("gitProjectManager", function () {
    var sandbox: SinonSandbox;
    setup(function () {
        // create sandbox environment for mocking about
        sandbox = createSandbox();
    });

    teardown(function () {
        // restore the environment as it was before
        sandbox.restore();
    });

    suite("#Available functions", function () {
        test("Should export showProjectList function", function (done) {
            expect(typeof projectManager.showProjectList).to.be.equals(
                "function",
            );
            done();
        });

        test("Should export openProject function", function (done) {
            expect(typeof projectManager.openProject).to.be.equals("function");
            done();
        });

        test("Should export getProjectsList function", function (done) {
            expect(typeof projectManager.getProjectsList).to.be.equals(
                "function",
            );
            done();
        });

        test("Should export refreshSpecificFolder function", function (done) {
            expect(typeof projectManager.refreshSpecificFolder).to.be.equals(
                "function",
            );
            done();
        });

        test("Should export refreshList function", function (done) {
            expect(typeof projectManager.refreshList).to.be.equals("function");
            done();
        });
    });

    test("should call open project without new windows if vscode has no open folder", () => {
        sandbox
            .stub(vscode.workspace, "workspaceFolders")
            .callsFake(() => undefined);
        let mockCommand = sandbox.stub(vscode.commands, "executeCommand");
        projectManager.openProject("test", true);
        mockCommand.getCall(0).calledWith("vscode.openFolder", "test", false);
    });

    test("should call open project with new windows if vscode has an open folder", () => {
        sandbox.stub(vscode.workspace, "workspaceFolders").callsFake(() => "a");
        let mockCommand = sandbox.stub(vscode.commands, "executeCommand");
        projectManager.openProject("test", true);
        mockCommand.getCall(0).calledWith("vscode.openFolder", "test", true);
    });

    test("should persist quick pick label in recent list", () => {
        sandbox
            .stub(vscode.workspace, "workspaceFolders")
            .callsFake(() => undefined);
        sandbox.stub(vscode.commands, "executeCommand");

        const manager = new ProjectManager(new Config(), new StateMock());
        const item = new ProjectQuickPick();
        item.label = "sitebuilder/master";
        item.directory = "/tmp/sitebuilder";

        manager.openProject(item, false);

        expect(manager.recentList.list[0].repository).to.be.equals(
            "sitebuilder/master",
        );
    });

    test("should show stored recent label in openRecentProjects", async () => {
        const manager = new ProjectManager(new Config(), new StateMock());
        manager.recentList.addProject("/tmp/sitebuilder", "sitebuilder/master");

        const showQuickPickStub = sandbox
            .stub(vscode.window, "showQuickPick")
            .callsFake((items: any) => {
                expect(items[0].label).to.be.equals("sitebuilder/master");
                return Promise.resolve(undefined);
            });

        manager.openRecentProjects();
        expect(showQuickPickStub.calledOnce).to.be.true;
    });
});
