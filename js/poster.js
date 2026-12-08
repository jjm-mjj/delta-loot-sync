(function (window) {
  'use strict'

  /**
   * 尝试安全加载图片用于 Canvas 导出（外链无 CORS 时自动回退为 null）
   */
  function loadImageSafe (src) {
    return new Promise(function (resolve) {
      if (!src) {
        resolve(null)
        return
      }
      var img = new window.Image()
      if (src.indexOf('http') === 0) {
        img.crossOrigin = 'anonymous'
      }
      var timer = window.setTimeout(function () {
        resolve(null)
      }, 3500)

      img.onload = function () {
        window.clearTimeout(timer)
        resolve(img)
      }
      img.onerror = function () {
        window.clearTimeout(timer)
        resolve(null)
      }
      img.src = src
    })
  }

  function formatMillion (val) {
    if (val === null || val === undefined || isNaN(val)) return '-'
    var sign = val > 0 ? '+' : ''
    return sign + val + 'M'
  }

  function formatPriceWan (price) {
    if (!price) return '0'
    if (price >= 1000000) {
      return (price / 1000000).toFixed(2).replace(/\.?0+$/, '') + 'M'
    }
    return Math.round(price / 10000) + '万'
  }

  function drawRoundedRect (ctx, x, y, w, h, r) {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  }

  function isKeycardPosterItem (item) {
    return Boolean(item && (item.category === '钥匙房卡' || item.category === '密钥藏品'))
  }

  /**
   * 渲染当前周报高清 PNG 长图并返回预览与下载数据
   */
  function renderWeekPoster (weekSummary, options) {
    var redOnly = Boolean(options && options.redOnly)
    var rawItems = weekSummary.items || []
    var items = redOnly
      ? rawItems.filter(function (row) {
        return row.item && (Number(row.item.grade) >= 6 || isKeycardPosterItem(row.item))
      })
      : rawItems
    var cols = 4
    var cardW = 196
    var cardH = 166
    var gap = 14
    var padX = 36
    var width = padX * 2 + cols * cardW + (cols - 1) * gap
    var rows = Math.max(1, Math.ceil(items.length / cols))
    var headerH = 260
    var gridH = items.length ? rows * cardH + (rows - 1) * gap : 120
    var footerH = 74
    var height = headerH + gridH + footerH

    var dpr = 2
    var canvas = window.document.createElement('canvas')
    canvas.width = width * dpr
    canvas.height = height * dpr
    var ctx = canvas.getContext('2d')
    ctx.scale(dpr, dpr)

    // 背景渐变
    var bgGrad = ctx.createLinearGradient(0, 0, 0, height)
    bgGrad.addColorStop(0, '#0b0f16')
    bgGrad.addColorStop(1, '#090c11')
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, width, height)

    // 顶部绿光带
    var glow = ctx.createRadialGradient(140, 20, 10, 140, 20, 420)
    glow.addColorStop(0, 'rgba(34, 229, 139, 0.16)')
    glow.addColorStop(1, 'rgba(34, 229, 139, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, width, 280)

    // 标题
    ctx.fillStyle = '#22e58b'
    ctx.font = 'bold 13px "JetBrains Mono", monospace'
    ctx.fillText('DELTA FORCE · WEEKLY LOOT REPORT', padX, 46)

    ctx.fillStyle = '#eef2f6'
    ctx.font = 'bold 28px "Noto Sans SC", sans-serif'
    ctx.fillText('三角洲行动 · 第' + weekSummary.weekNum + '周出货全纪录' + (redOnly ? '（大红与房卡精选）' : ''), padX, 82)

    ctx.fillStyle = '#8c98a8'
    ctx.font = '15px "JetBrains Mono", monospace'
    var posterSub = '统计周期  ' + weekSummary.label +
      (weekSummary.totalMatches > 0 ? ('   ·   共打 ' + weekSummary.totalMatches + ' 局') : '') +
      '   ·   ' + (redOnly ? ('精选 ' + items.length + ' 种大红/房卡') : ('共带出 ' + weekSummary.distinctItemsCount + ' 种 / ' + weekSummary.totalItemsCount + ' 件藏品'))
    ctx.fillText(posterSub, padX, 110)

    // 收益总览卡片
    drawRoundedRect(ctx, padX, 134, width - padX * 2, 92, 14)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)'
    ctx.lineWidth = 1
    ctx.stroke()

    var colW = (width - padX * 2) / 3
    var metrics = [
      {
        label: '本周带出',
        val: weekSummary.bringOut !== null ? weekSummary.bringOut + 'M' : '-',
        color: '#eef2f6'
      },
      {
        label: '本周亏损',
        val: weekSummary.loss !== null ? weekSummary.loss + 'M' : '-',
        color: '#f2555a'
      },
      {
        label: '本周净收益',
        val: formatMillion(weekSummary.netProfit),
        color: weekSummary.netProfit !== null && weekSummary.netProfit < 0 ? '#f2555a' : '#22e58b'
      }
    ]

    for (var m = 0; m < metrics.length; m++) {
      var mx = padX + m * colW + 24
      ctx.fillStyle = '#8c98a8'
      ctx.font = '13px "Noto Sans SC", sans-serif'
      ctx.fillText(metrics[m].label, mx, 165)
      ctx.fillStyle = metrics[m].color
      ctx.font = 'bold 30px "JetBrains Mono", sans-serif'
      ctx.fillText(metrics[m].val, mx, 206)
    }

    // 加载所有图标后绘制藏品墙
    return Promise.all(items.map(function (row) {
      return loadImageSafe(row.item.pic)
    })).then(function (images) {
      if (!items.length) {
        ctx.fillStyle = '#5b6675'
        ctx.font = '15px "Noto Sans SC", sans-serif'
        ctx.fillText(redOnly ? '本周暂无大红或房卡记录' : '本周暂无藏品明细记录', padX, headerH + 40)
      }

      for (var i = 0; i < items.length; i++) {
        var row = items[i]
        var col = i % cols
        var rIdx = Math.floor(i / cols)
        var x = padX + col * (cardW + gap)
        var y = headerH + rIdx * (cardH + gap)

        drawRoundedRect(ctx, x, y, cardW, cardH, 12)
        var grade = row.item.grade || 5
        var cGrad = ctx.createRadialGradient(x + cardW / 2, y + 60, 8, x + cardW / 2, y + 60, 120)
        if (grade >= 7) {
          cGrad.addColorStop(0, 'rgba(139, 92, 246, 0.45)')
          cGrad.addColorStop(0.55, 'rgba(236, 72, 153, 0.32)')
          cGrad.addColorStop(1, 'rgba(20, 26, 44, 0.96)')
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.65)'
        } else if (grade === 6) {
          cGrad.addColorStop(0, 'rgba(168, 44, 48, 0.55)')
          cGrad.addColorStop(1, 'rgba(38, 15, 18, 0.96)')
          ctx.strokeStyle = 'rgba(235, 78, 82, 0.5)'
        } else if (grade === 5) {
          cGrad.addColorStop(0, 'rgba(176, 128, 40, 0.45)')
          cGrad.addColorStop(1, 'rgba(38, 28, 12, 0.96)')
          ctx.strokeStyle = 'rgba(245, 185, 66, 0.5)'
        } else {
          cGrad.addColorStop(0, 'rgba(124, 72, 184, 0.4)')
          cGrad.addColorStop(1, 'rgba(28, 18, 42, 0.96)')
          ctx.strokeStyle = 'rgba(168, 118, 232, 0.45)'
        }
        ctx.fillStyle = cGrad
        ctx.fill()
        ctx.lineWidth = 1
        ctx.stroke()

        // 图标或兜底首字徽章
        var img = images[i]
        if (img) {
          var maxW = cardW - 44
          var maxH = 88
          var scale = Math.min(maxW / img.width, maxH / img.height)
          var dw = img.width * scale
          var dh = img.height * scale
          ctx.drawImage(img, x + (cardW - dw) / 2, y + 18 + (maxH - dh) / 2, dw, dh)
        } else {
          drawRoundedRect(ctx, x + cardW / 2 - 26, y + 32, 52, 52, 10)
          ctx.fillStyle = 'rgba(255, 255, 255, 0.09)'
          ctx.fill()
          ctx.fillStyle = '#eef2f6'
          ctx.font = 'bold 20px "Noto Sans SC", sans-serif'
          var ch = row.item.name.slice(0, 1)
          ctx.fillText(ch, x + cardW / 2 - 10, y + 66)
        }

        // 右上角数量 xN
        var qtyText = 'x' + row.count
        ctx.font = 'bold 13px "JetBrains Mono", monospace'
        var tw = ctx.measureText(qtyText).width
        drawRoundedRect(ctx, x + cardW - tw - 22, y + 8, tw + 14, 22, 6)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.58)'
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.fillText(qtyText, x + cardW - tw - 15, y + 23)

        // 底部信息条
        ctx.save()
        drawRoundedRect(ctx, x, y + cardH - 46, cardW, 46, 0)
        ctx.fillStyle = 'rgba(7, 10, 14, 0.85)'
        ctx.fillRect(x + 1, y + cardH - 46, cardW - 2, 45)
        ctx.restore()

        ctx.fillStyle = '#eef2f6'
        ctx.font = '600 13px "Noto Sans SC", sans-serif'
        var title = row.item.name
        while (ctx.measureText(title).width > cardW - 20 && title.length > 2) {
          title = title.slice(0, -1)
        }
        if (title !== row.item.name) title += '…'
        ctx.fillText(title, x + 10, y + cardH - 25)

        ctx.fillStyle = '#8c98a8'
        ctx.font = '11px "JetBrains Mono", monospace'
        var subLine = row.hasPrice
          ? ('估值 ' + formatPriceWan(row.totalValue))
          : ((row.item.category || '收集品') + ' · ' + (row.item.size || '1x1'))
        ctx.fillText(subLine, x + 10, y + cardH - 9)
      }

      // 页脚
      ctx.fillStyle = '#5b6675'
      ctx.font = '12px "Noto Sans SC", sans-serif'
      var footNote = weekSummary.hasAnyPrice
        ? ('完整出货记录（无 TOP12 截断） · 藏品总估值约 ' + formatPriceWan(weekSummary.totalEstimatedValue))
        : ('完整出货记录（无 TOP12 截断） · 大红共 ' + (weekSummary.redItemsCount || 0) + ' 件')
      ctx.fillText(footNote, padX, height - 28)

      var filename = '三角洲_第' + weekSummary.weekNum + '周_' + weekSummary.label + (redOnly ? '_大红精选' : '') + '.png'
      return {
        dataUrl: canvas.toDataURL('image/png'),
        filename: filename,
        width: width * dpr,
        height: height * dpr,
        cssWidth: width,
        cssHeight: height,
        itemCount: items.length
      }
    })
  }

  /**
   * 触发浏览器下载 PNG 海报
   */
  function downloadPoster (dataUrl, filename) {
    if (!dataUrl) return
    var link = window.document.createElement('a')
    link.download = filename || 'delta_weekly_poster.png'
    link.href = dataUrl
    window.document.body.appendChild(link)
    link.click()
    window.document.body.removeChild(link)
  }

  /**
   * 生成并直接下载当前周报高清 PNG 长图（保留向后兼容）
   */
  function exportWeekPoster (weekSummary, options) {
    return renderWeekPoster(weekSummary, options).then(function (res) {
      downloadPoster(res.dataUrl, res.filename)
      return res
    })
  }

  window.DeltaPoster = {
    renderWeekPoster: renderWeekPoster,
    downloadPoster: downloadPoster,
    exportWeekPoster: exportWeekPoster
  }
})(window)
