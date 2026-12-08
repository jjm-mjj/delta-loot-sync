(function (window, document) {
  'use strict'

  var store = window.DeltaStore
  var poster = window.DeltaPoster

  var ui = {
    activeTab: 'weekly',
    selectedWeekStart: null,
    selectedDayDate: null,
    weeklyFilterGrade: 'all',
    weeklySortBy: 'grade',
    weeklySearch: '',
    careerFilterGrade: '6',
    careerSearch: '',
    careerRankTab: 'red',
    dailySubTab: 'loot',
    matchFilter: 'all',
    matchSort: 'time_desc',
    matchPage: 1,
    matchPageSize: 6,
    drawerOpen: false,
    drawerEditingDate: null,
    drawerItems: {},
    pickerGrade: '6',
    pickerSearch: ''
  }

  function $ (id) {
    return document.getElementById(id)
  }

  function escapeHtml (str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  function formatMillion (val) {
    if (val === null || val === undefined || isNaN(val)) return '-'
    var num = Math.round(Number(val) * 10) / 10
    if (num > 0) return '+' + num + 'M'
    return num + 'M'
  }

  function formatPriceWan (price) {
    var num = Number(price) || 0
    if (num >= 1000000) {
      return (num / 1000000).toFixed(2).replace(/\.?0+$/, '') + 'M'
    }
    if (num >= 10000) {
      return Math.round(num / 10000) + '万'
    }
    return String(num)
  }

  function getGradeClass (grade) {
    if (grade >= 7) return 'grade-7'
    if (grade >= 6) return 'grade-6'
    if (grade === 5) return 'grade-5'
    if (grade === 4) return 'grade-4'
    return 'grade-low'
  }

  function getGradeName (grade) {
    if (grade >= 7) return '炫彩'
    if (grade >= 6) return '大红'
    if (grade === 5) return '大金'
    if (grade === 4) return '紫色'
    if (grade === 3) return '蓝色'
    return '普通'
  }

  /**
   * 轻量 Toast 通知
   */
  function showToast (msg, type) {
    var stack = $('toastStack')
    var el = document.createElement('div')
    el.className = 'toast ' + (type || 'success')
    el.textContent = msg
    stack.appendChild(el)
    window.setTimeout(function () {
      el.style.opacity = '0'
      el.style.transform = 'translateY(6px)'
      el.style.transition = 'opacity 180ms ease, transform 180ms ease'
      window.setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el)
      }, 200)
    }, 2600)
  }

  /**
   * 物品图片 HTML（自带优雅加载失败兜底）
   */
  function renderItemImg (item) {
    var ch = escapeHtml((item.name || '?').slice(0, 1))
    if (!item.pic) {
      return '<div class="loot-fallback-icon">' + ch + '</div>'
    }
    return '<img src="' + escapeHtml(item.pic) + '" alt="' + escapeHtml(item.name) + '" width="96" height="72" loading="lazy" data-fallback="' + ch + '" onerror="this.outerHTML=\'<div class=loot-fallback-icon>\'+this.getAttribute(\'data-fallback\')+\'</div>\'">'
  }

  /**
   * 更新顶部同步状态灯与按钮状态
   */
  function updateSyncIndicator () {
    var dot = $('syncStatusDot')
    var btn = $('btnSyncModal')
    var st = store.getSyncStatus ? store.getSyncStatus() : { status: 'idle' }
    if (!dot) return
    dot.classList.remove('configured', 'synced', 'syncing', 'error')
    var labelEl = btn ? btn.querySelector('.hide-sm') : null
    if (st.status === 'syncing') {
      dot.classList.add('syncing')
      if (labelEl) labelEl.textContent = '同步中'
      if (btn) btn.title = '正在与 GitHub 云端同步...'
    } else if (st.status === 'error') {
      dot.classList.add('error')
      if (labelEl) labelEl.textContent = '同步异常'
      if (btn) btn.title = '云端同步失败：' + (st.error || '请检查配置')
    } else if (st.status === 'synced') {
      dot.classList.add('synced')
      if (labelEl) labelEl.textContent = '已同步'
      if (btn) btn.title = '已实时同步 GitHub 云端（' + (st.lastSyncTime || '刚刚') + '）'
    } else if (st.status === 'configured') {
      dot.classList.add('configured')
      if (labelEl) labelEl.textContent = '云端同步'
      if (btn) btn.title = '已配置云端同步，点击管理'
    } else {
      if (labelEl) labelEl.textContent = '同步'
      if (btn) btn.title = '云同步与数据管理'
    }
  }

  /**
   * 更新桌面分段控件的滑动高亮指示器
   */
  function positionTabIndicator () {
    var activeBtn = document.querySelector('.segmented-tabs .tab-btn.active')
    var indicator = $('tabIndicator')
    if (!activeBtn || !indicator) return
    indicator.style.width = activeBtn.offsetWidth + 'px'
    indicator.style.transform = 'translateX(' + (activeBtn.offsetLeft - 4) + 'px)'
  }

  /**
   * 切换主视图 Tab
   */
  function switchTab (tabName) {
    ui.activeTab = tabName
    var tabs = document.querySelectorAll('[data-tab]')
    for (var i = 0; i < tabs.length; i++) {
      var btn = tabs[i]
      var isTarget = btn.getAttribute('data-tab') === tabName
      btn.classList.toggle('active', isTarget)
      if (btn.hasAttribute('aria-selected')) {
        btn.setAttribute('aria-selected', isTarget ? 'true' : 'false')
      }
    }

    $('viewWeekly').hidden = tabName !== 'weekly'
    $('viewDaily').hidden = tabName !== 'daily'
    $('viewCareer').hidden = tabName !== 'career'

    positionTabIndicator()
    renderActiveView()
  }

  function renderActiveView () {
    if (ui.activeTab === 'weekly') renderWeeklyView()
    if (ui.activeTab === 'daily') renderDailyView()
    if (ui.activeTab === 'career') renderCareerView()
  }

  /* =========================================================
   * 视图 1：周报总览 + 完整藏品墙 + 资产周历
   * =======================================================*/
  function renderWeeklyView () {
    var weeks = store.getCalendarWeeks()
    if (!ui.selectedWeekStart && weeks.length) {
      ui.selectedWeekStart = store.getInitialWeekStart()
    }
    var summary = store.getWeekSummary(ui.selectedWeekStart)
    var curIdx = -1
    for (var i = 0; i < weeks.length; i++) {
      if (weeks[i].weekStart === summary.weekStart) {
        curIdx = i
        break
      }
    }
    var hasPrev = curIdx >= 0 && curIdx < weeks.length - 1
    var hasNext = curIdx > 0

    // 过滤与排序本周藏品
    var filtered = summary.items.filter(function (row) {
      if (ui.weeklyFilterGrade === '7' && row.item.grade < 7) return false
      if (ui.weeklyFilterGrade === '6' && row.item.grade !== 6) return false
      if (ui.weeklyFilterGrade === '5' && row.item.grade !== 5) return false
      if (ui.weeklyFilterGrade === '4' && row.item.grade > 4) return false
      if (ui.weeklySearch) {
        var q = ui.weeklySearch.trim().toLowerCase()
        var nameHit = (row.item.name || '').toLowerCase().indexOf(q) !== -1
        var pyHit = (row.item.pinyin || '').toLowerCase().indexOf(q) !== -1
        if (!nameHit && !pyHit) return false
      }
      return true
    })

    filtered.sort(function (a, b) {
      var wDiff = store.getItemSortWeight(b.item) - store.getItemSortWeight(a.item)
      if (ui.weeklySortBy === 'price' && summary.hasAnyPrice) return b.unitPrice - a.unitPrice
      if (ui.weeklySortBy === 'value' && summary.hasAnyPrice) return b.totalValue - a.totalValue || wDiff
      if (ui.weeklySortBy === 'count') return b.count - a.count || wDiff
      if (ui.weeklySortBy === 'name') return a.item.name.localeCompare(b.item.name, 'zh-CN')
      if (wDiff !== 0) return wDiff
      if (a.hasPrice && b.hasPrice && b.totalValue !== a.totalValue) return b.totalValue - a.totalValue
      var pDiff = (Number(b.item && b.item.price) || 0) - (Number(a.item && a.item.price) || 0)
      if (pDiff !== 0) return pDiff
      if (b.count !== a.count) return b.count - a.count
      return String((a.item && a.item.name) || '').localeCompare(String((b.item && b.item.name) || ''), 'zh-CN')
    })

    var statusTagHtml = ''
    if (summary.hasDaily) {
      statusTagHtml = '<span class="status-tag">完整每日汇总 · 无数量截断</span>'
    } else if (summary.isHistoricalOnly) {
      statusTagHtml = '<span class="status-tag warn">仅录入周收益（可补录每日藏品）</span>'
    } else {
      statusTagHtml = '<span class="status-tag muted">本周暂无记录</span>'
    }

    var netCls = summary.netProfit === null
      ? 'val-neutral'
      : (summary.netProfit < 0 ? 'val-neg' : 'val-pos')

    var html = ''
    // 1. Hero 收益概览卡
    html += '<div class="hero-card">'
    html += '  <div class="hero-top">'
    html += '    <div class="week-switcher">'
    html += '      <button type="button" class="week-nav-btn" id="btnPrevWeek" ' + (hasPrev ? '' : 'disabled') + ' aria-label="上一周">'
    html += '        <svg class="icon-sm" viewBox="0 0 20 20" fill="none"><path d="M12.5 5L7.5 10L12.5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    html += '      </button>'
    html += '      <div class="week-heading-group">'
    html += '        <h1 class="week-title">第 ' + summary.weekNum + ' 周战报</h1>'
    html += '        <span class="week-range-badge">' + summary.label + '</span>'
    html += '        ' + statusTagHtml
    html += '      </div>'
    html += '      <button type="button" class="week-nav-btn" id="btnNextWeek" ' + (hasNext ? '' : 'disabled') + ' aria-label="下一周">'
    html += '        <svg class="icon-sm" viewBox="0 0 20 20" fill="none"><path d="M7.5 5L12.5 10L7.5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    html += '      </button>'
    html += '    </div>'
    html += '    <div class="section-controls">'
    if (summary.isHistoricalOnly || !summary.hasDaily) {
      html += '      <button type="button" class="btn-secondary btn-sm" id="btnEditHistWeek">编辑本周收益</button>'
    }
    html += '      <button type="button" class="btn-secondary btn-sm" id="btnAddThisWeek">+ 补录本周某天</button>'
    html += '    </div>'
    html += '  </div>'

    var matchesSubText = '暂无对局记录'
    if (summary.hasDaily) {
      if (summary.daysWithMatchesCount === 0) {
        matchesSubText = '待补录每日局数'
      } else if (summary.daysWithMatchesCount < summary.daysWithRecordCount) {
        matchesSubText = '已录 ' + summary.daysWithMatchesCount + '/' + summary.daysWithRecordCount + ' 天局数'
      } else {
        var avgDayMatches = Math.round((summary.totalMatches / summary.daysWithMatchesCount) * 10) / 10
        matchesSubText = '日均 ' + avgDayMatches + ' 局'
      }
    }
    var itemsSubText = summary.totalMatches > 0
      ? ('均局 ' + (Math.round((summary.totalItemsCount / summary.totalMatches) * 10) / 10) + ' 件')
      : '本周全部累计'

    html += '  <div class="hero-metrics-grid">'
    html += '    <div class="profit-group">'
    html += '      <div class="metric-item"><span class="metric-label">本周带出</span><span class="metric-value sm val-neutral">' + (summary.bringOut !== null ? summary.bringOut + 'M' : '-') + '</span></div>'
    html += '      <div class="metric-item"><span class="metric-label">本周亏损</span><span class="metric-value sm val-neg">' + (summary.loss !== null ? summary.loss + 'M' : '-') + '</span></div>'
    html += '      <div class="metric-item"><span class="metric-label">本周净收益</span><span class="metric-value ' + netCls + '">' + formatMillion(summary.netProfit) + '</span></div>'
    html += '    </div>'
    html += '    <div class="loot-stats-group">'
    html += '      <div class="mini-stat-box"><span class="metric-label">本周对局</span><span class="mini-stat-val">' + (summary.totalMatches > 0 ? (summary.totalMatches + ' 局') : '-') + '</span><span class="mini-stat-sub">' + matchesSubText + '</span></div>'
    html += '      <div class="mini-stat-box"><span class="metric-label">带出总件数</span><span class="mini-stat-val">' + summary.totalItemsCount + ' 件</span><span class="mini-stat-sub">' + itemsSubText + '</span></div>'
    html += '      <div class="mini-stat-box"><span class="metric-label">藏品去重种类</span><span class="mini-stat-val">' + summary.distinctItemsCount + ' 种</span><span class="mini-stat-sub">' + (summary.distinctItemsCount > 12 ? '已突破官方 12 格' : '完整无截断') + '</span></div>'
    if (summary.hasAnyPrice) {
      html += '      <div class="mini-stat-box"><span class="metric-label">藏品估算总值</span><span class="mini-stat-val val-pos">' + formatPriceWan(summary.totalEstimatedValue) + '</span><span class="mini-stat-sub">含已校准/锁价藏品</span></div>'
    } else {
      var redPct = summary.totalItemsCount > 0 ? Math.round((summary.redItemsCount / summary.totalItemsCount) * 100) : 0
      var thirdSub = summary.officialLootSum !== null ? ('已录官方价值 ' + summary.officialLootSum + 'M') : ('占本周出货 ' + redPct + '%')
      html += '      <div class="mini-stat-box"><span class="metric-label">大红 (6级) 件数</span><span class="mini-stat-val val-neg">' + summary.redItemsCount + ' 件</span><span class="mini-stat-sub">' + thirdSub + '</span></div>'
    }
    html += '    </div>'
    html += '  </div>'

    // 7 日节奏条
    html += '  <div class="days-strip">'
    for (var d = 0; d < summary.days.length; d++) {
      var day = summary.days[d]
      var rec = day.record
      var cls = 'day-pill-card'
      if (rec) {
        cls += (rec.netProfit < 0 ? ' has-loss' : ' has-data')
      }
      html += '<button type="button" class="' + cls + '" data-day-pill="' + day.date + '" data-has-rec="' + (rec ? '1' : '0') + '">'
      html += '  <div class="day-pill-top"><span>' + day.weekday + '</span><span class="mono">' + day.shortDate + '</span></div>'
      if (rec) {
        var dCls = rec.netProfit < 0 ? 'val-neg' : 'val-pos'
        var matchChipHtml = day.matchCount > 0
          ? ('<span class="day-pill-matches mono">' + day.matchCount + ' 局</span>')
          : '<span class="day-pill-matches muted">未录局数</span>'
        html += '  <div class="day-pill-net ' + dCls + '">' + formatMillion(rec.netProfit) + '</div>'
        html += '  <div class="day-pill-count">' + matchChipHtml + ' · ' + day.itemCount + ' 件</div>'
      } else {
        html += '  <div class="day-pill-net" style="color: var(--text-muted)">-</div>'
        html += '  <div class="day-pill-count">点击补录</div>'
      }
      html += '</button>'
    }
    html += '  </div>'
    html += '</div>'

    // 2. 完整藏品带出墙
    html += '<div class="section-block">'
    html += '  <div class="section-header">'
    html += '    <div class="section-title-wrap">'
    html += '      <h2 class="section-title">本周完整藏品带出</h2>'
    html += '      <span class="mini-badge">共 ' + summary.distinctItemsCount + ' 种 · ' + summary.totalItemsCount + ' 件</span>'
    if (ui.weeklySortBy === 'grade' && filtered.length > 1) {
      html += '      <span class="mini-badge" style="color:var(--accent-green);">房卡置顶 · 3×3优先 · 可拖拽微调</span>'
    }
    html += '    </div>'
    html += '    <div class="section-controls">'
    html += '      <div class="grade-pills" id="weeklyGradeFilter">'
    html += '        <button type="button" class="pill ' + (ui.weeklyFilterGrade === 'all' ? 'active' : '') + '" data-grade="all">全部</button>'
    html += '        <button type="button" class="pill ' + (ui.weeklyFilterGrade === '7' ? 'active' : '') + '" data-grade="7">炫彩</button>'
    html += '        <button type="button" class="pill ' + (ui.weeklyFilterGrade === '6' ? 'active' : '') + '" data-grade="6">大红</button>'
    html += '        <button type="button" class="pill ' + (ui.weeklyFilterGrade === '5' ? 'active' : '') + '" data-grade="5">大金</button>'
    html += '        <button type="button" class="pill ' + (ui.weeklyFilterGrade === '4' ? 'active' : '') + '" data-grade="4">紫及以下</button>'
    html += '      </div>'
    var hasCustomRank = Boolean(store.hasCustomSortRank && store.hasCustomSortRank())
    html += '      <select id="weeklySortSelect" class="select-compact" aria-label="排序方式">'
    html += '        <option value="grade" ' + (ui.weeklySortBy === 'grade' ? 'selected' : '') + '>' + (hasCustomRank ? '自定义 / 智能排序' : '智能排序 (房卡 > 格数)') + '</option>'
    if (summary.hasAnyPrice) {
      html += '        <option value="value" ' + (ui.weeklySortBy === 'value' ? 'selected' : '') + '>按总估值排序</option>'
      html += '        <option value="price" ' + (ui.weeklySortBy === 'price' ? 'selected' : '') + '>按单价排序</option>'
    }
    html += '        <option value="count" ' + (ui.weeklySortBy === 'count' ? 'selected' : '') + '>按数量排序</option>'
    html += '        <option value="name" ' + (ui.weeklySortBy === 'name' ? 'selected' : '') + '>按名称排序</option>'
    html += '      </select>'
    if (ui.weeklySortBy === 'grade' && hasCustomRank) {
      html += '      <button type="button" class="btn-ghost btn-sm" id="btnResetSortRank" title="清除手动拖拽偏移，一键按「房卡置顶 · 3×3优先 · 按格数」重新格式化排序">一键按规则重排</button>'
    }
    html += '      <div class="search-wrap" style="width: 170px;">'
    html += '        <svg class="search-icon" viewBox="0 0 20 20" fill="none"><circle cx="9" cy="9" r="5.5" stroke="currentColor" stroke-width="1.6"/><path d="M13.2 13.2L16.5 16.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
    html += '        <input type="text" id="weeklySearchInput" class="search-input" placeholder="筛本周藏品" value="' + escapeHtml(ui.weeklySearch) + '">'
    html += '      </div>'
    html += '      <button type="button" class="btn-secondary btn-sm" id="btnOpenPriceEditor">'
    html += '        <svg class="icon-sm" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 13.5V16H6.5L14.3 8.2L11.8 5.7L4 13.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M10.5 7L13 9.5" stroke="currentColor" stroke-width="1.5"/></svg>'
    html += '        <span>行情改价</span>'
    html += '      </button>'
    html += '    </div>'
    html += '  </div>'

    if (!filtered.length) {
      html += '<div class="empty-box">'
      html += '  <p>' + (summary.items.length ? '当前筛选条件下没有匹配的藏品' : '本周还没有记录出货藏品明细，点击下方按钮立即记一笔') + '</p>'
      html += '  <button type="button" class="btn-primary btn-sm" id="btnEmptyAdd">+ 记录出货</button>'
      html += '</div>'
    } else {
      var canDragWeekly = ui.weeklySortBy === 'grade' && filtered.length > 1
      html += '<div class="loot-grid" id="weeklyLootGrid">'
      for (var k = 0; k < filtered.length; k++) {
        var row = filtered[k]
        var gCls = getGradeClass(row.item.grade)
        html += '<div class="loot-card ' + gCls + (canDragWeekly ? ' is-draggable' : '') + '" data-inspect-item="' + escapeHtml(row.itemId) + '" data-sort-item="' + escapeHtml(row.itemId) + '"' + (canDragWeekly ? ' draggable="true"' : '') + ' role="button" tabindex="0">'
        html += '  <span class="loot-grade-dot">' + getGradeName(row.item.grade) + '</span>'
        html += '  <span class="loot-qty-badge">x' + row.count + '</span>'
        html += '  <div class="loot-img-box">' + renderItemImg(row.item) + '</div>'
        html += '  <div class="loot-info-bar">'
        html += '    <div class="loot-name" title="' + escapeHtml(row.item.name) + '">' + escapeHtml(row.item.name) + '</div>'
        if (row.hasPrice) {
          html += '    <div class="loot-meta-row"><span>单价 ' + formatPriceWan(row.unitPrice) + '</span><span class="loot-price">约 ' + formatPriceWan(row.totalValue) + '</span></div>'
        } else {
          html += '    <div class="loot-meta-row"><span>' + escapeHtml(row.item.category || '收集品') + '</span><span class="mono">' + escapeHtml(row.item.size || '1x1') + '</span></div>'
        }
        html += '  </div>'
        html += '</div>'
      }
      html += '</div>'
    }
    html += '</div>'

    // 3. 资产周历网格
    html += '<div class="section-block">'
    html += '  <div class="section-header">'
    html += '    <div class="section-title-wrap">'
    html += '      <h2 class="section-title">资产周历</h2>'
    html += '      <span class="week-range-badge">点击任意一周切换战报</span>'
    html += '    </div>'
    html += '  </div>'
    html += '  <div class="calendar-grid">'
    for (var w = 0; w < weeks.length; w++) {
      var wk = weeks[w]
      var isActive = wk.weekStart === summary.weekStart
      var valCls = wk.netProfit === null ? '' : (wk.netProfit < 0 ? 'val-neg' : 'val-pos')
      var footText = wk.hasDaily
        ? ('已录 ' + wk.daysWithRecordCount + ' 天' + (wk.totalMatches > 0 ? (' · ' + wk.totalMatches + ' 局') : '') + ' · ' + wk.totalItemsCount + ' 件')
        : (wk.isHistoricalOnly ? '历史周净收益' : '暂无记录')
      html += '<button type="button" class="cal-card ' + (isActive ? 'active' : '') + '" data-select-week="' + wk.weekStart + '">'
      html += '  <div class="cal-card-top"><span class="cal-date-range">' + wk.label + '</span><span class="cal-week-num">第' + wk.weekNum + '周</span></div>'
      html += '  <div class="cal-net-val ' + valCls + '">' + formatMillion(wk.netProfit) + '</div>'
      html += '  <div class="cal-card-foot"><span>' + footText + '</span><span>' + (wk.distinctItemsCount ? wk.distinctItemsCount + ' 种' : '') + '</span></div>'
      html += '</button>'
    }
    html += '  </div>'
    html += '</div>'

    var container = $('viewWeekly')
    container.innerHTML = html

    // 绑定周报视图事件
    var prevBtn = $('btnPrevWeek')
    var nextBtn = $('btnNextWeek')
    if (prevBtn && hasPrev) {
      prevBtn.onclick = function () {
        ui.selectedWeekStart = weeks[curIdx + 1].weekStart
        renderWeeklyView()
      }
    }
    if (nextBtn && hasNext) {
      nextBtn.onclick = function () {
        ui.selectedWeekStart = weeks[curIdx - 1].weekStart
        renderWeeklyView()
      }
    }

    var addWeekBtn = $('btnAddThisWeek')
    if (addWeekBtn) {
      addWeekBtn.onclick = function () {
        var today = store.getTodayStr()
        var targetDate = store.getWeekStart(today) === summary.weekStart ? today : summary.weekStart
        openDrawer(targetDate)
      }
    }

    var editHistBtn = $('btnEditHistWeek')
    if (editHistBtn) {
      editHistBtn.onclick = function () {
        openHistoricalWeekModal(summary)
      }
    }

    var emptyAddBtn = $('btnEmptyAdd')
    if (emptyAddBtn) {
      emptyAddBtn.onclick = function () {
        openDrawer(summary.weekStart)
      }
    }

    // 7 日格点击
    var dayPills = container.querySelectorAll('[data-day-pill]')
    for (var p = 0; p < dayPills.length; p++) {
      dayPills[p].onclick = function () {
        var dStr = this.getAttribute('data-day-pill')
        var hasRec = this.getAttribute('data-has-rec') === '1'
        if (hasRec) {
          ui.selectedDayDate = dStr
          switchTab('daily')
        } else {
          openDrawer(dStr)
        }
      }
    }

    // 筛选、排序、搜索
    var filterBtns = container.querySelectorAll('#weeklyGradeFilter .pill')
    for (var fb = 0; fb < filterBtns.length; fb++) {
      filterBtns[fb].onclick = function () {
        ui.weeklyFilterGrade = this.getAttribute('data-grade')
        renderWeeklyView()
      }
    }

    var sortSel = $('weeklySortSelect')
    if (sortSel) {
      sortSel.onchange = function () {
        ui.weeklySortBy = this.value
        renderWeeklyView()
      }
    }

    if ($('btnResetSortRank')) {
      $('btnResetSortRank').onclick = function () {
        store.resetCustomSortRank()
        showToast('已按「房卡置顶 · 3×3优先 · 格子数」一键重排')
        renderWeeklyView()
      }
    }

    var searchInp = $('weeklySearchInput')
    if (searchInp) {
      searchInp.oninput = function () {
        ui.weeklySearch = this.value
        var pos = this.selectionStart
        renderWeeklyView()
        var nextInp = $('weeklySearchInput')
        if (nextInp) {
          nextInp.focus()
          nextInp.setSelectionRange(pos, pos)
        }
      }
    }

    // 点击藏品查看详情弹窗（拖拽结束瞬间不误触）
    var cards = container.querySelectorAll('[data-inspect-item]')
    for (var c = 0; c < cards.length; c++) {
      cards[c].onclick = function () {
        if (window.__deltaLootDragging) return
        var itemId = this.getAttribute('data-inspect-item')
        openItemDetailModal(itemId, summary)
      }
    }

    if (ui.weeklySortBy === 'grade' && filtered.length > 1) {
      bindLootGridDragSort($('weeklyLootGrid'), renderWeeklyView)
    }

    // 点击资产周历切周
    var calBtns = container.querySelectorAll('[data-select-week]')
    for (var cb = 0; cb < calBtns.length; cb++) {
      calBtns[cb].onclick = function () {
        ui.selectedWeekStart = this.getAttribute('data-select-week')
        renderWeeklyView()
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    }

    var priceBtn = $('btnOpenPriceEditor')
    if (priceBtn) {
      priceBtn.onclick = function () {
        openPriceEditorModal(summary)
      }
    }
  }

  /* =========================================================
   * 视图 2：每日记录详情与快速微调
   * =======================================================*/
  function renderDailyView () {
    var list = store.getAllDailyRecords()
    if (!ui.selectedDayDate && list.length) {
      ui.selectedDayDate = list[0].date
    }
    if (ui.selectedDayDate && !store.getDayRecord(ui.selectedDayDate) && list.length) {
      ui.selectedDayDate = list[0].date
    }

    var current = ui.selectedDayDate ? store.getDayRecord(ui.selectedDayDate) : null
    var html = '<div class="daily-layout">'

    // 左侧列表
    html += '<aside class="daily-sidebar">'
    html += '  <div class="daily-sidebar-head">'
    html += '    <strong style="font-size: 14px;">每日战报列表 (' + list.length + ')</strong>'
    html += '    <button type="button" class="btn-primary btn-sm" id="btnDailyNew">+ 新增</button>'
    html += '  </div>'
    html += '  <div class="daily-list">'
    if (!list.length) {
      html += '<div class="empty-box"><p>还没有每日记录</p></div>'
    } else {
      for (var i = 0; i < list.length; i++) {
        var r = list[i]
        var countSum = (r.items || []).reduce(function (s, x) { return s + (Number(x.count) || 0) }, 0)
        var dayMatches = store.getDayMatchCount(r)
        var matchSubStr = dayMatches > 0 ? (dayMatches + ' 局') : '未录局数'
        var isAct = current && current.date === r.date
        var nCls = r.netProfit < 0 ? 'val-neg' : 'val-pos'
        html += '<button type="button" class="daily-list-item ' + (isAct ? 'active' : '') + '" data-pick-day="' + r.date + '">'
        html += '  <div><div class="mono" style="font-weight: 600; font-size: 13px;">' + r.date + '</div><div style="font-size: 11px; color: var(--text-muted);">第' + r.weekNum + '周 · ' + matchSubStr + ' · ' + countSum + ' 件</div></div>'
        html += '  <div class="mono ' + nCls + '" style="font-weight: 700;">' + formatMillion(r.netProfit) + '</div>'
        html += '</button>'
      }
    }
    html += '  </div>'
    html += '</aside>'

    // 右侧详情
    html += '<div class="daily-detail-card">'
    if (!current) {
      html += '<div class="empty-box"><p>请选择左侧日期或点击新增一条每日战报</p><button type="button" class="btn-primary" id="btnDailyEmptyNew">+ 新增每日记录</button></div>'
    } else {
      var wInfo = store.getWeekInfo(store.getWeekStart(current.date))
      var curItems = (current.items || []).map(function (entry) {
        var meta = store.getItemById(entry.itemId)
        var eff = store.getEffectiveItemPrice(entry.itemId, entry.unitPrice)
        return {
          itemId: entry.itemId,
          count: Number(entry.count) || 0,
          unitPrice: eff.price,
          hasPrice: eff.hasPrice,
          isLockedPrice: eff.source === 'locked',
          item: meta
        }
      }).sort(function (a, b) {
        var wDiff = store.getItemSortWeight(b.item) - store.getItemSortWeight(a.item)
        if (wDiff !== 0) return wDiff
        if (a.hasPrice && b.hasPrice && (b.count * b.unitPrice) !== (a.count * a.unitPrice)) {
          return (b.count * b.unitPrice) - (a.count * a.unitPrice)
        }
        var pDiff = (Number(b.item && b.item.price) || 0) - (Number(a.item && a.item.price) || 0)
        if (pDiff !== 0) return pDiff
        if (b.count !== a.count) return b.count - a.count
        return String((a.item && a.item.name) || '').localeCompare(String((b.item && b.item.name) || ''), 'zh-CN')
      })
      var dayTotalCount = curItems.reduce(function (s, x) { return s + x.count }, 0)
      var dayHasAnyPrice = curItems.some(function (x) { return x.hasPrice })
      var dayTotalVal = curItems.reduce(function (s, x) { return s + (x.hasPrice ? x.count * x.unitPrice : 0) }, 0)
      var cNetCls = current.netProfit < 0 ? 'val-neg' : 'val-pos'

      html += '<div class="daily-detail-head">'
      html += '  <div>'
      html += '    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">'
      html += '      <h2 class="week-title mono" style="margin:0;">' + current.date + '</h2>'
      html += '      <span class="status-tag">第 ' + wInfo.weekNum + ' 周 (' + wInfo.label + ')</span>'
      html += '    </div>'
      if (current.note) {
        html += '    <p style="margin:6px 0 0; font-size:12.5px; color:var(--text-secondary);">' + escapeHtml(current.note) + '</p>'
      }
      html += '  </div>'
      html += '  <div class="section-controls">'
      html += '    <button type="button" class="btn-secondary btn-sm" id="btnEditCurrentDay">编辑当天</button>'
      html += '    <button type="button" class="btn-ghost btn-sm" id="btnDeleteCurrentDay">删除</button>'
      html += '  </div>'
      html += '</div>'

      var curMatchCount = store.getDayMatchCount(current)
      var detailMatchCount = (current.matches && current.matches.length) || 0
      html += '<div class="profit-group daily-profit-group" style="margin-top: 16px;">'
      html += '  <div class="metric-item"><span class="metric-label">当日带出价值</span><span class="metric-value sm">' + (current.bringOut !== null ? current.bringOut + 'M' : '-') + '</span></div>'
      html += '  <div class="metric-item"><span class="metric-label">当日亏损价值</span><span class="metric-value sm val-neg">' + (current.loss !== null ? current.loss + 'M' : '-') + '</span></div>'
      html += '  <div class="metric-item"><span class="metric-label">当日净收益</span><span class="metric-value ' + cNetCls + '">' + formatMillion(current.netProfit) + '</span></div>'
      html += '  <div class="metric-item">'
      html += '    <span class="metric-label">当日对局数</span>'
      if (curMatchCount > 0) {
        html += '    <span class="metric-value sm val-neutral">' + curMatchCount + ' 局</span>'
        if (detailMatchCount > 0 && detailMatchCount !== curMatchCount) {
          html += '    <span class="metric-sub">已录明细 ' + detailMatchCount + ' 局</span>'
        }
      } else {
        html += '    <button type="button" class="metric-fill-btn" id="btnQuickFillMatches">未录入 · 点击补填</button>'
      }
      html += '  </div>'
      html += '</div>'

      var cb = current.combat || {}
      var hasExtraCombat = (cb.extractRate !== null && cb.extractRate !== undefined) || cb.kills || cb.weapon
      if (hasExtraCombat) {
        html += '<div class="combat-strip">'
        if (cb.extractRate !== null && cb.extractRate !== undefined) html += '<div class="combat-cell"><span>撤离率</span><strong class="mono val-pos">' + cb.extractRate + '%</strong></div>'
        if (cb.kills) html += '<div class="combat-cell"><span>总击败数</span><strong class="mono">' + cb.kills + ' 个</strong></div>'
        if (cb.weapon) html += '<div class="combat-cell"><span>本命枪械</span><strong>' + escapeHtml(cb.weapon) + '</strong></div>'
        html += '</div>'
      }

      var officialValBadge = current.officialLootValue !== null && current.officialLootValue !== undefined
        ? ' · 官方日报 ' + current.officialLootValue + 'M'
        : ''
      var dayEstBadge = dayHasAnyPrice ? (' · 估值 ' + formatPriceWan(dayTotalVal)) : ''
      var hasMatches = Boolean(current.matches && current.matches.length)
      var activeSubTab = hasMatches ? ui.dailySubTab : 'loot'

      if (hasMatches) {
        html += '<div class="daily-subtabs" role="tablist" aria-label="逐日明细内容切换">'
        html += '  <button type="button" class="daily-subtab-btn ' + (activeSubTab === 'loot' ? 'active' : '') + '" data-daily-subtab="loot">当日藏品汇总 <span class="subtab-count">' + curItems.length + '种 · ' + dayTotalCount + '件</span></button>'
        html += '  <button type="button" class="daily-subtab-btn ' + (activeSubTab === 'matches' ? 'active' : '') + '" data-daily-subtab="matches">单局出货流水 <span class="subtab-count">' + current.matches.length + '局</span></button>'
        html += '</div>'
      }

      if (activeSubTab === 'loot') {
        var canDragDaily = curItems.length > 1
        html += '<div class="section-block" style="margin-top: 18px;">'
        html += '  <div class="section-header">'
        html += '    <div class="section-title-wrap"><h3 class="section-title" style="font-size:15px;">当日带出全部藏品</h3><span class="mini-badge">共 ' + curItems.length + ' 种 · ' + dayTotalCount + ' 件' + dayEstBadge + officialValBadge + '</span>' + (canDragDaily ? '<span class="mini-badge" style="color:var(--accent-green);">可拖拽调整全局价值顺位</span>' : '') + '</div>'
        if (canDragDaily && store.hasCustomSortRank && store.hasCustomSortRank()) {
          html += '    <div class="section-controls"><button type="button" class="btn-ghost btn-sm" id="btnDailyResetSort" title="清除手动拖拽偏移，一键按规则重新排序">一键按规则重排</button></div>'
        }
        html += '  </div>'
        if (!curItems.length) {
          html += '<div class="empty-box"><p>当天尚未勾选出货藏品</p><button type="button" class="btn-secondary btn-sm" id="btnAddItemsForDay">添加藏品</button></div>'
        } else {
          html += '<div class="loot-grid" id="dailyLootGrid">'
          for (var j = 0; j < curItems.length; j++) {
            var row = curItems[j]
            html += '<div class="loot-card ' + getGradeClass(row.item.grade) + (canDragDaily ? ' is-draggable' : '') + '" data-sort-item="' + escapeHtml(row.itemId) + '" data-daily-inspect="' + escapeHtml(row.itemId) + '"' + (canDragDaily ? ' draggable="true"' : '') + '>'
            html += '  <span class="loot-grade-dot">' + getGradeName(row.item.grade) + '</span>'
            html += '  <div class="quick-adjust-bar">'
            html += '    <button type="button" class="adj-btn" draggable="false" data-adj-id="' + escapeHtml(row.itemId) + '" data-delta="-1" aria-label="减少">-</button>'
            html += '    <span class="adj-count">x' + row.count + '</span>'
            html += '    <button type="button" class="adj-btn" draggable="false" data-adj-id="' + escapeHtml(row.itemId) + '" data-delta="1" aria-label="增加">+</button>'
            html += '  </div>'
            html += '  <div class="loot-img-box">' + renderItemImg(row.item) + '</div>'
            html += '  <div class="loot-info-bar">'
            html += '    <div class="loot-name">' + escapeHtml(row.item.name) + '</div>'
            if (row.hasPrice) {
              html += '    <div class="loot-meta-row"><span>' + (row.isLockedPrice ? '当日价 ' : '单价 ') + formatPriceWan(row.unitPrice) + '</span><span class="loot-price">' + formatPriceWan(row.count * row.unitPrice) + '</span></div>'
            } else {
              html += '    <div class="loot-meta-row"><span>' + escapeHtml(row.item.category || '收集品') + '</span><span class="mono">' + escapeHtml(row.item.size || '1x1') + '</span></div>'
            }
            html += '  </div>'
            html += '</div>'
          }
          html += '</div>'
        }
        html += '</div>'
      } else if (hasMatches) {
        var matchLootSum = 0
        var redMatchCount = 0
        var extractedMatchCount = 0
        var safeMatchCount = 0
        var enrichedMatches = []
        for (var ms = 0; ms < current.matches.length; ms++) {
          var rawM = current.matches[ms]
          matchLootSum += Number(rawM.lootValue) || 0
          var sortedMItems = (rawM.items || []).map(function (mIt) {
            var catItem = store.getItemById(mIt.itemId)
            return {
              itemId: mIt.itemId,
              count: Number(mIt.count) || 0,
              item: catItem,
              grade: catItem ? Number(catItem.grade) || 0 : 5,
              name: catItem ? catItem.name : mIt.itemId
            }
          }).sort(function (a, b) {
            var wDiff = store.getItemSortWeight(b.item) - store.getItemSortWeight(a.item)
            if (wDiff !== 0) return wDiff
            var pDiff = (Number(b.item && b.item.price) || 0) - (Number(a.item && a.item.price) || 0)
            if (pDiff !== 0) return pDiff
            return b.count - a.count
          })
          var hasRed = sortedMItems.some(function (x) { return x.grade >= 6 })
          if (hasRed) redMatchCount += 1
          if (rawM.extracted) extractedMatchCount += 1
          else safeMatchCount += 1
          enrichedMatches.push({
            raw: rawM,
            hasRed: hasRed,
            items: sortedMItems
          })
        }

        var filteredMatches = enrichedMatches.filter(function (entry) {
          if (ui.matchFilter === 'red') return entry.hasRed
          if (ui.matchFilter === 'extracted') return Boolean(entry.raw.extracted)
          if (ui.matchFilter === 'safe') return !entry.raw.extracted
          return true
        })

        filteredMatches.sort(function (a, b) {
          if (ui.matchSort === 'value_desc') {
            var valDiff = (Number(b.raw.lootValue) || 0) - (Number(a.raw.lootValue) || 0)
            if (valDiff !== 0) return valDiff
          }
          return String(b.raw.time || '').localeCompare(String(a.raw.time || ''))
        })

        var isExpandedAll = ui.matchPageSize === 'all'
        var pageSizeNum = isExpandedAll ? Math.max(1, filteredMatches.length) : 6
        var totalPages = isExpandedAll ? 1 : Math.max(1, Math.ceil(filteredMatches.length / pageSizeNum))
        if (ui.matchPage < 1) ui.matchPage = 1
        if (ui.matchPage > totalPages) ui.matchPage = totalPages
        var startIdx = isExpandedAll ? 0 : (ui.matchPage - 1) * pageSizeNum
        var endIdx = isExpandedAll ? filteredMatches.length : Math.min(filteredMatches.length, startIdx + pageSizeNum)
        var pageMatches = filteredMatches.slice(startIdx, endIdx)

        html += '<div class="section-block" style="margin-top: 18px;">'
        html += '  <div class="section-header">'
        html += '    <div class="section-title-wrap"><h3 class="section-title" style="font-size:15px;">单局出货流水</h3><span class="mini-badge">已录 ' + current.matches.length + ' 局 · 自动去重 · 收获 ' + formatPriceWan(matchLootSum) + '</span></div>'
        html += '    <div class="section-controls">'
        html += '      <select class="select-compact" id="dailyMatchSort" aria-label="对局排序">'
        html += '        <option value="time_desc" ' + (ui.matchSort === 'time_desc' ? 'selected' : '') + '>时间倒序</option>'
        html += '        <option value="value_desc" ' + (ui.matchSort === 'value_desc' ? 'selected' : '') + '>收获最高</option>'
        html += '      </select>'
        html += '    </div>'
        html += '  </div>'

        html += '  <div class="matches-toolbar">'
        html += '    <div class="grade-pills">'
        html += '      <button type="button" class="pill ' + (ui.matchFilter === 'all' ? 'active' : '') + '" data-match-filter="all">全部 (' + current.matches.length + ')</button>'
        html += '      <button type="button" class="pill ' + (ui.matchFilter === 'red' ? 'active' : '') + '" data-match-filter="red">出红局 (' + redMatchCount + ')</button>'
        html += '      <button type="button" class="pill ' + (ui.matchFilter === 'extracted' ? 'active' : '') + '" data-match-filter="extracted">成功撤离 (' + extractedMatchCount + ')</button>'
        html += '      <button type="button" class="pill ' + (ui.matchFilter === 'safe' ? 'active' : '') + '" data-match-filter="safe">安全箱带出 (' + safeMatchCount + ')</button>'
        html += '    </div>'
        html += '  </div>'

        if (!pageMatches.length) {
          html += '  <div class="empty-box"><p>当前筛选条件下暂无对局记录</p></div>'
        } else {
          html += '  <div class="matches-grid">'
          for (var mIdx = 0; mIdx < pageMatches.length; mIdx++) {
            var mWrap = pageMatches[mIdx]
            var m = mWrap.raw
            var statusCls = (m.isSummaryBatch || m.extracted) ? 'ok' : 'safe'
            var statusText = m.isSummaryBatch ? '合并补录' : (m.extracted ? '成功撤离' : '安全箱带出')
            var matchValueText = Number(m.lootValue || 0) > 0
              ? ('行动收获 ' + Number(m.lootValue).toLocaleString('zh-CN'))
              : 'PC端合并补录'
            html += '    <div class="match-row ' + (mWrap.hasRed ? 'has-red' : '') + '">'
            html += '      <div class="match-head">'
            html += '        <div class="match-meta">'
            html += '          <span class="match-time">' + escapeHtml(m.time || '--:--') + '</span>'
            html += '          <span class="match-map">' + escapeHtml(m.map || '未知战区') + '</span>'
            html += '          <span class="match-status ' + statusCls + '">' + statusText + '</span>'
            html += '        </div>'
            html += '        <span class="match-value">' + matchValueText + '</span>'
            html += '      </div>'
            if (mWrap.items.length) {
              html += '      <div class="match-loot-tags">'
              for (var mi = 0; mi < mWrap.items.length; mi++) {
                var mIt = mWrap.items[mi]
                var gradeCls = getGradeClass(mIt.grade)
                var thumbHtml = mIt.item
                  ? renderItemImg(mIt.item)
                  : '<div class="loot-fallback-icon">' + escapeHtml(String(mIt.name || '?').slice(0, 1)) + '</div>'
                html += '        <button type="button" class="match-tag ' + gradeCls + '" data-match-item="' + escapeHtml(mIt.itemId) + '" title="点击查看 ' + escapeHtml(mIt.name) + ' 详情">'
                html += '          <span class="match-tag-thumb">' + thumbHtml + '</span>'
                html += '          <span class="match-tag-name">' + escapeHtml(mIt.name) + '</span>'
                html += '          <span class="match-tag-count ' + (mIt.count > 1 ? 'multi' : '') + '">x' + mIt.count + '</span>'
                html += '        </button>'
              }
              html += '      </div>'
            } else {
              html += '      <div class="match-empty-note">本局无大金及以上藏品</div>'
            }
            html += '    </div>'
          }
          html += '  </div>'
        }

        if (filteredMatches.length > 6) {
          html += '  <div class="matches-pagination">'
          html += '    <span class="page-info">' + (isExpandedAll
            ? ('已展开全部 ' + filteredMatches.length + ' 局')
            : ('显示第 ' + (startIdx + 1) + '-' + endIdx + ' 局 / 共 ' + filteredMatches.length + ' 局')) + '</span>'
          if (!isExpandedAll) {
            html += '    <div class="page-controls">'
            html += '      <button type="button" class="page-btn" data-match-page="' + (ui.matchPage - 1) + '" ' + (ui.matchPage <= 1 ? 'disabled' : '') + '>上一页</button>'
            for (var pg = 1; pg <= totalPages; pg++) {
              html += '      <button type="button" class="page-btn ' + (pg === ui.matchPage ? 'active' : '') + '" data-match-page="' + pg + '">' + pg + '</button>'
            }
            html += '      <button type="button" class="page-btn" data-match-page="' + (ui.matchPage + 1) + '" ' + (ui.matchPage >= totalPages ? 'disabled' : '') + '>下一页</button>'
            html += '    </div>'
          }
          html += '    <button type="button" class="btn-secondary btn-sm" id="btnToggleMatchPageSize">' + (isExpandedAll ? '恢复分页 (6局/页)' : '展开全部') + '</button>'
          html += '  </div>'
        }
        html += '</div>'
      }
    }
    html += '</div></div>'

    var container = $('viewDaily')
    container.innerHTML = html

    var pickBtns = container.querySelectorAll('[data-pick-day]')
    for (var p = 0; p < pickBtns.length; p++) {
      pickBtns[p].onclick = function () {
        ui.selectedDayDate = this.getAttribute('data-pick-day')
        ui.matchPage = 1
        ui.matchFilter = 'all'
        renderDailyView()
      }
    }

    var subTabBtns = container.querySelectorAll('[data-daily-subtab]')
    for (var st = 0; st < subTabBtns.length; st++) {
      subTabBtns[st].onclick = function () {
        ui.dailySubTab = this.getAttribute('data-daily-subtab') || 'loot'
        renderDailyView()
      }
    }

    var matchFilterBtns = container.querySelectorAll('[data-match-filter]')
    for (var mf = 0; mf < matchFilterBtns.length; mf++) {
      matchFilterBtns[mf].onclick = function () {
        ui.matchFilter = this.getAttribute('data-match-filter') || 'all'
        ui.matchPage = 1
        renderDailyView()
      }
    }

    var matchSortEl = $('dailyMatchSort')
    if (matchSortEl) {
      matchSortEl.onchange = function () {
        ui.matchSort = this.value || 'time_desc'
        ui.matchPage = 1
        renderDailyView()
      }
    }

    var matchPageBtns = container.querySelectorAll('[data-match-page]')
    for (var mp = 0; mp < matchPageBtns.length; mp++) {
      matchPageBtns[mp].onclick = function () {
        if (this.disabled) return
        var targetPage = Number(this.getAttribute('data-match-page'))
        if (!isNaN(targetPage) && targetPage >= 1) {
          ui.matchPage = targetPage
          renderDailyView()
        }
      }
    }

    var togglePageSizeBtn = $('btnToggleMatchPageSize')
    if (togglePageSizeBtn) {
      togglePageSizeBtn.onclick = function () {
        ui.matchPageSize = ui.matchPageSize === 'all' ? 6 : 'all'
        ui.matchPage = 1
        renderDailyView()
      }
    }

    var matchItemBtns = container.querySelectorAll('[data-match-item]')
    for (var mb = 0; mb < matchItemBtns.length; mb++) {
      matchItemBtns[mb].onclick = function () {
        openItemDetailModal(this.getAttribute('data-match-item'), null)
      }
    }

    var newBtn = $('btnDailyNew') || $('btnDailyEmptyNew')
    if (newBtn) {
      newBtn.onclick = function () { openDrawer(store.getTodayStr()) }
    }
    if ($('btnDailyNew')) {
      $('btnDailyNew').onclick = function () { openDrawer(store.getTodayStr()) }
    }

    if ($('btnEditCurrentDay')) {
      $('btnEditCurrentDay').onclick = function () { openDrawer(current.date) }
    }
    if ($('btnQuickFillMatches')) {
      $('btnQuickFillMatches').onclick = function () { openDrawer(current.date, { focusMatches: true }) }
    }
    if ($('btnAddItemsForDay')) {
      $('btnAddItemsForDay').onclick = function () { openDrawer(current.date) }
    }
    if ($('btnDeleteCurrentDay')) {
      $('btnDeleteCurrentDay').onclick = function () {
        if (window.confirm('确定删除 ' + current.date + ' 的战报记录吗？')) {
          store.deleteDayRecord(current.date)
          ui.selectedDayDate = null
          showToast('已删除 ' + current.date + ' 的记录')
          renderDailyView()
        }
      }
    }

    var adjBtns = container.querySelectorAll('[data-adj-id]')
    for (var a = 0; a < adjBtns.length; a++) {
      adjBtns[a].ondragstart = function (e) { e.preventDefault(); e.stopPropagation() }
      adjBtns[a].onclick = function (e) {
        e.stopPropagation()
        var itemId = this.getAttribute('data-adj-id')
        var delta = Number(this.getAttribute('data-delta'))
        store.adjustDayItemCount(current.date, itemId, delta)
        renderDailyView()
      }
    }

    var dailyInspectCards = container.querySelectorAll('[data-daily-inspect]')
    for (var di = 0; di < dailyInspectCards.length; di++) {
      dailyInspectCards[di].onclick = function () {
        if (window.__deltaLootDragging) return
        openItemDetailModal(this.getAttribute('data-daily-inspect'), null)
      }
    }

    if ($('btnDailyResetSort')) {
      $('btnDailyResetSort').onclick = function () {
        store.resetCustomSortRank()
        showToast('已按「房卡置顶 · 3×3优先 · 格子数」一键重排')
        renderDailyView()
      }
    }

    bindLootGridDragSort($('dailyLootGrid'), renderDailyView)
  }

  /**
   * 为藏品网格绑定原生拖拽排序（自动保存全局价值排位并同步云端）
   */
  function bindLootGridDragSort (gridEl, onReordered) {
    if (!gridEl) return
    var cards = gridEl.querySelectorAll('[data-sort-item]')
    if (cards.length < 2) return
    var visibleIds = []
    for (var i = 0; i < cards.length; i++) {
      visibleIds.push(cards[i].getAttribute('data-sort-item'))
    }
    var draggedId = null

    function clearDropMarks () {
      for (var c = 0; c < cards.length; c++) {
        cards[c].classList.remove('drag-over-before', 'drag-over-after')
      }
    }

    for (var idx = 0; idx < cards.length; idx++) {
      (function (card) {
        var itemId = card.getAttribute('data-sort-item')
        card.ondragstart = function (e) {
          draggedId = itemId
          window.__deltaLootDragging = true
          card.classList.add('is-dragging')
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', itemId)
          }
        }
        card.ondragover = function (e) {
          if (!draggedId || draggedId === itemId) return
          e.preventDefault()
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
          var rect = card.getBoundingClientRect()
          var placeAfter = (e.clientX - rect.left) > (rect.width / 2)
          clearDropMarks()
          card.classList.add(placeAfter ? 'drag-over-after' : 'drag-over-before')
        }
        card.ondragleave = function () {
          card.classList.remove('drag-over-before', 'drag-over-after')
        }
        card.ondrop = function (e) {
          e.preventDefault()
          clearDropMarks()
          if (!draggedId || draggedId === itemId) return
          var rect = card.getBoundingClientRect()
          var placeAfter = (e.clientX - rect.left) > (rect.width / 2)
          if (store.reorderItemsByVisibleList(visibleIds, draggedId, itemId, placeAfter)) {
            showToast('已保存自定义价值排位')
            if (typeof onReordered === 'function') onReordered()
          }
        }
        card.ondragend = function () {
          draggedId = null
          card.classList.remove('is-dragging')
          clearDropMarks()
          window.setTimeout(function () {
            window.__deltaLootDragging = false
          }, 80)
        }
      })(cards[idx])
    }
  }

  /* =========================================================
   * 视图 3：生涯统计 + SVG 趋势图 + 全量图鉴库
   * =======================================================*/
  function renderTrendSvg (trendWeeks) {
    if (!trendWeeks.length) {
      return '<div class="empty-box"><p>暂无足够周数据绘制趋势图</p></div>'
    }
    var w = 680
    var h = 210
    var padL = 42
    var padR = 20
    var padT = 22
    var padB = 34
    var plotW = w - padL - padR
    var plotH = h - padT - padB

    var vals = trendWeeks.map(function (x) { return Number(x.netProfit) || 0 })
    var minV = Math.min(0, Math.min.apply(null, vals) - 10)
    var maxV = Math.max(20, Math.max.apply(null, vals) + 12)
    var range = Math.max(1, maxV - minV)

    function xPos (idx) {
      if (trendWeeks.length === 1) return padL + plotW / 2
      return padL + (idx / (trendWeeks.length - 1)) * plotW
    }

    function yPos (v) {
      return padT + ((maxV - v) / range) * plotH
    }

    var zeroY = yPos(0)
    var points = trendWeeks.map(function (wk, idx) {
      return {
        x: xPos(idx),
        y: yPos(wk.netProfit),
        wk: wk
      }
    })

    var pathD = points.map(function (pt, idx) {
      return (idx === 0 ? 'M' : 'L') + pt.x.toFixed(1) + ',' + pt.y.toFixed(1)
    }).join(' ')

    var areaD = pathD +
      ' L' + points[points.length - 1].x.toFixed(1) + ',' + zeroY.toFixed(1) +
      ' L' + points[0].x.toFixed(1) + ',' + zeroY.toFixed(1) + ' Z'

    var svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="100%" preserveAspectRatio="none">'
    svg += '<defs><linearGradient id="trendAreaGrad" x1="0" y1="0" x2="0" y2="1">'
    svg += '<stop offset="0%" stop-color="#22e58b" stop-opacity="0.32"/>'
    svg += '<stop offset="100%" stop-color="#22e58b" stop-opacity="0.01"/>'
    svg += '</linearGradient></defs>'

    // 水平辅助线
    var ticks = [maxV, (maxV + minV) / 2, 0]
    for (var t = 0; t < ticks.length; t++) {
      var ty = yPos(ticks[t])
      svg += '<line x1="' + padL + '" y1="' + ty.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + ty.toFixed(1) + '" stroke="rgba(255,255,255,' + (ticks[t] === 0 ? '0.18' : '0.06') + ')" stroke-dasharray="' + (ticks[t] === 0 ? '' : '3 3') + '"/>'
      svg += '<text x="' + (padL - 8) + '" y="' + (ty + 4).toFixed(1) + '" text-anchor="end" fill="#64748b" font-size="10" font-family="JetBrains Mono, monospace">' + Math.round(ticks[t]) + 'M</text>'
    }

    svg += '<path d="' + areaD + '" fill="url(#trendAreaGrad)"/>'
    svg += '<path d="' + pathD + '" fill="none" stroke="#22e58b" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>'

    for (var p = 0; p < points.length; p++) {
      var pt = points[p]
      var dotColor = pt.wk.netProfit < 0 ? '#f2555a' : '#22e58b'
      svg += '<circle class="chart-node" cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="4.5" fill="' + dotColor + '" stroke="#0a0d12" stroke-width="2" data-week-label="第' + pt.wk.weekNum + '周 (' + pt.wk.label + ')" data-week-net="' + formatMillion(pt.wk.netProfit) + '" style="cursor:pointer;"/>'
      svg += '<text x="' + pt.x.toFixed(1) + '" y="' + (h - 10) + '" text-anchor="middle" fill="#8c98a8" font-size="10" font-family="JetBrains Mono, monospace">W' + pt.wk.weekNum + '</text>'
    }
    svg += '</svg>'
    return svg
  }

  function renderCareerView () {
    var stats = store.getCareerStats()
    var allItems = store.getAllItems()

    var filteredCatalog = allItems.filter(function (item) {
      if (ui.careerFilterGrade === '7' && item.grade < 7) return false
      if (ui.careerFilterGrade === '6' && item.grade !== 6) return false
      if (ui.careerFilterGrade === '5' && item.grade !== 5) return false
      if (ui.careerFilterGrade === '4' && item.grade > 4) return false
      if (ui.careerSearch) {
        var q = ui.careerSearch.trim().toLowerCase()
        var nHit = (item.name || '').toLowerCase().indexOf(q) !== -1
        var pHit = (item.pinyin || '').toLowerCase().indexOf(q) !== -1
        if (!nHit && !pHit) return false
      }
      return true
    })

    var redCollectPct = stats.catalogRedTotal > 0
      ? Math.round((stats.distinctRedRecorded / stats.catalogRedTotal) * 100)
      : 0

    var html = ''
    // KPI 栏
    html += '<div class="kpi-grid">'
    html += '  <div class="kpi-card"><span class="kpi-title">生涯累计净收益</span><span class="kpi-val val-pos">' + formatMillion(stats.totalNetProfit) + '</span><span class="kpi-sub">已统计 ' + stats.activeWeeksCount + ' 个活跃周' + (stats.totalMatches > 0 ? (' · 累计 ' + stats.totalMatches + ' 局') : '') + '</span></div>'
    html += '  <div class="kpi-card"><span class="kpi-title">单周巅峰收益</span><span class="kpi-val val-pos">' + (stats.bestWeek ? formatMillion(stats.bestWeek.netProfit) : '-') + '</span><span class="kpi-sub">' + (stats.bestWeek ? ('第' + stats.bestWeek.weekNum + '周 (' + stats.bestWeek.label + ')') : '暂无') + '</span></div>'
    html += '  <div class="kpi-card"><span class="kpi-title">生涯大红 / 房卡</span><span class="kpi-val"><span class="val-neg">' + stats.totalRedItems + ' 红</span> <span class="kpi-sep">·</span> <span class="val-card">' + stats.totalKeycards + ' 卡</span></span><span class="kpi-sub">' + (stats.activeDaysCount > 0 ? ('日均 ' + (Math.round((stats.totalRedItems / stats.activeDaysCount) * 10) / 10) + ' 红 · ') : '') + '共记明细 ' + stats.totalItems + ' 件</span></div>'
    html += '  <div class="kpi-card"><span class="kpi-title">大红图鉴收集度</span><span class="kpi-val">' + stats.distinctRedRecorded + ' / ' + stats.catalogRedTotal + ' 种</span><span class="kpi-sub">已点亮 ' + redCollectPct + '% · 房卡已出 ' + stats.distinctKeycardRecorded + ' 种</span></div>'
    html += '</div>'

    var rankTab = ui.careerRankTab || 'red'
    var rankList = rankTab === 'keycard'
      ? stats.topKeycardItems
      : (rankTab === 'all' ? stats.topHighValueItems : stats.topRedItems)
    var emptyRankText = rankTab === 'keycard'
      ? '暂无房卡出货记录'
      : (rankTab === 'all' ? '暂无大红或房卡出货记录' : '暂无大红出货记录')

    // 图表与排行榜
    html += '<div class="career-charts-row">'
    html += '  <div class="panel-box">'
    html += '    <div class="section-mini-head"><h3 class="section-title" style="font-size:15px;">每周净收益走势</h3><span class="week-range-badge">悬停或点击节点查看详情</span></div>'
    html += '    <div class="chart-wrap" id="trendChartWrap">' + renderTrendSvg(stats.trendWeeks) + '<div class="chart-tooltip" id="chartTooltip" hidden></div></div>'
    html += '  </div>'
    html += '  <div class="panel-box">'
    html += '    <div class="section-mini-head">'
    html += '      <h3 class="section-title" style="font-size:15px;">出货频次 TOP 8</h3>'
    html += '      <div class="grade-pills rank-pills" id="careerRankTabs">'
    html += '        <button type="button" class="pill ' + (rankTab === 'red' ? 'active' : '') + '" data-rank-tab="red">大红</button>'
    html += '        <button type="button" class="pill ' + (rankTab === 'keycard' ? 'active' : '') + '" data-rank-tab="keycard">房卡</button>'
    html += '        <button type="button" class="pill ' + (rankTab === 'all' ? 'active' : '') + '" data-rank-tab="all" title="大红 + 房卡合并总榜（不含大金）">总榜</button>'
    html += '      </div>'
    html += '    </div>'
    if (!rankList.length) {
      html += '<div class="empty-box"><p>' + emptyRankText + '</p></div>'
    } else {
      var maxCount = rankList[0].count || 1
      html += '<div class="top-rank-list">'
      for (var t = 0; t < rankList.length; t++) {
        var tr = rankList[t]
        var pct = Math.max(8, Math.round((tr.count / maxCount) * 100))
        var isCardRow = store.isKeycardItem(tr.item)
        var barCls = isCardRow ? 'bar-card' : 'bar-red'
        var countColor = isCardRow ? '#c084fc' : 'var(--accent-red)'
        var tagText = isCardRow ? '房卡' : (tr.item.size || '1x1')
        html += '<div class="top-rank-row clickable" data-rank-item="' + escapeHtml(tr.itemId) + '" role="button" tabindex="0">'
        html += '  <div class="top-rank-thumb">' + renderItemImg(tr.item) + '</div>'
        html += '  <div class="top-rank-main">'
        html += '    <div class="top-rank-label"><span class="top-rank-name-wrap"><span class="top-rank-name">' + escapeHtml(tr.item.name) + '</span><span class="top-rank-tag' + (isCardRow ? ' is-card' : '') + '">' + escapeHtml(tagText) + '</span></span><span class="mono" style="color:' + countColor + '; font-weight:600;">x' + tr.count + '</span></div>'
        html += '    <div class="top-rank-bar-bg"><div class="top-rank-bar-fill ' + barCls + '" style="width:' + pct + '%"></div></div>'
        html += '  </div>'
        html += '</div>'
      }
      html += '</div>'
    }
    html += '  </div>'
    html += '</div>'

    // 全量游戏物品图鉴库
    html += '<div class="section-block">'
    html += '  <div class="section-header">'
    html += '    <div class="section-title-wrap"><h2 class="section-title">游戏藏品图鉴库</h2><span class="mini-badge">共收录 ' + allItems.length + ' 件</span></div>'
    html += '    <div class="section-controls">'
    html += '      <div class="grade-pills" id="careerGradeFilter">'
    html += '        <button type="button" class="pill ' + (ui.careerFilterGrade === '7' ? 'active' : '') + '" data-grade="7">炫彩</button>'
    html += '        <button type="button" class="pill ' + (ui.careerFilterGrade === '6' ? 'active' : '') + '" data-grade="6">大红</button>'
    html += '        <button type="button" class="pill ' + (ui.careerFilterGrade === '5' ? 'active' : '') + '" data-grade="5">大金</button>'
    html += '        <button type="button" class="pill ' + (ui.careerFilterGrade === '4' ? 'active' : '') + '" data-grade="4">紫及以下</button>'
    html += '        <button type="button" class="pill ' + (ui.careerFilterGrade === 'all' ? 'active' : '') + '" data-grade="all">全部</button>'
    html += '      </div>'
    html += '      <div class="search-wrap" style="width: 210px;">'
    html += '        <svg class="search-icon" viewBox="0 0 20 20" fill="none"><circle cx="9" cy="9" r="5.5" stroke="currentColor" stroke-width="1.6"/><path d="M13.2 13.2L16.5 16.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
    html += '        <input type="text" id="careerSearchInput" class="search-input" placeholder="搜全图鉴 / 拼音首字母" value="' + escapeHtml(ui.careerSearch) + '">'
    html += '      </div>'
    html += '      <button type="button" class="btn-secondary btn-sm" id="btnCareerPriceEditor">行情改价</button>'
    html += '      <button type="button" class="btn-secondary btn-sm" id="btnCareerAddItem">+ 新增自定义物品</button>'
    html += '    </div>'
    html += '  </div>'

    var showSlice = filteredCatalog.slice(0, 96)
    html += '  <div class="loot-grid">'
    for (var i = 0; i < showSlice.length; i++) {
      var item = showSlice[i]
      html += '<div class="loot-card ' + getGradeClass(item.grade) + '" data-catalog-item="' + escapeHtml(item.id) + '" role="button" tabindex="0">'
      html += '  <span class="loot-grade-dot">' + getGradeName(item.grade) + '</span>'
      html += '  <span class="loot-qty-badge" style="font-weight:500;font-size:11px;">' + escapeHtml(item.size) + '</span>'
      html += '  <div class="loot-img-box">' + renderItemImg(item) + '</div>'
      html += '  <div class="loot-info-bar">'
      html += '    <div class="loot-name" title="' + escapeHtml(item.name) + '">' + escapeHtml(item.name) + '</div>'
      html += '    <div class="loot-meta-row"><span>' + escapeHtml(item.category) + '</span><span class="loot-price">' + (item.hasEffectivePrice ? formatPriceWan(item.price) : escapeHtml(item.size)) + '</span></div>'
      html += '  </div>'
      html += '</div>'
    }
    html += '  </div>'
    if (filteredCatalog.length > 96) {
      html += '<p style="text-align:center; color:var(--text-muted); font-size:12px; margin-top:14px;">仅展示前 96 件匹配物品，输入名称或拼音可精准检索</p>'
    }
    html += '</div>'

    var container = $('viewCareer')
    container.innerHTML = html

    // 趋势图节点悬停交互
    var chartWrap = $('trendChartWrap')
    var tooltip = $('chartTooltip')
    if (chartWrap && tooltip) {
      var nodes = chartWrap.querySelectorAll('.chart-node')
      var showNodeTip = function (node, ev) {
        var rect = chartWrap.getBoundingClientRect()
        tooltip.innerHTML = '<div>' + escapeHtml(node.getAttribute('data-week-label')) + '</div><strong class="mono" style="color:var(--accent-green);">净收益 ' + escapeHtml(node.getAttribute('data-week-net')) + '</strong>'
        tooltip.hidden = false
        var cx = ev && ev.clientX ? ev.clientX : (rect.left + rect.width / 2)
        var cy = ev && ev.clientY ? ev.clientY : (rect.top + rect.height / 2)
        tooltip.style.left = Math.min(rect.width - 170, Math.max(8, cx - rect.left - 50)) + 'px'
        tooltip.style.top = Math.max(4, cy - rect.top - 52) + 'px'
      }
      for (var n = 0; n < nodes.length; n++) {
        nodes[n].onmouseenter = function (ev) {
          showNodeTip(this, ev)
        }
        nodes[n].onclick = function (ev) {
          showNodeTip(this, ev)
        }
        nodes[n].onmouseleave = function () {
          tooltip.hidden = true
        }
      }
    }

    var gBtns = container.querySelectorAll('#careerGradeFilter .pill')
    for (var gb = 0; gb < gBtns.length; gb++) {
      gBtns[gb].onclick = function () {
        ui.careerFilterGrade = this.getAttribute('data-grade')
        renderCareerView()
      }
    }

    var csInp = $('careerSearchInput')
    if (csInp) {
      csInp.oninput = function () {
        ui.careerSearch = this.value
        var pos = this.selectionStart
        renderCareerView()
        var nextInp = $('careerSearchInput')
        if (nextInp) {
          nextInp.focus()
          nextInp.setSelectionRange(pos, pos)
        }
      }
    }

    if ($('btnCareerAddItem')) {
      $('btnCareerAddItem').onclick = openCustomItemModal
    }
    if ($('btnCareerPriceEditor')) {
      $('btnCareerPriceEditor').onclick = function () {
        openPriceEditorModal(null)
      }
    }

    var rankTabBtns = container.querySelectorAll('#careerRankTabs [data-rank-tab]')
    for (var rt = 0; rt < rankTabBtns.length; rt++) {
      rankTabBtns[rt].onclick = function () {
        ui.careerRankTab = this.getAttribute('data-rank-tab') || 'red'
        renderCareerView()
      }
    }

    var rankRows = container.querySelectorAll('[data-rank-item]')
    for (var rr = 0; rr < rankRows.length; rr++) {
      rankRows[rr].onclick = function () {
        openItemDetailModal(this.getAttribute('data-rank-item'), null)
      }
    }

    var catCards = container.querySelectorAll('[data-catalog-item]')
    for (var cc = 0; cc < catCards.length; cc++) {
      catCards[cc].onclick = function () {
        openItemDetailModal(this.getAttribute('data-catalog-item'), null)
      }
    }
  }

  /* =========================================================
   * 右侧滑出录入抽屉（Drawer）
   * =======================================================*/
  function openDrawer (dateStr, options) {
    var targetDate = dateStr || store.getTodayStr()
    var existing = store.getDayRecord(targetDate)
    ui.drawerEditingDate = existing ? existing.date : null
    ui.drawerItems = {}

    $('inputDate').value = targetDate
    if (existing) {
      $('drawerTitle').textContent = '编辑 ' + existing.date + ' 战报'
      $('inputBringOut').value = existing.bringOut !== null && existing.bringOut !== undefined ? existing.bringOut : ''
      $('inputLoss').value = existing.loss !== null && existing.loss !== undefined ? existing.loss : ''
      $('inputNetProfit').value = existing.netProfit !== null && existing.netProfit !== undefined ? existing.netProfit : ''
      $('inputOfficialLootVal').value = existing.officialLootValue !== null && existing.officialLootValue !== undefined ? existing.officialLootValue : ''
      $('inputNote').value = existing.note || ''
      $('inputMatches').value = store.getDayMatchCount(existing) || ''
      $('inputExtractRate').value = (existing.combat && existing.combat.extractRate !== null && existing.combat.extractRate !== undefined) ? existing.combat.extractRate : ''
      $('inputKills').value = (existing.combat && existing.combat.kills) || ''
      $('inputWeapon').value = (existing.combat && existing.combat.weapon) || ''
      var items = existing.items || []
      for (var i = 0; i < items.length; i++) {
        ui.drawerItems[items[i].itemId] = {
          count: Number(items[i].count) || 0,
          unitPrice: items[i].unitPrice ? Number(items[i].unitPrice) : null
        }
      }
      $('btnDeleteDay').hidden = false
    } else {
      $('drawerTitle').textContent = '记录当日出货战报'
      $('inputBringOut').value = ''
      $('inputLoss').value = ''
      $('inputNetProfit').value = ''
      $('inputOfficialLootVal').value = ''
      $('inputNote').value = ''
      $('inputMatches').value = ''
      $('inputExtractRate').value = ''
      $('inputKills').value = ''
      $('inputWeapon').value = ''
      $('btnDeleteDay').hidden = true
    }

    $('customItemInline').hidden = true
    renderDrawerSelected()
    renderDrawerPicker()

    ui.drawerOpen = true
    $('drawerBackdrop').classList.add('open')
    $('recordDrawer').classList.add('open')
    $('recordDrawer').setAttribute('aria-hidden', 'false')
    if (options && options.focusMatches) {
      window.setTimeout(function () {
        var inp = $('inputMatches')
        if (inp) {
          inp.focus()
          if (typeof inp.select === 'function') inp.select()
        }
      }, 180)
    }
  }

  function blurIfInside (container) {
    var active = document.activeElement
    if (active && container && container.contains(active) && typeof active.blur === 'function') {
      active.blur()
    }
  }

  function closeDrawer () {
    blurIfInside($('recordDrawer'))
    ui.drawerOpen = false
    $('drawerBackdrop').classList.remove('open')
    $('recordDrawer').classList.remove('open')
    $('recordDrawer').setAttribute('aria-hidden', 'true')
  }

  function renderDrawerSelected () {
    var listEl = $('selectedItemsList')
    var ids = Object.keys(ui.drawerItems).filter(function (id) {
      return ui.drawerItems[id] && ui.drawerItems[id].count > 0
    }).sort(function (idA, idB) {
      var itemA = store.getItemById(idA)
      var itemB = store.getItemById(idB)
      var wDiff = store.getItemSortWeight(itemB) - store.getItemSortWeight(itemA)
      if (wDiff !== 0) return wDiff
      return (Number(itemB && itemB.price) || 0) - (Number(itemA && itemA.price) || 0)
    })
    var totalCount = ids.reduce(function (sum, id) {
      return sum + ui.drawerItems[id].count
    }, 0)
    $('selectedBadge').textContent = totalCount + ' 件'

    if (!ids.length) {
      listEl.innerHTML = '<span style="font-size:12px; color:var(--text-muted);">暂未选择藏品，点击下方图鉴卡片即可 +1</span>'
      return
    }

    var html = ''
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i]
      var item = store.getItemById(id)
      var entry = ui.drawerItems[id]
      var cnt = entry.count
      var eff = store.getEffectiveItemPrice(id, null)
      var defaultWan = eff.hasPrice ? (Math.round(eff.price / 1000) / 10) : '选填'
      var customWan = entry.unitPrice ? (Math.round(entry.unitPrice / 1000) / 10) : ''
      html += '<div class="selected-chip">'
      if (item.pic) {
        html += '<img src="' + escapeHtml(item.pic) + '" alt="">'
      }
      html += '  <span class="selected-chip-name">' + escapeHtml(item.name) + '</span>'
      html += '  <div class="selected-chip-ctrl">'
      html += '    <button type="button" class="adj-btn" data-chip-adj="' + escapeHtml(id) + '" data-delta="-1">-</button>'
      html += '    <span class="mono" style="font-size:12px; font-weight:700; min-width:18px; text-align:center;">' + cnt + '</span>'
      html += '    <button type="button" class="adj-btn" data-chip-adj="' + escapeHtml(id) + '" data-delta="1">+</button>'
      html += '  </div>'
      html += '  <label class="chip-price-wrap" title="锁定当天实际单价（万），留空按图鉴价">'
      html += '    <input type="number" step="0.1" class="chip-price-input" data-chip-price="' + escapeHtml(id) + '" placeholder="' + defaultWan + '" value="' + customWan + '">'
      html += '    <span>万</span>'
      html += '  </label>'
      html += '</div>'
    }
    listEl.innerHTML = html

    var btns = listEl.querySelectorAll('[data-chip-adj]')
    for (var b = 0; b < btns.length; b++) {
      btns[b].onclick = function () {
        var id = this.getAttribute('data-chip-adj')
        var delta = Number(this.getAttribute('data-delta'))
        var cur = ui.drawerItems[id] || { count: 0, unitPrice: null }
        var next = Math.max(0, cur.count + delta)
        if (next === 0) {
          delete ui.drawerItems[id]
        } else {
          cur.count = next
          ui.drawerItems[id] = cur
        }
        renderDrawerSelected()
        renderDrawerPicker()
      }
    }

    var priceInputs = listEl.querySelectorAll('[data-chip-price]')
    for (var pi = 0; pi < priceInputs.length; pi++) {
      priceInputs[pi].onchange = function () {
        var id = this.getAttribute('data-chip-price')
        var val = this.value.trim()
        if (ui.drawerItems[id]) {
          ui.drawerItems[id].unitPrice = val !== '' && Number(val) > 0
            ? Math.round(Number(val) * 10000)
            : null
        }
      }
    }
  }

  function renderDrawerPicker () {
    var grid = $('pickerGrid')
    var all = store.getAllItems()
    var q = (ui.pickerSearch || '').trim().toLowerCase()
    var filtered = all.filter(function (item) {
      if (!q) {
        if (ui.pickerGrade === '7' && item.grade < 7) return false
        if (ui.pickerGrade === '6' && item.grade !== 6) return false
        if (ui.pickerGrade === '5' && item.grade !== 5) return false
        if (ui.pickerGrade === '4' && item.grade > 4) return false
      } else {
        var nHit = (item.name || '').toLowerCase().indexOf(q) !== -1
        var pHit = (item.pinyin || '').toLowerCase().indexOf(q) !== -1
        if (!nHit && !pHit) return false
      }
      return true
    })

    var slice = filtered.slice(0, 60)
    if (!slice.length) {
      grid.innerHTML = '<div class="empty-box" style="grid-column:1/-1; padding:24px;"><p>未搜到匹配物品，可点击右上角「+ 自定义新物品」</p></div>'
      return
    }

    var html = ''
    for (var i = 0; i < slice.length; i++) {
      var item = slice[i]
      var pickedQty = ui.drawerItems[item.id] ? ui.drawerItems[item.id].count : 0
      html += '<button type="button" class="picker-item ' + (pickedQty > 0 ? 'picked' : '') + '" data-pick-item="' + escapeHtml(item.id) + '">'
      if (pickedQty > 0) {
        html += '<span class="picker-count-tag">x' + pickedQty + '</span>'
      }
      html += '  <div class="picker-thumb ' + getGradeClass(item.grade) + '">' + renderItemImg(item) + '</div>'
      html += '  <div class="picker-meta">'
      html += '    <div class="picker-name" title="' + escapeHtml(item.name) + '">' + escapeHtml(item.name) + '</div>'
      html += '    <div class="picker-sub">' + getGradeName(item.grade) + ' · ' + (item.hasEffectivePrice ? formatPriceWan(item.price) : escapeHtml(item.size || '1x1')) + '</div>'
      html += '  </div>'
      html += '</button>'
    }
    grid.innerHTML = html

    var btns = grid.querySelectorAll('[data-pick-item]')
    for (var b = 0; b < btns.length; b++) {
      btns[b].onclick = function () {
        var id = this.getAttribute('data-pick-item')
        var cur = ui.drawerItems[id] || { count: 0, unitPrice: null }
        cur.count += 1
        ui.drawerItems[id] = cur
        renderDrawerSelected()
        renderDrawerPicker()
      }
    }
  }

  /* =========================================================
   * 弹窗：藏品详情 / GitHub 云同步 / 历史周收益 / 自定义物品
   * =======================================================*/
  function openModal (title, bodyHtml, options) {
    var dialog = $('modalDialog')
    if (dialog) {
      dialog.classList.toggle('modal-wide', Boolean(options && options.wide))
    }
    $('modalTitle').textContent = title
    $('modalBody').innerHTML = bodyHtml
    $('modalBackdrop').classList.add('open')
    $('modalBackdrop').setAttribute('aria-hidden', 'false')
  }

  function closeModal () {
    blurIfInside($('modalBackdrop'))
    var dialog = $('modalDialog')
    if (dialog) {
      dialog.classList.remove('modal-wide')
    }
    $('modalBackdrop').classList.remove('open')
    $('modalBackdrop').setAttribute('aria-hidden', 'true')
  }

  function dataUrlToBlob (dataUrl) {
    var parts = String(dataUrl || '').split(',')
    var mimeMatch = parts[0].match(/:(.*?);/)
    var mime = mimeMatch ? mimeMatch[1] : 'image/png'
    var bin = window.atob(parts[1] || '')
    var len = bin.length
    var u8 = new window.Uint8Array(len)
    for (var i = 0; i < len; i++) {
      u8[i] = bin.charCodeAt(i)
    }
    return new window.Blob([u8], { type: mime })
  }

  function openPosterPreviewModal (summary) {
    var redOnly = false
    var isActualSize = false
    var currentResult = null
    var renderToken = 0

    var html = ''
    html += '<div class="poster-preview-toolbar">'
    html += '  <div class="grade-pills" id="posterModePills">'
    html += '    <button type="button" class="pill active" data-poster-mode="all">完整藏品</button>'
    html += '    <button type="button" class="pill" data-poster-mode="red">仅大红与房卡</button>'
    html += '  </div>'
    html += '  <div class="poster-preview-actions">'
    html += '    <button type="button" class="btn-secondary btn-sm" id="btnPosterZoom" disabled>原尺寸</button>'
    html += '    <button type="button" class="btn-secondary btn-sm" id="btnPosterCopy" disabled>复制图片</button>'
    html += '    <button type="button" class="btn-primary btn-sm" id="btnPosterDownload" disabled>保存 PNG</button>'
    html += '  </div>'
    html += '</div>'
    html += '<div class="poster-preview-stage" id="posterPreviewStage">'
    html += '  <div class="poster-preview-loading"><span class="poster-spinner"></span><span>正在渲染高清战报长图...</span></div>'
    html += '</div>'
    html += '<div class="poster-preview-foot" id="posterPreviewFoot">'
    html += '  <span>正在准备预览...</span>'
    html += '  <span>电脑端可点「保存 PNG」或「复制图片」，手机端可长按上方预览图保存到相册</span>'
    html += '</div>'

    openModal('第 ' + summary.weekNum + ' 周战报预览', html, { wide: true })

    function setActionsEnabled (enabled) {
      if ($('btnPosterZoom')) $('btnPosterZoom').disabled = !enabled
      if ($('btnPosterCopy')) $('btnPosterCopy').disabled = !enabled
      if ($('btnPosterDownload')) $('btnPosterDownload').disabled = !enabled
    }

    function updateZoomState () {
      var img = $('posterPreviewImg')
      var btn = $('btnPosterZoom')
      if (img) img.classList.toggle('is-actual', isActualSize)
      if (btn) btn.textContent = isActualSize ? '适应窗口' : '原尺寸'
    }

    function renderPreview () {
      var stage = $('posterPreviewStage')
      var foot = $('posterPreviewFoot')
      if (!stage) return
      var token = ++renderToken
      currentResult = null
      setActionsEnabled(false)
      stage.innerHTML = '<div class="poster-preview-loading"><span class="poster-spinner"></span><span>正在渲染高清战报长图...</span></div>'
      if (foot) {
        foot.firstElementChild.textContent = '正在加载藏品图标并合成图片...'
      }

      poster.renderWeekPoster(summary, { redOnly: redOnly }).then(function (res) {
        if (token !== renderToken) return
        var curStage = $('posterPreviewStage')
        var curFoot = $('posterPreviewFoot')
        if (!curStage) return
        currentResult = res
        curStage.innerHTML = '<img id="posterPreviewImg" class="poster-preview-img' + (isActualSize ? ' is-actual' : '') + '" src="' + res.dataUrl + '" alt="战报长图预览">'
        var imgEl = $('posterPreviewImg')
        if (imgEl) {
          imgEl.onclick = function () {
            isActualSize = !isActualSize
            updateZoomState()
          }
        }
        if (curFoot) {
          curFoot.firstElementChild.textContent = res.width + ' × ' + res.height + ' px · 包含 ' + res.itemCount + ' 种藏品'
        }
        setActionsEnabled(true)
        updateZoomState()
      }).catch(function (err) {
        if (token !== renderToken) return
        console.error(err)
        var curStage = $('posterPreviewStage')
        if (curStage) {
          curStage.innerHTML = '<div class="empty-box"><p>预览生成失败：' + escapeHtml((err && err.message) || '未知错误') + '</p></div>'
        }
      })
    }

    var modeBtns = $('modalBody').querySelectorAll('[data-poster-mode]')
    for (var i = 0; i < modeBtns.length; i++) {
      modeBtns[i].onclick = function () {
        var nextRed = this.getAttribute('data-poster-mode') === 'red'
        if (nextRed === redOnly) return
        redOnly = nextRed
        for (var j = 0; j < modeBtns.length; j++) {
          modeBtns[j].classList.toggle('active', modeBtns[j] === this)
        }
        renderPreview()
      }
    }

    if ($('btnPosterZoom')) {
      $('btnPosterZoom').onclick = function () {
        if (!currentResult) return
        isActualSize = !isActualSize
        updateZoomState()
      }
    }

    if ($('btnPosterCopy')) {
      $('btnPosterCopy').onclick = function () {
        if (!currentResult) return
        if (!navigator.clipboard || typeof window.ClipboardItem !== 'function') {
          showToast('当前浏览器不支持直接复制图片，请点击「保存 PNG」或右键复制', 'error')
          return
        }
        try {
          var blob = dataUrlToBlob(currentResult.dataUrl)
          var item = new window.ClipboardItem({ 'image/png': blob })
          navigator.clipboard.write([item]).then(function () {
            showToast('战报图片已复制到剪贴板，可直接粘贴发送')
          }).catch(function () {
            showToast('复制图片被浏览器拦截，请点击「保存 PNG」或右键复制', 'error')
          })
        } catch (err) {
          showToast('当前环境不支持直接复制图片，请点击「保存 PNG」', 'error')
        }
      }
    }

    if ($('btnPosterDownload')) {
      $('btnPosterDownload').onclick = function () {
        if (!currentResult) return
        poster.downloadPoster(currentResult.dataUrl, currentResult.filename)
        showToast('战报长图已开始下载！')
      }
    }

    renderPreview()
  }

  function openItemDetailModal (itemId, weekSummary) {
    var item = store.getItemById(itemId)
    var weekRow = null
    if (weekSummary) {
      for (var i = 0; i < weekSummary.items.length; i++) {
        if (weekSummary.items[i].itemId === itemId) {
          weekRow = weekSummary.items[i]
          break
        }
      }
    }

    var html = '<div style="display:flex; gap:16px; align-items:center; margin-bottom:16px;">'
    html += '  <div class="picker-thumb ' + getGradeClass(item.grade) + '" style="width:72px; height:72px; padding:8px; border-radius:12px;">' + renderItemImg(item) + '</div>'
    html += '  <div style="flex:1; min-width:0;">'
    html += '    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;"><strong style="font-size:18px;">' + escapeHtml(item.name) + '</strong><span class="status-tag">' + getGradeName(item.grade) + ' · ' + escapeHtml(item.size) + '</span></div>'
    html += '    <div style="font-size:12.5px; color:var(--text-secondary); margin-top:4px;">分类：' + escapeHtml(item.category) + (item.source ? ' · 常见产出：' + escapeHtml(item.source) : '') + '</div>'
    if (item.desc) {
      html += '    <p style="font-size:12px; color:var(--text-muted); margin:6px 0 0;">' + escapeHtml(item.desc) + '</p>'
    }
    html += '  </div>'
    html += '</div>'

    var effItem = store.getEffectiveItemPrice(itemId, null)
    html += '<div class="form-card" style="margin-bottom:14px;">'
    html += '  <div style="display:flex; align-items:flex-end; gap:10px; flex-wrap:wrap;">'
    html += '    <label class="field" style="flex:1; min-width:160px;"><span class="field-label">参考单价（哈夫币，留空则隐藏；接入实时行情后自动同步）</span><input type="number" id="modalItemPrice" class="input-control mono" placeholder="留空表示暂不显示" value="' + (effItem.hasPrice ? effItem.price : '') + '"></label>'
    html += '    <button type="button" class="btn-primary btn-sm" id="btnSaveItemPrice" style="height:36px;">更新单价</button>'
    html += '    <button type="button" class="btn-secondary btn-sm" id="btnPinItemTop" style="height:36px;" title="排在所有藏品最前面">排到最前面</button>'
    html += '  </div>'
    html += '</div>'

    if (weekRow) {
      html += '<div class="section-mini-head"><span class="section-mini-title">第 ' + weekSummary.weekNum + ' 周逐日出货明细（共 x' + weekRow.count + '）</span></div>'
      html += '<div style="display:flex; flex-direction:column; gap:6px;">'
      for (var d = 0; d < weekRow.dailyBreakdown.length; d++) {
        var bd = weekRow.dailyBreakdown[d]
        html += '<div class="daily-list-item" style="background:rgba(255,255,255,0.03);">'
        html += '  <span class="mono">' + bd.date + ' (' + bd.weekday + ')</span>'
        html += '  <div style="display:flex; align-items:center; gap:10px;"><strong class="mono val-pos">x' + bd.count + '</strong><button type="button" class="btn-secondary btn-sm" data-goto-edit-day="' + bd.date + '">去编辑</button></div>'
        html += '</div>'
      }
      html += '</div>'
    }

    openModal('藏品详情', html)

    $('btnSaveItemPrice').onclick = function () {
      var raw = $('modalItemPrice').value.trim()
      var val = raw === '' ? 0 : Number(raw)
      if (store.setItemPriceOverride(itemId, val)) {
        showToast(val > 0 ? ('已更新「' + item.name + '」参考单价') : ('已隐藏「' + item.name + '」单价'))
        closeModal()
        renderActiveView()
      }
    }

    if ($('btnPinItemTop')) {
      $('btnPinItemTop').onclick = function () {
        var visibleList = weekSummary && weekSummary.items
          ? weekSummary.items.map(function (x) { return x.itemId })
          : null
        if (store.pinItemToTop(itemId, visibleList)) {
          showToast('已将「' + item.name + '」排到最前面')
          closeModal()
          renderActiveView()
        } else {
          showToast('「' + item.name + '」已经在最前面了')
        }
      }
    }

    var editBtns = $('modalBody').querySelectorAll('[data-goto-edit-day]')
    for (var eb = 0; eb < editBtns.length; eb++) {
      editBtns[eb].onclick = function () {
        var dStr = this.getAttribute('data-goto-edit-day')
        closeModal()
        openDrawer(dStr)
      }
    }
  }

  function openPriceEditorModal (weekSummary) {
    var meta = store.getPriceMeta()
    var activeSummary = weekSummary || store.getWeekSummary(ui.selectedWeekStart || store.getInitialWeekStart())
    var weekItemIds = {}
    for (var w = 0; w < activeSummary.items.length; w++) {
      weekItemIds[activeSummary.items[w].itemId] = true
    }
    var hasWeekItems = Object.keys(weekItemIds).length > 0
    var mode = hasWeekItems ? 'week' : 'red'
    var query = ''
    var draftPrices = {}

    var metaSource = meta ? meta.source : '暂未接入实时行情（已隐藏旧参考价）'
    var metaTime = meta && meta.updatedAt ? (' · 行情时间 ' + meta.updatedAt) : ''

    var html = '<div class="price-meta-banner">'
    html += '  <div style="font-size:12px;">'
    html += '    <div style="font-weight:600; color:var(--text-primary);">当前行情状态：' + escapeHtml(metaSource) + '</div>'
    html += '    <div style="color:var(--text-secondary); margin-top:2px;">留空表示隐藏旧参考价；手动填写后仅展示已填单价' + escapeHtml(metaTime) + '</div>'
    html += '  </div>'
    html += '  <button type="button" class="btn-secondary btn-sm" id="btnSyncPublicPrices">临时拉取开源旧行情</button>'
    html += '</div>'

    html += '<details class="combat-collapse" style="margin:0 0 12px;">'
    html += '  <summary>如何每天自动同步今日交易行实时价？（Orzice 开放平台）</summary>'
    html += '  <p style="margin:6px 0 0; font-size:12px; color:var(--text-secondary); line-height:1.6;">前往 <strong>orzice.com/work</strong> 开通接口并获取 Token 后，将 Token 存入 GitHub 仓库 Secrets（<code>ORZICE_TOKEN</code>），项目自带的 <code>.github/workflows/sync-prices.yml</code> 即可每天自动拉取当日官方实时价，或本地运行 <code>ORZICE_TOKEN=你的Token python3 scripts/sync_prices.py</code>。</p>'
    html += '</details>'

    html += '<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px;">'
    html += '  <div class="grade-pills" id="priceEditorModePills">'
    if (hasWeekItems) {
      html += '    <button type="button" class="pill active" data-pmode="week">本周藏品 (' + Object.keys(weekItemIds).length + ')</button>'
    }
    html += '    <button type="button" class="pill ' + (!hasWeekItems ? 'active' : '') + '" data-pmode="red">全部大红</button>'
    html += '    <button type="button" class="pill" data-pmode="all">全图鉴</button>'
    html += '  </div>'
    html += '  <div class="search-wrap" style="width: 170px;">'
    html += '    <svg class="search-icon" viewBox="0 0 20 20" fill="none"><circle cx="9" cy="9" r="5.5" stroke="currentColor" stroke-width="1.6"/><path d="M13.2 13.2L16.5 16.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
    html += '    <input type="text" id="priceEditorSearch" class="search-input" placeholder="搜名称 / 拼音">'
    html += '  </div>'
    html += '</div>'

    html += '<div class="price-edit-list" id="priceEditorList"></div>'

    html += '<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-top:14px; padding-top:12px; border-top:1px solid var(--border-subtle);">'
    html += '  <button type="button" class="btn-ghost btn-sm" id="btnClearAllPrices">清空已填单价</button>'
    html += '  <div style="display:flex; gap:8px;">'
    html += '    <button type="button" class="btn-secondary btn-sm" id="btnCancelPriceEditor">取消</button>'
    html += '    <button type="button" class="btn-primary btn-sm" id="btnSavePriceEditor">保存全部改价</button>'
    html += '  </div>'
    html += '</div>'

    openModal('行情校准与批量改价', html)

    function renderPriceList () {
      var listEl = $('priceEditorList')
      var all = store.getAllItems()
      var q = query.trim().toLowerCase()
      var filtered = all.filter(function (item) {
        if (mode === 'week' && !weekItemIds[item.id]) return false
        if (mode === 'red' && item.grade < 6) return false
        if (q) {
          var nHit = (item.name || '').toLowerCase().indexOf(q) !== -1
          var pHit = (item.pinyin || '').toLowerCase().indexOf(q) !== -1
          if (!nHit && !pHit) return false
        }
        return true
      }).slice(0, 80)

      if (!filtered.length) {
        listEl.innerHTML = '<div class="empty-box" style="padding:20px;"><p>没有匹配的藏品</p></div>'
        return
      }

      var rowsHtml = ''
      for (var i = 0; i < filtered.length; i++) {
        var it = filtered[i]
        var hasDraft = draftPrices[it.id] !== undefined
        var effVal = hasDraft ? draftPrices[it.id] : (it.hasEffectivePrice ? it.price : null)
        var wanVal = (effVal !== null && effVal > 0) ? (Math.round((effVal / 10000) * 10) / 10) : ''
        rowsHtml += '<div class="price-edit-row">'
        rowsHtml += '  <div class="price-edit-left">'
        rowsHtml += '    <div class="top-rank-thumb">' + renderItemImg(it) + '</div>'
        rowsHtml += '    <div style="min-width:0;">'
        rowsHtml += '      <div class="picker-name" title="' + escapeHtml(it.name) + '">' + escapeHtml(it.name) + '</div>'
        rowsHtml += '      <div class="picker-sub">' + getGradeName(it.grade) + ' · ' + escapeHtml(it.category) + '</div>'
        rowsHtml += '    </div>'
        rowsHtml += '  </div>'
        rowsHtml += '  <div class="price-edit-input-box">'
        rowsHtml += '    <input type="number" step="0.1" class="price-edit-input" data-edit-price-id="' + escapeHtml(it.id) + '" placeholder="选填" value="' + wanVal + '">'
        rowsHtml += '    <span style="font-size:12px; color:var(--text-secondary);">万</span>'
        rowsHtml += '  </div>'
        rowsHtml += '</div>'
      }
      listEl.innerHTML = rowsHtml

      var inputs = listEl.querySelectorAll('[data-edit-price-id]')
      for (var j = 0; j < inputs.length; j++) {
        inputs[j].oninput = function () {
          var id = this.getAttribute('data-edit-price-id')
          var raw = this.value.trim()
          if (raw === '') {
            draftPrices[id] = null
          } else {
            var num = Number(raw)
            if (!isNaN(num) && num >= 0) {
              draftPrices[id] = num === 0 ? null : Math.round(num * 10000)
            }
          }
        }
      }
    }

    renderPriceList()

    var modeBtns = $('modalBody').querySelectorAll('[data-pmode]')
    for (var mb = 0; mb < modeBtns.length; mb++) {
      modeBtns[mb].onclick = function () {
        for (var k = 0; k < modeBtns.length; k++) {
          modeBtns[k].classList.remove('active')
        }
        this.classList.add('active')
        mode = this.getAttribute('data-pmode')
        renderPriceList()
      }
    }

    $('priceEditorSearch').oninput = function () {
      query = this.value
      renderPriceList()
    }

    $('btnSyncPublicPrices').onclick = function () {
      var btn = this
      btn.disabled = true
      btn.textContent = '拉取中...'
      store.syncPublicPricesOnline().then(function (res) {
        draftPrices = {}
        showToast('已同步 ' + res.matchedCount + ' 件开源行情（数据日期 ' + res.updatedAt + '）')
        renderPriceList()
        renderActiveView()
      }).catch(function (err) {
        showToast(err.message || '同步失败', 'error')
      }).finally(function () {
        btn.disabled = false
        btn.textContent = '同步最新开源行情'
      })
    }

    $('btnClearAllPrices').onclick = function () {
      store.clearAllPriceOverrides()
      draftPrices = {}
      renderPriceList()
      renderActiveView()
      showToast('已清空所有手动单价')
    }
    $('btnCancelPriceEditor').onclick = closeModal
    $('btnSavePriceEditor').onclick = function () {
      var changed = store.batchSetPriceOverrides(draftPrices)
      closeModal()
      renderActiveView()
      showToast(changed > 0 ? ('已更新 ' + changed + ' 件藏品参考单价') : '单价未发生变化')
    }
  }

  function openHistoricalWeekModal (summary) {
    var html = '<div class="form-card">'
    html += '  <p style="margin:0 0 12px; font-size:13px; color:var(--text-secondary);">第 ' + summary.weekNum + ' 周 (' + summary.label + ') 目前没有逐日记录，你可以直接录入该周净收益（单位：M），或在上方点击「补录本周某天」添加完整藏品明细。</p>'
    html += '  <label class="field"><span class="field-label">本周净收益 (M，负收益填负数如 -4.2)</span><input type="number" step="0.1" id="histWeekNetInput" class="input-control mono" value="' + (summary.netProfit !== null ? summary.netProfit : '') + '"></label>'
    html += '  <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">'
    html += '    <button type="button" class="btn-secondary" id="btnCancelHist">取消</button>'
    html += '    <button type="button" class="btn-primary" id="btnSaveHist">保存周收益</button>'
    html += '  </div>'
    html += '</div>'
    openModal('编辑第 ' + summary.weekNum + ' 周净收益', html)

    $('btnCancelHist').onclick = closeModal
    $('btnSaveHist').onclick = function () {
      var val = $('histWeekNetInput').value.trim()
      store.saveHistoricalWeek(summary.weekStart, val === '' ? null : Number(val))
      closeModal()
      showToast('已更新第 ' + summary.weekNum + ' 周收益')
      renderWeeklyView()
    }
  }

  function openCustomItemModal () {
    var html = '<div class="form-card">'
    html += '  <div class="form-row-2">'
    html += '    <label class="field"><span class="field-label">物品名称</span><input type="text" id="mCustomName" class="input-control" placeholder="如 绝密航材"></label>'
    html += '    <label class="field"><span class="field-label">参考单价（万哈夫币）</span><input type="number" id="mCustomPrice" class="input-control mono" value="100"></label>'
    html += '  </div>'
    html += '  <div class="form-row-2 mt-12">'
    html += '    <label class="field"><span class="field-label">品质等级</span><select id="mCustomGrade" class="input-control"><option value="7">炫彩 (限定)</option><option value="6" selected>大红 (6级)</option><option value="5">大金 (5级)</option><option value="4">紫 (4级)</option></select></label>'
    html += '    <label class="field"><span class="field-label">图片直链（可选）</span><input type="text" id="mCustomPic" class="input-control" placeholder="https://... 留空用徽章"></label>'
    html += '  </div>'
    html += '  <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">'
    html += '    <button type="button" class="btn-secondary" id="btnCancelCustomModal">取消</button>'
    html += '    <button type="button" class="btn-primary" id="btnSaveCustomModal">添加到图鉴</button>'
    html += '  </div>'
    html += '</div>'
    openModal('新增自定义藏品', html)

    $('btnCancelCustomModal').onclick = closeModal
    $('btnSaveCustomModal').onclick = function () {
      var name = $('mCustomName').value.trim()
      if (!name) {
        showToast('请输入物品名称', 'error')
        return
      }
      store.addCustomItem({
        name: name,
        price: (Number($('mCustomPrice').value) || 50) * 10000,
        grade: Number($('mCustomGrade').value) || 6,
        pic: $('mCustomPic').value.trim()
      })
      closeModal()
      showToast('已新增「' + name + '」到图鉴')
      renderActiveView()
    }
  }

  function openSyncModal () {
    var cfg = store.getSyncConfig()
    var syncState = store.getSyncStatus()
    var lastSync = store.getLastSyncTime()
    var html = '<div class="form-card">'
    html += '  <p style="margin:0 0 12px; font-size:12.5px; color:var(--text-secondary);">配置好下面 GitHub 仓库与 Token 后，<strong>所有增删改查都会自动实时读写云端仓库的 <code>data/records.json</code></strong>，Mac、Windows 与手机端永远共享同一份云端数据，刷新页面不会丢失。</p>'
    html += '  <div class="form-row-2">'
    html += '    <label class="field"><span class="field-label">GitHub 用户名</span><input type="text" id="syncOwner" class="input-control" value="' + escapeHtml(cfg.owner) + '" placeholder="如 your-name"></label>'
    html += '    <label class="field"><span class="field-label">仓库名</span><input type="text" id="syncRepo" class="input-control" value="' + escapeHtml(cfg.repo) + '" placeholder="如 delta-loot"></label>'
    html += '  </div>'
    html += '  <div class="form-row-2 mt-12">'
    html += '    <label class="field"><span class="field-label">分支名</span><input type="text" id="syncBranch" class="input-control mono" value="' + escapeHtml(cfg.branch || 'main') + '"></label>'
    html += '    <label class="field"><span class="field-label">数据文件路径</span><input type="text" id="syncPath" class="input-control mono" value="' + escapeHtml(cfg.path || 'data/records.json') + '"></label>'
    html += '  </div>'
    html += '  <label class="field mt-12"><span class="field-label">GitHub Personal Access Token (PAT，仅保存在当前浏览器)</span><input type="password" id="syncToken" class="input-control mono" value="' + escapeHtml(cfg.token) + '" placeholder="github_pat_... 或 ghp_..."></label>'
    html += '  <label style="display:flex; align-items:center; gap:8px; margin-top:12px; font-size:12.5px; color:var(--text-primary); cursor:pointer;">'
    html += '    <input type="checkbox" id="syncAutoPush" ' + (cfg.autoSync !== false ? 'checked' : '') + '>'
    html += '    <span>所有增删改查自动同步到云端，打开页面自动拉取最新（推荐）</span>'
    html += '  </label>'
    if (syncState.status === 'error' && syncState.error) {
      html += '  <p style="margin:10px 0 0; font-size:12px; color:var(--accent-red);">上次同步失败：' + escapeHtml(syncState.error) + '</p>'
    } else if (lastSync) {
      html += '  <p style="margin:10px 0 0; font-size:12px; color:var(--accent-green);">当前云端状态：已同步 · ' + escapeHtml(lastSync) + '</p>'
    }
    html += '  <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; margin-top:14px;">'
    html += '    <button type="button" class="btn-secondary btn-sm" id="btnPullGitHub">立即从云端拉取</button>'
    html += '    <div style="display:flex; gap:8px;">'
    html += '      <button type="button" class="btn-secondary btn-sm" id="btnSaveSyncCfg">保存配置</button>'
    html += '      <button type="button" class="btn-primary btn-sm" id="btnPushGitHub">立即推送到云端</button>'
    html += '    </div>'
    html += '  </div>'
    html += '</div>'

    html += '<div class="form-card mt-12">'
    html += '  <div class="section-mini-head" style="margin-bottom:8px;"><span class="section-mini-title">本地 JSON 备份与迁移</span></div>'
    html += '  <div style="display:flex; flex-wrap:wrap; gap:8px;">'
    html += '    <button type="button" class="btn-secondary btn-sm" id="btnDownloadJson">导出 records.json</button>'
    html += '    <label class="btn-secondary btn-sm" style="cursor:pointer;">导入 JSON<input type="file" id="inputImportJson" accept=".json" hidden></label>'
    html += '    <button type="button" class="btn-ghost btn-sm" id="btnResetDefault">恢复默认示例数据</button>'
    html += '  </div>'
    html += '</div>'

    openModal('云同步与数据管理', html)

    function readSyncInputs () {
      return store.saveSyncConfig({
        owner: $('syncOwner').value,
        repo: $('syncRepo').value,
        branch: $('syncBranch').value,
        path: $('syncPath').value,
        token: $('syncToken').value,
        autoSync: $('syncAutoPush') ? $('syncAutoPush').checked : true
      })
    }

    $('btnSaveSyncCfg').onclick = function () {
      var saved = readSyncInputs()
      updateSyncIndicator()
      if (saved.owner && saved.repo && saved.token && saved.autoSync !== false) {
        showToast('已保存同步配置，正在拉取云端最新数据...')
        store.pullFromGitHub().then(function () {
          closeModal()
          ui.selectedWeekStart = store.getInitialWeekStart()
          renderActiveView()
          showToast('已连上 GitHub 云端并同步最新战报')
        }).catch(function (err) {
          showToast(err.message || '拉取失败', 'error')
        })
      } else {
        showToast('已保存同步配置（仅存本地）')
      }
    }

    $('btnPushGitHub').onclick = function () {
      readSyncInputs()
      var btn = this
      btn.disabled = true
      btn.textContent = '推送中...'
      store.syncToGitHub().then(function () {
        updateSyncIndicator()
        showToast('已推送最新战报到 GitHub！约 1 分钟后生效')
        closeModal()
      }).catch(function (err) {
        showToast(err.message || '推送失败', 'error')
      }).finally(function () {
        btn.disabled = false
        btn.textContent = '推送到 GitHub'
      })
    }

    $('btnPullGitHub').onclick = function () {
      readSyncInputs()
      var btn = this
      btn.disabled = true
      store.pullFromGitHub().then(function () {
        updateSyncIndicator()
        showToast('已拉取云端最新数据')
        closeModal()
        renderActiveView()
      }).catch(function (err) {
        showToast(err.message || '拉取失败', 'error')
      }).finally(function () {
        btn.disabled = false
      })
    }

    $('btnDownloadJson').onclick = function () {
      var blob = new window.Blob([store.exportRecordsJSON()], { type: 'application/json' })
      var url = window.URL.createObjectURL(blob)
      var a = document.createElement('a')
      a.href = url
      a.download = 'records.json'
      a.click()
      window.URL.revokeObjectURL(url)
      showToast('已下载 records.json')
    }

    $('inputImportJson').onchange = function (ev) {
      var file = ev.target.files && ev.target.files[0]
      if (!file) return
      var reader = new window.FileReader()
      reader.onload = function () {
        try {
          store.importRecordsJSON(reader.result)
          closeModal()
          ui.selectedWeekStart = store.getInitialWeekStart()
          renderActiveView()
          showToast('已成功导入战报数据')
        } catch (err) {
          showToast(err.message || '导入失败', 'error')
        }
      }
      reader.readAsText(file)
    }

    $('btnResetDefault').onclick = function () {
      if (window.confirm('确定清空当前浏览器缓存并恢复初始内置战报吗？')) {
        store.resetToDefault()
        ui.selectedWeekStart = store.getInitialWeekStart()
        ui.selectedDayDate = null
        closeModal()
        renderActiveView()
        showToast('已恢复默认示例数据')
      }
    }
  }

  /* =========================================================
   * 全局事件绑定与启动
   * =======================================================*/
  function bindGlobalEvents () {
    $('brandHome').onclick = function () {
      switchTab('weekly')
    }

    var tabBtns = document.querySelectorAll('[data-tab]')
    for (var i = 0; i < tabBtns.length; i++) {
      tabBtns[i].onclick = function () {
        switchTab(this.getAttribute('data-tab'))
      }
    }

    $('btnQuickAdd').onclick = function () {
      openDrawer(store.getTodayStr())
    }

    $('btnSyncModal').onclick = openSyncModal

    $('btnExportPoster').onclick = function () {
      var summary = store.getWeekSummary(ui.selectedWeekStart || store.getInitialWeekStart())
      openPosterPreviewModal(summary)
    }

    // 抽屉交互
    $('btnCloseDrawer').onclick = closeDrawer
    $('btnCancelDrawer').onclick = closeDrawer
    $('drawerBackdrop').onclick = closeDrawer

    $('inputDate').onchange = function () {
      var rec = store.getDayRecord(this.value)
      if (rec) {
        openDrawer(this.value)
      }
    }

    function autoCalcNet () {
      var b = $('inputBringOut').value
      var l = $('inputLoss').value
      if (b !== '' || l !== '') {
        var net = Math.round(((Number(b) || 0) - (Number(l) || 0)) * 10) / 10
        $('inputNetProfit').value = net
      }
    }
    $('inputBringOut').oninput = autoCalcNet
    $('inputLoss').oninput = autoCalcNet

    $('btnClearSelected').onclick = function () {
      ui.drawerItems = {}
      renderDrawerSelected()
      renderDrawerPicker()
    }

    $('btnToggleCustomInline').onclick = function () {
      var box = $('customItemInline')
      box.hidden = !box.hidden
    }

    $('btnSaveCustomInline').onclick = function () {
      var name = $('customName').value.trim()
      if (!name) {
        showToast('请输入自定义物品名称', 'error')
        return
      }
      var created = store.addCustomItem({
        name: name,
        price: (Number($('customPriceWan').value) || 50) * 10000,
        grade: Number($('customGrade').value) || 6,
        pic: $('customPicUrl').value.trim()
      })
      if (created) {
        ui.drawerItems[created.id] = { count: 1, unitPrice: null }
        $('customName').value = ''
        $('customPicUrl').value = ''
        $('customItemInline').hidden = true
        renderDrawerSelected()
        renderDrawerPicker()
        showToast('已创建「' + created.name + '」并加入出货')
      }
    }

    $('pickerSearch').oninput = function () {
      ui.pickerSearch = this.value
      renderDrawerPicker()
    }

    var pickerGradeBtns = document.querySelectorAll('#pickerGradePills .pill')
    for (var pg = 0; pg < pickerGradeBtns.length; pg++) {
      pickerGradeBtns[pg].onclick = function () {
        for (var j = 0; j < pickerGradeBtns.length; j++) {
          pickerGradeBtns[j].classList.remove('active')
        }
        this.classList.add('active')
        ui.pickerGrade = this.getAttribute('data-grade')
        renderDrawerPicker()
      }
    }

    $('btnDeleteDay').onclick = function () {
      var dStr = $('inputDate').value
      if (dStr && window.confirm('确定删除 ' + dStr + ' 的战报记录吗？')) {
        store.deleteDayRecord(dStr)
        closeDrawer()
        showToast('已删除 ' + dStr + ' 记录')
        renderActiveView()
      }
    }

    $('btnSaveDay').onclick = function () {
      var dStr = $('inputDate').value
      if (!dStr) {
        showToast('请选择日期', 'error')
        return
      }
      var items = Object.keys(ui.drawerItems).filter(function (id) {
        return ui.drawerItems[id] && ui.drawerItems[id].count > 0
      }).map(function (id) {
        var entry = ui.drawerItems[id]
        return {
          itemId: id,
          count: entry.count,
          unitPrice: entry.unitPrice || null
        }
      })

      store.saveDayRecord({
        date: dStr,
        bringOut: $('inputBringOut').value,
        loss: $('inputLoss').value,
        netProfit: $('inputNetProfit').value,
        officialLootValue: $('inputOfficialLootVal').value,
        note: $('inputNote').value,
        combat: {
          matches: $('inputMatches').value,
          extractRate: $('inputExtractRate').value,
          kills: $('inputKills').value,
          weapon: $('inputWeapon').value
        },
        items: items
      })

      ui.selectedWeekStart = store.getWeekStart(dStr)
      ui.selectedDayDate = dStr
      closeDrawer()
      renderActiveView()
      showToast('已保存 ' + dStr + ' 战报并自动更新周报')
    }

    // 弹窗关闭 & ESC
    $('btnCloseModal').onclick = closeModal
    $('modalBackdrop').onclick = function (ev) {
      if (ev.target === $('modalBackdrop')) closeModal()
    }
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if ($('modalBackdrop').classList.contains('open')) closeModal()
        else if (ui.drawerOpen) closeDrawer()
      }
    })

    window.addEventListener('resize', positionTabIndicator)
  }

  function bootstrap () {
    bindGlobalEvents()
    if (store.onSyncStatusChange) {
      store.onSyncStatusChange(function (st) {
        updateSyncIndicator()
        if (st.status === 'error' && st.error) {
          showToast('云端同步异常：' + st.error, 'error')
        }
      })
    }
    store.init().then(function () {
      ui.selectedWeekStart = store.getInitialWeekStart()
      updateSyncIndicator()
      renderWeeklyView()
      window.requestAnimationFrame(positionTabIndicator)
    }).catch(function (err) {
      console.error('初始化失败:', err)
      $('viewWeekly').innerHTML = '<div class="empty-box"><p>加载本地数据失败，请确认通过 HTTP 服务打开页面（例如 python3 -m http.server）</p></div>'
    })
  }

  document.addEventListener('DOMContentLoaded', bootstrap)
})(window, window.document)
