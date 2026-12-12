/*
 * yi_ad_cleaner.js  ·  YI Home / 360 智能摄像机 运营位清理
 * 适用：Loon（$response.body + $done）
 *
 * 覆盖接口（按实测抓包整理，v* 指版本号）：
 *   cms/v8/banner/getPopupWindow          开屏 / 弹窗 / 横幅 / 信息流（22.9KB → 625B）
 *   cms/v8/homePagePosition               首页信息流
 *   cms/v8/homePagePosition/valid         首页功能位（只去角标，保留云回放/多分屏/智能报警）
 *   vas/v9/equipment/play/bannerList02    回放页广告条（按设备 UID 分层，2.0KB → 143B）
 *   orderpay/v8/homeFloatWindow           首页悬浮窗
 *   vas/v9/main/page/hook                 直播页挂件
 *   v5/app/config                         全局配置里的广告开关
 *
 * 设计原则：
 *   1. 只清广告位，不动 code/msg 和业务字段，避免 App 报错或白屏
 *   2. 按「字段名 + 广告条目特征」双重识别，兼容直接数组 / 按设备分层等不同嵌套
 *   3. 返回 no-cache，防止 App 缓存旧响应导致脚本看起来失效
 *
 * 维护：hahapkpk   ·   实测数据：2026-12-12 抓包 804 条请求
 */

var body = $response.body;

/* 明确的广告位字段名（小蚁 CMS 实际下发字段） */
var AD_KEYS = [
  'topBanner', 'bottomBanner', 'window', 'newWindow', 'allWindow',
  'videoAdvertise', 'interstitial', 'rewardedAds', 'screen',
  'cornerMark', 'cornerMarkList',
  'topBeansBanner', 'bottomBeansBanner', 'livePageInterstitial',
  'bannerList', 'bannerList02', 'banners',
  'information', 'profileInformation', 'alertInformation',
  'alertHideInformation', 'liveBelowInformation', 'playBackBelowInformation',
  'homeMiddleInformation', 'liveInformation', 'welfareCenterBottomInformation',
  'popupWindow', 'floatWindow', 'homeFloatWindow', 'splash', 'startup'
];

/* 需要归零的计数类字段 */
var AD_NUM = [
  'perDayPopUpWindowsMaxCount', 'perPopUpWindowsCount',
  'popUpWindowsMaxCount', 'adIntervalTime'
];

/* 字段名特征：同时兜住版本升级后可能出现的新广告位 */
var AD_KEY_PATTERN = /(Information|Banner|Advertise|Advertisement|Ads|Window|Interstitial|Popup|Splash|Reward)$/i;

function isObj(o) {
  return o !== null && typeof o === 'object' && !Array.isArray(o);
}

/* 判断一个对象是不是「广告条目」 */
function isAdItem(o) {
  if (!isObj(o)) return false;
  if ('adType' in o || 'bannerType' in o || 'adText' in o || 'adStatus' in o) return true;
  if ('img' in o && 'name' in o) return true;
  if ('position' in o && 'windowType' in o) return true;
  if ('informationTime' in o) return true;
  return false;
}

/* 递归清理（返回可能被替换的节点） */
function clean(node) {
  if (Array.isArray(node)) {
    if (node.some(isAdItem)) return [];
    for (var i = 0; i < node.length; i++) node[i] = clean(node[i]);
    return node;
  }
  if (!isObj(node)) return node;

  var keys = Object.keys(node);
  for (var j = 0; j < keys.length; j++) {
    var k = keys[j];
    var v = node[k];

    /* 1) 明确字段名 */
    if (AD_KEYS.indexOf(k) >= 0) {
      node[k] = Array.isArray(v) ? [] : null;
      continue;
    }
    /* 2) 计数归零 */
    if (AD_NUM.indexOf(k) >= 0 && typeof v === 'number') {
      node[k] = 0;
      continue;
    }
    /* 3) 字段名符合广告特征且是数组 */
    if (AD_KEY_PATTERN.test(k) && Array.isArray(v)) {
      node[k] = [];
      continue;
    }
    /* 4) 数组里全是广告条目 */
    if (Array.isArray(v) && v.some(isAdItem)) {
      node[k] = [];
      continue;
    }
    /* 5) 递归 */
    node[k] = clean(v);
  }
  return node;
}

if (body && body.length > 1) {
  var obj = null;
  try {
    obj = JSON.parse(body);
  } catch (e) {
    /* 非 JSON（图片 / HTML / 纯文本），原样放行 */
    $done({});
  }

  if (obj && typeof obj === 'object') {
    obj = clean(obj);

    /* ---- 统一禁止缓存 ---- */
    var srcH = $response.headers || {};
    var h = {};
    for (var key in srcH) {
      if (!Object.prototype.hasOwnProperty.call(srcH, key)) continue;
      var lk = key.toLowerCase();
      /* 去掉会让内容失配的头 */
      if (lk === 'content-length' || lk === 'content-encoding' ||
          lk === 'etag' || lk === 'last-modified' || lk === 'age') continue;
      h[key] = srcH[key];
    }
    h['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0';
    h['Pragma'] = 'no-cache';
    h['Expires'] = '0';

    $done({ body: JSON.stringify(obj), headers: h });
  } else {
    $done({});
  }
} else {
  $done({});
}
