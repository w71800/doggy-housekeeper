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
    let { [routine]: value } = this.routines
    /**
     * TODO: 這邊設置的條件有點問題，應該是要確認當下為最後一個或 0 的時候才跳到 2（待測試）
     * 
     */
    if(routine == "廁所" && (value.now == 0 || value.now == (this.members.length - 1))) {
      value.now = 2  
    } else {
      if(value.pending == null) {
        value.now == this.members.length - 1 ? value.now = 0 : value.now += 1
      } else {
        value.now = value.pending
        value.pending = null
      }
    }

    await notion.setRow(this)
  }

  setTo(routine, index){
    let { [routine]: value } = this.routines
    if(routine == "廁所" && (value.now == 0 || value.now == 1)){
      return "failed"
    } else {
      value.pending = value.now
      value.now = index
      
      return true
    }
  }

  async init(){
    let lastRow = await notion.getLastestRow()
    
    if(lastRow.length == 0) return 
    let { previous, result: routines } = lastRow.properties

    this.previous = JSON.parse(previous.rich_text[0].plain_text)
    this.routines = JSON.parse(routines.rich_text[0].plain_text)
  }
}

let table = new Table()
// console.log(table.getNow("公區打掃"));

module.exports = table