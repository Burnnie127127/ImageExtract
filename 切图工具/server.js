const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const crypto = require('crypto');

const PORT = 8099;
const WORKSPACE = path.resolve(__dirname);

const MIME = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/api/remove-bg') {
        let body = '';
        req.on('data', chunk => body += chunk.toString());
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                if (!data.image_base64_raw) {
                    res.writeHead(400);
                    return res.end(JSON.stringify({ error: 'Missing image_base64_raw' }));
                }

                // Write base64 to temp file
                const base64Data = data.image_base64_raw;
                const buffer = Buffer.from(base64Data, 'base64');
                const uuid = crypto.randomUUID();
                const inPath = path.join(WORKSPACE, `tmp_in_${uuid}.png`);
                const outPath = path.join(WORKSPACE, `tmp_in_${uuid}_nobg.png`); // The script outputs _nobg by default if no -o, but we can supply -o
                
                fs.writeFileSync(inPath, buffer);

                const scriptPath = path.join(WORKSPACE, 'skills', 'scripts', 'bg_remove.py');
                const cmd = `python3 "${scriptPath}" remove "${inPath}" -o "${outPath}"`;
                
                console.log(`Executing background removal...`);
                exec(cmd, (error, stdout, stderr) => {
                    fs.unlinkSync(inPath); // Cleanup input
                    
                    if (error) {
                        console.error('bg_remove.py error:', stderr || error.message);
                        if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
                        res.writeHead(500);
                        return res.end(JSON.stringify({ error: 'Background removal failed' }));
                    }

                    if (fs.existsSync(outPath)) {
                        const outBuffer = fs.readFileSync(outPath);
                        fs.unlinkSync(outPath); // Cleanup output
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({
                            image_base64_raw: outBuffer.toString('base64')
                        }));
                    } else {
                        res.writeHead(500);
                        res.end(JSON.stringify({ error: 'Output file not generated' }));
                    }
                });
            } catch (err) {
                res.writeHead(500);
                res.end(JSON.stringify({ error: err.message }));
            }
        });
        return;
    }

    const filePath = path.join(WORKSPACE, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
    const ext = path.extname(filePath);
    const mime = MIME[ext] || 'application/octet-stream';

    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            return res.end('Not Found');
        }
        res.writeHead(200, { 'Content-Type': mime });
        res.end(data);
    });
});

server.listen(PORT, '127.0.0.1', () => {
    console.log(`✅ 切图工具服务器运行中: http://localhost:${PORT}`);
});
