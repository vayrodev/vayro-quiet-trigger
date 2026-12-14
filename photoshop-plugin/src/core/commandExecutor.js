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
const { getTypedCommandById } = require('../commands/typedCommandSchema.js');
const { selectLayerById, activateDocumentById } = require('./targetOperations.js');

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
    this._inFlightOperationId = null;
    this._lastSuccessful = null; // Session-local only; never persists target IDs
    this._seenOperationIds = new Map(); // Bounded TTL dedup for RC4-REV-DEF-01
    this._opIdTtlMs = typeof options.operationIdTtlMs === 'number' && options.operationIdTtlMs > 0 ? options.operationIdTtlMs : 60000;
    this._opIdMaxSize = typeof options.operationIdMaxSize === 'number' && options.operationIdMaxSize > 0 ? options.operationIdMaxSize : 200;
    this._nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => Date.now();
  }

  _checkAndRecordOperationId(operationId) {
    if (typeof operationId !== 'string' || !operationId.trim()) return { duplicate: false };
    const key = operationId.trim();
    const now = this._nowFn();
    for (const [id, ts] of this._seenOperationIds.entries()) {
      if (now - ts >= this._opIdTtlMs) this._seenOperationIds.delete(id);
    }
    if (this._inFlightOperationId === key || this._seenOperationIds.has(key)) {
      return { duplicate: true, operationId: key };
    }
    if (this._seenOperationIds.size >= this._opIdMaxSize) {
      const oldest = this._seenOperationIds.keys().next().value;
      this._seenOperationIds.delete(oldest);
    }
    this._seenOperationIds.set(key, now);
    return { duplicate: false, operationId: key };
  }

  getLastSuccessfulExecution() {
    if (!this._lastSuccessful) return null;
    return {
      ...this._lastSuccessful,
      typedArgs: this._lastSuccessful.typedArgs ? { ...this._lastSuccessful.typedArgs } : null,
    };
  }

  clearLastSuccessfulExecution() {
    this._lastSuccessful = null;
  }

  _isRepeatableCommand(command, typedArgs) {
    if (!command || command.destructive || command.isUserAction) return false;
    if (command.category === 'Export') return false;
    const spec = getTypedCommandById(command.id);
    if (spec) {
      if (!spec.repeatable) return false;
      // Typed commands that require an argument must have valid typedArgs to repeat
      if (!spec.dialogFallbackWhenNoArg && (!typedArgs || typedArgs.value === undefined)) return false;
      return true;
    }
    if (command.requiresInput) return false;
    return true;
  }

  async repeatLastCommand(registry, overrides = {}) {
    if (!this._lastSuccessful) {
      return {
        ok: false,
        error: 'No repeatable command has been executed in this session yet.',
        errorFa: 'هنوز دستور قابل تکراری در این نشست اجرا نشده است.',
      };
    }
    const cmd = registry && typeof registry.getById === 'function'
      ? registry.getById(this._lastSuccessful.commandId)
      : null;
    if (!cmd) {
      return {
        ok: false,
        error: `Previous command "${this._lastSuccessful.commandId}" is no longer available.`,
      };
    }
    // Always resolve NEW active target; NEVER replay previous documentId or layerId!
    return this.execute(cmd, {
      ...overrides,
      typedArgs: this._lastSuccessful.typedArgs ? { ...this._lastSuccessful.typedArgs } : undefined,
      target: null,
    });
  }

  async selectLayer(documentId, layerId) {
    if (this._inFlight) {
      return { ok: false, busy: true, error: 'Another command is currently running in Photoshop.' };
    }
    this._inFlight = true;
    try {
      const result = await selectLayerById(executeModal, documentId, layerId);
      return { ok: true, result };
    } catch (err) {
      return {
        ok: false,
        stale: Boolean(err && err.stale),
        code: err && err.code ? err.code : null,
        error: err && err.message ? err.message : String(err),
      };
    } finally {
      this._inFlight = false;
      this._inFlightOperationId = null;
    }
  }

  async activateDocument(documentId) {
    if (this._inFlight) {
      return { ok: false, busy: true, error: 'Another command is currently running in Photoshop.' };
    }
    this._inFlight = true;
    try {
      const result = await activateDocumentById(executeModal, documentId);
      return { ok: true, result };
    } catch (err) {
      return {
        ok: false,
        stale: Boolean(err && err.stale),
        code: err && err.code ? err.code : null,
        error: err && err.message ? err.message : String(err),
      };
    } finally {
      this._inFlight = false;
      this._inFlightOperationId = null;
    }
  }

  async execute(command, overrides = {}) {
    const typedArgs = overrides.typedArgs || null;
    const explicitTarget = overrides.target || null;
    const hasExplicitLayerTarget = Boolean(
      explicitTarget && typeof explicitTarget.layerId === 'number' && explicitTarget.layerId > 0
    );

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

    // When targeting an explicit layer by ID, defer layer-specific checks (locked/kind)
    // to inside executeAsModal on the resolved target layer rather than rejecting based
    // on a different currently-active layer. Still check document & command validity!
    const preflightContext = hasExplicitLayerTarget
      ? {
          ...context,
          hasActiveLayer: true,
          isLocked: false,
          isPixelLayer: true,
          isSmartObject: true,
          selectedLayerCount: 1,
        }
      : context;

    const check = evaluateCommandAvailability(command, preflightContext);

    if (!check.allowed) {
      return {
        ok: false,
        blocked: true,
        commandId: command ? command.id : null,
        error: check.reason,
        suggestion: check.suggestion || null,
      };
    }

    const normalizedOpId = typeof overrides.operationId === 'string' && overrides.operationId.trim()
      ? overrides.operationId.trim()
      : null;

    if (normalizedOpId && this._inFlight && this._inFlightOperationId === normalizedOpId) {
      return {
        ok: false,
        duplicate: true,
        inProgress: true,
        operationId: normalizedOpId,
        commandId: command ? command.id : null,
        error: 'Duplicate operationId rejected while execution is already in progress.',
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

    const opCheck = this._checkAndRecordOperationId(normalizedOpId);
    if (opCheck.duplicate) {
      return {
        ok: false,
        duplicate: true,
        operationId: opCheck.operationId,
        commandId: command ? command.id : null,
        error: 'Duplicate operationId rejected to prevent double execution.',
      };
    }

    const isValidDocId = (val) => typeof val === 'number' && Number.isInteger(val) && val > 0;
    const rawContextDocId =
      explicitTarget && explicitTarget.documentId !== undefined && explicitTarget.documentId !== null
        ? explicitTarget.documentId
        : (context ? context.documentId : null);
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
    this._inFlightOperationId = normalizedOpId;
    try {
      let promptedUser = false;
      let inputValue = overrides.inputValue;
      const hasTypedStringArg = Boolean(typedArgs && typeof typedArgs.value === 'string');
      if (
        command.requiresInput &&
        inputValue === undefined &&
        !hasTypedStringArg &&
        typeof this.requestInput === 'function'
      ) {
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
            stale: Boolean(explicitTarget),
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
            stale: true,
            commandId: command.id,
            error: `Active document changed before execution (expected document ID ${intendedDocumentId}, found ${activeDoc.id}).`,
            errorFa: 'سند تغییر کرده است. دوباره هدف را انتخاب کن.',
          };
        }
        if (promptedUser && !overrides.context && !hasExplicitLayerTarget) {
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
          typedArgs,
          target: explicitTarget,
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

        if (this._isRepeatableCommand(command, typedArgs)) {
          this._lastSuccessful = {
            commandId: command.id,
            commandName: command.name,
            typedArgs: typedArgs ? { value: typedArgs.value, unit: typedArgs.unit || null } : null,
            executedAt: Date.now(),
          };
        }

        if (typeof this.onExecuted === 'function') {
          try {
            await this.onExecuted(command, executionContext, { typedArgs, target: explicitTarget, result });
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
          typedArgs: typedArgs ? { value: typedArgs.value, unit: typedArgs.unit || null } : null,
          result,
        };
      } catch (err) {
        const message = err && err.message ? err.message : String(err);
        const code = err && (typeof err.code === 'number' || typeof err.code === 'string' ? err.code : err.number);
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
          stale: Boolean(err && err.stale),
          code: code || null,
          commandId: command.id,
          error: message,
        };
      }
    } finally {
      this._inFlight = false;
      this._inFlightOperationId = null;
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
