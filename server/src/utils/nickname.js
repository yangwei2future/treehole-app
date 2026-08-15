const crypto = require('node:crypto');

const PREFIXES = [
  '安静', '薄荷', '初晴', '春日', '岛屿', '冬青', '风铃', '海盐',
  '琥珀', '橘子', '蓝莓', '林间', '麦田', '棉花', '柠檬', '清晨',
  '山茶', '松果', '晚风', '微光', '雾里', '星河', '雨后', '云边',
];

const SUFFIXES = [
  '白鸽', '贝壳', '灯塔', '飞鸟', '海豚', '鲸鱼', '橘猫', '流星',
  '芦苇', '麦穗', '木舟', '蒲公英', '青鸟', '山雀', '松鼠', '小鹿',
  '小熊', '萤火', '月亮', '纸船', '钟摆', '种子', '竹笛', '紫藤',
];

function generateNickname(randomInt = crypto.randomInt) {
  return `${PREFIXES[randomInt(PREFIXES.length)]}${SUFFIXES[randomInt(SUFFIXES.length)]}`;
}

module.exports = { generateNickname, PREFIXES, SUFFIXES };
