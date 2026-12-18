// Sized for CPOS 60mm x 40mm die-cut direct thermal labels. The page box is pinned to the exact
// sticker size so the browser lays out one label per page and cannot spill onto extra pages, and
// html/body are clipped to the same box so an unusually long value gets cut off instead of
// starting a second page. This requires the printer driver's paper to be a 60mm wide x 40mm tall
// custom size; if the driver describes the sticker as 40mm wide x 60mm tall, Chrome rotates and
// squeezes the label to fit, because @page is what decides orientation.
const LABEL_WIDTH_MM = 60;
const LABEL_HEIGHT_MM = 40;

interface BarcodeLabel {
    storeName: string;
    productName: string;
    options?: string;
    barcodeImage: string;
    serialCode: string;
    price?: string;
}

/**
 * Builds the "Size: M | Colour: Red" line. The variant detail page loads each option with
 * its group nested, while the product detail page only loads a groupId and carries the
 * group names on the product, so both shapes are accepted.
 */
export function formatVariantOptions(
    options: Array<{ name: string; groupId?: string; group?: { name?: string } }> = [],
    optionGroups: Array<{ id: string; name: string }> = [],
): string {
    return options
        .map(option => {
            const groupName =
                option.group?.name ?? optionGroups.find(group => group.id === option.groupId)?.name;

            return groupName ? `${groupName}: ${option.name}` : option.name;
        })
        .join(' | ');
}

/**
 * Splits the "Size: M | Colour: Red" line back into label/value pairs so each option can be
 * printed on its own underlined field, the way the store's label template is laid out.
 * Options with no group name come back with an empty label and just sit on the line.
 */
function optionFields(options: string): Array<{ label: string; value: string }> {
    return options
        .split(' | ')
        .filter(part => part.trim().length > 0)
        .map(part => {
            const separator = part.indexOf(': ');

            return separator === -1
                ? { label: '', value: part }
                : { label: part.slice(0, separator), value: part.slice(separator + 2) };
        });
}

function fieldRow({ label, value }: { label: string; value: string }): string {
    return `<div class="field">${label ? `<span class="key">${label}:</span>` : ''}<span class="val">${value}</span></div>`;
}

export function openPrintWindow({
    storeName,
    productName,
    options,
    barcodeImage,
    serialCode,
    price,
}: BarcodeLabel) {
    const printWindow = window.open('', '_blank', 'width=400,height=400');
    if (!printWindow) return;
    printWindow.document.write(`<!DOCTYPE html>
<html>
<head><title>Print Barcode</title>
<style>
  @page { size: ${LABEL_WIDTH_MM}mm ${LABEL_HEIGHT_MM}mm; margin: 0; }
  html { width:${LABEL_WIDTH_MM}mm; height:${LABEL_HEIGHT_MM}mm; margin:0; padding:0; overflow:hidden; background:#fff; }
  /* The 1.5mm inset absorbs the small drift of a die-cut label under the print head, so the
     border doesn't land on the gap between labels. The label is shorter than the sticker, so it
     is centred vertically to split the spare height evenly above and below. */
  body { box-sizing:border-box; display:flex; flex-direction:column; justify-content:center; width:${LABEL_WIDTH_MM}mm; height:${LABEL_HEIGHT_MM}mm; margin:0; padding:1.5mm; overflow:hidden; font-family:Arial, Helvetica, sans-serif; color:#000; }
  /* The solid price bar is a background fill, which browsers drop from printouts by default. */
  * { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .label { border:0.3mm solid #000; border-radius:1mm; padding:1.2mm; }
  .store { padding-bottom:0.6mm; border-bottom:0.3mm solid #000; font-size:2.8mm; line-height:1.15; font-weight:bold; text-transform:uppercase; letter-spacing:0.1mm; text-align:center; }
  /* Every text row is one line, with long values cut off by an ellipsis, so the label is the
     same height whatever the product is called and always fits the 40mm label. */
  .options { display:flex; gap:2mm; }
  .options .field { flex:1 1 auto; min-width:0; }
  /* Several options share one row and all shrink together when it overflows; this keeps a
     short value like "XL" whole so only the long ones get cut. */
  .options .val { min-width:4ch; }
  .field { display:flex; align-items:flex-end; gap:0.8mm; margin-top:1mm; font-size:2.4mm; line-height:1.2; }
  .key { font-weight:bold; white-space:nowrap; }
  .val { flex:1; min-width:0; padding-bottom:0.3mm; border-bottom:0.2mm solid #000; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  /* The 3mm side margin plus the label padding leaves 4.2mm blank either side of the bars,
     which covers the scanner's quiet zone of 10 module widths. The height is fixed instead of
     following the image: stretching a 1D barcode vertically leaves the bar widths untouched. */
  img { display:block; width:calc(100% - 6mm); height:8mm; margin:1mm 3mm 0; }
  .sku { margin-top:0.3mm; font-size:2.2mm; line-height:1.15; text-align:center; }
  .price { margin-top:0.8mm; padding:0.5mm 1mm; border-radius:0.6mm; background:#000; color:#fff; font-size:3.4mm; line-height:1.1; font-weight:bold; text-align:center; }
</style>
</head>
<body>
  <div class="label">
    <div class="store">${storeName}</div>
    ${fieldRow({ label: 'Product', value: productName })}
    ${options ? `<div class="options">${optionFields(options).map(fieldRow).join('')}</div>` : ''}
    <img src="${barcodeImage}" alt="Barcode" />
    <div class="sku">SKU: ${serialCode}</div>
    ${price ? `<div class="price">${price}</div>` : ''}
  </div>
  <script>window.onload=function(){window.print();}</script>
</body>
</html>`);
    printWindow.document.close();
}

export function orderLinesFromEntity(order: any) {
    if (!order?.lines) return [];
    return order.lines.map((line: any) => ({
        id: line.id,
        productVariant: {
            id: line.productVariant?.id ?? '',
            name: line.productVariant?.name ?? '',
            sku: line.productVariant?.sku ?? '',
        },
        quantity: line.quantity,
        serialCodes: (() => {
            const existingCodes: string[] = line.customFields?.serialCodes ?? [];
            const codes = Array(line.quantity).fill('');
            existingCodes.forEach((code: string, i: number) => {
                if (i < line.quantity) codes[i] = code;
            });
            return codes;
        })(),
    }));
}
