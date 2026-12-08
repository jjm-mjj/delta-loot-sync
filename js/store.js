(function (window) {
  'use strict'

  var STORAGE_RECORDS_KEY = 'delta_loot_records_v1'
  var STORAGE_SYNC_KEY = 'delta_loot_github_sync_v1'
  var DEFAULT_SEASON_START = '2026-08-24'

  var state = {
    catalog: [],
    catalogMap: {},
    defaultRecords: null,
    records: null,
    priceMeta: null,
    syncConfig: null,
    lastSyncTime: null,
    syncStatus: 'idle',
    syncError: '',
    syncListeners: [],
    remoteSha: null
  }

  var autoPushTimer = null
  var pushInFlight = null
  var pushQueued = false

  /**
   * 解析 YYYY-MM-DD 为本地零点 Date 对象，避免时区偏移
   */
  function parseDate (dateStr) {
    var parts = String(dateStr).split('-')
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  }

  /**
   * 格式化 Date 为 YYYY-MM-DD
   */
  function formatDate (dateObj) {
    var y = dateObj.getFullYear()
    var m = String(dateObj.getMonth() + 1).padStart(2, '0')
    var d = String(dateObj.getDate()).padStart(2, '0')
    return y + '-' + m + '-' + d
  }

  /**
   * 格式化 Date 为 MM.DD
   */
  function formatShortDate (dateStr) {
    var parts = String(dateStr).split('-')
    return parts[1] + '.' + parts[2]
  }

  /**
   * 日期加减天数
   */
  function addDays (dateStr, offset) {
    var d = parseDate(dateStr)
    d.setDate(d.getDate() + offset)
    return formatDate(d)
  }

  /**
   * 获取任意日期所在自然周的周一 (YYYY-MM-DD)
   */
  function getWeekStart (dateStr) {
    var d = parseDate(dateStr)
    var day = d.getDay()
    var diff = day === 0 ? -6 : 1 - day
    d.setDate(d.getDate() + diff)
    return formatDate(d)
  }

  /**
   * 计算两个 YYYY-MM-DD 日期之间的天数差
   */
  function diffDays (startStr, endStr) {
    var s = parseDate(startStr)
    var e = parseDate(endStr)
    return Math.round((e.getTime() - s.getTime()) / 86400000)
  }

  /**
   * 深度克隆简单对象
   */
  function clone (obj) {
    return JSON.parse(JSON.stringify(obj))
  }

  /**
   * 获取本地记录最新日期，如果早于第14周则默认取2026-11-25
   */
  function getTodayStr () {
    return formatDate(new Date())
  }

  function isCatalogPriceEnabled () {
    return !!(state.priceMeta && state.priceMeta.showCatalogPrices === true)
  }

  /**
   * 计算物品当前有效显示价格（优先当日锁价 -> 手动改价 -> 实时行情开关）
   */
  function getEffectiveItemPrice (itemId, lockedUnitPrice) {
    if (lockedUnitPrice !== undefined && lockedUnitPrice !== null && Number(lockedUnitPrice) > 0) {
      return { price: Math.round(Number(lockedUnitPrice)), hasPrice: true, source: 'locked' }
    }
    var overrides = (state.records && state.records.priceOverrides) || {}
    if (overrides[itemId] !== undefined && Number(overrides[itemId]) > 0) {
      return { price: Math.round(Number(overrides[itemId])), hasPrice: true, source: 'override' }
    }
    var rawItem = state.catalogMap[itemId]
    if (isCatalogPriceEnabled() && rawItem && Number(rawItem.price) > 0) {
      return { price: Math.round(Number(rawItem.price)), hasPrice: true, source: 'catalog' }
    }
    if (rawItem && rawItem.isCustom && Number(rawItem.price) > 0) {
      return { price: Math.round(Number(rawItem.price)), hasPrice: true, source: 'custom' }
    }
    return { price: 0, hasPrice: false, source: 'none' }
  }

  /**
   * 重建图鉴索引表（包含官方图鉴 + 自定义物品 + 价格覆盖）
   */
  function rebuildCatalogMap () {
    var map = {}
    var overrides = (state.records && state.records.priceOverrides) || {}
    var customs = (state.records && state.records.customItems) || []
    var all = state.catalog.concat(customs)
    var catalogEnabled = isCatalogPriceEnabled()

    for (var i = 0; i < all.length; i++) {
      var item = clone(all[i])
      if (overrides[item.id] !== undefined && Number(overrides[item.id]) > 0) {
        item.price = Number(overrides[item.id])
        item.hasEffectivePrice = true
      } else {
        item.hasEffectivePrice = catalogEnabled || (!!item.isCustom && Number(item.price) > 0)
      }
      map[item.id] = item
    }
    state.catalogMap = map
  }

  function inferPagesRepo () {
    try {
      var loc = window.location
      if (!loc || !loc.hostname) return { owner: '', repo: '' }
      var host = String(loc.hostname)
      if (!/\.github\.io$/i.test(host)) return { owner: '', repo: '' }
      var owner = host.replace(/\.github\.io$/i, '')
      var segs = String(loc.pathname || '').split('/').filter(Boolean)
      return { owner: owner, repo: segs[0] || '' }
    } catch (e) {
      return { owner: '', repo: '' }
    }
  }

  function isCloudConfigured () {
    var cfg = state.syncConfig || loadSyncConfig()
    return Boolean(cfg && cfg.owner && cfg.repo && cfg.token)
  }

  function notifySyncStatus () {
    var snapshot = getSyncStatus()
    for (var i = 0; i < state.syncListeners.length; i++) {
      try {
        state.syncListeners[i](snapshot)
      } catch (e) {
        console.warn('同步状态回调异常:', e)
      }
    }
  }

  function onSyncStatusChange (fn) {
    if (typeof fn === 'function') {
      state.syncListeners.push(fn)
    }
  }

  function getSyncStatus () {
    var configured = isCloudConfigured()
    var status = state.syncStatus
    if (status === 'idle' && configured) {
      status = 'configured'
    }
    return {
      status: status,
      configured: configured,
      autoSync: !!(state.syncConfig && state.syncConfig.autoSync !== false),
      lastSyncTime: state.lastSyncTime,
      error: state.syncError || ''
    }
  }

  function scheduleCloudPush () {
    if (autoPushTimer) {
      window.clearTimeout(autoPushTimer)
    }
    autoPushTimer = window.setTimeout(function () {
      autoPushTimer = null
      syncToGitHub().catch(function () {})
    }, 800)
  }

  /**
   * 将当前记录持久化到 localStorage（并按配置防抖自动同步至云端）
   */
  function persistLocal (options) {
    var skipCloud = Boolean(options && options.skipCloudSync)
    if (!skipCloud && state.records) {
      state.records.updatedAt = new Date().toISOString()
    }
    try {
      window.localStorage.setItem(STORAGE_RECORDS_KEY, JSON.stringify(state.records))
    } catch (e) {
      console.warn('写入本地存储失败:', e)
    }
    rebuildCatalogMap()
    if (!skipCloud && isCloudConfigured() && state.syncConfig.autoSync !== false) {
      scheduleCloudPush()
    }
  }

  /**
   * 读取 GitHub 同步配置
   */
  function loadSyncConfig () {
    var inferred = inferPagesRepo()
    var fallback = {
      owner: inferred.owner,
      repo: inferred.repo,
      branch: 'main',
      path: 'data/records.json',
      token: '',
      autoSync: true
    }
    try {
      var raw = window.localStorage.getItem(STORAGE_SYNC_KEY)
      if (raw) {
        var parsed = JSON.parse(raw)
        state.syncConfig = {
          owner: (parsed.owner || inferred.owner || '').trim(),
          repo: (parsed.repo || inferred.repo || '').trim(),
          branch: (parsed.branch || 'main').trim() || 'main',
          path: (parsed.path || 'data/records.json').trim() || 'data/records.json',
          token: (parsed.token || '').trim(),
          autoSync: parsed.autoSync !== false
        }
      } else {
        state.syncConfig = fallback
      }
    } catch (e) {
      state.syncConfig = fallback
    }
    return state.syncConfig
  }

  /**
   * 保存 GitHub 同步配置
   */
  function saveSyncConfig (cfg) {
    state.syncConfig = {
      owner: (cfg.owner || '').trim(),
      repo: (cfg.repo || '').trim(),
      branch: (cfg.branch || 'main').trim() || 'main',
      path: (cfg.path || 'data/records.json').trim() || 'data/records.json',
      token: (cfg.token || '').trim(),
      autoSync: cfg.autoSync !== false
    }
    try {
      window.localStorage.setItem(STORAGE_SYNC_KEY, JSON.stringify(state.syncConfig))
    } catch (e) {
      console.warn('保存同步配置失败:', e)
    }
    if (isCloudConfigured() && state.syncStatus === 'idle') {
      state.syncStatus = 'configured'
    } else if (!isCloudConfigured()) {
      state.syncStatus = 'idle'
      state.syncError = ''
    }
    notifySyncStatus()
    return state.syncConfig
  }

  function mergeDefaultDayIntoLocal (localDay, defDay) {
    if (!defDay) return localDay
    if (!localDay) return clone(defDay)
    if ((localDay.officialLootValue === undefined || localDay.officialLootValue === null) && defDay.officialLootValue !== undefined) {
      localDay.officialLootValue = defDay.officialLootValue
    }
    if (!defDay.matches || !defDay.matches.length) return localDay

    var localMatches = Array.isArray(localDay.matches) ? localDay.matches.slice() : []
    var fpSet = {}
    for (var i = 0; i < localMatches.length; i++) {
      if (localMatches[i].fingerprint) fpSet[localMatches[i].fingerprint] = true
    }

    var addedItems = {}
    var hasNewMatch = false
    for (var j = 0; j < defDay.matches.length; j++) {
      var dm = defDay.matches[j]
      if (!dm.fingerprint || fpSet[dm.fingerprint]) continue
      fpSet[dm.fingerprint] = true
      localMatches.push(clone(dm))
      hasNewMatch = true
      var dItems = dm.items || []
      for (var k = 0; k < dItems.length; k++) {
        var it = dItems[k]
        addedItems[it.itemId] = (addedItems[it.itemId] || 0) + (Number(it.count) || 0)
      }
    }

    if (hasNewMatch) {
      localDay.matches = localMatches
      var curItemMap = {}
      var existingItems = Array.isArray(localDay.items) ? localDay.items : []
      for (var m = 0; m < existingItems.length; m++) {
        curItemMap[existingItems[m].itemId] = clone(existingItems[m])
      }
      Object.keys(addedItems).forEach(function (iid) {
        if (curItemMap[iid]) {
          curItemMap[iid].count = (Number(curItemMap[iid].count) || 0) + addedItems[iid]
        } else {
          curItemMap[iid] = { itemId: iid, count: addedItems[iid] }
        }
      })
      localDay.items = Object.keys(curItemMap).map(function (id) { return curItemMap[id] })
      if (defDay.combat && defDay.combat.matches && (!localDay.combat || (Number(localDay.combat.matches) || 0) < defDay.combat.matches)) {
        localDay.combat = localDay.combat || {}
        localDay.combat.matches = defDay.combat.matches
      }
    }
    return localDay
  }

  function applyLocalOrDefaultRecords () {
    var cached = null
    try {
      var raw = window.localStorage.getItem(STORAGE_RECORDS_KEY)
      if (raw) {
        cached = JSON.parse(raw)
      }
    } catch (e) {
      cached = null
    }

    if (cached && cached.dailyRecords) {
      state.records = cached
      Object.keys(state.defaultRecords.dailyRecords || {}).forEach(function (dKey) {
        var defDay = state.defaultRecords.dailyRecords[dKey]
        var curDay = state.records.dailyRecords[dKey]
        if (curDay && (curDay.officialLootValue === undefined || curDay.officialLootValue === null) && defDay.officialLootValue !== undefined) {
          curDay.officialLootValue = defDay.officialLootValue
        }
      })
      if (!state.records.priceResetV2) {
        state.records.priceOverrides = {}
        state.records.priceResetV2 = true
        persistLocal({ skipCloudSync: true })
      }
      // 智能合并：仅补充缺失日期与缺失指纹对局，不覆盖手动编辑过的财务/备注字段
      if ((state.records.dataVersion || 0) < (state.defaultRecords.dataVersion || 0)) {
        Object.keys(state.defaultRecords.dailyRecords || {}).forEach(function (dKey) {
          var defDay = state.defaultRecords.dailyRecords[dKey]
          state.records.dailyRecords[dKey] = mergeDefaultDayIntoLocal(state.records.dailyRecords[dKey], defDay)
        })
        state.records.dataVersion = state.defaultRecords.dataVersion
        persistLocal({ skipCloudSync: true })
      }
    } else {
      state.records = clone(state.defaultRecords)
      state.records.priceResetV2 = true
    }
  }

  /**
   * 初始化加载静态图鉴与战报数据（配置云同步后优先实时直拉云端最新数据）
   */
  function init () {
    loadSyncConfig()
    var fetchMeta = window.fetch('./data/price_meta.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null })
      .catch(function () { return null })

    return Promise.all([
      window.fetch('./data/catalog.json', { cache: 'no-store' }).then(function (r) { return r.json() }),
      window.fetch('./data/records.json', { cache: 'no-store' }).then(function (r) { return r.json() }),
      fetchMeta
    ]).then(function (results) {
      state.catalog = results[0] || []
      state.defaultRecords = results[1] || {
        version: 1,
        profile: { playerName: '烽火干员', seasonStart: DEFAULT_SEASON_START },
        customItems: [],
        priceOverrides: {},
        dailyRecords: {},
        historicalWeeks: {}
      }
      state.priceMeta = results[2] || null

      var postLoadPromise
      if (isCloudConfigured() && state.syncConfig.autoSync !== false) {
        postLoadPromise = pullFromGitHub().catch(function () {
          applyLocalOrDefaultRecords()
        })
      } else {
        applyLocalOrDefaultRecords()
        if (isCloudConfigured()) {
          state.syncStatus = 'configured'
        }
        postLoadPromise = Promise.resolve()
      }

      return postLoadPromise.then(function () {
        if (!state.records.profile) {
          state.records.profile = { playerName: '烽火干员', seasonStart: DEFAULT_SEASON_START }
        }
        if (!state.records.customItems) {
          state.records.customItems = []
        }
        if (!state.records.priceOverrides) {
          state.records.priceOverrides = {}
        }
        if (!state.records.dailyRecords) {
          state.records.dailyRecords = {}
        }
        if (!state.records.historicalWeeks) {
          state.records.historicalWeeks = {}
        }
        if (!state.records.customSortRank || typeof state.records.customSortRank !== 'object') {
          state.records.customSortRank = {}
        }

        rebuildCatalogMap()
        notifySyncStatus()
        return state
      })
    })
  }

  function isKeycardItem (item) {
    return Boolean(item && (item.category === '钥匙房卡' || item.category === '密钥藏品'))
  }

  /**
   * 计算物品尺寸权重：3x3 核心大件优先（2000，高于一般 12 格），其余按格子数 * 100
   */
  function getItemSizeScore (item) {
    var raw = String((item && item.size) || '1x1').trim().toLowerCase()
    var m = raw.match(/^(\d+)\s*[x×*]\s*(\d+)$/)
    if (!m) return 100
    var w = Number(m[1]) || 1
    var h = Number(m[2]) || 1
    if (w === 3 && h === 3) return 2000
    var cells = Math.max(1, w * h)
    return Math.min(1900, cells * 100)
  }

  function getBaseSortWeight (item) {
    var g = Number(item && item.grade) || 0
    if (isKeycardItem(item)) {
      if (g >= 6) return 86000
      if (g === 5) return 85000
      if (g === 4) return 84000
      return 80000 + g * 100
    }
    return g * 10000 + getItemSizeScore(item)
  }

  function getItemSortWeight (item) {
    var rank = state.records && state.records.customSortRank
    if (item && item.id && rank && typeof rank[item.id] === 'number' && isFinite(rank[item.id])) {
      return rank[item.id]
    }
    return getBaseSortWeight(item)
  }

  function hasCustomSortRank () {
    var rank = state.records && state.records.customSortRank
    return Boolean(rank && Object.keys(rank).length > 0)
  }

  function resetCustomSortRank () {
    if (!state.records) return
    state.records.customSortRank = {}
    persistLocal()
  }

  function reorderItemsByVisibleList (visibleIds, draggedId, targetId, placeAfter) {
    if (!state.records || !Array.isArray(visibleIds) || !draggedId || !targetId || draggedId === targetId) {
      return false
    }
    var newOrder = visibleIds.filter(function (id) { return id !== draggedId })
    var tIdx = newOrder.indexOf(targetId)
    if (tIdx === -1) return false
    var insertIdx = placeAfter ? tIdx + 1 : tIdx
    newOrder.splice(insertIdx, 0, draggedId)

    if (!state.records.customSortRank || typeof state.records.customSortRank !== 'object') {
      state.records.customSortRank = {}
    }
    var rank = state.records.customSortRank
    var idx = newOrder.indexOf(draggedId)
    var leftScore = idx > 0 ? getItemSortWeight(getItemById(newOrder[idx - 1])) : null
    var rightScore = idx < newOrder.length - 1 ? getItemSortWeight(getItemById(newOrder[idx + 1])) : null

    if (leftScore === null && rightScore !== null) {
      rank[draggedId] = Number((rightScore + 1000).toFixed(4))
    } else if (rightScore === null && leftScore !== null) {
      rank[draggedId] = Number((leftScore - 1000).toFixed(4))
    } else if (leftScore !== null && rightScore !== null && (leftScore - rightScore) >= 0.01) {
      rank[draggedId] = Number(((leftScore + rightScore) / 2).toFixed(4))
    } else {
      var anchorHigh = leftScore !== null ? leftScore : (rightScore !== null ? rightScore : 50000)
      var anchorLow = rightScore !== null ? rightScore : anchorHigh
      var L = idx
      while (L > 0) {
        var prevW = getItemSortWeight(getItemById(newOrder[L - 1]))
        if (prevW <= anchorHigh + 0.01) {
          anchorHigh = Math.max(anchorHigh, prevW)
          L -= 1
        } else {
          break
        }
      }
      var R = idx
      while (R < newOrder.length - 1) {
        var nextW = getItemSortWeight(getItemById(newOrder[R + 1]))
        if (nextW >= anchorLow - 0.01) {
          anchorLow = Math.min(anchorLow, nextW)
          R += 1
        } else {
          break
        }
      }
      var upper = L > 0 ? Math.min(getItemSortWeight(getItemById(newOrder[L - 1])), anchorHigh + 400) : anchorHigh + 400
      var lower = R < newOrder.length - 1 ? Math.max(getItemSortWeight(getItemById(newOrder[R + 1])), anchorLow - 400) : anchorLow - 400
      if (upper - lower < 1) {
        upper = anchorHigh + 400
        lower = anchorLow - 400
      }
      var count = R - L + 1
      for (var t = 0; t < count; t++) {
        rank[newOrder[L + t]] = Number((upper - (upper - lower) * (t + 1) / (count + 1)).toFixed(4))
      }
    }

    persistLocal()
    return true
  }

  function pinItemToTop (itemId, visibleIds) {
    if (!itemId) return false
    var list = Array.isArray(visibleIds) && visibleIds.length
      ? visibleIds.slice()
      : getAllItems().map(function (x) { return x.id })
    if (list.indexOf(itemId) === -1) {
      list.push(itemId)
    }
    var firstId = list[0]
    if (!firstId || firstId === itemId) return false
    return reorderItemsByVisibleList(list, itemId, firstId, false)
  }

  /**
   * 获取所有物品数组（官方图鉴 + 自定义）
   */
  function getAllItems () {
    var list = []
    var keys = Object.keys(state.catalogMap)
    for (var i = 0; i < keys.length; i++) {
      list.push(state.catalogMap[keys[i]])
    }
    list.sort(function (a, b) {
      var wDiff = getItemSortWeight(b) - getItemSortWeight(a)
      if (wDiff !== 0) return wDiff
      if (b.price !== a.price) return b.price - a.price
      return a.name.localeCompare(b.name, 'zh-CN')
    })
    return list
  }

  function getItemById (itemId) {
    return state.catalogMap[itemId] || {
      id: itemId,
      name: '未知藏品',
      grade: 5,
      category: '收集品',
      price: 100000,
      size: '1x1',
      pic: '',
      pinyin: '',
      source: ''
    }
  }

  /**
   * 根据周一日期获取周编号与范围标签
   */
  function getWeekInfo (weekStartStr) {
    var seasonStart = (state.records && state.records.profile && state.records.profile.seasonStart) || DEFAULT_SEASON_START
    var seasonWeek1 = getWeekStart(seasonStart)
    var daysDiff = diffDays(seasonWeek1, weekStartStr)
    var weekNum = Math.floor(daysDiff / 7) + 1
    var weekEnd = addDays(weekStartStr, 6)
    var label = formatShortDate(weekStartStr) + '-' + formatShortDate(weekEnd)
    return {
      weekStart: weekStartStr,
      weekEnd: weekEnd,
      weekNum: weekNum,
      label: label
    }
  }

  /**
   * 获取单日有效对局数（优先采用已录入的 combat.matches，其次回退到单局明细数组长度）
   */
  function getDayMatchCount (rec) {
    if (!rec) return 0
    var combatMatches = Number(rec.combat && rec.combat.matches) || 0
    if (combatMatches > 0) return combatMatches
    if (Array.isArray(rec.matches) && rec.matches.length) return rec.matches.length
    return 0
  }

  /**
   * 获取任意周的聚合周报数据
   */
  function getWeekSummary (weekStartStr) {
    var info = getWeekInfo(weekStartStr)
    var dailyMap = state.records.dailyRecords || {}
    var histMap = state.records.historicalWeeks || {}
    var weekdayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

    var days = []
    var hasDaily = false
    var bringOutSum = 0
    var lossSum = 0
    var netSum = 0
    var hasBringOut = false
    var hasLoss = false
    var itemAgg = {}
    var totalItemsCount = 0
    var redItemsCount = 0
    var totalMatches = 0
    var daysWithRecordCount = 0
    var daysWithMatchesCount = 0
    var officialLootSum = 0
    var hasOfficialLoot = false

    for (var i = 0; i < 7; i++) {
      var dateStr = addDays(weekStartStr, i)
      var rec = dailyMap[dateStr] || null
      var dayCount = 0
      var dayMatches = getDayMatchCount(rec)
      if (rec) {
        hasDaily = true
        daysWithRecordCount++
        if (dayMatches > 0) {
          totalMatches += dayMatches
          daysWithMatchesCount++
        }
        if (rec.bringOut !== null && rec.bringOut !== undefined && rec.bringOut !== '') {
          bringOutSum += Number(rec.bringOut) || 0
          hasBringOut = true
        }
        if (rec.loss !== null && rec.loss !== undefined && rec.loss !== '') {
          lossSum += Number(rec.loss) || 0
          hasLoss = true
        }
        if (rec.officialLootValue !== null && rec.officialLootValue !== undefined && rec.officialLootValue !== '') {
          officialLootSum += Number(rec.officialLootValue) || 0
          hasOfficialLoot = true
        }
        if (rec.netProfit !== null && rec.netProfit !== undefined && rec.netProfit !== '') {
          netSum += Number(rec.netProfit) || 0
        } else if (rec.bringOut !== null || rec.loss !== null) {
          netSum += (Number(rec.bringOut) || 0) - (Number(rec.loss) || 0)
        }

        var recItems = rec.items || []
        for (var j = 0; j < recItems.length; j++) {
          var entry = recItems[j]
          var qty = Number(entry.count) || 0
          if (qty <= 0) continue
          dayCount += qty
          totalItemsCount += qty
          var meta = getItemById(entry.itemId)
          if (meta.grade >= 6) {
            redItemsCount += qty
          }
          var eff = getEffectiveItemPrice(entry.itemId, entry.unitPrice)
          if (!itemAgg[entry.itemId]) {
            itemAgg[entry.itemId] = {
              itemId: entry.itemId,
              item: meta,
              count: 0,
              unitPrice: eff.price,
              hasPrice: eff.hasPrice,
              totalValue: 0,
              dailyBreakdown: []
            }
          }
          if (eff.hasPrice) {
            itemAgg[entry.itemId].hasPrice = true
          }
          itemAgg[entry.itemId].count += qty
          itemAgg[entry.itemId].totalValue += qty * eff.price
          itemAgg[entry.itemId].dailyBreakdown.push({
            date: dateStr,
            shortDate: formatShortDate(dateStr),
            weekday: weekdayNames[i],
            count: qty,
            unitPrice: eff.price,
            hasPrice: eff.hasPrice,
            isLockedPrice: eff.source === 'locked'
          })
        }
      }

      days.push({
        date: dateStr,
        shortDate: formatShortDate(dateStr),
        weekday: weekdayNames[i],
        record: rec,
        itemCount: dayCount,
        matchCount: dayMatches
      })
    }

    var itemsList = Object.keys(itemAgg).map(function (id) {
      var row = itemAgg[id]
      row.unitPrice = row.hasPrice && row.count > 0 ? Math.round(row.totalValue / row.count) : 0
      return row
    })

    itemsList.sort(function (a, b) {
      var wDiff = getItemSortWeight(b.item) - getItemSortWeight(a.item)
      if (wDiff !== 0) return wDiff
      if (a.hasPrice && b.hasPrice && b.totalValue !== a.totalValue) return b.totalValue - a.totalValue
      var pDiff = (Number(b.item && b.item.price) || 0) - (Number(a.item && a.item.price) || 0)
      if (pDiff !== 0) return pDiff
      if (b.count !== a.count) return b.count - a.count
      return String((a.item && a.item.name) || '').localeCompare(String((b.item && b.item.name) || ''), 'zh-CN')
    })

    var hasAnyPrice = itemsList.some(function (cur) { return cur.hasPrice })
    var totalEstimatedValue = itemsList.reduce(function (acc, cur) {
      return acc + (cur.hasPrice ? cur.totalValue : 0)
    }, 0)

    var hist = histMap[weekStartStr] || null
    var isHistoricalOnly = !hasDaily && !!hist

    var finalBringOut = hasDaily ? (hasBringOut ? round1(bringOutSum) : null) : (hist ? hist.bringOut : null)
    var finalLoss = hasDaily ? (hasLoss ? round1(lossSum) : null) : (hist ? hist.loss : null)
    var finalNet = hasDaily ? round1(netSum) : (hist ? hist.netProfit : null)

    return {
      weekStart: info.weekStart,
      weekEnd: info.weekEnd,
      weekNum: info.weekNum,
      label: info.label,
      hasData: hasDaily || !!hist,
      hasDaily: hasDaily,
      isHistoricalOnly: isHistoricalOnly,
      bringOut: finalBringOut,
      loss: finalLoss,
      netProfit: finalNet,
      totalItemsCount: totalItemsCount,
      redItemsCount: redItemsCount,
      totalMatches: totalMatches,
      daysWithRecordCount: daysWithRecordCount,
      daysWithMatchesCount: daysWithMatchesCount,
      distinctItemsCount: itemsList.length,
      hasAnyPrice: hasAnyPrice,
      totalEstimatedValue: totalEstimatedValue,
      officialLootSum: hasOfficialLoot ? round1(officialLootSum) : null,
      items: itemsList,
      days: days
    }
  }

  function round1 (num) {
    return Math.round(Number(num) * 10) / 10
  }

  /**
   * 获取资产周历全部周列表（倒序，最新周在最前面）
   */
  function getCalendarWeeks () {
    var seasonStart = (state.records && state.records.profile && state.records.profile.seasonStart) || DEFAULT_SEASON_START
    var firstWeek = getWeekStart(seasonStart)
    var maxWeek = getWeekStart(getTodayStr())

    var dailyKeys = Object.keys(state.records.dailyRecords || {})
    for (var i = 0; i < dailyKeys.length; i++) {
      var ws = getWeekStart(dailyKeys[i])
      if (ws > maxWeek) maxWeek = ws
    }
    var histKeys = Object.keys(state.records.historicalWeeks || {})
    for (var j = 0; j < histKeys.length; j++) {
      if (histKeys[j] > maxWeek) maxWeek = histKeys[j]
    }

    var weeks = []
    var cursor = maxWeek
    var guard = 0
    while (cursor >= firstWeek && guard < 120) {
      weeks.push(getWeekSummary(cursor))
      cursor = addDays(cursor, -7)
      guard++
    }
    return weeks
  }

  /**
   * 获取默认应该展示的周（优先选最近有数据的那一周）
   */
  function getInitialWeekStart () {
    var weeks = getCalendarWeeks()
    for (var i = 0; i < weeks.length; i++) {
      if (weeks[i].hasData) {
        return weeks[i].weekStart
      }
    }
    return weeks.length ? weeks[0].weekStart : getWeekStart(getTodayStr())
  }

  /**
   * 获取所有每日记录（按日期倒序）
   */
  function getAllDailyRecords () {
    var dailyMap = state.records.dailyRecords || {}
    var keys = Object.keys(dailyMap).sort(function (a, b) {
      return b.localeCompare(a)
    })
    return keys.map(function (k) {
      var rec = clone(dailyMap[k])
      var weekInfo = getWeekInfo(getWeekStart(k))
      rec.weekStart = weekInfo.weekStart
      rec.weekNum = weekInfo.weekNum
      rec.weekLabel = weekInfo.label
      return rec
    })
  }

  /**
   * 获取单日记录
   */
  function getDayRecord (dateStr) {
    var rec = state.records.dailyRecords[dateStr]
    return rec ? clone(rec) : null
  }

  /**
   * 保存或更新某天的记录
   */
  function saveDayRecord (dayData) {
    var dateStr = dayData.date
    if (!dateStr) return null
    var existingDay = state.records.dailyRecords[dateStr]

    var cleanItems = []
    var rawItems = dayData.items || []
    var merged = {}
    for (var i = 0; i < rawItems.length; i++) {
      var it = rawItems[i]
      var cnt = Number(it.count) || 0
      if (cnt > 0 && it.itemId) {
        if (!merged[it.itemId]) {
          merged[it.itemId] = { itemId: it.itemId, count: 0 }
        }
        merged[it.itemId].count += cnt
        if (it.unitPrice !== undefined && it.unitPrice !== null && it.unitPrice !== '' && Number(it.unitPrice) > 0) {
          merged[it.itemId].unitPrice = Math.round(Number(it.unitPrice))
        }
      }
    }
    Object.keys(merged).forEach(function (id) {
      cleanItems.push(merged[id])
    })
    cleanItems.sort(function (a, b) {
      var itemA = getItemById(a.itemId)
      var itemB = getItemById(b.itemId)
      var wDiff = getItemSortWeight(itemB) - getItemSortWeight(itemA)
      if (wDiff !== 0) return wDiff
      var pDiff = (Number(itemB && itemB.price) || 0) - (Number(itemA && itemA.price) || 0)
      if (pDiff !== 0) return pDiff
      return (Number(b.count) || 0) - (Number(a.count) || 0)
    })

    var bringOut = dayData.bringOut === '' || dayData.bringOut === null || dayData.bringOut === undefined
      ? null
      : round1(dayData.bringOut)
    var loss = dayData.loss === '' || dayData.loss === null || dayData.loss === undefined
      ? null
      : round1(dayData.loss)
    var officialLootValue = dayData.officialLootValue === '' || dayData.officialLootValue === null || dayData.officialLootValue === undefined
      ? null
      : round1(dayData.officialLootValue)
    var netProfit = dayData.netProfit !== '' && dayData.netProfit !== null && dayData.netProfit !== undefined
      ? round1(dayData.netProfit)
      : round1((bringOut || 0) - (loss || 0))

    var record = {
      date: dateStr,
      bringOut: bringOut,
      loss: loss,
      netProfit: netProfit,
      officialLootValue: officialLootValue,
      note: (dayData.note || '').trim(),
      combat: {
        matches: Number(dayData.combat && dayData.combat.matches) || 0,
        extractRate: dayData.combat && dayData.combat.extractRate !== '' && dayData.combat.extractRate !== null && dayData.combat.extractRate !== undefined
          ? Number(dayData.combat.extractRate)
          : null,
        kills: Number(dayData.combat && dayData.combat.kills) || 0,
        assists: Number(dayData.combat && dayData.combat.assists) || 0,
        operator: (dayData.combat && dayData.combat.operator) || '',
        weapon: (dayData.combat && dayData.combat.weapon) || ''
      },
      items: cleanItems
    }

    if (Array.isArray(dayData.matches)) {
      record.matches = clone(dayData.matches)
    } else if (existingDay && Array.isArray(existingDay.matches) && existingDay.matches.length) {
      record.matches = clone(existingDay.matches)
    }

    state.records.dailyRecords[dateStr] = record
    persistLocal()
    return record
  }

  /**
   * 删除某天的记录
   */
  function deleteDayRecord (dateStr) {
    if (state.records.dailyRecords[dateStr]) {
      delete state.records.dailyRecords[dateStr]
      persistLocal()
      return true
    }
    return false
  }

  /**
   * 在每日视图快速增减某天某个物品的数量
   */
  function adjustDayItemCount (dateStr, itemId, delta) {
    var rec = state.records.dailyRecords[dateStr]
    if (!rec) return null
    var items = rec.items || []
    var found = false
    for (var i = 0; i < items.length; i++) {
      if (items[i].itemId === itemId) {
        items[i].count = Math.max(0, (Number(items[i].count) || 0) + delta)
        found = true
        break
      }
    }
    if (!found && delta > 0) {
      items.push({ itemId: itemId, count: delta })
    }
    rec.items = items.filter(function (x) { return x.count > 0 })
    persistLocal()
    return clone(rec)
  }

  /**
   * 保存/更新历史周收益（无每日明细时的纯周收益）
   */
  function saveHistoricalWeek (weekStartStr, netProfit) {
    var info = getWeekInfo(weekStartStr)
    if (netProfit === null || netProfit === '' || netProfit === undefined) {
      delete state.records.historicalWeeks[weekStartStr]
    } else {
      state.records.historicalWeeks[weekStartStr] = {
        weekNum: info.weekNum,
        netProfit: round1(netProfit),
        bringOut: null,
        loss: null
      }
    }
    persistLocal()
  }

  /**
   * 新增自定义物品到个人图鉴
   */
  function addCustomItem (itemInput) {
    var id = 'custom_' + Date.now()
    var name = (itemInput.name || '').trim()
    if (!name) return null
    var newItem = {
      id: id,
      name: name,
      grade: Number(itemInput.grade) || 6,
      category: (itemInput.category || '自定义藏品').trim(),
      price: Number(itemInput.price) || 500000,
      size: itemInput.size || '1x1',
      pic: (itemInput.pic || '').trim(),
      pinyin: (itemInput.pinyin || '').trim().toLowerCase(),
      source: (itemInput.source || '手动添加').trim(),
      desc: (itemInput.desc || '玩家自定义新增的高价值藏品').trim(),
      isCustom: true
    }
    state.records.customItems.push(newItem)
    persistLocal()
    return newItem
  }

  /**
   * 修改任意物品的参考单价
   */
  function setItemPriceOverride (itemId, newPrice) {
    var num = Number(newPrice)
    if (isNaN(num) || num < 0) return false
    if (num === 0) {
      delete state.records.priceOverrides[itemId]
    } else {
      state.records.priceOverrides[itemId] = Math.round(num)
    }
    persistLocal()
    return true
  }

  /**
   * 批量保存物品参考单价映射 { itemId: priceInHafuCoin }（传 null/0 表示清空该手动单价）
   */
  function batchSetPriceOverrides (priceMap) {
    if (!priceMap || typeof priceMap !== 'object') return 0
    var count = 0
    Object.keys(priceMap).forEach(function (id) {
      var val = priceMap[id]
      if (val === null || val === '' || Number(val) === 0) {
        if (state.records.priceOverrides[id] !== undefined) {
          delete state.records.priceOverrides[id]
          count++
        }
        return
      }
      var num = Number(val)
      if (!isNaN(num) && num > 0) {
        var rounded = Math.round(num)
        if (state.records.priceOverrides[id] !== rounded) {
          state.records.priceOverrides[id] = rounded
          count++
        }
      }
    })
    if (count > 0) {
      persistLocal()
    }
    return count
  }

  /**
   * 在线从公开开源仓库 orzice/DeltaForcePrice 拉取最新行情并写入本地覆盖
   */
  function syncPublicPricesOnline () {
    var url = 'https://cdn.jsdelivr.net/gh/orzice/DeltaForcePrice@master/price.json?t=' + Date.now()
    return window.fetch(url).then(function (resp) {
      if (!resp.ok) {
        throw new Error('拉取开源行情失败（HTTP ' + resp.status + '）')
      }
      return resp.json()
    }).then(function (data) {
      var list = Array.isArray(data) ? data : Object.keys(data || {}).map(function (k) { return data[k] })
      var namePrice = {}
      var maxTs = 0
      for (var i = 0; i < list.length; i++) {
        var row = list[i]
        if (!row || typeof row !== 'object') continue
        var name = (row.name || row.objectName || '').trim()
        var price = Number(row.price)
        if (name && !isNaN(price) && price > 0) {
          namePrice[name] = Math.round(price)
          var ts = Number(row.is_get_time) || 0
          if (ts > maxTs) maxTs = ts
        }
      }

      var all = getAllItems()
      var matchedCount = 0
      for (var j = 0; j < all.length; j++) {
        var item = all[j]
        if (namePrice[item.name]) {
          state.records.priceOverrides[item.id] = namePrice[item.name]
          matchedCount++
        }
      }

      var updatedAt = maxTs > 0
        ? new Date(maxTs * 1000).toISOString().slice(0, 10)
        : getTodayStr()
      state.priceMeta = {
        source: 'orzice/DeltaForcePrice (开源行情)',
        updatedAt: updatedAt,
        syncedAt: getTodayStr(),
        matchedCount: matchedCount,
        totalCount: all.length,
        showCatalogPrices: true
      }
      persistLocal()
      return {
        matchedCount: matchedCount,
        updatedAt: updatedAt
      }
    })
  }

  function clearAllPriceOverrides () {
    state.records.priceOverrides = {}
    state.records.priceResetV2 = true
    persistLocal()
  }

  function getPriceMeta () {
    return state.priceMeta
  }

  /**
   * 生涯统计汇总
   */
  function getCareerStats () {
    var weeks = getCalendarWeeks()
    var totalNetProfit = 0
    var bestWeek = null
    var activeWeeksCount = 0
    var trendWeeks = []

    for (var i = weeks.length - 1; i >= 0; i--) {
      var w = weeks[i]
      if (w.hasData && w.netProfit !== null) {
        totalNetProfit += w.netProfit
        activeWeeksCount++
        if (!bestWeek || w.netProfit > bestWeek.netProfit) {
          bestWeek = w
        }
        trendWeeks.push(w)
      }
    }

    var dailyMap = state.records.dailyRecords || {}
    var dailyKeys = Object.keys(dailyMap)
    var itemStats = {}
    var totalItems = 0
    var totalRedItems = 0
    var totalKeycards = 0
    var totalMatches = 0

    dailyKeys.forEach(function (dateStr) {
      var rec = dailyMap[dateStr]
      totalMatches += getDayMatchCount(rec)
      var list = rec.items || []
      for (var k = 0; k < list.length; k++) {
        var entry = list[k]
        var qty = Number(entry.count) || 0
        if (qty <= 0) continue
        var meta = getItemById(entry.itemId)
        var isCard = isKeycardItem(meta)
        totalItems += qty
        if (isCard) {
          totalKeycards += qty
        } else if (Number(meta.grade) >= 6) {
          totalRedItems += qty
        }
        if (!itemStats[entry.itemId]) {
          itemStats[entry.itemId] = {
            itemId: entry.itemId,
            item: meta,
            count: 0,
            totalValue: 0
          }
        }
        var effectivePrice = (entry.unitPrice !== undefined && entry.unitPrice !== null && Number(entry.unitPrice) > 0)
          ? Number(entry.unitPrice)
          : (Number(meta.price) || 0)
        itemStats[entry.itemId].count += qty
        itemStats[entry.itemId].totalValue += qty * effectivePrice
      }
    })

    function rankCompare (a, b) {
      if (b.count !== a.count) return b.count - a.count
      var wDiff = getItemSortWeight(b.item) - getItemSortWeight(a.item)
      if (wDiff !== 0) return wDiff
      if (b.totalValue !== a.totalValue) return b.totalValue - a.totalValue
      return String((a.item && a.item.name) || '').localeCompare(String((b.item && b.item.name) || ''), 'zh-CN')
    }

    var allRecorded = Object.keys(itemStats).map(function (id) {
      return itemStats[id]
    })

    var allRedEntries = allRecorded.filter(function (entry) {
      return !isKeycardItem(entry.item) && Number(entry.item && entry.item.grade) >= 6
    }).sort(rankCompare)

    var allKeycardEntries = allRecorded.filter(function (entry) {
      return isKeycardItem(entry.item)
    }).sort(rankCompare)

    var allHighEntries = allRecorded.filter(function (entry) {
      return isKeycardItem(entry.item) || Number(entry.item && entry.item.grade) >= 6
    }).sort(rankCompare)

    var catalogRedTotal = 0
    Object.keys(state.catalogMap).forEach(function (id) {
      var it = state.catalogMap[id]
      if (it && Number(it.grade) >= 6 && !isKeycardItem(it)) {
        catalogRedTotal++
      }
    })

    var mostValuable = allHighEntries.slice().sort(function (a, b) {
      return (Number(b.item && b.item.price) || 0) - (Number(a.item && a.item.price) || 0)
    })[0] || null

    return {
      totalNetProfit: round1(totalNetProfit),
      activeWeeksCount: activeWeeksCount,
      activeDaysCount: dailyKeys.length,
      bestWeek: bestWeek,
      totalItems: totalItems,
      totalRedItems: totalRedItems,
      totalKeycards: totalKeycards,
      totalMatches: totalMatches,
      distinctRecorded: allRecorded.length,
      distinctRedRecorded: allRedEntries.length,
      distinctKeycardRecorded: allKeycardEntries.length,
      catalogRedTotal: catalogRedTotal,
      mostFrequent: allHighEntries[0] || null,
      mostValuable: mostValuable,
      topRedItems: allRedEntries.slice(0, 8),
      topKeycardItems: allKeycardEntries.slice(0, 8),
      topHighValueItems: allHighEntries.slice(0, 8),
      topItems: allHighEntries.slice(0, 8),
      trendWeeks: trendWeeks
    }
  }

  /**
   * 重置回默认仓库数据
   */
  function resetToDefault () {
    state.records = clone(state.defaultRecords)
    try {
      window.localStorage.removeItem(STORAGE_RECORDS_KEY)
    } catch (e) {
      console.warn(e)
    }
    rebuildCatalogMap()
    return state.records
  }

  function exportRecordsJSON () {
    return JSON.stringify(state.records, null, 2)
  }

  function importRecordsJSON (jsonText, options) {
    var parsed = JSON.parse(jsonText)
    if (!parsed || typeof parsed !== 'object' || !parsed.dailyRecords) {
      throw new Error('JSON 格式不符合战报记录结构（缺少 dailyRecords 字段）')
    }
    state.records = parsed
    if (!state.records.customItems) state.records.customItems = []
    if (!state.records.priceOverrides) state.records.priceOverrides = {}
    if (!state.records.historicalWeeks) state.records.historicalWeeks = {}
    if (!state.records.customSortRank || typeof state.records.customSortRank !== 'object') state.records.customSortRank = {}
    persistLocal(options)
    return state.records
  }

  /**
   * UTF-8 安全转 Base64
   */
  function utf8ToBase64 (str) {
    var bytes = new window.TextEncoder().encode(str)
    var bin = ''
    for (var i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i])
    }
    return window.btoa(bin)
  }

  /**
   * Base64 安全解码为 UTF-8 字符串
   */
  function base64ToUtf8 (b64) {
    var clean = String(b64 || '').replace(/\s+/g, '')
    var bin = window.atob(clean)
    var bytes = new Uint8Array(bin.length)
    for (var i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i)
    }
    return new window.TextDecoder('utf-8').decode(bytes)
  }

  /**
   * 推送当前 records.json 到用户的 GitHub 仓库（带串行锁避免并发 409 SHA 冲突）
   */
  function syncToGitHub () {
    if (pushInFlight) {
      pushQueued = true
      return pushInFlight
    }
    if (autoPushTimer) {
      window.clearTimeout(autoPushTimer)
      autoPushTimer = null
    }

    var cfg = state.syncConfig || loadSyncConfig()
    if (!cfg.owner || !cfg.repo || !cfg.token) {
      return Promise.reject(new Error('请先在同步设置中填写 GitHub 用户名、仓库名和 Token'))
    }

    var apiUrl = 'https://api.github.com/repos/' +
      encodeURIComponent(cfg.owner) + '/' +
      encodeURIComponent(cfg.repo) + '/contents/' +
      cfg.path.replace(/^\/+/, '')

    var headers = {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + cfg.token,
      'Content-Type': 'application/json'
    }

    state.syncStatus = 'syncing'
    state.syncError = ''
    notifySyncStatus()

    var runPromise = window.fetch(apiUrl + '?ref=' + encodeURIComponent(cfg.branch) + '&t=' + Date.now(), {
      method: 'GET',
      cache: 'no-store',
      headers: headers
    }).then(function (resp) {
      if (resp.status === 404) {
        return null
      }
      if (resp.status === 401 || resp.status === 403) {
        throw new Error('GitHub 鉴权失败（请检查 Token 权限是否勾选 Contents: Read and write）')
      }
      if (!resp.ok) {
        throw new Error('获取仓库文件信息失败（HTTP ' + resp.status + '）')
      }
      return resp.json()
    }).then(function (fileMeta) {
      var latestSha = (fileMeta && fileMeta.sha) || state.remoteSha
      var body = {
        message: 'chore: update delta force loot records (' + getTodayStr() + ')',
        content: utf8ToBase64(JSON.stringify(state.records, null, 2) + '\n'),
        branch: cfg.branch
      }
      if (latestSha) {
        body.sha = latestSha
      }
      return window.fetch(apiUrl, {
        method: 'PUT',
        cache: 'no-store',
        headers: headers,
        body: JSON.stringify(body)
      })
    }).then(function (putResp) {
      if (!putResp.ok) {
        return putResp.json().then(function (errBody) {
          throw new Error((errBody && errBody.message) || ('推送失败（HTTP ' + putResp.status + '）'))
        })
      }
      return putResp.json()
    }).then(function (putData) {
      if (putData && putData.content && putData.content.sha) {
        state.remoteSha = putData.content.sha
      }
      state.lastSyncTime = new Date().toLocaleTimeString('zh-CN', { hour12: false })
      state.syncStatus = 'synced'
      state.syncError = ''
      notifySyncStatus()
      return putData
    }).catch(function (err) {
      state.syncStatus = 'error'
      state.syncError = (err && err.message) || '同步失败'
      notifySyncStatus()
      throw err
    }).finally(function () {
      pushInFlight = null
      if (pushQueued) {
        pushQueued = false
        window.setTimeout(function () {
          syncToGitHub().catch(function () {})
        }, 120)
      }
    })

    pushInFlight = runPromise
    return runPromise
  }

  /**
   * 从用户配置的 GitHub 仓库实时拉取最新 records.json（有 Token 时直连 GitHub API 跳过 CDN 缓存）
   */
  function pullFromGitHub () {
    var cfg = state.syncConfig || loadSyncConfig()
    if (!cfg.owner || !cfg.repo) {
      return Promise.reject(new Error('尚未配置 GitHub 仓库信息'))
    }

    state.syncStatus = 'syncing'
    state.syncError = ''
    notifySyncStatus()

    var fetchTextPromise
    if (cfg.token) {
      var apiUrl = 'https://api.github.com/repos/' +
        encodeURIComponent(cfg.owner) + '/' +
        encodeURIComponent(cfg.repo) + '/contents/' +
        cfg.path.replace(/^\/+/, '') + '?ref=' + encodeURIComponent(cfg.branch) + '&t=' + Date.now()
      var apiHeaders = {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + cfg.token
      }
      fetchTextPromise = window.fetch(apiUrl, {
        method: 'GET',
        cache: 'no-store',
        headers: apiHeaders
      }).then(function (resp) {
        if (resp.status === 401 || resp.status === 403) {
          throw new Error('GitHub 鉴权失败（请检查 Token 是否有效且已授权该仓库）')
        }
        if (!resp.ok) {
          throw new Error('从云端 API 拉取失败（HTTP ' + resp.status + '）')
        }
        return resp.json()
      }).then(function (fileData) {
        if (fileData && fileData.sha) {
          state.remoteSha = fileData.sha
        }
        if (fileData && fileData.content && fileData.encoding === 'base64') {
          return base64ToUtf8(fileData.content)
        }
        if (fileData && fileData.git_url) {
          return window.fetch(fileData.git_url, {
            method: 'GET',
            cache: 'no-store',
            headers: apiHeaders
          }).then(function (blobResp) {
            if (!blobResp.ok) throw new Error('拉取大文件 Blob 失败')
            return blobResp.json()
          }).then(function (blobData) {
            return base64ToUtf8(blobData.content || '')
          })
        }
        throw new Error('云端返回的文件内容为空')
      })
    } else {
      var rawUrl = 'https://raw.githubusercontent.com/' +
        encodeURIComponent(cfg.owner) + '/' +
        encodeURIComponent(cfg.repo) + '/' +
        encodeURIComponent(cfg.branch) + '/' +
        cfg.path.replace(/^\/+/, '') + '?t=' + Date.now()
      fetchTextPromise = window.fetch(rawUrl, { cache: 'no-store' }).then(function (resp) {
        if (!resp.ok) {
          throw new Error('从云端拉取数据失败（HTTP ' + resp.status + '）')
        }
        return resp.text()
      })
    }

    return fetchTextPromise.then(function (text) {
      importRecordsJSON(text, { skipCloudSync: true })
      state.lastSyncTime = new Date().toLocaleTimeString('zh-CN', { hour12: false })
      state.syncStatus = isCloudConfigured() ? 'synced' : 'idle'
      state.syncError = ''
      notifySyncStatus()
      return state.records
    }).catch(function (err) {
      state.syncStatus = 'error'
      state.syncError = (err && err.message) || '云端拉取失败'
      notifySyncStatus()
      throw err
    })
  }

  window.DeltaStore = {
    init: init,
    getAllItems: getAllItems,
    getItemById: getItemById,
    isKeycardItem: isKeycardItem,
    getItemSizeScore: getItemSizeScore,
    getBaseSortWeight: getBaseSortWeight,
    getItemSortWeight: getItemSortWeight,
    hasCustomSortRank: hasCustomSortRank,
    resetCustomSortRank: resetCustomSortRank,
    reorderItemsByVisibleList: reorderItemsByVisibleList,
    pinItemToTop: pinItemToTop,
    getWeekStart: getWeekStart,
    getWeekInfo: getWeekInfo,
    getWeekSummary: getWeekSummary,
    getCalendarWeeks: getCalendarWeeks,
    getInitialWeekStart: getInitialWeekStart,
    getAllDailyRecords: getAllDailyRecords,
    getDayMatchCount: getDayMatchCount,
    getDayRecord: getDayRecord,
    saveDayRecord: saveDayRecord,
    deleteDayRecord: deleteDayRecord,
    adjustDayItemCount: adjustDayItemCount,
    saveHistoricalWeek: saveHistoricalWeek,
    addCustomItem: addCustomItem,
    setItemPriceOverride: setItemPriceOverride,
    batchSetPriceOverrides: batchSetPriceOverrides,
    clearAllPriceOverrides: clearAllPriceOverrides,
    syncPublicPricesOnline: syncPublicPricesOnline,
    isCatalogPriceEnabled: isCatalogPriceEnabled,
    getEffectiveItemPrice: getEffectiveItemPrice,
    getPriceMeta: getPriceMeta,
    getCareerStats: getCareerStats,
    resetToDefault: resetToDefault,
    exportRecordsJSON: exportRecordsJSON,
    importRecordsJSON: importRecordsJSON,
    getSyncConfig: function () { return state.syncConfig || loadSyncConfig() },
    saveSyncConfig: saveSyncConfig,
    isCloudConfigured: isCloudConfigured,
    getSyncStatus: getSyncStatus,
    onSyncStatusChange: onSyncStatusChange,
    syncToGitHub: syncToGitHub,
    pullFromGitHub: pullFromGitHub,
    getLastSyncTime: function () { return state.lastSyncTime },
    utf8ToBase64: utf8ToBase64,
    base64ToUtf8: base64ToUtf8,
    getTodayStr: getTodayStr
  }
})(window)
