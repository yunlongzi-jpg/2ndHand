// 清闲置换心愿 · 极简本地服务
// 作用：托管静态页面 + 提供共享预定接口（预定后所有人可见）
// 启动：node server.js   然后打开 http://localhost:8766
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 8766);
const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, 'reservations.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function readData() {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    return [];
  }
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); }
  catch (e) { return send(res, 400, { error: 'bad request' }); }

  // ---- 共享预定接口 ----
  if (url.pathname === '/api/reservations') {
    if (req.method === 'GET') {
      return send(res, 200, readData());
    }
    if (req.method === 'POST') {
      let raw = '';
      req.on('data', chunk => {
        raw += chunk;
        if (raw.length > 10000) req.destroy();
      });
      req.on('end', () => {
        let p;
        try { p = JSON.parse(raw); }
        catch (e) { return send(res, 400, { error: '数据格式错误' }); }
        if (!p.itemId || !p.name || !p.phone) {
          return send(res, 400, { error: '缺少必要字段' });
        }
        const data = readData();
        const exists = data.find(x => x.itemId === p.itemId);
        if (exists) {
          return send(res, 409, { error: '这件已经被预定了', reservation: exists });
        }
        const mine = data.find(x => x.phone === p.phone);
        if (mine) {
          return send(res, 409, { error: '你已经预定过一件了，取消后才能预定其他', reservation: mine });
        }
        const rec = {
          itemId: String(p.itemId).slice(0, 40),
          name: String(p.name).slice(0, 20),
          phone: String(p.phone).slice(0, 20),
          time: new Date().toISOString()
        };
        data.push(rec);
        writeData(data);
        return send(res, 200, { ok: true, reservation: rec });
      });
      return;
    }
    if (req.method === 'DELETE') {
      if (url.searchParams.get('all') === '1') {
        writeData([]);
        return send(res, 200, { ok: true, cleared: true });
      }
      const itemId = url.searchParams.get('itemId') || '';
      const phone = url.searchParams.get('phone') || '';
      if (!itemId || !phone) return send(res, 400, { error: '缺少参数' });
      const data = readData();
      const idx = data.findIndex(x => x.itemId === itemId && x.phone === phone);
      if (idx < 0) return send(res, 404, { error: '没有找到对应的预定' });
      const removed = data.splice(idx, 1)[0];
      writeData(data);
      return send(res, 200, { ok: true, removed: removed });
    }
    return send(res, 405, { error: 'method not allowed' });
  }

  // ---- 静态文件 ----
  let rel;
  try { rel = decodeURIComponent(url.pathname); }
  catch (e) { rel = url.pathname; }
  rel = rel.replace(/^[/\\]+/, '') || 'index.html';
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT)) {
    return send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
  }
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    res.end(buf);
  });
});

server.listen(PORT, () => {
  console.log('清闲置换心愿已启动: http://localhost:' + PORT);
  console.log('预定数据保存在: ' + DATA_FILE);
});
