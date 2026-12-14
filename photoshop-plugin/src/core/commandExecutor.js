// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Safe Command Executor for ZAU Console.
 * Enforces Photoshop UXP API v2 modal execution (core.executeAsModal),
 * context pre-flight validation, and destructive action confirmation.
 */
'use strict';

const { getPhotoshop } = require('./psEnv.js');
const { getCurrentContext, evaluateCommandAvailability, refreshMaskStateAsync, MASK_STATE } = require('./contextDetector.js');

/**
 * Wraps an operation inside Photoshop's required core.executeAsModal().
 */
async function executeModal(commandName, fn, options = {}) {
  const ps = getPhotoshop();
  if (!ps || !ps.core || typeof ps.core.executeAsModal !== 'function') {
    throw new Error('Photoshop UXP core.executeAsModal is unavailable in this environment.');
  }

  return ps.core.executeAsModal(
    async (executionContext) => {
      return fn({
        executionContext,
        ps,
        app: ps.app,
        action: ps.action,
        core: ps.core,
      });
    },
    {
      commandName: commandName || 'ZAU Console Command',
      interactive: Boolean(options.interactive),
    }
  );
}

/**
 * Runs one or more batchPlay descriptors inside a modal scope.
 */
async function playDescriptors(commandName, descriptors, options = {}) {
  return executeModal(
    commandName,
    async ({ action }) => {
      const result = await action.batchPlay(descriptors, {
        synchronousExecution: false,
      });
      if (Array.isArray(result)) {
        const errEntry = result.find((r) => r && r._obj === 'error');
        if (errEntry) {
          const err = new Error(
            errEntry.message ||
              (typeof errEntry.result === 'number'
                ? `Photoshop command failed (code ${errEntry.result}).`
                : 'Photoshop command failed.')
          );
          if (typeof errEntry.result === 'number') {
            err.code = errEntry.result;
          }
          throw err;
        }
      }
      return result;
    },
    options
  );
}

/**
 * Selects a Photoshop tool by its Action Manager class name.
 */
async function selectTool(toolClass, displayName) {
  return playDescriptors(`Select ${displayName}`, [
    {
      _obj: 'select',
      _target: [{ _ref: toolClass }],
      _options: { dialogOptions: 'dontDisplay' },
    },
  ]);
}

/**
 * Triggers a Photoshop menu item via batchPlay menuItemType enum.
 */
async function playMenuItem(menuItemValue, displayName, options = {}) {
  return playDescriptors(
    displayName,
    [
      {
        _obj: 'select',
        _target: [
          {
            _ref: 'menuItemClass',
            _enum: 'menuItemType',
            _value: menuItemValue,
          },
        ],
        _options: { dialogOptions: options.dialogOptions || 'dontDisplay' },
      },
    ],
    { interactive: Boolean(options.interactive) }
  );
}

/**
 * Runs a Photoshop menu command by numeric commandID via core.performMenuCommand.
 */
async function performMenuCommand(commandID, displayName) {
  return executeModal(
    displayName,
    async ({ core }) => {
      if (typeof core.getMenuCommandState === 'function') {
        const enabled = await core.getMenuCommandState({ commandID });
        if (!enabled) {
          throw new Error(`"${displayName}" is currently unavailable in Photoshop.`);
        }
      }
      const res = await core.performMenuCommand({ commandID });
      if (res === false || (res && res.available === false)) {
        throw new Error(`"${displayName}" is currently unavailable in Photoshop.`);
      }
      return res;
    },
    { interactive: true }
  );
}

/**
 * Dynamically resolves a Photoshop menu item's commandID from live menuBarInfo
 * and executes it via core.performMenuCommand (safe for plugin-registered filters).
 */
async function performMenuByTitle(titleSubstring, displayName) {
  return executeModal(
    displayName,
    async ({ action, core }) => {
      const res = await action.batchPlay(
        [
          {
            _obj: 'get',
            _target: [
              { _property: 'menuBarInfo' },
              { _ref: 'application', _enum: 'ordinal', _value: 'targetEnum' },
            ],
          },
        ],
        { synchronousExecution: false }
      );
      const mb = res && res[0] && res[0].menuBarInfo;
      const needle = String(titleSubstring || '').toLowerCase();
      let matchedId = null;

      function walk(node) {
        if (!node || matchedId !== null) return;
        const list = node.submenu;
        if (!Array.isArray(list)) return;
        for (const item of list) {
          const clean = String(item.title || '').replace(/&/g, '').toLowerCase();
          if (clean.includes(needle) && typeof item.command === 'number' && item.command !== 0) {
            matchedId = item.command;
            return;
          }
          walk(item);
        }
      }
      walk(mb);

      if (matchedId === null) {
        throw new Error(`Menu command "${displayName}" was not found in this Photoshop version.`);
      }
      const runRes = await core.performMenuCommand({ commandID: matchedId });
      if (runRes === false || (runRes && runRes.available === false)) {
        throw new Error(`"${displayName}" is currently unavailable in Photoshop.`);
      }
      return runRes;
    },
    { interactive: true }
  );
}

/**
 * Opens a native interactive Photoshop filter dialog via batchPlay.
 */
async function runFilterDialog(filterObj, displayName, defaultParams = {}) {
  return playDescriptors(
    displayName,
    [
      {
        _obj: filterObj,
        ...defaultParams,
        _options: { dialogOptions: 'display' },
      },
    ],
    { interactive: true }
  );
}

/**
 * Creates a non-destructive Photoshop Adjustment Layer via batchPlay.
 */
async function createAdjustmentLayer(adjustmentTypeObj, displayName, extraTypeProps = {}) {
  return playDescriptors(displayName, [
    {
      _obj: 'make',
      _target: [{ _ref: 'adjustmentLayer' }],
      using: {
        _obj: 'adjustmentLayer',
        type: {
          _obj: adjustmentTypeObj,
          ...extraTypeProps,
        },
      },
      _options: { dialogOptions: 'dontDisplay' },
    },
  ]);
}

class CommandExecutor {
  constructor(options = {}) {
    this.getSettings = options.getSettings || (() => ({ confirmDestructiveActions: true }));
    this.confirmDestructive = options.confirmDestructive || null;
    this.requestInput = options.requestInput || null;
    this.onExecuted = options.onExecuted || null;
    this._inFlight = false;
  }

  async execute(command, overrides = {}) {
    let context = overrides.context || getCurrentContext();
    if (
      !overrides.context &&
      command &&
      command.requiresLayerMask &&
      context.hasDocument &&
      context.hasActiveLayer
    ) {
      await refreshMaskStateAsync();
      context = getCurrentContext();
    }
    const check = evaluateCommandAvailability(command, context);

    if (!check.allowed) {
      return {
        ok: false,
        blocked: true,
        commandId: command ? command.id : null,
        error: check.reason,
        suggestion: check.suggestion || null,
      };
    }

    if (this._inFlight) {
      return {
        ok: false,
        busy: true,
        commandId: command ? command.id : null,
        error: 'Another command is currently running in Photoshop.',
      };
    }

    const isValidDocId = (val) => typeof val === 'number' && Number.isInteger(val) && val > 0;
    const rawContextDocId = context ? context.documentId : null;
    if (
      command.requiresDocument &&
      rawContextDocId !== null &&
      rawContextDocId !== undefined &&
      !isValidDocId(rawContextDocId)
    ) {
      return {
        ok: false,
        commandId: command.id,
        error: 'Unable to verify active document identity (invalid document ID).',
      };
    }
    const intendedDocumentId = isValidDocId(rawContextDocId) ? rawContextDocId : null;

    this._inFlight = true;
    try {
      let promptedUser = false;
      let inputValue = overrides.inputValue;
      if (command.requiresInput && inputValue === undefined && typeof this.requestInput === 'function') {
        promptedUser = true;
        inputValue = await this.requestInput(command, context);
        if (inputValue === null || inputValue === undefined) {
          return {
            ok: false,
            cancelled: true,
            commandId: command.id,
            message: 'Cancelled by user.',
          };
        }
      }

      const settings = this.getSettings() || {};
      const shouldConfirm = Boolean(
        command.destructive &&
        settings.confirmDestructiveActions !== false &&
        !overrides.skipConfirmation
      );

      if (shouldConfirm && typeof this.confirmDestructive === 'function') {
        promptedUser = true;
        const confirmed = await this.confirmDestructive(command, context);
        if (!confirmed) {
          return {
            ok: false,
            cancelled: true,
            commandId: command.id,
            message: 'Cancelled by user.',
          };
        }
      }

      const ps = getPhotoshop();
      let executionContext = context;
      if (command.requiresDocument && ps && ps.app) {
        const activeDoc = ps.app.activeDocument;
        if (!activeDoc) {
          return {
            ok: false,
            commandId: command.id,
            error: 'Target document was closed before execution.',
          };
        }
        if (
          intendedDocumentId !== null &&
          typeof activeDoc.id === 'number' &&
          activeDoc.id !== intendedDocumentId
        ) {
          return {
            ok: false,
            commandId: command.id,
            error: `Active document changed before execution (expected document ID ${intendedDocumentId}, found ${activeDoc.id}).`,
          };
        }
        if (promptedUser && !overrides.context) {
          executionContext = getCurrentContext();
          const recheck = evaluateCommandAvailability(command, executionContext);
          if (!recheck.allowed) {
            return {
              ok: false,
              blocked: true,
              commandId: command.id,
              error: recheck.reason,
              suggestion: recheck.suggestion || null,
            };
          }
        }
      }

      try {
        const result = await command.handler({
          context: executionContext,
          inputValue,
          executeModal,
          playDescriptors,
          selectTool,
          playMenuItem,
          performMenuCommand,
          performMenuByTitle,
          runFilterDialog,
          createAdjustmentLayer,
          ps,
        });

        if (typeof this.onExecuted === 'function') {
          try {
            await this.onExecuted(command, executionContext);
          } catch (hookErr) {
            console.warn(
              '[Quiet Trigger] Post-execution hook warning:',
              hookErr && hookErr.message ? hookErr.message : hookErr
            );
          }
        }

        return {
          ok: true,
          commandId: command.id,
          commandName: command.name,
          result,
        };
      } catch (err) {
        const message = err && err.message ? err.message : String(err);
        const code = err && (typeof err.code === 'number' ? err.code : err.number);
        // User pressing Cancel inside a native Photoshop filter dialog returns -128 (or localized cancel text)
        if (
          code === -128 ||
          message.toLowerCase().includes('cancel') ||
          message.includes('user cancelled')
        ) {
          return {
            ok: false,
            cancelled: true,
            commandId: command.id,
            message: 'Dialog cancelled.',
          };
        }
        return {
          ok: false,
          commandId: command.id,
          error: message,
        };
      }
    } finally {
      this._inFlight = false;
    }
  }
}

module.exports = {
  CommandExecutor,
  executeModal,
  playDescriptors,
  selectTool,
  playMenuItem,
  performMenuCommand,
  performMenuByTitle,
  runFilterDialog,
  createAdjustmentLayer,
};
