/**
 *  狗狗管家 LineBot - 家務輪值管理系統
 *  
 *  1. 一旦有更新狀態，就要發出一份備份訊息到群組，以防伺服器掛掉資料被刷新
 *  2. 全域錯誤處理確保系統穩定性
 * 
 * */ 

const express = require('express');
const line = require('@line/bot-sdk');
const dotenv = require('dotenv')
const table = require('./utils/routineTable')
const getResponse = require('./utils/getResponse')
const PORT = process.env.PORT || 3000;


const envFile = `.env.${process.env.NODE_ENV}` || '.env';

dotenv.config({ path: envFile });
console.log(`環境模式: ${process.env.NODE_ENV || 'production'}`);

// 驗證必要的環境變數
function validateEnvironment() {
  const requiredEnvVars = ['CHANNEL_ACCESS_TOKEN', 'CHANNEL_SECRET', 'NOTION_SECRET', 'NOTION_ID'];
  const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
  
  if (missingVars.length > 0) {
    console.error('❌ 缺少必要的環境變數:', missingVars.join(', '));
    process.exit(1);
  }
  console.log('✅ 環境變數驗證通過');
}

validateEnvironment();

// Line Bot 的設定
const lineConfig = {
  channelAccessToken: process.env.CHANNEL_ACCESS_TOKEN,
  channelSecret: process.env.CHANNEL_SECRET
};

console.log('Line Bot 設定完成');

// 初始化 Line Bot
const lineClient = new line.Client(lineConfig);

const app = express();

// 全域錯誤處理中介軟體
app.use((err, req, res, next) => {
  console.error('🚨 全域錯誤:', {
    message: err.message,
    stack: err.stack,
    timestamp: new Date().toISOString(),
    url: req.url,
    method: req.method
  });
  
  // 如果是 Line Bot 相關錯誤，回傳友善訊息
  if (req.path === '/webhook') {
    return res.status(500).json({
      error: '狗狗管家暫時無法回應，請稍後再試，汪汪！'
    });
  }
  
  res.status(500).json({
    error: '伺服器發生錯誤，請稍後再試'
  });
});

// 處理未捕獲的 Promise 拒絕
process.on('unhandledRejection', (reason, promise) => {
  console.error('🚨 未處理的 Promise 拒絕:', {
    reason,
    promise,
    timestamp: new Date().toISOString()
  });
});

// 處理未捕獲的異常
process.on('uncaughtException', (error) => {
  console.error('🚨 未捕獲的異常:', {
    message: error.message,
    stack: error.stack,
    timestamp: new Date().toISOString()
  });
  
  // 優雅關閉伺服器
  console.log('正在優雅關閉伺服器...');
  process.exit(1);
});

// 初始化資料表（加入錯誤處理）
async function initializeTable() {
  try {
    console.log('正在初始化資料表...');
    await table.init();
    console.log('✅ 資料表初始化完成');
  } catch (error) {
    console.error('❌ 資料表初始化失敗:', error.message);
    // 不要因為資料表初始化失敗就結束程序，讓系統繼續運行
  }
}

initializeTable();

// 處理 Line Bot 的訊息事件
app.post('/webhook', line.middleware(lineConfig), async (req, res) => {
  try {
    const results = await Promise.allSettled(
      req.body.events.map(handleEvent)
    );
    
    // 檢查是否有任何事件處理失敗
    const failures = results.filter(result => result.status === 'rejected');
    if (failures.length > 0) {
      console.warn('⚠️ 部分事件處理失敗:', failures.map(f => f.reason));
    }
    
    res.json({ status: 'ok', processed: results.length });
  } catch (err) {
    console.error('❌ Webhook 處理錯誤:', err);
    res.status(500).json({
      error: '狗狗管家暫時無法處理您的訊息，請稍後再試，汪汪！'
    });
  }
});

// 處理 Line Bot 的訊息事件
async function handleEvent(event) {
  try {
    // 只處理文字訊息
    if (event.type !== 'message' || event.message.type !== 'text') {
      return Promise.resolve(null);
    }

    const { text } = event.message;
    console.log(`📨 收到訊息: "${text}" (來自: ${event.source.userId || 'unknown'})`);
    
    // 輸入驗證
    if (!text || text.trim().length === 0) {
      console.warn('⚠️ 收到空白訊息');
      return Promise.resolve(null);
    }

    // 取得回應內容
    const response = getResponse(text.trim());
    
    if (!response) {
      console.log('💭 沒有找到對應的回應');
      return Promise.resolve(null);
    }

    // 發送回應
    await lineClient.replyMessage(event.replyToken, response);
    console.log('✅ 成功回應訊息');
    
  } catch (error) {
    console.error('❌ 處理事件時發生錯誤:', {
      error: error.message,
      stack: error.stack,
      event: event,
      timestamp: new Date().toISOString()
    });
    
    // 嘗試發送錯誤回應給用戶
    try {
      await lineClient.replyMessage(event.replyToken, {
        type: 'text',
        text: '汪汪！狗狗管家遇到了一些問題，請稍後再試～'
      });
    } catch (replyError) {
      console.error('❌ 無法發送錯誤回應:', replyError.message);
    }
    
    // 重新拋出錯誤，讓上層處理
    throw error;
  }
}

// 健康檢查端點
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'production'
  });
});

// 根路徑
app.get('/', (req, res) => {
  res.json({
    message: '狗狗管家 LineBot 正在運行中，汪汪！',
    timestamp: new Date().toISOString()
  });
});

// 啟動伺服器
const server = app.listen(PORT, () => {
  console.log(`🚀 狗狗管家伺服器已啟動，正在監聽埠號 ${PORT}`);
  console.log(`📅 啟動時間: ${new Date().toLocaleString('zh-TW')}`);
  console.log(`🌍 環境模式: ${process.env.NODE_ENV || 'production'}`);
});

// 優雅關閉處理
process.on('SIGTERM', () => {
  console.log('📡 收到 SIGTERM 信號，開始優雅關閉...');
  server.close(() => {
    console.log('✅ 伺服器已安全關閉');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('📡 收到 SIGINT 信號，開始優雅關閉...');
  server.close(() => {
    console.log('✅ 伺服器已安全關閉');
    process.exit(0);
  });
});
