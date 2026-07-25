/* ============================================
   Lottie Resize Tool — Local Server
   Handles file saving to the output folder
   ============================================ */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3456;
const ROOT_DIR = __dirname;
const OUTPUT_DIR = path.join(ROOT_DIR, 'output');

// Ensure output directory exists
if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

// MIME types
const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    // POST /api/save — save file to output folder
    if (req.method === 'POST' && req.url === '/api/save') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
            try {
                const { filename, data } = JSON.parse(body);
                if (!filename || !data) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: '缺少文件名或数据' }));
                    return;
                }

                // Sanitize filename
                const safeName = path.basename(filename);
                const filePath = path.join(OUTPUT_DIR, safeName);

                fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');

                console.log(`✅ 已保存: ${filePath}`);

                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({
                    success: true,
                    path: filePath,
                    filename: safeName
                }));
            } catch (err) {
                console.error('❌ 保存失败:', err);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: err.message }));
            }
        });
        return;
    }

    // GET /api/list-output — list files in output folder
    if (req.method === 'GET' && req.url === '/api/list-output') {
        try {
            const files = fs.readdirSync(OUTPUT_DIR)
                .filter(f => f.endsWith('.json'))
                .map(f => {
                    const stat = fs.statSync(path.join(OUTPUT_DIR, f));
                    return {
                        name: f,
                        size: stat.size,
                        modified: stat.mtime.toISOString()
                    };
                })
                .sort((a, b) => new Date(b.modified) - new Date(a.modified));

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ files }));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
        }
        return;
    }

    // Static file serving
    let filePath = path.join(ROOT_DIR, req.url === '/' ? 'index.html' : req.url);
    const ext = path.extname(filePath);
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('404 Not Found');
            return;
        }
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(data);
    });
});

server.listen(PORT, () => {
    console.log('');
    console.log('  ╔══════════════════════════════════════════╗');
    console.log('  ║                                          ║');
    console.log(`  ║   🎬 Lottie Resize Tool                  ║`);
    console.log(`  ║   http://localhost:${PORT}                 ║`);
    console.log('  ║                                          ║');
    console.log(`  ║   📁 输出目录: ./output                   ║`);
    console.log('  ║                                          ║');
    console.log('  ╚══════════════════════════════════════════╝');
    console.log('');
});
