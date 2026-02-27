require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const nodemailer = require('nodemailer');
const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const multer = require('multer');
const https = require('https');
const http = require('http');
const { createProxyMiddleware } = require('http-proxy-middleware');

const app = express();
const PORT = process.env.PORT || 3000;

// 数据目录：优先使用 DATA_DIR 环境变量（Render 持久磁盘挂载点），否则退回本地路径
const DATA_DIR = process.env.DATA_DIR || __dirname;

// 数据文件路径
const DATA_FILE = path.join(DATA_DIR, 'menu-data.json');

// 上传目录
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
if (!fsSync.existsSync(UPLOADS_DIR)) {
  fsSync.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// multer 配置
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('只允许上传图片文件'));
  }
});

// NVIDIA API 反向代理必须在 bodyParser 之前注册
// 否则 bodyParser 会消耗 POST 请求的 body 流，导致代理转发时请求体丢失（请求挂起）
// 前端将 VITE_TEXT_GENERATION_BASE_URL 设为相对路径 /api/nvidia/v1/
// 后端在此将请求转发到 https://integrate.api.nvidia.com/v1/
console.log('正在初始化 NVIDIA API 代理...');
app.use('/api/nvidia', (req, res, next) => {
  console.log(`[NVIDIA Proxy] ${req.method} ${req.path} - 代理中...`);
  next();
}, createProxyMiddleware({
  target: 'https://integrate.api.nvidia.com',
  changeOrigin: true,
  pathRewrite: { '^/api/nvidia': '' },
  on: {
    error: (err, req, res) => {
      console.error('NVIDIA 代理错误:', err.message);
      res.status(502).json({ error: '代理请求失败', detail: err.message });
    }
  }
}));
console.log('NVIDIA API 代理已初始化');

// 中间件（在代理之后注册，避免 bodyParser 提前消耗请求流）
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// 托管前端静态文件
app.use(express.static(path.join(__dirname, '../frontend')));

// 托管AI菜谱生成器（构建后的静态文件）
app.use('/ai', express.static(path.join(__dirname, '../aieat-main/dist')));

// 托管上传的图片
app.use('/uploads', express.static(UPLOADS_DIR));

// 测试路由 - 确认 /api 路由正常工作
app.get('/api/test', (req, res) => {
  res.json({ message: 'API 路由正常工作', timestamp: new Date().toISOString() });
});

// 初始菜谱数据
const defaultMenuItems = [
  { id: 1, name: '宫保鸡丁', category: '热菜', description: '经典川菜，鸡肉嫩滑，花生香脆', image: '🍗', ingredients: '鸡胸肉、花生米、干辣椒、花椒、葱姜蒜' },
  { id: 2, name: '麻婆豆腐', category: '热菜', description: '麻辣鲜香，豆腐嫩滑', image: '🥘', ingredients: '嫩豆腐、猪肉末、豆瓣酱、花椒粉、蒜苗' },
  { id: 3, name: '糖醋里脊', category: '热菜', description: '外酥里嫩，酸甜可口', image: '🍖', ingredients: '猪里脊肉、番茄酱、白糖、白醋、鸡蛋' },
  { id: 4, name: '西红柿鸡蛋', category: '热菜', description: '家常菜，营养美味', image: '🍳', ingredients: '西红柿、鸡蛋、葱花、盐、糖' },
  { id: 5, name: '清蒸鲈鱼', category: '海鲜', description: '新鲜鲈鱼，清蒸保持原味', image: '🐟', ingredients: '鲈鱼、葱姜、蒸鱼豉油、料酒' },
  { id: 6, name: '蒜蓉扇贝', category: '海鲜', description: '鲜嫩扇贝，蒜香浓郁', image: '🦪', ingredients: '扇贝、大蒜、粉丝、蒸鱼豉油' },
  { id: 7, name: '凉拌黄瓜', category: '凉菜', description: '清爽开胃，解腻佳品', image: '🥒', ingredients: '黄瓜、大蒜、香醋、生抽、香油' },
  { id: 8, name: '凉拌木耳', category: '凉菜', description: '爽脆可口，营养丰富', image: '🍄', ingredients: '黑木耳、黄瓜、胡萝卜、蒜末、香醋' },
  { id: 9, name: '蛋炒饭', category: '主食', description: '粒粒分明，香气四溢', image: '🍚', ingredients: '米饭、鸡蛋、葱花、盐、油' },
  { id: 10, name: '扬州炒饭', category: '主食', description: '配料丰富，营养均衡', image: '🍛', ingredients: '米饭、鸡蛋、火腿、虾仁、青豆、胡萝卜' },
  { id: 11, name: '紫菜蛋花汤', category: '汤品', description: '清淡鲜美，暖胃佳品', image: '🥣', ingredients: '紫菜、鸡蛋、虾皮、葱花、香油' },
  { id: 12, name: '排骨玉米汤', category: '汤品', description: '汤鲜味美，营养丰富', image: '🍲', ingredients: '排骨、玉米、胡萝卜、姜片、盐' }
];

// 从文件读取数据
async function loadMenuData() {
  try {
    const data = await fs.readFile(DATA_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    // 文件不存在或读取失败，使用默认数据并保存
    await saveMenuData(defaultMenuItems);
    return defaultMenuItems;
  }
}

// 保存数据到文件
async function saveMenuData(data) {
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

// 内存中的菜谱数据
let menuItems = [];

// 初始化数据
async function initializeData() {
  menuItems = await loadMenuData();
}

// 获取所有菜品
app.get('/api/menu', (req, res) => {
  res.json({
    success: true,
    data: menuItems
  });
});

// 获取菜品分类
app.get('/api/categories', (req, res) => {
  const categories = [...new Set(menuItems.map(item => item.category))];
  res.json({
    success: true,
    data: categories
  });
});

// 添加新菜品
app.post('/api/menu', async (req, res) => {
  try {
    const { name, category, description, image, ingredients } = req.body;
    
    if (!name || !category) {
      return res.status(400).json({
        success: false,
        message: '菜品名称和分类不能为空'
      });
    }

    const newItem = {
      id: Date.now(),
      name,
      category,
      description: description || '',
      image: image || '🍽️',
      ingredients: ingredients || ''
    };

    menuItems.push(newItem);
    await saveMenuData(menuItems);

    res.json({
      success: true,
      message: '菜品添加成功',
      data: newItem
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: '添加失败'
    });
  }
});

// 更新菜品
app.put('/api/menu/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, category, description, image, ingredients } = req.body;
    
    const index = menuItems.findIndex(item => item.id === parseInt(id));
    if (index === -1) {
      return res.status(404).json({
        success: false,
        message: '菜品不存在'
      });
    }

    menuItems[index] = {
      ...menuItems[index],
      name: name || menuItems[index].name,
      category: category || menuItems[index].category,
      description: description !== undefined ? description : menuItems[index].description,
      image: image || menuItems[index].image,
      ingredients: ingredients !== undefined ? ingredients : menuItems[index].ingredients
    };

    await saveMenuData(menuItems);

    res.json({
      success: true,
      message: '菜品更新成功',
      data: menuItems[index]
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: '更新失败'
    });
  }
});

// 删除菜品
app.delete('/api/menu/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const index = menuItems.findIndex(item => item.id === parseInt(id));
    
    if (index === -1) {
      return res.status(404).json({
        success: false,
        message: '菜品不存在'
      });
    }

    menuItems.splice(index, 1);
    await saveMenuData(menuItems);

    res.json({
      success: true,
      message: '菜品删除成功'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: '删除失败'
    });
  }
});

// 提交订单并发送邮件
app.post('/api/order', async (req, res) => {
  try {
    const { items, note, deliveryTime } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: '订单内容为空'
      });
    }

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.qq.com',
      port: parseInt(process.env.SMTP_PORT) || 465,
      secure: process.env.SMTP_PORT === '465' || true,
      auth: {
        user: process.env.SMTP_USER || 'your-email@qq.com',
        pass: process.env.SMTP_PASS || 'your-email-password'
      }
    });

    const itemsList = items.map(item => {
      const menuItem = menuItems.find(m => m.id === item.id);
      return `  - ${menuItem.name} x${item.quantity}${menuItem.ingredients ? '\n    原料：' + menuItem.ingredients : ''}`;
    }).join('\n');

    const mailContent = `
新订单通知！

订单详情：
${itemsList}

到家时间：${deliveryTime || '未指定'}
备注：${note || '无'}

下单时间：${new Date().toLocaleString('zh-CN')}
    `;

    await transporter.sendMail({
      from: process.env.SMTP_USER || 'your-email@qq.com',
      to: process.env.NOTIFY_EMAIL || 'your-email@qq.com',
      subject: `新订单 - ${new Date().toLocaleString('zh-CN')}`,
      text: mailContent
    });

    res.json({
      success: true,
      message: '订单提交成功，邮件已发送'
    });

  } catch (error) {
    console.error('订单处理错误:', error);
    res.status(500).json({
      success: false,
      message: '订单提交失败，请稍后重试'
    });
  }
});

// 从AI菜谱添加到菜单
app.post('/api/menu/from-ai', async (req, res) => {
  try {
    const { name, category, description, image, ingredients } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: '菜品名称不能为空'
      });
    }

    let finalImage = image || '🤖';

    // 如果图片是外部URL，下载并保存到本地
    if (finalImage.startsWith('http://') || finalImage.startsWith('https://')) {
      try {
        const savedPath = await downloadImage(finalImage);
        finalImage = savedPath;
      } catch (downloadError) {
        console.error('下载AI图片失败:', downloadError);
        finalImage = '🤖'; // 下载失败则用默认emoji
      }
    }

    const newItem = {
      id: Date.now(),
      name,
      category: category || 'AI推荐',
      description: description || '',
      image: finalImage,
      ingredients: ingredients || ''
    };

    menuItems.push(newItem);
    await saveMenuData(menuItems);

    res.json({
      success: true,
      message: '菜品已成功添加到菜单',
      data: newItem
    });
  } catch (error) {
    console.error('从AI添加菜品失败:', error);
    res.status(500).json({
      success: false,
      message: '添加失败'
    });
  }
});

// 下载远程图片并保存到本地
function downloadImage(url) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;
    const filename = `ai-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
    const filePath = path.join(UPLOADS_DIR, filename);
    const fileStream = fsSync.createWriteStream(filePath);

    protocol.get(url, (response) => {
      // 处理重定向
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        fileStream.close();
        fsSync.unlinkSync(filePath);
        return downloadImage(response.headers.location).then(resolve).catch(reject);
      }

      if (response.statusCode !== 200) {
        fileStream.close();
        fsSync.unlinkSync(filePath);
        return reject(new Error(`下载失败，状态码：${response.statusCode}`));
      }

      response.pipe(fileStream);
      fileStream.on('finish', () => {
        fileStream.close();
        resolve(`/uploads/${filename}`);
      });
    }).on('error', (err) => {
      fileStream.close();
      try { fsSync.unlinkSync(filePath); } catch (e) {}
      reject(err);
    });
  });
}

// 图片上传
app.post('/api/upload', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: '未收到图片文件' });
  }
  res.json({
    success: true,
    url: `/uploads/${req.file.filename}`
  });
});

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// AI菜谱应用的SPA路由兜底
app.get('/ai/*', (req, res) => {
  res.sendFile(path.join(__dirname, '../aieat-main/dist', 'index.html'));
});

// 兜底路由：所有非 API 请求返回前端 index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend', 'index.html'));
});

// 初始化并启动服务器
initializeData().then(() => {
  app.listen(PORT, () => {
    console.log(`服务器运行在 http://localhost:${PORT}`);
  });
});