/**
 * UI Icon 智能切图工具
 * 流程: 1.上传图片 → 2.自动识别图标 → 3.导出
 */

// ============================================================
// State
// ============================================================
const state = {
    image: null,
    imageData: null,
    boxes: [],
    selectedBoxIds: new Set(),
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    mode: 'select',
    isDragging: false,
    dragAction: null,
    dragStart: { x: 0, y: 0 },
    panStart: { x: 0, y: 0, offsetX: 0, offsetY: 0 },
    activeBox: null,
};

// ============================================================
// DOM
// ============================================================
const els = {
    uploadInput: document.getElementById('uploadInput'),
    fileInfo: document.getElementById('fileInfo'),
    btnLocalRemBg: document.getElementById('btnLocalRemBg'),
    paddingInput: document.getElementById('paddingInput'),
    minAreaInput: document.getElementById('minAreaInput'),
    mergeThresholdInput: document.getElementById('mergeThresholdInput'),
    namingModeInput: document.getElementById('namingModeInput'),
    btnAutoDetect: document.getElementById('btnAutoDetect'),
    statsInfo: document.getElementById('statsInfo'),
    btnExportAll: document.getElementById('btnExportAll'),
    btnExportSelected: document.getElementById('btnExportSelected'),
    layerList: document.getElementById('layerList'),
    boxCount: document.getElementById('boxCount'),
    toolSelect: document.getElementById('toolSelect'),
    toolDraw: document.getElementById('toolDraw'),
    btnZoomIn: document.getElementById('btnZoomIn'),
    btnZoomOut: document.getElementById('btnZoomOut'),
    btnZoomFit: document.getElementById('btnZoomFit'),
    btnDelete: document.getElementById('btnDelete'),
    zoomLevel: document.getElementById('zoomLevel'),
    canvasContainer: document.getElementById('canvasContainer'),
    canvasWrapper: document.getElementById('canvasWrapper'),
    imageCanvas: document.getElementById('imageCanvas'),
    overlayCanvas: document.getElementById('overlayCanvas'),
    instructionOverlay: document.getElementById('instructionOverlay'),
    normalizeEnabled: document.getElementById('normalizeEnabled'),
    normalizeOptions: document.getElementById('normalizeOptions'),
    normSizeMode: document.getElementById('normSizeMode'),
    normFixedSizeGroup: document.getElementById('normFixedSizeGroup'),
    normFixedSize: document.getElementById('normFixedSize'),
    normPadding: document.getElementById('normPadding'),
};

const ctxImg = els.imageCanvas.getContext('2d', { willReadFrequently: true });
const ctxOverlay = els.overlayCanvas.getContext('2d');

function generateId() { return Math.random().toString(36).substr(2, 9); }
function colorDistance(r1,g1,b1,r2,g2,b2) {
    return Math.sqrt((r1-r2)**2 + (g1-g2)**2 + (b1-b2)**2);
}
function estimateBackgroundColor(imgData) {
    const { width, height, data } = imgData;
    const corners = [
        0,
        (width - 1) * 4,
        (height - 1) * width * 4,
        ((height - 1) * width + width - 1) * 4
    ];
    let r = 0, g = 0, b = 0, count = 0;
    for (let idx of corners) {
        if (data[idx+3] > 10) { // Not transparent
            r += data[idx]; g += data[idx+1]; b += data[idx+2]; count++;
        }
    }
    if (count > 0) return { r: r/count, g: g/count, b: b/count };
    return null; // Transparent background
}

// ============================================================
// Normalize Controls
// ============================================================
els.normalizeEnabled.addEventListener('change', () => {
    els.normalizeOptions.style.display = els.normalizeEnabled.checked ? '' : 'none';
});
els.normSizeMode.addEventListener('change', () => {
    els.normFixedSizeGroup.style.display = els.normSizeMode.value === 'fixed' ? '' : 'none';
});

/**
 * Trim transparent pixels from a canvas, then place the result
 * centered on a square canvas of (targetSize + padding*2).
 *
 * @param {HTMLCanvasElement} srcCanvas - the raw cropped icon canvas
 * @param {number} targetSize  - the side length of the square output (before adding padding)
 * @param {number} padding     - transparent pixels to add on each side
 * @returns {HTMLCanvasElement}
 */
function normalizeCanvas(srcCanvas, targetSize, padding) {
    const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
    const { width: w, height: h } = srcCanvas;
    const pixels = ctx.getImageData(0, 0, w, h).data;

    // 1. Find bounding box of non-transparent pixels
    let minX = w, maxX = 0, minY = h, maxY = 0;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const a = pixels[(y * w + x) * 4 + 3];
            if (a > 0) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
    }

    // If fully transparent, return a blank canvas
    if (minX > maxX || minY > maxY) {
        const blank = document.createElement('canvas');
        blank.width = blank.height = targetSize + padding * 2;
        return blank;
    }

    // 2. Crop to bounding box
    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;
    const cropped = ctx.getImageData(minX, minY, cropW, cropH);

    // 3. Scale cropped content to fit within targetSize x targetSize (maintaining aspect ratio)
    const scale = Math.min(targetSize / cropW, targetSize / cropH);
    const drawW = Math.round(cropW * scale);
    const drawH = Math.round(cropH * scale);

    // 4. Create intermediate canvas for scaled content
    const scaledCanvas = document.createElement('canvas');
    scaledCanvas.width = cropW; scaledCanvas.height = cropH;
    scaledCanvas.getContext('2d').putImageData(cropped, 0, 0);

    // 5. Create final output canvas: square, centered, with padding
    const outSize = targetSize + padding * 2;
    const out = document.createElement('canvas');
    out.width = out.height = outSize;
    const outCtx = out.getContext('2d');

    // Center the icon
    const dx = Math.round((outSize - drawW) / 2);
    const dy = Math.round((outSize - drawH) / 2);
    outCtx.drawImage(scaledCanvas, 0, 0, cropW, cropH, dx, dy, drawW, drawH);

    return out;
}

// ============================================================
// STEP 1: Upload
// ============================================================
els.uploadInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    els.fileInfo.textContent = file.name;
    const reader = new FileReader();
    reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
            state.image = img;
            state.boxes = [];
            state.selectedBoxIds.clear();
            initCanvas(img);
            els.instructionOverlay.classList.add('hidden');
            els.btnLocalRemBg.disabled = false;
        };
        img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
});

function initCanvas(img) {
    const w = img.width, h = img.height;
    els.imageCanvas.width = w;
    els.imageCanvas.height = h;
    els.overlayCanvas.width = w;
    els.overlayCanvas.height = h;
    els.canvasWrapper.style.width = w + 'px';
    els.canvasWrapper.style.height = h + 'px';
    ctxImg.drawImage(img, 0, 0);
    state.imageData = ctxImg.getImageData(0, 0, w, h);
    fitCanvasToView();
    drawOverlay();
}

// ============================================================
// Render canvas (always shows original image)
// ============================================================
function renderCanvasView() {
    if (!state.image) return;
    ctxImg.clearRect(0, 0, els.imageCanvas.width, els.imageCanvas.height);
    ctxImg.drawImage(state.image, 0, 0);
}

// ============================================================
// STEP 1.5: Local AI Background Removal
// ============================================================
els.btnLocalRemBg.addEventListener('click', async () => {
    if (!state.image) return;
    const btn = els.btnLocalRemBg;
    btn.disabled = true;
    const oldText = btn.textContent;
    btn.textContent = '🧠 AI 服务处理中...';
    
    try {
        const dataUrl = els.imageCanvas.toDataURL('image/png');
        const base64Data = dataUrl.replace(/^data:image\/png;base64,/, "");

        const response = await fetch('/api/remove-bg', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image_base64_raw: base64Data })
        });
        
        if (!response.ok) {
            const errData = await response.json().catch(()=>({error:'服务器错误'}));
            throw new Error(errData.error || response.statusText);
        }

        const resData = await response.json();
        const resultUrl = 'data:image/png;base64,' + resData.image_base64_raw;

        const resImg = new Image();
        resImg.onload = () => {
            state.image = resImg;
            initCanvas(resImg);
            btn.textContent = '✅ 去除完成！';
            setTimeout(() => { btn.textContent = oldText; btn.disabled = false; }, 2000);
        };
        resImg.src = resultUrl;
        
    } catch(err) {
        console.error(err);
        alert("离线 AI 抠图失败: " + err.message);
        btn.textContent = '❌ 处理失败';
        setTimeout(() => { btn.textContent = oldText; btn.disabled = false; }, 3000);
    }
});

// ============================================================
// STEP 2: Auto Detect (color diff on original image)
// ============================================================
els.btnAutoDetect.addEventListener('click', autoDetect);

function autoDetect() {
    try {
        const src = state.imageData;
        if (!src) return alert('请先上传图片');

        const { width, height, data } = src;
        const minArea = parseInt(els.minAreaInput.value);
        const mergeThreshold = parseInt(els.mergeThresholdInput.value);

        // Build foreground mask via color diff against estimated background (or transparency)
        const bg = estimateBackgroundColor(src);
        const mask = new Uint8Array(width * height);
        let maskCount = 0;
        for (let i = 0; i < width * height; i++) {
            const idx = i * 4;
            const alpha = data[idx+3];
            if (alpha > 10) {
                if (!bg) {
                    mask[i] = 1; maskCount++;
                } else {
                    if (colorDistance(data[idx], data[idx+1], data[idx+2], bg.r, bg.g, bg.b) > 40) {
                        mask[i] = 1; maskCount++;
                    }
                }
            }
        }
        
        // alert(`Debug: Mask pixels found: ${maskCount}, Background: ${bg ? JSON.stringify(bg) : 'transparent'}`);
        if (maskCount === 0) {
            alert('未能识别到任何非背景像素！换个图片或调低色差阈值试试。');
            return;
        }

        // BFS connected component labeling (8-neighbors)
        const visited = new Uint8Array(width * height);
        const rawBoxes = [];
        const q = new Int32Array(width * height);

        for (let i = 0; i < width*height; i++) {
            if (mask[i] === 1 && !visited[i]) {
                let head = 0, tail = 0;
                q[tail++] = i; visited[i] = 1;
                let minX = i%width, maxX = minX, minY = Math.floor(i/width), maxY = minY;
                
                while (head < tail) {
                    const cur = q[head++];
                    const cx = cur % width, cy = Math.floor(cur / width);
                if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
                if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;

                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if (dx===0 && dy===0) continue;
                        const nx = cx+dx, ny = cy+dy;
                        if (nx>=0 && nx<width && ny>=0 && ny<height) {
                            const n = ny*width+nx;
                            if (mask[n]===1 && !visited[n]) { visited[n]=1; q[tail++]=n; }
                        }
                    }
                }
            }
            const bw = maxX-minX+1, bh = maxY-minY+1;
            rawBoxes.push({ x: minX, y: minY, w: bw, h: bh, area: bw*bh });
        }
    }

    // Merge nearby boxes
    let merged = true;
    while (merged) {
        merged = false;
        for (let i = 0; i < rawBoxes.length; i++) {
            for (let j = i+1; j < rawBoxes.length; j++) {
                const a = rawBoxes[i], b = rawBoxes[j];
                const dx = Math.max(0, Math.max(a.x-(b.x+b.w), b.x-(a.x+a.w)));
                const dy = Math.max(0, Math.max(a.y-(b.y+b.h), b.y-(a.y+a.h)));
                if (dx <= mergeThreshold && dy <= mergeThreshold) {
                    const minX = Math.min(a.x,b.x), minY = Math.min(a.y,b.y);
                    const maxX = Math.max(a.x+a.w, b.x+b.w), maxY = Math.max(a.y+a.h, b.y+b.h);
                    rawBoxes[i] = { x:minX, y:minY, w:maxX-minX, h:maxY-minY, area:(maxX-minX)*(maxY-minY) };
                    rawBoxes.splice(j, 1);
                    merged = true; break;
                }
            }
            if (merged) break;
        }
    }

    const padding = parseInt(els.paddingInput.value) || 2;
    state.boxes = [];
    state.selectedBoxIds.clear();

    rawBoxes.forEach(b => {
        if (b.area < minArea) return;
        state.boxes.push({ id: generateId(), x: b.x, y: b.y, width: b.w, height: b.h, padding, selected: false, locked: false });
    });

    renderLayers();
    drawOverlay();
    } catch(e) {
        alert("自动识别出错了：\n" + e.message + "\n\n" + e.stack);
    }
}

// ============================================================
// Zoom & Mode Controls
// ============================================================
els.toolSelect.addEventListener('click', () => setMode('select'));
els.toolDraw.addEventListener('click', () => setMode('draw'));
document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'v' || e.key === 'V') setMode('select');
    if (e.key === 'r' || e.key === 'R') setMode('draw');
    if (e.key === 'Backspace' || e.key === 'Delete') deleteSelected();
});
els.btnDelete.addEventListener('click', deleteSelected);

function setMode(mode) {
    state.mode = mode;
    els.toolSelect.classList.toggle('active', mode === 'select');
    els.toolDraw.classList.toggle('active', mode === 'draw');
    els.overlayCanvas.style.cursor = mode === 'draw' ? 'crosshair' : (state.image ? 'grab' : 'default');
}

function deleteSelected() {
    state.boxes = state.boxes.filter(b => !state.selectedBoxIds.has(b.id));
    state.selectedBoxIds.clear();
    renderLayers(); drawOverlay();
}

els.btnZoomIn.addEventListener('click', () => zoomAt(state.zoom * 1.25));
els.btnZoomOut.addEventListener('click', () => zoomAt(state.zoom / 1.25));
els.btnZoomFit.addEventListener('click', fitCanvasToView);

els.canvasContainer.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    zoomAt(state.zoom * factor, e.clientX, e.clientY);
}, { passive: false });

window.addEventListener('resize', () => {
    if (!state.image) return;
    const rect = els.canvasContainer.getBoundingClientRect();
    const centerClientX = rect.left + rect.width / 2;
    const centerClientY = rect.top + rect.height / 2;
    zoomAt(state.zoom, centerClientX, centerClientY);
});

function fitCanvasToView() {
    if (!state.image) return;
    const padding = 40;
    const cw = Math.max(1, els.canvasContainer.clientWidth - padding);
    const ch = Math.max(1, els.canvasContainer.clientHeight - padding);
    state.zoom = Math.min(1, Math.min(cw / state.image.width, ch / state.image.height));
    state.offsetX = (els.canvasContainer.clientWidth - state.image.width * state.zoom) / 2;
    state.offsetY = (els.canvasContainer.clientHeight - state.image.height * state.zoom) / 2;
    updateZoomDisplay();
}

function zoomAt(nextZoom, clientX, clientY) {
    if (!state.image) return;
    const rect = els.canvasContainer.getBoundingClientRect();
    const anchorX = clientX ?? (rect.left + rect.width / 2);
    const anchorY = clientY ?? (rect.top + rect.height / 2);
    const oldZoom = state.zoom;
    const clampedZoom = Math.max(0.05, Math.min(5, nextZoom));

    if (oldZoom === clampedZoom) {
        updateZoomDisplay();
        return;
    }

    const canvasX = (anchorX - rect.left - state.offsetX) / oldZoom;
    const canvasY = (anchorY - rect.top - state.offsetY) / oldZoom;

    state.zoom = clampedZoom;
    state.offsetX = anchorX - rect.left - canvasX * clampedZoom;
    state.offsetY = anchorY - rect.top - canvasY * clampedZoom;
    updateZoomDisplay();
}

function updateZoomDisplay() {
    els.zoomLevel.textContent = Math.round(state.zoom * 100) + '%';
    els.canvasWrapper.style.transform = `translate(${state.offsetX}px, ${state.offsetY}px) scale(${state.zoom})`;
}

// ============================================================
// Canvas Mouse Interactions
// ============================================================
const getMousePos = (e) => {
    const rect = els.overlayCanvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / state.zoom, y: (e.clientY - rect.top) / state.zoom };
};

const HANDLE_SIZE = 8;
function getHitRegion(box, x, y) {
    const bx = box.x - box.padding, by = box.y - box.padding;
    const bw = box.width + box.padding*2, bh = box.height + box.padding*2;
    if (Math.abs(x-bx)<=HANDLE_SIZE && Math.abs(y-by)<=HANDLE_SIZE) return 'resize-tl';
    if (Math.abs(x-(bx+bw))<=HANDLE_SIZE && Math.abs(y-by)<=HANDLE_SIZE) return 'resize-tr';
    if (Math.abs(x-bx)<=HANDLE_SIZE && Math.abs(y-(by+bh))<=HANDLE_SIZE) return 'resize-bl';
    if (Math.abs(x-(bx+bw))<=HANDLE_SIZE && Math.abs(y-(by+bh))<=HANDLE_SIZE) return 'resize-br';
    if (x>=bx && x<=bx+bw && y>=by && y<=by+bh) return 'inside';
    return null;
}

els.overlayCanvas.addEventListener('mousedown', (e) => {
    const pos = getMousePos(e);
    state.dragStart = pos;
    if (state.mode === 'draw') {
        state.isDragging = true; state.dragAction = 'draw';
        state.selectedBoxIds.clear();
        state.activeBox = { id: generateId(), x: pos.x, y: pos.y, width: 0, height: 0, padding: parseInt(els.paddingInput.value), customRule: true };
        state.boxes.push(state.activeBox);
        state.selectedBoxIds.add(state.activeBox.id);
        return;
    }
    if (state.mode === 'select') {
        let hitInfo = null, targetBox = null;
        for (let id of state.selectedBoxIds) {
            const b = state.boxes.find(bx => bx.id === id);
            if (b) { const hit = getHitRegion(b, pos.x, pos.y); if (hit && hit !== 'inside') { hitInfo = hit; targetBox = b; break; } if (hit === 'inside') { hitInfo = 'move'; targetBox = b; } }
        }
        if (!targetBox) { for (let i = state.boxes.length-1; i>=0; i--) { const hit = getHitRegion(state.boxes[i], pos.x, pos.y); if (hit) { hitInfo = 'move'; targetBox = state.boxes[i]; break; } } }
        if (targetBox) {
            if (!e.shiftKey && !state.selectedBoxIds.has(targetBox.id)) state.selectedBoxIds.clear();
            state.selectedBoxIds.add(targetBox.id);
            state.activeBox = targetBox;
            state.isDragging = true; state.dragAction = hitInfo;
            state.activeBox.ox = targetBox.x; state.activeBox.oy = targetBox.y;
            state.activeBox.ow = targetBox.width; state.activeBox.oh = targetBox.height;
        } else {
            state.selectedBoxIds.clear();
            state.activeBox = null;
            state.isDragging = true;
            state.dragAction = 'pan';
            state.panStart = { x: e.clientX, y: e.clientY, offsetX: state.offsetX, offsetY: state.offsetY };
            els.overlayCanvas.style.cursor = 'grabbing';
        }
        renderLayers(); drawOverlay();
    }
});

els.overlayCanvas.addEventListener('mousemove', (e) => {
    const pos = getMousePos(e);
    if (!state.isDragging && state.mode === 'select') {
        let cursor = state.image ? 'grab' : 'default';
        for (let i = state.boxes.length-1; i>=0; i--) {
            if (state.selectedBoxIds.has(state.boxes[i].id)) {
                const hit = getHitRegion(state.boxes[i], pos.x, pos.y);
                if (hit==='resize-tl'||hit==='resize-br') cursor='nwse-resize';
                else if (hit==='resize-tr'||hit==='resize-bl') cursor='nesw-resize';
                else if (hit==='inside') cursor='move';
                if (cursor!=='grab') break;
            }
        }
        els.overlayCanvas.style.cursor = cursor;
    }
    if (state.isDragging && state.dragAction === 'pan') {
        state.offsetX = state.panStart.offsetX + (e.clientX - state.panStart.x);
        state.offsetY = state.panStart.offsetY + (e.clientY - state.panStart.y);
        updateZoomDisplay();
        return;
    }
    if (state.isDragging && state.activeBox) {
        const dx = pos.x - state.dragStart.x, dy = pos.y - state.dragStart.y;
        const b = state.activeBox;
        if (state.dragAction === 'draw') {
            b.x = Math.min(state.dragStart.x, pos.x); b.y = Math.min(state.dragStart.y, pos.y);
            b.width = Math.abs(pos.x - state.dragStart.x); b.height = Math.abs(pos.y - state.dragStart.y);
        } else if (state.dragAction === 'move') {
            b.x = b.ox+dx; b.y = b.oy+dy;
        } else {
            let nx=b.ox, ny=b.oy, nw=b.ow, nh=b.oh;
            if(state.dragAction.includes('l')){nx+=dx; nw-=dx;} if(state.dragAction.includes('r')) nw+=dx;
            if(state.dragAction.includes('t')){ny+=dy; nh-=dy;} if(state.dragAction.includes('b')) nh+=dy;
            if(nw<1){nx-=(1-nw); nw=1;} if(nh<1){ny-=(1-nh); nh=1;}
            b.x=nx; b.y=ny; b.width=nw; b.height=nh;
        }
        drawOverlay();
    }
});

function finishPointerDrag() {
    const lastAction = state.dragAction;

    if (state.isDragging && state.activeBox) {
        state.activeBox.x = Math.round(state.activeBox.x); state.activeBox.y = Math.round(state.activeBox.y);
        state.activeBox.width = Math.round(state.activeBox.width); state.activeBox.height = Math.round(state.activeBox.height);
        if (lastAction === 'draw' && (state.activeBox.width < 5 || state.activeBox.height < 5)) {
            state.boxes = state.boxes.filter(b => b.id !== state.activeBox.id);
            state.selectedBoxIds.clear();
        }
    }

    state.isDragging = false;
    state.activeBox = null;
    state.dragAction = null;
    els.overlayCanvas.style.cursor = state.mode === 'select' && state.image ? 'grab' : (state.mode === 'draw' ? 'crosshair' : 'default');
    drawOverlay();
    if (lastAction === 'draw') renderLayers();
}

els.overlayCanvas.addEventListener('mouseup', finishPointerDrag);
document.addEventListener('mouseup', finishPointerDrag);

// ============================================================
// Rendering
// ============================================================
function drawOverlay() {
    ctxOverlay.clearRect(0, 0, els.overlayCanvas.width, els.overlayCanvas.height);

    state.boxes.forEach((box, idx) => {
        const isSelected = state.selectedBoxIds.has(box.id);
        const bx = box.x - box.padding, by = box.y - box.padding;
        const bw = box.width + box.padding * 2, bh = box.height + box.padding * 2;

        if (isSelected) {
            // --- Selected: Blue fill + resize handles ---
            ctxOverlay.beginPath();
            ctxOverlay.rect(bx, by, bw, bh);
            ctxOverlay.fillStyle = 'rgba(88, 166, 255, 0.15)';
            ctxOverlay.fill();
            ctxOverlay.strokeStyle = '#58a6ff';
            ctxOverlay.lineWidth = 2 / state.zoom;
            ctxOverlay.stroke();

            const hw = 7 / state.zoom;
            ctxOverlay.fillStyle = '#ffffff';
            ctxOverlay.strokeStyle = '#58a6ff';
            ctxOverlay.lineWidth = 1.5 / state.zoom;
            [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]].forEach(([px, py]) => {
                ctxOverlay.fillRect(px - hw / 2, py - hw / 2, hw, hw);
                ctxOverlay.strokeRect(px - hw / 2, py - hw / 2, hw, hw);
            });
        } else {
            // --- Unselected: Bold RED highlight with glow ---
            ctxOverlay.shadowColor = 'rgba(255, 50, 50, 0.55)';
            ctxOverlay.shadowBlur = 6 / state.zoom;
            ctxOverlay.beginPath();
            ctxOverlay.rect(bx, by, bw, bh);
            ctxOverlay.strokeStyle = '#ff3333';
            ctxOverlay.lineWidth = 2 / state.zoom;
            ctxOverlay.stroke();
            ctxOverlay.shadowBlur = 0;
            ctxOverlay.shadowColor = 'transparent';

            // L-shaped corner brackets
            const clen = Math.min(bw * 0.25, bh * 0.25, 18 / state.zoom);
            ctxOverlay.strokeStyle = '#ff6464';
            ctxOverlay.lineWidth = 2.5 / state.zoom;
            ctxOverlay.lineCap = 'round';
            [
                [bx,           by,      bx + clen, by,      bx,      by + clen],
                [bx + bw,      by,      bx+bw-clen,by,      bx + bw, by + clen],
                [bx,           by + bh, bx + clen, by + bh, bx,      by+bh-clen],
                [bx + bw,      by + bh, bx+bw-clen,by + bh, bx + bw, by+bh-clen],
            ].forEach(([sx, sy, hx, hy, vx, vy]) => {
                ctxOverlay.beginPath();
                ctxOverlay.moveTo(hx, sy);
                ctxOverlay.lineTo(sx, sy);
                ctxOverlay.lineTo(vx, vy);
                ctxOverlay.stroke();
            });
            ctxOverlay.lineCap = 'butt';

            // Numbered badge in top-left corner
            const labelText = String(idx + 1);
            const fontSize = Math.max(8, Math.min(12, 12 / state.zoom));
            ctxOverlay.font = `bold ${fontSize}px Inter, sans-serif`;
            const textW = ctxOverlay.measureText(labelText).width;
            const padH = 3 / state.zoom, padV = 2 / state.zoom;
            const badgeW = textW + padH * 2;
            const badgeH = fontSize + padV * 2;
            const badgeX = bx + 2 / state.zoom;
            const badgeY = by + 2 / state.zoom;

            ctxOverlay.fillStyle = '#ff3333';
            ctxOverlay.beginPath();
            const r = 2 / state.zoom;
            ctxOverlay.roundRect(badgeX, badgeY, badgeW, badgeH, r);
            ctxOverlay.fill();

            ctxOverlay.fillStyle = '#ffffff';
            ctxOverlay.textBaseline = 'middle';
            ctxOverlay.fillText(labelText, badgeX + padH, badgeY + badgeH / 2);
        }
    });

    els.statsInfo.textContent = `当前识别/绘制了 ${state.boxes.length} 个 Icon`;
    els.boxCount.textContent = state.boxes.length;
}

function renderLayers() {
    els.layerList.innerHTML = '';
    const namingMode = els.namingModeInput.value;
    state.boxes.forEach((box, i) => {
        const item = document.createElement('div');
        item.className = 'layer-item' + (state.selectedBoxIds.has(box.id) ? ' active' : '');
        if (!box.name) box.name = `icon-${String(i+1).padStart(3, '0')}`;
        const nameInput = document.createElement('input');
        nameInput.value = box.name; nameInput.disabled = (namingMode === 'auto-index');
        nameInput.addEventListener('change', (e) => { box.name = e.target.value; });
        const delBtn = document.createElement('button');
        delBtn.className = 'btn-del-layer';
        delBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>';
        delBtn.title = '删除此项';
        delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            state.boxes.splice(i, 1); state.selectedBoxIds.delete(box.id);
            renderLayers(); drawOverlay();
        });
        item.appendChild(nameInput); item.appendChild(delBtn);
        item.addEventListener('click', (e) => {
            if (e.target === nameInput) return;
            state.selectedBoxIds.clear(); state.selectedBoxIds.add(box.id);
            renderLayers(); drawOverlay();
        });
        els.layerList.appendChild(item);
    });
}
els.namingModeInput.addEventListener('change', renderLayers);

// ============================================================
// STEP 4: Export + Normalize
// ============================================================
/**
 * Crop one box from the source image.
 * If normalize is enabled, trim transparent pixels, unify to a square, center.
 */
async function cropBox(box, normTargetSize) {
    const src = state.imageData;
    if (!src) return null;

    const rx = Math.max(0, box.x - box.padding);
    const ry = Math.max(0, box.y - box.padding);
    const rw = Math.min(src.width - rx, box.width + box.padding * 2);
    const rh = Math.min(src.height - ry, box.height + box.padding * 2);

    const tmp = document.createElement('canvas');
    tmp.width = rw; tmp.height = rh;
    const tCtx = tmp.getContext('2d', { willReadFrequently: true });
    tCtx.drawImage(state.image, rx, ry, rw, rh, 0, 0, rw, rh);

    // Apply normalization if enabled
    const normalized = els.normalizeEnabled.checked
        ? normalizeCanvas(tmp, normTargetSize, parseInt(els.normPadding.value) || 0)
        : tmp;

    return new Promise(resolve => {
        normalized.toBlob(blob => resolve({ blob, name: box.name + '.png' }), 'image/png');
    });
}

function generateMetadata(normSize) {
    return JSON.stringify({
        sourceImage: els.fileInfo.textContent,
        exportTime: new Date().toISOString(),
        normalized: els.normalizeEnabled.checked,
        outputSize: els.normalizeEnabled.checked ? normSize + 'x' + normSize : 'original',
        padding: els.normalizeEnabled.checked ? parseInt(els.normPadding.value) : 0,
        icons: state.boxes.map(b => ({ id: b.id, name: b.name, x: b.x, y: b.y, width: b.width, height: b.height }))
    }, null, 2);
}

// Compute the normalization target size from all boxes
function computeNormTargetSize() {
    if (els.normSizeMode.value === 'fixed') {
        return parseInt(els.normFixedSize.value) || 256;
    }
    // Auto: use the largest bounding box dimension across all icons
    let maxDim = 0;
    for (const b of state.boxes) {
        maxDim = Math.max(maxDim, b.width, b.height);
    }
    return maxDim || 64;
}

els.btnExportAll.addEventListener('click', async () => {
    if (state.boxes.length === 0) return alert('没有可导出的图标');
    els.btnExportAll.textContent = '打包中...'; els.btnExportAll.disabled = true;
    const normSize = computeNormTargetSize();
    const zip = new JSZip();
    for (const box of state.boxes) {
        const res = await cropBox(box, normSize);
        if (res) zip.file(res.name, res.blob);
    }
    zip.file('metadata.json', generateMetadata(normSize));
    zip.generateAsync({ type: 'blob' }).then(content => {
        window.saveAs(content, 'icons_export.zip');
        els.btnExportAll.textContent = '打包导出全部 (ZIP)'; els.btnExportAll.disabled = false;
    });
});

els.btnExportSelected.addEventListener('click', async () => {
    if (state.selectedBoxIds.size === 0) return alert('请先选中一个图标');
    const normSize = computeNormTargetSize();
    for (const id of state.selectedBoxIds) {
        const box = state.boxes.find(b => b.id === id);
        if (box) { const res = await cropBox(box, normSize); if (res) window.saveAs(res.blob, res.name); }
    }
});
