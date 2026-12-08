// 引用元数据有独立上限，正文继续使用各会话原有的长度规则。
const quotePrefix = /^\[\[quote:[1-9]\d{0,15}\|[^|\]\r\n]{1,24}\|(?:[^\]\r\n]{0,56}|\[消息\])\]\]\r?\n/;

export function chatText(body) {
  return body.replace(quotePrefix, '');
}
