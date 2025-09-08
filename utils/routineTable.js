const notion = require("./notion")

class Table {
  constructor(){
    // 驗證成員陣列
    this.members = ["嗙", "草", "肥", "星"];
    if (!Array.isArray(this.members) || this.members.length === 0) {
      throw new Error('成員列表不能為空');
    }

    // 初始化輪值表，加入驗證
    this.routines = {
      "垃圾": { type: "垃圾處理", pending: null, now: 2 },
      "回收": { type: "垃圾處理", pending: null, now: 3 },
      "廁所": { type: "公區打掃", pending: null, now: 3 },
      "客廳": { type: "公區打掃", pending: null, now: 3 },
      "餐廳": { type: "公區打掃", pending: null, now: 1 },
      "廚房": { type: "公區打掃", pending: null, now: 0 },
      "陽台": { type: "公區打掃", pending: null, now: 0 },
    };

    // 驗證初始輪值表設定
    this.validateRoutines();
    
    this.previous = null;
    
    console.log('✅ 輪值表初始化完成');
    
    // 以遞迴的手法來幫整個物件加上 proxy
    function createProxyForObject(obj, handler) {
      if (typeof obj !== 'object' || obj === null) {
        return obj;
      }
    
      const proxy = new Proxy(obj, handler);
    
      for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
          obj[key] = createProxyForObject(obj[key], handler);
        }
      }
    
      return proxy;
    }
    const handler = {
      set: (target, prop, value, receiver) => {
        if(prop == "now" || prop == "pending"){
          this.previous = JSON.parse(JSON.stringify(this.routines))

          // 並將 previous 的值寫入到 Google sheet 中
        }
        return Reflect.set(target, prop, value, receiver);
      }
    }
    this.routines = createProxyForObject(this.routines, handler);
  }

  // 驗證輪值表設定的方法
  validateRoutines() {
    for (const [routineName, routineData] of Object.entries(this.routines)) {
      // 檢查基本結構
      if (!routineData.type || typeof routineData.now !== 'number') {
        throw new Error(`輪值項目 "${routineName}" 的結構不正確`);
      }

      // 檢查成員索引是否有效
      if (routineData.now < 0 || routineData.now >= this.members.length) {
        console.warn(`⚠️ 輪值項目 "${routineName}" 的成員索引 ${routineData.now} 超出範圍，將重設為 0`);
        routineData.now = 0;
      }

      // 檢查 pending 索引
      if (routineData.pending !== null && 
          (routineData.pending < 0 || routineData.pending >= this.members.length)) {
        console.warn(`⚠️ 輪值項目 "${routineName}" 的待定索引無效，將清除`);
        routineData.pending = null;
      }
    }
  }
  /**
   * @param {string} routine
   * @returns {object} ```{ routine1: nowIndex, routine2: nowIndex }```
   */
  getNow(routine){
    try {
      // 輸入驗證
      if (!routine || typeof routine !== 'string') {
        throw new Error('getNow: 輪值項目名稱不能為空');
      }

      if (routine !== "垃圾處理" && routine !== "公區打掃") {
        // 檢查單一輪值項目是否存在
        if (!this.routines[routine]) {
          throw new Error(`getNow: 找不到輪值項目 "${routine}"`);
        }
        
        const { [routine]: { now } } = this.routines;
        
        // 驗證索引有效性
        if (now < 0 || now >= this.members.length) {
          console.error(`❌ 輪值項目 "${routine}" 的索引 ${now} 無效`);
          return { [routine]: 0 }; // 回傳安全預設值
        }
        
        return { [routine]: now };
      } else {
        // 處理類型查詢
        const target = Object.entries(this.routines).filter(item => item[1].type === routine);
        
        if (target.length === 0) {
          console.warn(`⚠️ 找不到類型為 "${routine}" 的輪值項目`);
          return {};
        }
        
        const entries = target.map(([key, value]) => {
          // 驗證每個項目的索引
          const safeIndex = (value.now < 0 || value.now >= this.members.length) ? 0 : value.now;
          return [key, safeIndex];
        });
        
        return Object.fromEntries(entries);
      }
    } catch (error) {
      console.error('❌ getNow 執行錯誤:', error.message);
      return {};
    }
  }

  async setNext(routine){
    try {
      // 輸入驗證
      if (!routine || typeof routine !== 'string') {
        throw new Error('setNext: 輪值項目名稱不能為空');
      }

      if (!this.routines[routine]) {
        throw new Error(`setNext: 找不到輪值項目 "${routine}"`);
      }

      const value = this.routines[routine];
      console.log(`🔄 正在切換 "${routine}" 的輪值...`);

      // 廁所的特殊邏輯：跳過索引 0 和 1（嗙和草）
      if(routine === "廁所" && (value.now === 0 || value.now === (this.members.length - 1))) {
        value.now = 2;
        console.log(`🚽 廁所輪值特殊處理：跳到索引 ${value.now} (${this.members[value.now]})`);
      } else {
        if(value.pending === null) {
          // 正常輪值邏輯
          const oldIndex = value.now;
          value.now = value.now === this.members.length - 1 ? 0 : value.now + 1;
          console.log(`👥 "${routine}" 從 ${this.members[oldIndex]} 輪值到 ${this.members[value.now]}`);
        } else {
          // 使用待定的輪值
          const oldIndex = value.now;
          value.now = value.pending;
          value.pending = null;
          console.log(`🔀 "${routine}" 使用待定輪值：從 ${this.members[oldIndex]} 切換到 ${this.members[value.now]}`);
        }
      }

      // 驗證新的索引值
      if (value.now < 0 || value.now >= this.members.length) {
        console.error(`❌ 輪值後的索引 ${value.now} 無效，重設為 0`);
        value.now = 0;
      }

      // 儲存到 Notion
      await notion.setRow(this);
      console.log(`✅ "${routine}" 輪值更新完成`);
      
    } catch (error) {
      console.error(`❌ setNext 執行錯誤 (${routine}):`, error.message);
      throw error; // 重新拋出錯誤，讓上層處理
    }
  }

  setTo(routine, index){
    try {
      // 輸入驗證
      if (!routine || typeof routine !== 'string') {
        throw new Error('setTo: 輪值項目名稱不能為空');
      }

      if (typeof index !== 'number' || index < 0 || index >= this.members.length) {
        throw new Error(`setTo: 成員索引 ${index} 無效，應該在 0-${this.members.length - 1} 之間`);
      }

      if (!this.routines[routine]) {
        throw new Error(`setTo: 找不到輪值項目 "${routine}"`);
      }

      const value = this.routines[routine];

      // 廁所的特殊邏輯：不能設定給索引 0 或 1
      if(routine === "廁所" && (value.now === 0 || value.now === 1)){
        console.warn(`⚠️ 廁所不能指派給 ${this.members[0]} 或 ${this.members[1]}`);
        return "failed";
      }

      // 儲存當前值為待定值，並設定新值
      value.pending = value.now;
      value.now = index;
      
      console.log(`🎯 "${routine}" 手動指派給 ${this.members[index]} (原: ${this.members[value.pending]})`);
      return true;
      
    } catch (error) {
      console.error(`❌ setTo 執行錯誤 (${routine}, ${index}):`, error.message);
      return "failed";
    }
  }

  async init(){
    try {
      console.log('🔄 正在初始化輪值表資料...');
      const lastRow = await notion.getLastestRow();
      
      if(!lastRow || lastRow.length === 0) {
        console.log('📝 Notion 中沒有歷史資料，使用預設設定');
        return;
      }

      // 驗證資料結構
      if (!lastRow.properties || !lastRow.properties.previous || !lastRow.properties.result) {
        console.warn('⚠️ Notion 資料結構不完整，使用預設設定');
        return;
      }

      const { previous, result: routines } = lastRow.properties;

      // 安全解析 JSON
      if (previous.rich_text && previous.rich_text[0] && previous.rich_text[0].plain_text) {
        try {
          this.previous = JSON.parse(previous.rich_text[0].plain_text);
          console.log('✅ 成功載入 previous 資料');
        } catch (parseError) {
          console.error('❌ 解析 previous 資料失敗:', parseError.message);
          this.previous = null;
        }
      }

      if (routines.rich_text && routines.rich_text[0] && routines.rich_text[0].plain_text) {
        try {
          const loadedRoutines = JSON.parse(routines.rich_text[0].plain_text);
          
          // 驗證載入的資料結構
          if (this.isValidRoutinesData(loadedRoutines)) {
            this.routines = loadedRoutines;
            this.validateRoutines(); // 重新驗證資料
            console.log('✅ 成功載入輪值表資料');
          } else {
            console.warn('⚠️ 載入的輪值表資料格式不正確，使用預設設定');
          }
        } catch (parseError) {
          console.error('❌ 解析輪值表資料失敗:', parseError.message);
        }
      }

    } catch (error) {
      console.error('❌ 初始化輪值表失敗:', error.message);
      console.log('🔧 將使用預設設定繼續運行');
      // 不拋出錯誤，讓系統使用預設設定繼續運行
    }
  }

  // 驗證輪值表資料格式
  isValidRoutinesData(data) {
    if (!data || typeof data !== 'object') return false;
    
    const requiredRoutines = ["垃圾", "回收", "廁所", "客廳", "餐廳", "廚房", "陽台"];
    
    for (const routine of requiredRoutines) {
      if (!data[routine] || 
          typeof data[routine].now !== 'number' || 
          !data[routine].type) {
        return false;
      }
    }
    
    return true;
  }
}

let table = new Table()
// console.log(table.getNow("公區打掃"));

module.exports = table