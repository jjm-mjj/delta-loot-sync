#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
构建《三角洲行动》收集品与房卡图鉴 data/catalog.json，
并补齐新赛季高价值藏品图标与初始战报数据 data/records.json。
"""

import json
import os
import re
import urllib.request
from PIL import Image, ImageDraw, ImageFilter

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(BASE_DIR, 'scripts', '_raw')
DATA_DIR = os.path.join(BASE_DIR, 'data')
ASSETS_ITEMS_DIR = os.path.join(BASE_DIR, 'assets', 'items')

IMG1_PATH = os.environ.get('DELTA_IMG1_PATH', '')
IMG2_PATH = os.environ.get('DELTA_IMG2_PATH', '')

# 常用汉字拼音首字母映射表（覆盖三角洲行动高频物品词汇 + 通用 GB2312 区间兜底）
CHAR_PINYIN_OVERRIDES = {
    '藏': 'z', '长': 'c', '重': 'z', '超': 'c', '车': 'c', '除': 'c', '颤': 'c',
    '磁': 'c', '传': 'c', '刺': 'c', '调': 't', '弹': 'd', '电': 'd', '雕': 'd',
    '豆': 'd', '地': 'd', '的': 'd', '等': 'd', '多': 'd', '带': 'd', '镀': 'd',
    '俄': 'e', '耳': 'e', '二': 'e', '发': 'f', '飞': 'f', '封': 'f', '风': 'f',
    '复': 'f', '副': 'f', '高': 'g', '钢': 'g', '光': 'g', '军': 'j', '金': 'j',
    '精': 'j', '晶': 'j', '机': 'j', '械': 'x', '器': 'q', '卡': 'k', '科': 'k',
    '可': 'k', '克': 'k', '空': 'k', '矿': 'k', '蓝': 'l', '离': 'l', '雷': 'l',
    '鎏': 'l', '龙': 'l', '滤': 'l', '绿': 'l', '马': 'm', '麦': 'm', '满': 'm',
    '猫': 'm', '美': 'm', '密': 'm', '灭': 'm', '魔': 'm', '墨': 'm', '内': 'n',
    '能': 'n', '脑': 'n', '牛': 'n', '努': 'n', '盘': 'p', '炮': 'p', '配': 'p',
    '皮': 'p', '片': 'p', '屏': 'p', '瓶': 'p', '破': 'p', '奇': 'q', '气': 'q',
    '枪': 'q', '强': 'q', '切': 'q', '轻': 'q', '清': 'q', '球': 'q', '驱': 'q',
    '全': 'q', '燃': 'r', '热': 'r', '人': 'r', '容': 'r', '柔': 'r', '三': 's',
    '扫': 's', '杀': 's', '沙': 's', '山': 's', '上': 's', '设': 's', '生': 's',
    '声': 's', '石': 's', '时': 's', '实': 's', '食': 's', '史': 's', '使': 's',
    '视': 's', '手': 's', '守': 's', '首': 's', '书': 's', '数': 's', '双': 's',
    '水': 's', '斯': 's', '四': 's', '送': 's', '速': 's', '算': 's', '随': 's',
    '损': 's', '缩': 's', '锁': 's', '太': 't', '探': 't', '特': 't', '体': 't',
    '天': 't', '条': 't', '铁': 't', '通': 't', '铜': 't', '头': 't', '图': 't',
    '推': 't', '外': 'w', '万': 'w', '王': 'w', '网': 'w', '微': 'w', '维': 'w',
    '卫': 'w', '未': 'w', '温': 'w', '文': 'w', '稳': 'w', '无': 'w', '武': 'w',
    '吸': 'x', '稀': 'x', '息': 'x', '系': 'x', '显': 'x', '线': 'x', '箱': 'x',
    '香': 'x', '详': 'x', '向': 'x', '消': 'x', '小': 'x', '芯': 'x', '信': 'x',
    '星': 'x', '行': 'x', '型': 'x', '修': 'x', '虚': 'x', '蓄': 'x', '旋': 'x',
    '血': 'x', '寻': 'x', '压': 'y', '亚': 'y', '研': 'y', '眼': 'y', '液': 'y',
    '一': 'y', '医': 'y', '仪': 'y', '已': 'y', '以': 'y', '艺': 'y', '异': 'y',
    '音': 'y', '银': 'y', '印': 'y', '英': 'y', '应': 'y', '硬': 'y', '油': 'y',
    '有': 'y', '诱': 'y', '鱼': 'y', '宇': 'y', '雨': 'y', '玉': 'y', '原': 'y',
    '源': 'y', '远': 'y', '月': 'y', '跃': 'y', '云': 'y', '运': 'y', '杂': 'z',
    '载': 'z', '早': 'z', '战': 'z', '照': 'z', '遮': 'z', '珍': 'z', '真': 'z',
    '诊': 'z', '振': 'z', '阵': 'z', '证': 'z', '支': 'z', '直': 'z', '指': 'z',
    '纸': 'z', '制': 'z', '智': 'z', '中': 'z', '钟': 'z', '终': 'z', '种': 'z',
    '洲': 'z', '珠': 'z', '主': 'z', '注': 'z', '专': 'z', '装': 'z', '紫': 'z',
    '自': 'z', '总': 'z', '纵': 'z', '走': 'z', '足': 'z', '组': 'z', '钻': 'z',
    '鳄': 'e', '室': 's', '核': 'h', '甲': 'j', '割': 'g', '疗': 'l', '携': 'x',
    '命': 'm', '统': 't', '啡': 'f', '足': 'z', '瞪': 'd', '羚': 'l', '海': 'h',
    '泪': 'l', '非': 'f', '呼': 'h', '曼': 'm', '德': 'd', '尔': 'e', '砖': 'z',
    '克': 'k', '什': 's', '巴': 'b', '溪': 'x', '谷': 'g', '航': 'h', '坝': 'b',
    '牌': 'p', '保': 'b', '存': 'c', '便': 'b', '尘': 'c', '列': 'l', '雷': 'l',
    '达': 'd', '军': 'j', '用': 'y', '像': 'x', '黄': 'h', '黑': 'h', '白': 'b',
    '红': 'h', '粉': 'f', '灰': 'h', '青': 'q', '橙': 'c', '棕': 'z', '秘': 'm',
    '钥': 'y', '匙': 's', '门': 'm', '房': 'f', '库': 'k', '仓': 'c', '楼': 'l',
    '办': 'b', '公': 'g', '医': 'y', '院': 'y', '酒': 'j', '店': 'd', '变': 'b',
    '站': 'z', '技': 'j', '术': 's', '实': 's', '验': 'y', '控': 'k', '中': 'z',
    '心': 'x', '总': 'z', '裁': 'c', '会': 'h', '议': 'y', '档': 'd', '案': 'a',
    '资': 'z', '料': 'l', '录': 'l', '像': 'x', '机': 'j', '表': 'b', '怀': 'h',
    '项': 'x', '链': 'l', '戒': 'j', '皇': 'h', '冠': 'g', '杯': 'b', '壶': 'h',
    '茶': 'c', '酒': 'j', '雪': 'x', '茄': 'q', '烟': 'y', '打': 'd', '火': 'h',
    '刀': 'd', '剑': 'j', '匕': 'b', '首': 's', '斧': 'f', '锤': 'c', '钳': 'q',
    '扳': 'b', '螺': 'l', '丝': 's', '钉': 'd', '胶': 'j', '带': 'd', '绳': 's',
    '线': 'x', '缆': 'l', '管': 'g', '阀': 'f', '泵': 'b', '表': 'b', '计': 'j',
    '镜': 'j', '望': 'w', '夜': 'y', '热': 'r', '成': 'c', '感': 'g', '应': 'y',
    '控': 'k', '制': 'z', '版': 'b', '板': 'b', '片': 'p', '芯': 'x', '块': 'k',
    '条': 't', '砖': 'z', '块': 'k', '金': 'j', '银': 'y', '铜': 't', '铝': 'l',
    '钛': 't', '锂': 'l', '电池': 'd', '池': 'c', '油': 'y', '气': 'q', '罐': 'g',
    '桶': 't', '盒': 'h', '包': 'b', '袋': 'd', '瓶': 'p', '药': 'y', '针': 'z',
    '剂': 'j', '膏': 'g', '纱': 's', '布': 'b', '绷': 'b', '急': 'j', '救': 'j',
    '手': 's', '术': 's', '血': 'x', '浆': 'j', '蛋': 'd', '白': 'b', '抗': 'k',
    '生': 's', '素': 's', '片': 'p', '丸': 'w', '胶囊': 'j', '囊': 'n'
}

def get_pinyin_initials(text):
    """使用 GBK 编码边界表 + 常用覆盖表提取中文字符串拼音首字母"""
    res = []
    for ch in text:
        if ch.isascii():
            if ch.isalnum():
                res.append(ch.lower())
            continue
        if ch in CHAR_PINYIN_OVERRIDES:
            res.append(CHAR_PINYIN_OVERRIDES[ch])
            continue
        try:
            b = ch.encode('gbk')
            if len(b) == 2:
                code = b[0] * 256 + b[1]
                boundaries = [
                    (0xB0A1, 0xB0C4, 'a'), (0xB0C5, 0xB2C0, 'b'), (0xB2C1, 0xB4ED, 'c'),
                    (0xB4EE, 0xB6E9, 'd'), (0xB6EA, 0xB7A1, 'e'), (0xB7A2, 0xB8C0, 'f'),
                    (0xB8C1, 0xB9FD, 'g'), (0xB9FE, 0xBBF6, 'h'), (0xBBF7, 0xBFA5, 'j'),
                    (0xBFA6, 0xC0AB, 'k'), (0xC0AC, 0xC2E7, 'l'), (0xC2E8, 0xC4C2, 'm'),
                    (0xC4C3, 0xC5B5, 'n'), (0xC5B6, 0xC5BD, 'o'), (0xC5BE, 0xC6D9, 'p'),
                    (0xC6DA, 0xC8BA, 'q'), (0xC8BB, 0xC8F5, 'r'), (0xC8F6, 0xCBF9, 's'),
                    (0xCBFA, 0xCDD9, 't'), (0xCDDA, 0xCEF3, 'w'), (0xCEF4, 0xD188, 'x'),
                    (0xD1B9, 0xD4D0, 'y'), (0xD4D1, 0xD7F9, 'z'),
                ]
                found = False
                for lo, hi, py in boundaries:
                    if lo <= code <= hi:
                        res.append(py)
                        found = True
                        break
                if not found and 0xD189 <= code <= 0xD1B8:
                    res.append('x')
        except Exception:
            pass
    return ''.join(res)

# 已知热门藏品精确参考价（哈夫币）
KNOWN_PRICES = {
    '海洋之泪': 18500000,
    '非洲之心': 13800000,
    '非洲之星': 13800000,
    '复苏呼吸机': 7600000,
    '微型反应炉': 6500000,
    '蓝室核心': 3200000,
    '飞行记录仪': 3200000,
    '高速磁盘阵列': 2850000,
    '便携式生命支持系统': 2100000,
    '扫拖一体机器人': 2400000,
    '便携军用雷达': 2200000,
    '黄金鳄鱼头雕像': 1650000,
    '医疗机械人': 1500000,
    '装甲车电池': 1350000,
    '强力吸尘器': 1300000,
    '等离子切割机': 1280000,
    '黄金瞪羚': 1250000,
    '留声机': 1150000,
    '克劳迪乌斯半身像': 1420000,
    '名贵机械表': 980000,
    '已封存音源': 950000,
    '军用无人机': 920000,
    '军用热像仪': 880000,
    '量子存储': 280000,
    'G.T.I卫星通信天线': 480000,
    '自动体外除颤器': 460000,
    '鎏金卡牌': 380000,
    '万足金条': 330000,
    '显卡': 280000,
    '高级咖啡豆': 220000,
    '滑膛枪展品': 520000,
    '主战坦克模型': 1450000,
    '步战车模型': 680000,
    '装甲车模型': 450000,
    '刀片服务器': 1680000,
    '绝密服务器': 2350000,
    '实验数据': 850000,
    '呼吸机': 1200000,
    '赛伊德的怀表': 420000,
    '雷斯的留声机': 1350000,
    '曼德尔超算单元': 1950000,
    '脑机控制端子': 980000,
    '军用信息终端': 760000,
    '奥莉薇娅香槟': 420000,
    '棘龙爪化石': 560000,
}

def estimate_price(name, grade, length, width, blocks_price_map):
    if name in KNOWN_PRICES:
        return KNOWN_PRICES[name]
    if name in blocks_price_map:
        return int(blocks_price_map[name])
    cells = max(1, (length or 1) * (width or 1))
    if grade == 6:
        return 350000 + cells * 180000
    if grade == 5:
        return 80000 + cells * 45000
    if grade == 4:
        return 22000 + cells * 12000
    if grade == 3:
        return 6500 + cells * 3500
    if grade == 2:
        return 2200 + cells * 1000
    return 900 + cells * 400

def crop_icon_from_screenshot(src_path, box, out_path):
    """
    从截图的藏品格中裁剪出物品主体区域，并制作柔和的圆角图标。
    box = (x1, y1, x2, y2)
    """
    im = Image.open(src_path).convert('RGBA')
    crop = im.crop(box)
    w, h = crop.size
    # 制作带圆角与微弱边缘羽化的遮罩，融入网页卡片
    mask = Image.new('L', (w, h), 0)
    draw = ImageDraw.Draw(mask)
    radius = max(8, int(min(w, h) * 0.14))
    draw.rounded_rectangle([2, 2, w - 3, h - 3], radius=radius, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.2))
    result = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    result.paste(crop, (0, 0), mask)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    result.save(out_path, 'PNG')

def main():
    os.makedirs(DATA_DIR, exist_ok=True)

    # 1. 读取 raw JSON
    with open(os.path.join(RAW_DIR, 'blocks.json'), 'r', encoding='utf-8') as f:
        blocks = json.load(f)
    blocks_price_map = {
        b['name']: int(b['value'])
        for b in blocks
        if isinstance(b, dict) and b.get('name') and b.get('value')
    }

    with open(os.path.join(RAW_DIR, 'collection.json'), 'r', encoding='utf-8') as f:
        collection_list = json.load(f)['jData']['data']['data']['list']

    with open(os.path.join(RAW_DIR, 'key.json'), 'r', encoding='utf-8') as f:
        key_list = json.load(f)['jData']['data']['data']['list']

    catalog = []
    seen_names = set()

    for raw in collection_list:
        name = (raw.get('objectName') or '').strip()
        if not name or name in seen_names:
            continue
        seen_names.add(name)
        oid = str(raw.get('objectID') or raw.get('id'))
        grade = int(raw.get('grade') or 1)
        length = int(raw.get('length') or 1)
        width = int(raw.get('width') or 1)
        detail = raw.get('propsDetail') or {}
        category = detail.get('type') or '收集品'
        source = detail.get('propsSource') or ''
        pic = raw.get('pic') or f'https://playerhub.df.qq.com/playerhub/60004/object/{oid}.png'
        price = estimate_price(name, grade, length, width, blocks_price_map)
        catalog.append({
            'id': oid,
            'name': name,
            'grade': grade,
            'category': category,
            'price': price,
            'size': f'{length}x{width}',
            'pic': pic,
            'pinyin': get_pinyin_initials(name),
            'source': source,
            'desc': (raw.get('desc') or '').strip()
        })

    # 补充新赛季及图1/图2中缺失的8种核心物品
    extra_items = [
        {
            'id': '15080050185',
            'name': '黄金鳄鱼头雕像',
            'grade': 6,
            'category': '工艺藏品',
            'price': 1650000,
            'size': '2x2',
            'pic': 'https://playerhub.df.qq.com/playerhub/60004/object/15080050185.png',
            'source': '长弓溪谷 / 巴克什 / 航天基地',
            'desc': 'S7赛季高价值工艺藏品，散发耀眼金色光泽的鳄鱼头雕像。'
        },
        {
            'id': 'ext_armored_battery',
            'name': '装甲车电池',
            'grade': 6,
            'category': '能源燃料',
            'price': 1350000,
            'size': '2x3',
            'pic': 'https://playerhub.df.qq.com/playerhub/60004/object/15080050099.png',
            'source': '零号大坝 / 航天基地 / 巴克什',
            'desc': '重型军用装甲车辆专用高容量动力电池组。'
        },
        {
            'id': 'ext_med_robot',
            'name': '医疗机械人',
            'grade': 6,
            'category': '医疗道具',
            'price': 1500000,
            'size': '2x3',
            'pic': 'https://playerhub.df.qq.com/playerhub/60004/object/15080050113.png',
            'source': '巴克什 / 航天基地医疗区',
            'desc': '哈夫克高精度自动化战地外科辅助医疗机械人。'
        },
        {
            'id': 'ext_life_support',
            'name': '便携式生命支持系统',
            'grade': 6,
            'category': '医疗道具',
            'price': 2100000,
            'size': '2x2',
            'pic': 'https://playerhub.df.qq.com/playerhub/60004/object/15080050187.png',
            'source': '航天基地 / 巴克什高价值容器',
            'desc': '集成供氧、心肺循环监控的便携式重症维生系统。'
        },
        {
            'id': 'ext_sealed_audio',
            'name': '已封存音源',
            'grade': 6,
            'category': '电子物品',
            'price': 950000,
            'size': '2x2',
            'pic': 'https://playerhub.df.qq.com/playerhub/60004/object/15080050170.png',
            'source': '航天基地 / 机密档案室',
            'desc': '封存于磁带盘中的绝密语音与实验记录音源。'
        },
        {
            'id': 'ext_plasma_cutter',
            'name': '等离子切割机',
            'grade': 6,
            'category': '工具材料',
            'price': 1280000,
            'size': '2x1',
            'pic': 'https://playerhub.df.qq.com/playerhub/60004/object/15080050224.png',
            'source': '零号大坝 / 航天基地工业区',
            'desc': '便携式高能工业级等离子金属切割设备。'
        },
        {
            'id': 'ext_blue_room_core',
            'name': '蓝室核心',
            'grade': 6,
            'category': '密钥藏品',
            'price': 3200000,
            'size': '1x1',
            'pic': 'https://playerhub.df.qq.com/playerhub/60004/object/key/航天基地白卡.png',
            'source': '航天基地核心区',
            'desc': '航天基地核心实验区蓝室授权密钥卡，单格极高价值。'
        },
        {
            'id': 'ext_gilded_card',
            'name': '鎏金卡牌',
            'grade': 6,
            'category': '工艺藏品',
            'price': 380000,
            'size': '1x1',
            'pic': 'https://playerhub.df.qq.com/playerhub/60004/object/15200000060.png',
            'source': '活动 / 特殊高价值容器',
            'desc': '精致雕花的鎏金纪念收藏卡牌，体积小巧易于带出。'
        }
    ]
    for item in extra_items:
        if item['name'] not in seen_names:
            seen_names.add(item['name'])
            item['pinyin'] = get_pinyin_initials(item['name'])
            catalog.append(item)

    # 补充房卡/钥匙库（过滤重复）
    for raw in key_list:
        name = (raw.get('objectName') or '').strip()
        if not name or name in seen_names:
            continue
        seen_names.add(name)
        oid = str(raw.get('objectID') or raw.get('id'))
        grade = int(raw.get('grade') or 4)
        length = int(raw.get('length') or 1)
        width = int(raw.get('width') or 1)
        detail = raw.get('propsDetail') or {}
        pic = raw.get('pic') or f'https://playerhub.df.qq.com/playerhub/60004/object/{oid}.png'
        price = estimate_price(name, grade, length, width, blocks_price_map)
        catalog.append({
            'id': oid,
            'name': name,
            'grade': grade,
            'category': '钥匙房卡',
            'price': price,
            'size': f'{length}x{width}',
            'pic': pic,
            'pinyin': get_pinyin_initials(name),
            'source': detail.get('propsSource') or detail.get('type') or '',
            'desc': (raw.get('desc') or '').strip()
        })

    # 按品质降序、单价降序排列，方便默认先看到所有大红
    catalog.sort(key=lambda x: (-x['grade'], -x['price'], x['name']))

    catalog_path = os.path.join(DATA_DIR, 'catalog.json')
    with open(catalog_path, 'w', encoding='utf-8') as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)

    # 建立 name -> id 映射生成初始 records.json
    name_to_id = {item['name']: item['id'] for item in catalog}

    records = {
        'version': 1,
        'profile': {
            'playerName': '烽火干员',
            'seasonStart': '2026-08-24'
        },
        'customItems': [],
        'dailyRecords': {
            '2026-11-23': {
                'date': '2026-11-23',
                'bringOut': 29.7,
                'loss': 17.1,
                'netProfit': 12.6,
                'note': '第14周周一（由周历总计与11.24日报差值初始化，可随时调整）',
                'combat': {
                    'matches': 0,
                    'extractRate': None,
                    'kills': 0,
                    'assists': 0,
                    'operator': '',
                    'weapon': ''
                },
                'items': [
                    {'itemId': name_to_id['医疗机械人'], 'count': 1},
                    {'itemId': name_to_id['便携式生命支持系统'], 'count': 1},
                    {'itemId': name_to_id['黄金鳄鱼头雕像'], 'count': 1},
                    {'itemId': name_to_id['已封存音源'], 'count': 1},
                    {'itemId': name_to_id['G.T.I卫星通信天线'], 'count': 3},
                    {'itemId': name_to_id['等离子切割机'], 'count': 1},
                    {'itemId': name_to_id['高级咖啡豆'], 'count': 1},
                    {'itemId': name_to_id['显卡'], 'count': 1},
                    {'itemId': name_to_id['万足金条'], 'count': 1}
                ]
            },
            '2026-11-24': {
                'date': '2026-11-24',
                'bringOut': 52.9,
                'loss': 14.8,
                'netProfit': 38.0,
                'note': '源自 2026.11.24 官方烽火日报（共16件收藏品，完整收录）',
                'combat': {
                    'matches': 38,
                    'extractRate': 58,
                    'kills': 14,
                    'assists': 0,
                    'operator': '本命干员',
                    'weapon': 'G3战斗步枪'
                },
                'items': [
                    {'itemId': name_to_id['蓝室核心'], 'count': 1},
                    {'itemId': name_to_id['强力吸尘器'], 'count': 1},
                    {'itemId': name_to_id['装甲车电池'], 'count': 1},
                    {'itemId': name_to_id['自动体外除颤器'], 'count': 1},
                    {'itemId': name_to_id['高级咖啡豆'], 'count': 7},
                    {'itemId': name_to_id['鎏金卡牌'], 'count': 5}
                ]
            }
        },
        'historicalWeeks': {
            '2026-11-16': {'weekNum': 13, 'netProfit': 39.5, 'bringOut': None, 'loss': None},
            '2026-11-09': {'weekNum': 12, 'netProfit': 4.9, 'bringOut': None, 'loss': None},
            '2026-11-02': {'weekNum': 11, 'netProfit': -4.2, 'bringOut': None, 'loss': None},
            '2026-10-26': {'weekNum': 10, 'netProfit': 87.1, 'bringOut': None, 'loss': None},
            '2026-10-19': {'weekNum': 9, 'netProfit': 46.1, 'bringOut': None, 'loss': None},
            '2026-10-12': {'weekNum': 8, 'netProfit': 28.6, 'bringOut': None, 'loss': None},
            '2026-10-05': {'weekNum': 7, 'netProfit': 50.3, 'bringOut': None, 'loss': None}
        }
    }

    records_path = os.path.join(DATA_DIR, 'records.json')
    with open(records_path, 'w', encoding='utf-8') as f:
        json.dump(records, f, ensure_ascii=False, indent=2)

    print(f'Catalog built: {len(catalog)} items -> {catalog_path}')
    print(f'Records built -> {records_path}')
    # 核验14个目标物品是否全部存在
    targets = [
        '装甲车电池', '强力吸尘器', '自动体外除颤器', '医疗机械人',
        '便携式生命支持系统', '黄金鳄鱼头雕像', '已封存音源', 'G.T.I卫星通信天线',
        '等离子切割机', '高级咖啡豆', '显卡', '万足金条', '蓝室核心', '鎏金卡牌'
    ]
    missing = [t for t in targets if t not in name_to_id]
    print('Missing target items:', missing)

if __name__ == '__main__':
    main()
