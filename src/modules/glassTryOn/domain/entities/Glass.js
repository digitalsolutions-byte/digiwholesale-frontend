import { getProductDisplayImage } from '../../../../utils/productUtils';

/**
 * Glass.js
 * 
 * Domain Entity representing an eyeglass / sunglass frame
 * plus mapper utilities for converting ERP inventory/catalog products.
 */

export class Glass {
    constructor({
        id,
        name,
        brand = '',
        sku = '',
        category = 'FRAME', // FRAME | SUNGLASS
        shape = 'RECTANGLE', // RECTANGLE | ROUND | CAT_EYE | AVIATOR | SQUARE | GEOMETRIC
        frameColor = '#1A1A1A',
        lensColor = 'rgba(0, 0, 0, 0.15)',
        imageUrl = '',
        svg = '',
        aspectRatio = 2.4,
        frameWidthMm = 140,
        bridgeWidthMm = 18,
        price = 0,
        tags = [],
    }) {
        this.id = id;
        this.name = name;
        this.brand = brand;
        this.sku = sku;
        this.category = category;
        this.shape = shape;
        this.frameColor = frameColor;
        this.lensColor = lensColor;
        this.imageUrl = imageUrl;
        this.svg = svg;
        this.aspectRatio = aspectRatio;
        this.frameWidthMm = frameWidthMm;
        this.bridgeWidthMm = bridgeWidthMm;
        this.price = price;
        this.tags = tags;
    }
}

/**
 * Normalizes free-text ERP shape labels into canonical Try-On shapes.
 */
export function normalizeFrameShape(rawShape) {
    const val = (rawShape || '').toUpperCase().trim();
    if (val.includes('ROUND') || val.includes('CIRCLE') || val.includes('OVAL')) return 'ROUND';
    if (val.includes('CAT')) return 'CAT_EYE';
    if (val.includes('AVIATOR') || val.includes('PILOT')) return 'AVIATOR';
    if (val.includes('SQUARE')) return 'SQUARE';
    if (val.includes('GEO') || val.includes('HEX') || val.includes('OCTA')) return 'GEOMETRIC';
    return 'RECTANGLE';
}

/**
 * Parses standard optical sizing notation (e.g. "54-18-142" or "52 / 17") into physical mm widths.
 */
export function parseOpticalDimensions(dimensionsStr, sizeStr) {
    const text = `${dimensionsStr || ''} ${sizeStr || ''}`.trim();
    const match = text.match(/(\d{2})\s*[-/x\s]\s*(\d{2})/i);
    if (match) {
        const lensWidthMm = Number(match[1]);
        const bridgeWidthMm = Number(match[2]);
        if (lensWidthMm >= 38 && lensWidthMm <= 66 && bridgeWidthMm >= 12 && bridgeWidthMm <= 26) {
            return {
                frameWidthMm: lensWidthMm * 2 + bridgeWidthMm + 10,
                bridgeWidthMm,
            };
        }
    }
    return { frameWidthMm: 138, bridgeWidthMm: 18 };
}

/**
 * Converts an ERP DigiProduct document into a Glass Try-On entity, retaining `rawProduct`
 * so the Try-On studio can hand the item straight back into OrderWizard.
 */
export function mapErpProductToTryOnGlass(product, preferredColor = '') {
    if (!product) return null;

    const resolvedColor = preferredColor || product.color || product.colors?.[0]?.color || '';
    const imgUrl = getProductDisplayImage(product, resolvedColor);
    const hasValidImage = Boolean(imgUrl && !imgUrl.includes('placeholder-product'));
    const { frameWidthMm, bridgeWidthMm } = parseOpticalDimensions(product.dimensions, product.size);
    const normalizedCat = (product.category || '').toUpperCase().includes('SUN') ? 'SUNGLASS' : 'FRAME';

    return {
        id: `erp-${product._id || product.productCode || Date.now()}`,
        erpProductId: product._id || null,
        name: product.productName || product.name || product.productCode || 'ERP Frame',
        brand: product.brand || 'DigiOptics',
        sku: product.productCode || product.code || '',
        category: normalizedCat,
        shape: normalizeFrameShape(product.shape),
        imageUrl: hasValidImage ? imgUrl : '',
        aspectRatio: 2.5,
        frameWidthMm,
        bridgeWidthMm,
        price: Number(product.price) || 0,
        mrp: Number(product.mrp || product.price) || 0,
        color: resolvedColor,
        tags: [
            'ERP Stock',
            ...(product.material ? [product.material] : []),
            ...(resolvedColor ? [resolvedColor] : []),
        ],
        isErpProduct: true,
        autoRemoveBg: true,
        rawProduct: product,
    };
}
