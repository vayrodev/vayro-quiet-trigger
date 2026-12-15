// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Category B: Filters & Effects
 * Opens native Photoshop interactive filter dialogs via batchPlay (dialogOptions: "display")
 * wrapped in core.executeAsModal({ interactive: true }).
 */
'use strict';

const { resolveAndValidateLiveTarget, withSingleHistory } = require('../core/targetOperations.js');

function makeFilterCommand({
  id,
  name,
  subcategory,
  filterObj,
  defaultParams,
  description,
  keywords,
  aliases,
  menuItemValue,
  commandID,
  menuTitle,
}) {
  return {
    id,
    name,
    category: 'Filters',
    subcategory,
    description,
    keywords,
    aliases: aliases || [],
    requiresDocument: true,
    requiresLayer: true,
    requiresUnlockedLayer: true,
    requiresPixelOrSmartObject: true,
    unsupportedColorModes: ['bitmap', 'indexed'],
    destructive: false,
    nonDestructiveTip: 'Convert the layer to a Smart Object first to apply as an editable Smart Filter.',
    handler: async ({ runFilterDialog, playMenuItem, performMenuCommand, performMenuByTitle }) => {
      if (commandID) {
        return performMenuCommand(commandID, name);
      }
      if (filterObj) {
        try {
          return await runFilterDialog(filterObj, name, defaultParams || {});
        } catch (err) {
          const isCancel = err && (err.code === -128 || err.number === -128 || /cancel/i.test(err.message || ''));
          if (isCancel || !menuTitle) throw err;
          return performMenuByTitle(menuTitle, name);
        }
      }
      if (menuTitle) {
        return performMenuByTitle(menuTitle, name);
      }
      if (menuItemValue) {
        return playMenuItem(menuItemValue, name, { dialogOptions: 'display', interactive: true });
      }
      return runFilterDialog(filterObj, name, defaultParams || {});
    },
  };
}

const filterCommands = [
  {
    ...makeFilterCommand({
      id: 'filter.gaussianBlur',
      name: 'Gaussian Blur',
      subcategory: 'BLUR',
      filterObj: 'gaussianBlur',
      defaultParams: { radius: { _unit: 'pixelsUnit', _value: 4 } },
      description: 'Apply smooth Gaussian Blur to the active layer (or type "blur 2.5" for instant px blur).',
      keywords: ['blur', 'gaussian', 'soften', 'smooth', 'defocus'],
      aliases: ['gblur', 'blur filter', 'بلور', 'تاری', 'محو گوسی'],
    }),
    handler: async ({ executeModal, runFilterDialog, typedArgs, target }) => {
      // Preserve existing interactive dialog when invoked without typed argument
      if (!typedArgs || typeof typedArgs.value !== 'number') {
        return runFilterDialog('gaussianBlur', 'Gaussian Blur', {
          radius: { _unit: 'pixelsUnit', _value: 4 },
        });
      }
      const radius = typedArgs.value;
      if (!Number.isFinite(radius) || radius < 0.1 || radius > 250) {
        throw new Error('Gaussian Blur radius must be between 0.1 and 250 px.');
      }
      return executeModal(`Gaussian Blur (${radius}px)`, async ({ app, action, executionContext }) => {
        const check = resolveAndValidateLiveTarget(app, target, {
          requiresLayer: true,
          requiresUnlockedLayer: true,
          allowedLayerKinds: ['pixel', 'smartObject'],
          unsupportedColorModes: ['bitmap', 'indexed'],
        });
        if (!check.ok) {
          const err = new Error(check.error);
          err.code = check.code;
          err.stale = Boolean(check.stale);
          throw err;
        }
        return withSingleHistory(executionContext, check.doc.id, `Gaussian Blur (${radius}px)`, async () => {
          const priorActiveIds = Array.isArray(check.doc.activeLayers)
            ? check.doc.activeLayers.map((l) => l && l.id).filter((id) => typeof id === 'number')
            : [];
          const needsTempSelect = Boolean(
            target &&
            typeof target.layerId === 'number' &&
            (priorActiveIds.length !== 1 || priorActiveIds[0] !== check.layer.id)
          );

          try {
            if (typeof check.layer.applyGaussianBlur === 'function') {
              await check.layer.applyGaussianBlur(radius);
            } else if (action && typeof action.batchPlay === 'function') {
              if (needsTempSelect) {
                await action.batchPlay(
                  [
                    {
                      _obj: 'select',
                      _target: [{ _ref: 'layer', _id: check.layer.id }],
                      makeVisible: false, // Keep hidden layers hidden
                      _options: { dialogOptions: 'dontDisplay' },
                    },
                  ],
                  { synchronousExecution: false }
                );
              }
              const res = await action.batchPlay(
                [
                  {
                    _obj: 'gaussianBlur',
                    radius: { _unit: 'pixelsUnit', _value: radius },
                    _options: { dialogOptions: 'dontDisplay' },
                  },
                ],
                { synchronousExecution: false }
              );
              if (Array.isArray(res)) {
                const errEntry = res.find((r) => r && r._obj === 'error');
                if (errEntry) {
                  const err = new Error(errEntry.message || 'Gaussian Blur failed in Photoshop.');
                  if (typeof errEntry.result === 'number') err.code = errEntry.result;
                  throw err;
                }
              }
            } else {
              throw new Error('Gaussian Blur API is unavailable in this Photoshop version.');
            }
          } finally {
            if (needsTempSelect && priorActiveIds.length > 0 && action && typeof action.batchPlay === 'function') {
              try {
                await action.batchPlay(
                  [
                    {
                      _obj: 'select',
                      _target: priorActiveIds.map((id) => ({ _ref: 'layer', _id: id })),
                      makeVisible: false,
                      _options: { dialogOptions: 'dontDisplay' },
                    },
                  ],
                  { synchronousExecution: false }
                );
              } catch (_) {
                // Best-effort restore of prior layer selection
              }
            }
          }

          return {
            layerId: check.layer.id,
            layerName: check.layer.name,
            value: radius,
            unit: 'px',
          };
        });
      });
    },
  },
  makeFilterCommand({
    id: 'filter.motionBlur',
    name: 'Motion Blur',
    subcategory: 'BLUR',
    filterObj: 'motionBlur',
    defaultParams: {
      angle: 0,
      distance: { _unit: 'pixelsUnit', _value: 15 },
    },
    description: 'Apply directional motion blur along a chosen angle.',
    keywords: ['blur', 'motion', 'directional', 'speed', 'streak'],
    aliases: ['mblur', 'موشن بلور', 'محو حرکتی'],
  }),
  makeFilterCommand({
    id: 'filter.lensBlur',
    name: 'Lens Blur',
    subcategory: 'BLUR',
    filterObj: 'lensBlur',
    description: 'Simulate realistic camera bokeh and depth-of-field blur.',
    keywords: ['blur', 'lens', 'bokeh', 'dof', 'depth', 'camera'],
    aliases: ['bokeh blur', 'لنز بلور', 'بوکه'],
  }),
  makeFilterCommand({
    id: 'filter.surfaceBlur',
    name: 'Surface Blur',
    subcategory: 'BLUR',
    filterObj: 'surfaceBlur',
    defaultParams: {
      radius: { _unit: 'pixelsUnit', _value: 5 },
      threshold: 15,
    },
    description: 'Smooth surfaces and skin while preserving sharp edges.',
    keywords: ['blur', 'surface', 'smooth', 'skin', 'edge', 'denoise'],
    aliases: ['sblur', 'محو سطح'],
  }),
  makeFilterCommand({
    id: 'filter.blurGalleryField',
    name: 'Blur Gallery — Field Blur',
    subcategory: 'BLUR',
    filterObj: 'blurbTransform',
    commandID: 2225,
    description: 'Open Blur Gallery (Field Blur) for multi-point depth blur.',
    keywords: ['blur', 'gallery', 'field', 'tilt', 'iris', 'depth'],
    aliases: ['blur gallery', 'گالری بلور'],
  }),
  makeFilterCommand({
    id: 'filter.smartSharpen',
    name: 'Smart Sharpen',
    subcategory: 'SHARPEN',
    filterObj: 'smartSharpen',
    defaultParams: {
      amount: { _unit: 'percentUnit', _value: 100 },
      radius: { _unit: 'pixelsUnit', _value: 1.5 },
    },
    description: 'Sharpen details with adaptive halo and noise control.',
    keywords: ['sharp', 'sharpen', 'smart', 'detail', 'crisp', 'focus'],
    aliases: ['sharpen', 'شارپ هوشمند', 'وضوح'],
  }),
  makeFilterCommand({
    id: 'filter.unsharpMask',
    name: 'Unsharp Mask',
    subcategory: 'SHARPEN',
    filterObj: 'unsharpMask',
    defaultParams: {
      amount: { _unit: 'percentUnit', _value: 100 },
      radius: { _unit: 'pixelsUnit', _value: 1.5 },
      threshold: 0,
    },
    description: 'Classic edge-contrast sharpening with Amount, Radius, and Threshold.',
    keywords: ['sharp', 'sharpen', 'unsharp', 'mask', 'usm', 'crisp'],
    aliases: ['usm', 'آنشارپ مسک'],
  }),
  makeFilterCommand({
    id: 'filter.highPass',
    name: 'High Pass',
    subcategory: 'OTHER',
    filterObj: 'highPass',
    defaultParams: { radius: { _unit: 'pixelsUnit', _value: 3 } },
    description: 'Isolate high-frequency edge detail (ideal for Overlay sharpening).',
    keywords: ['high', 'pass', 'sharp', 'sharpen', 'frequency', 'detail', 'edge'],
    aliases: ['hp', 'های پس'],
  }),
  makeFilterCommand({
    id: 'filter.addNoise',
    name: 'Add Noise',
    subcategory: 'NOISE',
    filterObj: 'addNoise',
    defaultParams: {
      amount: { _unit: 'percentUnit', _value: 5 },
      distribution: { _enum: 'distribution', _value: 'gaussianDistribution' },
      monochromatic: true,
    },
    description: 'Add film-like grain or uniform/Gaussian noise.',
    keywords: ['noise', 'grain', 'film', 'texture', 'add'],
    aliases: ['grain', 'نویز', 'گرین'],
  }),
  makeFilterCommand({
    id: 'filter.reduceNoise',
    name: 'Reduce Noise',
    subcategory: 'NOISE',
    filterObj: 'denoise',
    menuTitle: 'Reduce Noise...',
    description: 'Reduce luminance and color noise while preserving edges.',
    keywords: ['noise', 'reduce', 'denoise', 'clean', 'smooth'],
    aliases: ['denoise', 'کاهش نویز'],
  }),
  makeFilterCommand({
    id: 'filter.median',
    name: 'Median',
    subcategory: 'NOISE',
    filterObj: 'median',
    defaultParams: { radius: { _unit: 'pixelsUnit', _value: 2 } },
    description: 'Blend pixel brightness within a radius to remove dust and speckles.',
    keywords: ['median', 'noise', 'dust', 'smooth', 'clean'],
    aliases: ['مدین'],
  }),
  makeFilterCommand({
    id: 'filter.liquify',
    name: 'Liquify',
    subcategory: 'DISTORT',
    filterObj: 'liquify',
    description: 'Push, pull, bloat, pucker, and warp pixels interactively.',
    keywords: ['liquify', 'warp', 'push', 'face', 'reshape', 'distort'],
    aliases: ['لیکویفای', 'تغییر فرم'],
  }),
  makeFilterCommand({
    id: 'filter.cameraRaw',
    name: 'Camera Raw Filter',
    subcategory: 'COLOR',
    filterObj: 'Adobe Camera Raw Filter',
    description: 'Open Adobe Camera Raw for non-destructive tone, color, and lens grading.',
    keywords: ['camera', 'raw', 'acr', 'grade', 'color', 'tone', 'lightroom'],
    aliases: ['acr', 'raw filter', 'کمرا را'],
  }),
  makeFilterCommand({
    id: 'filter.distortRipple',
    name: 'Distort — Ripple',
    subcategory: 'DISTORT',
    filterObj: 'ripple',
    defaultParams: { amount: 100 },
    description: 'Create an undulating water-ripple distortion pattern.',
    keywords: ['distort', 'ripple', 'wave', 'water', 'warp'],
    aliases: ['distort filters', 'موج'],
  }),
  makeFilterCommand({
    id: 'filter.distortTwirl',
    name: 'Distort — Twirl',
    subcategory: 'DISTORT',
    filterObj: 'twirl',
    defaultParams: { angle: 50 },
    description: 'Rotate pixels more sharply in the center than at the edges.',
    keywords: ['distort', 'twirl', 'swirl', 'spiral', 'warp'],
    aliases: ['swirl', 'چرخش'],
  }),
  makeFilterCommand({
    id: 'filter.stylizeEmboss',
    name: 'Stylize — Emboss',
    subcategory: 'STYLIZE',
    filterObj: 'emboss',
    defaultParams: { angle: 135, height: 3, amount: 100 },
    description: 'Make a selection appear raised or stamped with relief shading.',
    keywords: ['stylize', 'emboss', 'relief', '3d', 'bump'],
    aliases: ['stylize filters', 'برجسته'],
  }),
  makeFilterCommand({
    id: 'filter.stylizeFindEdges',
    name: 'Stylize — Find Edges',
    subcategory: 'STYLIZE',
    filterObj: 'findEdges',
    description: 'Identify high-contrast transitions and outline them like a sketch.',
    keywords: ['stylize', 'find', 'edges', 'outline', 'sketch', 'contour'],
    aliases: ['edge detect', 'یافتن لبه ها'],
  }),
];

module.exports = { filterCommands };
