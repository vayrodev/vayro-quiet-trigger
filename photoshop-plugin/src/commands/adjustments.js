// Copyright 2026 erf81
// SPDX-License-Identifier: Apache-2.0

/**
 * Category C: Adjustments
 * Creates non-destructive Adjustment Layers via batchPlay so edits remain
 * fully reversible with layer masks and standard Photoshop Undo.
 */
'use strict';

function makeAdjustmentCommand({ id, name, subcategory, adjustmentObj, extraProps, description, keywords, aliases }) {
  return {
    id,
    name,
    category: 'Adjustments',
    subcategory: subcategory || 'ADJUSTMENT LAYER',
    description,
    keywords,
    aliases: aliases || [],
    requiresDocument: true,
    requiresLayer: false,
    requiresUnlockedLayer: false,
    unsupportedColorModes: ['bitmap', 'indexed'],
    destructive: false,
    handler: async ({ createAdjustmentLayer }) =>
      createAdjustmentLayer(adjustmentObj, `Add ${name} Adjustment Layer`, extraProps || {}),
  };
}

const adjustmentCommands = [
  makeAdjustmentCommand({
    id: 'adjust.brightnessContrast',
    name: 'Brightness / Contrast',
    subcategory: 'TONE',
    adjustmentObj: 'brightnessEvent',
    extraProps: { useLegacy: false },
    description: 'Add a non-destructive Brightness/Contrast adjustment layer.',
    keywords: ['brightness', 'contrast', 'tone', 'light', 'dark', 'exposure'],
    aliases: ['bc', 'روشنایی', 'کنتراست'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.levels',
    name: 'Levels',
    subcategory: 'TONE',
    adjustmentObj: 'levels',
    extraProps: { presetKind: { _enum: 'presetKindType', _value: 'presetKindDefault' } },
    description: 'Add a Levels adjustment layer to balance shadows, midtones, and highlights.',
    keywords: ['levels', 'histogram', 'shadows', 'highlights', 'midtones', 'tone'],
    aliases: ['lvl', 'لولز', 'سطوح'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.curves',
    name: 'Curves',
    subcategory: 'TONE',
    adjustmentObj: 'curves',
    extraProps: { presetKind: { _enum: 'presetKindType', _value: 'presetKindDefault' } },
    description: 'Add a Curves adjustment layer for precise tonal and channel grading.',
    keywords: ['curves', 'tone', 'contrast', 'color', 'rgb', 'grade'],
    aliases: ['crv', 'منحنی', 'کرو'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.exposure',
    name: 'Exposure',
    subcategory: 'TONE',
    adjustmentObj: 'exposure',
    extraProps: { presetKind: { _enum: 'presetKindType', _value: 'presetKindDefault' } },
    description: 'Add an Exposure adjustment layer with Exposure, Offset, and Gamma.',
    keywords: ['exposure', 'gamma', 'offset', 'stops', 'hdr', 'bright'],
    aliases: ['exp', 'نوردهی'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.hueSaturation',
    name: 'Hue / Saturation',
    subcategory: 'COLOR',
    adjustmentObj: 'hueSaturation',
    extraProps: { presetKind: { _enum: 'presetKindType', _value: 'presetKindDefault' } },
    description: 'Add a Hue/Saturation adjustment layer to shift color, saturation, and lightness.',
    keywords: ['hue', 'saturation', 'lightness', 'color', 'desaturate', 'hsl'],
    aliases: ['hsl', 'hue sat', 'رنگ و اشباع'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.colorBalance',
    name: 'Color Balance',
    subcategory: 'COLOR',
    adjustmentObj: 'colorBalance',
    description: 'Add a Color Balance adjustment layer for shadow, midtone, and highlight tinting.',
    keywords: ['color', 'balance', 'tint', 'warm', 'cool', 'grade'],
    aliases: ['cb', 'تعادل رنگ'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.blackAndWhite',
    name: 'Black & White',
    subcategory: 'COLOR',
    adjustmentObj: 'blackAndWhite',
    extraProps: { presetKind: { _enum: 'presetKindType', _value: 'presetKindDefault' } },
    description: 'Add a Black & White adjustment layer with per-color luminance sliders.',
    keywords: ['black', 'white', 'bw', 'monochrome', 'grayscale', 'desaturate'],
    aliases: ['bw', 'b&w', 'سیاه و سفید'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.vibrance',
    name: 'Vibrance',
    subcategory: 'COLOR',
    adjustmentObj: 'vibrance',
    description: 'Add a Vibrance adjustment layer to boost muted colors without clipping skin tones.',
    keywords: ['vibrance', 'saturation', 'color', 'boost', 'pop'],
    aliases: ['vib', 'وایبیرنس', 'شادابی رنگ'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.photoFilter',
    name: 'Photo Filter',
    subcategory: 'COLOR',
    adjustmentObj: 'photoFilter',
    description: 'Add a Photo Filter adjustment layer to apply optical warming or cooling tints.',
    keywords: ['photo', 'filter', 'warming', 'cooling', 'tint', 'color'],
    aliases: ['pf', 'فیلتر عکس'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.channelMixer',
    name: 'Channel Mixer',
    subcategory: 'COLOR',
    adjustmentObj: 'channelMixer',
    description: 'Add a Channel Mixer adjustment layer to blend RGB/CMYK output channels.',
    keywords: ['channel', 'mixer', 'rgb', 'color', 'monochrome'],
    aliases: ['cm', 'میکسر کانال'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.selectiveColor',
    name: 'Selective Color',
    subcategory: 'COLOR',
    adjustmentObj: 'selectiveColor',
    description: 'Add a Selective Color adjustment layer to fine-tune individual color ranges.',
    keywords: ['selective', 'color', 'cmyk', 'grade', 'reds', 'blues'],
    aliases: ['sc', 'رنگ انتخابی'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.gradientMap',
    name: 'Gradient Map',
    subcategory: 'COLOR',
    adjustmentObj: 'gradientMapClass',
    description: 'Add a Gradient Map adjustment layer to map luminance values to a color gradient.',
    keywords: ['gradient', 'map', 'duotone', 'color', 'grade', 'split'],
    aliases: ['gmap', 'گرادینت مپ'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.invert',
    name: 'Invert',
    subcategory: 'SPECIAL',
    adjustmentObj: 'invert',
    description: 'Add an Invert adjustment layer to reverse all colors and luminance.',
    keywords: ['invert', 'negative', 'reverse', 'flip'],
    aliases: ['inv', 'معکوس رنگ'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.threshold',
    name: 'Threshold',
    subcategory: 'SPECIAL',
    adjustmentObj: 'thresholdClassEvent',
    description: 'Add a Threshold adjustment layer to convert the image to high-contrast black & white.',
    keywords: ['threshold', 'binary', 'high contrast', 'stencil', 'black white'],
    aliases: ['آستانه'],
  }),
  makeAdjustmentCommand({
    id: 'adjust.posterize',
    name: 'Posterize',
    subcategory: 'SPECIAL',
    adjustmentObj: 'posterization',
    description: 'Add a Posterize adjustment layer to reduce tonal levels for graphic banding.',
    keywords: ['posterize', 'poster', 'levels', 'quantize', 'graphic'],
    aliases: ['پوسترایز'],
  }),
];

module.exports = { adjustmentCommands };
