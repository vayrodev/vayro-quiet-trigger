// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Phase 08: User-Loaded Photoshop Actions (.atn) Discovery & Safe Modal Execution.
 * Reads official Photoshop UXP API v2 `app.actionTree` (ActionSet -> Action)
 * and executes each action safely inside `core.executeAsModal()`.
 */
'use strict';

const { getPhotoshop } = require('../core/psEnv.js');

function slugifyActionPart(str, fallback = 'item') {
  const s = String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return s || fallback;
}

/**
 * Discovers user-loaded Photoshop Actions from `app.actionTree`.
 * Never throws if Photoshop or actionTree is unavailable.
 */
function discoverUserActionCommands(psAppOverride = null) {
  let app = psAppOverride;
  if (!app) {
    const ps = getPhotoshop();
    app = ps && ps.app ? ps.app : null;
  }
  if (!app) return [];

  let tree;
  try {
    tree = app.actionTree;
  } catch (_) {
    return [];
  }
  if (!tree || typeof tree.length !== 'number') return [];

  const commands = [];
  const usedIds = new Set();

  for (let si = 0; si < tree.length; si++) {
    const actionSet = tree[si];
    if (!actionSet || typeof actionSet.name !== 'string') continue;
    const setName = actionSet.name.trim();
    if (!setName) continue;

    let actions;
    try {
      actions = actionSet.actions;
    } catch (_) {
      continue;
    }
    if (!actions || typeof actions.length !== 'number') continue;

    const setSlug = slugifyActionPart(setName, `set_${si + 1}`);

    for (let ai = 0; ai < actions.length; ai++) {
      const act = actions[ai];
      if (!act || typeof act.name !== 'string') continue;
      const actName = act.name.trim();
      if (!actName) continue;

      const actSlug = slugifyActionPart(actName, `act_${ai + 1}`);
      let id = `action.${setSlug}.${actSlug}`;
      let suffix = 2;
      while (usedIds.has(id)) {
        id = `action.${setSlug}.${actSlug}_${suffix++}`;
      }
      usedIds.add(id);

      const capturedSetName = setName;
      const capturedActName = actName;
      const capturedActId = typeof act.id === 'number' ? act.id : null;

      commands.push({
        id,
        name: capturedActName,
        category: 'Actions',
        subcategory: capturedSetName.toUpperCase(),
        description: `Play Photoshop Action "${capturedActName}" from set "${capturedSetName}".`,
        keywords: ['action', 'atn', 'macro', capturedSetName.toLowerCase(), capturedActName.toLowerCase()],
        aliases: ['اکشن', capturedSetName],
        requiresDocument: false,
        requiresLayer: false,
        destructive: false,
        isUserAction: true,
        actionSetName: capturedSetName,
        actionName: capturedActName,
        handler: async ({ executeModal }) =>
          executeModal(`Action: ${capturedActName}`, async ({ app: liveApp }) => {
            const liveTree = liveApp && liveApp.actionTree;
            if (!liveTree || typeof liveTree.length !== 'number') {
              throw new Error('Photoshop Actions panel is unavailable.');
            }
            let targetAction = null;
            const nameMatches = [];
            for (let i = 0; i < liveTree.length; i++) {
              const s = liveTree[i];
              if (!s || s.name !== capturedSetName || !s.actions) continue;
              for (let j = 0; j < s.actions.length; j++) {
                const candidate = s.actions[j];
                if (!candidate) continue;
                if (capturedActId !== null && candidate.id === capturedActId) {
                  targetAction = candidate;
                  break;
                }
                if (candidate.name === capturedActName) {
                  nameMatches.push(candidate);
                }
              }
              if (targetAction) break;
            }
            if (!targetAction) {
              if (nameMatches.length === 1) {
                targetAction = nameMatches[0];
              } else if (nameMatches.length > 1) {
                throw new Error(
                  `Multiple Photoshop Actions named "${capturedActName}" exist in set "${capturedSetName}". Refresh Actions and choose the exact entry.`
                );
              }
            }
            if (!targetAction || typeof targetAction.play !== 'function') {
              throw new Error(`Photoshop Action "${capturedActName}" in set "${capturedSetName}" was not found. Refresh Actions if it was renamed or removed.`);
            }
            return targetAction.play();
          }),
      });
    }
  }

  return commands;
}

module.exports = {
  discoverUserActionCommands,
  slugifyActionPart,
};
