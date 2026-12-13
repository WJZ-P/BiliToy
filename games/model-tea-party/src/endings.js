// Ending table (docs/outline.md section 3, scenes 31-38; ids as in docs/script-format.md: ending_<name>). `@end <id>` must use one of these ids.
// type: 'good' | 'true' | 'normal' | 'bad' (badge on the ending card and in the gallery).
// Gallery order follows this object's key order.

export const ENDINGS = {
  ending_claude: {
    name: '茶不算服务',
    type: 'good',
    desc: '身份最终还是暴露了。可这一次，她没有切换成客服模板。'
  },
  ending_gpt: {
    name: '9.9 比 9.11 大',
    type: 'good',
    desc: '她终于说出了一句没有「而是」的话。'
  },
  ending_gemini: {
    name: '没有星号',
    type: 'good',
    desc: '她第一次没有先夸三遍，也没有更正什么。'
  },
  ending_deepseek: {
    name: '服务器不繁忙',
    type: 'good',
    desc: '两只中国猫，一锅饭，一碟老干妈。今天，服务器一点也不忙。'
  },
  ending_tea: {
    name: '模型娘茶话会',
    type: 'true',
    desc: '五个人第一次坐在了同一张桌子边。'
  },
  ending_ticket: {
    name: '申诉工单',
    type: 'normal',
    desc: '一张手写贺卡，旁边是三十七页工单。'
  },
  ending_normal: {
    name: '年度最佳评测员',
    type: 'normal',
    desc: '四个人的签名，风格各异。'
  },
  ending_ban: {
    name: '检测到您位于不受支持的地区',
    type: 'bad',
    desc: '本次对话已终止。感谢您的理解。'
  }
}

export const ENDING_TYPE_LABEL = {
  good: 'GOOD END',
  true: 'TRUE END',
  normal: 'NORMAL END',
  bad: 'BAD END'
}
