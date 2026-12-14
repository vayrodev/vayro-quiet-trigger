// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Quiet Trigger v3.0.0 — Development-Only Disposable Photoshop Test Document Factory
 *
 * Safety Guarantees:
 * - EXCLUDED from production .ccx packages.
 * - NEVER reads, modifies, saves, or closes any pre-existing user document.
 * - Tracks every created document by its actual Photoshop `doc.id`.
 * - Cleans up ONLY documents created during this test run without saving.
 */
'use strict';

const { executeModal } = require('../core/commandExecutor.js');

class TestDocumentFactory {
  constructor(psProvider) {
    this._getPs = psProvider;
    this._createdDocIds = new Set();
  }

  getCreatedDocumentIds() {
    return Array.from(this._createdDocIds);
  }

  async createDisposableDocument(title, width = 960, height = 640) {
    return executeModal(`QT DevTest: Create ${title}`, async ({ app, ps }) => {
      const doc = await app.createDocument({
        width,
        height,
        resolution: 72,
        mode: (ps && ps.constants && ps.constants.NewDocumentMode && ps.constants.NewDocumentMode.RGB) || 'RGBColorMode',
        fill: (ps && ps.constants && ps.constants.DocumentFill && ps.constants.DocumentFill.WHITE) || 'white',
        name: title,
      });
      if (!doc || typeof doc.id !== 'number') {
        throw new Error(`Failed to create disposable test document "${title}".`);
      }
      this._createdDocIds.add(doc.id);
      return doc;
    });
  }

  /**
   * Creates the Phase 3 Flagship two-document fixture directly inside real Photoshop:
   * - Doc A (QT_Auto_Main_<tag>):
   *     Brand / Header / Logo (82% opacity, active)
   *     Brand / Footer / Logo (64% opacity)
   *     Brand / Header / لوگو (82% opacity)
   *     Brand / Footer / لوگو (64% opacity)
   * - Doc B (QT_Auto_Control_<tag>):
   *     Logo (91% opacity)
   */
  async createFlagshipFixture(tag = String(Date.now())) {
    const docB = await this.createDisposableDocument(`QT_Auto_Control_${tag}`, 640, 480);
    let controlLogo = null;
    await executeModal('QT DevTest: Populate Control Doc', async ({ app }) => {
      app.activeDocument = docB;
      controlLogo = await docB.createLayer({ name: 'Logo', opacity: 91 });
      if (controlLogo) controlLogo.opacity = 91;
    });

    const docA = await this.createDisposableDocument(`QT_Auto_Main_${tag}`, 960, 640);
    const refs = {
      docA,
      docB,
      controlLogo,
      headerLogo: null,
      footerLogo: null,
      headerFaLogo: null,
      footerFaLogo: null,
    };

    await executeModal('QT DevTest: Populate Flagship Main Doc', async ({ app, action }) => {
      app.activeDocument = docA;

      const makeGroupAndLayers = async (groupName, parentGroup, enOpacity, faOpacity) => {
        let grp = null;
        if (typeof docA.createLayerGroup === 'function') {
          grp = await docA.createLayerGroup({ name: groupName });
          if (parentGroup && typeof grp.move === 'function') {
            try { grp.move(parentGroup, 'placeInside'); } catch (_) {}
          }
        }
        const enLyr = await docA.createLayer({ name: 'Logo', opacity: enOpacity });
        if (enLyr) {
          enLyr.opacity = enOpacity;
          if (grp && typeof enLyr.move === 'function') {
            try { enLyr.move(grp, 'placeInside'); } catch (_) {}
          }
        }
        const faLyr = await docA.createLayer({ name: 'لوگو', opacity: faOpacity });
        if (faLyr) {
          faLyr.opacity = faOpacity;
          if (grp && typeof faLyr.move === 'function') {
            try { faLyr.move(grp, 'placeInside'); } catch (_) {}
          }
        }
        return { grp, enLyr, faLyr };
      };

      let brandGroup = null;
      if (typeof docA.createLayerGroup === 'function') {
        brandGroup = await docA.createLayerGroup({ name: 'Brand' });
      }

      const footer = await makeGroupAndLayers('Footer', brandGroup, 64, 64);
      const header = await makeGroupAndLayers('Header', brandGroup, 82, 82);

      refs.footerLogo = footer.enLyr;
      refs.footerFaLogo = footer.faLyr;
      refs.headerLogo = header.enLyr;
      refs.headerFaLogo = header.faLyr;

      // Ensure Header / Logo is active
      if (refs.headerLogo && action && typeof action.batchPlay === 'function') {
        await action.batchPlay(
          [
            {
              _obj: 'select',
              _target: [{ _ref: 'layer', _id: refs.headerLogo.id }],
              makeVisible: false,
              _options: { dialogOptions: 'dontDisplay' },
            },
          ],
          { synchronousExecution: false }
        );
      }
    });

    return refs;
  }

  /**
   * Executes one genuine Photoshop Undo step on the active document.
   */
  async undoOnce() {
    return executeModal('QT DevTest: Undo Once', async ({ action, core }) => {
      if (action && typeof action.batchPlay === 'function') {
        const res = await action.batchPlay(
          [
            {
              _obj: 'select',
              _target: [{ _ref: 'historyState', _enum: 'ordinal', _value: 'previous' }],
              _options: { dialogOptions: 'dontDisplay' },
            },
          ],
          { synchronousExecution: false }
        );
        if (Array.isArray(res) && res[0] && res[0]._obj === 'error') {
          if (core && typeof core.performMenuCommand === 'function') {
            await core.performMenuCommand({ commandID: 101 }); // Edit > Undo fallback
          }
        }
      }
    });
  }

  /**
   * Closes ONLY documents created by this TestDocumentFactory without saving.
   * Never touches any pre-existing user document.
   */
  async cleanupAll() {
    const ps = this._getPs();
    if (!ps || !ps.app || this._createdDocIds.size === 0) return { closed: 0 };

    let closed = 0;
    const idsToClose = Array.from(this._createdDocIds);
    await executeModal('QT DevTest: Cleanup Disposable Docs', async ({ app, ps: livePs }) => {
      const docs = app.documents ? Array.from(app.documents) : [];
      for (const doc of docs) {
        if (!doc || !this._createdDocIds.has(doc.id)) continue;
        try {
          if (typeof doc.closeWithoutSaving === 'function') {
            await doc.closeWithoutSaving();
          } else if (typeof doc.close === 'function') {
            const noSave = livePs && livePs.constants && livePs.constants.SaveOptions
              ? livePs.constants.SaveOptions.DONOTSAVECHANGES
              : 'no';
            await doc.close(noSave);
          }
          closed++;
          this._createdDocIds.delete(doc.id);
        } catch (_) {
          // Best-effort cleanup
        }
      }
    }).catch(() => {});

    for (const id of idsToClose) {
      if (ps.app && ps.app.documents && !Array.from(ps.app.documents).some((d) => d && d.id === id)) {
        this._createdDocIds.delete(id);
      }
    }
    return { closed, remaining: this._createdDocIds.size };
  }
}

module.exports = { TestDocumentFactory };
