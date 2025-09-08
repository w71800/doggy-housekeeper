require("dotenv").config()
const { Client } = require("@notionhq/client")

// 初始化 Notion 客戶端，加入錯誤處理
let notion;
try {
  if (!process.env.NOTION_SECRET) {
    throw new Error('NOTION_SECRET 環境變數未設置');
  }
  notion = new Client({ auth: process.env.NOTION_SECRET });
  console.log('✅ Notion 客戶端初始化成功');
} catch (error) {
  console.error('❌ Notion 客戶端初始化失敗:', error.message);
  throw error;
}

// 重試機制配置
const RETRY_CONFIG = {
  maxRetries: 3,
  baseDelay: 1000, // 1秒
  maxDelay: 10000  // 10秒
};

// 重試函數
async function withRetry(operation, operationName, maxRetries = RETRY_CONFIG.maxRetries) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      console.error(`❌ ${operationName} 第 ${attempt} 次嘗試失敗:`, error.message);
      
      // 如果是最後一次嘗試，直接拋出錯誤
      if (attempt === maxRetries) {
        throw new Error(`${operationName} 在 ${maxRetries} 次嘗試後仍然失敗: ${error.message}`);
      }
      
      // 計算延遲時間（指數退避）
      const delay = Math.min(
        RETRY_CONFIG.baseDelay * Math.pow(2, attempt - 1),
        RETRY_CONFIG.maxDelay
      );
      
      console.log(`⏳ ${delay}ms 後進行第 ${attempt + 1} 次重試...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}


// 回傳最新一行的 Row
const getLastestRow = async () => {
  return await withRetry(async () => {
    // 驗證必要的環境變數
    if (!process.env.NOTION_ID) {
      throw new Error('NOTION_ID 環境變數未設置');
    }

    console.log('🔍 正在查詢 Notion 資料庫...');
    const response = await notion.databases.query({ 
      database_id: process.env.NOTION_ID,
      sorts: [
        {
          timestamp: 'created_time',
          direction: 'descending'
        }
      ],
      page_size: 1
    });

    const rows = response.results;
    
    if (rows.length === 0) {
      console.log('📝 Notion 資料庫為空，回傳空陣列');
      return rows;
    }

    const latestRow = rows[0];
    console.log('✅ 成功取得最新資料行');
    
    // 驗證資料結構
    if (!latestRow.properties || !latestRow.properties.previous || !latestRow.properties.result) {
      console.warn('⚠️ 資料行結構不完整，可能影響系統運作');
    }

    return latestRow;
  }, 'Notion 資料查詢');
}

const setRow = async (data) => {
  return await withRetry(async () => {
    // 輸入驗證
    if (!data) {
      throw new Error('setRow: 缺少必要的資料參數');
    }

    if (!data.previous || !data.routines) {
      throw new Error('setRow: 資料結構不完整，缺少 previous 或 routines');
    }

    // 驗證環境變數
    if (!process.env.NOTION_ID) {
      throw new Error('NOTION_ID 環境變數未設置');
    }

    console.log('💾 正在儲存資料到 Notion...');

    // 構建資料結構
    const schema = {
      parent: { database_id: process.env.NOTION_ID },
      properties: {
        title: {
          title: [
            {
              text: {
                content: `更新紀錄 - ${new Date().toLocaleString('zh-TW')}`
              }
            }
          ]
        },
        previous: {
          rich_text: [
            {
              text: {
                content: JSON.stringify(data.previous, null, 2)
              }
            }
          ]
        },
        result: {
          rich_text: [
            {
              text: {
                content: JSON.stringify(data.routines, null, 2)
              }
            }
          ]
        }
      }
    };

    // 驗證 JSON 序列化
    try {
      JSON.stringify(data.previous);
      JSON.stringify(data.routines);
    } catch (jsonError) {
      throw new Error(`JSON 序列化失敗: ${jsonError.message}`);
    }

    const result = await notion.pages.create(schema);
    console.log('✅ 成功儲存資料到 Notion');
    
    return result;
  }, 'Notion 資料儲存');
}

module.exports = { getLastestRow, setRow }

