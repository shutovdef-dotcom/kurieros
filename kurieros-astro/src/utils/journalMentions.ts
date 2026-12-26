import { defaultTreeAdapter as tree, html, parseFragment, serialize, type DefaultTreeAdapterTypes } from 'parse5';
import { linkAttributes, type JournalBrand } from './journalBrands';

type Parent = DefaultTreeAdapterTypes.ParentNode;

// Preserve case. A lower-case самокат is a vehicle, and еда is usually a meal.
const matches: [JournalBrand, string][] = [
  ['ozon-fresh', '(?:Ozon|OZON|Озон)[\\s-]*(?:fresh|Fresh|FRESH|Фреш|фреш)(?:а|е|у|ем)?'],
  ['ozon', '(?:Ozon|OZON|Озон)(?:а|е|у|ом)?(?!\\s+(?:Банк|Express))'],
  ['vkusvill', '(?:Вкус[Вв]илл|ВКУСВИЛЛ)(?:а|е|у|ом)?'],
  ['yandex-lavka', 'Яндекс[.\\s]+Лавк(?:а|е|и|у|ой)'],
  ['yandex-dostavka', 'Яндекс[.\\s]+Доставк(?:а|е|и|у|ой)'],
  ['yandex-eda', 'Яндекс[.\\s]+Ед(?:а|е|ы|у|ой)'],
  ['x5', '(?:[XХ]5(?:\\s+(?:Доставк(?:а|е|и|у|ой)|Курьер(?:а|у|ом|е)?|Staff))?|Пят[её]рочк(?:а|е|и|у|ой))'],
  ['magnit', 'Магнит(?!\\s+Плюс)(?:\\s+Доставк(?:а|е|и|у|ой)|а|у|ом|е)?'],
  ['dostavista', 'Доставист(?:а|у|е|ы|ой)'],
  ['kuper', '(?:Купер|СберМаркет|Сбермаркет)(?:а|е|у|ом)?'],
  ['samokat', 'Самокат(?:а|е|у|ом)?'],
];
const skip = new Set(['a', 'script', 'style', 'code', 'pre', 'textarea', 'button', 'svg', 'option', 'summary']);
// Put column labels beside values when the table reflows on a small screen.
// Clone only simple Markdown headers, never controls or IDs.
function mobileLabels(table: DefaultTreeAdapterTypes.Element) {
  const elements = (node: Parent) => tree.getChildNodes(node).filter(tree.isElementNode);
  const head = elements(table).find(el => el.tagName === 'thead');
  const body = elements(table).find(el => el.tagName === 'tbody');
  if (!head || !body) return;
  const row = elements(head)[0];
  if (!row) return;
  const headings = elements(row);
  if (!headings.length || headings.some(el => !el.childNodes.every(tree.isTextNode))) return;
  for (const tr of elements(body)) {
    const cells = elements(tr);
    if (cells.length !== headings.length) continue;
    cells.forEach((cell, index) => {
      const first = cell.childNodes[0];
      if (!first) return;
      const label = tree.createElement('span', html.NS.HTML, [{ name: 'class', value: 'column-label' }]);
      tree.insertText(label, headings[index].childNodes.filter(tree.isTextNode).map(node => node.value).join(''));
      tree.insertBefore(cell, label, first);
    });
  }
}

export function linkMentions(content: string, context: string[] = []) {
  const choices = matches.slice();
  if (context.includes('Ozon fresh') || /Ozon\s+fresh/i.test(content)) choices.push(['ozon-fresh', '[Ff]resh']);
  // The Yandex guides also discuss transfers between services.
  if (context.some(name => name.startsWith('Яндекс '))) choices.push(['yandex-lavka', 'Лавк(?:а|у|е|и|ой)']);
  if (context.some(name => name.startsWith('Яндекс '))) choices.push(['yandex-eda', 'Ед(?:а|у|е|ы|ой)']);
  if (context.includes('Яндекс Доставка')) choices.push(['yandex-dostavka', 'Доставк(?:а|у|е|и|ой)(?!\\s+(?:на|до|в|из|за|по|продуктов|заказов|еды|посылок)\\s)']);
  const names = new RegExp('(?<![\\p{L}\\p{N}_])(?:' + choices.map(([,p]) => '(' + p + ')').join('|') + ')(?![\\p{L}\\p{N}_])', 'gu');
  const fragment = parseFragment(content);
  function visit(parent: Parent, picker = false) {
    for (const node of [...tree.getChildNodes(parent)]) {
      if (tree.isElementNode(node)) {
        if (node.tagName === 'table') mobileLabels(node);
        if (!skip.has(node.tagName)) {
          visit(node, picker || node.attrs.some(attr => attr.name === 'data-picker-role'));
        }
        continue;
      }
      if (!tree.isTextNode(node)) continue;
      let start = 0;
      for (const match of node.value.matchAll(names)) {
        const key = choices[match.slice(1).findIndex(Boolean)][0];
        const text = match[0];
        const prefix = node.value.slice(start, match.index);
        if (prefix) tree.insertBefore(parent, tree.createTextNode(prefix), node);
        const attrs = Object.entries(linkAttributes(key, picker)).map(([name,value]) => ({ name, value }));
        const a = tree.createElement('a', html.NS.HTML, attrs);
        tree.insertText(a, text);
        tree.insertBefore(parent, a, node);
        start = match.index + text.length;
      }
      if (start) {
        const rest = node.value.slice(start);
        if (rest) tree.insertBefore(parent, tree.createTextNode(rest), node);
        tree.detachNode(node);
      }
    }
  }
  visit(fragment);
  return serialize(fragment);
}
