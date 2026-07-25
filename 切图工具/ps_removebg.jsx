/**
 * remove_background.jsx
 * Photoshop ExtendScript:
 *   1. Opens the input image
 *   2. Runs "Select Subject" (AI-based, PS 2020+)
 *   3. Inverts selection → deletes background
 *   4. Exports as transparent PNG
 *   5. Closes document without saving
 *
 * Usage: Called with two arguments via --args in osascript / doScript
 *   arg[0] = input file path
 *   arg[1] = output file path
 */

// Read arguments passed via env vars (set by Node.js server)
var inputPath  = $.getenv("PS_INPUT");
var outputPath = $.getenv("PS_OUTPUT");

if (!inputPath || !outputPath) {
    alert("Missing PS_INPUT or PS_OUTPUT environment variable.");
    throw new Error("Missing arguments");
}

var inputFile = new File(inputPath);
if (!inputFile.exists) {
    throw new Error("Input file not found: " + inputPath);
}

// Open the image
var doc = app.open(inputFile);

// Rasterize all layers into one editable layer
doc.flatten();
var layer = doc.activeLayer;

// Convert Background to a normal layer (so we can delete content)
if (layer.isBackgroundLayer) {
    layer.isBackgroundLayer = false;
}

// Run "Select Subject" using internal action descriptor
try {
    var desc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putProperty(charIDToTypeID("chnl"), charIDToTypeID("fsel"));
    desc.putReference(charIDToTypeID("null"), ref);
    desc.putEnumerated(
        stringIDToTypeID("source"),
        stringIDToTypeID("selectContentSource"),
        stringIDToTypeID("contentAware")
    );
    executeAction(stringIDToTypeID("selectContent"), desc, DialogModes.NO);
} catch (e) {
    // Fallback: try simple "Select Subject" shortcut
    try {
        var idNS = stringIDToTypeID("selectContent");
        var descSS = new ActionDescriptor();
        executeAction(idNS, descSS, DialogModes.NO);
    } catch (e2) {
        doc.close(SaveOptions.DONOTSAVECHANGES);
        throw new Error("Select Subject failed: " + e2.message);
    }
}

// Invert selection to select the background
doc.selection.invert();

// Delete the background pixels
doc.activeLayer.clear();

// Deselect
doc.selection.deselect();

// Export as PNG with transparency
var outFile = new File(outputPath);
var pngOpts = new PNGSaveOptions();
pngOpts.compression = 6;
pngOpts.interlaced = false;

// saveAs requires the document to have been modified
doc.exportDocument(outFile, ExportType.SAVEFORWEB, saveForWebOpts());

function saveForWebOpts() {
    var opts = new ExportOptionsSaveForWeb();
    opts.format = SaveDocumentType.PNG;
    opts.PNG8 = false;  // PNG-24 (full color + alpha)
    opts.transparency = true;
    opts.quality = 100;
    return opts;
}

// Close without saving
doc.close(SaveOptions.DONOTSAVECHANGES);
