/* ============================================
   Lottie Resize Tool — Application Logic
   ============================================ */

(function () {
    'use strict';

    // ---- Configuration ----
    const SERVER_URL = 'http://localhost:3456';

    // ---- State ----
    let lottieData = null;
    let originalWidth = 0;
    let originalHeight = 0;
    let aspectRatio = 1;
    let currentMode = 'dimensions'; // 'dimensions' | 'scale'
    let lottieAnimation = null;
    let resizedAnimation = null;
    let isPlaying = true;
    let serverOnline = false;
    let detectedWatermarks = [];

    // ---- DOM References ----
    const uploadSection = document.getElementById('uploadSection');
    const editorSection = document.getElementById('editorSection');
    const uploadZone = document.getElementById('uploadZone');
    const uploadButton = document.getElementById('uploadButton');
    const fileInput = document.getElementById('fileInput');
    const changeFileBtn = document.getElementById('changeFileBtn');
    const fileName = document.getElementById('fileName');
    const fileBadge = document.getElementById('fileBadge');
    const originalWidthEl = document.getElementById('originalWidth');
    const originalHeightEl = document.getElementById('originalHeight');
    const targetWidth = document.getElementById('targetWidth');
    const targetHeight = document.getElementById('targetHeight');
    const scaleValue = document.getElementById('scaleValue');
    const scaleResultSize = document.getElementById('scaleResultSize');
    const dimensionInputs = document.getElementById('dimensionInputs');
    const scaleInputs = document.getElementById('scaleInputs');
    const modeDimensions = document.getElementById('modeDimensions');
    const modeScale = document.getElementById('modeScale');
    const downloadBtn = document.getElementById('downloadBtn');
    const lottiePlayer = document.getElementById('lottiePlayer');
    const resizedLottiePlayer = document.getElementById('resizedLottiePlayer');
    const previewDimLabel = document.getElementById('previewDimLabel');
    const resizedDimLabel = document.getElementById('resizedDimLabel');
    const playPauseBtn = document.getElementById('playPauseBtn');
    const restartBtn = document.getElementById('restartBtn');
    const playIcon = document.getElementById('playIcon');
    const pauseIcon = document.getElementById('pauseIcon');
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toastMessage');
    const toastIconSuccess = document.getElementById('toastIconSuccess');
    const toastIconError = document.getElementById('toastIconError');
    const serverStatus = document.getElementById('serverStatus');

    // Tab Navigation
    const tabResize = document.getElementById('tabResize');
    const tabWatermark = document.getElementById('tabWatermark');
    const panelResize = document.getElementById('panelResize');
    const panelWatermark = document.getElementById('panelWatermark');
    const watermarkBadge = document.getElementById('watermarkBadge');

    // Watermark
    const scanWatermarkBtn = document.getElementById('scanWatermarkBtn');
    const watermarkResults = document.getElementById('watermarkResults');
    const watermarkList = document.getElementById('watermarkList');
    const resultsCount = document.getElementById('resultsCount');
    const selectAllBtn = document.getElementById('selectAllBtn');
    const removeWatermarkBtn = document.getElementById('removeWatermarkBtn');
    const noWatermark = document.getElementById('noWatermark');

    // ---- Server Status Check ----
    async function checkServer() {
        try {
            const res = await fetch(`${SERVER_URL}/api/list-output`, { signal: AbortSignal.timeout(2000) });
            if (res.ok) {
                serverOnline = true;
                serverStatus.querySelector('.status-dot').className = 'status-dot online';
                serverStatus.querySelector('.status-text').textContent = '服务器已连接';
            } else {
                setServerOffline();
            }
        } catch {
            setServerOffline();
        }
    }

    function setServerOffline() {
        serverOnline = false;
        serverStatus.querySelector('.status-dot').className = 'status-dot offline';
        serverStatus.querySelector('.status-text').textContent = '服务器未连接';
    }

    // Check server on load and periodically
    checkServer();
    setInterval(checkServer, 10000);

    // ---- Upload Handling ----
    uploadZone.addEventListener('click', () => fileInput.click());
    uploadButton.addEventListener('click', (e) => {
        e.stopPropagation();
        fileInput.click();
    });
    changeFileBtn.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) handleFile(file);
    });

    // Drag & Drop
    uploadZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadZone.classList.add('drag-over');
    });

    uploadZone.addEventListener('dragleave', () => {
        uploadZone.classList.remove('drag-over');
    });

    uploadZone.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadZone.classList.remove('drag-over');
        const file = e.dataTransfer.files[0];
        if (file && file.name.endsWith('.json')) {
            handleFile(file);
        } else {
            showToast('请上传 .json 格式的 Lottie 文件', 'error');
        }
    });

    function handleFile(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                lottieData = JSON.parse(e.target.result);

                // Extract dimensions
                originalWidth = lottieData.w || 0;
                originalHeight = lottieData.h || 0;
                aspectRatio = originalWidth / originalHeight;

                // Update UI
                fileName.textContent = file.name;
                fileBadge.textContent = `${originalWidth}×${originalHeight}`;
                originalWidthEl.textContent = originalWidth;
                originalHeightEl.textContent = originalHeight;
                previewDimLabel.textContent = `原始: ${originalWidth}×${originalHeight}`;

                // Default target to original size
                targetWidth.value = originalWidth;
                targetHeight.value = originalHeight;

                // Reset watermark state
                detectedWatermarks = [];
                watermarkResults.classList.add('hidden');
                noWatermark.classList.add('hidden');
                watermarkBadge.classList.add('hidden');

                // Show editor, switch to resize tab
                uploadSection.classList.add('hidden');
                editorSection.classList.remove('hidden');
                switchTab('resize');

                // Play Lottie preview
                loadPreview();
                updateResizedPreview();

            } catch (err) {
                showToast('文件解析失败，请确保是有效的 Lottie JSON 文件', 'error');
                console.error('Parse error:', err);
            }
        };
        reader.readAsText(file);
    }

    // ---- Tab Switching ----
    tabResize.addEventListener('click', () => switchTab('resize'));
    tabWatermark.addEventListener('click', () => switchTab('watermark'));

    function switchTab(tab) {
        tabResize.classList.toggle('active', tab === 'resize');
        tabWatermark.classList.toggle('active', tab === 'watermark');
        panelResize.classList.toggle('hidden', tab !== 'resize');
        panelWatermark.classList.toggle('hidden', tab !== 'watermark');
    }

    // ---- Lottie Preview ----
    function loadPreview() {
        if (lottieAnimation) {
            lottieAnimation.destroy();
        }
        lottiePlayer.innerHTML = '';

        lottieAnimation = lottie.loadAnimation({
            container: lottiePlayer,
            renderer: 'svg',
            loop: true,
            autoplay: true,
            animationData: JSON.parse(JSON.stringify(lottieData))
        });

        isPlaying = true;
        playIcon.classList.add('hidden');
        pauseIcon.classList.remove('hidden');
    }

    function updateResizedPreview() {
        const tw = parseInt(targetWidth.value) || originalWidth;
        const th = parseInt(targetHeight.value) || originalHeight;

        resizedDimLabel.textContent = `目标: ${tw}×${th}`;

        if (resizedAnimation) {
            resizedAnimation.destroy();
        }
        resizedLottiePlayer.innerHTML = '';

        // Create modified data for preview
        const resizedData = getResizedLottieData(tw, th);

        resizedAnimation = lottie.loadAnimation({
            container: resizedLottiePlayer,
            renderer: 'svg',
            loop: true,
            autoplay: isPlaying,
            animationData: resizedData
        });
    }

    // ---- Playback Controls ----
    playPauseBtn.addEventListener('click', () => {
        if (isPlaying) {
            if (lottieAnimation) lottieAnimation.pause();
            if (resizedAnimation) resizedAnimation.pause();
            playIcon.classList.remove('hidden');
            pauseIcon.classList.add('hidden');
        } else {
            if (lottieAnimation) lottieAnimation.play();
            if (resizedAnimation) resizedAnimation.play();
            playIcon.classList.add('hidden');
            pauseIcon.classList.remove('hidden');
        }
        isPlaying = !isPlaying;
    });

    restartBtn.addEventListener('click', () => {
        if (lottieAnimation) {
            lottieAnimation.goToAndPlay(0);
        }
        if (resizedAnimation) {
            resizedAnimation.goToAndPlay(0);
        }
        if (!isPlaying) {
            isPlaying = true;
            playIcon.classList.add('hidden');
            pauseIcon.classList.remove('hidden');
        }
    });

    // ---- Mode Switching ----
    modeDimensions.addEventListener('click', () => switchMode('dimensions'));
    modeScale.addEventListener('click', () => switchMode('scale'));

    function switchMode(mode) {
        currentMode = mode;
        modeDimensions.classList.toggle('active', mode === 'dimensions');
        modeScale.classList.toggle('active', mode === 'scale');
        dimensionInputs.classList.toggle('hidden', mode !== 'dimensions');
        scaleInputs.classList.toggle('hidden', mode !== 'scale');

        if (mode === 'scale') {
            updateScaleResult();
        }
    }

    // ---- Dimension Inputs (Proportional) ----
    let isUpdating = false;

    targetWidth.addEventListener('input', () => {
        if (isUpdating) return;
        isUpdating = true;
        const w = parseInt(targetWidth.value);
        if (w > 0) {
            targetHeight.value = Math.round(w / aspectRatio);
        }
        isUpdating = false;
        debounceUpdatePreview();
    });

    targetHeight.addEventListener('input', () => {
        if (isUpdating) return;
        isUpdating = true;
        const h = parseInt(targetHeight.value);
        if (h > 0) {
            targetWidth.value = Math.round(h * aspectRatio);
        }
        isUpdating = false;
        debounceUpdatePreview();
    });

    // ---- Scale Input ----
    scaleValue.addEventListener('input', () => {
        updateScaleResult();
        const scale = parseFloat(scaleValue.value) / 100;
        if (scale > 0) {
            targetWidth.value = Math.round(originalWidth * scale);
            targetHeight.value = Math.round(originalHeight * scale);
        }

        document.querySelectorAll('.preset-btn').forEach(btn => {
            btn.classList.toggle('active', parseInt(btn.dataset.scale) === parseInt(scaleValue.value));
        });

        debounceUpdatePreview();
    });

    function updateScaleResult() {
        const scale = parseFloat(scaleValue.value) / 100;
        if (scale > 0) {
            const w = Math.round(originalWidth * scale);
            const h = Math.round(originalHeight * scale);
            scaleResultSize.textContent = `${w}×${h} px`;
        }
    }

    // Scale Presets
    document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            scaleValue.value = btn.dataset.scale;
            scaleValue.dispatchEvent(new Event('input'));
        });
    });

    // Size Presets
    document.querySelectorAll('.size-preset').forEach(btn => {
        btn.addEventListener('click', () => {
            const w = parseInt(btn.dataset.w);
            const h = parseInt(btn.dataset.h);

            if (Math.abs(aspectRatio - 1) < 0.01) {
                const size = Math.min(w, h);
                targetWidth.value = size;
                targetHeight.value = size;
            } else if (aspectRatio > 1) {
                targetWidth.value = w;
                targetHeight.value = Math.round(w / aspectRatio);
            } else {
                targetHeight.value = h;
                targetWidth.value = Math.round(h * aspectRatio);
            }

            debounceUpdatePreview();

            const scalePercent = Math.round((parseInt(targetWidth.value) / originalWidth) * 100);
            scaleValue.value = scalePercent;
            updateScaleResult();
            document.querySelectorAll('.preset-btn').forEach(pb => {
                pb.classList.toggle('active', parseInt(pb.dataset.scale) === scalePercent);
            });
        });
    });

    // Debounced preview update
    let previewTimeout = null;
    function debounceUpdatePreview() {
        clearTimeout(previewTimeout);
        previewTimeout = setTimeout(() => {
            updateResizedPreview();
        }, 300);
    }

    // ---- Resize Logic ----
    function getResizedLottieData(newWidth, newHeight) {
        const data = JSON.parse(JSON.stringify(lottieData));
        const scaleX = newWidth / data.w;
        const scaleY = newHeight / data.h;

        data.w = newWidth;
        data.h = newHeight;

        if (data.layers) {
            data.layers.forEach(layer => scaleLayer(layer, scaleX, scaleY));
        }

        if (data.assets) {
            data.assets.forEach(asset => {
                if (asset.layers) {
                    if (asset.w) asset.w = Math.round(asset.w * scaleX);
                    if (asset.h) asset.h = Math.round(asset.h * scaleY);
                    asset.layers.forEach(layer => scaleLayer(layer, scaleX, scaleY));
                }
            });
        }

        return data;
    }

    function scaleLayer(layer, scaleX, scaleY) {
        if (layer.ks) {
            if (layer.ks.p) scaleProperty(layer.ks.p, scaleX, scaleY, 'position');
            if (layer.ks.a) scaleProperty(layer.ks.a, scaleX, scaleY, 'position');
        }
        if (layer.shapes) {
            layer.shapes.forEach(shape => scaleShape(shape, scaleX, scaleY));
        }
        if (layer.masksProperties) {
            layer.masksProperties.forEach(mask => {
                if (mask.pt) scaleShapeProperty(mask.pt, scaleX, scaleY);
            });
        }
    }

    function scaleShape(shape, scaleX, scaleY) {
        switch (shape.ty) {
            case 'gr':
                if (shape.it) shape.it.forEach(item => scaleShape(item, scaleX, scaleY));
                break;
            case 'rc':
            case 'el':
                if (shape.p) scaleProperty(shape.p, scaleX, scaleY, 'position');
                if (shape.s) scaleProperty(shape.s, scaleX, scaleY, 'size');
                break;
            case 'sr':
                if (shape.p) scaleProperty(shape.p, scaleX, scaleY, 'position');
                if (shape.or) scalePropertyUniform(shape.or, Math.min(scaleX, scaleY));
                if (shape.ir) scalePropertyUniform(shape.ir, Math.min(scaleX, scaleY));
                break;
            case 'sh':
                if (shape.ks) scaleShapeProperty(shape.ks, scaleX, scaleY);
                break;
            case 'st':
                if (shape.w) scalePropertyUniform(shape.w, Math.min(scaleX, scaleY));
                break;
            case 'tr':
                if (shape.p) scaleProperty(shape.p, scaleX, scaleY, 'position');
                if (shape.a) scaleProperty(shape.a, scaleX, scaleY, 'position');
                break;
            case 'rd':
                if (shape.r) scalePropertyUniform(shape.r, Math.min(scaleX, scaleY));
                break;
            case 'fl':
            case 'gf':
            case 'gs':
                if (shape.s) scaleProperty(shape.s, scaleX, scaleY, 'position');
                if (shape.e) scaleProperty(shape.e, scaleX, scaleY, 'position');
                break;
        }
    }

    function scaleProperty(prop, scaleX, scaleY, type) {
        if (!prop) return;
        if (prop.a === 1 && prop.k) {
            if (Array.isArray(prop.k)) {
                prop.k.forEach(kf => {
                    if (kf.s) scaleValues(kf.s, scaleX, scaleY, type);
                    if (kf.e) scaleValues(kf.e, scaleX, scaleY, type);
                });
            }
        } else if (prop.k !== undefined) {
            if (Array.isArray(prop.k)) scaleValues(prop.k, scaleX, scaleY, type);
        }
    }

    function scalePropertyUniform(prop, scale) {
        if (!prop) return;
        if (prop.a === 1 && prop.k) {
            if (Array.isArray(prop.k)) {
                prop.k.forEach(kf => {
                    if (kf.s) { kf.s = Array.isArray(kf.s) ? kf.s.map(v => v * scale) : kf.s * scale; }
                    if (kf.e) { kf.e = Array.isArray(kf.e) ? kf.e.map(v => v * scale) : kf.e * scale; }
                });
            }
        } else if (prop.k !== undefined) {
            if (typeof prop.k === 'number') prop.k *= scale;
            else if (Array.isArray(prop.k)) prop.k = prop.k.map(v => v * scale);
        }
    }

    function scaleValues(values, scaleX, scaleY, type) {
        if (!Array.isArray(values)) return;
        if (type === 'position' || type === 'size') {
            if (values.length >= 1) values[0] *= scaleX;
            if (values.length >= 2) values[1] *= scaleY;
        }
    }

    function scaleShapeProperty(prop, scaleX, scaleY) {
        if (!prop) return;
        if (prop.a === 1 && prop.k) {
            if (Array.isArray(prop.k)) {
                prop.k.forEach(kf => {
                    if (kf.s && kf.s[0]) scalePathData(kf.s[0], scaleX, scaleY);
                    if (kf.e && kf.e[0]) scalePathData(kf.e[0], scaleX, scaleY);
                });
            }
        } else if (prop.k) {
            scalePathData(prop.k, scaleX, scaleY);
        }
    }

    function scalePathData(pd, scaleX, scaleY) {
        if (!pd) return;
        if (pd.v) pd.v.forEach(p => { if (p.length >= 1) p[0] *= scaleX; if (p.length >= 2) p[1] *= scaleY; });
        if (pd.i) pd.i.forEach(p => { if (p.length >= 1) p[0] *= scaleX; if (p.length >= 2) p[1] *= scaleY; });
        if (pd.o) pd.o.forEach(p => { if (p.length >= 1) p[0] *= scaleX; if (p.length >= 2) p[1] *= scaleY; });
    }

    // ======================================
    // ---- Watermark Detection & Removal ----
    // ======================================

    // ---- Layer NAME patterns (only match layer names, must be specific) ----
    const LAYER_NAME_PATTERNS = [
        // Exact platform watermark layer names
        { match: /lottiefiles/i, confidence: 'high', source: 'LottieFiles' },
        { match: /lottielab/i, confidence: 'high', source: 'Lottielab' },
        { match: /iconscout/i, confidence: 'high', source: 'IconScout' },
        { match: /unicons/i, confidence: 'high', source: 'Unicons/IconScout' },
        { match: /freepik/i, confidence: 'high', source: 'Freepik' },
        { match: /lordicon/i, confidence: 'high', source: 'Lordicon' },
        { match: /svgator/i, confidence: 'high', source: 'SVGator' },
        { match: /jitter/i, confidence: 'medium', source: 'Jitter' },
        // Generic watermark layer names
        { match: /watermark/i, confidence: 'high', source: 'Watermark' },
        { match: /^wm$/i, confidence: 'high', source: 'Watermark' },
        { match: /^wm[\s_-]/i, confidence: 'high', source: 'Watermark' },
        { match: /[\s_-]wm$/i, confidence: 'high', source: 'Watermark' },
    ];

    // ---- Text CONTENT patterns (match actual text inside text layers) ----
    const TEXT_CONTENT_PATTERNS = [
        // "Made with X" — the most common watermark format
        { match: /made\s+with/i, confidence: 'high', source: '制作工具水印' },
        { match: /made\s+in/i, confidence: 'high', source: '制作工具水印' },
        { match: /created\s+(with|in|by|using)/i, confidence: 'high', source: '创建工具水印' },
        { match: /built\s+with/i, confidence: 'high', source: '构建工具水印' },
        { match: /powered\s+by/i, confidence: 'high', source: 'Powered By 水印' },
        { match: /designed\s+(with|in|by|using)/i, confidence: 'medium', source: '设计工具水印' },
        { match: /generated\s+(with|by|using)/i, confidence: 'high', source: '生成工具水印' },
        { match: /exported\s+(from|with|by)/i, confidence: 'medium', source: '导出工具水印' },
        // Platform names in text content
        { match: /lottiefiles/i, confidence: 'high', source: 'LottieFiles' },
        { match: /lottielab/i, confidence: 'high', source: 'Lottielab' },
        { match: /iconscout/i, confidence: 'high', source: 'IconScout' },
        { match: /freepik/i, confidence: 'high', source: 'Freepik' },
        { match: /lordicon/i, confidence: 'high', source: 'Lordicon' },
        { match: /svgator/i, confidence: 'high', source: 'SVGator' },
        // Generic watermark text content
        { match: /watermark/i, confidence: 'high', source: 'Watermark' },
        { match: /trial\s*version/i, confidence: 'high', source: 'Trial 水印' },
        { match: /free\s*version/i, confidence: 'medium', source: '免费版水印' },
        { match: /upgrade\s*to/i, confidence: 'high', source: '付费提示水印' },
        { match: /licensed?\s*to/i, confidence: 'medium', source: 'License 水印' },
        // URLs as watermarks
        { match: /https?:\/\//i, confidence: 'medium', source: 'URL 水印' },
        { match: /www\./i, confidence: 'medium', source: 'URL 水印' },
    ];

    scanWatermarkBtn.addEventListener('click', () => {
        if (!lottieData) return;
        scanForWatermarks();
    });

    function scanForWatermarks() {
        detectedWatermarks = [];

        // Scan root layers
        if (lottieData.layers) {
            lottieData.layers.forEach((layer, index) => {
                analyzeLayer(layer, index, 'root');
            });
        }

        // Scan precomp asset layers
        if (lottieData.assets) {
            lottieData.assets.forEach(asset => {
                if (asset.layers) {
                    asset.layers.forEach((layer, index) => {
                        analyzeLayer(layer, index, `asset:${asset.id || 'unknown'}`);
                    });
                }
            });
        }

        // Also check metadata
        checkMetadataWatermarks();

        // Display results
        displayWatermarkResults();
    }

    /**
     * Extract all text content from a Lottie text layer.
     * Handles multiple text data formats used by different Lottie exporters.
     */
    function extractTextContent(layer) {
        const texts = [];
        if (!layer.t) return texts;

        // Format 1: layer.t.d.k is an array of keyframes with { s: { t: "text" } }
        if (layer.t.d && layer.t.d.k) {
            const kData = layer.t.d.k;
            if (Array.isArray(kData)) {
                kData.forEach(item => {
                    if (item.s && item.s.t) texts.push(item.s.t);
                });
            } else if (typeof kData === 'object' && kData.s && kData.s.t) {
                texts.push(kData.s.t);
            }
        }

        // Format 2: layer.t.d.k is a single object { s: { t: "text" } }
        if (layer.t.d && typeof layer.t.d === 'object' && !layer.t.d.k) {
            if (layer.t.d.s && layer.t.d.s.t) texts.push(layer.t.d.s.t);
        }

        // Format 3: Check document data directly
        if (layer.t.d && layer.t.d.k && !Array.isArray(layer.t.d.k) && typeof layer.t.d.k === 'object') {
            if (layer.t.d.k.s && layer.t.d.k.s.t) texts.push(layer.t.d.k.s.t);
        }

        return texts;
    }

    function analyzeLayer(layer, index, location) {
        const layerName = layer.nm || `Layer ${index}`;
        const layerType = getLayerTypeName(layer.ty);
        let found = false;

        // ---- Step 1: Check layer NAME against strict layer name patterns ----
        for (const pattern of LAYER_NAME_PATTERNS) {
            if (pattern.match.test(layerName)) {
                detectedWatermarks.push({
                    type: 'layer',
                    location: location,
                    index: index,
                    name: layerName,
                    layerType: layerType,
                    confidence: pattern.confidence,
                    source: pattern.source,
                    selected: pattern.confidence === 'high',
                    layer: layer
                });
                found = true;
                break;
            }
        }

        // ---- Step 2: Check text layer CONTENT for watermark text ----
        // This is the most important check - watermarks are usually text layers
        if (!found && layer.ty === 5) {
            const textContents = extractTextContent(layer);

            for (const textContent of textContents) {
                if (!textContent || textContent.trim().length === 0) continue;

                for (const pattern of TEXT_CONTENT_PATTERNS) {
                    if (pattern.match.test(textContent)) {
                        detectedWatermarks.push({
                            type: 'layer',
                            location: location,
                            index: index,
                            name: `"${textContent.trim()}" (${layerName})`,
                            layerType: '文本水印',
                            confidence: pattern.confidence,
                            source: pattern.source,
                            selected: pattern.confidence === 'high',
                            layer: layer
                        });
                        found = true;
                        break;
                    }
                }
                if (found) break;
            }

            // Also check the layer name against text content patterns
            // (some watermark layers have the watermark text as their layer name)
            if (!found) {
                for (const pattern of TEXT_CONTENT_PATTERNS) {
                    if (pattern.match.test(layerName)) {
                        detectedWatermarks.push({
                            type: 'layer',
                            location: location,
                            index: index,
                            name: layerName,
                            layerType: '文本水印',
                            confidence: pattern.confidence,
                            source: pattern.source,
                            selected: pattern.confidence === 'high',
                            layer: layer
                        });
                        found = true;
                        break;
                    }
                }
            }
        }

        // ---- Step 3: Check hidden text layers ----
        if (!found && layer.hd === true && layer.ty === 5) {
            const textContents = extractTextContent(layer);
            const textPreview = textContents.length > 0 ? `: "${textContents[0].trim()}"` : '';
            detectedWatermarks.push({
                type: 'layer',
                location: location,
                index: index,
                name: `${layerName}${textPreview}`,
                layerType: '隐藏文本层',
                confidence: 'medium',
                source: '隐藏文本',
                selected: false,
                layer: layer
            });
        }
    }

    function checkMetadataWatermarks() {
        // Check for watermark markers in metadata
        if (lottieData.meta) {
            const meta = lottieData.meta;
            if (meta.g && typeof meta.g === 'string') {
                for (const pattern of TEXT_CONTENT_PATTERNS) {
                    if (pattern.match.test(meta.g)) {
                        detectedWatermarks.push({
                            type: 'metadata',
                            name: `元数据: ${meta.g}`,
                            layerType: '生成器信息',
                            confidence: 'low',
                            source: pattern.source,
                            selected: false
                        });
                        break;
                    }
                }
            }
        }
    }

    function getLayerTypeName(type) {
        const types = {
            0: '预合成', 1: '固态层', 2: '图片', 3: '空对象',
            4: '形状', 5: '文本', 6: '音频', 13: '相机'
        };
        return types[type] || `类型${type}`;
    }

    function getStaticValue(prop) {
        if (!prop) return null;
        if (prop.a === 0 || prop.a === undefined) {
            return typeof prop.k === 'number' ? prop.k : null;
        }
        return null;
    }

    function displayWatermarkResults() {
        watermarkList.innerHTML = '';

        if (detectedWatermarks.length === 0) {
            watermarkResults.classList.add('hidden');
            noWatermark.classList.remove('hidden');
            watermarkBadge.classList.add('hidden');
            return;
        }

        noWatermark.classList.add('hidden');
        watermarkResults.classList.remove('hidden');
        watermarkBadge.textContent = detectedWatermarks.length;
        watermarkBadge.classList.remove('hidden');
        resultsCount.textContent = `检测到 ${detectedWatermarks.length} 个可疑水印图层`;

        detectedWatermarks.forEach((wm, idx) => {
            const item = document.createElement('div');
            item.className = `watermark-item${wm.selected ? ' selected' : ''}`;
            item.dataset.index = idx;

            item.innerHTML = `
                <div class="watermark-checkbox">
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                        <path d="M2.5 6L5 8.5L9.5 3.5" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                </div>
                <div class="watermark-item-info">
                    <div class="watermark-item-name">${escapeHtml(wm.name)}</div>
                    <div class="watermark-item-detail">${wm.layerType} · ${wm.source}</div>
                </div>
                <span class="watermark-item-tag ${wm.confidence}">${
                    wm.confidence === 'high' ? '高可能' :
                    wm.confidence === 'medium' ? '中可能' : '低可能'
                }</span>
            `;

            item.addEventListener('click', () => {
                wm.selected = !wm.selected;
                item.classList.toggle('selected', wm.selected);
            });

            watermarkList.appendChild(item);
        });
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    // Select All
    selectAllBtn.addEventListener('click', () => {
        const allSelected = detectedWatermarks.every(wm => wm.selected);
        detectedWatermarks.forEach(wm => { wm.selected = !allSelected; });
        document.querySelectorAll('.watermark-item').forEach(item => {
            const idx = parseInt(item.dataset.index);
            item.classList.toggle('selected', detectedWatermarks[idx].selected);
        });
    });

    // Remove selected watermarks
    removeWatermarkBtn.addEventListener('click', () => {
        const toRemove = detectedWatermarks.filter(wm => wm.selected);
        if (toRemove.length === 0) {
            showToast('请先选择要移除的水印图层', 'error');
            return;
        }

        let removedCount = 0;

        // Remove from root layers
        toRemove.forEach(wm => {
            if (wm.type === 'layer' && wm.location === 'root' && lottieData.layers) {
                const idx = lottieData.layers.indexOf(wm.layer);
                if (idx !== -1) {
                    lottieData.layers.splice(idx, 1);
                    removedCount++;
                }
            }
        });

        // Remove from asset layers
        toRemove.forEach(wm => {
            if (wm.type === 'layer' && wm.location && wm.location.startsWith('asset:') && lottieData.assets) {
                const assetId = wm.location.replace('asset:', '');
                const asset = lottieData.assets.find(a => (a.id || 'unknown') === assetId);
                if (asset && asset.layers) {
                    const idx = asset.layers.indexOf(wm.layer);
                    if (idx !== -1) {
                        asset.layers.splice(idx, 1);
                        removedCount++;
                    }
                }
            }
        });

        // Remove metadata watermarks
        toRemove.forEach(wm => {
            if (wm.type === 'metadata' && lottieData.meta) {
                delete lottieData.meta.g;
                removedCount++;
            }
        });

        showToast(`已移除 ${removedCount} 个水印图层`, 'success');

        // Refresh preview
        loadPreview();
        updateResizedPreview();

        // Re-scan
        scanForWatermarks();
    });

    // ---- Save to Output ----
    downloadBtn.addEventListener('click', async () => {
        if (!lottieData) return;

        const tw = parseInt(targetWidth.value) || originalWidth;
        const th = parseInt(targetHeight.value) || originalHeight;
        const resizedData = getResizedLottieData(tw, th);

        const originalName = fileName.textContent.replace('.json', '');
        const outputName = `${originalName}_${tw}x${th}.json`;

        if (serverOnline) {
            // Save via server to output folder
            try {
                const res = await fetch(`${SERVER_URL}/api/save`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ filename: outputName, data: resizedData })
                });

                const result = await res.json();
                if (result.success) {
                    showToast(`✅ 已保存到 output/${result.filename}`, 'success');
                } else {
                    showToast(`保存失败: ${result.error}`, 'error');
                }
            } catch (err) {
                showToast('服务器连接失败，正在下载到浏览器...', 'error');
                fallbackDownload(resizedData, outputName);
            }
        } else {
            // Fallback: browser download
            fallbackDownload(resizedData, outputName);
            showToast(`已下载 ${outputName}（启动 node server.js 可直接保存到 output 文件夹）`, 'success');
        }
    });

    function fallbackDownload(data, filename) {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // ---- Toast ----
    let toastTimeout = null;
    function showToast(message, type = 'success') {
        toastMessage.textContent = message;
        toastIconSuccess.classList.toggle('hidden', type !== 'success');
        toastIconError.classList.toggle('hidden', type !== 'error');
        toast.classList.remove('hidden');
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            toast.classList.add('hidden');
        }, 3500);
    }

})();
