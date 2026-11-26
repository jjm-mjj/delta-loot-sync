#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
同步《三角洲行动》物品市场参考价到 data/catalog.json 与 data/price_meta.json。

支持两种正规数据源：
1. 默认（免Token）：开源仓库 orzice/DeltaForcePrice 的 price.json
2. 实时行情（需配置环境变量 ORZICE_TOKEN 或传 --orzice-token）：
   三角洲数据帝开放平台（https://orzice.com/workApi）官方接口
"""

import argparse
import datetime
import json
import os
import urllib.request

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG_PATH = os.path.join(BASE_DIR, 'data', 'catalog.json')
META_PATH = os.path.join(BASE_DIR, 'data', 'price_meta.json')

PUBLIC_URLS = [
    'https://cdn.jsdelivr.net/gh/orzice/DeltaForcePrice@master/price.json',
    'https://raw.githubusercontent.com/orzice/DeltaForcePrice/master/price.json'
]

ORZICE_BASE = 'https://orzice.com/workApi'


def fetch_json(url, timeout=20):
    req = urllib.request.Request(
        url,
        headers={'User-Agent': 'DeltaForceLootTracker/1.0'}
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode('utf-8')
    return json.loads(raw)


def fetch_public_price_map():
    last_err = None
    for url in PUBLIC_URLS:
        try:
            data = fetch_json(url)
            items = data if isinstance(data, list) else list(data.values())
            price_map = {}
            max_ts = 0
            for x in items:
                if not isinstance(x, dict):
                    continue
                name = (x.get('name') or x.get('objectName') or '').strip()
                price = x.get('price')
                if name and isinstance(price, (int, float)) and price > 0:
                    price_map[name] = int(price)
                    ts = int(x.get('is_get_time') or 0)
                    if ts > max_ts:
                        max_ts = ts
            updated_at = (
                datetime.datetime.fromtimestamp(max_ts).strftime('%Y-%m-%d %H:%M')
                if max_ts > 0
                else datetime.date.today().strftime('%Y-%m-%d')
            )
            return price_map, 'orzice/DeltaForcePrice (开源行情)', updated_at
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f'拉取开源价格库失败: {last_err}')


def fetch_orzice_api_price_map(token):
    info_resp = fetch_json(f'{ORZICE_BASE}/v1/sjz_api/item_info_all?token={token}', timeout=25)
    price_resp = fetch_json(f'{ORZICE_BASE}/v1/sjz_api/item_price_all?isZb=0&token={token}', timeout=25)

    info_list = info_resp.get('data') or []
    price_list = price_resp.get('data') or []

    # 建立第三代/第二代ID到物品名称映射
    id_to_name = {}
    for row in info_list:
        if not isinstance(row, dict):
            continue
        name = (row.get('objectName') or row.get('name') or '').strip()
        if not name:
            continue
        for key in ('id', 'tid', 'objectID'):
            val = row.get(key)
            if val is not None:
                id_to_name[str(val)] = name

    price_map = {}
    max_ts = 0
    for p in price_list:
        if not isinstance(p, dict):
            continue
        price = p.get('price')
        if not isinstance(price, (int, float)) or price <= 0:
            continue
        name = (p.get('name') or p.get('objectName') or '').strip()
        if not name:
            for key in ('id', 'tid', 'objectID'):
                val = p.get(key)
                if val is not None and str(val) in id_to_name:
                    name = id_to_name[str(val)]
                    break
        if name:
            price_map[name] = int(price)
            ts = int(p.get('is_get_time') or 0)
            if ts > max_ts:
                max_ts = ts

    updated_at = (
        datetime.datetime.fromtimestamp(max_ts).strftime('%Y-%m-%d %H:%M')
        if max_ts > 0
        else datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    )
    return price_map, 'Orzice 开放平台 (实时交易行)', updated_at, info_list


def append_new_items_from_orzice(catalog, info_list, price_map, updated_at):
    """增量补齐 Orzice 全物品库中的新赛季收集品与房卡"""
    existing_names = {x.get('name', '').strip() for x in catalog}
    existing_ids = {str(x.get('id', '')) for x in catalog}
    added = 0
    for row in info_list:
        if not isinstance(row, dict):
            continue
        name = (row.get('objectName') or row.get('name') or '').strip()
        if not name or name in existing_names:
            continue
        sec_cls = (row.get('secondClass') or row.get('secondClassCN') or '').strip()
        if sec_cls not in ('collection', 'key', '收集品', '钥匙', '钥匙房卡'):
            continue
        oid = str(row.get('objectID') or row.get('id') or '').strip()
        if not oid or oid in existing_ids:
            continue
        grade = int(row.get('grade') or 5)
        if '炫彩' in name:
            grade = 7
        length = int(row.get('length') or 1)
        width = int(row.get('width') or 1)
        pic = row.get('pic') or f'https://playerhub.df.qq.com/playerhub/60004/object/{oid}.png'
        catalog.append({
            'id': oid,
            'name': name,
            'grade': grade,
            'category': '炫彩藏品' if grade >= 7 else (row.get('secondClassCN') or '收集品'),
            'price': int(price_map.get(name, 0)),
            'size': f'{length}x{width}',
            'pic': pic,
            'pinyin': '',
            'source': '',
            'desc': (row.get('desc') or '').strip(),
            'priceUpdatedAt': updated_at
        })
        existing_names.add(name)
        existing_ids.add(oid)
        added += 1
    if added > 0:
        catalog.sort(key=lambda x: (-x.get('grade', 1), -x.get('price', 0), x.get('name', '')))
    return added


def main():
    parser = argparse.ArgumentParser(description='同步三角洲行动物品行情价格')
    parser.add_argument('--orzice-token', default=os.environ.get('ORZICE_TOKEN', ''), help='Orzice 开放平台 Token')
    args = parser.parse_args()

    with open(CATALOG_PATH, 'r', encoding='utf-8') as f:
        catalog = json.load(f)

    token = (args.orzice_token or '').strip()
    is_realtime = bool(token)
    added_items = 0
    if is_realtime:
        price_map, source_name, updated_at, info_list = fetch_orzice_api_price_map(token)
        added_items = append_new_items_from_orzice(catalog, info_list, price_map, updated_at)
    else:
        price_map, source_name, updated_at = fetch_public_price_map()

    matched = 0
    changes = []
    for item in catalog:
        name = item.get('name', '').strip()
        if name in price_map and price_map[name] > 0:
            old_price = item.get('price')
            new_price = int(price_map[name])
            item['price'] = new_price
            item['priceUpdatedAt'] = updated_at
            matched += 1
            if old_price != new_price:
                changes.append((name, old_price, new_price))

    with open(CATALOG_PATH, 'w', encoding='utf-8') as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)

    meta = {
        'source': source_name,
        'updatedAt': updated_at,
        'syncedAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
        'matchedCount': matched,
        'totalCount': len(catalog),
        'showCatalogPrices': is_realtime
    }
    with open(META_PATH, 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)

    print(f'Source: {source_name} | Data time: {updated_at}')
    print(f'Matched: {matched}/{len(catalog)} items | Changed: {len(changes)} | Added new items: {added_items}')

    key_names = {
        '蓝室核心', '强力吸尘器', '装甲车电池', '自动体外除颤器',
        '高级咖啡豆', '鎏金卡牌', '医疗机械人', '便携式生命支持系统',
        '黄金鳄鱼头雕像', '已封存音源', 'G.T.I卫星通信天线', '等离子切割机',
        '显卡', '万足金条'
    }
    print('--- Key items comparison ---')
    by_name = {x['name']: x['price'] for x in catalog}
    chg_map = {n: (o, nw) for n, o, nw in changes}
    for kn in sorted(key_names):
        if kn in chg_map:
            o, nw = chg_map[kn]
            print(f'  {kn}: {o:,} -> {nw:,}')
        else:
            print(f'  {kn}: {by_name.get(kn, 0):,} (unchanged/unmatched)')


if __name__ == '__main__':
    main()
